# Replace pinning with an ordered Starred list

Notes could be both pinned and starred. Pins sat above every other note in the main list, so a handful of them pushed the most recent notes out of view, and the two marks meant nearly the same thing. Keep one mark, the star, and give the user control of its list.

## Decision

- A note has no pinned state. The main list is ordered by last edit only; nothing overrides that.
- The Starred list is ordered by hand. Each starred note holds a position (`star_order`, from 1). A newly starred note joins the end, and unstarring clears the position.
- A reorder names the notes in the new order. The server deals those notes back into the positions they already held, so a starred note the client did not name (archived, or starred on another device a moment ago) keeps its place.
- Arranging needs the server and the full Starred list. It is not offered offline, or while a search or tag filter hides part of the list.
- Pinned notes became starred notes, ahead of the notes that were already starred: first the pins in their old order, then the stars by last edit. The same rule converts the copy each device keeps for offline use.

## Consequences

The database migration cannot be undone: once a pin is a star, nothing records which it was. The API loses `PATCH /api/notes/{id}/pin`, `PUT /api/notes/pins/order` and the `pinned` and `pin_order` fields, and the CLI loses `notes pin`. Scripts that used them must move to starring.
