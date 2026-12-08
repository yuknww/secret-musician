CREATE TABLE IF NOT EXISTS game_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL DEFAULT 'Тайный Музыкант',
    greeting TEXT NOT NULL DEFAULT 'Дарим друг другу рождественские сюрпризы, тепло и молитву в нашем чате музыкантов',
    budget_min TEXT NOT NULL DEFAULT '1 500',
    budget_max TEXT NOT NULL DEFAULT '3 000',
    phase TEXT NOT NULL DEFAULT 'registration' CHECK (phase IN ('registration', 'active', 'revealed')),
    draw_at TIMESTAMPTZ,
    auto_draw BOOLEAN NOT NULL DEFAULT TRUE,
    send_deadline DATE,
    reveal_at TIMESTAMPTZ,
    reveal_mode TEXT NOT NULL DEFAULT 'date_or_received' CHECK (reveal_mode IN ('date_or_received', 'date', 'received', 'manual')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO game_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    telegram_id BIGINT UNIQUE NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    tg_first_name TEXT NOT NULL DEFAULT '',
    tg_photo_url TEXT NOT NULL DEFAULT '',
    full_name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    instrument TEXT NOT NULL DEFAULT '',
    clothing_size TEXT NOT NULL DEFAULT '—',
    home_address TEXT NOT NULL DEFAULT '',
    pvz_addresses TEXT NOT NULL DEFAULT '',
    wishes TEXT NOT NULL DEFAULT '',
    anti_wishes TEXT NOT NULL DEFAULT '',
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_registered BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wishlist_items (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    store TEXT NOT NULL DEFAULT '',
    price TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wishlist_user_id ON wishlist_items(user_id);

CREATE TABLE IF NOT EXISTS exclusions (
    id BIGSERIAL PRIMARY KEY,
    user_a_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_b_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (user_a_id < user_b_id),
    UNIQUE (user_a_id, user_b_id)
);

CREATE TABLE IF NOT EXISTS assignments (
    id BIGSERIAL PRIMARY KEY,
    giver_id BIGINT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id BIGINT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gift_status TEXT NOT NULL DEFAULT 'preparing' CHECK (gift_status IN ('preparing', 'in_transit', 'at_pvz', 'received')),
    delivery_service TEXT NOT NULL DEFAULT '',
    delivery_code TEXT NOT NULL DEFAULT '',
    delivery_comment TEXT NOT NULL DEFAULT '',
    delivery_photo_key TEXT NOT NULL DEFAULT '',
    delivery_photo_size INTEGER NOT NULL DEFAULT 0,
    sent_at TIMESTAMPTZ,
    pickup_ready_at TIMESTAMPTZ,
    received_at TIMESTAMPTZ,
    reveal_message TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (giver_id <> recipient_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGSERIAL PRIMARY KEY,
    assignment_id BIGINT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('giver', 'recipient')),
    text TEXT NOT NULL DEFAULT '',
    photo_key TEXT NOT NULL DEFAULT '',
    photo_size_bytes INTEGER NOT NULL DEFAULT 0,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_assignment ON chat_messages(assignment_id, id);
