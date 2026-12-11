package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yuknww/secretMusician_bot/backend/internal/db"
	"github.com/yuknww/secretMusician_bot/backend/internal/draw"
	"github.com/yuknww/secretMusician_bot/backend/internal/ws"
)

func (s *Server) handleAdminOverview(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "settings error")
		return
	}
	users, err := s.repo.ListAdminUsers(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "users error")
		return
	}
	exclusions, err := s.repo.ListExclusions(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "exclusions error")
		return
	}

	sentCount, atPVZCount, receivedCount := 0, 0, 0
	userIDs := make([]int64, 0, len(users))
	for _, u := range users {
		userIDs = append(userIDs, u.ID)
		if u.OutgoingStatus != db.GiftPreparing {
			sentCount++
		}
		if u.OutgoingStatus == db.GiftAtPVZ || u.OutgoingStatus == db.GiftReceived {
			atPVZCount++
		}
		if u.IncomingStatus == db.GiftReceived {
			receivedCount++
		}
	}

	drawEx := make([]draw.Exclusion, 0, len(exclusions))
	for _, ex := range exclusions {
		drawEx = append(drawEx, draw.Exclusion{A: ex.UserAID, B: ex.UserBID})
	}
	var drawErr error = db.ErrDrawCompleted
	if settings.Phase == db.PhaseRegistration {
		drawErr = draw.CanSolve(userIDs, drawEx)
	}
	pending, failed, err := s.repo.DrawNotificationCounts(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "notification counts error")
		return
	}
	drawErrMsg := ""
	if drawErr != nil {
		drawErrMsg = drawErr.Error()
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"settings":       settings,
		"total_users":    len(users),
		"sent_count":     sentCount,
		"at_pvz_count":   atPVZCount,
		"received_count": receivedCount,
		"exclusions_cnt": len(exclusions),
		"draw_pending":   pending,
		"draw_failed":    failed,
		"can_draw":       drawErr == nil,
		"draw_error":     drawErrMsg,
		"media_backend":  s.media.BackendName(),
	})
}

func (s *Server) handleAdminUsers(w http.ResponseWriter, r *http.Request) {
	users, err := s.repo.ListAdminUsers(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list users")
		return
	}
	writeJSON(w, http.StatusOK, users)
}

func (s *Server) handleAdminUserDetail(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid user id")
		return
	}
	u, err := s.repo.GetUserByID(ctx, id)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Участник не найден")
			return
		}
		writeError(w, http.StatusInternalServerError, "load user error")
		return
	}
	wl, _ := s.repo.ListWishlist(ctx, id)
	outA, _ := s.repo.GetAssignmentByGiver(ctx, id)
	inA, _ := s.repo.GetAssignmentByRecipient(ctx, id)

	var giftsToName, receivesFromName string
	if outA != nil {
		if t, err := s.repo.GetUserByID(ctx, outA.RecipientID); err == nil {
			giftsToName = t.FullName
		}
	}
	if inA != nil {
		if g, err := s.repo.GetUserByID(ctx, inA.GiverID); err == nil {
			receivesFromName = g.FullName
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"user":               u,
		"wishlist":           wl,
		"outgoing":           outA,
		"incoming":           inA,
		"gifts_to_name":      giftsToName,
		"receives_from_name": receivesFromName,
	})
}

func (s *Server) handleAdminRemoveUser(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid id")
		return
	}
	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "settings error")
		return
	}
	if settings.Phase != db.PhaseRegistration {
		writeError(w, http.StatusConflict, "Удалять участников можно только до жеребьёвки")
		return
	}
	if err := s.repo.RemoveParticipant(ctx, id); err != nil {
		if errors.Is(err, db.ErrRegistrationClosed) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "remove error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAdminRemindUser(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid id")
		return
	}
	var body struct {
		Message string `json:"message"`
	}
	_ = decodeJSON(r, &body)
	msg := strings.TrimSpace(body.Message)
	if msg == "" {
		msg = "Привет! Напоминаем про «Тайного Музыканта» 🎄 Загляни в мини-приложение и не забудь отметить статус подарка!"
	}

	u, err := s.repo.GetUserByID(ctx, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "Участник не найден")
		return
	}
	s.bot.SendCustomMessage(u.TelegramID, msg)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAdminPairs(w http.ResponseWriter, r *http.Request) {
	pairs, err := s.repo.ListAdminPairs(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load pairs")
		return
	}
	writeJSON(w, http.StatusOK, pairs)
}

func (s *Server) handleAdminListExclusions(w http.ResponseWriter, r *http.Request) {
	list, err := s.repo.ListExclusions(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load exclusions")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) handleAdminAddExclusion(w http.ResponseWriter, r *http.Request) {
	var body struct {
		UserAID int64  `json:"user_a_id"`
		UserBID int64  `json:"user_b_id"`
		Reason  string `json:"reason"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	ex, err := s.repo.AddExclusion(r.Context(), body.UserAID, body.UserBID, strings.TrimSpace(body.Reason))
	if errors.Is(err, db.ErrRegistrationClosed) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, ex)
}

func (s *Server) handleAdminDeleteExclusion(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid id")
		return
	}
	if err := s.repo.DeleteExclusion(r.Context(), id); err != nil {
		if errors.Is(err, db.ErrRegistrationClosed) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "delete failed")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAdminUpdateSettings(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Title        string  `json:"title"`
		Greeting     string  `json:"greeting"`
		BudgetMin    string  `json:"budget_min"`
		BudgetMax    string  `json:"budget_max"`
		DrawAt       *string `json:"draw_at"`
		AutoDraw     bool    `json:"auto_draw"`
		SendDeadline *string `json:"send_deadline"`
		RevealAt     *string `json:"reveal_at"`
		RevealMode   string  `json:"reveal_mode"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}

	drawAt, err := parseOptionalTimestamp(body.DrawAt)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Некорректная дата жеребьёвки")
		return
	}
	revealAt, err := parseOptionalTimestamp(body.RevealAt)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Некорректная дата раскрытия")
		return
	}

	switch body.RevealMode {
	case db.RevealModeDateOrReceived, db.RevealModeDate, db.RevealModeReceived, db.RevealModeManual:
	default:
		body.RevealMode = db.RevealModeDateOrReceived
	}

	if body.AutoDraw && drawAt == nil {
		writeError(w, http.StatusBadRequest, "Укажи время автоматической жеребьёвки")
		return
	}
	if body.RevealMode == db.RevealModeDate && revealAt == nil {
		writeError(w, http.StatusBadRequest, "Укажи дату раскрытия")
		return
	}
	if (body.RevealMode == db.RevealModeDate || body.RevealMode == db.RevealModeDateOrReceived) && revealAt != nil && drawAt != nil && !revealAt.After(*drawAt) {
		writeError(w, http.StatusBadRequest, "Раскрытие должно быть позже жеребьёвки")
		return
	}
	updated, err := s.repo.UpdateSettings(r.Context(), db.UpdateSettingsInput{
		Title:        defaultStr(body.Title, "Тайный Музыкант"),
		Greeting:     strings.TrimSpace(body.Greeting),
		BudgetMin:    strings.TrimSpace(body.BudgetMin),
		BudgetMax:    strings.TrimSpace(body.BudgetMax),
		DrawAt:       drawAt,
		AutoDraw:     body.AutoDraw,
		SendDeadline: body.SendDeadline,
		RevealAt:     revealAt,
		RevealMode:   body.RevealMode,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось сохранить настройки")
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleAdminReveal(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if err := s.repo.Reveal(ctx, false); err != nil {
		if errors.Is(err, db.ErrRevealUnavailable) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "Не удалось открыть конверты")
		return
	}
	if ids, err := s.repo.ListTelegramIDsByAudience(ctx, "all"); err == nil {
		for _, id := range ids {
			s.bot.NotifyRevealOpened(id)
		}
	}
	s.hub.BroadcastAll(ws.Event{Type: "phase_changed", Payload: map[string]string{"phase": db.PhaseRevealed}})
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAdminRunDraw(w http.ResponseWriter, r *http.Request) {
	count, err := s.repo.ExecuteDraw(r.Context(), false)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrDrawCompleted):
			writeError(w, http.StatusConflict, err.Error())
		case errors.Is(err, draw.ErrTooFewParticipants), errors.Is(err, draw.ErrNoValidAssignment):
			writeError(w, http.StatusBadRequest, err.Error())
		default:
			s.logger.Error("draw failed", "err", err)
			writeError(w, http.StatusInternalServerError, "Не удалось подтвердить результат. Обнови список пар.")
		}
		return
	}
	s.hub.BroadcastAll(ws.Event{Type: "phase_changed", Payload: map[string]string{"phase": db.PhaseActive}})
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "pairs_count": count})
}

func (s *Server) handleAdminBroadcast(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var body struct {
		Audience string `json:"audience"` // all | not_sent | not_received
		Message  string `json:"message"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	msg := strings.TrimSpace(body.Message)
	if msg == "" {
		writeError(w, http.StatusBadRequest, "Введите текст рассылки")
		return
	}
	ids, err := s.repo.ListTelegramIDsByAudience(ctx, body.Audience)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load recipients")
		return
	}
	for _, tgID := range ids {
		s.bot.SendCustomMessage(tgID, msg)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"count": len(ids),
	})
}

func parseOptionalTimestamp(s *string) (*time.Time, error) {
	if s == nil || strings.TrimSpace(*s) == "" {
		return nil, nil
	}
	raw := strings.TrimSpace(*s)
	layouts := []string{
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, raw); err == nil {
			return &t, nil
		}
	}
	return nil, errors.New("invalid timestamp format")
}

func defaultStr(v, fallback string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return fallback
	}
	return v
}
