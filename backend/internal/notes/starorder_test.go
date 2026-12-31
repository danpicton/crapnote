package notes_test

import (
	"context"
	"testing"

	"github.com/danpicton/crapnote/internal/notes"
)

// ids returns the note IDs of a listing, in order.
func ids(list []*notes.Note) []int64 {
	out := make([]int64, len(list))
	for i, n := range list {
		out[i] = n.ID
	}
	return out
}

func equalIDs(got []int64, want ...int64) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

// seedStarred creates one note per title and stars each in turn, returning them
// in the order they were starred.
func seedStarred(t *testing.T, repo *notes.Repo, userID int64, titles ...string) []*notes.Note {
	t.Helper()
	ctx := context.Background()
	out := make([]*notes.Note, 0, len(titles))
	for _, title := range titles {
		n, err := repo.Create(ctx, userID, title, "")
		if err != nil {
			t.Fatalf("create %s: %v", title, err)
		}
		if err := repo.SetStarred(ctx, n.ID, userID, true); err != nil {
			t.Fatalf("star %s: %v", title, err)
		}
		out = append(out, n)
	}
	return out
}

func listStarred(t *testing.T, repo *notes.Repo, userID int64) []*notes.Note {
	t.Helper()
	starred := true
	list, err := repo.List(context.Background(), userID, notes.ListFilter{Starred: &starred})
	if err != nil {
		t.Fatalf("list starred: %v", err)
	}
	return list
}

func TestNoteRepo_NewlyStarredNoteGoesToTheEndOfTheStarredList(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	starred := seedStarred(t, repo, userID, "first", "second", "third")

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, starred[0].ID, starred[1].ID, starred[2].ID) {
		t.Fatalf("got %v, want the order the notes were starred in", got)
	}
}

func TestNoteRepo_StarredListIgnoresRecency(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	starred := seedStarred(t, repo, userID, "a", "b")
	body := "edited"
	if _, err := repo.Update(context.Background(), starred[1].ID, userID, nil, &body); err != nil {
		t.Fatalf("update: %v", err)
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, starred[0].ID, starred[1].ID) {
		t.Fatalf("got %v, want an edit to leave the starred order alone", got)
	}
}

func TestNoteRepo_MainListIgnoresStars(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	starred := seedStarred(t, repo, userID, "starred")
	plain, err := repo.Create(ctx, userID, "newer", "")
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	list, err := repo.List(ctx, userID, notes.ListFilter{})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if !equalIDs(ids(list), plain.ID, starred[0].ID) {
		t.Fatalf("got %v, want the most recent note first whatever is starred", ids(list))
	}
}

func TestNoteRepo_RestarringMovesANoteToTheEnd(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	starred := seedStarred(t, repo, userID, "a", "b")
	for _, on := range []bool{false, true} {
		if err := repo.SetStarred(ctx, starred[0].ID, userID, on); err != nil {
			t.Fatalf("set starred %v: %v", on, err)
		}
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, starred[1].ID, starred[0].ID) {
		t.Fatalf("got %v, want the restarred note last", got)
	}
}

func TestNoteRepo_StarringAStarredNoteKeepsItsPlace(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	starred := seedStarred(t, repo, userID, "a", "b")
	if err := repo.SetStarred(context.Background(), starred[0].ID, userID, true); err != nil {
		t.Fatalf("star again: %v", err)
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, starred[0].ID, starred[1].ID) {
		t.Fatalf("got %v, want the order unchanged", got)
	}
}

func TestNoteRepo_UnstarredNotesCarryNoStarOrder(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	starred := seedStarred(t, repo, userID, "a", "b")
	if err := repo.SetStarred(ctx, starred[1].ID, userID, false); err != nil {
		t.Fatalf("unstar: %v", err)
	}

	got, err := repo.Get(ctx, starred[1].ID, userID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if got.Starred || got.StarOrder != 0 {
		t.Fatalf("starred=%v star_order=%d, want false and 0", got.Starred, got.StarOrder)
	}
}

func TestNoteRepo_ReorderStarredSetsExplicitOrder(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	starred := seedStarred(t, repo, userID, "a", "b", "c")
	want := []int64{starred[1].ID, starred[2].ID, starred[0].ID}
	if err := repo.ReorderStarred(context.Background(), userID, want); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, want...) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// A note starred after a reorder still joins at the end.
	late := seedStarred(t, repo, userID, "late")
	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, append(want, late[0].ID)...) {
		t.Fatalf("got %v, want the late star last", got)
	}
}

func TestNoteRepo_StarOrderChangesLeaveUpdatedAtAlone(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	starred := seedStarred(t, repo, userID, "a", "b")
	before := starred[0].UpdatedAt
	if err := repo.ReorderStarred(ctx, userID, []int64{starred[1].ID, starred[0].ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	got, err := repo.Get(ctx, starred[0].ID, userID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	// Neither starring nor reordering is a content edit; bumping updated_at
	// would reshuffle the main list, which orders purely by it.
	if !got.UpdatedAt.Equal(before) {
		t.Fatalf("updated_at changed: %v -> %v", before, got.UpdatedAt)
	}
}

func TestNoteRepo_ReorderStarredIgnoresForeignAndUnstarredIDs(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	starred := seedStarred(t, repo, userID, "a", "b")
	plain, err := repo.Create(ctx, userID, "plain", "")
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if err := repo.ReorderStarred(ctx, userID, []int64{starred[1].ID, 99999, plain.ID, starred[0].ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, starred[1].ID, starred[0].ID) {
		t.Fatalf("got %v, want only the starred pair, reordered", got)
	}
	if got, _ := repo.Get(ctx, plain.ID, userID); got.StarOrder != 0 {
		t.Fatalf("unstarred note got star_order %d, want 0", got.StarOrder)
	}
}

func TestNoteRepo_ReorderStarredIsScopedToTheOwner(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	res, err := database.Exec(
		`INSERT INTO users(username, password_hash) VALUES(?, ?)`, "other", "$2a$12$fakehash")
	if err != nil {
		t.Fatalf("seed other user: %v", err)
	}
	otherID, _ := res.LastInsertId()

	mine := seedStarred(t, repo, userID, "mine-a", "mine-b")
	theirs := seedStarred(t, repo, otherID, "theirs-a", "theirs-b")

	if err := repo.ReorderStarred(context.Background(), userID,
		[]int64{theirs[1].ID, theirs[0].ID, mine[1].ID, mine[0].ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	if got := ids(listStarred(t, repo, otherID)); !equalIDs(got, theirs[0].ID, theirs[1].ID) {
		t.Fatalf("other user's order changed: %v", got)
	}
}

func TestNoteRepo_ReorderStarredAcceptsAnEmptyList(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)

	if err := repo.ReorderStarred(context.Background(), userID, nil); err != nil {
		t.Fatalf("reorder: %v", err)
	}
}

// The client can only name the starred notes it can see. Archived notes, and
// any starred on another device since the list loaded, are not in the request —
// they have to keep their places rather than collide with the ones that moved.
func TestNoteRepo_ReorderStarredKeepsUnnamedNotesInTheirSlots(t *testing.T) {
	database := openTestDB(t)
	userID := seedUser(t, database)
	repo := notes.NewRepo(database)
	ctx := context.Background()

	n := seedStarred(t, repo, userID, "a", "b", "c", "d")
	if err := repo.Archive(ctx, n[1].ID, userID); err != nil {
		t.Fatalf("archive: %v", err)
	}

	// The visible list is a, c, d; the user drags d to the top.
	if err := repo.ReorderStarred(ctx, userID, []int64{n[3].ID, n[0].ID, n[2].ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}
	if err := repo.Unarchive(ctx, n[1].ID, userID); err != nil {
		t.Fatalf("unarchive: %v", err)
	}

	if got := ids(listStarred(t, repo, userID)); !equalIDs(got, n[3].ID, n[1].ID, n[0].ID, n[2].ID) {
		t.Fatalf("got %v, want b back in second place", got)
	}
}
