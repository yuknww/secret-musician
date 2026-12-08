package db

import "time"

const (
	PhaseRegistration = "registration"
	PhaseActive       = "active"
	PhaseRevealed     = "revealed"

	GiftPreparing = "preparing"
	GiftInTransit = "in_transit"
	GiftAtPVZ     = "at_pvz"
	GiftReceived  = "received"

	RevealModeDateOrReceived = "date_or_received"
	RevealModeDate           = "date"
	RevealModeReceived       = "received"
	RevealModeManual         = "manual"

	RoleGiver     = "giver"
	RoleRecipient = "recipient"
)

type GameSettings struct {
	ID           int        `json:"id"`
	Title        string     `json:"title"`
	Greeting     string     `json:"greeting"`
	BudgetMin    string     `json:"budget_min"`
	BudgetMax    string     `json:"budget_max"`
	Phase        string     `json:"phase"`
	DrawAt       *time.Time `json:"draw_at"`
	AutoDraw     bool       `json:"auto_draw"`
	SendDeadline *string    `json:"send_deadline"` // YYYY-MM-DD
	RevealAt     *time.Time `json:"reveal_at"`
	RevealMode   string     `json:"reveal_mode"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

type User struct {
	ID           int64     `json:"id"`
	TelegramID   int64     `json:"telegram_id"`
	Username     string    `json:"username"`
	TgFirstName  string    `json:"tg_first_name"`
	TgPhotoURL   string    `json:"tg_photo_url"`
	FullName     string    `json:"full_name"`
	Phone        string    `json:"phone"`
	Instrument   string    `json:"instrument"`
	ClothingSize string    `json:"clothing_size"`
	HomeAddress  string    `json:"home_address"`
	PvzAddresses string    `json:"pvz_addresses"`
	Wishes       string    `json:"wishes"`
	AntiWishes   string    `json:"anti_wishes"`
	IsAdmin      bool      `json:"is_admin"`
	IsRegistered bool      `json:"is_registered"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type ParticipantPreview struct {
	ID         int64  `json:"id"`
	FullName   string `json:"full_name"`
	Instrument string `json:"instrument"`
	IsMe       bool   `json:"is_me"`
}

type WishlistItem struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"user_id"`
	Title     string    `json:"title"`
	URL       string    `json:"url"`
	Store     string    `json:"store"`
	Price     string    `json:"price"`
	Note      string    `json:"note"`
	CreatedAt time.Time `json:"created_at"`
}

type Exclusion struct {
	ID        int64     `json:"id"`
	UserAID   int64     `json:"user_a_id"`
	UserBID   int64     `json:"user_b_id"`
	UserAName string    `json:"user_a_name"`
	UserBName string    `json:"user_b_name"`
	Reason    string    `json:"reason"`
	CreatedAt time.Time `json:"created_at"`
}

type Assignment struct {
	ID                int64      `json:"id"`
	GiverID           int64      `json:"giver_id"`
	RecipientID       int64      `json:"recipient_id"`
	GiftStatus        string     `json:"gift_status"`
	DeliveryService   string     `json:"delivery_service"`
	DeliveryCode      string     `json:"delivery_code"`
	DeliveryComment   string     `json:"delivery_comment"`
	DeliveryPhotoKey  string     `json:"delivery_photo_key"`
	DeliveryPhotoSize int        `json:"delivery_photo_size"`
	SentAt            *time.Time `json:"sent_at"`
	PickupReadyAt     *time.Time `json:"pickup_ready_at"`
	ReceivedAt        *time.Time `json:"received_at"`
	RevealMessage     string     `json:"reveal_message"`
	CreatedAt         time.Time  `json:"created_at"`
}

type ChatMessage struct {
	ID             int64     `json:"id"`
	AssignmentID   int64     `json:"assignment_id"`
	SenderRole     string    `json:"sender_role"`
	Text           string    `json:"text"`
	PhotoKey       string    `json:"photo_key"`
	PhotoSizeBytes int       `json:"photo_size_bytes"`
	IsRead         bool      `json:"is_read"`
	CreatedAt      time.Time `json:"created_at"`
}

// Public / Safe DTOs (never leak giver identity prematurely)
type OutgoingView struct {
	AssignmentID      int64          `json:"assignment_id"`
	GiftStatus        string         `json:"gift_status"`
	DeliveryService   string         `json:"delivery_service"`
	DeliveryCode      string         `json:"delivery_code"`
	DeliveryComment   string         `json:"delivery_comment"`
	DeliveryPhotoKey  string         `json:"delivery_photo_key"`
	DeliveryPhotoSize int            `json:"delivery_photo_size"`
	SentAt            *time.Time     `json:"sent_at"`
	PickupReadyAt     *time.Time     `json:"pickup_ready_at"`
	ReceivedAt        *time.Time     `json:"received_at"`
	RevealMessage     string         `json:"reveal_message"`
	Recipient         RecipientCard  `json:"recipient"`
	Wishlist          []WishlistItem `json:"wishlist"`
}

type RecipientCard struct {
	ID           int64  `json:"id"`
	FullName     string `json:"full_name"`
	Username     string `json:"username"`
	Phone        string `json:"phone"`
	Instrument   string `json:"instrument"`
	ClothingSize string `json:"clothing_size"`
	HomeAddress  string `json:"home_address"`
	PvzAddresses string `json:"pvz_addresses"`
	Wishes       string `json:"wishes"`
	AntiWishes   string `json:"anti_wishes"`
}

type IncomingView struct {
	AssignmentID      int64      `json:"assignment_id"`
	GiftStatus        string     `json:"gift_status"`
	DeliveryService   string     `json:"delivery_service"`
	DeliveryCode      string     `json:"delivery_code"`
	DeliveryComment   string     `json:"delivery_comment"`
	DeliveryPhotoKey  string     `json:"delivery_photo_key"`
	DeliveryPhotoSize int        `json:"delivery_photo_size"`
	SentAt            *time.Time `json:"sent_at"`
	PickupReadyAt     *time.Time `json:"pickup_ready_at"`
	ReceivedAt        *time.Time `json:"received_at"`
}

type RevealedSanta struct {
	FullName      string `json:"full_name"`
	Username      string `json:"username"`
	Instrument    string `json:"instrument"`
	RevealMessage string `json:"reveal_message"`
}

type AdminUserSummary struct {
	User
	GiftsToID        *int64 `json:"gifts_to_id"`
	GiftsToName      string `json:"gifts_to_name"`
	ReceivesFromID   *int64 `json:"receives_from_id"`
	ReceivesFromName string `json:"receives_from_name"`
	OutgoingStatus   string `json:"outgoing_status"`
	IncomingStatus   string `json:"incoming_status"`
	DeliveryService  string `json:"delivery_service"`
	DeliveryCode     string `json:"delivery_code"`
	DeliveryHasPhoto bool   `json:"delivery_has_photo"`
}

type AdminPairRow struct {
	AssignmentID     int64      `json:"assignment_id"`
	GiverID          int64      `json:"giver_id"`
	GiverName        string     `json:"giver_name"`
	RecipientID      int64      `json:"recipient_id"`
	RecipientName    string     `json:"recipient_name"`
	GiftStatus       string     `json:"gift_status"`
	DeliveryService  string     `json:"delivery_service"`
	DeliveryCode     string     `json:"delivery_code"`
	DeliveryHasPhoto bool       `json:"delivery_has_photo"`
	SentAt           *time.Time `json:"sent_at"`
	ReceivedAt       *time.Time `json:"received_at"`
}
