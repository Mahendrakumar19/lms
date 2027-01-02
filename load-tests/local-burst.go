// Launches every synthetic candidate at common barriers against a disposable loopback stage.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httptrace"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

type fixture struct {
	Base, Course, Quiz, Schedule string
	Tokens                       []string
	AttemptIDs                   []string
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
	Offered               int64
	Wire, Ingress, Finish int64
	Headers, Routes       int64
	SocketReceive         int64
	TransportError        string
	ReusedConnection      bool
	FailedRequestWritten  bool
	RetriedStart          bool
	PipelineFirst         bool
	PipelineLast          bool
	HTTPError             string
}

const defaultConnectionCap = 256

type operation func(*candidate) (string, string, []byte)

type validator func(*candidate, result) bool

type phasePlan struct {
	Start, Open, Save, Submit int64
}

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
	connectionCap := defaultConnectionCap
	if value := os.Getenv("EXAM_LOCAL_CONNECTIONS"); value != "" {
		connectionCap, err = strconv.Atoi(value)
		if err != nil || connectionCap < 1 || connectionCap > 4096 {
			log.Fatal("EXAM_LOCAL_CONNECTIONS must be an integer between 1 and 4096")
		}
	}
	var plan phasePlan
	warmLead := 8 * time.Second
	planFile := os.Getenv("EXAM_LOCAL_BARRIER_FILE")
	openLoop := os.Getenv("EXAM_LOCAL_OPEN_LOOP") == "1"
	fullWave := os.Getenv("EXAM_LOCAL_FULL_WAVE") == "1"
	depth := 1
	if value := os.Getenv("EXAM_LOCAL_PIPELINE_DEPTH"); value != "" {
		depth, err = strconv.Atoi(value)
		if err != nil || depth < 1 || depth > 16 || (depth > 1 && (!openLoop || planFile == "")) {
			log.Fatal("pipeline depth must be 1 to 16; pipelining requires isolated open-loop load")
		}
	}
	if depth > 1 && connectionCap*depth > 8192 {
		log.Fatal("pipeline exceeds the isolated in-flight request limit")
	}
	if fullWave && (!openLoop || planFile == "" || depth != 1 || len(cfg.Tokens) > 30000) {
		log.Fatal("full-wave mode requires an isolated phase plan and no fixed pipeline depth")
	}
	if openLoop && planFile == "" {
		log.Fatal("open-loop load requires the isolated distributed stage and an absolute phase plan")
	}
	if planFile != "" {
		raw, err := os.ReadFile(planFile)
		port, _ := strconv.Atoi(base.Port())
		if err != nil || json.Unmarshal(raw, &plan) != nil || port < 55445 || port > 55450 ||
			base.RawQuery != "" || base.Fragment != "" ||
			plan.Start <= time.Now().UnixMilli() || plan.Open <= plan.Start || plan.Save <= plan.Open || plan.Submit <= plan.Save {
			log.Fatal("multi-process load requires a fresh phase plan for the isolated distributed fixture")
		}
		if value := os.Getenv("EXAM_LOCAL_WARM_LEAD_MS"); value != "" {
			ms, err := strconv.Atoi(value)
			if err != nil || ms < 1000 || ms > 45000 {
				log.Fatal("EXAM_LOCAL_WARM_LEAD_MS must be between 1000 and 45000")
			}
			warmLead = time.Duration(ms) * time.Millisecond
		}
	}
	var client *http.Client
	var prewarmed int
	if planFile == "" {
		var closeClient func()
		prewarmed = min(connectionCap, len(cfg.Tokens))
		client, closeClient, _, err = warmClient(base.Host, connectionCap, prewarmed, false)
		if err != nil {
			closeClient()
			log.Fatalf("could not establish staging connections: %v", err)
		}
		defer closeClient()
		begin, err := client.Post(cfg.Base+"/__stage/begin", "application/json", nil)
		if err != nil {
			log.Fatal(err)
		}
		begin.Body.Close()
		if begin.StatusCode != http.StatusNoContent {
			log.Fatalf("stage begin HTTP %d", begin.StatusCode)
		}
	}
	candidates := make([]candidate, len(cfg.Tokens))
	independent := len(cfg.AttemptIDs) > 0
	submitOnly := os.Getenv("EXAM_LOCAL_SUBMIT_ONLY") == "1"
	if independent && (planFile == "" || len(cfg.AttemptIDs) != len(cfg.Tokens)) {
		log.Fatal("independent save and submit require one preseeded attempt per candidate and an absolute phase plan")
	}
	if submitOnly && !independent {
		log.Fatal("submit-only mode requires preseeded attempts")
	}
	for i, token := range cfg.Tokens {
		candidates[i].Token = token
		if independent {
			candidates[i].Attempt = cfg.AttemptIDs[i]
		}
	}
	entry, _ := json.Marshal(map[string]string{"quizId": cfg.Quiz})
	start := fmt.Sprintf("/api/exams/modules/%s/sessions/%s/conduct", url.PathEscape(cfg.Course), url.PathEscape(cfg.Schedule))
	attemptPath := func(c *candidate) string { return "/api/exams/live/" + url.PathEscape(c.Attempt) }
	makeDraft := func(revision int) []byte {
		return []byte(fmt.Sprintf(`{"revision":%d,"answers":%s}`, revision, cfg.Answers))
	}
	wrapDraft := func(body []byte) []byte {
		return append(append([]byte(`{"draft":`), body...), '}')
	}
	drafts := [2][]byte{makeDraft(0), makeDraft(1)}
	submissions := [2][]byte{wrapDraft(drafts[0]), wrapDraft(drafts[1])}
	draft := func(c *candidate) []byte {
		if c.Revision >= 0 && c.Revision < len(drafts) {
			return drafts[c.Revision]
		}
		return makeDraft(c.Revision)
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
			body := []byte(nil)
			if c.Revision >= 0 && c.Revision < len(submissions) {
				body = submissions[c.Revision]
			} else {
				body = wrapDraft(makeDraft(c.Revision))
			}
			return "POST", attemptPath(c) + "/submit", body
		}, func(c *candidate, r result) bool { return r.AttemptID == c.Attempt && r.Submitted && !r.Expired }},
	}
	var summaries []map[string]any
	barriers := []int64{plan.Start, plan.Open, plan.Save, plan.Submit}
	for index, phase := range phases {
		if (independent && index < 2) || (submitOnly && phase.Name != "submit") {
			continue
		}
		if independent && phase.Name == "submit" {
			for index := range candidates {
				candidates[index].Failed = false
			}
		}
		var release time.Time
		if planFile != "" {
			release = time.UnixMilli(barriers[index])
		}
		phaseDepth := 1
		if phase.Name != "open" {
			phaseDepth = depth
			if fullWave {
				phaseDepth = 0
			}
		}
		stats := measurePhase(client, base.Host, cfg.Base, candidates, phase.Name, phase.Build, phase.Check, connectionCap, release, warmLead, openLoop && phase.Name != "open", phaseDepth)
		summaries = append(summaries, stats)
		line, _ := json.Marshal(stats)
		fmt.Println(string(line))
		if os.Getenv("EXAM_START_ONLY") == "1" {
			break
		}
	}
	if planFile != "" {
		writeReport(os.Args[2], map[string]any{"candidates": len(candidates), "connectionCap": connectionCap, "phases": summaries})
		return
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
	writeReport(os.Args[2], map[string]any{"candidates": len(candidates), "connectionCap": connectionCap, "prewarmedConnections": prewarmed,
		"phases": summaries, "reconciliation": reconciliation})
	fmt.Println(string(reconciliation))
}

func writeReport(path string, data map[string]any) {
	report, err := json.MarshalIndent(data, "", "  ")
	if err != nil || os.WriteFile(path, report, 0600) != nil {
		log.Fatal("could not persist results")
	}
}

func measurePhase(client *http.Client, host, base string, candidates []candidate, name string,
	build operation, check validator, connectionCap int, release time.Time, warmLead time.Duration, openLoop bool, depth int) map[string]any {
	if depth != 1 {
		return measurePipelinedPhase(host, candidates, name, build, check, connectionCap, depth, release, warmLead)
	}
	var warmCount int
	var warmError string
	if client == nil {
		time.Sleep(time.Until(release.Add(-warmLead)))
		for _, candidate := range candidates {
			if !candidate.Failed {
				warmCount++
			}
		}
		warmCount = min(connectionCap, warmCount)
		var closeClient func()
		var err error
		client, closeClient, warmCount, err = warmClient(host, connectionCap, warmCount, true)
		if err != nil {
			warmError = err.Error()
			connectionCap = max(32, warmCount)
		}
		defer closeClient()
	}
	if release.IsZero() {
		release = time.Now()
	}
	var rows []sample
	if openLoop {
		rows = runOpenLoopPhase(client, base, candidates, build, check, name == "start", release)
	} else {
		rows = runPhase(client, base, candidates, build, check, name == "start", connectionCap, release)
	}
	stats := summarize(name, rows, time.Since(release))
	stats["openLoop"] = openLoop
	if warmCount > 0 {
		stats["prewarmedConnections"] = warmCount
	}
	if warmError != "" {
		stats["prewarmError"] = warmError
	}
	return stats
}

type pipelinedRequest struct {
	method string
	header []byte
	body   []byte
	index  int
}

func pipelineRequest(host string, c *candidate, build operation, index int) pipelinedRequest {
	method, path, body := build(c)
	// All paths and methods come from the synthetic phase builders and the host
	// has already been checked as loopback. Keep the common body slice shared.
	header := fmt.Appendf(make([]byte, 0, 512), "%s %s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n",
		method, path, host, c.Token, len(body))
	return pipelinedRequest{method, header, body, index}
}

func packPipelineWave(requests []pipelinedRequest) []byte {
	size := 0
	for _, req := range requests {
		size += len(req.header) + len(req.body)
	}
	wire := make([]byte, 0, size)
	for index := range requests {
		req := &requests[index]
		wire = append(wire, req.header...)
		wire = append(wire, req.body...)
		req.header, req.body = nil, nil
	}
	return wire
}

// This synthetic transport can put more than one independent HTTP request on
// the wire per connection. The API still authenticates and handles each request.
func measurePipelinedPhase(host string, candidates []candidate, name string, build operation, check validator,
	connectionCap, depth int, release time.Time, warmLead time.Duration) map[string]any {
	time.Sleep(time.Until(release.Add(-warmLead)))
	rows := make([]sample, len(candidates))
	requests := make([]pipelinedRequest, 0, len(candidates))
	for index := range candidates {
		c := &candidates[index]
		rows[index] = emptySample()
		if c.Failed {
			continue
		}
		if strings.ContainsAny(c.Token, "\r\n") {
			log.Fatal("invalid synthetic bearer token")
		}
		requests = append(requests, pipelineRequest(host, c, build, index))
	}
	warm, err := prewarm(host, min(connectionCap, len(requests)), &net.Dialer{Timeout: 5 * time.Second}, true)
	count := len(warm)
	close(warm)
	if count == 0 {
		if len(requests) > 0 {
			log.Fatalf("could not prewarm the pipeline: %v", err)
		}
		stats := summarize(name, rows, time.Since(release))
		stats["pipelineDepth"] = depth
		return stats
	}
	fullWave := depth == 0
	if fullWave {
		// Every request assigned to a socket goes out before waiting for any receipt.
		depth = (len(requests) + count - 1) / count
	}
	var workers sync.WaitGroup
	gate := make(chan struct{})
	shard := 0
	for conn := range warm {
		from := shard * len(requests) / count
		shard++
		to := shard * len(requests) / count
		var packed []byte
		if fullWave {
			packed = packPipelineWave(requests[from:to])
			// Queue the initial write in the local kernel without reserving an unbounded buffer.
			if err := conn.(*net.TCPConn).SetWriteBuffer(min(len(packed), 256*1024)); err != nil {
				log.Printf("could not size localhost TCP write buffer: %v", err)
			}
		}
		workers.Add(1)
		go func() {
			defer workers.Done()
			<-gate
			runPipeline(conn, requests[from:to], candidates, rows, check, depth, packed, release)
		}()
	}
	waitForBarrier(release)
	close(gate)
	workers.Wait()
	stats := summarize(name, rows, time.Since(release))
	stats["pipelineDepth"] = depth
	stats["fullWave"] = fullWave
	stats["prewarmedConnections"] = count
	if err != nil {
		stats["prewarmError"] = err.Error()
	}
	return stats
}

func waitForBarrier(release time.Time) {
	// Leave one clock tick for the Windows Go and Node wall clocks at the boundary.
	for time.Now().UnixMilli() <= release.UnixMilli() {
		time.Sleep(time.Until(release.Add(time.Millisecond)))
	}
}

func runPipeline(conn net.Conn, requests []pipelinedRequest, candidates []candidate, rows []sample, check validator, depth int, packed []byte, release time.Time) {
	const ioTimeout = 180 * time.Second
	defer conn.Close()
	credits := make(chan struct{}, depth)
	stop := make(chan struct{})
	writeDone := make(chan error, 1)
	go func() {
		initial := requests[:min(depth, len(requests))]
		var batch net.Buffers
		if packed != nil {
			batch = append(batch, packed)
			packed = nil
		}
		for _, item := range initial {
			rows[item.index].Offered = time.Since(release).Milliseconds()
			credits <- struct{}{}
			if item.header != nil {
				batch = append(batch, item.header, item.body)
			}
		}
		conn.SetWriteDeadline(time.Now().Add(ioTimeout))
		if _, err := batch.WriteTo(conn); err != nil {
			conn.Close()
			writeDone <- err
			return
		}
		written := time.Since(release).Milliseconds()
		for index := range initial {
			rows[initial[index].index].Wire = written
			initial[index].header, initial[index].body = nil, nil
		}
		for index := len(initial); index < len(requests); index++ {
			item := &requests[index]
			row := &rows[item.index]
			row.Offered = time.Since(release).Milliseconds()
			select {
			case credits <- struct{}{}:
			case <-stop:
				writeDone <- nil
				return
			}
			conn.SetWriteDeadline(time.Now().Add(ioTimeout))
			chunks := net.Buffers{item.header, item.body}
			if _, err := chunks.WriteTo(conn); err != nil {
				conn.Close()
				writeDone <- err
				return
			}
			row.Wire = time.Since(release).Milliseconds()
			item.header, item.body = nil, nil
		}
		writeDone <- nil
	}()
	reader := bufio.NewReader(conn)
	if len(requests) != 0 {
		rows[requests[0].index].PipelineFirst = true
		rows[requests[len(requests)-1].index].PipelineLast = true
	}
	var readError error
	completed := 0
	for index := range requests {
		item := &requests[index]
		conn.SetReadDeadline(time.Now().Add(ioTimeout))
		response, err := http.ReadResponse(reader, &http.Request{Method: item.method})
		if err != nil {
			readError = err
			break
		}
		finishCandidate(response, &candidates[item.index], &rows[item.index], check, release)
		<-credits
		completed++
	}
	close(stop)
	conn.Close()
	if err := <-writeDone; err != nil {
		readError = err
	}
	for _, item := range requests[completed:] {
		row := &rows[item.index]
		row.Status = -1
		row.TransportError = transportError(readError)
		row.FailedRequestWritten = row.Wire >= 0
		candidates[item.index].Failed = true
	}
}

func warmClient(host string, connectionCap, count int, paced bool) (*http.Client, func(), int, error) {
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	warm, err := prewarm(host, count, dialer, paced)
	prewarmed := len(warm)
	if err != nil {
		connectionCap = max(32, prewarmed)
	}
	transport := &http.Transport{MaxConnsPerHost: connectionCap, MaxIdleConnsPerHost: connectionCap, MaxIdleConns: connectionCap,
		IdleConnTimeout: 10 * time.Second, DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			if address == host {
				select {
				case conn, ok := <-warm:
					if ok {
						return conn, nil
					}
				default:
				}
			}
			return dialer.DialContext(ctx, network, address)
		}}
	client := &http.Client{Transport: transport, Timeout: 180 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return client, func() {
		transport.CloseIdleConnections()
		close(warm)
		for conn := range warm {
			conn.Close()
		}
	}, prewarmed, err
}

func prewarm(address string, count int, dialer *net.Dialer, paced bool) (chan net.Conn, error) {
	warm := make(chan net.Conn, count)
	batch, pause := 32, 10*time.Millisecond
	if paced {
		batch, pause = 16, 20*time.Millisecond
	}
	for index := 0; index < count; index++ {
		conn, err := dialer.Dial("tcp4", address)
		for retry := 1; paced && err != nil && retry <= 3; retry++ {
			time.Sleep(time.Duration(retry) * 50 * time.Millisecond)
			conn, err = dialer.Dial("tcp4", address)
		}
		if err != nil {
			return warm, fmt.Errorf("connection %d of %d: %w", index+1, count, err)
		}
		warm <- conn
		if (index+1)%batch == 0 && index+1 < count {
			time.Sleep(pause)
		}
	}
	return warm, nil
}

func runPhase(client *http.Client, base string, candidates []candidate, build operation, validate validator, retryStart bool, connectionCap int, released time.Time) []sample {
	rows := make([]sample, len(candidates))
	jobs := make(chan int, len(candidates))
	for index := range candidates {
		jobs <- index
	}
	close(jobs)
	var workers sync.WaitGroup
	gate := make(chan struct{})
	for worker := 0; worker < connectionCap && worker < len(candidates); worker++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			<-gate
			for index := range jobs {
				runCandidate(client, base, &candidates[index], &rows[index], build, validate, released, retryStart)
			}
		}()
	}
	waitForBarrier(released)
	close(gate)
	workers.Wait()
	return rows
}

func runCandidate(client *http.Client, base string, candidate *candidate, row *sample, build operation, validate validator, released time.Time, retryStart bool) {
	if req := prepareCandidate(base, candidate, row, build); req != nil {
		sendCandidate(client, req, candidate, row, validate, released, retryStart)
	}
}

// Prepare one independent request per eligible candidate. The HTTP transport still
// enforces the socket budget, so dispatch and API arrivals are measured separately.
func runOpenLoopPhase(client *http.Client, base string, candidates []candidate, build operation, validate validator, retryStart bool, released time.Time) []sample {
	rows := make([]sample, len(candidates))
	var workers sync.WaitGroup
	gate := make(chan struct{})
	for index := range candidates {
		candidate, row := &candidates[index], &rows[index]
		req := prepareCandidate(base, candidate, row, build)
		if req == nil {
			continue
		}
		workers.Add(1)
		go func() {
			defer workers.Done()
			<-gate
			sendCandidate(client, req, candidate, row, validate, released, retryStart)
		}()
	}
	waitForBarrier(released)
	close(gate)
	workers.Wait()
	return rows
}

func prepareCandidate(base string, candidate *candidate, row *sample, build operation) *http.Request {
	*row = emptySample()
	if candidate.Failed {
		return nil
	}
	method, path, body := build(candidate)
	req, err := http.NewRequest(method, base+path, bytes.NewReader(body))
	if err != nil {
		candidate.Failed = true
		return nil
	}
	req.Header.Set("Authorization", "Bearer "+candidate.Token)
	req.Header.Set("Content-Type", "application/json")
	return req
}

func emptySample() sample {
	return sample{Offered: -1, Wire: -1, Ingress: -1, Finish: -1, Headers: -1, Routes: -1, SocketReceive: -1}
}

func sendCandidate(client *http.Client, req *http.Request, candidate *candidate, row *sample, validate validator, released time.Time, retryStart bool) {
	var traceMu sync.Mutex
	var sent int64 = -1
	var reused bool
	trace := &httptrace.ClientTrace{GotConn: func(info httptrace.GotConnInfo) {
		traceMu.Lock()
		reused = info.Reused
		traceMu.Unlock()
	}, WroteRequest: func(info httptrace.WroteRequestInfo) {
		traceMu.Lock()
		defer traceMu.Unlock()
		if info.Err == nil && sent < 0 {
			sent = time.Since(released).Milliseconds()
		}
	}}
	traced := req.WithContext(httptrace.WithClientTrace(req.Context(), trace))
	row.Offered = time.Since(released).Milliseconds()
	response, err := client.Do(traced)
	if err != nil {
		traceMu.Lock()
		row.FailedRequestWritten = sent >= 0
		row.ReusedConnection = reused
		traceMu.Unlock()
		row.TransportError = transportError(err)
	}
	if err != nil && retryStart {
		// Start is idempotent per candidate and schedule, including when the first response was lost.
		row.RetriedStart = true
		time.Sleep(100 * time.Millisecond)
		retry := traced.Clone(traced.Context())
		retry.Body, _ = req.GetBody()
		response, err = client.Do(retry)
	}
	traceMu.Lock()
	row.Wire = sent
	traceMu.Unlock()
	if err != nil {
		row.Status = -1
		candidate.Failed = true
		return
	}
	finishCandidate(response, candidate, row, validate, released)
}

func finishCandidate(response *http.Response, candidate *candidate, row *sample, validate validator, released time.Time) {
	defer response.Body.Close()
	row.Status = response.StatusCode
	for name, destination := range map[string]*int64{
		"X-Stage-Headers-Ms":        &row.Headers,
		"X-Stage-Socket-Receive-Ms": &row.SocketReceive,
		"X-Stage-Ingress-Ms":        &row.Ingress, "X-Stage-Routes-Ms": &row.Routes,
	} {
		if serverTime, err := strconv.ParseInt(response.Header.Get(name), 10, 64); err == nil {
			*destination = serverTime - released.UnixMilli()
		}
	}
	var payload struct {
		Success bool
		Data    result
		Error   string
		Code    string
	}
	err := json.NewDecoder(response.Body).Decode(&payload)
	_, _ = io.Copy(io.Discard, response.Body)
	row.Finish = time.Since(released).Milliseconds()
	if response.StatusCode >= 400 {
		switch {
		case strings.Contains(payload.Error, "timeout exceeded when trying to connect"):
			row.HTTPError = "database_pool_timeout"
		case payload.Code == "AUTH_UNAVAILABLE":
			row.HTTPError = "authentication_database_unavailable"
		case response.StatusCode == http.StatusConflict:
			row.HTTPError = "attempt_conflict"
		default:
			row.HTTPError = "other_http_error"
		}
	}
	if response.StatusCode != 200 || err != nil || !payload.Success || !validate(candidate, payload.Data) {
		candidate.Failed = true
		if response.StatusCode == 200 {
			row.Status = -2
		}
	}
}

func transportError(err error) string {
	var requestError *url.Error
	if errors.As(err, &requestError) {
		err = requestError.Err
	}
	var errno syscall.Errno
	if errors.As(err, &errno) {
		return fmt.Sprintf("socket %d: %s", errno, errno.Error())
	}
	return err.Error()
}

func summarize(name string, samples []sample, duration time.Duration) map[string]any {
	offered := make([]int64, 0, len(samples))
	wire := make([]int64, 0, len(samples))
	ingress := make([]int64, 0, len(samples))
	firstWaveIngress := make([]int64, 0)
	firstWaveHeaders := make([]int64, 0)
	firstWaveWriteToHeaders := make([]int64, 0)
	firstWaveWriteToReceive := make([]int64, 0)
	receiveToHeaders := make([]int64, 0)
	firstHeadersBySocket := make([]int64, 0)
	lastHeadersBySocket := make([]int64, 0)
	headersToIngress := make([]int64, 0)
	ingressToRoutes := make([]int64, 0)
	finish := make([]int64, 0, len(samples))
	response := make([]int64, 0, len(samples))
	counts := map[int]int{}
	transportErrors := map[string]int{}
	httpErrors := map[string]int{}
	reusedFailures := 0
	writtenFailures := 0
	startRetries := 0
	inFirstSecond := 0
	offeredFirstSecond, wroteFirstSecond := 0, 0
	firstWaveLate := 0
	firstWaveNodeHeaders := 0
	for _, row := range samples {
		counts[row.Status]++
		if row.HTTPError != "" {
			httpErrors[row.HTTPError]++
		}
		if row.RetriedStart {
			startRetries++
		}
		if row.TransportError != "" {
			transportErrors[row.TransportError]++
			if row.ReusedConnection {
				reusedFailures++
			}
			if row.FailedRequestWritten {
				writtenFailures++
			}
		}
		if row.Offered >= 0 {
			offered = append(offered, row.Offered)
			if row.Offered < 1000 {
				offeredFirstSecond++
			}
		}
		if row.Wire >= 0 {
			wire = append(wire, row.Wire)
			if row.Wire < 1000 {
				wroteFirstSecond++
			}
		}
		if row.Ingress >= 0 {
			ingress = append(ingress, row.Ingress)
			if row.Ingress < 1000 {
				inFirstSecond++
			}
			if row.Wire >= 0 && row.Wire < 1000 {
				firstWaveIngress = append(firstWaveIngress, row.Ingress)
				if row.Headers >= 0 {
					firstWaveHeaders = append(firstWaveHeaders, row.Headers)
					firstWaveWriteToHeaders = append(firstWaveWriteToHeaders, row.Headers-row.Wire)
					if row.SocketReceive >= 0 && row.SocketReceive <= row.Headers {
						firstWaveWriteToReceive = append(firstWaveWriteToReceive, row.SocketReceive-row.Wire)
						receiveToHeaders = append(receiveToHeaders, row.Headers-row.SocketReceive)
					}
					if row.PipelineFirst {
						firstHeadersBySocket = append(firstHeadersBySocket, row.Headers)
					}
					if row.PipelineLast {
						lastHeadersBySocket = append(lastHeadersBySocket, row.Headers)
					}
					if row.Headers < 1000 {
						firstWaveNodeHeaders++
					}
					headersToIngress = append(headersToIngress, row.Ingress-row.Headers)
				}
				if row.Routes >= 0 {
					ingressToRoutes = append(ingressToRoutes, row.Routes-row.Ingress)
				}
				if row.Ingress >= 1000 {
					firstWaveLate++
				}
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
		"offeredWithin1s": offeredFirstSecond, "wroteWithin1s": wroteFirstSecond, "offeredMs": percentiles(offered),
		"firstSecondWritesArrivedLate": firstWaveLate, "firstSecondWritesArrivalMs": percentiles(firstWaveIngress),
		"firstSecondWritesNodeHeadersMs":     percentiles(firstWaveHeaders),
		"firstSecondWritesToNodeHeadersMs":   percentiles(firstWaveWriteToHeaders),
		"firstSecondWritesToSocketReceiveMs": percentiles(firstWaveWriteToReceive),
		"socketReceiveToNodeHeadersMs":       percentiles(receiveToHeaders), "socketReceiveSamples": len(receiveToHeaders),
		"pipelineFirstRequestHeadersMs": percentiles(firstHeadersBySocket), "pipelineLastRequestHeadersMs": percentiles(lastHeadersBySocket),
		"firstSecondWritesHeadersInWindow": firstWaveNodeHeaders, "firstSecondWritesHeadersToIngressMs": percentiles(headersToIngress),
		"firstSecondWritesIngressToRoutesMs": percentiles(ingressToRoutes),
		"httpErrors":                         httpErrors, "transportErrors": transportErrors, "reusedConnectionFailures": reusedFailures, "writtenRequestFailures": writtenFailures, "startRetries": startRetries,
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
