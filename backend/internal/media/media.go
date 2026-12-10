package media

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/yuknww/secretMusician_bot/backend/internal/config"
)

var validKeyRe = regexp.MustCompile(`^[a-f0-9]{32}\.avif$`)

// Store abstracts binary AVIF storage across Selectel S3 and local disk fallback.
type Store interface {
	Put(ctx context.Context, key string, data []byte, contentType string) error
	Get(ctx context.Context, key string) (io.ReadCloser, error)
	BackendName() string
}

type Service struct {
	store       Store
	avifQuality int
	maxBytes    int64
}

func NewService(ctx context.Context, cfg *config.Config) (*Service, error) {
	var st Store
	if cfg.UseS3() {
		s3Store, err := NewS3Store(ctx, cfg)
		if err != nil {
			return nil, fmt.Errorf("init Selectel S3 store: %w", err)
		}
		st = s3Store
	} else {
		localStore, err := NewLocalStore(cfg.LocalMediaDir)
		if err != nil {
			return nil, fmt.Errorf("init local media store: %w", err)
		}
		st = localStore
	}

	return &Service{
		store:       st,
		avifQuality: cfg.AVIFQuality,
		maxBytes:    cfg.MaxUploadMB * 1024 * 1024,
	}, nil
}

func (s *Service) BackendName() string {
	return s.store.BackendName()
}

func (s *Service) MaxBytes() int64 {
	return s.maxBytes
}

// UploadAndConvertAVIF reads raw image bytes, converts them to stripped <=1600px AVIF
// using libvips (with AV1 encoder), and persists the AVIF object to Selectel S3 (or local fallback).
func (s *Service) UploadAndConvertAVIF(ctx context.Context, r io.Reader) (key string, sizeBytes int, err error) {
	raw, err := io.ReadAll(io.LimitReader(r, s.maxBytes+1))
	if err != nil {
		return "", 0, fmt.Errorf("read upload: %w", err)
	}
	if int64(len(raw)) > s.maxBytes {
		return "", 0, fmt.Errorf("файл слишком большой (максимум %d МБ)", s.maxBytes/(1024*1024))
	}
	if len(raw) == 0 {
		return "", 0, errors.New("пустой файл")
	}

	avifBytes, err := ConvertToAVIF(ctx, raw, s.avifQuality)
	if err != nil {
		return "", 0, err
	}

	key, err = newAVIFKey()
	if err != nil {
		return "", 0, err
	}
	if err := s.store.Put(ctx, key, avifBytes, "image/avif"); err != nil {
		return "", 0, fmt.Errorf("store avif: %w", err)
	}
	return key, len(avifBytes), nil
}

func (s *Service) Open(ctx context.Context, key string) (io.ReadCloser, error) {
	if !IsValidKey(key) {
		return nil, errors.New("invalid media key")
	}
	return s.store.Get(ctx, key)
}

func IsValidKey(key string) bool {
	return validKeyRe.MatchString(key)
}

func newAVIFKey() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]) + ".avif", nil
}

// ConvertToAVIF converts JPEG/PNG/WebP/HEIC/AVIF input to an auto-rotated, EXIF-stripped
// AVIF image fitting within 1600x1600 (sharp enough for WB/Ozon/YM barcodes at minimal size).
func ConvertToAVIF(ctx context.Context, input []byte, quality int) ([]byte, error) {
	if quality < 20 || quality > 95 {
		quality = 60
	}

	tmpDir, err := os.MkdirTemp("", "sm-avif-*")
	if err != nil {
		return nil, fmt.Errorf("create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	inPath := filepath.Join(tmpDir, "input")
	outPath := filepath.Join(tmpDir, "output.avif")

	if err := os.WriteFile(inPath, input, 0o600); err != nil {
		return nil, fmt.Errorf("write temp input: %w", err)
	}

	outSpec := fmt.Sprintf("%s[Q=%d,strip,compression=av1,effort=4]", outPath, quality)
	cmd := exec.CommandContext(ctx, "vipsthumbnail", inPath, "--size", "1600x1600>", "-o", outSpec)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return nil, fmt.Errorf("не удалось обработать изображение (AVIF): %s", msg)
	}

	avifBytes, err := os.ReadFile(outPath)
	if err != nil {
		return nil, fmt.Errorf("read avif output: %w", err)
	}
	if len(avifBytes) < 12 || !bytes.Contains(avifBytes[:32], []byte("ftyp")) {
		return nil, errors.New("invalid AVIF output header")
	}
	return avifBytes, nil
}

// =============================================================================
// Selectel S3 Store (S3-compatible via aws-sdk-go-v2)
// =============================================================================

type S3Store struct {
	client    *s3.Client
	bucket    string
	keyPrefix string
}

// NewS3Store создаёт клиент хранилища и настраивает префикс ключей медиа.
func NewS3Store(ctx context.Context, cfg *config.Config) (*S3Store, error) {
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx,
		awsconfig.WithRegion(cfg.S3Region),
		awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(cfg.S3AccessKey, cfg.S3SecretKey, "")),
	)
	if err != nil {
		return nil, err
	}

	client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		o.BaseEndpoint = aws.String(cfg.S3Endpoint)
		o.UsePathStyle = cfg.S3ForcePathStyle
	})

	prefix := cfg.S3KeyPrefix
	if prefix != "" {
		prefix += "/"
	}

	return &S3Store{
		client:    client,
		bucket:    cfg.S3Bucket,
		keyPrefix: prefix,
	}, nil
}

func (s *S3Store) BackendName() string { return "selectel-s3" }

func (s *S3Store) Put(ctx context.Context, key string, data []byte, contentType string) error {
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:      aws.String(s.bucket),
		Key:         aws.String(s.keyPrefix + key),
		Body:        bytes.NewReader(data),
		ContentType: aws.String(contentType),
	})
	return err
}

func (s *S3Store) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	out, err := s.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(s.keyPrefix + key),
	})
	if err != nil {
		return nil, err
	}
	return out.Body, nil
}

// =============================================================================
// Local Disk Fallback Store (used when Selectel S3 env vars are not set yet)
// =============================================================================

type LocalStore struct {
	dir string
}

func NewLocalStore(dir string) (*LocalStore, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &LocalStore{dir: dir}, nil
}

func (l *LocalStore) BackendName() string { return "local-disk" }

func (l *LocalStore) Put(_ context.Context, key string, data []byte, _ string) error {
	if !IsValidKey(key) {
		return errors.New("invalid key")
	}
	return os.WriteFile(filepath.Join(l.dir, key), data, 0o600)
}

func (l *LocalStore) Get(_ context.Context, key string) (io.ReadCloser, error) {
	if !IsValidKey(key) {
		return nil, errors.New("invalid key")
	}
	return os.Open(filepath.Join(l.dir, key))
}
