package scheduler

import (
	"context"
	"log/slog"
	"time"

	"github.com/yuknww/secretMusician_bot/backend/internal/bot"
	"github.com/yuknww/secretMusician_bot/backend/internal/db"
	"github.com/yuknww/secretMusician_bot/backend/internal/ws"
)

type Scheduler struct {
	repo   *db.Repo
	bot    *bot.Bot
	hub    *ws.Hub
	logger *slog.Logger
}

func New(repo *db.Repo, tgBot *bot.Bot, hub *ws.Hub, logger *slog.Logger) *Scheduler {
	return &Scheduler{repo: repo, bot: tgBot, hub: hub, logger: logger}
}

func (s *Scheduler) Start(ctx context.Context) {
	ticker := time.NewTicker(30 * time.Second)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				s.tick(ctx)
			}
		}
	}()
}

func (s *Scheduler) tick(ctx context.Context) {
	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		return
	}
	now := time.Now()

	// 1. Auto-draw when draw_at is reached
	if settings.Phase == db.PhaseRegistration && settings.AutoDraw && settings.DrawAt != nil && !now.Before(*settings.DrawAt) {
		results, err := s.repo.ExecuteDraw(ctx)
		if err != nil {
			s.logger.Warn("auto-draw skipped or failed", "err", err)
			return
		}
		s.logger.Info("auto-draw completed", "pairs", len(results))
		for _, r := range results {
			s.bot.NotifyDrawDone(r.GiverTelegramID, r.RecipientName)
		}
		s.hub.BroadcastAll(ws.Event{Type: "phase_changed", Payload: map[string]string{"phase": db.PhaseActive}})
		return
	}

	// 2. Auto-reveal when reveal_at is reached
	if settings.Phase == db.PhaseActive &&
		(settings.RevealMode == db.RevealModeDate || settings.RevealMode == db.RevealModeDateOrReceived) &&
		settings.RevealAt != nil && !now.Before(*settings.RevealAt) {
		if err := s.repo.SetPhase(ctx, db.PhaseRevealed); err != nil {
			s.logger.Warn("auto-reveal failed", "err", err)
			return
		}
		s.logger.Info("auto-reveal activated")
		ids, err := s.repo.ListTelegramIDsByAudience(ctx, "all")
		if err == nil {
			for _, id := range ids {
				s.bot.NotifyRevealOpened(id)
			}
		}
		s.hub.BroadcastAll(ws.Event{Type: "phase_changed", Payload: map[string]string{"phase": db.PhaseRevealed}})
	}
}
