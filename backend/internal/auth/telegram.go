package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	ErrMissingInitData = errors.New("missing Telegram initData")
	ErrInvalidHash     = errors.New("invalid Telegram initData signature")
	ErrExpiredInitData = errors.New("expired Telegram initData")
	ErrMissingUser     = errors.New("missing user in Telegram initData")
)

type TelegramUser struct {
	ID        int64  `json:"id"`
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Username  string `json:"username"`
	PhotoURL  string `json:"photo_url"`
}

// ValidateInitData verifies Telegram Mini App WebApp.initData using HMAC-SHA256
// according to https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
func ValidateInitData(initData, botToken string, maxAge time.Duration) (*TelegramUser, error) {
	if strings.TrimSpace(initData) == "" {
		return nil, ErrMissingInitData
	}
	if botToken == "" {
		return nil, errors.New("BOT_TOKEN is not configured")
	}

	vals, err := url.ParseQuery(initData)
	if err != nil {
		return nil, fmt.Errorf("parse initData: %w", err)
	}

	gotHash := vals.Get("hash")
	if gotHash == "" {
		return nil, ErrInvalidHash
	}

	// Build data_check_string from sorted key=value pairs excluding "hash"
	keys := make([]string, 0, len(vals))
	for k := range vals {
		if k == "hash" {
			continue
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)

	lines := make([]string, 0, len(keys))
	for _, k := range keys {
		lines = append(lines, k+"="+vals.Get(k))
	}
	dataCheckString := strings.Join(lines, "\n")

	// secret_key = HMAC_SHA256("WebAppData", bot_token)
	secretMAC := hmac.New(sha256.New, []byte("WebAppData"))
	secretMAC.Write([]byte(botToken))
	secretKey := secretMAC.Sum(nil)

	// expected_hash = HMAC_SHA256(secret_key, data_check_string)
	checkMAC := hmac.New(sha256.New, secretKey)
	checkMAC.Write([]byte(dataCheckString))
	expectedHash := hex.EncodeToString(checkMAC.Sum(nil))

	if !hmac.Equal([]byte(strings.ToLower(gotHash)), []byte(expectedHash)) {
		return nil, ErrInvalidHash
	}

	if maxAge > 0 {
		authDateStr := vals.Get("auth_date")
		authDateSec, err := strconv.ParseInt(authDateStr, 10, 64)
		if err != nil {
			return nil, ErrExpiredInitData
		}
		if time.Since(time.Unix(authDateSec, 0)) > maxAge {
			return nil, ErrExpiredInitData
		}
	}

	userRaw := vals.Get("user")
	if userRaw == "" {
		return nil, ErrMissingUser
	}
	var user TelegramUser
	if err := json.Unmarshal([]byte(userRaw), &user); err != nil {
		return nil, fmt.Errorf("decode user json: %w", err)
	}
	if user.ID == 0 {
		return nil, ErrMissingUser
	}
	return &user, nil
}
