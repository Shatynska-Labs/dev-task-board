## MODIFIED Requirements

### Requirement: A project's page shows its document

A read project's page SHALL show, in this order, tasks in work with their stage, active workstreams, other workstreams, and tasks in no workstream, each workstream opening with `<details>` to its steps and to the tasks whose `workstreams` name it but no step holds, marked as unplaced, and the time of the read, as `Read` and its date and time alone, at the right of the project's name and level with it, below the tabs where they take one line, on a narrow page too. The heading — the tabs or the workspace's link, the name and the time of the read — SHALL stay at the top of the window while the page scrolls, over a fade into the page below it, except while an open block's heading is held under it, and SHALL need no script; a link to an element of the page SHALL bring that element into view below it. The page SHALL NOT show the document's `written_at`, nor the trunk's ref or commit. Every task in the document SHALL appear. Status, stage and placement SHALL come from the document alone. A page for a failed project SHALL say so, with the reason.

#### Scenario: The sections

- **GIVEN** a document fixture with a task in flight, an active workstream, an inactive one, a task in none and an unplaced task naming the active workstream
- **WHEN** the project's page is requested
- **THEN** each appears in its section, in that order, the workstream's steps are inside `<details>`, and the unplaced task is inside it, marked

#### Scenario: A project with no workstreams

- **GIVEN** a document with no workstreams
- **WHEN** the project's page is requested
- **THEN** its tasks are shown, and no workstream section appears

#### Scenario: The time of the read

- **GIVEN** a project read at `2026-11-01T22:18:05.123Z`
- **WHEN** its page is rendered
- **THEN** it shows `2026-11-01 22:18:05 UTC`

#### Scenario: Only the time of the read

- **GIVEN** a document with `written_at` `2026-11-01T22:17:44Z` and a trunk of ref `origin/main` and commit `2cc5bd8`, read at `2026-11-01T22:18:05.123Z`
- **WHEN** its page is rendered
- **THEN** it shows `Read 2026-11-01 22:18:05 UTC`, and neither `22:17`, `written`, `origin/main` nor `2cc5bd8`

#### Scenario: The heading stays in view

- **WHEN** a project's page is requested
- **THEN** its style holds the project's heading with `position: sticky` and `top: 0`, and its read time with `position: fixed`, and the page holds no script for either

#### Scenario: A link lands below the heading

- **WHEN** a project's page is requested
- **THEN** its style gives every element with an `id` a `scroll-margin-top` at least as tall as the heading

#### Scenario: The time level with the name

- **GIVEN** a project's page, with tabs taking one line and without
- **WHEN** it is shown in a browser, at a wide window and a narrow one
- **THEN** the read time's top is the name's, at the right, below the tabs' line

### Requirement: A task's row shows its kind and need

On a project's page, each row of a task in a workstream or in no workstream SHALL show, in columns headed `Kind`, `Need` and `Waits` between the task and its last commit, the task's `kind` and `need` from the document, neither for a task whose status is `done` or for a value that is `null`. A task whose `need` is `could` and whose status is not `done` SHALL have its name and description dimmed. Below 640px the three columns SHALL fold under the task. Wider than 640px and narrower than 1100px, a row SHALL take two lines: the status, the task, its kind, its need and its details toggle on the first, its waits and its last commit on the second, the waits under the task; and the row's head SHALL show neither `Waits` nor `Last commit`.

#### Scenario: Kind and need

- **GIVEN** a task `t` with `status` `recorded`, `kind` `fix` and `need` `must`
- **WHEN** its project's page is rendered
- **THEN** its row shows `fix` and `must`, and the row's head shows `Kind`, `Need` and `Waits`

#### Scenario: A done task

- **GIVEN** a task with `status` `done`, `kind` `change` and `need` `should`
- **WHEN** its project's page is rendered
- **THEN** its row shows no kind, no need and nothing under `Waits`

#### Scenario: A could task

- **GIVEN** a task with `status` `recorded` and `need` `could`
- **WHEN** its project's page is rendered
- **THEN** its row is marked dimmed

#### Scenario: A middling width

- **WHEN** a project's page is requested
- **THEN** its style, for widths above 640px and below 1100px, gives the task's row five columns with the task's column `minmax(0, 1fr)`, places its waits in the second row under the task, its last commit in the second row beside them and its details toggle in the first row's last column, and hides `Waits` and `Last commit` in the row's head

## ADDED Requirements

### Requirement: An open block's heading stays in view

An open block's summary on a project's page — a workstream's, or either group's — SHALL be held just below the project's heading while its body scrolls, and SHALL pass under that heading, not over it, when the block's end pushes it up, and one held within another SHALL be held over it. It SHALL be held at `--head`, which the page's script SHALL set on the root element to the heading's height in px after each part and on resize. The heading itself SHALL still need no script.

#### Scenario: The heading is held

- **WHEN** a project's page is requested
- **THEN** its style holds an open group's summary with `position: sticky` and `top: var(--head, 0px)`, at a `z-index` below the project's heading's, and a workstream's summary within the group of other workstreams comes later in the page than the group's, at the same `z-index`

#### Scenario: The height is measured

- **GIVEN** a project's page whose heading is 112px tall
- **WHEN** a part arrives, and again when the heading is 150px tall and the window is resized
- **THEN** the root element's `--head` is `112px`, then `150px`

### Requirement: A held heading lifts the fade

While an open block's summary is held at the project heading's height, within 1px, the page's script SHALL set the class `held` on the root element, and the heading's fade into the page SHALL NOT be shown; otherwise the script SHALL remove the class. It SHALL check on each scroll, at most once per animation frame, and after each measurement of the heading.

#### Scenario: The fade is lifted while a heading is held

- **GIVEN** a project's page whose heading is 112px tall, with workstream `alpha` open
- **WHEN** the page is scrolled so that `alpha`'s summary's top is at 112px, and then so that it is at 400px
- **THEN** the root element has the class `held`, and then does not

#### Scenario: Without a heading held

- **GIVEN** a project's page with every block closed
- **WHEN** the page is scrolled
- **THEN** the root element does not have the class `held`

### Requirement: Closing a block from below returns to it

Where the operator closes an open block by its summary, the line it returns to is the project heading's bottom, lowered by the summary's height of each open block that holds it. Where the closed block's top is then above that line, the page's script SHALL scroll the page so that the block's top is 8px below it; otherwise the page SHALL NOT be scrolled. A block the script itself opens or closes SHALL NOT scroll the page.

#### Scenario: Closed from below

- **GIVEN** a project's page whose heading is 112px tall, with workstream `alpha` open and its top at -900px
- **WHEN** the operator presses `alpha`'s summary
- **THEN** `alpha` is closed and the page is scrolled up by 1020px

#### Scenario: Closed within the group of other workstreams

- **GIVEN** a project's page whose heading is 112px tall, with the group of other workstreams open, its summary 48px tall, and workstream `alpha` within it open, with its top at -900px
- **WHEN** the operator presses `alpha`'s summary
- **THEN** `alpha` is closed and the page is scrolled up by 1068px

#### Scenario: Closed in view

- **GIVEN** a project's page whose heading is 112px tall, with workstream `alpha` open and its top at 300px
- **WHEN** the operator presses `alpha`'s summary
- **THEN** `alpha` is closed and the page is not scrolled

#### Scenario: Closed by a reload

- **GIVEN** workstream `alpha` remembered as closed, rendered open, with its top above the heading
- **WHEN** the page is loaded again and its part arrives
- **THEN** `alpha` is closed and the page is not scrolled but to the remembered position
