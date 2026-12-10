# Tasks

## 1. Notes kept

- [x] 1.1 Export the whole-file write from `src/stars.ts`, and write `src/notes.ts`: `notesPath`, `loadNotes` returning `note(path)` and `save(path, text)`, the file's shape, its refusal and its one-at-a-time writes (design decisions 1 and 3); verify with the derived tests for "Notes are kept on this machine" and "A bad notes file refuses the start".
- [x] 1.2 In `src/board.ts`, load the notes at start beside the stars, refusing the start on a bad file, and pass them to the server; verify with the derived tests for "A bad notes file refuses the start".

## 2. The page and the address

- [x] 2.1 In `src/render.ts` and `src/style.ts`, draw the note's block after the heading in `projectPageStart` and `renderProject` (design decisions 4 and 5); verify with the derived tests for "A project's page shows its note".
- [x] 2.2 In `src/server.ts`, answer `POST /<workspace>/<project>/note` with its checks and its 65536-byte limit, `404` for any other method there, and pass the note to a project's page (design decision 2); verify with the derived tests for "The page saves a note", "Only the board's own page saves a note" and "Addresses reach workspaces and projects".

## 3. Record and release

- [x] 3.1 In `README.md`, say under Non-Goals that a note, like a star, is the operator's view kept on this machine; under Technology, revise "no state beyond a cache and the stars" to name the notes; under Architecture, say where notes are kept, and revise "The one request that changes anything is a `POST` to a project's address" to name the note's address beside the star's and the settings' save; under Status, the Focus block; verify by reading it against `design.md`.
- [x] 3.2 Raise the version from `0.17.0` to `0.18.0` in `package.json` and `package-lock.json`; verify with `npm run check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:package` and `npm audit --audit-level=high`.

## 4. Confirm

- [x] 4.1 After the release is approved, run `npx dev-task-board@0.18.0`, write a note on a project's page, save it, reload and restart the board, and see the note above "In work" each time; the operator confirms.
  - Confirmed by the operator on 2026-12-09: 0.18.0 approved and published, run with `npx dev-task-board@0.18.0`, and reported working; archived on their word on 2026-12-10.
