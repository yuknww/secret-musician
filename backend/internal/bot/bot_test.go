package bot

import (
	"errors"
	"testing"
	"time"
)

func TestRetryDelay(t *testing.T) {
	for _, tc := range []struct {
		err     error
		attempt int
		want    time.Duration
	}{
		{nil, 1, 0},
		{&telegramError{status: 403}, 1, 0},
		{&telegramError{status: 429, retryAfter: 37}, 1, 37 * time.Second},
		{&telegramError{status: 502}, 2, 4 * time.Second},
		{errors.New("connection failed"), 1, 2 * time.Second},
		{errors.New("connection failed"), 8, 0},
	} {
		if got := retryDelay(tc.err, tc.attempt); got != tc.want {
			t.Errorf("error %v attempt %d: retry after %v, want %v", tc.err, tc.attempt, got, tc.want)
		}
	}
}
