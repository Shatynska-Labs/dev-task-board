# Proposal

## Why

On 2026-12-09 the operator said that an open workstream takes several screens, and once its heading has scrolled away there is nothing to press to close it again. They asked for an open workstream's heading to stay visible while its steps scroll, so its toggle is always in reach, and asked to see it working locally before it was built. In that preview they found that, at a middling window width, a task's text column shrank to a letter or two while the fixed columns beside it stayed wide, mostly empty when the task waits on nothing, and asked that the waits and last commit move to a line of their own before that happens. They approved the preview on 2026-12-09, with the second line starting at 1100px.

- **Workstream**: this change advances none. No workstream is open.

## What Changes

- An open block on a project's page — a workstream, the group of other workstreams, or the group of tasks in no workstream — holds its heading just below the project's heading while its body scrolls, until its end pushes it up under the project's heading. A workstream open inside the group of other workstreams holds its heading over the group's.
- While a block's heading is held, the project heading's fade into the page is lifted, so it does not lie over the held heading.
- Closing such a block from its held heading, with the block's top above the project's heading and any heading still held above it, scrolls the page back to just above the block, below the project's heading and any heading still held above it, so the operator is not left further down a page that has just grown shorter.
- Wider than 640px and narrower than 1100px, each task row takes two lines: the status, the task, `Kind`, `Need` and the details toggle on the first; what it waits on and its last commit on the second, under the task. The task's text keeps the width the moved columns leave. Above that the row stays as it is; below it, the narrow layout stays as it is.
- `README.md` says so; the version rises from `0.18.0` to `0.19.0`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `board-pages`: "A project's page shows its document" admits the fade lifted while a block's heading is held; "A task's row shows its kind and need" gains the middling width's layout; added "An open block's heading stays in view", "A held heading lifts the fade" and "Closing a block from below returns to it".

## Impact

- Changed: `src/style.ts`, `src/page-script.ts`, their tests, `README.md`, `package.json`, `package-lock.json`.
- No markup changes in `src/render.ts`, no new address, no new dependency.
- The project's heading still needs no script. The held block heading is placed by the page's script; with no script, it sits under the project's heading and is hidden there, as a scrolled-away heading is today.
