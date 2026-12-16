// Launches every synthetic candidate at common barriers against a disposable loopback stage.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptrace"
	"net/url"
	"os"
	"sort"
	"strconv"
	"sync"
	"time"
)

type fixture struct {
	Base, Course, Quiz, Schedule string
	Tokens                       []string
	Answers                      json.RawMessage
	SeededAt                     time.Time
}

type candidate struct {
	Token, Attempt string
	Revision       int
	Failed         bool
}

type result struct {
	AttemptID string            `json:"attemptId"`
	Questions []json.RawMessage `json:"questions"`
	Revision  int               `json:"revision"`
	Submitted bool              `json:"submitted"`
	Expired   bool              `json:"usedSavedDraft"`
}

type sample struct {
	Status                int
	Wire, Ingress, Finish int64
}

type operation func(*candidate) (string, string, []byte)

type validator func(*candidate, result) bool

func main() {
	if len(os.Args) != 3 {
		log.Fatal("usage: local-burst.exe fixture.json results.json")
	}
	raw, err := os.ReadFile(os.Args[1])
	if err != nil {
		log.Fatal(err)
	}
	var cfg fixture
	if err = json.Unmarshal(raw, &cfg); err != nil {
		log.Fatal(err)
	}
	base, err := url.Parse(cfg.Base)
	if err != nil || base.Scheme != "http" || base.Hostname() != "127.0.0.1" || base.Port() == "" || base.User != nil || base.Path != "" || len(cfg.Tokens) == 0 {
		log.Fatal("fixture must refer to a disposable loopback HTTP stage")
	}
	if cfg.SeededAt.IsZero() || time.Since(cfg.SeededAt) > 5*time.Minute {
		log.Fatal("seed a fresh exam fixture before running the burst")
	}
	transport := &http.Transport{MaxConnsPerHost: 256, MaxIdleConnsPerHost: 256, MaxIdleConns: 256, IdleConnTimeout: 25 * time.Second}
	defer transport.CloseIdleConnections()
	client := &http.Client{Transport: transport, Timeout: 180 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	begin, err := client.Post(cfg.Base+"/__stage/begin", "application/json", nil)
	if err != nil {
		log.Fatal(err)
	}
	begin.Body.Close()
	if begin.StatusCode != http.StatusNoContent {
		log.Fatalf("stage begin HTTP %d", begin.StatusCode)
	}
	candidates := make([]candidate, len(cfg.Tokens))
	for i, token := range cfg.Tokens {
		candidates[i].Token = token
	}
	entry, _ := json.Marshal(map[string]string{"quizId": cfg.Quiz})
	start := fmt.Sprintf("/api/exams/modules/%s/sessions/%s/conduct", url.PathEscape(cfg.Course), url.PathEscape(cfg.Schedule))
	attemptPath := func(c *candidate) string { return "/api/exams/live/" + url.PathEscape(c.Attempt) }
	draft := func(c *candidate) []byte {
		return []byte(fmt.Sprintf(`{"revision":%d,"answers":%s}`, c.Revision, cfg.Answers))
	}
	type phase struct {
		Name  string
		Build operation
		Check validator
	}
	phases := []phase{
		{"start", func(*candidate) (string, string, []byte) { return "POST", start, entry }, func(c *candidate, r result) bool {
			c.Attempt = r.AttemptID
			return r.AttemptID != ""
		}},
		{"open", func(c *candidate) (string, string, []byte) { return "GET", attemptPath(c), nil }, func(c *candidate, r result) bool {
			c.Revision = r.Revision
			return r.AttemptID == c.Attempt && len(r.Questions) == 100
		}},
		{"save", func(c *candidate) (string, string, []byte) { return "PUT", attemptPath(c) + "/answers", draft(c) }, func(c *candidate, r result) bool {
			if r.Revision != c.Revision+1 {
				return false
			}
			c.Revision = r.Revision
			return true
		}},
		{"submit", func(c *candidate) (string, string, []byte) {
			return "POST", attemptPath(c) + "/submit", append(append([]byte(`{"draft":`), draft(c)...), '}')
		}, func(c *candidate, r result) bool { return r.AttemptID == c.Attempt && r.Submitted && !r.Expired }},
	}
	var summaries []map[string]any
	for _, phase := range phases {
		started := time.Now()
		rows := runPhase(client, cfg.Base, candidates, phase.Build, phase.Check)
		stats := summarize(phase.Name, rows, time.Since(started))
		summaries = append(summaries, stats)
		line, _ := json.Marshal(stats)
		fmt.Println(string(line))
	}
	resp, err := client.Get(cfg.Base + "/__stage/reconcile")
	if err != nil {
		log.Fatal(err)
	}
	defer resp.Body.Close()
	var reconciliation json.RawMessage
	if resp.StatusCode != 200 {
		log.Fatalf("reconciliation HTTP %d", resp.StatusCode)
	}
	if err := json.NewDecoder(resp.Body).Decode(&reconciliation); err != nil {
		log.Fatal(err)
	}
	report, err := json.MarshalIndent(map[string]any{"candidates": len(candidates), "connectionCap": 256, "phases": summaries,
		"reconciliation": reconciliation}, "", "  ")
	if err != nil || os.WriteFile(os.Args[2], report, 0600) != nil {
		log.Fatal("could not persist results")
	}
	fmt.Println(string(reconciliation))
}

func runPhase(client *http.Client, base string, candidates []candidate, build operation, validate validator) []sample {
	rows := make([]sample, len(candidates))
	var ready, done sync.WaitGroup
	ready.Add(len(candidates))
	done.Add(len(candidates))
	barrier := make(chan struct{})
	var released time.Time
	for i := range candidates {
		go func(index int) {
			defer done.Done()
			ready.Done()
			<-barrier
			candidate := &candidates[index]
			rows[index] = sample{Wire: -1, Ingress: -1, Finish: -1}
			if candidate.Failed {
				return
			}
			method, path, body := build(candidate)
			req, err := http.NewRequest(method, base+path, bytes.NewReader(body))
			if err != nil {
				candidate.Failed = true
				return
			}
			req.Header.Set("Authorization", "Bearer "+candidate.Token)
			req.Header.Set("Content-Type", "application/json")
			var traceMu sync.Mutex
			var sent int64 = -1
			trace := &httptrace.ClientTrace{WroteRequest: func(info httptrace.WroteRequestInfo) {
				traceMu.Lock()
				defer traceMu.Unlock()
				if info.Err == nil && sent < 0 {
					sent = time.Since(released).Milliseconds()
				}
			}}
			response, err := client.Do(req.WithContext(httptrace.WithClientTrace(req.Context(), trace)))
			traceMu.Lock()
			rows[index].Wire = sent
			traceMu.Unlock()
			if err != nil {
				rows[index].Status = -1
				candidate.Failed = true
				return
			}
			defer response.Body.Close()
			rows[index].Status = response.StatusCode
			if serverTime, err := strconv.ParseInt(response.Header.Get("X-Stage-Ingress-Ms"), 10, 64); err == nil {
				rows[index].Ingress = serverTime - released.UnixMilli()
			}
			var payload struct {
				Success bool
				Data    result
			}
			err = json.NewDecoder(response.Body).Decode(&payload)
			_, _ = io.Copy(io.Discard, response.Body)
			rows[index].Finish = time.Since(released).Milliseconds()
			if response.StatusCode != 200 || err != nil || !payload.Success || !validate(candidate, payload.Data) {
				candidate.Failed = true
				if response.StatusCode == 200 {
					rows[index].Status = -2
				}
			}
		}(i)
	}
	ready.Wait()
	released = time.Now()
	close(barrier)
	done.Wait()
	return rows
}

func summarize(name string, samples []sample, duration time.Duration) map[string]any {
	wire := make([]int64, 0, len(samples))
	ingress := make([]int64, 0, len(samples))
	finish := make([]int64, 0, len(samples))
	response := make([]int64, 0, len(samples))
	counts := map[int]int{}
	inFirstSecond := 0
	for _, row := range samples {
		counts[row.Status]++
		if row.Wire >= 0 {
			wire = append(wire, row.Wire)
		}
		if row.Ingress >= 0 {
			ingress = append(ingress, row.Ingress)
			if row.Ingress < 1000 {
				inFirstSecond++
			}
		}
		if row.Status == 200 && row.Finish >= 0 {
			finish = append(finish, row.Finish)
			if row.Wire >= 0 {
				response = append(response, row.Finish-row.Wire)
			}
		}
	}
	return map[string]any{"operation": name, "codes": counts, "arrivedWithin1s": inFirstSecond, "wallMs": duration.Milliseconds(),
		"dispatchMs": percentiles(wire), "serverArrivalMs": percentiles(ingress), "completedSinceBarrierMs": percentiles(finish),
		"responseAfterDispatchMs": percentiles(response)}
}

func percentiles(values []int64) map[string]int64 {
	if len(values) == 0 {
		return nil
	}
	sort.Slice(values, func(i, j int) bool { return values[i] < values[j] })
	return map[string]int64{"p50": values[(len(values)-1)*50/100], "p95": values[(len(values)-1)*95/100],
		"p99": values[(len(values)-1)*99/100], "max": values[len(values)-1]}
}
