package db

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type DrawNotification struct {
	AssignmentID  int64
	Attempt       int
	TelegramID    int64
	RecipientName string
}

// Lease one job without holding a transaction open during the Telegram request.
// The lease outlives the HTTP timeout. An interrupted worker can be replaced.
func (r *Repo) ClaimDrawNotification(ctx context.Context) (*DrawNotification, error) {
	var job DrawNotification
	err := r.pool.QueryRow(ctx, `
		WITH claimed AS (
			UPDATE draw_notifications
			SET attempts = attempts + 1, next_attempt_at = NOW() + INTERVAL '2 minutes'
			WHERE assignment_id = (
				SELECT assignment_id FROM draw_notifications
				WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at <= NOW()
				ORDER BY next_attempt_at, assignment_id LIMIT 1 FOR UPDATE SKIP LOCKED
			)
			RETURNING assignment_id, attempts
		)
		SELECT c.assignment_id, c.attempts, g.telegram_id, u.full_name
		FROM claimed c
		JOIN assignments a ON a.id = c.assignment_id
		JOIN users g ON g.id = a.giver_id
		JOIN users u ON u.id = a.recipient_id
	`).Scan(&job.AssignmentID, &job.Attempt, &job.TelegramID, &job.RecipientName)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &job, nil
}

func (r *Repo) FinishDrawNotification(ctx context.Context, job *DrawNotification, sent bool, retry time.Duration) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE draw_notifications
		SET sent_at = CASE WHEN $3 THEN NOW() END,
		    failed_at = CASE WHEN NOT $3 AND $4::double precision = 0 THEN NOW() END,
		    next_attempt_at = NOW() + $4 * INTERVAL '1 second'
		WHERE assignment_id = $1 AND attempts = $2 AND sent_at IS NULL AND failed_at IS NULL
	`,
		job.AssignmentID, job.Attempt, sent, retry.Seconds())
	return err
}

func (r *Repo) DrawNotificationCounts(ctx context.Context) (int, int, error) {
	var pending, failed int
	err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FILTER (WHERE failed_at IS NULL), COUNT(failed_at)
		FROM draw_notifications WHERE sent_at IS NULL
	`).Scan(&pending, &failed)
	return pending, failed, err
}
