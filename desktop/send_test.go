package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func ptr(s string) *string { return &s }

func TestSendRoundTrip(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b := new(bytes.Buffer)
		b.ReadFrom(r.Body)
		w.Header().Add("Set-Cookie", "a=1")
		w.Header().Add("Set-Cookie", "b=2")
		w.WriteHeader(201)
		w.Write([]byte(r.Method + " " + r.URL.RequestURI() + " " + r.Header.Get("X-A") + " " + r.Header.Get("User-Agent") + " " + b.String()))
	}))
	defer srv.Close()
	res, err := send(context.Background(), SendRequest{
		Method:  "POST",
		URL:     srv.URL + "/p?x=1",
		Headers: []Header{{"X-A", "yes"}, {"User-Agent", "parkha-test"}},
		Body:    ptr("hi"),
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Status != 201 || res.Body != "POST /p?x=1 yes parkha-test hi" {
		t.Fatalf("got %d %q", res.Status, res.Body)
	}
	cookies := 0
	for _, h := range res.Headers {
		if h.Key == "Set-Cookie" {
			cookies++
		}
	}
	if cookies != 2 {
		t.Fatalf("want both Set-Cookie values, got %d", cookies)
	}
}

func TestHostOverride(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(r.Host)) }))
	defer srv.Close()
	res, err := send(context.Background(), SendRequest{Method: "GET", URL: srv.URL, Headers: []Header{{"Host", "api.example.test"}}})
	if err != nil || res.Body != "api.example.test" {
		t.Fatalf("host not overridden: %v %+v", err, res)
	}
}

func TestSizeCap(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(strings.Repeat("a", maxBody+100)))
	}))
	defer srv.Close()
	res, err := send(context.Background(), SendRequest{Method: "GET", URL: srv.URL})
	if err != nil || !res.Truncated || res.Size != maxBody {
		t.Fatalf("cap not applied: %v %+v", err, res)
	}
}

func TestTimeout(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { time.Sleep(500 * time.Millisecond) }))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := send(ctx, SendRequest{Method: "GET", URL: srv.URL}); err == nil || !strings.Contains(err.Error(), "timed out") {
		t.Fatalf("want timeout error, got %v", err)
	}
}

func TestGzipWhenUserSetsAcceptEncoding(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Encoding", "gzip")
		zw := gzip.NewWriter(w)
		zw.Write([]byte("plain text"))
		zw.Close()
	}))
	defer srv.Close()
	res, err := send(context.Background(), SendRequest{Method: "GET", URL: srv.URL, Headers: []Header{{"Accept-Encoding", "gzip"}}})
	if err != nil || res.Body != "plain text" {
		t.Fatalf("not decompressed: %v %+v", err, res)
	}
}

func TestRejectsOtherSchemes(t *testing.T) {
	if _, err := send(context.Background(), SendRequest{Method: "GET", URL: "file:///etc/passwd"}); err == nil {
		t.Fatal("file:// must be refused")
	}
}

func TestRedirectIsFollowed(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/a" {
			http.Redirect(w, r, "/b", http.StatusFound)
			return
		}
		w.Write([]byte("done"))
	}))
	defer srv.Close()
	res, err := send(context.Background(), SendRequest{Method: "GET", URL: srv.URL + "/a"})
	if err != nil || res.Body != "done" || !strings.HasSuffix(res.FinalURL, "/b") {
		t.Fatalf("redirect: %v %+v", err, res)
	}
}
