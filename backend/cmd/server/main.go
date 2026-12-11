package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/yuknww/secretMusician_bot/backend/internal/api"
	"github.com/yuknww/secretMusician_bot/backend/internal/bot"
	"github.com/yuknww/secretMusician_bot/backend/internal/config"
	"github.com/yuknww/secretMusician_bot/backend/internal/db"
	"github.com/yuknww/secretMusician_bot/backend/internal/media"
	"github.com/yuknww/secretMusician_bot/backend/internal/scheduler"
	"github.com/yuknww/secretMusician_bot/backend/internal/ws"
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("failed to load config", "err", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("failed to connect to PostgreSQL", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		logger.Error("PostgreSQL ping failed", "err", err)
		os.Exit(1)
	}

	if err := db.RunMigrations(ctx, pool); err != nil {
		logger.Error("database migrations failed", "err", err)
		os.Exit(1)
	}
	logger.Info("PostgreSQL connected and migrations applied")

	mediaSvc, err := media.NewService(ctx, cfg)
	if err != nil {
		logger.Error("failed to initialize media service", "err", err)
		os.Exit(1)
	}
	logger.Info("media service initialized", "backend", mediaSvc.BackendName(), "avif_quality", cfg.AVIFQuality)

	repo := db.NewRepo(pool)
	hub := ws.NewHub(logger)
	tgBot := bot.New(cfg.BotToken, cfg.WebAppURL, logger)
	tgBot.Start(ctx, repo)

	sched := scheduler.New(repo, tgBot, hub, logger)
	sched.Start(ctx)

	apiServer := api.NewServer(cfg, repo, tgBot, mediaSvc, hub, logger)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           apiServer.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		logger.Info("HTTP server listening", "addr", httpSrv.Addr, "dev_auth_bypass", cfg.DevAuthBypass)
		if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("HTTP server error", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down gracefully...")

	shutCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpSrv.Shutdown(shutCtx)
	logger.Info("shutdown complete")
}
