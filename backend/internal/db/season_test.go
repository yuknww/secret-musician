package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/yuknww/secretMusician_bot/backend/internal/draw"
)

// Set TEST_DATABASE_URL to a disposable PostgreSQL instance. Isolate each
// run in a new schema so production table names are never on the search path.
func seasonRepo(t *testing.T) *Repo {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL integration tests")
	}
	ctx := t.Context()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("season_test_%d", time.Now().UnixNano())
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		pool.Close()
		t.Fatal(err)
	}
	t.Cleanup(func() {
		defer pool.Close()
		if _, err := pool.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	if err := RunMigrations(ctx, pool); err != nil {
		t.Fatal(err)
	}
	return NewRepo(pool)
}

func TestSeason(t *testing.T) {
	r := seasonRepo(t)
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	profile := ProfileInput{FullName: "Player", Phone: "123", HomeAddress: "Test", Wishes: "Music"}
	var ids []int64
	for i := range 7 {
		u, err := r.UpsertTelegramUser(ctx, int64(100+i), "", "", "", false)
		must(err)
		ids = append(ids, u.ID)
		if i < 6 {
			_, err = r.SaveUserProfile(ctx, u.ID, profile)
			must(err)
		}
	}
	ex, err := r.AddExclusion(ctx, ids[0], ids[1], "family")
	must(err)
	must(r.LeaveGame(ctx, ids[0]))
	_, err = r.SaveUserProfile(ctx, ids[0], profile)
	must(err)
	list, err := r.ListExclusions(ctx)
	must(err)
	if len(list) != 1 {
		t.Fatal("exclusion lost on rejoin")
	}
	if _, err := r.ExecuteDraw(ctx, true); !errors.Is(err, ErrNotDue) {
		t.Fatal(err)
	}
	if err := r.Reveal(ctx, false); !errors.Is(err, ErrRevealUnavailable) {
		t.Fatal(err)
	}
	now := time.Now().Add(-time.Minute)
	_, err = r.UpdateSettings(ctx, UpdateSettingsInput{AutoDraw: true, DrawAt: &now, RevealMode: RevealModeManual})
	must(err)

	// Hold the assignment writes until the draw has taken its roster snapshot.
	tx, err := r.pool.Begin(ctx)
	must(err)
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, "LOCK TABLE assignments IN SHARE MODE")
	must(err)
	results := make(chan error, 2)
	go func() { _, e := r.ExecuteDraw(ctx, true); results <- e }()
	for {
		var waiting bool
		must(r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT FROM pg_locks WHERE relation='assignments'::regclass AND NOT granted)`).Scan(&waiting))
		if waiting {
			break
		}
		time.Sleep(time.Millisecond)
	}
	go func() { _, e := r.ExecuteDraw(ctx, false); results <- e }()
	changes := make(chan error, 4)
	go func() { _, e := r.SaveUserProfile(ctx, ids[6], profile); changes <- e }()
	go func() { changes <- r.LeaveGame(ctx, ids[5]) }()
	go func() { changes <- r.DeleteExclusion(ctx, ex.ID) }()
	go func() { _, e := r.AddExclusion(ctx, ids[1], ids[2], "family"); changes <- e }()
	must(tx.Commit(ctx))
	first, second := <-results, <-results
	if first != nil {
		first, second = second, first
	}
	if first != nil || !errors.Is(second, ErrDrawCompleted) {
		t.Fatal(first, second)
	}
	for range 4 {
		if err := <-changes; !errors.Is(err, ErrRegistrationClosed) {
			t.Fatalf("expected registration closed, got %v", err)
		}
	}
	pairs, err := r.ListAdminPairs(ctx)
	must(err)
	if len(pairs) != 6 {
		t.Fatal(len(pairs))
	}
	for _, p := range pairs {
		if p.GiverID == ids[6] || p.RecipientID == ids[6] || p.GiverID == p.RecipientID ||
			(p.GiverID == ids[0] && p.RecipientID == ids[1]) || (p.GiverID == ids[1] && p.RecipientID == ids[0]) {
			t.Fatal(p)
		}
	}
	_, err = r.SaveUserProfile(ctx, ids[0], profile)
	must(err)
	p := pairs[0]
	if _, _, err := r.MarkIncomingReceived(ctx, p.RecipientID); !errors.Is(err, ErrGiftNotSent) {
		t.Fatal(err)
	}
	_, _, err = r.UpdateOutgoingDelivery(ctx, p.GiverID, DeliveryUpdateInput{Service: "Delivery", Code: "test"})
	must(err)
	for _, expected := range []bool{true, false} {
		a, changed, err := r.MarkIncomingReceived(ctx, p.RecipientID)
		must(err)
		if a.GiftStatus != GiftReceived || changed != expected {
			t.Fatal(a, changed)
		}
	}
	_, err = r.CreateChatMessage(ctx, p.AssignmentID, RoleGiver, "test", "", 0)
	must(err)
	if !errors.Is(r.Reveal(ctx, true), ErrRevealUnavailable) {
		t.Fatal("early reveal")
	}
	must(r.Reveal(ctx, false))
	if !errors.Is(r.Reveal(ctx, false), ErrRevealUnavailable) {
		t.Fatal("repeat reveal")
	}
	if _, err := r.ExecuteDraw(ctx, false); !errors.Is(err, ErrDrawCompleted) {
		t.Fatal(err)
	}
	msgs, err := r.ListChatMessages(ctx, p.AssignmentID)
	must(err)
	if len(msgs) != 1 {
		t.Fatal("lost chat")
	}
	pending, failed, err := r.DrawNotificationCounts(ctx)
	must(err)
	if pending != 6 || failed != 0 {
		t.Fatal(pending, failed)
	}
	for i := range 6 {
		job, err := r.ClaimDrawNotification(ctx)
		must(err)
		if job == nil || job.Attempt != 1 {
			t.Fatal(job)
		}
		var delay time.Duration
		if i == 0 {
			delay = time.Minute
		}
		must(r.FinishDrawNotification(ctx, job, i >= 2, delay))
	}
	job, err := r.ClaimDrawNotification(ctx)
	must(err)
	if job != nil {
		t.Fatal("early retry")
	}
	pending, failed, err = r.DrawNotificationCounts(ctx)
	must(err)
	if pending != 1 || failed != 1 {
		t.Fatal(pending, failed)
	}
}

func TestImpossibleDrawRemainsOpen(t *testing.T) {
	r := seasonRepo(t)
	ctx := t.Context()
	_, err := r.pool.Exec(ctx, `INSERT INTO users(telegram_id,is_registered) VALUES (10,true),(20,true);
 INSERT INTO exclusions(user_a_id,user_b_id) VALUES(1,2)`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.ExecuteDraw(ctx, false); !errors.Is(err, draw.ErrNoValidAssignment) {
		t.Fatal(err)
	}
	settings, err := r.GetSettings(ctx)
	if err != nil || settings.Phase != PhaseRegistration {
		t.Fatal(settings, err)
	}
	if err := r.DeleteExclusion(ctx, 1); err != nil {
		t.Fatal(err)
	}
	if n, err := r.ExecuteDraw(ctx, false); err != nil || n != 2 {
		t.Fatal(n, err)
	}
}
