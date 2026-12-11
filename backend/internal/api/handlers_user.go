package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yuknww/secretMusician_bot/backend/internal/db"
	"github.com/yuknww/secretMusician_bot/backend/internal/media"
	"github.com/yuknww/secretMusician_bot/backend/internal/ws"
)

func (s *Server) handleBootstrap(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load game settings")
		return
	}

	previews, err := s.repo.ListRegisteredPreviews(ctx, me.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load participants")
		return
	}

	myWishlist, err := s.repo.ListWishlist(ctx, me.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load wishlist")
		return
	}

	var outgoing *db.OutgoingView
	var incoming *db.IncomingView
	var revealedSanta *db.RevealedSanta
	canReveal := false
	unreadRecipient, unreadSanta := 0, 0

	if settings.Phase != db.PhaseRegistration && me.IsRegistered {
		if outA, err := s.repo.GetAssignmentByGiver(ctx, me.ID); err == nil {
			if recUser, err := s.repo.GetUserByID(ctx, outA.RecipientID); err == nil {
				recWishlist, _ := s.repo.ListWishlist(ctx, recUser.ID)
				outgoing = &db.OutgoingView{

					GiftStatus:        outA.GiftStatus,
					DeliveryService:   outA.DeliveryService,
					DeliveryCode:      outA.DeliveryCode,
					DeliveryComment:   outA.DeliveryComment,
					DeliveryPhotoKey:  outA.DeliveryPhotoKey,
					DeliveryPhotoSize: outA.DeliveryPhotoSize,
					SentAt:            outA.SentAt,
					PickupReadyAt:     outA.PickupReadyAt,
					ReceivedAt:        outA.ReceivedAt,
					RevealMessage:     outA.RevealMessage,
					Recipient: db.RecipientCard{
						ID:           recUser.ID,
						FullName:     recUser.FullName,
						Username:     recUser.Username,
						Phone:        recUser.Phone,
						Instrument:   recUser.Instrument,
						ClothingSize: recUser.ClothingSize,
						HomeAddress:  recUser.HomeAddress,
						PvzAddresses: recUser.PvzAddresses,
						Wishes:       recUser.Wishes,
						AntiWishes:   recUser.AntiWishes,
					},
					Wishlist: recWishlist,
				}
			}
		}

		if inA, err := s.repo.GetAssignmentByRecipient(ctx, me.ID); err == nil {
			incoming = &db.IncomingView{

				GiftStatus:        inA.GiftStatus,
				DeliveryService:   inA.DeliveryService,
				DeliveryCode:      inA.DeliveryCode,
				DeliveryComment:   inA.DeliveryComment,
				DeliveryPhotoKey:  inA.DeliveryPhotoKey,
				DeliveryPhotoSize: inA.DeliveryPhotoSize,
				SentAt:            inA.SentAt,
				PickupReadyAt:     inA.PickupReadyAt,
				ReceivedAt:        inA.ReceivedAt,
			}

			canReveal = isRevealAllowed(settings, inA)
			if canReveal {
				if giver, err := s.repo.GetUserByID(ctx, inA.GiverID); err == nil {
					revealedSanta = &db.RevealedSanta{
						FullName:      giver.FullName,
						Username:      giver.Username,
						Instrument:    giver.Instrument,
						RevealMessage: inA.RevealMessage,
					}
				}
			}
		}

		unreadRecipient, unreadSanta, _ = s.repo.CountUnread(ctx, me.ID)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"settings":             settings,
		"me":                   me,
		"my_wishlist":          myWishlist,
		"participant_count":    len(previews),
		"participants_preview": previews,
		"outgoing":             outgoing,
		"incoming":             incoming,
		"can_reveal":           canReveal,
		"revealed_santa":       revealedSanta,
		"unread": map[string]int{
			"recipient": unreadRecipient,
			"santa":     unreadSanta,
		},
	})
}

func isRevealAllowed(settings *db.GameSettings, incoming *db.Assignment) bool {
	if settings.Phase == db.PhaseRevealed {
		return true
	}
	now := time.Now()
	datePassed := settings.RevealAt != nil && !now.Before(*settings.RevealAt)
	received := incoming != nil && incoming.GiftStatus == db.GiftReceived

	switch settings.RevealMode {
	case db.RevealModeDateOrReceived:
		return datePassed || received
	case db.RevealModeDate:
		return datePassed
	case db.RevealModeReceived:
		return received
	default:
		return false
	}
}

func (s *Server) handleSaveProfile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	var body struct {
		FullName     string `json:"full_name"`
		Phone        string `json:"phone"`
		Instrument   string `json:"instrument"`
		ClothingSize string `json:"clothing_size"`
		HomeAddress  string `json:"home_address"`
		PvzAddresses string `json:"pvz_addresses"`
		Wishes       string `json:"wishes"`
		AntiWishes   string `json:"anti_wishes"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}

	body.FullName = strings.TrimSpace(body.FullName)
	body.Phone = strings.TrimSpace(body.Phone)
	body.HomeAddress = strings.TrimSpace(body.HomeAddress)
	body.Wishes = strings.TrimSpace(body.Wishes)
	if body.FullName == "" || body.Phone == "" || body.HomeAddress == "" || body.Wishes == "" {
		writeError(w, http.StatusBadRequest, "Заполни обязательные поля: имя, телефон, адрес и пожелания")
		return
	}
	if strings.TrimSpace(body.ClothingSize) == "" {
		body.ClothingSize = "—"
	}

	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "settings error")
		return
	}
	// Do not allow brand-new registration after draw has already happened
	if !me.IsRegistered && settings.Phase != db.PhaseRegistration {
		writeError(w, http.StatusConflict, "Регистрация уже закрыта — жеребьёвка состоялась")
		return
	}

	wasRegistered := me.IsRegistered
	updated, err := s.repo.SaveUserProfile(ctx, me.ID, db.ProfileInput{
		FullName:     body.FullName,
		Phone:        body.Phone,
		Instrument:   strings.TrimSpace(body.Instrument),
		ClothingSize: strings.TrimSpace(body.ClothingSize),
		HomeAddress:  body.HomeAddress,
		PvzAddresses: strings.TrimSpace(body.PvzAddresses),
		Wishes:       body.Wishes,
		AntiWishes:   strings.TrimSpace(body.AntiWishes),
	})
	if errors.Is(err, db.ErrRegistrationClosed) {
		writeError(w, http.StatusConflict, "Регистрация уже закрыта")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось сохранить анкету")
		return
	}

	// Notify Secret Musician if profile was edited post-draw
	if wasRegistered && settings.Phase != db.PhaseRegistration {
		if inA, err := s.repo.GetAssignmentByRecipient(ctx, me.ID); err == nil {
			if giver, err := s.repo.GetUserByID(ctx, inA.GiverID); err == nil {
				s.bot.NotifyProfileOrWishlistUpdated(giver.TelegramID, updated.FullName, "анкету и данные доставки")
				s.hub.SendToUser(giver.ID, ws.Event{Type: "recipient_updated"})
			}
		}
	}

	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleLeaveGame(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	settings, err := s.repo.GetSettings(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "settings error")
		return
	}
	if settings.Phase != db.PhaseRegistration {
		writeError(w, http.StatusConflict, "Выйти из игры можно только до жеребьёвки")
		return
	}
	if err := s.repo.LeaveGame(ctx, me.ID); err != nil {
		if errors.Is(err, db.ErrRegistrationClosed) {
			writeError(w, http.StatusConflict, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "Не удалось выйти из игры")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// =============================================================================
// Wishlist
// =============================================================================

func (s *Server) handleListWishlist(w http.ResponseWriter, r *http.Request) {
	items, err := s.repo.ListWishlist(r.Context(), currentUser(r).ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load wishlist")
		return
	}
	writeJSON(w, http.StatusOK, items)
}

func (s *Server) handleAddWishlist(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	var body struct {
		Title string `json:"title"`
		URL   string `json:"url"`
		Store string `json:"store"`
		Price string `json:"price"`
		Note  string `json:"note"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	body.Title = strings.TrimSpace(body.Title)
	body.URL = strings.TrimSpace(body.URL)
	if body.Title == "" || body.URL == "" {
		writeError(w, http.StatusBadRequest, "Укажи название и ссылку на товар")
		return
	}
	if !strings.HasPrefix(body.URL, "http://") && !strings.HasPrefix(body.URL, "https://") {
		body.URL = "https://" + body.URL
	}
	if strings.TrimSpace(body.Store) == "" {
		body.Store = detectStoreFromURL(body.URL)
	}

	item, err := s.repo.AddWishlistItem(ctx, me.ID, body.Title, body.URL, strings.TrimSpace(body.Store), strings.TrimSpace(body.Price), strings.TrimSpace(body.Note))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось добавить товар")
		return
	}

	// Notify Secret Musician if game is already active
	if settings, err := s.repo.GetSettings(ctx); err == nil && settings.Phase != db.PhaseRegistration {
		if inA, err := s.repo.GetAssignmentByRecipient(ctx, me.ID); err == nil {
			if giver, err := s.repo.GetUserByID(ctx, inA.GiverID); err == nil {
				s.bot.NotifyProfileOrWishlistUpdated(giver.TelegramID, me.FullName, "вишлист")
				s.hub.SendToUser(giver.ID, ws.Event{Type: "recipient_updated"})
			}
		}
	}

	writeJSON(w, http.StatusCreated, item)
}

func detectStoreFromURL(u string) string {
	low := strings.ToLower(u)
	switch {
	case strings.Contains(low, "wildberries") || strings.Contains(low, "wb.ru"):
		return "Wildberries"
	case strings.Contains(low, "ozon"):
		return "Ozon"
	case strings.Contains(low, "market.yandex") || strings.Contains(low, "ya.cc"):
		return "Яндекс Маркет"
	case strings.Contains(low, "cdek"):
		return "СДЭК"
	default:
		return "Ссылка"
	}
}

func (s *Server) handleDeleteWishlist(w http.ResponseWriter, r *http.Request) {
	itemID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid id")
		return
	}
	if err := s.repo.DeleteWishlistItem(r.Context(), currentUser(r).ID, itemID); err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Товар не найден")
			return
		}
		writeError(w, http.StatusInternalServerError, "Не удалось удалить")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// =============================================================================
// 2-Step Gift Delivery, Reveal Greeting & Mark Received
// =============================================================================

func (s *Server) handleUpdateDelivery(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	var body struct {
		Service       string  `json:"service"`
		Code          string  `json:"code"`
		Comment       string  `json:"comment"`
		PhotoKey      string  `json:"photo_key"`
		PhotoSize     int     `json:"photo_size"`
		RevealMessage *string `json:"reveal_message"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	body.Service = strings.TrimSpace(body.Service)
	if body.Service == "" {
		writeError(w, http.StatusBadRequest, "Укажи службу доставки")
		return
	}
	if body.PhotoKey != "" && !media.IsValidKey(body.PhotoKey) {
		writeError(w, http.StatusBadRequest, "Некорректный ключ фото")
		return
	}
	if body.RevealMessage != nil {
		trimmed := strings.TrimSpace(*body.RevealMessage)
		body.RevealMessage = &trimmed
	}

	updated, prevStatus, err := s.repo.UpdateOutgoingDelivery(ctx, me.ID, db.DeliveryUpdateInput{
		Service:       body.Service,
		Code:          strings.TrimSpace(body.Code),
		Comment:       strings.TrimSpace(body.Comment),
		PhotoKey:      body.PhotoKey,
		PhotoSize:     body.PhotoSize,
		RevealMessage: body.RevealMessage,
	})
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Жеребьёвка ещё не проведена")
			return
		}
		writeError(w, http.StatusInternalServerError, "Не удалось обновить доставку")
		return
	}

	// Send the right notification to the recipient
	if recUser, err := s.repo.GetUserByID(ctx, updated.RecipientID); err == nil {
		hasPickup := updated.DeliveryCode != "" || updated.DeliveryPhotoKey != ""
		if updated.GiftStatus == db.GiftInTransit && prevStatus == db.GiftPreparing {
			s.bot.NotifyGiftInTransit(recUser.TelegramID, updated.DeliveryService, updated.DeliveryComment)
		} else if hasPickup && (prevStatus == db.GiftPreparing || prevStatus == db.GiftInTransit) {
			s.bot.NotifyGiftAtPVZ(recUser.TelegramID, updated.DeliveryService, updated.DeliveryCode, updated.DeliveryPhotoKey != "")
		} else if hasPickup {
			// Updated existing pickup details
			s.bot.NotifyGiftAtPVZ(recUser.TelegramID, updated.DeliveryService, updated.DeliveryCode, updated.DeliveryPhotoKey != "")
		}
		s.hub.SendToUser(recUser.ID, ws.Event{Type: "gift_updated", Payload: updated.GiftStatus})
	}

	writeJSON(w, http.StatusOK, map[string]string{"gift_status": updated.GiftStatus})
}

func (s *Server) handleUpdateRevealMessage(w http.ResponseWriter, r *http.Request) {
	var body struct {
		RevealMessage string `json:"reveal_message"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	if err := s.repo.UpdateRevealMessage(r.Context(), currentUser(r).ID, strings.TrimSpace(body.RevealMessage)); err != nil {
		writeError(w, http.StatusBadRequest, "Не удалось сохранить поздравление")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMarkReceived(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	updated, newlyReceived, err := s.repo.MarkIncomingReceived(ctx, me.ID)
	if errors.Is(err, db.ErrGiftNotSent) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "Назначение не найдено")
			return
		}
		writeError(w, http.StatusInternalServerError, "Не удалось отметить получение")
		return
	}

	if newlyReceived {
		if giver, err := s.repo.GetUserByID(ctx, updated.GiverID); err == nil {
			s.bot.NotifyGiftReceived(giver.TelegramID, me.FullName)
			s.hub.SendToUser(giver.ID, ws.Event{Type: "gift_updated", Payload: db.GiftReceived})
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"gift_status": updated.GiftStatus,
	})
}

// =============================================================================
// Dual Anonymous Chats (channel: "recipient" | "santa")
// =============================================================================

func (s *Server) resolveChatContext(r *http.Request) (assignment *db.Assignment, myRole string, peerUserID int64, peerChannel string, err error) {
	ctx := r.Context()
	me := currentUser(r)
	channel := chi.URLParam(r, "channel")

	switch channel {
	case "recipient":
		a, err := s.repo.GetAssignmentByGiver(ctx, me.ID)
		if err != nil {
			return nil, "", 0, "", err
		}
		return a, db.RoleGiver, a.RecipientID, "santa", nil
	case "santa":
		a, err := s.repo.GetAssignmentByRecipient(ctx, me.ID)
		if err != nil {
			return nil, "", 0, "", err
		}
		return a, db.RoleRecipient, a.GiverID, "recipient", nil
	default:
		return nil, "", 0, "", errors.New("unknown chat channel")
	}
}

func (s *Server) handleListChatMessages(w http.ResponseWriter, r *http.Request) {
	a, myRole, _, _, err := s.resolveChatContext(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Чат недоступен до жеребьёвки")
		return
	}

	_ = s.repo.MarkChatRead(r.Context(), a.ID, myRole)
	msgs, err := s.repo.ListChatMessages(r.Context(), a.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось загрузить сообщения")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"my_role":  myRole,
		"messages": msgs,
	})
}

func (s *Server) handleSendChatMessage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := currentUser(r)

	a, myRole, peerID, peerChannel, err := s.resolveChatContext(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Чат недоступен до жеребьёвки")
		return
	}

	var body struct {
		Text           string `json:"text"`
		PhotoKey       string `json:"photo_key"`
		PhotoSizeBytes int    `json:"photo_size_bytes"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректные данные")
		return
	}
	body.Text = strings.TrimSpace(body.Text)
	if body.Text == "" && body.PhotoKey == "" {
		writeError(w, http.StatusBadRequest, "Введите сообщение или прикрепите фото")
		return
	}
	if body.PhotoKey != "" && !media.IsValidKey(body.PhotoKey) {
		writeError(w, http.StatusBadRequest, "Некорректный ключ изображения")
		return
	}

	msg, err := s.repo.CreateChatMessage(ctx, a.ID, myRole, body.Text, body.PhotoKey, body.PhotoSizeBytes)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Не удалось отправить сообщение")
		return
	}

	// Real-time WebSocket push to peer & own other tabs
	s.hub.SendToUser(peerID, ws.Event{
		Type:    "chat_message",
		Channel: peerChannel,
		Payload: msg,
	})
	s.hub.SendToUser(me.ID, ws.Event{
		Type:    "chat_message",
		Channel: chi.URLParam(r, "channel"),
		Payload: msg,
	})

	// Telegram Bot push notification so peer never misses a message
	if peer, err := s.repo.GetUserByID(ctx, peerID); err == nil {
		s.bot.NotifyNewChatMessage(peer.TelegramID, myRole == db.RoleGiver, me.FullName, msg.Text, msg.PhotoKey != "")
	}

	writeJSON(w, http.StatusCreated, msg)
}
