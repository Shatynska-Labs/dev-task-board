# Proposal

## Why

On 2026-12-07 the operator said they need to see at a glance what most needs doing in a project. Workstreams, even with stars, are a list to get lost in, and they do not show what the work is heading for. They asked for a text they can write and later edit, above "In work", and saw a mockup rendered from the board's own markup and approved it: a "Focus" block above "In work", plain text with its line breaks kept, edited in place through an "Edit" toggle.

The operator chose, on 2026-12-07, a note per project, kept on this machine like stars rather than in the repository, and plain text rather than Markdown. Like a star, a note is the operator's view of the board and changes nothing a repository holds, so `README.md`'s Non-Goal "Editing tasks from the page" stands.

- **Workstream**: this change advances none. `see-my-projects-live` is about showing tasks as they stand; a note is not a task and is not read from a repository.

## What Changes

- Each project's page shows a "Focus" block between its heading and "In work". The block holds the project's note as plain text with its line breaks kept, or, with no note, a muted line saying there is none.
- An "Edit" toggle (or "Write a note" where there is none) opens a form with a textarea holding the note and a "Save" button. The form needs no script.
- Saving posts to a new address, `/<workspace>/<project>/note`, guarded as a star is, and is answered `303` back to the page at the block. An empty or blank note clears it.
- Notes are kept in `$XDG_STATE_HOME/dev-task-board/notes.json`, keyed by the project's resolved path, so a project in two workspaces shares its note. A malformed file refuses the start, as a malformed stars file does.
- The block sits outside the parts a project's page is sent in, so it shows at once and stays put while the project is read.
- `README.md` says so; the version rises from `0.17.0` to `0.18.0`.

## Capabilities

### New Capabilities

- `project-notes`: where a project's note is kept, how its file is read and written, and how the page saves it.

### Modified Capabilities

- `board-pages`: "Addresses reach workspaces and projects" admits the note's address; added "A project's page shows its note".

## Impact

- Changed: `src/render.ts`, `src/server.ts`, `src/board.ts`, `src/style.ts`, `src/stars.ts` (its whole-file write shared), a new `src/notes.ts`, their tests, `README.md`, `package.json`, `package-lock.json`.
- `workstream-stars` is unchanged: a star's address, body and checks stay as they are.
- No new dependency.
