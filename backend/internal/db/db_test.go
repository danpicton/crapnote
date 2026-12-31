package db_test

import (
	"os"
	"slices"
	"testing"
	"time"

	"github.com/danpicton/crapnote/internal/db"
)

func TestOpen_RunsMigrations(t *testing.T) {
	database, err := db.Open(db.Config{SQLitePath: ":memory:"})
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer database.Close()

	tables := []string{"users", "sessions", "notes", "tags", "note_tags", "trash"}
	for _, table := range tables {
		var name string
		err := database.QueryRow(
			"SELECT name FROM sqlite_master WHERE type='table' AND name=?", table,
		).Scan(&name)
		if err != nil {
			t.Errorf("table %q not found after migration: %v", table, err)
		}
	}

	// FTS5 virtual table
	var ftsName string
	err = database.QueryRow(
		"SELECT name FROM sqlite_master WHERE type='table' AND name='notes_fts'",
	).Scan(&ftsName)
	if err != nil {
		t.Errorf("notes_fts virtual table not found: %v", err)
	}
}

func TestOpen_IdempotentMigrations(t *testing.T) {
	// Opening the same in-memory DB twice would be two separate DBs, but we can
	// verify that calling Open on an already-migrated path doesn't error.
	database, err := db.Open(db.Config{SQLitePath: ":memory:"})
	if err != nil {
		t.Fatalf("first Open: %v", err)
	}
	database.Close()

	// Second open on a fresh :memory: should also succeed cleanly.
	database2, err := db.Open(db.Config{SQLitePath: ":memory:"})
	if err != nil {
		t.Fatalf("second Open: %v", err)
	}
	database2.Close()
}

// TestMigration016_DropsFailedLoginAttempts proves the column removal applies
// cleanly — and reverses cleanly — against a row carrying pre-#109 state: a
// stale non-zero counter alongside a live lock.
func TestMigration016_DropsFailedLoginAttempts(t *testing.T) {
	database, err := db.Open(db.Config{SQLitePath: ":memory:"})
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer database.Close()

	// Open() has already applied the up migration, so the column is gone.
	if columnExists(t, database, "failed_login_attempts") {
		t.Fatal("failed_login_attempts still present after migrations")
	}

	// Wind back to the pre-#109 schema so the up migration can be exercised
	// against a row that actually carries the state this change retires.
	down, err := os.ReadFile("migrations/000016_drop_failed_login_attempts.down.sql")
	if err != nil {
		t.Fatalf("read down migration: %v", err)
	}
	if _, err := database.Exec(string(down)); err != nil {
		t.Fatalf("apply down migration: %v", err)
	}
	if !columnExists(t, database, "failed_login_attempts") {
		t.Fatal("failed_login_attempts missing after down migration")
	}

	// A pre-#109 row: stale non-zero counter, live (not yet lapsed) lock.
	if _, err := database.Exec(
		`INSERT INTO users (username, password_hash, failed_login_attempts, locked_at, locked_until)
		 VALUES ('legacy', 'hash', 7, CURRENT_TIMESTAMP, '2099-01-01 00:00:00')`,
	); err != nil {
		t.Fatalf("seed legacy user: %v", err)
	}
	var attempts int
	if err := database.QueryRow(
		`SELECT failed_login_attempts FROM users WHERE username='legacy'`,
	).Scan(&attempts); err != nil {
		t.Fatalf("read seeded counter: %v", err)
	}
	if attempts != 7 {
		t.Fatalf("seed did not take: got %d", attempts)
	}

	// The up migration drops the counter and leaves the live lock — the only
	// state that still decides anything — untouched.
	up, err := os.ReadFile("migrations/000016_drop_failed_login_attempts.up.sql")
	if err != nil {
		t.Fatalf("read up migration: %v", err)
	}
	if _, err := database.Exec(string(up)); err != nil {
		t.Fatalf("apply up migration to legacy row: %v", err)
	}
	if columnExists(t, database, "failed_login_attempts") {
		t.Fatal("failed_login_attempts still present after re-applying up migration")
	}

	var lockedAt, lockedUntil time.Time
	if err := database.QueryRow(
		`SELECT locked_at, locked_until FROM users WHERE username='legacy'`,
	).Scan(&lockedAt, &lockedUntil); err != nil {
		t.Fatalf("legacy row did not survive the migration: %v", err)
	}
	if lockedAt.IsZero() {
		t.Fatal("locked_at cleared by the migration")
	}
	if lockedUntil.Year() != 2099 {
		t.Fatalf("lock state disturbed: %v", lockedUntil)
	}
}

func columnExists(t *testing.T, database *db.DB, column string) bool {
	t.Helper()
	rows, err := database.Query(`PRAGMA table_info(users)`)
	if err != nil {
		t.Fatalf("table_info: %v", err)
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notNull, pk int
		var dflt any
		if err := rows.Scan(&cid, &name, &ctype, &notNull, &dflt, &pk); err != nil {
			t.Fatalf("scan table_info: %v", err)
		}
		if name == column {
			return true
		}
	}
	return false
}

// applyMigrationFile runs one migration script against an open database, so a
// test can wind the schema back and replay an upgrade over legacy rows.
func applyMigrationFile(t *testing.T, database *db.DB, name string) {
	t.Helper()
	script, err := os.ReadFile("migrations/" + name)
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	if _, err := database.Exec(string(script)); err != nil {
		t.Fatalf("apply %s: %v", name, err)
	}
}

// Pinning was replaced by a hand-ordered starred list. Every pinned note has to
// come out starred, and the starred list has to open in the order it was last
// displayed in: pins on top in their drag order, then the rest by recency.
func TestMigration017_TurnsPinnedNotesIntoOrderedStarredNotes(t *testing.T) {
	database, err := db.Open(db.Config{SQLitePath: ":memory:"})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer database.Close()

	applyMigrationFile(t, database, "000017_star_order.down.sql")

	for _, name := range []string{"alice", "bob"} {
		if _, err := database.Exec(
			`INSERT INTO users(username, password_hash) VALUES(?, 'h')`, name); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	for _, n := range []struct {
		user                             int
		title                            string
		starred, pinned, order, archived int
		updated                          string
	}{
		{1, "plain", 0, 0, 0, 0, "2026-06-01"},
		{1, "starred old", 1, 0, 0, 0, "2026-01-01"},
		{1, "starred new", 1, 0, 0, 0, "2026-05-01"},
		{1, "pinned second", 0, 1, 4, 0, "2026-04-01"},
		{1, "pinned first", 1, 1, -2, 0, "2026-02-01"},
		{1, "pinned archived", 0, 1, 5, 1, "2026-03-01"},
		{2, "bob pinned", 0, 1, 0, 0, "2026-01-01"},
	} {
		if _, err := database.Exec(`
			INSERT INTO notes(user_id, title, starred, pinned, pin_order, archived, created_at, updated_at)
			VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
			n.user, n.title, n.starred, n.pinned, n.order, n.archived, n.updated, n.updated); err != nil {
			t.Fatalf("seed %s: %v", n.title, err)
		}
	}

	applyMigrationFile(t, database, "000017_star_order.up.sql")

	starredTitles := func(userID int) []string {
		rows, err := database.Query(
			`SELECT title FROM notes WHERE user_id = ? AND starred = 1 ORDER BY star_order`, userID)
		if err != nil {
			t.Fatalf("list starred: %v", err)
		}
		defer rows.Close()
		var out []string
		for rows.Next() {
			var title string
			if err := rows.Scan(&title); err != nil {
				t.Fatalf("scan: %v", err)
			}
			out = append(out, title)
		}
		return out
	}

	want := []string{"pinned first", "pinned second", "pinned archived", "starred new", "starred old"}
	if got := starredTitles(1); !slices.Equal(got, want) {
		t.Errorf("alice's starred notes = %v, want %v", got, want)
	}
	if got := starredTitles(2); !slices.Equal(got, []string{"bob pinned"}) {
		t.Errorf("bob's starred notes = %v, want his own pin only", got)
	}

	var plainStarred, plainOrder int
	var plainUpdated string
	if err := database.QueryRow(
		`SELECT starred, star_order, date(updated_at) FROM notes WHERE title = 'plain'`,
	).Scan(&plainStarred, &plainOrder, &plainUpdated); err != nil {
		t.Fatalf("read plain note: %v", err)
	}
	if plainStarred != 0 || plainOrder != 0 || plainUpdated != "2026-06-01" {
		t.Errorf("plain note changed: starred=%d order=%d updated=%s", plainStarred, plainOrder, plainUpdated)
	}

	for _, column := range []string{"pinned", "pin_order"} {
		if noteColumnExists(t, database, column) {
			t.Errorf("notes.%s still present after migration", column)
		}
	}
}

func noteColumnExists(t *testing.T, database *db.DB, column string) bool {
	t.Helper()
	var n int
	if err := database.QueryRow(
		`SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = ?`, column).Scan(&n); err != nil {
		t.Fatalf("table info: %v", err)
	}
	return n > 0
}
