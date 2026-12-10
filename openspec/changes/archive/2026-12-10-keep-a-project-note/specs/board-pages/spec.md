## MODIFIED Requirements

### Requirement: Addresses reach workspaces and projects

`/<workspace>` SHALL be a workspace's overview and `/<workspace>/<project>` a project. With one workspace `/` SHALL answer as that workspace, with several SHALL list them, and with none SHALL answer 303 to `/settings`. `/settings` SHALL be the settings page. Links SHALL percent-encode names. Any other address, including one that cannot be decoded, SHALL be answered 404. `/api/` SHALL stay reserved and answer 404 until a later change. A request whose method is not `GET` SHALL be answered 404, except a `POST` to a project's address, which sets a star, a `POST` to `/<workspace>/<project>/note`, which saves a project's note, and a `POST` to `/settings`, which saves the settings. A `GET` of `/<workspace>/<project>/note` SHALL be answered 404.

#### Scenario: One workspace

- **GIVEN** one workspace `work`
- **WHEN** `/` is requested
- **THEN** it shows the overview of `work`

#### Scenario: Several workspaces

- **GIVEN** workspaces `a` and `b`
- **WHEN** `/` is requested
- **THEN** it links to `/a` and `/b`

#### Scenario: An unknown address

- **WHEN** `/nobody`, `/work/nothing`, `/%E0` or `/work/one/note` is requested
- **THEN** it is answered 404

#### Scenario: Another method

- **WHEN** `/work` is posted to, or `/work/one`, `/work/one/note` or `/settings` is sent a `PUT`
- **THEN** it is answered 404

## ADDED Requirements

### Requirement: A project's page shows its note

A project's page SHALL show, after its heading and before its first part, one block `section.note` with the id `note`, headed `Focus`, drawn once from the project's note as it is when the page is requested, and not repeated in any part. With a note, the block SHALL show its text escaped, with its line breaks kept, and a toggle reading `Edit`; with none, a line saying there is no note and a toggle reading `Write a note`. The toggle SHALL be a `details` without a `data-key`, whose body is a form posting to `/<workspace>/<project>/note`, each name percent-encoded, with one `textarea` named `note` holding the note escaped, or empty, its content written after a line break so that a note beginning with one keeps it, and a `Save` button; the form SHALL work with no script. An overview SHALL show no note.

#### Scenario: A note shown

- **GIVEN** project `one` of workspace `work` with the note `First\n<b>gate</b>`
- **WHEN** `/work/one` is requested
- **THEN** its block headed `Focus` comes before `In work`, shows `First` and `<b>gate</b>` as text on two lines, and its toggle reads `Edit`

#### Scenario: No note

- **GIVEN** project `one` with no note
- **WHEN** `/work/one` is requested
- **THEN** the block says there is no note, and its toggle reads `Write a note`

#### Scenario: The form

- **GIVEN** project `one` of workspace `work` with the note `a & b`
- **WHEN** `/work/one` is requested
- **THEN** the block's form posts to `/work/one/note`, and its `textarea` named `note` holds `a & b` escaped

#### Scenario: A note beginning with a line break

- **GIVEN** project `one` with the note `\nfirst`
- **WHEN** `/work/one` is requested and the page's markup is parsed
- **THEN** the `textarea`'s value is `\nfirst`

#### Scenario: Once, while the page is read

- **GIVEN** project `one` with a note, being read, so its page is sent in several parts
- **WHEN** `/work/one` is requested
- **THEN** the page holds one `section.note`, before the first part

#### Scenario: Not on the overview

- **GIVEN** project `one` of workspace `work` with a note
- **WHEN** `/work` is requested
- **THEN** the overview holds no `section.note`
