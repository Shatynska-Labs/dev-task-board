# Test plan: hold-the-workstream-heading

Derived by `change-test-writer` from the delta spec `specs/board-pages/spec.md` of the plan committed at 533ed69, before any implementation. This file is not an artifact the OpenSpec schema knows: it is not among `openspec instructions apply`'s context files and must be read on purpose.

Tests written (new files only; no existing test was edited, deleted or disabled):

- `tests/hold-the-workstream-heading-style.test.ts` — the page's style, read through happy-dom's cascade at a set window width, plus fixture-driven discriminators for each style check.
- `tests/hold-the-workstream-heading-script.test.ts` — the page's script, run as the page carries it in a happy-dom window, with `getBoundingClientRect`, scrolling, animation frames and `sessionStorage` under the test's control.

Each test is selectable as `npx vitest run <file> -t "<name>"`, where `<name>` is a substring of the describe path and test name joined by ` > `, as vitest joins them, as given below. Abbreviations: **S** = `tests/hold-the-workstream-heading-style.test.ts`, **J** = `tests/hold-the-workstream-heading-script.test.ts`.

## Baseline

Full suite, `npm test`, taken before any test was written: 46 files passed, 810 tests passed, 2 skipped, 0 failed.

After this pass: 48 files, 17 failed (all in the two new files), 830 passed, 2 skipped. The 810 earlier tests still pass.

## Scenarios

19 scenarios in the delta spec; 19 accounted for below.

### MODIFIED "A project's page shows its document" (7)

1. **The sections**: covered by existing tests `tests/render.test.ts` -t "The sections" and `tests/refresh-render.test.ts` -t "The sections". The scenario's text is unchanged and the revision does not affect it, so no new test was written.
2. **A project with no workstreams**: covered by existing tests `tests/render.test.ts` and `tests/refresh-render.test.ts`, -t "A project with no workstreams". The text is unchanged, so no new test.
3. **The time of the read**: covered by existing test `tests/refresh-render.test.ts` -t "The time of the read". The text is unchanged, so no new test.
4. **Only the time of the read**: covered by existing test `tests/read-time-only.test.ts` -t "Only the time of the read". The text is unchanged, so no new test.
5. **The heading stays in view**: covered by existing tests `tests/hold-the-page-while-reading.test.ts` -t "The heading stays in view" (sticky/fixed in style, no script placing either), plus a new one, written because this change adds a script that measures the heading and new z-index rules beside it:
   - J -t "A project's page shows its document > The heading stays in view > leaves the heading's and the read time's position and top to the style, through measuring, holding, resizing and closing"
6. **A link lands below the heading**: covered by existing test `tests/hold-the-page-while-reading.test.ts` -t "A link lands below the heading". The text is unchanged, so no new test. The design accepts that a link can land under a held block heading.
7. **The time level with the name**: **uncovered**. This is browser geometry, and happy-dom lays nothing out. The scenario's text is unchanged. The change's task 4.1 looks at the page in a browser.

### MODIFIED "A task's row shows its kind and need" (4)

8. **Kind and need**: covered by existing tests `tests/kind-and-wait-render.test.ts` -t "Kind and need". The text is unchanged, so no new test. See the finding under *Unresolved project questions* about "the row's head shows … `Waits`" at a middling width.
9. **A done task**: covered by existing test `tests/kind-and-wait-render.test.ts` -t "A done task". The text is unchanged, so no new test.
10. **A could task**: covered by existing test `tests/kind-and-wait-render.test.ts` -t "A could task". The text is unchanged, so no new test.
11. **A middling width**: new tests.
    - S -t "A task's row shows its kind and need > A middling width > at" (one test each at 640.5, 641, 800, 1000, 1099 and 1099.5px)
    - S -t "A middling width > leaves the row at 1100px as it is at 1400px, and at 640px as it is at 400px"

### ADDED "An open block's heading stays in view" (2)

12. **The heading is held**: S -t "The heading is held > holds an open group's summary"
13. **The height is measured**:
    - J -t "The height is measured > sets --head to 112px once a part arrives"
    - J -t "The height is measured > measures the heading again when a later part arrives"

### ADDED "A held heading lifts the fade" (2)

14. **The fade is lifted while a heading is held**:
    - J -t "The fade is lifted while a heading is held > sets held while alpha's summary's top is at 112px"
    - J -t "The fade is lifted while a heading is held > with alpha's summary's top at" (four cases: 111.2, 112.9, 113.5 and 110.5px)
    - J -t "The fade is lifted while a heading is held > checks after each measurement, with no scroll"
    - S -t "A held heading lifts the fade > hides the heading's fade only while the root element has the class held"
15. **Without a heading held**: J -t "Without a heading held > does not set held"

### ADDED "Closing a block from below returns to it" (4)

16. **Closed from below**:
    - J -t "Closed from below > closes alpha and scrolls the page up by 1020px"
    - J -t "Closed from below > does not lower the line by an open block that does not hold alpha"
17. **Closed within the group of other workstreams**: J -t "Closed within the group of other workstreams > closes alpha and scrolls the page up by 1068px"
18. **Closed in view**: J -t "Closed in view > closes alpha and does not scroll the page"
19. **Closed by a reload**: J -t "Closed by a reload > closes alpha, remembered as closed, and scrolls only to the remembered position"

## State of each new test at authoring

- **Fail because the behavior is absent (expected):** 17 tests. These are all six middling-width tests, "The heading is held", the style test for the fade, both "The height is measured" tests, "sets held … 112px", the 111.2 and 112.9px cases, "checks after each measurement", both "Closed from below" tests, and "Closed within the group of other workstreams". Each failed on its asserted value: `--head` was empty, `held` was absent, the page was not scrolled, the row has 7 columns, the summary is static, nothing lifts the fade. None failed on an import, a setup step or the harness. The arrangement inside them (opening blocks by clicking a summary, scrolling, reading the rendered page) ran as asserted.
- **Pass at authoring:** 6 tests, each investigated rather than counted as coverage:
  - J 113.5px and 110.5px (no `held`), "Without a heading held", "Closed in view" and "Closed by a reload". These assert that something does *not* happen, and the current script does none of it. They discriminate only once the implementation exists. "Closed by a reload" passing also shows that the harness restores remembered blocks and position, through the script that exists today.
  - J "The heading stays in view …": the current script places nothing.
  - S "leaves the row at 1100px as it is at 1400px …": this guards layout that already exists, and its discriminator shows it can fail.
- **Discriminators (third situation, style read statically):** S -t "discriminators" has 13 tests, which all pass. Each style check (`middlingProblems`, `layouts`, `heldHeadingProblems`, `fadeProblems`) runs over fixture CSS. A correct fixture gives no problems. Fixtures built to fail it are caught: no band, a band in whole pixels leaving a fractional gap at 640.5 and 1099.5px, a band reaching 1100px, waits misplaced, the head still showing Waits/Last commit, a summary at `top: 0`, a static summary, a summary at the heading's or the read time's z-index, a summary within the group at another z-index, a fade never lifted, a fade lifted on `::before`, a fade always hidden, and a fade lifted only inside a media query. The style checks are also red at authoring against the real style, on these properties: the 5-column grid and its placements, the head's hidden cells, the sticky `var(--head, 0px)` summary and its z-index, and the `.held` fade rule.

## Assertion classification

**Specified** (traces to the delta spec):

- `--head` is `112px` after a part, then `150px` after a resize at 150px ("The height is measured"). It is also re-measured when a later part arrives (requirement text: "after each part").
- `held` is set with the summary top at 112px under a 112px heading, and removed at 400px. Within 1px it is set (111.2, 112.9); outside it is not (113.5, 110.5), per requirement text "within 1px". It is set after a measurement with no scroll, per requirement text "and after each measurement".
- No `held` with every block closed.
- The fade is hidden while the root element has `held`, and drawn otherwise (requirement text: "the heading's fade into the page SHALL NOT be shown").
- An open group's summary has `position: sticky` and `top: var(--head, 0px)`, checked as `0px` with `--head` unset and `77px` with it set. Its z-index is below the project heading's. A workstream's summary within the group of other workstreams has the group's z-index and comes later in the document.
- The summary's z-index is below the read time's (`.stamp`). This traces to the requirement's definition of the heading as including the time of the read, which the held summary "SHALL pass under … not over".
- Middling width, at 640.5–1099.5px: 5 columns; the task's column `minmax(0, 1fr)`; waits at row 2, column 2; last commit at row 2, column 3 ("beside them"); details toggle at row 1 (or auto), column 5 (or `-2`); the head hides `Waits` and `Last commit`.
- The head keeps `Status`, `Task`, `Kind`, `Need` and `Details` (the requirement's columns headed `Kind` and `Need`).
- Closing: scroll up by 1020px (112 + 8 + 900); by 1068px within an open group whose summary is 48px; no scroll for a block at 300px. An open block that does not hold the closed one does not lower the line ("each open block that holds it"). A block the script closes on reload scrolls the page only to the remembered position.
- The script leaves `header.project`'s and `.stamp`'s inline `position` and `top` empty ("SHALL need no script").

**Derived** (inferred; no stated requirement fixes it):

- The widths probed: 640.5, 641, 800, 1000, 1099 and 1099.5px. The fractional ones come from design decision 4 ("no gap at a fractional width").
- Layout at 1100px equals 1400px, and at 640px equals 400px. This comes from the proposal and the design's non-goal "Changing the layout at 1100px and wider or at 640px and narrower".
- The last commit's column start is exactly 3. "Beside them" in the spec; design decision 4 gives columns 3 to 4.
- `--head` is read from the root element's inline style, or else its computed style.
- The script measures with `getBoundingClientRect`: the header's `height`, a summary's `top`/`height`, and a block's `top` from its `details` element. Design decisions 1–3 name `getBoundingClientRect`; the spec does not.
- The scroll is made through `window.scrollBy`, `scrollTo`, `scroll` or the root's `scrollTop`. The harness records the first three.
- The fade counts as "not shown" through `display: none`, `content: none`, `visibility: hidden` or `opacity: 0` on an `::after` of `header.project`, outside any `@media`.
- Arrangement: a closed block's summary placed at the heading's height in "Without a heading held", so the test discriminates against ignoring `[open]`. A 60px summary height for blocks not otherwise given, so counting the closed block's own summary is caught. `alpha` rendered open by adding `open` to its markup in "Closed by a reload" and "checks after each measurement".

**Deliberately untested:**

- "at most once per animation frame". This is a frequency bound in the requirement text that no scenario states. The harness runs queued frames when it settles, so a scroll handler using a frame still works. A count of measurements per frame would test how the script is written, not what it shows.
- Design decision 3's "the scroll counts as the operator's, so the remembered position stops being restored". It is in no delta scenario, and the existing requirement "A project's page reopens what was open" already covers any scroll.
- Where the heading is actually drawn in a browser: a pushed-up summary passing under the heading, and the summary held against the header's bottom edge. happy-dom lays nothing out. The design says this is confirmed in a browser (task 4.1).

## Obsolete tests

All entries are **candidates for human confirmation**, not conclusions. The search was bounded to `tests/**/*.test.ts`. No earlier `test-plan.md` was supplied.

- **Superseded by MODIFIED "A task's row shows its kind and need"** (the head now shows neither `Waits` nor `Last commit` above 640px and below 1100px):
  - `tests/kind-and-wait-render.test.ts` -t "heads the rows of a task" (both `it.each` cases).
  - Evidence: it asserts that the row's head shows `Task`, `Kind`, `Need`, `Waits` and `Last commit` in order. It reads the rendered markup, which this change leaves alone, so it stays green and is still true of the markup at every width. Only what a reader *sees* at a middling width changes. Likely to be kept as is; listed because its assertion's wording ("shows … Waits") is what the revision qualifies.
- **Superseded by MODIFIED "A project's page shows its document"** (the fade is no longer unconditional; it is lifted while a block's heading is held):
  - **None was found by this search.** That does not mean no such test exists.
  - What was searched: test text for `::after`, `fade`, `z-index`, `sticky`, `--head` and `held`. The only z-index found is a fixture string inside a discriminator in `tests/hold-the-page-while-reading.test.ts` (`header.project { …; z-index: 2 }`). It asserts nothing about the real style.
  - Not obsolete, but bearing: `tests/hold-the-page-while-reading.test.ts` -t "holds no script placing the heading or the read time". Its `scriptPlaces` regex fails the page if a script contains `.style.position`, `.style.top`, `setProperty("position"|"top"…)`, or the string `"sticky"`/`"fixed"`. An implementation setting `--head` with `setProperty("--head", …)` does not trip it. One that names `"sticky"` as a string would, and that would be a regression for this change to fix, not grounds to edit the test.

## Missing shared arrangement

The dispatch named `tests/support/` (in particular `page.ts` and `document.ts`). This pass used `fullDocument`, `page`, `step`, `task` and `workstream` from `tests/support/document.ts`. The following are declared locally, and the implementation step decides to promote or keep each one:

1. **`inactive`**, in both S and J.
   - Stands in for: an inactive workstream value in the document.
   - Used by: every test in S and J that renders `groupDocument` or `activeDocument`.
   - Near-miss in shared arrangement: `workstream()` in `tests/support/document.ts` always gives `active: true`, and `inactive` spreads over it.
   - Found in: `tests/star-in-place-script.test.ts`.
   - Proposed home: an `active` parameter or an `inactive()` export in `tests/support/document.ts`.
2. **`groupDocument`** (S, J) and **`activeDocument`** (J).
   - Stands in for: the document fixtures the scenarios need.
   - Used by: all tests in S (`groupDocument`); all of J.
   - Near-miss: none.
   - Found in: a similar `mainDocument` in `tests/star-in-place-script.test.ts`.
   - Proposed home: none. These are scenario-specific and should stay local.
3. **`load`** in J: a happy-dom window standing in for a browser tab running the page's script.
   - What it covers: `sessionStorage` carried across loads, bounded scroll methods recording each position, queued `requestAnimationFrame`, a browser-faithful `click`, `press`, `scroll`, `resize`, `arriveAgain` (a later part), `leave` (pagehide and storage carried out), and readers of `--head` and `held`. It also covers **`newTab`**/**`Tab`**.
   - Used by: every test in J.
   - Near-miss in shared arrangement: none.
   - Found in: `tests/star-in-place-script.test.ts` (`load`, `click`, `settle`, `afterwards`, `leave`, `newTab`). That version goes through the server and splits parts. This one writes `page()` directly and adds animation frames, geometry, `resize` and recorded positions.
   - Proposed home: a new `tests/support/browser.ts` shared by both script test files.
4. **`Geometry`, `geometry`, `rect`, `stubGeometry`** in J.
   - Stands in for: a browser's layout (`Element.prototype.getBoundingClientRect`), keyed per document. It gives the heading's height, and by `data-key` the top of each block and of its summary, and each summary's height.
   - Used by: every test in J.
   - Near-miss: none. Found in: none.
   - Proposed home: `tests/support/browser.ts` with `load`.
5. **`renderedOpen`** in J.
   - Stands in for: a page rendered with given blocks open, by adding `open` to their markup.
   - Used by: J "checks after each measurement, with no scroll", J "Closed by a reload …".
   - Near-miss: none. Found in: none.
   - Proposed home: `tests/support/page.ts`.
6. **`shownAt`, `tracksOf`, `startOf`, `layoutOf`, `layouts`, `middlingProblems`, `heldHeadingProblems`, `topLevelRules`, `fadeProblems`**, and the fixtures `FIXTURE_MARKUP`, `fixture`, `WIDE`, `middling`, `BAND`, `HELD`, in S.
   - Stands in for: reading the page's style through happy-dom's cascade at a given width, and the fixture CSS their discriminators run over.
   - Used by: every test in S.
   - Near-miss in shared arrangement: `selectorsDeclaring`/`takesRule` in `tests/support/page.ts` read declared rules too. They do not serve here because they skip every selector with a `:` or `[`, which drops `details.group[open] > summary`, `:nth-child(n)` and `::after`, and they ignore `@media`.
   - Found in: `tests/hold-the-page-while-reading.test.ts` has a similar `withoutMedia` and `stylesOf`. Not imported.
   - Proposed home: a new `tests/support/style.ts` for `shownAt`/`layoutOf`/`topLevelRules`. The check functions and fixtures are specific to this change and stay local.

## Unresolved project questions

1. **No stack skill for TypeScript, Vitest or happy-dom.** The library has none, so this pass proceeded on the `testing` floor and the project's `AGENTS.md` alone. Every test depends on this.
2. **happy-dom's CSS engine stands in for a browser's cascade** in S's middling-width and held-heading tests. In happy-dom 21, as probed in this pass:
   - It applies media range syntax, `:nth-child` and inline custom properties correctly.
   - It does **not** match a selector list inside `:is()` whose arguments are complex selectors, e.g. `:is(.rowgrid, details.task > summary) > :nth-child(5)`. If the implementation writes its rules that way, those tests fail for a reason in the test environment (state 3), not the code.
   - It does not compute `::after` styles, which is why the fade is checked from the rule text outside `@media`.
   - It caches selector matches across a class change, which is why `fadeProblems` uses a fresh window per state.
   - Assumption taken: the implementation writes plain selectors, one per row form, as the design's wording suggests. Dependent tests: S "A middling width", S "The heading is held", S "A held heading lifts the fade".
3. **How the script measures and scrolls.** The assumption is design decisions 1–3: `getBoundingClientRect` for the heading, summaries and blocks, and window scrolling. A script using `offsetHeight`, or `scrollIntoView`, would leave J's geometry stub or scroll record unread, and those tests would fail for want of arrangement rather than behavior. Dependent tests: all of J.
4. **Finding, not acted on: an unchanged scenario that the revised requirement qualifies.** The unchanged scenario "Kind and need" says "the row's head shows `Kind`, `Need` and `Waits`". The revised requirement text says the head shows neither `Waits` nor `Last commit` above 640px and below 1100px. The scenario names no width. This pass reads it as holding of the markup and the wide layout. Whether the scenario should say so belongs to `openspec-update-change`, not this pass.

## Dispositions

Each entry under "Missing shared arrangement" is **kept** local. Reason, for all six: moving arrangement into `tests/support/` here would also mean moving the near-copies in `tests/star-in-place-script.test.ts` and `tests/hold-the-page-while-reading.test.ts` onto it, files this change does not otherwise touch, which is the work the backlog entry `share-the-test-arrangement` holds for the whole suite. Entries 2 and 6's check functions and fixtures are specific to this change in any case. On archiving, `share-the-test-arrangement` names these two files among those it takes.
