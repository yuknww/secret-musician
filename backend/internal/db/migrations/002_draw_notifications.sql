-- Only draws committed after this migration enqueue messages. Never resend old results.
CREATE TABLE draw_notifications (
    assignment_id BIGINT PRIMARY KEY REFERENCES assignments(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ
);
CREATE INDEX draw_notifications_due ON draw_notifications(next_attempt_at)
    WHERE sent_at IS NULL AND failed_at IS NULL;
