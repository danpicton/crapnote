-- Pinning is replaced by a single, hand-ordered list of starred notes.
--
-- Every pinned note becomes starred, and every starred note gets a slot in the
-- order the starred list last showed: pinned notes first in their drag order,
-- then the rest by last update. Archived and trashed notes are numbered too, so
-- a restored note returns to its place. updated_at is left alone.
--
-- star_order counts up from 1 within each user's starred notes; notes that are
-- not starred always carry 0.
ALTER TABLE notes ADD COLUMN star_order INTEGER NOT NULL DEFAULT 0;

UPDATE notes
SET starred    = 1,
    star_order = ranked.position
FROM (
    SELECT id,
           ROW_NUMBER() OVER (
               PARTITION BY user_id
               ORDER BY pinned DESC, pin_order ASC, updated_at DESC, id DESC
           ) AS position
    FROM notes
    WHERE starred = 1 OR pinned = 1
) AS ranked
WHERE notes.id = ranked.id;

DROP INDEX IF EXISTS idx_notes_pin_order;
ALTER TABLE notes DROP COLUMN pin_order;
ALTER TABLE notes DROP COLUMN pinned;

CREATE INDEX IF NOT EXISTS idx_notes_star_order ON notes(user_id, star_order);
