package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/url"
	"sort"
	"strings"
	"testing"
	"time"
)

func signInitData(t *testing.T, params map[string]string, botToken string) string {
	t.Helper()
	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var lines []string
	for _, k := range keys {
		lines = append(lines, k+"="+params[k])
	}
	secret := hmac.New(sha256.New, []byte("WebAppData"))
	secret.Write([]byte(botToken))
	mac := hmac.New(sha256.New, secret.Sum(nil))
	mac.Write([]byte(strings.Join(lines, "\n")))
	hash := hex.EncodeToString(mac.Sum(nil))

	q := url.Values{}
	for k, v := range params {
		q.Set(k, v)
	}
	q.Set("hash", hash)
	return q.Encode()
}

func TestValidateInitDataValid(t *testing.T) {
	token := "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
	now := fmt.Sprintf("%d", time.Now().Unix())
	raw := signInitData(t, map[string]string{
		"auth_date": now,
		"query_id":  "AAHdF6IQAAAAAN0XohDhrOrc",
		"user":      `{"id":424242,"first_name":"Даниил","last_name":"Соколов","username":"daniil_gtr"}`,
	}, token)

	u, err := ValidateInitData(raw, token, 24*time.Hour)
	if err != nil {
		t.Fatalf("expected valid initData, got error: %v", err)
	}
	if u.ID != 424242 || u.Username != "daniil_gtr" {
		t.Fatalf("unexpected user: %+v", u)
	}
}

func TestValidateInitDataTampered(t *testing.T) {
	token := "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
	raw := signInitData(t, map[string]string{
		"auth_date": fmt.Sprintf("%d", time.Now().Unix()),
		"user":      `{"id":424242,"first_name":"Даниил"}`,
	}, token)
	raw = strings.Replace(raw, "424242", "999999", 1)

	if _, err := ValidateInitData(raw, token, 24*time.Hour); err != ErrInvalidHash {
		t.Fatalf("expected ErrInvalidHash, got %v", err)
	}
}

func TestValidateInitDataExpired(t *testing.T) {
	token := "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
	old := fmt.Sprintf("%d", time.Now().Add(-48*time.Hour).Unix())
	raw := signInitData(t, map[string]string{
		"auth_date": old,
		"user":      `{"id":424242,"first_name":"Даниил"}`,
	}, token)

	if _, err := ValidateInitData(raw, token, 24*time.Hour); err != ErrExpiredInitData {
		t.Fatalf("expected ErrExpiredInitData, got %v", err)
	}
}
