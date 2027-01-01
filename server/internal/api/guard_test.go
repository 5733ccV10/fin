package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"fin/server/internal/service"
)

func TestGuard(t *testing.T) {
	router := NewRouter(service.New(nil), "stage")
	fromUI := map[string]string{
		"Origin":       uiOrigin,
		"X-Fin-Env":    "stage",
		"Content-Type": "application/json",
	}

	cases := []struct {
		name    string
		method  string
		path    string
		host    string
		headers map[string]string
		want    int
	}{
		{"health", http.MethodGet, "/api/health", Address, nil, http.StatusOK},
		{"unexpected host", http.MethodGet, "/api/health", "example.com:8080", nil, http.StatusForbidden},
		{"read from another site", http.MethodGet, "/api/health", Address, map[string]string{"Origin": "http://example.com"}, http.StatusForbidden},
		{"preflight", http.MethodOptions, "/api/accounts", Address, map[string]string{"Origin": uiOrigin}, http.StatusNoContent},
		{"preflight from another site", http.MethodOptions, "/api/accounts", Address, map[string]string{"Origin": "http://example.com"}, http.StatusForbidden},
		{"write without an origin", http.MethodPost, "/api/accounts", Address, without(fromUI, "Origin"), http.StatusForbidden},
		{"write without an environment", http.MethodPost, "/api/accounts", Address, without(fromUI, "X-Fin-Env"), http.StatusConflict},
		{"write for another environment", http.MethodPost, "/api/accounts", Address, with(fromUI, "X-Fin-Env", "prod"), http.StatusConflict},
		{"write that isn't JSON", http.MethodPost, "/api/accounts", Address, with(fromUI, "Content-Type", "text/plain"), http.StatusUnsupportedMediaType},
		{"write with an unknown field", http.MethodPost, "/api/accounts", Address, fromUI, http.StatusBadRequest},
		{"unknown address", http.MethodGet, "/api/nothing", Address, nil, http.StatusNotFound},
	}

	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(test.method, test.path, strings.NewReader(`{"surprise": true}`))
			request.Host = test.host
			for name, value := range test.headers {
				request.Header.Set(name, value)
			}
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != test.want {
				t.Fatalf("got %d, want %d: %s", response.Code, test.want, response.Body.String())
			}
		})
	}
}

func with(headers map[string]string, name, value string) map[string]string {
	changed := map[string]string{}
	for key, current := range headers {
		changed[key] = current
	}
	changed[name] = value
	return changed
}

func without(headers map[string]string, name string) map[string]string {
	changed := with(headers, name, "")
	delete(changed, name)
	return changed
}
