package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	sendTimeout = 60 * time.Second
	maxBody     = 10 << 20 // 10 MB shown; the rest is cut off
)

// Header is one request or response header. Multi-valued response headers
// come back as one Header per value.
type Header struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}

// SendRequest is a prepared request: variables filled in, auth in the headers.
type SendRequest struct {
	Method  string   `json:"method"`
	URL     string   `json:"url"`
	Headers []Header `json:"headers"`
	Body    *string  `json:"body"`
}

// SendResult has the same shape as the web app's SendResult (shared/src/types.ts).
type SendResult struct {
	Status     int      `json:"status"`
	StatusText string   `json:"statusText"`
	DurationMs int64    `json:"durationMs"`
	Size       int      `json:"size"`
	Truncated  bool     `json:"truncated"`
	FinalURL   string   `json:"finalUrl"`
	Headers    []Header `json:"headers"`
	Body       string   `json:"body"`
}

// Parkha is the service the frontend calls. Requests go straight from this
// machine: no CORS, no proxy, so localhost and LAN addresses work and headers
// such as Host and User-Agent are sent as written.
type Parkha struct{}

// Send sends the request and returns the response. A non-2xx status is a
// result, not an error; only failing to get a response is an error.
func (p *Parkha) Send(req SendRequest) (*SendResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), sendTimeout)
	defer cancel()
	return send(ctx, req)
}

func send(ctx context.Context, req SendRequest) (*SendResult, error) {
	method := strings.ToUpper(strings.TrimSpace(req.Method))
	if method == "" {
		method = http.MethodGet
	}
	var body io.Reader
	if req.Body != nil && method != http.MethodGet && method != http.MethodHead {
		body = strings.NewReader(*req.Body)
	}
	hr, err := http.NewRequestWithContext(ctx, method, req.URL, body)
	if err != nil {
		return nil, fmt.Errorf("that URL isn't valid: %w", err)
	}
	if hr.URL.Scheme != "http" && hr.URL.Scheme != "https" {
		return nil, errors.New("only http and https URLs can be sent")
	}
	userSetEncoding := false
	for _, h := range req.Headers {
		if strings.EqualFold(h.Key, "Host") {
			// Go ignores a Host header; the field is what gets sent.
			hr.Host = h.Value
			continue
		}
		if strings.EqualFold(h.Key, "Accept-Encoding") {
			userSetEncoding = true
		}
		hr.Header.Add(h.Key, h.Value)
	}

	started := time.Now()
	res, err := http.DefaultClient.Do(hr)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, errors.New("the request timed out after 60 seconds")
		}
		return nil, fmt.Errorf("request failed: %w", err)
	}
	defer res.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(res.Body, maxBody+1))
	if err != nil {
		return nil, fmt.Errorf("reading the response failed: %w", err)
	}
	truncated := len(raw) > maxBody
	if truncated {
		raw = raw[:maxBody]
	}
	// With Accept-Encoding set by the user Go stops decompressing; do it here so
	// the body is readable. The Content-Encoding header is still shown as sent.
	if userSetEncoding && strings.EqualFold(res.Header.Get("Content-Encoding"), "gzip") {
		if zr, zerr := gzip.NewReader(bytes.NewReader(raw)); zerr == nil {
			if plain, rerr := io.ReadAll(io.LimitReader(zr, maxBody)); rerr == nil || len(plain) > 0 {
				raw = plain
			}
		}
	}
	duration := time.Since(started).Milliseconds()

	headers := []Header{}
	for k, vs := range res.Header {
		for _, v := range vs {
			headers = append(headers, Header{Key: k, Value: v})
		}
	}
	statusText := strings.TrimSpace(strings.TrimPrefix(res.Status, fmt.Sprint(res.StatusCode)))
	return &SendResult{
		Status:     res.StatusCode,
		StatusText: statusText,
		DurationMs: duration,
		Size:       len(raw),
		Truncated:  truncated,
		FinalURL:   res.Request.URL.String(),
		Headers:    headers,
		Body:       string(raw),
	}, nil
}
