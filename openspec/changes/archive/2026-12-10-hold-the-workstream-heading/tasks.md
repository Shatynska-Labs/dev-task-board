# Tasks

## 1. The held heading

- [x] 1.1 In `src/style.ts`, hold `details.group[open] > summary` at `top: var(--head, 0px)`, raise the project's heading and read time above it, and hide the heading's fade under `.held` (design decisions 1 and 2); verify with the derived tests for "The heading is held".
- [x] 1.2 In `src/page-script.ts`, measure the heading into `--head` after each part and on resize, and set or remove `held` on scroll and after each measurement (design decisions 1 and 2); verify with the derived tests for "The height is measured" and, under "A held heading lifts the fade", "The fade is lifted while a heading is held" and "Without a heading held".
- [x] 1.3 In `src/page-script.ts`, after the operator closes a group block by its summary, scroll back to it where its top is above the heading and any held summary holding it (design decision 3); verify with the derived tests for "Closed from below", "Closed within the group of other workstreams", "Closed in view" and "Closed by a reload".

## 2. The middling width

- [x] 2.1 In `src/style.ts`, add the `(640px < width < 1100px)` layout of a task's row and its head (design decision 4); verify with the derived tests for "A middling width".

## 3. Record and release

- [x] 3.1 In `README.md`, under Architecture, say that an open block's heading is held below the project's heading by the page's script, and under Status, that an open workstream's heading stays in view, that closing it from below returns to it, and that at a middling width a task's waits and last commit take a second line; verify by reading it against `design.md`.
- [x] 3.2 Raise the version from `0.18.0` to `0.19.0` in `package.json` and `package-lock.json`; verify with `npm run check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:package` and `npm audit --audit-level=high`.

## 4. Confirm

- [x] 4.1 After the release is approved, run `npx dev-task-board@0.19.0`, open a long workstream, scroll through it and see its heading held below the project's heading, close it from there and land at it, and narrow the window to about 1000px and see a task's waits and last commit on a second line; the operator confirms.
  - Confirmed by the operator on 2026-12-10: 0.19.0 approved and published, and run with `npx dev-task-board@0.19.0`; the held heading, the return on closing and the two-line rows work.
