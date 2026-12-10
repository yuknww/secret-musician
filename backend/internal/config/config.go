package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port            string
	DatabaseURL     string
	BotToken        string
	WebAppURL       string
	AdminTelegramID map[int64]bool
	DevAuthBypass   bool
	MaxUploadMB     int64
	AVIFQuality     int

	// Selectel S3 (optional; when S3Endpoint or S3Bucket is empty, local disk fallback is used)
	S3Endpoint       string
	S3Region         string
	S3Bucket         string
	S3KeyPrefix      string
	S3AccessKey      string
	S3SecretKey      string
	S3ForcePathStyle bool
	LocalMediaDir    string
}

func Load() (*Config, error) {
	// Load .env from repo root or current directory if present (ignored in Docker when env vars are injected)
	_ = godotenv.Load("../.env", ".env")

	cfg := &Config{
		Port:             getEnv("PORT", "8080"),
		DatabaseURL:      os.Getenv("DATABASE_URL"),
		BotToken:         strings.TrimSpace(os.Getenv("BOT_TOKEN")),
		WebAppURL:        strings.TrimRight(strings.TrimSpace(os.Getenv("WEBAPP_URL")), "/"),
		AdminTelegramID:  parseIDSet(os.Getenv("ADMIN_TELEGRAM_IDS")),
		DevAuthBypass:    parseBool(os.Getenv("DEV_AUTH_BYPASS"), false),
		MaxUploadMB:      parseInt64(os.Getenv("MAX_UPLOAD_MB"), 15),
		AVIFQuality:      int(parseInt64(os.Getenv("AVIF_QUALITY"), 60)),
		S3Endpoint:       strings.TrimRight(strings.TrimSpace(os.Getenv("S3_ENDPOINT")), "/"),
		S3Region:         getEnv("S3_REGION", "ru-1"),
		S3Bucket:         strings.TrimSpace(os.Getenv("S3_BUCKET")),
		S3KeyPrefix:      strings.Trim(strings.TrimSpace(os.Getenv("S3_KEY_PREFIX")), "/"),
		S3AccessKey:      strings.TrimSpace(os.Getenv("S3_ACCESS_KEY")),
		S3SecretKey:      strings.TrimSpace(os.Getenv("S3_SECRET_KEY")),
		S3ForcePathStyle: parseBool(os.Getenv("S3_FORCE_PATH_STYLE"), true),
		LocalMediaDir:    getEnv("LOCAL_MEDIA_DIR", "./data/media"),
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.AVIFQuality < 20 || cfg.AVIFQuality > 95 {
		cfg.AVIFQuality = 60
	}
	if cfg.MaxUploadMB < 1 || cfg.MaxUploadMB > 50 {
		cfg.MaxUploadMB = 15
	}
	return cfg, nil
}

func (c *Config) UseS3() bool {
	return c.S3Endpoint != "" && c.S3Bucket != "" && c.S3AccessKey != "" && c.S3SecretKey != ""
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func parseBool(v string, fallback bool) bool {
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(strings.TrimSpace(v))
	if err != nil {
		return fallback
	}
	return b
}

func parseInt64(v string, fallback int64) int64 {
	if v == "" {
		return fallback
	}
	n, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
	if err != nil {
		return fallback
	}
	return n
}

func parseIDSet(v string) map[int64]bool {
	res := make(map[int64]bool)
	for _, part := range strings.Split(v, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if id, err := strconv.ParseInt(part, 10, 64); err == nil {
			res[id] = true
		}
	}
	return res
}
