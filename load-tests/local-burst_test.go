package main

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestPackedWavePreservesEachRequestAndReleasesSourceBuffers(t *testing.T) {
	body := []byte(`{"revision":1,"answers":{}}`)
	build := func(*candidate) (string, string, []byte) { return "PUT", "/answers", body }
	candidates := []candidate{{Token: "first"}, {Token: "second"}}
	batch := make([]pipelinedRequest, len(candidates))
	for index := range candidates {
		batch[index] = pipelineRequest("127.0.0.1:55445", &candidates[index], build, index)
	}
	reader := bufio.NewReader(bytes.NewReader(packPipelineWave(batch)))
	for index, c := range candidates {
		if batch[index].header != nil || batch[index].body != nil {
			t.Fatal("packed wave retained its source bytes")
		}
		req, err := http.ReadRequest(reader)
		if err != nil {
			t.Fatal(err)
		}
		got, err := io.ReadAll(req.Body)
		req.Body.Close()
		if err != nil || !bytes.Equal(got, body) || req.Header.Get("Authorization") != "Bearer "+c.Token {
			t.Fatalf("packed request %d changed on the wire", index)
		}
	}
}

func TestSocketReceiveTimingDoesNotChangeFirstSecondArrival(t *testing.T) {
	traced := emptySample()
	traced.Status, traced.Wire, traced.SocketReceive, traced.Headers, traced.Ingress = 200, 100, 990, 1001, 1002
	untraced := emptySample()
	untraced.Status, untraced.Wire, untraced.Headers, untraced.Ingress = 200, 200, 700, 700
	report := summarize("start", []sample{traced, untraced}, time.Second)
	if report["arrivedWithin1s"] != 1 || report["socketReceiveSamples"] != 1 {
		t.Fatalf("unexpected arrival or trace counts: %v", report)
	}
	if report["firstSecondWritesToSocketReceiveMs"].(map[string]int64)["p95"] != 890 ||
		report["socketReceiveToNodeHeadersMs"].(map[string]int64)["p95"] != 11 {
		t.Fatalf("wrong timing split: %v", report)
	}
}

func TestPipelineSendsMultipleRequestsBeforeReceivingFirstResponse(t *testing.T) {
	client, server := net.Pipe()
	defer server.Close()
	server.SetDeadline(time.Now().Add(5 * time.Second))
	candidates := []candidate{{Token: "one"}, {Token: "two"}, {Token: "three"}}
	rows := make([]sample, len(candidates))
	var requests []pipelinedRequest
	sharedBody := []byte("{}")
	for index := range candidates {
		rows[index] = emptySample()
		requests = append(requests, pipelineRequest("127.0.0.1", &candidates[index],
			func(*candidate) (string, string, []byte) { return "POST", "/start", sharedBody }, index))
	}
	done := make(chan struct{})
	go func() {
		runPipeline(client, requests, candidates, rows, func(c *candidate, r result) bool { return c.Token == r.AttemptID }, 2, nil, time.Now())
		close(done)
	}()
	reader := bufio.NewReader(server)
	read := func(token string) {
		req, err := http.ReadRequest(reader)
		if err != nil {
			t.Fatal(err)
		}
		if req.Header.Get("Authorization") != "Bearer "+token {
			t.Fatal("request order changed")
		}
		body, err := io.ReadAll(req.Body)
		if err != nil {
			t.Fatal(err)
		}
		if string(body) != string(sharedBody) {
			t.Fatalf("incorrect pipelined body: %q", body)
		}
		req.Body.Close()
	}
	reply := func(token string) {
		body := fmt.Sprintf(`{"success":true,"data":{"attemptId":%q}}`, token)
		if _, err := fmt.Fprintf(server, "HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n%s", len(body), body); err != nil {
			t.Fatal(err)
		}
	}
	read("one")
	read("two")
	reply("one")
	read("three")
	reply("two")
	reply("three")
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("pipeline did not finish")
	}
	for index, row := range rows {
		if row.Status != 200 || row.Wire < 0 || candidates[index].Failed {
			t.Fatalf("invalid response for request %d: %+v", index, row)
		}
	}
}

func TestOpenLoopOffersAllCandidatesBeforeAnyResponse(t *testing.T) {
	const count = 20
	ready := make(chan struct{}, count)
	releaseResponses := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		ready <- struct{}{}
		<-releaseResponses
		fmt.Fprint(w, `{"success":true}`)
	}))
	defer server.Close()
	defer close(releaseResponses)
	candidates := make([]candidate, count)
	finished := make(chan []sample, 1)
	go func() {
		finished <- runOpenLoopPhase(server.Client(), server.URL, candidates,
			func(*candidate) (string, string, []byte) { return "POST", "/start", []byte("{}") },
			func(*candidate, result) bool { return true }, false, time.Now())
	}()
	deadline := time.After(5 * time.Second)
	for range candidates {
		select {
		case <-ready:
		case <-deadline:
			t.Fatal("response handling blocked new requests from reaching the server")
		}
	}
	select {
	case <-finished:
		t.Fatal("phase completed before responses were released")
	default:
	}
}

func TestStartRetriesLostReceiptAndReusesAttempt(t *testing.T) {
	var calls atomic.Int32
	var attempts atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("Authorization") != "Bearer fixture" {
			t.Error("missing candidate identity")
		}
		if calls.Add(1) == 1 {
			attempts.Add(1)
			conn, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error(err)
				return
			}
			conn.Close()
			return
		}
		fmt.Fprint(w, `{"success":true,"data":{"attemptId":"original-attempt"}}`)
	}))
	defer server.Close()

	c := candidate{Token: "fixture"}
	var row sample
	runCandidate(server.Client(), server.URL, &c, &row,
		func(*candidate) (string, string, []byte) { return "POST", "/start", []byte("{}") },
		func(c *candidate, r result) bool {
			c.Attempt = r.AttemptID
			return r.AttemptID == "original-attempt"
		},
		time.Now(), true)

	if calls.Load() != 2 || attempts.Load() != 1 || !row.RetriedStart || row.TransportError == "" || row.Status != 200 || c.Failed {
		t.Fatalf("lost receipt recovery failed: calls=%d attempts=%d row=%+v candidateFailed=%t",
			calls.Load(), attempts.Load(), row, c.Failed)
	}
}
