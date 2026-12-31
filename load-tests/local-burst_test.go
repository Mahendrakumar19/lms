package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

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
