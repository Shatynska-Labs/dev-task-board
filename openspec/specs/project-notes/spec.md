# project-notes Specification

## Purpose
TBD - created by archiving change keep-a-project-note. Update Purpose after archive.

## Requirements

### Requirement: Notes are kept on this machine

The board SHALL keep notes in `$XDG_STATE_HOME/dev-task-board/notes.json`, or `~/.local/state/dev-task-board/notes.json` where `XDG_STATE_HOME` is unset or empty, as `{"version": 1, "notes": {"<project path>": "<text>"}}`, keyed by the project's path as settings resolve it, keys sorted, and with no key for a project with no note. It SHALL read the file at start, SHALL treat a missing file as no notes, and SHALL write the file, creating its directory where absent, whenever a note is saved, replacing it whole by renaming a file written beside it. Saves SHALL be applied one at a time, each written from the result of the one before. It SHALL write nothing to a project's repository.

#### Scenario: No file

- **GIVEN** no notes file exists
- **WHEN** the board starts
- **THEN** it starts, and no project has a note

#### Scenario: A note survives a restart

- **GIVEN** the project at `/p/one` was given the note `Ship the gate`, and the board was stopped
- **WHEN** the board starts again
- **THEN** that project's note is `Ship the gate`

#### Scenario: The file's content

- **GIVEN** no notes file exists
- **WHEN** the project at `/p/two` is given the note `b` and then the project at `/p/one` the note `a`
- **THEN** the file holds `{"version": 1, "notes": {"/p/one": "a", "/p/two": "b"}}`

#### Scenario: One project in two workspaces

- **GIVEN** workspaces `a` and `b` both list the project at `/p/one`
- **WHEN** its note is saved from `/a/one`
- **THEN** `/b/one` shows the same note

#### Scenario: Overlapping saves

- **GIVEN** no notes file exists
- **WHEN** the projects at `/p/one` and `/p/two` are given notes by two requests at once
- **THEN** the file holds both

#### Scenario: The state directory from the environment

- **GIVEN** `XDG_STATE_HOME` is `/s`
- **WHEN** a note is saved
- **THEN** it is written to `/s/dev-task-board/notes.json`

### Requirement: A bad notes file refuses the start

A notes file that cannot be read, is not JSON, or is not an object whose `version` is `1` and whose `notes` is an object of strings, SHALL refuse the start with a message naming the file and the reason, and the board SHALL NOT overwrite it. Keys out of order SHALL be accepted, and the next write SHALL hold them sorted; a key whose text is empty or only whitespace SHALL be accepted as no note, and the next write SHALL omit it.

#### Scenario: Not JSON

- **GIVEN** the notes file holds `{not json`
- **WHEN** the board starts
- **THEN** it exits non-zero with a message naming the file, and the file is unchanged

#### Scenario: Not text

- **GIVEN** the notes file holds `{"version": 1, "notes": {"/p/one": ["a"]}}`
- **WHEN** the board starts
- **THEN** it exits non-zero with a message naming the file

#### Scenario: Another version

- **GIVEN** the notes file holds `{"version": 2, "notes": {}}`
- **WHEN** the board starts
- **THEN** it exits non-zero with a message naming the file and the version

#### Scenario: A hand edit out of order

- **GIVEN** the notes file holds `{"version": 1, "notes": {"/p/two": "b", "/p/one": "", "/p/five": " \n", "/p/three": "c"}}`
- **WHEN** the board starts and the project at `/p/four` is given the note `d`
- **THEN** it starts, and the file then holds `{"version": 1, "notes": {"/p/four": "d", "/p/three": "c", "/p/two": "b"}}`

### Requirement: The page saves a note

`POST /<workspace>/<project>/note` with an `application/x-www-form-urlencoded` body holding exactly one field, `note`, SHALL save its value as the project's note, starting no read, and SHALL be answered `303 See Other` with `Location` `/<workspace>/<project>#note`, each name percent-encoded. Each `\r\n`, and each `\r` alone, SHALL be kept as `\n`. A value that is empty or holds only whitespace SHALL clear the note. A note that cannot be written SHALL be answered 500 with a page saying the note could not be saved and why, the reason escaped, and the note held SHALL be unchanged.

#### Scenario: Saving

- **GIVEN** project `one` in workspace `work`, with no note
- **WHEN** `/work/one/note` is posted `note=Ship%20the%20gate` from the board's own page
- **THEN** it is answered 303 to `/work/one#note`, the note of `one` is `Ship the gate`, and no read of `one` starts

#### Scenario: Line breaks

- **WHEN** `/work/one/note` is posted `note=one%0D%0Atwo%0Dthree`
- **THEN** the note is `one\ntwo\nthree`

#### Scenario: Clearing

- **GIVEN** `one` has a note
- **WHEN** `/work/one/note` is posted `note=` or `note=%20%0D%0A`
- **THEN** it is answered 303, `one` has no note, and the file holds no key for it

#### Scenario: A note that cannot be saved

- **GIVEN** the notes file's directory cannot be written
- **WHEN** `/work/one/note` is posted `note=a`
- **THEN** it is answered 500 with a page saying the note could not be saved, and the note is unchanged

### Requirement: Only the board's own page saves a note

A `POST` to `/<workspace>/<project>/note` SHALL be checked in this order, the first that fails deciding the answer and nothing changing: the address SHALL name a project of the workspace, else 404; its `Sec-Fetch-Site` SHALL be `same-origin` and its `Origin` `http://` followed by the request's `Host`, else 403; its body SHALL be at most 65536 bytes, else 413; its body SHALL be exactly one `note` field, else 400. These are besides the `Host` and `Sec-Fetch-Site` checks every request passes.

#### Scenario: From another site

- **WHEN** `/work/one/note` is posted `note=a` with `Sec-Fetch-Site` `cross-site`, or with `Origin` `http://evil.example`
- **THEN** it is answered 403, and the note is unchanged

#### Scenario: Without the headers

- **WHEN** `/work/one/note` is posted `note=a` with no `Sec-Fetch-Site`, or with no `Origin`
- **THEN** it is answered 403, and the note is unchanged

#### Scenario: A long note within the limit

- **WHEN** `/work/one/note` is posted a `note` field of 2000 Cyrillic characters, percent-encoded
- **THEN** it is answered 303, and the note holds them

#### Scenario: A long body

- **WHEN** `/work/one/note` is posted a body of 70000 bytes
- **THEN** it is answered 413, and the note is unchanged

#### Scenario: A malformed body

- **WHEN** `/work/one/note` is posted an empty body, `note=a&note=b`, or `star=alpha`
- **THEN** it is answered 400, and the note is unchanged

#### Scenario: An unknown project

- **WHEN** `/work/nothing/note` is posted `note=a`
- **THEN** it is answered 404, and no note is kept

#### Scenario: The first failing check decides

- **WHEN** `/work/one/note` is posted a body of 70000 bytes with no `Origin`, or `/work/one/note` is posted `star=alpha` with a body of 70000 bytes, or `/work/nothing/note` is posted with no `Origin`
- **THEN** they are answered 403, 413 and 404 in turn
