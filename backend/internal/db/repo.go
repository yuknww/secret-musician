package db

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/yuknww/secretMusician_bot/backend/internal/draw"
)

var (
	ErrNotFound = errors.New("not found")
)

type Repo struct {
	pool *pgxpool.Pool
}

func NewRepo(pool *pgxpool.Pool) *Repo {
	return &Repo{pool: pool}
}

func (r *Repo) Ping(ctx context.Context) error {
	return r.pool.Ping(ctx)
}

// =============================================================================
// Game Settings
// =============================================================================

func (r *Repo) GetSettings(ctx context.Context) (*GameSettings, error) {
	var s GameSettings
	var sendDeadline *time.Time
	err := r.pool.QueryRow(ctx, `
		SELECT id, title, greeting, budget_min, budget_max, phase,
		       draw_at, auto_draw, send_deadline, reveal_at, reveal_mode, updated_at
		FROM game_settings WHERE id = 1
	`).Scan(
		&s.ID, &s.Title, &s.Greeting, &s.BudgetMin, &s.BudgetMax, &s.Phase,
		&s.DrawAt, &s.AutoDraw, &sendDeadline, &s.RevealAt, &s.RevealMode, &s.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if sendDeadline != nil {
		d := sendDeadline.Format("2006-01-02")
		s.SendDeadline = &d
	}
	return &s, nil
}

type UpdateSettingsInput struct {
	Title        string
	Greeting     string
	BudgetMin    string
	BudgetMax    string
	DrawAt       *time.Time
	AutoDraw     bool
	SendDeadline *string // YYYY-MM-DD or nil
	RevealAt     *time.Time
	RevealMode   string
}

func (r *Repo) UpdateSettings(ctx context.Context, in UpdateSettingsInput) (*GameSettings, error) {
	var dl any
	if in.SendDeadline != nil && *in.SendDeadline != "" {
		dl = *in.SendDeadline
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE game_settings
		SET title = $1,
		    greeting = $2,
		    budget_min = $3,
		    budget_max = $4,
		    draw_at = $5,
		    auto_draw = $6,
		    send_deadline = $7,
		    reveal_at = $8,
		    reveal_mode = $9,
		    updated_at = NOW()
		WHERE id = 1
	`, in.Title, in.Greeting, in.BudgetMin, in.BudgetMax, in.DrawAt, in.AutoDraw, dl, in.RevealAt, in.RevealMode)
	if err != nil {
		return nil, err
	}
	return r.GetSettings(ctx)
}

func (r *Repo) SetPhase(ctx context.Context, phase string) error {
	_, err := r.pool.Exec(ctx, `UPDATE game_settings SET phase = $1, updated_at = NOW() WHERE id = 1`, phase)
	return err
}

// =============================================================================
// Users
// =============================================================================

func (r *Repo) UpsertTelegramUser(ctx context.Context, tgID int64, username, firstName, photoURL string, forceAdmin bool) (*User, error) {
	var u User
	err := r.pool.QueryRow(ctx, `
		INSERT INTO users (telegram_id, username, tg_first_name, tg_photo_url, is_admin)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (telegram_id) DO UPDATE SET
			username = EXCLUDED.username,
			tg_first_name = EXCLUDED.tg_first_name,
			tg_photo_url = CASE WHEN EXCLUDED.tg_photo_url <> '' THEN EXCLUDED.tg_photo_url ELSE users.tg_photo_url END,
			is_admin = users.is_admin OR EXCLUDED.is_admin,
			updated_at = NOW()
		RETURNING id, telegram_id, username, tg_first_name, tg_photo_url,
		          full_name, phone, instrument, clothing_size, home_address, pvz_addresses,
		          wishes, anti_wishes, is_admin, is_registered, created_at, updated_at
	`, tgID, username, firstName, photoURL, forceAdmin).Scan(
		&u.ID, &u.TelegramID, &u.Username, &u.TgFirstName, &u.TgPhotoURL,
		&u.FullName, &u.Phone, &u.Instrument, &u.ClothingSize, &u.HomeAddress, &u.PvzAddresses,
		&u.Wishes, &u.AntiWishes, &u.IsAdmin, &u.IsRegistered, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *Repo) GetUserByID(ctx context.Context, id int64) (*User, error) {
	var u User
	err := r.pool.QueryRow(ctx, `
		SELECT id, telegram_id, username, tg_first_name, tg_photo_url,
		       full_name, phone, instrument, clothing_size, home_address, pvz_addresses,
		       wishes, anti_wishes, is_admin, is_registered, created_at, updated_at
		FROM users WHERE id = $1
	`, id).Scan(
		&u.ID, &u.TelegramID, &u.Username, &u.TgFirstName, &u.TgPhotoURL,
		&u.FullName, &u.Phone, &u.Instrument, &u.ClothingSize, &u.HomeAddress, &u.PvzAddresses,
		&u.Wishes, &u.AntiWishes, &u.IsAdmin, &u.IsRegistered, &u.CreatedAt, &u.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

type ProfileInput struct {
	FullName     string
	Phone        string
	Instrument   string
	ClothingSize string
	HomeAddress  string
	PvzAddresses string
	Wishes       string
	AntiWishes   string
}

func (r *Repo) SaveUserProfile(ctx context.Context, userID int64, in ProfileInput) (*User, error) {
	var u User
	err := r.pool.QueryRow(ctx, `
		UPDATE users
		SET full_name = $2,
		    phone = $3,
		    instrument = $4,
		    clothing_size = $5,
		    home_address = $6,
		    pvz_addresses = $7,
		    wishes = $8,
		    anti_wishes = $9,
		    is_registered = TRUE,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING id, telegram_id, username, tg_first_name, tg_photo_url,
		          full_name, phone, instrument, clothing_size, home_address, pvz_addresses,
		          wishes, anti_wishes, is_admin, is_registered, created_at, updated_at
	`, userID, in.FullName, in.Phone, in.Instrument, in.ClothingSize,
		in.HomeAddress, in.PvzAddresses, in.Wishes, in.AntiWishes).Scan(
		&u.ID, &u.TelegramID, &u.Username, &u.TgFirstName, &u.TgPhotoURL,
		&u.FullName, &u.Phone, &u.Instrument, &u.ClothingSize, &u.HomeAddress, &u.PvzAddresses,
		&u.Wishes, &u.AntiWishes, &u.IsAdmin, &u.IsRegistered, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *Repo) LeaveGame(ctx context.Context, userID int64) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE users SET is_registered = FALSE, updated_at = NOW() WHERE id = $1
	`, userID)
	if err != nil {
		return err
	}
	_, _ = r.pool.Exec(ctx, `DELETE FROM exclusions WHERE user_a_id = $1 OR user_b_id = $1`, userID)
	return nil
}

func (r *Repo) RemoveParticipant(ctx context.Context, userID int64) error {
	return r.LeaveGame(ctx, userID)
}

func (r *Repo) ListRegisteredPreviews(ctx context.Context, myUserID int64) ([]ParticipantPreview, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, full_name, instrument
		FROM users
		WHERE is_registered = TRUE
		ORDER BY created_at ASC, id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]ParticipantPreview, 0)
	for rows.Next() {
		var p ParticipantPreview
		if err := rows.Scan(&p.ID, &p.FullName, &p.Instrument); err != nil {
			return nil, err
		}
		p.IsMe = p.ID == myUserID
		res = append(res, p)
	}
	return res, rows.Err()
}

func (r *Repo) ListRegisteredUsers(ctx context.Context) ([]User, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, telegram_id, username, tg_first_name, tg_photo_url,
		       full_name, phone, instrument, clothing_size, home_address, pvz_addresses,
		       wishes, anti_wishes, is_admin, is_registered, created_at, updated_at
		FROM users
		WHERE is_registered = TRUE
		ORDER BY created_at ASC, id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(
			&u.ID, &u.TelegramID, &u.Username, &u.TgFirstName, &u.TgPhotoURL,
			&u.FullName, &u.Phone, &u.Instrument, &u.ClothingSize, &u.HomeAddress, &u.PvzAddresses,
			&u.Wishes, &u.AntiWishes, &u.IsAdmin, &u.IsRegistered, &u.CreatedAt, &u.UpdatedAt,
		); err != nil {
			return nil, err
		}
		res = append(res, u)
	}
	return res, rows.Err()
}

// =============================================================================
// Wishlist
// =============================================================================

func (r *Repo) ListWishlist(ctx context.Context, userID int64) ([]WishlistItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, user_id, title, url, store, price, note, created_at
		FROM wishlist_items
		WHERE user_id = $1
		ORDER BY created_at DESC, id DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]WishlistItem, 0)
	for rows.Next() {
		var item WishlistItem
		if err := rows.Scan(&item.ID, &item.UserID, &item.Title, &item.URL, &item.Store, &item.Price, &item.Note, &item.CreatedAt); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *Repo) AddWishlistItem(ctx context.Context, userID int64, title, url, store, price, note string) (*WishlistItem, error) {
	var item WishlistItem
	err := r.pool.QueryRow(ctx, `
		INSERT INTO wishlist_items (user_id, title, url, store, price, note)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, user_id, title, url, store, price, note, created_at
	`, userID, title, url, store, price, note).Scan(
		&item.ID, &item.UserID, &item.Title, &item.URL, &item.Store, &item.Price, &item.Note, &item.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &item, nil
}

func (r *Repo) DeleteWishlistItem(ctx context.Context, userID, itemID int64) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM wishlist_items WHERE id = $1 AND user_id = $2`, itemID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// =============================================================================
// Exclusions
// =============================================================================

func (r *Repo) ListExclusions(ctx context.Context) ([]Exclusion, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT e.id, e.user_a_id, e.user_b_id, ua.full_name, ub.full_name, e.reason, e.created_at
		FROM exclusions e
		JOIN users ua ON ua.id = e.user_a_id
		JOIN users ub ON ub.id = e.user_b_id
		ORDER BY e.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]Exclusion, 0)
	for rows.Next() {
		var ex Exclusion
		if err := rows.Scan(&ex.ID, &ex.UserAID, &ex.UserBID, &ex.UserAName, &ex.UserBName, &ex.Reason, &ex.CreatedAt); err != nil {
			return nil, err
		}
		res = append(res, ex)
	}
	return res, rows.Err()
}

func (r *Repo) AddExclusion(ctx context.Context, userA, userB int64, reason string) (*Exclusion, error) {
	if userA == userB {
		return nil, errors.New("нельзя исключить участника самого с собой")
	}
	if userA > userB {
		userA, userB = userB, userA
	}
	var id int64
	err := r.pool.QueryRow(ctx, `
		INSERT INTO exclusions (user_a_id, user_b_id, reason)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET reason = EXCLUDED.reason
		RETURNING id
	`, userA, userB, reason).Scan(&id)
	if err != nil {
		return nil, err
	}
	var ex Exclusion
	err = r.pool.QueryRow(ctx, `
		SELECT e.id, e.user_a_id, e.user_b_id, ua.full_name, ub.full_name, e.reason, e.created_at
		FROM exclusions e
		JOIN users ua ON ua.id = e.user_a_id
		JOIN users ub ON ub.id = e.user_b_id
		WHERE e.id = $1
	`, id).Scan(&ex.ID, &ex.UserAID, &ex.UserBID, &ex.UserAName, &ex.UserBName, &ex.Reason, &ex.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &ex, nil
}

func (r *Repo) DeleteExclusion(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM exclusions WHERE id = $1`, id)
	return err
}

// =============================================================================
// Draw & Assignments
// =============================================================================

type DrawResultItem struct {
	GiverTelegramID int64
	RecipientName   string
}

// ExecuteDraw solves the derangement with exclusions and atomically writes assignments + switches phase to active.
func (r *Repo) ExecuteDraw(ctx context.Context) ([]DrawResultItem, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Prevent concurrent draws
	var phase string
	if err := tx.QueryRow(ctx, `SELECT phase FROM game_settings WHERE id = 1 FOR UPDATE`).Scan(&phase); err != nil {
		return nil, err
	}

	users := make([]User, 0)
	uRows, err := tx.Query(ctx, `SELECT id, telegram_id, full_name FROM users WHERE is_registered = TRUE ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	userByID := make(map[int64]User)
	var userIDs []int64
	for uRows.Next() {
		var u User
		if err := uRows.Scan(&u.ID, &u.TelegramID, &u.FullName); err != nil {
			uRows.Close()
			return nil, err
		}
		users = append(users, u)
		userByID[u.ID] = u
		userIDs = append(userIDs, u.ID)
	}
	uRows.Close()
	if err := uRows.Err(); err != nil {
		return nil, err
	}

	exRows, err := tx.Query(ctx, `SELECT user_a_id, user_b_id FROM exclusions`)
	if err != nil {
		return nil, err
	}
	var exclusions []draw.Exclusion
	for exRows.Next() {
		var ex draw.Exclusion
		if err := exRows.Scan(&ex.A, &ex.B); err != nil {
			exRows.Close()
			return nil, err
		}
		exclusions = append(exclusions, ex)
	}
	exRows.Close()

	pairs, err := draw.Solve(userIDs, exclusions)
	if err != nil {
		return nil, err
	}

	// Clear any previous assignments (if admin re-runs before gifts are active)
	if _, err := tx.Exec(ctx, `DELETE FROM assignments`); err != nil {
		return nil, err
	}

	results := make([]DrawResultItem, 0, len(pairs))
	for _, p := range pairs {
		if _, err := tx.Exec(ctx, `
			INSERT INTO assignments (giver_id, recipient_id) VALUES ($1, $2)
		`, p.GiverID, p.RecipientID); err != nil {
			return nil, fmt.Errorf("insert assignment: %w", err)
		}
		results = append(results, DrawResultItem{
			GiverTelegramID: userByID[p.GiverID].TelegramID,
			RecipientName:   userByID[p.RecipientID].FullName,
		})
	}

	if _, err := tx.Exec(ctx, `UPDATE game_settings SET phase = $1, updated_at = NOW() WHERE id = 1`, PhaseActive); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return results, nil
}

func (r *Repo) GetAssignmentByGiver(ctx context.Context, giverID int64) (*Assignment, error) {
	return r.scanAssignment(ctx, `SELECT id, giver_id, recipient_id, gift_status, delivery_service, delivery_code, delivery_comment, delivery_photo_key, delivery_photo_size, sent_at, pickup_ready_at, received_at, reveal_message, created_at FROM assignments WHERE giver_id = $1`, giverID)
}

func (r *Repo) GetAssignmentByRecipient(ctx context.Context, recipientID int64) (*Assignment, error) {
	return r.scanAssignment(ctx, `SELECT id, giver_id, recipient_id, gift_status, delivery_service, delivery_code, delivery_comment, delivery_photo_key, delivery_photo_size, sent_at, pickup_ready_at, received_at, reveal_message, created_at FROM assignments WHERE recipient_id = $1`, recipientID)
}

func (r *Repo) scanAssignment(ctx context.Context, query string, arg any) (*Assignment, error) {
	var a Assignment
	err := r.pool.QueryRow(ctx, query, arg).Scan(
		&a.ID, &a.GiverID, &a.RecipientID, &a.GiftStatus,
		&a.DeliveryService, &a.DeliveryCode, &a.DeliveryComment,
		&a.DeliveryPhotoKey, &a.DeliveryPhotoSize,
		&a.SentAt, &a.PickupReadyAt, &a.ReceivedAt, &a.RevealMessage, &a.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

type DeliveryUpdateInput struct {
	Service       string
	Code          string
	Comment       string
	PhotoKey      string
	PhotoSize     int
	RevealMessage *string
}

func (r *Repo) UpdateOutgoingDelivery(ctx context.Context, giverID int64, in DeliveryUpdateInput) (*Assignment, string, error) {
	cur, err := r.GetAssignmentByGiver(ctx, giverID)
	if err != nil {
		return nil, "", err
	}
	prevStatus := cur.GiftStatus

	nextStatus := GiftInTransit
	hasPickup := in.Code != "" || in.PhotoKey != ""
	if cur.GiftStatus == GiftReceived {
		nextStatus = GiftReceived
	} else if hasPickup {
		nextStatus = GiftAtPVZ
	}

	now := time.Now()
	sentAt := cur.SentAt
	if sentAt == nil {
		sentAt = &now
	}
	pickupReadyAt := cur.PickupReadyAt
	if hasPickup && pickupReadyAt == nil {
		pickupReadyAt = &now
	}
	revealMsg := cur.RevealMessage
	if in.RevealMessage != nil {
		revealMsg = *in.RevealMessage
	}

	var updated Assignment
	err = r.pool.QueryRow(ctx, `
		UPDATE assignments
		SET gift_status = $2,
		    delivery_service = $3,
		    delivery_code = $4,
		    delivery_comment = $5,
		    delivery_photo_key = $6,
		    delivery_photo_size = $7,
		    sent_at = $8,
		    pickup_ready_at = $9,
		    reveal_message = $10
		WHERE giver_id = $1
		RETURNING id, giver_id, recipient_id, gift_status, delivery_service, delivery_code, delivery_comment,
		          delivery_photo_key, delivery_photo_size, sent_at, pickup_ready_at, received_at, reveal_message, created_at
	`, giverID, nextStatus, in.Service, in.Code, in.Comment, in.PhotoKey, in.PhotoSize, sentAt, pickupReadyAt, revealMsg).Scan(
		&updated.ID, &updated.GiverID, &updated.RecipientID, &updated.GiftStatus,
		&updated.DeliveryService, &updated.DeliveryCode, &updated.DeliveryComment,
		&updated.DeliveryPhotoKey, &updated.DeliveryPhotoSize,
		&updated.SentAt, &updated.PickupReadyAt, &updated.ReceivedAt, &updated.RevealMessage, &updated.CreatedAt,
	)
	if err != nil {
		return nil, "", err
	}
	return &updated, prevStatus, nil
}

func (r *Repo) UpdateRevealMessage(ctx context.Context, giverID int64, msg string) error {
	tag, err := r.pool.Exec(ctx, `UPDATE assignments SET reveal_message = $2 WHERE giver_id = $1`, giverID, msg)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *Repo) MarkIncomingReceived(ctx context.Context, recipientID int64) (*Assignment, bool, error) {
	cur, err := r.GetAssignmentByRecipient(ctx, recipientID)
	if err != nil {
		return nil, false, err
	}
	alreadyReceived := cur.GiftStatus == GiftReceived
	if alreadyReceived {
		return cur, false, nil
	}

	var updated Assignment
	err = r.pool.QueryRow(ctx, `
		UPDATE assignments
		SET gift_status = $2, received_at = NOW()
		WHERE recipient_id = $1
		RETURNING id, giver_id, recipient_id, gift_status, delivery_service, delivery_code, delivery_comment,
		          delivery_photo_key, delivery_photo_size, sent_at, pickup_ready_at, received_at, reveal_message, created_at
	`, recipientID, GiftReceived).Scan(
		&updated.ID, &updated.GiverID, &updated.RecipientID, &updated.GiftStatus,
		&updated.DeliveryService, &updated.DeliveryCode, &updated.DeliveryComment,
		&updated.DeliveryPhotoKey, &updated.DeliveryPhotoSize,
		&updated.SentAt, &updated.PickupReadyAt, &updated.ReceivedAt, &updated.RevealMessage, &updated.CreatedAt,
	)
	if err != nil {
		return nil, false, err
	}
	return &updated, true, nil
}

// =============================================================================
// Anonymous Chats
// =============================================================================

func (r *Repo) ListChatMessages(ctx context.Context, assignmentID int64) ([]ChatMessage, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, assignment_id, sender_role, text, photo_key, photo_size_bytes, is_read, created_at
		FROM chat_messages
		WHERE assignment_id = $1
		ORDER BY id ASC
	`, assignmentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]ChatMessage, 0)
	for rows.Next() {
		var m ChatMessage
		if err := rows.Scan(&m.ID, &m.AssignmentID, &m.SenderRole, &m.Text, &m.PhotoKey, &m.PhotoSizeBytes, &m.IsRead, &m.CreatedAt); err != nil {
			return nil, err
		}
		res = append(res, m)
	}
	return res, rows.Err()
}

func (r *Repo) CreateChatMessage(ctx context.Context, assignmentID int64, senderRole, text, photoKey string, photoSize int) (*ChatMessage, error) {
	var m ChatMessage
	err := r.pool.QueryRow(ctx, `
		INSERT INTO chat_messages (assignment_id, sender_role, text, photo_key, photo_size_bytes)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, assignment_id, sender_role, text, photo_key, photo_size_bytes, is_read, created_at
	`, assignmentID, senderRole, text, photoKey, photoSize).Scan(
		&m.ID, &m.AssignmentID, &m.SenderRole, &m.Text, &m.PhotoKey, &m.PhotoSizeBytes, &m.IsRead, &m.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (r *Repo) MarkChatRead(ctx context.Context, assignmentID int64, readerRole string) error {
	// Mark messages sent by the OTHER party as read
	otherRole := RoleGiver
	if readerRole == RoleGiver {
		otherRole = RoleRecipient
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE chat_messages SET is_read = TRUE
		WHERE assignment_id = $1 AND sender_role = $2 AND is_read = FALSE
	`, assignmentID, otherRole)
	return err
}

func (r *Repo) CountUnread(ctx context.Context, userID int64) (recipientChatUnread, santaChatUnread int, err error) {
	// Messages from my recipient (I am giver)
	err = r.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM chat_messages cm
		JOIN assignments a ON a.id = cm.assignment_id
		WHERE a.giver_id = $1 AND cm.sender_role = 'recipient' AND cm.is_read = FALSE
	`, userID).Scan(&recipientChatUnread)
	if err != nil {
		return 0, 0, err
	}
	// Messages from my Secret Musician (I am recipient)
	err = r.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM chat_messages cm
		JOIN assignments a ON a.id = cm.assignment_id
		WHERE a.recipient_id = $1 AND cm.sender_role = 'giver' AND cm.is_read = FALSE
	`, userID).Scan(&santaChatUnread)
	return recipientChatUnread, santaChatUnread, err
}

// CanUserAccessMedia checks whether a user (or admin) is authorized to read a private AVIF object.
func (r *Repo) CanUserAccessMedia(ctx context.Context, userID int64, isAdmin bool, key string) (bool, error) {
	if isAdmin {
		return true, nil
	}
	var allowed bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM assignments
			WHERE delivery_photo_key = $1 AND (giver_id = $2 OR recipient_id = $2)
		) OR EXISTS(
			SELECT 1 FROM chat_messages cm
			JOIN assignments a ON a.id = cm.assignment_id
			WHERE cm.photo_key = $1 AND (a.giver_id = $2 OR a.recipient_id = $2)
		)
	`, key, userID).Scan(&allowed)
	return allowed, err
}

// =============================================================================
// Admin Queries
// =============================================================================

func (r *Repo) ListAdminUsers(ctx context.Context) ([]AdminUserSummary, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			u.id, u.telegram_id, u.username, u.tg_first_name, u.tg_photo_url,
			u.full_name, u.phone, u.instrument, u.clothing_size, u.home_address, u.pvz_addresses,
			u.wishes, u.anti_wishes, u.is_admin, u.is_registered, u.created_at, u.updated_at,
			ao.recipient_id, COALESCE(ut.full_name, ''),
			ai.giver_id, COALESCE(ug.full_name, ''),
			COALESCE(ao.gift_status, 'preparing'),
			COALESCE(ai.gift_status, 'preparing'),
			COALESCE(ao.delivery_service, ''),
			COALESCE(ao.delivery_code, ''),
			COALESCE(ao.delivery_photo_key, '') <> ''
		FROM users u
		LEFT JOIN assignments ao ON ao.giver_id = u.id
		LEFT JOIN users ut ON ut.id = ao.recipient_id
		LEFT JOIN assignments ai ON ai.recipient_id = u.id
		LEFT JOIN users ug ON ug.id = ai.giver_id
		WHERE u.is_registered = TRUE
		ORDER BY u.created_at ASC, u.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminUserSummary, 0)
	for rows.Next() {
		var row AdminUserSummary
		if err := rows.Scan(
			&row.ID, &row.TelegramID, &row.Username, &row.TgFirstName, &row.TgPhotoURL,
			&row.FullName, &row.Phone, &row.Instrument, &row.ClothingSize, &row.HomeAddress, &row.PvzAddresses,
			&row.Wishes, &row.AntiWishes, &row.IsAdmin, &row.IsRegistered, &row.CreatedAt, &row.UpdatedAt,
			&row.GiftsToID, &row.GiftsToName,
			&row.ReceivesFromID, &row.ReceivesFromName,
			&row.OutgoingStatus, &row.IncomingStatus,
			&row.DeliveryService, &row.DeliveryCode, &row.DeliveryHasPhoto,
		); err != nil {
			return nil, err
		}
		res = append(res, row)
	}
	return res, rows.Err()
}

func (r *Repo) ListAdminPairs(ctx context.Context) ([]AdminPairRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			a.id, a.giver_id, ug.full_name, a.recipient_id, ur.full_name,
			a.gift_status, a.delivery_service, a.delivery_code,
			(a.delivery_photo_key <> ''), a.sent_at, a.received_at
		FROM assignments a
		JOIN users ug ON ug.id = a.giver_id
		JOIN users ur ON ur.id = a.recipient_id
		ORDER BY a.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminPairRow, 0)
	for rows.Next() {
		var p AdminPairRow
		if err := rows.Scan(
			&p.AssignmentID, &p.GiverID, &p.GiverName, &p.RecipientID, &p.RecipientName,
			&p.GiftStatus, &p.DeliveryService, &p.DeliveryCode,
			&p.DeliveryHasPhoto, &p.SentAt, &p.ReceivedAt,
		); err != nil {
			return nil, err
		}
		res = append(res, p)
	}
	return res, rows.Err()
}

func (r *Repo) ListTelegramIDsByAudience(ctx context.Context, audience string) ([]int64, error) {
	var query string
	switch audience {
	case "not_sent":
		query = `
			SELECT u.telegram_id FROM users u
			LEFT JOIN assignments a ON a.giver_id = u.id
			WHERE u.is_registered = TRUE AND (a.id IS NULL OR a.gift_status = 'preparing')
		`
	case "not_received":
		query = `
			SELECT u.telegram_id FROM users u
			LEFT JOIN assignments a ON a.recipient_id = u.id
			WHERE u.is_registered = TRUE AND (a.id IS NULL OR a.gift_status <> 'received')
		`
	default:
		query = `SELECT telegram_id FROM users WHERE is_registered = TRUE`
	}

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
