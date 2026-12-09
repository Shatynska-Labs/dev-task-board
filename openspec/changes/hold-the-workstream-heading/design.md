# Design

## Context

See `proposal.md` for why. A project's page has a header, `header.project`, held at the top with `position: sticky`, `top: 0` and `z-index: 10`, with a 28px fade below it drawn by its `::after`; the read time, `.stamp`, is fixed over it at `z-index: 11`. Workstreams and the two groups are `details.group` with a `summary` heading them; the group of other workstreams holds workstream blocks in its body. The page's one script, `pageScript` in `src/page-script.ts`, runs in the document's head, before the header exists, and is called through `dtbRestore()` after each part arrives; it listens for clicks on summaries to learn which blocks the operator opened or closed, and for `scroll`. Task rows are a seven-column grid, `.rowgrid` and `details.task > summary`, whose children are, in order, the status, the task, its kind, its need, its waits, its last commit and the details toggle (an empty `span` for a task with no body); `li.rowhead` heads them with seven spans in the same order.

The operator saw and approved a preview of each decision below on 2026-12-09.

## Goals / Non-Goals

**Goals**: an open block's heading, with its toggle, in view while its body scrolls; closing it from there leaves the operator at it; a task's text readable at a middling width.

**Non-Goals**:

- Holding a task row's heading. Its body is short.
- Changing the layout at 1100px and wider or at 640px and narrower, the `.work` rows of "In work", or any markup.
- Making the held heading work without a script.

## Decisions

**1. The heading held in CSS, at a height the script measures.** `details.group[open] > summary` takes `position: sticky`, `top: var(--head, 0px)`, `z-index: 11`, the panel's background, rounded top corners and a 1px line under it. The project's header rises to `z-index: 12` and the read time to `13`, so a heading pushed up by its block's end passes under the project's heading rather than over it: in the preview, at equal `z-index`, it was drawn over the project's name. The script sets `--head` on the root element to the height of `header.project` in px, as `getBoundingClientRect` gives it: after each part arrives, in `dtbRestore`, and on `resize`. It does not measure when it starts, since it runs in the head, before the header exists. The header's height differs with and without tabs, with tabs on more than one line and with a name on more than one line, so no fixed value fits; measuring keeps the held heading against the header's bottom edge. Without a script `--head` is unset and the heading is held at `0px`, under the header, unseen. A workstream open inside the group of other workstreams is held at the same height and, coming later in the document at the same `z-index`, covers the group's heading.

**2. The fade lifted while a heading is held.** "A project's page shows its document" is modified to admit this. The header's fade lies over whatever is just below it, which, with a heading held there, is the heading. On each `scroll`, at most once per animation frame, and after each measurement, the script sets the class `held` on the root element where some `details.group[open] > summary`'s top is within 1px of the header's height, and removes it otherwise; `.held header.project::after` is not displayed.

**3. Closing from below returns to the block.** Where the operator's click on a `details.group`'s own summary closes that block, the script, once it has closed, finds the line the block returns to: the header's height, plus the summary height of each open `details.group` holding the block, since those summaries stay held at `--head` and would cover it. Where the block's top is above that line, it scrolls the window by the block's top less the line, less 8px; otherwise it does not scroll. In the preview the line was the header's alone, and a workstream closed within the open group of other workstreams landed under the group's heading. Only the operator's click does this: blocks the script itself opens or closes in `dtbRestore` never scroll the page. The scroll counts as the operator's, so the remembered position stops being restored, as "A project's page reopens what was open" states for any scroll.

**4. Two lines at a middling width.** In a media query `(640px < width < 1100px)`, which leaves no gap at a fractional width beside the narrow layout's `(max-width: 640px)`, the task row's grid becomes `96px minmax(0, 1fr) 58px 58px 56px`; the waits, its fifth child, go to row 2, column 2, under the task; the last commit, its sixth, to row 2, columns 3 to 4; the details toggle, its seventh, to row 1, column 5. In `li.rowhead`, `Waits` and `Last commit` are not displayed, since they head no column there. The breakpoint is the operator's: at 960px, the first tried, the task's text was already narrow beside an empty waits column.

## Risks / Trade-offs

- The scroll listener runs at most once a frame and reads each open block's heading; a page holds at most a few dozen.
- A header whose height changes other than through a part or a resize, such as a late web font, is measured at the next part or resize; the board's fonts are system fonts.
- A link to an element within an open block lands 140px down, by `scroll-margin-top`, and may land under a held block heading. The page's links go to workstreams and to the note. A link to an active workstream lands its own summary there, with nothing held above it; a link from a row in work to a workstream within the open group of other workstreams lands it under the group's held heading, where nothing establishes that a task in work names only active workstreams. That case is accepted: the operator sees the group's heading and the workstream just below it.
- happy-dom lays nothing out, so tests stub the geometry they need; whether the heading is held where it should be is confirmed in a browser.
