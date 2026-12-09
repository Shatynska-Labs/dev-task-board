// Tests derived from the delta spec of `hold-the-workstream-heading`
// (openspec/changes/hold-the-workstream-heading/specs/board-pages/spec.md),
// before its implementation: what a project's page's style states. Each check
// reads the page's own <style> through happy-dom's cascade, at a window width
// the test sets; happy-dom lays nothing out, so what is checked is what the
// style declares, not where a browser draws it. Each check is also run over
// style the test supplies (the "discriminators" below), so that a check which
// cannot fail is found. Each assertion's classification, and the scenario each
// test covers, is in that change's test-plan.md.
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import {
	fullDocument,
	page,
	step,
	task,
	workstream,
} from "./support/document.js";

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement".

function inactive(name: string, steps: string[]) {
	return { ...workstream(name, steps), active: false };
}

// Active `gamma`; inactive `alpha`, within the group of other workstreams; a
// task in no workstream. One step of each workstream has a body, so its row
// is a `details.task`; the others are plain rows.
const groupDocument = fullDocument({
	workstreams: [
		workstream("gamma", ["g-1", "g-2"]),
		inactive("alpha", ["a-1"]),
	],
	tasks: [
		step("g-1", "gamma", { body: "the body of g-1" }),
		step("g-2", "gamma"),
		step("a-1", "alpha", { body: "the body of a-1" }),
		task("loose-1"),
	],
});

const opened: Window[] = [];

afterEach(async () => {
	await Promise.all(opened.splice(0).map((window) => window.happyDOM.close()));
});

// The page in a window of the given width, its script not run.
function shownAt(html: string, width: number): Window {
	const window = new Window({
		url: "http://127.0.0.1:8766/work/alpha",
		width,
		height: 900,
		settings: { enableJavaScriptEvaluation: false },
	});
	opened.push(window);
	window.document.write(html);
	return window;
}

type Node = ReturnType<Window["document"]["createElement"]>;

function one(window: Window, selector: string): Node {
	const found = window.document.querySelector(selector);
	if (found === null) throw new Error(`nothing matches ${selector}`);
	return found as Node;
}

// --- The middling width -----------------------------------------------------

type Placement = { row: string; column: string; display: string };
type Layout = { tracks: string[]; children: Placement[] };

// The tracks of a `grid-template-columns` value, split at the top level.
function tracksOf(value: string): string[] {
	const tracks: string[] = [];
	let depth = 0;
	let current = "";
	for (const character of value.trim()) {
		if (character === "(") depth++;
		if (character === ")") depth--;
		if (/\s/.test(character) && depth === 0) {
			if (current !== "") tracks.push(current);
			current = "";
		} else {
			current += character;
		}
	}
	if (current !== "") tracks.push(current);
	return tracks;
}

// Where a grid item starts, from its longhand, else its shorthand, else
// `grid-area`; "" where nothing places it.
function startOf(longhand: string, shorthand: string, area: string, at: 0 | 1) {
	const value =
		longhand.trim() ||
		(shorthand.split("/")[0] ?? "").trim() ||
		(area.split("/")[at] ?? "").trim();
	return value === "auto" ? "" : value;
}

function layoutOf(window: Window, row: Node): Layout {
	const style = window.getComputedStyle(row);
	return {
		tracks: tracksOf(style.gridTemplateColumns ?? ""),
		children: [...row.children].map((child) => {
			const own = window.getComputedStyle(child as Node);
			return {
				row: startOf(own.gridRowStart, own.gridRow, own.gridArea, 0),
				column: startOf(own.gridColumnStart, own.gridColumn, own.gridArea, 1),
				display: own.display,
			};
		}),
	};
}

const ROWS = {
	"a task's row that opens": "details.task > summary",
	"a task's row with no body": "li.rowgrid:not(.rowhead)",
	"the row's head": "li.rowhead",
} as const;

function layouts(html: string, width: number): Record<string, Layout> {
	const window = shownAt(html, width);
	return Object.fromEntries(
		Object.entries(ROWS).map(([name, selector]) => [
			name,
			layoutOf(window, one(window, selector)),
		]),
	);
}

// What, at `width`, keeps a task's row from taking the middling width's two
// lines; [] where nothing does.
function middlingProblems(html: string, width: number): string[] {
	const problems: string[] = [];
	const window = shownAt(html, width);
	for (const [name, selector] of Object.entries(ROWS)) {
		if (selector === ROWS["the row's head"]) continue;
		const { tracks, children } = layoutOf(window, one(window, selector));
		if (tracks.length !== 5) {
			problems.push(`${name} has ${tracks.length} columns: ${tracks}`);
		}
		if ((tracks[1] ?? "").replace(/\s+/g, "") !== "minmax(0,1fr)") {
			problems.push(`${name}'s task column is ${tracks[1]}`);
		}
		const [waits, commit, toggle] = [children[4], children[5], children[6]];
		if (waits?.row !== "2" || waits.column !== "2") {
			problems.push(`${name}'s waits are at ${JSON.stringify(waits)}`);
		}
		if (commit?.row !== "2" || commit.column !== "3") {
			problems.push(`${name}'s last commit is at ${JSON.stringify(commit)}`);
		}
		if (
			!["", "1"].includes(toggle?.row ?? "?") ||
			!["5", "-2"].includes(toggle?.column ?? "?")
		) {
			problems.push(`${name}'s details toggle is at ${JSON.stringify(toggle)}`);
		}
	}
	const head = one(window, ROWS["the row's head"]);
	for (const cell of [...head.children] as Node[]) {
		const text = (cell.textContent ?? "").trim();
		const hidden = window.getComputedStyle(cell).display === "none";
		const shouldHide = text === "Waits" || text === "Last commit";
		if (shouldHide && !hidden) problems.push(`the head shows ${text}`);
		if (!shouldHide && hidden) problems.push(`the head hides ${text}`);
	}
	return problems;
}

// Widths above 640px and below 1100px, the fractional ones beside each bound
// among them.
const MIDDLING = [640.5, 641, 800, 1000, 1099, 1099.5];

describe("A task's row shows its kind and need", () => {
	describe("A middling width", () => {
		const html = page(groupDocument);

		it.each(MIDDLING)(
			"at %spx, gives a task's row five columns, the task's minmax(0, 1fr), its waits under the task, its last commit beside them, its toggle last on the first line, and hides Waits and Last commit in the head",
			(width) => {
				expect(middlingProblems(html, width)).toEqual([]);
			},
		);

		it("leaves the row at 1100px as it is at 1400px, and at 640px as it is at 400px", () => {
			expect(layouts(html, 1100)).toEqual(layouts(html, 1400));
			expect(layouts(html, 640)).toEqual(layouts(html, 400));
		});
	});
});

// --- The held heading ---------------------------------------------------------

function zIndexOf(window: Window, element: Node): number {
	return Number.parseInt(window.getComputedStyle(element).zIndex, 10);
}

// What keeps an open group's summary from being held at `--head`, under the
// project's heading, with a workstream's within the group of other
// workstreams over the group's; [] where nothing does.
function heldHeadingProblems(html: string): string[] {
	const problems: string[] = [];
	const window = shownAt(html, 1400);
	const document = window.document;
	for (const block of [...document.querySelectorAll("details.group")]) {
		block.setAttribute("open", "");
	}
	const header = one(window, "header.project");
	const stamp = one(window, ".stamp");
	const group = one(window, 'details.group[data-key="other"] > summary');
	const within = one(
		window,
		'details.group[data-key="other"] details.group > summary',
	);
	const active = one(
		window,
		'details.group[data-key="workstream:gamma"] > summary',
	);
	const summaries = { group, within, active };
	for (const [name, summary] of Object.entries(summaries)) {
		const style = window.getComputedStyle(summary);
		if (style.position !== "sticky") {
			problems.push(`the ${name} summary is ${style.position || "static"}`);
		}
		if (style.top !== "0px") {
			problems.push(`the ${name} summary's top, --head unset, is ${style.top}`);
		}
	}
	document.documentElement.style.setProperty("--head", "77px");
	for (const [name, summary] of Object.entries(summaries)) {
		const top = window.getComputedStyle(summary).top;
		if (top !== "77px") {
			problems.push(`the ${name} summary's top, --head 77px, is ${top}`);
		}
	}
	document.documentElement.style.removeProperty("--head");
	const z = {
		header: zIndexOf(window, header),
		stamp: zIndexOf(window, stamp),
		group: zIndexOf(window, group),
		within: zIndexOf(window, within),
		active: zIndexOf(window, active),
	};
	for (const [name, value] of Object.entries(z)) {
		if (!Number.isFinite(value)) problems.push(`the ${name} has no z-index`);
	}
	if (!(z.group < z.header) || !(z.active < z.header)) {
		problems.push(
			`a held summary is not below the heading: ${JSON.stringify(z)}`,
		);
	}
	if (!(z.group < z.stamp) || !(z.active < z.stamp)) {
		problems.push(
			`a held summary is not below the read time: ${JSON.stringify(z)}`,
		);
	}
	if (z.within !== z.group) {
		problems.push(
			`the summary within is at ${z.within}, the group's at ${z.group}`,
		);
	}
	const FOLLOWING = 4;
	if ((group.compareDocumentPosition(within) & FOLLOWING) === 0) {
		problems.push("the summary within does not come after the group's");
	}
	return problems;
}

describe("An open block's heading stays in view", () => {
	describe("The heading is held", () => {
		it("holds an open group's summary sticky at var(--head, 0px), below the heading's z-index, and one within the group of other workstreams after the group's, at its z-index", () => {
			expect(heldHeadingProblems(page(groupDocument))).toEqual([]);
		});
	});
});

// --- The fade -----------------------------------------------------------------

type Rule = { selectors: string[]; declarations: string };

// The rules of the page's style outside any @-block: those that hold at every
// width.
function topLevelRules(html: string): Rule[] {
	let css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
		.map((match) => match[1] ?? "")
		.join("\n")
		.replace(/\/\*[\s\S]*?\*\//g, "");
	for (;;) {
		const match = /@[^{;]*\{/.exec(css);
		if (match === null) break;
		let depth = 1;
		let at = match.index + match[0].length;
		while (at < css.length && depth > 0) {
			if (css[at] === "{") depth++;
			if (css[at] === "}") depth--;
			at++;
		}
		css = css.slice(0, match.index) + css.slice(at);
	}
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
		selectors: (match[1] ?? "").split(",").map((each) => each.trim()),
		declarations: match[2] ?? "",
	}));
}

const HIDES =
	/(?:^|;)\s*(?:display\s*:\s*none|content\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?)\s*(?:!important\s*)?(?:;|$)/;
const DRAWS = /(?:^|;)\s*content\s*:\s*(?!none\b)[^;]/;

// What keeps the heading's fade from showing, and being lifted only while the
// root element has the class `held`; [] where nothing does.
function fadeProblems(html: string): string[] {
	const after = topLevelRules(html).flatMap((rule) =>
		rule.selectors
			.filter((selector) => /::?after$/.test(selector))
			.map((selector) => ({
				base: selector.replace(/::?after$/, ""),
				declarations: rule.declarations,
			})),
	);
	// A fresh window for each state: happy-dom keeps what a selector matched
	// across a change of class.
	const applying = (held: boolean) => {
		const window = shownAt(html, 1400);
		window.document.documentElement.classList.toggle("held", held);
		const header = one(window, "header.project");
		return after.filter(({ base }) => header.matches(base));
	};
	const problems: string[] = [];
	const resting = applying(false);
	if (!resting.some(({ declarations }) => DRAWS.test(declarations))) {
		problems.push("the heading draws no fade");
	}
	if (resting.some(({ declarations }) => HIDES.test(declarations))) {
		problems.push("the fade is hidden with no heading held");
	}
	const restingBases = new Set(resting.map(({ base }) => base));
	const lifting = applying(true).filter(
		({ base, declarations }) =>
			!restingBases.has(base) && HIDES.test(declarations),
	);
	if (lifting.length === 0) problems.push("nothing lifts the fade under .held");
	return problems;
}

describe("A held heading lifts the fade", () => {
	it("hides the heading's fade only while the root element has the class held", () => {
		expect(fadeProblems(page(groupDocument))).toEqual([]);
	});
});

// --- Discriminators: each check over style the test supplies ------------------

const FIXTURE_MARKUP = `<header class="project"><h1>alpha</h1></header>
<section class="phase"><p class="stamp">Read</p>
<section><details class="group" data-key="workstream:gamma"><summary>gamma</summary><div class="body"><ol class="steps">
<li class="rowgrid rowhead"><span>Status</span><span>Task</span><span>Kind</span><span>Need</span><span>Waits</span><span>Last commit</span><span>Details</span></li>
<li class="step"><details class="task"><summary><span>recorded</span><div>g-1</div><span></span><span></span><span></span><span>6 d</span><span></span></summary><p>b</p></details></li>
<li class="step rowgrid"><span>recorded</span><div>g-2</div><span></span><span></span><span></span><span>6 d</span><span></span></li>
</ol></div></details></section>
<section><details class="group" data-key="other"><summary>1 workstream</summary><div class="body"><details class="group" data-key="workstream:alpha"><summary>alpha</summary></details></div></details></section>
</section>`;

function fixture(css: string): string {
	return `<!doctype html><html><head><style>${css}</style></head><body><main>${FIXTURE_MARKUP}</main></body></html>`;
}

const WIDE = `.rowgrid, details.task > summary { display: grid; grid-template-columns: 96px minmax(0, 1fr) 70px 70px 120px 90px 56px }
@media (max-width: 640px) { .rowgrid, details.task > summary { grid-template-columns: 80px minmax(0, 1fr) 56px } .rowgrid > :nth-child(5), details.task > summary > :nth-child(5) { grid-row: 2; grid-column: 2 } }`;

function middling(query: string, body = ""): string {
	return `@media ${query} {
.rowgrid, details.task > summary { grid-template-columns: 96px minmax(0, 1fr) 58px 58px 56px }
.rowgrid > :nth-child(5), details.task > summary > :nth-child(5) { grid-row: 2; grid-column: 2 }
.rowgrid > :nth-child(6), details.task > summary > :nth-child(6) { grid-row: 2; grid-column: 3 / 5 }
.rowgrid > :nth-child(7), details.task > summary > :nth-child(7) { grid-row: 1; grid-column: 5 }
li.rowhead > :nth-child(5), li.rowhead > :nth-child(6) { display: none }
${body} }`;
}

const BAND = "(640px < width < 1100px)";

const HELD = `header.project { position: sticky; top: 0; z-index: 12 }
header.project::after { content: ""; display: block; height: 28px }
.stamp { position: fixed; z-index: 13 }
details.group[open] > summary { position: sticky; top: var(--head, 0px); z-index: 11 }`;

describe("discriminators", () => {
	describe("middlingProblems", () => {
		it("finds nothing where the band lays the row out on two lines", () => {
			const html = fixture(WIDE + middling(BAND));
			for (const width of MIDDLING) {
				expect(middlingProblems(html, width)).toEqual([]);
			}
			expect(layouts(html, 1100)).toEqual(layouts(html, 1400));
			expect(layouts(html, 640)).toEqual(layouts(html, 400));
		});

		it("finds the one-line row where there is no band", () => {
			expect(middlingProblems(fixture(WIDE), 1000)).not.toEqual([]);
		});

		it("finds the gap a band of whole pixels leaves at a fractional width", () => {
			const html = fixture(
				WIDE + middling("(min-width: 641px) and (max-width: 1099px)"),
			);
			expect(middlingProblems(html, 1000)).toEqual([]);
			expect(middlingProblems(html, 640.5)).not.toEqual([]);
			expect(middlingProblems(html, 1099.5)).not.toEqual([]);
		});

		it("finds a band reaching 1100px or 640px", () => {
			const html = fixture(
				WIDE + middling("(min-width: 640px) and (max-width: 1100px)"),
			);
			expect(layouts(html, 1100)).not.toEqual(layouts(html, 1400));
		});

		it("finds waits not under the task, and a head still showing them", () => {
			const misplaced = fixture(
				WIDE +
					middling(
						BAND,
						".rowgrid > :nth-child(5), details.task > summary > :nth-child(5) { grid-column: 3 }",
					),
			);
			expect(middlingProblems(misplaced, 1000)).not.toEqual([]);
			const shown = fixture(
				WIDE +
					middling(
						BAND,
						"li.rowhead > :nth-child(5), li.rowhead > :nth-child(6) { display: inline }",
					),
			);
			expect(middlingProblems(shown, 1000)).toEqual([
				"the head shows Waits",
				"the head shows Last commit",
			]);
		});
	});

	describe("heldHeadingProblems", () => {
		it("finds nothing where open summaries are held at --head under the heading", () => {
			expect(heldHeadingProblems(fixture(HELD))).toEqual([]);
		});

		it("finds a summary held at 0 rather than --head", () => {
			const html = fixture(`${HELD} details.group[open] > summary { top: 0 }`);
			expect(heldHeadingProblems(html)).not.toEqual([]);
		});

		it("finds a summary not held", () => {
			const html = fixture(
				`${HELD} details.group[open] > summary { position: static }`,
			);
			expect(heldHeadingProblems(html)).not.toEqual([]);
		});

		it("finds a summary at the heading's z-index, or over the read time", () => {
			expect(
				heldHeadingProblems(fixture(`${HELD} header.project { z-index: 11 }`)),
			).not.toEqual([]);
			expect(
				heldHeadingProblems(fixture(`${HELD} .stamp { z-index: 11 }`)),
			).not.toEqual([]);
		});

		it("finds a summary within the group at another z-index than the group's", () => {
			const html = fixture(
				`${HELD} details.group details.group[open] > summary { z-index: 10 }`,
			);
			expect(heldHeadingProblems(html)).not.toEqual([]);
		});
	});

	describe("fadeProblems", () => {
		it("finds nothing where .held hides the fade", () => {
			expect(
				fadeProblems(
					fixture(`${HELD} .held header.project::after { display: none }`),
				),
			).toEqual([]);
		});

		it("finds a fade never lifted, or lifted on the wrong element", () => {
			expect(fadeProblems(fixture(HELD))).not.toEqual([]);
			expect(
				fadeProblems(
					fixture(`${HELD} .held header.project::before { display: none }`),
				),
			).not.toEqual([]);
		});

		it("finds a fade hidden always, or lifted only at some widths", () => {
			expect(
				fadeProblems(
					fixture(`${HELD} header.project::after { display: none }`),
				),
			).not.toEqual([]);
			expect(
				fadeProblems(
					fixture(
						`${HELD} @media (max-width: 640px) { .held header.project::after { display: none } }`,
					),
				),
			).not.toEqual([]);
		});
	});
});
