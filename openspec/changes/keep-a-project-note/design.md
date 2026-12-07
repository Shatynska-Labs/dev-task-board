# Design

## Context

See `proposal.md` for why. A project's page is `projectPageStart` (layout, heading, the hidden stars form, the first part) followed by further parts and `projectPageEnd`; every part is a `section.phase`, and CSS hides all but the last. Stars are kept by `src/stars.ts` in a JSON file under the state directory, loaded at start by `src/board.ts`, written whole through a file renamed over it, one write at a time. The only `POST`s are a star to a project's address and a save to `/settings`, each checked for `Sec-Fetch-Site: same-origin` and the board's own `Origin`, with a body limit of 4096 bytes.

## Goals / Non-Goals

**Goals**: one plain-text note per project, visible at once above "In work", edited from the page without a script, kept on this machine.

**Non-Goals**:

- Writing the note to the repository, or reading it from one. The operator chose this machine.
- Markdown or any formatting beyond kept line breaks.
- A note per workspace, or the note on the overview.
- Saving the note in the background; the form posts and the page is drawn again.

## Decisions

**1. Its own file, `notes.json`.** In the same directory as `stars.json`: `{"version": 1, "notes": {"<project path>": "<text>"}}`, keyed by the path as settings resolve it, keys sorted, with no key for a project with no note. A separate file keeps the stars file's shape and its specification unchanged. `src/notes.ts` mirrors `src/stars.ts`: read at start, a missing file is no notes, a malformed one refuses the start without being overwritten, and each save is written whole, one at a time, each from the result of the one before. The whole-file write is exported from `src/stars.ts` and used by both.

**2. Its own address.** `POST /<workspace>/<project>/note`, with one field, `note`. A separate address keeps a star's checks, and its 4096-byte limit, unchanged; a note needs more, since a Cyrillic character is six bytes percent-encoded. The body limit for this address is 65536 bytes. The checks run in the order a star's do: the address names a held project, else 404; `Sec-Fetch-Site` `same-origin` and the board's own `Origin`, else 403; the body within its limit, else 413; exactly one `note` field, else 400. It reads nothing and starts no read, and is answered `303` to `/<workspace>/<project>#note`. A note that cannot be written is answered 500 with a page saying so and why, and the note held is unchanged.

**3. What is kept.** The text as sent, with `\r\n` and lone `\r` turned into `\n`, since a textarea sends `\r\n`. A text that is empty or only whitespace clears the note. Nothing else is trimmed.

**4. Outside the parts.** The block is drawn once, after the heading and before the first part, by `projectPageStart` and `renderProject`, from the note as it is when the request comes. The parts are drawn as reads end, and the note does not depend on a read, so it does not flicker or move between parts. Its form is an ordinary form in the block, not the hidden stars form.

**5. Markup.** `<section class="note" id="note">` holding `<h2>Focus</h2>`; a `<details class="edit">` whose summary reads `Edit`, or `Write a note` where there is none, and whose body is the form, with a `textarea name="note"` holding the note escaped and written after a line break, since HTML drops one line break that directly follows `<textarea>` and a note beginning with one would otherwise lose it on each save, a `Save` button and a line saying the note is kept on this machine; then the note in `<p class="text">`, escaped, shown with `white-space: pre-wrap`, or `<p class="empty">No note. Write what this project is heading for.</p>`. While the toggle is open, CSS hides the text. The `details` carries no `data-key`, so the page's script does not reopen it after a save. The style is the mockup's: a panel with the work colour as its left border.

## Risks / Trade-offs

- Saving draws the page again, which reads the project again; the page shows what is held at once, and the script returns the open blocks and scroll position, so the cost is the read the operator would make on any refresh.
- A note on one machine is not seen on another, nor by agent sessions; the operator chose that.
- Two tabs editing one note: the last save wins.
