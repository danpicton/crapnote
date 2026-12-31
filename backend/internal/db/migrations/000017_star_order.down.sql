-- Lossy: which starred notes had once been pinned is not recorded, so they all
-- stay starred and nothing comes back pinned.
DROP INDEX IF EXISTS idx_notes_star_order;
ALTER TABLE notes DROP COLUMN star_order;

ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN pin_order INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_notes_pin_order ON notes(user_id, pin_order);
