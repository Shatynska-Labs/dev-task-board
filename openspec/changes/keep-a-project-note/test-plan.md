# Test plan: keep-a-project-note

Derived from the approved plan at commit `2fce726`, from the delta specs `specs/project-notes/spec.md` (ADDED) and `specs/board-pages/spec.md` (MODIFIED "Addresses reach workspaces and projects", ADDED "A project's page shows its note"), before any implementation. This file is not an artifact the OpenSpec schema knows about; it will not appear among `openspec instructions apply`'s context files and must be read on purpose.

## Files written

All new; no existing test file was edited, deleted or disabled.

- `tests/notes.test.ts` — `src/notes.ts` directly: `notesPath`, `loadNotes`, `note`, `save`.
- `tests/notes-saved.test.ts` — the server holding notes loaded by the real `loadNotes` from a temporary file, so what a request saves is read back from the file.
- `tests/notes-server.test.ts` — the server with stubs of the `reads`, `Stars` and notes ports: the note's address, its checks, and the page's Focus block.
- `tests/notes-parts.test.ts` — a project's page sent in several parts while read, through `createReads` and a stub tool.
- `tests/notes-board.test.ts` — the built command (`dist/cli.js`) started on a machine with a fixture repository.

Selecting a test: `npx vitest run <file> -t "<full name>"`, where the full name is the describe path and test name joined by spaces, as listed below (`-t` takes a pattern; the names below are unique within their file).

## Scenarios and their tests

31 scenarios in the delta specs; 31 accounted for below, all covered.

### project-notes — Notes are kept on this machine

1. **No file** — `tests/notes.test.ts` "Notes are kept on this machine No file loads a missing file as no notes"; `tests/notes-board.test.ts` "Notes are kept on this machine No file starts with no notes file, and the project shows no note".
2. **A note survives a restart** — `tests/notes.test.ts` "Notes are kept on this machine A note survives a restart holds Ship the gate for /p/one when loaded again from the same file"; `tests/notes-board.test.ts` "Notes are kept on this machine A note survives a restart shows Ship the gate on the project's page after the board is stopped and started again".
3. **The file's content** — `tests/notes.test.ts` "Notes are kept on this machine The file's content holds /p/one then /p/two, sorted, after b for /p/two and then a for /p/one, creating the directory"; "… The file's content gives the notes it has saved".
4. **One project in two workspaces** — `tests/notes-server.test.ts` "Notes are kept on this machine One project in two workspaces shows on /b/one the note saved from /a/one".
5. **Overlapping saves** — `tests/notes.test.ts` "Notes are kept on this machine Overlapping saves keeps both notes when /p/one and /p/two are saved at once"; `tests/notes-saved.test.ts` "Notes are kept on this machine Overlapping saves keeps both notes when /work/one and /work/two are saved by two requests at once".
6. **The state directory from the environment** — `tests/notes.test.ts` "Notes are kept on this machine The state directory from the environment" (three tests: `/s`, unset, empty); `tests/notes-board.test.ts` "Notes are kept on this machine The state directory from the environment" (five tests: writes a saved note under `$XDG_STATE_HOME`, a bad file there refuses the start, `~/.local/state` not read where it is set, and `~/.local/state` read where it is unset and where empty).

### project-notes — A bad notes file refuses the start

7. **Not JSON** — `tests/notes.test.ts` "A bad notes file refuses the start Not JSON refuses {not json, naming the file, and leaves it unchanged"; `tests/notes-board.test.ts` "A bad notes file refuses the start Not JSON exits non-zero naming the file, and leaves the file unchanged".
8. **Not text** — `tests/notes.test.ts` "A bad notes file refuses the start Not text" (the scenario's file, and an `it.each` of other shapes); `tests/notes-board.test.ts` "A bad notes file refuses the start Not text exits non-zero naming the file for {\"/p/one\": [\"a\"]}".
9. **Another version** — `tests/notes.test.ts` "A bad notes file refuses the start Another version refuses version 2, naming the file and the version"; `tests/notes-board.test.ts` "A bad notes file refuses the start Another version exits non-zero naming the file and version 2".
10. **A hand edit out of order** — `tests/notes.test.ts` "A bad notes file refuses the start A hand edit out of order accepts disorder, an empty note and a blank one, and the next write sorts the keys and omits them"; `tests/notes-board.test.ts` "A bad notes file refuses the start A hand edit out of order starts with keys out of order, an empty note and a blank one, and the next save sorts the keys and omits them".

Also from the requirement's text, not a scenario: `tests/notes.test.ts` "A bad notes file refuses the start A file that cannot be read refuses a notes.json that is a directory, naming it".

### project-notes — The page saves a note

11. **Saving** — `tests/notes-server.test.ts` "The page saves a note Saving answers 303 to /work/one#note, keeps Ship the gate as one's note, and starts no read"; "… Saving percent-encodes the project's name in the address it answers with"; `tests/notes-saved.test.ts` "The page saves a note Saving keeps Ship the gate in the notes file under one's path, starting no read".
12. **Line breaks** — `tests/notes-saved.test.ts` "The page saves a note Line breaks keeps one%0D%0Atwo%0Dthree as one\ntwo\nthree"; `tests/notes.test.ts` "Notes are kept on this machine What is kept keeps each \r\n and each lone \r as \n".
13. **Clearing** — `tests/notes-saved.test.ts` "The page saves a note Clearing answers note= with 303, …" and "… answers note=%20%0D%0A with 303, …"; `tests/notes.test.ts` "Notes are kept on this machine What is kept clears the note on an empty text, leaving no key" and "… on a text of only whitespace, leaving no key".
14. **A note that cannot be saved** — `tests/notes-server.test.ts` "The page saves a note A note that cannot be saved answers 500 with a page saying the note could not be saved and why, escaped, and the note is unchanged"; `tests/notes-saved.test.ts` "The page saves a note A note that cannot be saved answers 500 with a page saying so where the file's directory cannot be written, and the note is unchanged"; `tests/notes.test.ts` "Notes are kept on this machine A note that cannot be saved rejects the save and holds the note unchanged where the directory cannot be written". The two directory-permission tests skip when run as root.

### project-notes — Only the board's own page saves a note

All in `tests/notes-server.test.ts`, under "Only the board's own page saves a note".

15. **From another site** — "From another site answers 403 with Sec-Fetch-Site cross-site, and the note is unchanged"; "… with Origin http://evil.example, …".
16. **Without the headers** — "Without the headers answers 403 with no Sec-Fetch-Site, …"; "… with no Origin, …".
17. **A long note within the limit** — "A long note within the limit answers 303 to 2000 Cyrillic characters, percent-encoded, and the note holds them".
18. **A long body** — "A long body answers 413 to a body of 70000 bytes, and the note is unchanged".
19. **A malformed body** — "A malformed body answers 400 to an empty body, …", "… to two note fields, …", "… to another field, …".
20. **An unknown project** — "An unknown project answers 404 to /work/nothing/note, and no note is kept".
21. **The first failing check decides** — "The first failing check decides answers 403 to a body of 70000 bytes with no Origin"; "… answers 413 to star=alpha in a body of 70000 bytes"; "… answers 404 to /work/nothing/note with no Origin".

### board-pages — Addresses reach workspaces and projects (MODIFIED; scenarios as revised)

All in `tests/notes-server.test.ts`, under "Addresses reach workspaces and projects", with a notes port held by the server.

22. **One workspace** — "One workspace shows the overview of work at /".
23. **Several workspaces** — "Several workspaces links to /a and /b at /".
24. **An unknown address** — "An unknown address answers a GET of %s with 404" for `/nobody`, `/work/nothing`, `/%E0`, `/work/one/note`.
25. **Another method** — "Another method answers a POST to /work with 404, from the board's own page"; "… answers a PUT to %s with 404, …" for `/work/one`, `/work/one/note`, `/settings`.

### board-pages — A project's page shows its note (ADDED)

26. **A note shown** — `tests/notes-server.test.ts` "A project's page shows its note A note shown" — four tests: "draws one section.note with id note, headed Focus, before the first part and before In work"; "shows First and <b>gate</b> as escaped text on two lines"; "keeps the line break visible: a <br>, or an element whose white-space keeps it"; "gives the block a toggle reading Edit, a details without a data-key".
27. **No note** — `tests/notes-server.test.ts` "A project's page shows its note No note says there is no note, and its toggle reads Write a note"; "… gives the toggle a form with an empty textarea named note".
28. **The form** — `tests/notes-server.test.ts` "A project's page shows its note The form posts to /work/one/note, with a textarea named note holding a & b escaped, and a Save button"; "… percent-encodes the project's name in the form's address"; "… cannot be closed early by a note holding </textarea>".
29. **A note beginning with a line break** — `tests/notes-server.test.ts` "A project's page shows its note A note beginning with a line break gives the textarea, as parsed, the value \nfirst".
30. **Once, while the page is read** — `tests/notes-parts.test.ts` "A project's page shows its note Once, while the page is read holds one section.note, before the first part, in a page sent in several parts".
31. **Not on the overview** — `tests/notes-server.test.ts` "A project's page shows its note Not on the overview holds no section.note on /work".

## Uncovered scenarios

None. No scenario is reached through a `REMOVED` or `RENAMED` delta.

## Assertion classification

**Specified** (traces to a scenario or requirement sentence) — every assertion not listed below, including: the file's path, shape, sorted keys and omitted empty notes; refusals naming the file (and the version); file unchanged after refusal; 303 and `Location` with percent-encoded names; no read started; `\r\n`/`\r` kept as `\n`; empty or blank clears and leaves no key; 500 page saying the note could not be saved, with the reason escaped, and the note unchanged; 403/413/400/404 and their order; 404 for GET and PUT of `/<w>/<p>/note`; one `section.note` with id `note`, an `h1`–`h6` reading `Focus`, ending before the first `section.phase`; the note's text escaped with its line break kept; toggle text `Edit` / `Write a note`; `details` without `data-key`; form `action` and `method=post`; one `textarea name="note"` whose parsed value is the note; a `Save` button; no `section.note` on the overview.

**Derived** (inferred; no stated requirement covers it as written):

- Placement of design decision 3 in `src/notes.ts`: `tests/notes.test.ts` "What is kept" (`\r\n`/`\r` normalised by `save`, blank text clearing via `save`) and "A note that cannot be saved" (unit-level rejection). The spec states these at the page; tasks.md 1.1 places decision 3 in `src/notes.ts`. The page-level tests in `tests/notes-saved.test.ts` hold whichever module normalises.
- "trims nothing else" (`save("/p/one", "  a  \n")` keeps it) — design.md decision 3, not the spec.
- Refusal of other bad shapes (`notes` an array, a number, `null`; no `notes`; no `version`; not an object; a string) — from the requirement's wording "an object whose `version` is `1` and whose `notes` is an object of strings".
- "keeps the line break visible": where the break is a literal line feed, the element enclosing the text is a `pre` or takes a `white-space: pre*` rule (design decision 5 names `pre-wrap`); a `<br>` passes too.
- The `Save` button submits with no script: its `type` is absent or `submit` (from "the form SHALL work with no script").
- "cannot be closed early by a note holding `</textarea>`" — from "holding the note escaped".
- In "Not on the overview", a positive control that `/work/one` does hold one `section.note`, so the absence on `/work` discriminates.
- In "Once, while the page is read", that no part repeats the note's text (from "not repeated in any part").
- In the board's "A hand edit out of order" and "`~/.local/state` not read where `XDG_STATE_HOME` is set", a save over HTTP after start, so the start is shown to have read (or not read) the file rather than merely to have started.
- `tests/notes-server.test.ts` "Saving percent-encodes the project's name …" and "The form percent-encodes …" use the name `two words` — the spec says "each name percent-encoded" without an example.
- `parsedValue`: HTML's parsing rule for `<textarea>` (one line feed directly after the start tag ignored) is implemented in the test, since `happy-dom` does not apply it (checked against happy-dom as installed).

**Deliberately untested**:

- "after its heading" in "A project's page shows its note": the heading's markup is not stated anywhere I may read, so there is no anchor to place the block after without reading the implementation; only "before its first part" is asserted.
- "drawn … from the project's note as it is when the page is requested" beyond what scenario 4 (save then GET) shows.
- design.md decision 5's line saying the note is kept on this machine, the muted styling, the work-colour border, and CSS hiding the text while the toggle is open: in design.md only, not in the delta specs.
- The whole-file write being exported from `src/stars.ts` and shared (design decision 1): a structural choice with no stated observable behaviour.
- "writes nothing to a project's repository": asserted only indirectly (notes land in the state file); no test inspects the fixture repository's tree.
- `NotesError`, named in the dispatch: neither the spec nor design.md states it; refusals are asserted as `Error` with the file's path in the message.

## Obsolete tests

The MODIFIED delta supersedes one behaviour of the existing requirement under `openspec/specs/board-pages/spec.md`: a `POST` to `/<workspace>/<project>/note` was answered 404 (as any non-`GET` other than a star or a settings save); it now saves a note. Everything else in the existing requirement holds unchanged.

Search, within `tests/**/*.test.ts` only (no earlier `test-plan.md` was supplied): every occurrence of `/note`, of three-segment addresses (`/work/one/…`), and of `POST`/`PUT` requests and "Another method" tests. Found and judged **not** superseded:

- `tests/server.test.ts` "An unknown address answers %s with 404" and `tests/refresh-server.test.ts` "starts no read for %s, which is 404" — `GET /work/one/more`, still 404 under the revised requirement.
- `tests/stars-server.test.ts` "Addresses reach workspaces and projects Another method …" (POST `/work`, PUT `/work/one`) and `tests/settings-page-board.test.ts` "answers a PUT to /settings with 404, and leaves the file unchanged" — still 404 under the revised requirement.

**No bearing test was found by this search** — no test in the glob asserts that a `POST` to `/<workspace>/<project>/note` is answered 404. That is a statement about this search, not a proof that no such test exists outside the glob. No REMOVED delta.

## Unresolved project questions

1. **No stack skill.** The library carries no TypeScript or Vitest skill; the tests follow the `testing` floor and the idiom of the existing tests. Depends: all.
2. **The server's field for the notes port.** Assumed `notes`, beside `stars`, in the object given to `startServer` (from the dispatch's reading of design.md; design.md says only "pass them to the server"). Depends: `tests/notes-server.test.ts`, `tests/notes-saved.test.ts`, `tests/notes-parts.test.ts`.
3. **The notes port's shape.** Assumed `note(projectPath): string | undefined` and `save(projectPath, text): Promise<void>`, `loadNotes(path)` synchronous or asynchronous (both awaited), and `notesPath(env, home)` mirroring `starsPath`. Depends: all files but `tests/notes-board.test.ts`.
4. **Where normalisation lives.** The stub-based server tests hand the server's text to the stub unchanged and assert no normalisation there; `tests/notes.test.ts` "What is kept" assumes `save` normalises (tasks.md 1.1). If the implementation normalises in the server instead, those unit tests fail while the page-level tests pass; that is a derived assertion to reconsider, not a defect in the code.
5. **Rendering is tested through the server, not by calling `renderProject` or `projectPageStart`.** Their new parameter is not stated in any artifact, so no test calls them with a note; the server path is the smallest level at which the note reaches the page without assuming a signature. Depends: "A project's page shows its note" tests.
6. **The 500 page's reason.** Assumed to be the save's error message, escaped (as a star's 500 page gives it). Depends: `tests/notes-server.test.ts` "A note that cannot be saved …".

## Missing shared arrangement

The dispatch names `tests/support/` as the shared arrangement; nothing there serves notes. Every entry below is declared locally in the file named. No shared double is a near-miss for the notes port; `tests/support/page.ts` is a near-miss for the page readers (entry 9).

1. **`stubNotes`** — `tests/notes-server.test.ts` (with `held` and `saves` exposed) and a smaller one in `tests/notes-parts.test.ts`. Stands in for the notes port (`note`, `save`). Used by every test in `tests/notes-server.test.ts` and by `tests/notes-parts.test.ts` "… Once, while the page is read …". Near-miss: none. Not found in another test module. Proposed home: a new `tests/support/ports.ts`.
2. **`stubStars`** (starring nothing) — `tests/notes-server.test.ts`, `tests/notes-saved.test.ts`, `tests/notes-parts.test.ts`. Stands in for the `Stars` port. Used by every test in those files. Near-miss: none in `tests/support/`. Found in `tests/stars-server.test.ts` and `tests/stars-parts.test.ts` (stateful versions). Proposed home: `tests/support/ports.ts`.
3. **`stubReads`** — `tests/notes-server.test.ts`, `tests/notes-saved.test.ts`. Stands in for the `reads` port, every project read, reads counted. Used by every test in those files. Near-miss: none. Found in `tests/stars-server.test.ts`. Proposed home: `tests/support/ports.ts`.
4. **`send`, `post`, `ownPage`, `pageOf`** — `tests/notes-server.test.ts`; `post` in `tests/notes-saved.test.ts`; `send` in `tests/notes-board.test.ts`. An HTTP client setting `Host`, `Origin`, `Sec-Fetch-Site`. Used by every test in those files. Near-miss: none. Found in `tests/stars-server.test.ts`. Proposed home: a new `tests/support/http.ts`.
5. **`machine`, `write`, `run`, `start`, `waitUntil`, `listening`, `freePort`, `expectRefused`, `starts`, `stop`, `refusesStart`** — `tests/notes-board.test.ts`. The built command started on an isolated machine with one fixture project. Used by every test in that file. Near-miss: `tests/support/fixture.ts` provides `isolatedEnvironment` and `buildFixtureRepository`, used as they are; it holds no board starter. Found in `tests/stars-board.test.ts` (`machine` there names `stars.json`). Proposed home: a new `tests/support/board.ts`, with the state file's name as a parameter.
6. **`machine`, `board`, `get`, `documentOf`** — `tests/notes-parts.test.ts`. A stub tool whose full read waits for the quick one, so a page is sent in several parts. Used by "… Once, while the page is read …". Near-miss: none. Found in `tests/stars-parts.test.ts`. Proposed home: `tests/support/board.ts` or a new `tests/support/parts.ts`.
7. **`phaseTag`, `firstPhaseStart`, `phaseStarts`, `phases`** — `tests/notes-server.test.ts`, `tests/notes-parts.test.ts`. Locating a page's parts. Used by "A note shown draws one section.note …" and "Once, while the page is read …". Near-miss: none. Found in `tests/stars-server.test.ts` and `tests/stars-parts.test.ts`. Proposed home: `tests/support/page.ts`.
8. **`freshPath`, `writtenFile`, `held`, `keysInOrder`, `expectRefused`** — `tests/notes.test.ts`; `freshPath`, `held` in `tests/notes-saved.test.ts`. A notes file's path in a temporary directory, and reading it back. Used by every test in `tests/notes.test.ts` and `tests/notes-saved.test.ts`. Near-miss: `tests/support/temporary.ts` (used as it is) holds directories, not state files. Found in `tests/stars.test.ts`. Proposed home: a new `tests/support/state.ts`, with the file's name as a parameter.
9. **`noteSections`, `theNoteSection`, `toggleOf`, `shownOutsideToggle`, `textKeepingLines`, `formsIn`, `textareasIn`, `parsedValue`, `noteFormOf`** — `tests/notes-server.test.ts`; `noteSections` also in `tests/notes-parts.test.ts`; `noteShown` in `tests/notes-board.test.ts`. Reading the Focus block, its toggle, form and textarea. Used by every "A project's page shows its note" test, "One project in two workspaces", and the board's "No file" and "A note survives a restart". Near-miss: `tests/support/page.ts` — `blocks`, `attribute`, `decode`, `textOf`, `enclosing`, `selectorsDeclaring`, `takesRule` are used as they are, but `textOf` collapses whitespace, so it cannot show a kept line break (hence `textKeepingLines`), and nothing there parses a `textarea`'s value. Not found in another test module. Proposed home: `tests/support/page.ts`.

## Baseline

Full suite, `npm test` (which runs `vitest run --exclude tests/package.test.ts`), at `2fce726` before any test was written: 41 files passed, 728 tests passed, 2 skipped, 0 failed.

## Run after writing

New tests, `npx vitest run tests/notes*.test.ts`:

- `tests/notes.test.ts`, `tests/notes-saved.test.ts` — the file fails on import: `Cannot find module '../src/notes.js'`. The target is absent; none of their assertions has run yet.
- `tests/notes-server.test.ts`, `tests/notes-parts.test.ts`, `tests/notes-board.test.ts` — the code ran and produced the wrong value (404 where 303/403/413/400/500 is wanted, no `section.note`, a start that is not refused and so times out at 15 s in `spawnSync`). 37 fail.
- 13 pass on their first run, all asserting behaviour the board already has and the change keeps: 403 for `Sec-Fetch-Site: cross-site` (refused for every request already), 404 for `/work/nothing/note` (with and without `Origin`), and the eight "Addresses reach workspaces and projects" tests (`GET`/`PUT` of `/work/one/note` already 404, as any other address). These are the second situation, not an alarm. Three tests that first passed vacuously (no section.note on the overview; the board starting with a hand-edited file; `~/.local/state` not read) were given a discriminating assertion and now fail as expected.
- `tsc --noEmit` reports only `TS2307` for `../src/notes.js` in the two files that import it.

Full suite after writing, `npm test`: 46 files (41 passed, 5 failed — the five new ones), 741 passed (the baseline's 728 plus the 13 above), 37 failed (all new), 2 skipped. Every existing test's result is unchanged.

## Dispositions

All nine entries above are **kept** local. The reason: `docs/backlog/share-the-test-arrangement.md` moves exactly this kind of duplicated arrangement (reads and stars stubs, HTTP clients, board starters, part and page readers) into `tests/support/` for every file at once, and each of the stars tests these copy from is already listed there. Promoting them here would either leave the stars files on their own copies or move those files too, beyond this change's scope. The entry's "Also takes" now names `tests/notes.test.ts`, `tests/notes-saved.test.ts`, `tests/notes-server.test.ts`, `tests/notes-parts.test.ts` and `tests/notes-board.test.ts`, kept for it by this change, with the textarea reader and the line-keeping text reader as additions `tests/support/page.ts` lacks.
