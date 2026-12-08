export type GamePhase = 'registration' | 'active' | 'revealed';
export type GiftStatus = 'preparing' | 'in_transit' | 'at_pvz' | 'received';
export type RevealMode = 'date_or_received' | 'date' | 'received' | 'manual';
export type ChatChannel = 'recipient' | 'santa';

export interface GameSettings {
  id: number;
  title: string;
  greeting: string;
  budget_min: string;
  budget_max: string;
  phase: GamePhase;
  draw_at: string | null;
  auto_draw: boolean;
  send_deadline: string | null; // YYYY-MM-DD
  reveal_at: string | null;
  reveal_mode: RevealMode;
  updated_at: string;
}

export interface User {
  id: number;
  telegram_id: number;
  username: string;
  tg_first_name: string;
  tg_photo_url: string;
  full_name: string;
  phone: string;
  instrument: string;
  clothing_size: string;
  home_address: string;
  pvz_addresses: string;
  wishes: string;
  anti_wishes: string;
  is_admin: boolean;
  is_registered: boolean;
  created_at: string;
  updated_at: string;
}

export interface ParticipantPreview {
  id: number;
  full_name: string;
  instrument: string;
  is_me: boolean;
}

export interface WishlistItem {
  id: number;
  user_id: number;
  title: string;
  url: string;
  store: string;
  price: string;
  note: string;
  created_at: string;
}

export interface RecipientCard {
  id: number;
  full_name: string;
  username: string;
  phone: string;
  instrument: string;
  clothing_size: string;
  home_address: string;
  pvz_addresses: string;
  wishes: string;
  anti_wishes: string;
}

export interface OutgoingView {
  assignment_id: number;
  gift_status: GiftStatus;
  delivery_service: string;
  delivery_code: string;
  delivery_comment: string;
  delivery_photo_key: string;
  delivery_photo_size: number;
  sent_at: string | null;
  pickup_ready_at: string | null;
  received_at: string | null;
  reveal_message: string;
  recipient: RecipientCard;
  wishlist: WishlistItem[];
}

export interface IncomingView {
  assignment_id: number;
  gift_status: GiftStatus;
  delivery_service: string;
  delivery_code: string;
  delivery_comment: string;
  delivery_photo_key: string;
  delivery_photo_size: number;
  sent_at: string | null;
  pickup_ready_at: string | null;
  received_at: string | null;
}

export interface RevealedSanta {
  full_name: string;
  username: string;
  instrument: string;
  reveal_message: string;
}

export interface BootstrapResponse {
  settings: GameSettings;
  me: User;
  my_wishlist: WishlistItem[];
  participant_count: number;
  participants_preview: ParticipantPreview[];
  outgoing: OutgoingView | null;
  incoming: IncomingView | null;
  can_reveal: boolean;
  revealed_santa: RevealedSanta | null;
  unread: {
    recipient: number;
    santa: number;
  };
}

export interface ChatMessage {
  id: number;
  assignment_id: number;
  sender_role: 'giver' | 'recipient';
  text: string;
  photo_key: string;
  photo_size_bytes: number;
  is_read: boolean;
  created_at: string;
}

export interface AdminOverview {
  settings: GameSettings;
  total_users: number;
  sent_count: number;
  at_pvz_count: number;
  received_count: number;
  exclusions_cnt: number;
  can_draw: boolean;
  draw_error: string;
  media_backend: string;
}

export interface AdminUserSummary extends User {
  gifts_to_id: number | null;
  gifts_to_name: string;
  receives_from_id: number | null;
  receives_from_name: string;
  outgoing_status: GiftStatus;
  incoming_status: GiftStatus;
  delivery_service: string;
  delivery_code: string;
  delivery_has_photo: boolean;
}

export interface AdminUserDetail {
  user: User;
  wishlist: WishlistItem[];
  outgoing: {
    gift_status: GiftStatus;
    delivery_service: string;
    delivery_code: string;
    delivery_comment: string;
    delivery_photo_key: string;
    sent_at: string | null;
    received_at: string | null;
  } | null;
  incoming: {
    gift_status: GiftStatus;
    delivery_service: string;
    delivery_code: string;
    received_at: string | null;
  } | null;
  gifts_to_name: string;
  receives_from_name: string;
}

export interface AdminPairRow {
  assignment_id: number;
  giver_id: number;
  giver_name: string;
  recipient_id: number;
  recipient_name: string;
  gift_status: GiftStatus;
  delivery_service: string;
  delivery_code: string;
  delivery_has_photo: boolean;
  sent_at: string | null;
  received_at: string | null;
}

export interface Exclusion {
  id: number;
  user_a_id: number;
  user_b_id: number;
  user_a_name: string;
  user_b_name: string;
  reason: string;
}
