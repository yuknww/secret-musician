package bot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/yuknww/secretMusician_bot/backend/internal/db"
)

type Bot struct {
	token      string
	webAppURL  string
	httpClient *http.Client
	logger     *slog.Logger
	outbox     chan outboundMsg
}

type outboundMsg struct {
	attempt    int
	chatID     int64
	text       string
	buttonText string
	startParam string
	parseMode  string
}

func New(token, webAppURL string, logger *slog.Logger) *Bot {
	return &Bot{
		token:     token,
		webAppURL: strings.TrimRight(webAppURL, "/"),
		httpClient: &http.Client{
			Timeout: 45 * time.Second,
		},
		logger: logger,
		outbox: make(chan outboundMsg, 512),
	}
}

func (b *Bot) Enabled() bool {
	return b.token != ""
}

// Start runs the rate-limited notification dispatcher and Telegram Long Polling loop.
func (b *Bot) Start(ctx context.Context, repo *db.Repo) {
	if !b.Enabled() {
		b.logger.Warn("BOT_TOKEN is empty; Telegram bot and notifications are disabled")
		return
	}

	// Configure chat menu button if WEBAPP_URL is HTTPS
	if strings.HasPrefix(b.webAppURL, "https://") {
		go func() {
			if err := b.setMenuButton(ctx); err != nil {
				b.logger.Warn("failed to set Telegram menu button", "err", err)
			}
		}()
	}

	// Rate-limited notification worker (~20 messages/sec, safe below Telegram 30/sec global limit)
	go b.dispatchLoop(ctx, repo)

	// Long Polling loop
	go b.pollLoop(ctx)
}

type telegramError struct {
	status     int
	retryAfter int
}

func (e *telegramError) Error() string { return fmt.Sprintf("Telegram HTTP %d", e.status) }

func retryDelay(err error, attempt int) time.Duration {
	if err == nil || attempt >= 8 {
		return 0
	}
	var apiErr *telegramError
	if errors.As(err, &apiErr) {
		if apiErr.status == 429 && apiErr.retryAfter > 0 {
			return time.Duration(apiErr.retryAfter) * time.Second
		}
		if apiErr.status < 500 && apiErr.status != 429 && apiErr.status != 408 {
			return 0
		}
	}
	return time.Second << attempt
}

func (b *Bot) dispatchLoop(ctx context.Context, repo *db.Repo) {
	ticker := time.NewTicker(55 * time.Millisecond)
	defer ticker.Stop()
	var nextPoll time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			var job *db.DrawNotification
			var msg outboundMsg
			if !now.Before(nextPoll) {
				var err error
				job, err = repo.ClaimDrawNotification(ctx)
				if err != nil {
					b.logger.Warn("draw queue unavailable", "err", err)
				}
				if job == nil {
					nextPoll = now.Add(2 * time.Second)
				}
			}
			if job != nil {
				msg = drawMessage(job.TelegramID, job.RecipientName)
				msg.attempt = job.Attempt
			} else {
				select {
				case msg = <-b.outbox:
					msg.attempt++
				default:
					continue
				}
			}
			err := b.sendMessageNow(ctx, msg)
			delay := retryDelay(err, msg.attempt)
			if err != nil {
				b.logger.Warn("telegram sendMessage failed", "chat_id", msg.chatID, "err", err, "retry_in", delay)
			}
			if job != nil {
				if updateErr := repo.FinishDrawNotification(ctx, job, err == nil, delay); updateErr != nil {
					b.logger.Warn("could not update draw notification", "err", updateErr)
				}
			} else if delay > 0 {
				time.AfterFunc(delay, func() {
					if ctx.Err() == nil {
						b.enqueue(msg)
					}
				})
			}
			var apiErr *telegramError
			if errors.As(err, &apiErr) && apiErr.status == 429 && delay > 0 {
				select {
				case <-time.After(delay):
				case <-ctx.Done():
					return
				}
			}
		}
	}
}

func (b *Bot) pollLoop(ctx context.Context) {
	b.logger.Info("Telegram bot long polling started")
	var offset int64
	for {
		if ctx.Err() != nil {
			return
		}
		updates, err := b.getUpdates(ctx, offset)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			b.logger.Warn("telegram getUpdates error", "err", err)
			select {
			case <-ctx.Done():
				return
			case <-time.After(3 * time.Second):
			}
			continue
		}
		for _, upd := range updates {
			if upd.UpdateID >= offset {
				offset = upd.UpdateID + 1
			}
			b.handleUpdate(upd)
		}
	}
}

type tgUpdate struct {
	UpdateID int64 `json:"update_id"`
	Message  *struct {
		MessageID int64 `json:"message_id"`
		Chat      struct {
			ID   int64  `json:"id"`
			Type string `json:"type"`
		} `json:"chat"`
		From *struct {
			ID        int64  `json:"id"`
			FirstName string `json:"first_name"`
		} `json:"from"`
		Text string `json:"text"`
	} `json:"message"`
}

func (b *Bot) getUpdates(ctx context.Context, offset int64) ([]tgUpdate, error) {
	payload := map[string]any{
		"offset":          offset,
		"timeout":         30,
		"allowed_updates": []string{"message"},
	}
	var resp struct {
		OK     bool       `json:"ok"`
		Result []tgUpdate `json:"result"`
	}
	if err := b.callAPI(ctx, "getUpdates", payload, &resp); err != nil {
		return nil, err
	}
	return resp.Result, nil
}

func (b *Bot) handleUpdate(upd tgUpdate) {
	if upd.Message == nil || upd.Message.Chat.Type != "private" {
		return
	}
	text := strings.TrimSpace(upd.Message.Text)
	if strings.HasPrefix(text, "/start") || text == "/app" || text == "/help" {
		name := "друг"
		if upd.Message.From != nil && upd.Message.From.FirstName != "" {
			name = html.EscapeString(upd.Message.From.FirstName)
		}
		b.enqueue(outboundMsg{
			chatID: upd.Message.Chat.ID,
			text: fmt.Sprintf(
				"🎄 <b>Привет, %s!</b>\n\nДобро пожаловать в рождественскую игру <b>«Тайный Музыкант»</b> нашего чата музыкантов!\n\nНажми кнопку ниже, чтобы открыть мини-приложение, заполнить анкету, добавить вишлист или проверить своего подопечного.",
				name,
			),
			buttonText: "Открыть «Тайного Музыканта» 🎵",
			parseMode:  "HTML",
		})
	}
}

func (b *Bot) setMenuButton(ctx context.Context) error {
	payload := map[string]any{
		"menu_button": map[string]any{
			"type": "web_app",
			"text": "Тайный Музыкант 🎄",
			"web_app": map[string]string{
				"url": b.webAppURL,
			},
		},
	}
	return b.callAPI(ctx, "setChatMenuButton", payload, nil)
}

func (b *Bot) enqueue(msg outboundMsg) {
	if !b.Enabled() || msg.chatID == 0 {
		return
	}
	select {
	case b.outbox <- msg:
	default:
		b.logger.Warn("telegram outbox full; dropping notification", "chat_id", msg.chatID)
	}
}

func (b *Bot) sendMessageNow(ctx context.Context, msg outboundMsg) error {
	payload := map[string]any{
		"chat_id": msg.chatID,
		"text":    msg.text,
	}
	if msg.parseMode != "" {
		payload["parse_mode"] = msg.parseMode
	}
	if msg.buttonText != "" && strings.HasPrefix(b.webAppURL, "https://") {
		targetURL := b.webAppURL
		if msg.startParam != "" {
			targetURL += "?tab=" + msg.startParam
		}
		payload["reply_markup"] = map[string]any{
			"inline_keyboard": [][]map[string]any{
				{
					{
						"text":    msg.buttonText,
						"web_app": map[string]string{"url": targetURL},
					},
				},
			},
		}
	}
	return b.callAPI(ctx, "sendMessage", payload, nil)
}

func (b *Bot) callAPI(ctx context.Context, method string, payload any, out any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	endpoint := fmt.Sprintf("https://api.telegram.org/bot%s/%s", b.token, method)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")

	res, err := b.httpClient.Do(req)
	if err != nil {
		if urlErr, ok := err.(*url.Error); ok {
			err = urlErr.Err
		}
		return fmt.Errorf("telegram API %s: %w", method, err)
	}
	defer res.Body.Close()

	respBytes, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if res.StatusCode >= 400 {
		var result struct {
			Parameters struct {
				RetryAfter int `json:"retry_after"`
			} `json:"parameters"`
		}
		_ = json.Unmarshal(respBytes, &result)
		return &telegramError{status: res.StatusCode, retryAfter: result.Parameters.RetryAfter}
	}
	if out != nil {
		return json.Unmarshal(respBytes, out)
	}
	return nil
}

// =============================================================================
// High-Level Notification Helpers
// =============================================================================

func drawMessage(tgID int64, recipientName string) outboundMsg {
	return outboundMsg{
		chatID: tgID,
		text: fmt.Sprintf(
			"🎄 <b>Жеребьёвка «Тайный Музыкант» состоялась!</b>\n\nМы перемешали участников чата. Ты даришь подарок: <b>%s</b>!\n\nОткрой мини-приложение, чтобы посмотреть анкету, удобные ПВЗ, пожелания и вишлист.",
			html.EscapeString(recipientName),
		),
		buttonText: "Узнать подробности 🎁",
		startParam: "game",
		parseMode:  "HTML",
	}
}

func (b *Bot) NotifyNewChatMessage(tgID int64, senderIsGiver bool, senderName, text string, hasPhoto bool) {
	title := "💬 <b>Новое сообщение от твоего Тайного Музыканта</b>"
	tab := "chat_santa"
	if !senderIsGiver {
		title = fmt.Sprintf("💬 <b>Новое сообщение от подопечного (%s)</b>", html.EscapeString(senderName))
		tab = "chat_recipient"
	}
	preview := html.EscapeString(text)
	if len([]rune(preview)) > 240 {
		preview = string([]rune(preview)[:240]) + "…"
	}
	if hasPhoto {
		if preview != "" {
			preview += "\n🖼 <i>Прикреплено фото / штрихкод</i>"
		} else {
			preview = "🖼 <i>Прикреплено фото / штрихкод</i>"
		}
	}
	b.enqueue(outboundMsg{
		chatID:     tgID,
		text:       title + "\n\n" + preview,
		buttonText: "Ответить в анонимном чате 💬",
		startParam: tab,
		parseMode:  "HTML",
	})
}

func (b *Bot) NotifyProfileOrWishlistUpdated(giverTgID int64, recipientName, what string) {
	b.enqueue(outboundMsg{
		chatID: giverTgID,
		text: fmt.Sprintf(
			"🔔 <b>Твой подопечный (%s) обновил %s</b>\n\nЗагляни в мини-приложение, чтобы посмотреть актуальные пожелания и детали доставки.",
			html.EscapeString(recipientName), html.EscapeString(what),
		),
		buttonText: "Открыть карточку 🎁",
		startParam: "game",
		parseMode:  "HTML",
	})
}

func (b *Bot) NotifyGiftInTransit(recipientTgID int64, service, comment string) {
	extra := ""
	if strings.TrimSpace(comment) != "" {
		extra = "\nКомментарий: <i>" + html.EscapeString(comment) + "</i>"
	}
	b.enqueue(outboundMsg{
		chatID: recipientTgID,
		text: fmt.Sprintf(
			"🚚 <b>Твой Тайный Музыкант отправил подарок!</b>\n\nСлужба доставки: <b>%s</b>%s\n\nКак только посылка доедет до ПВЗ, код получения и штрихкод появятся в мини-приложении.",
			html.EscapeString(service), extra,
		),
		buttonText: "Открыть в приложении 📦",
		startParam: "game",
		parseMode:  "HTML",
	})
}

func (b *Bot) NotifyGiftAtPVZ(recipientTgID int64, service, code string, hasPhoto bool) {
	parts := []string{fmt.Sprintf("Служба доставки: <b>%s</b>", html.EscapeString(service))}
	if code != "" {
		parts = append(parts, fmt.Sprintf("Код получения / трек: <code>%s</code>", html.EscapeString(code)))
	}
	if hasPhoto {
		parts = append(parts, "🖼 Штрихкод ПВЗ уже загружен в приложении")
	}
	b.enqueue(outboundMsg{
		chatID: recipientTgID,
		text: fmt.Sprintf(
			"📦 <b>Твой подарок уже можно забирать!</b>\n\n%s\n\nКогда заберёшь подарок, не забудь нажать «Подарок получен» 🎉",
			strings.Join(parts, "\n"),
		),
		buttonText: "Открыть код и штрихкод 🎁",
		startParam: "game",
		parseMode:  "HTML",
	})
}

func (b *Bot) NotifyGiftReceived(giverTgID int64, recipientName string) {
	b.enqueue(outboundMsg{
		chatID: giverTgID,
		text: fmt.Sprintf(
			"🎉 <b>Ура! %s получил(а) твой подарок!</b>\n\nСпасибо, что подарил(а) рождественскую радость 🎄✨",
			html.EscapeString(recipientName),
		),
		buttonText: "Открыть приложение 🎄",
		startParam: "game",
		parseMode:  "HTML",
	})
}

func (b *Bot) NotifyRevealOpened(tgID int64) {
	b.enqueue(outboundMsg{
		chatID:     tgID,
		text:       "✨ <b>С Рождеством! Пора снять маску!</b>\n\nОткрылось раскрытие Тайных Музыкантов — загляни в приложение и открой конверт, чтобы узнать, кто готовил для тебя подарок 🎄",
		buttonText: "Открыть конверт 🎄",
		startParam: "reveal",
		parseMode:  "HTML",
	})
}

func (b *Bot) SendCustomMessage(tgID int64, text string) {
	b.enqueue(outboundMsg{
		chatID:     tgID,
		text:       "📣 <b>Сообщение от организатора «Тайного Музыканта»</b>\n\n" + html.EscapeString(text),
		buttonText: "Открыть «Тайного Музыканта» 🎄",
		startParam: "game",
		parseMode:  "HTML",
	})
}
