package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/yuknww/secretMusician_bot/backend/internal/auth"
	"github.com/yuknww/secretMusician_bot/backend/internal/bot"
	"github.com/yuknww/secretMusician_bot/backend/internal/config"
	"github.com/yuknww/secretMusician_bot/backend/internal/db"
	"github.com/yuknww/secretMusician_bot/backend/internal/media"
	"github.com/yuknww/secretMusician_bot/backend/internal/ws"
)

type ctxKey string

const ctxUserKey ctxKey = "auth_user"

type Server struct {
	cfg    *config.Config
	repo   *db.Repo
	bot    *bot.Bot
	media  *media.Service
	hub    *ws.Hub
	logger *slog.Logger
}

func NewServer(cfg *config.Config, repo *db.Repo, tgBot *bot.Bot, mediaSvc *media.Service, hub *ws.Hub, logger *slog.Logger) *Server {
	return &Server{
		cfg:    cfg,
		repo:   repo,
		bot:    tgBot,
		media:  mediaSvc,
		hub:    hub,
		logger: logger,
	}
}

func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)

	r.Use(s.corsMiddleware)

	r.Get("/api/health", s.handleHealth)
	r.Get("/ws", s.handleWebSocket)

	r.Route("/api", func(r chi.Router) {
		r.Use(middleware.Timeout(30 * time.Second))
		r.Use(s.authMiddleware)

		// Participant endpoints
		r.Get("/bootstrap", s.handleBootstrap)
		r.Put("/me/profile", s.handleSaveProfile)
		r.Delete("/me/leave", s.handleLeaveGame)

		r.Get("/me/wishlist", s.handleListWishlist)
		r.Post("/me/wishlist", s.handleAddWishlist)
		r.Delete("/me/wishlist/{id}", s.handleDeleteWishlist)

		r.Put("/me/outgoing/delivery", s.handleUpdateDelivery)
		r.Put("/me/outgoing/reveal-message", s.handleUpdateRevealMessage)
		r.Post("/me/incoming/received", s.handleMarkReceived)

		r.Get("/chats/{channel}/messages", s.handleListChatMessages)
		r.Post("/chats/{channel}/messages", s.handleSendChatMessage)

		// Private AVIF Media upload & authenticated stream
		r.Post("/media/upload", s.handleUploadMedia)
		r.Get("/media/{key}", s.handleServeMedia)

		// Admin endpoints
		r.Route("/admin", func(r chi.Router) {
			r.Use(s.requireAdminMiddleware)
			r.Get("/overview", s.handleAdminOverview)
			r.Get("/users", s.handleAdminUsers)
			r.Get("/users/{id}", s.handleAdminUserDetail)
			r.Delete("/users/{id}", s.handleAdminRemoveUser)
			r.Post("/users/{id}/remind", s.handleAdminRemindUser)
			r.Get("/pairs", s.handleAdminPairs)
			r.Get("/exclusions", s.handleAdminListExclusions)
			r.Post("/exclusions", s.handleAdminAddExclusion)
			r.Delete("/exclusions/{id}", s.handleAdminDeleteExclusion)
			r.Put("/settings", s.handleAdminUpdateSettings)
			r.Post("/reveal", s.handleAdminReveal)
			r.Post("/draw", s.handleAdminRunDraw)
			r.Post("/broadcast", s.handleAdminBroadcast)
		})
	})

	return r
}

func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Dev-Telegram-Id, X-Dev-Username, X-Dev-Name")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) authenticateRequest(r *http.Request) (*db.User, error) {
	rawInitData := ""
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authHeader), "tma ") {
		rawInitData = strings.TrimSpace(authHeader[4:])
	} else if q := r.URL.Query().Get("initData"); q != "" {
		rawInitData = q
	}

	var tgUser *auth.TelegramUser
	if rawInitData != "" {
		u, err := auth.ValidateInitData(rawInitData, s.cfg.BotToken, 24*time.Hour)
		if err != nil {
			return nil, err
		}
		tgUser = u
	} else if s.cfg.DevAuthBypass {
		devIDStr := r.Header.Get("X-Dev-Telegram-Id")
		if devIDStr == "" {
			devIDStr = r.URL.Query().Get("devUserId")
		}
		if devIDStr == "" {
			devIDStr = "100001"
		}
		devID, err := strconv.ParseInt(devIDStr, 10, 64)
		if err != nil {
			return nil, errors.New("invalid dev telegram id")
		}
		devUser := r.Header.Get("X-Dev-Username")
		if devUser == "" {
			devUser = "dev_musician"
		}
		devName := r.Header.Get("X-Dev-Name")
		if devName == "" {
			devName = "Даниил"
		}
		tgUser = &auth.TelegramUser{
			ID:        devID,
			FirstName: devName,
			Username:  devUser,
		}
	} else {
		return nil, auth.ErrMissingInitData
	}

	isAdmin := s.cfg.AdminTelegramID[tgUser.ID]
	if s.cfg.DevAuthBypass && tgUser.ID == 100001 {
		isAdmin = true
	}

	user, err := s.repo.UpsertTelegramUser(r.Context(), tgUser.ID, tgUser.Username, tgUser.FirstName, tgUser.PhotoURL, isAdmin)
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (s *Server) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, err := s.authenticateRequest(r)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "Требуется запуск через Telegram Mini App")
			return
		}
		ctx := context.WithValue(r.Context(), ctxUserKey, u)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (s *Server) requireAdminMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u := currentUser(r)
		if u == nil || !u.IsAdmin {
			writeError(w, http.StatusForbidden, "Доступ только для администратора")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func currentUser(r *http.Request) *db.User {
	u, _ := r.Context().Value(ctxUserKey).(*db.User)
	return u
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if err := s.repo.Ping(r.Context()); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database unavailable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":        "ok",
		"media_backend": s.media.BackendName(),
		"bot_enabled":   s.bot.Enabled(),
	})
}

func (s *Server) handleWebSocket(w http.ResponseWriter, r *http.Request) {
	u, err := s.authenticateRequest(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		InsecureSkipVerify: true, // Protected via Telegram initData HMAC auth
	})
	if err != nil {
		s.logger.Warn("websocket accept error", "err", err)
		return
	}
	s.hub.ServeConn(r.Context(), u.ID, conn)
}

func (s *Server) handleUploadMedia(w http.ResponseWriter, r *http.Request) {
	maxBytes := s.media.MaxBytes()
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes+1024*1024)

	if err := r.ParseMultipartForm(maxBytes); err != nil {
		writeError(w, http.StatusBadRequest, "Файл слишком большой или повреждён")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "Не найдено поле file")
		return
	}
	defer file.Close()

	key, sizeBytes, err := s.media.UploadAndConvertAVIF(r.Context(), file)
	if err != nil {
		s.logger.Warn("media upload failed", "err", err)
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"key":        key,
		"size_bytes": sizeBytes,
		"url":        "/api/media/" + key,
		"format":     "avif",
	})
}

func (s *Server) handleServeMedia(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	key := chi.URLParam(r, "key")
	if !media.IsValidKey(key) {
		writeError(w, http.StatusBadRequest, "invalid media key")
		return
	}
	allowed, err := s.repo.CanUserAccessMedia(r.Context(), u.ID, u.IsAdmin, key)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "acl check failed")
		return
	}
	if !allowed {
		writeError(w, http.StatusForbidden, "Нет доступа к этому файлу")
		return
	}
	rc, err := s.media.Open(r.Context(), key)
	if err != nil {
		writeError(w, http.StatusNotFound, "Файл не найден")
		return
	}
	defer rc.Close()

	w.Header().Set("Content-Type", "image/avif")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = io.Copy(w, rc)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	return dec.Decode(dst)
}
