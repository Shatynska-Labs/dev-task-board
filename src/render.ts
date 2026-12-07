import { pageScript } from "./page-script.js";
import {
	isFull,
	type LatestRead,
	type ProjectDocument,
	type ProjectState,
	type Reads,
	whatMissed,
} from "./reads.js";
import type { Workspace } from "./settings.js";
import type { SettingsView } from "./settings-file.js";
import { STYLE } from "./style.js";

type Task = {
	name: string;
	status: string;
	stage?: string | null;
	workstreams?: string[];
	unplaced?: boolean;
	closed_workstream?: string | null;
	last_commit?: number | null;
	summary?: string | null;
	priority?: string | null;
	body?: string | null;
	merge_unchecked?: boolean;
	parts?: string[];
	waits_on?: string[];
	warnings?: string[];
	kind?: string | null;
	need?: string | null;
	waits_for?: string | null;
	waits_for_type?: string[];
	parked_until?: string | null;
	waits_on_done?: string[];
	readiness?: string | null;
};

type Step = { name: string; description?: string | null };

type Stream = {
	name: string;
	summary?: string | null;
	goal?: string | null;
	done_when?: string | null;
	active: boolean;
	steps: Step[];
	warnings?: string[];
};

type BoardDocument = {
	project?: string;
	written_at?: string;
	forge?: string;
	trunk?: { ref: string; commit: string };
	workstreams?: Stream[];
	tasks?: Task[];
};

function escapeHtml(text: unknown): string {
	return String(text)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function href(...names: string[]): string {
	return escapeHtml(`/${names.map(encodeURIComponent).join("/")}`);
}

const STAGES = ["plan", "build", "ship"];

// A project's page carries its script in the head, so each part can call it.
function layoutStart(title: string, script = false): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
${script ? `<script>(${pageScript.toString()})(window);</script>\n` : ""}</head>
<body><main>
`;
}

const LAYOUT_END = `
</main></body>
</html>
`;

function layout(title: string, body: string): string {
	return `${layoutStart(title)}${body}${LAYOUT_END}`;
}

function inline(text: unknown): string {
	return escapeHtml(text)
		.replace(/`([^`]+)`/g, "<code>$1</code>")
		.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function timeOf(stamp: string | undefined): number {
	return stamp === undefined ? Number.NaN : Date.parse(stamp) / 1000;
}

function age(task: Task, now: number): string {
	if (!task.last_commit || Number.isNaN(now)) {
		return "";
	}
	const seconds = now - task.last_commit;
	if (seconds < 3600) {
		return `${Math.max(Math.floor(seconds / 60), 1)} min`;
	}
	return seconds < 86400
		? `${Math.floor(seconds / 3600)} h`
		: `${Math.floor(seconds / 86400)} d`;
}

function statusClass(status: string): string {
	if (status === "in_flight") {
		return "flight";
	}
	return status === "done" || status === "planned" ? status : "";
}

function statusLabel(status: string): string {
	return status === "in_flight" ? "in flight" : status;
}

function statusMark(status: string): string {
	return `<span class="st ${statusClass(status)}">${escapeHtml(statusLabel(status))}</span>`;
}

function warnings(texts: string[] | undefined): string {
	return (texts ?? [])
		.map((text) => `<p class="warning">Warning: ${escapeHtml(text)}</p>`)
		.join("");
}

function taskNotes(task: Task, description?: string | null): string {
	return [
		description,
		task.summary,
		task.closed_workstream
			? `Names ${task.closed_workstream}, which is not open`
			: null,
	]
		.filter(Boolean)
		.map((text) => `<p class="desc">${inline(text)}</p>`)
		.join("");
}

function taskBody(body: string): string {
	return body
		.split("\n")
		.filter((line) => line.trim() !== "")
		.map((line) => `<p class="full">${inline(line.replace(/^- /, ""))}</p>`)
		.join("\n");
}

// Classes come from these sets alone; any other value is shown as text.
const KINDS = new Set(["fix", "change"]);
const NEEDS = new Set(["must", "should", "could"]);
const WAIT_TYPES = new Set([
	"decision",
	"answer",
	"access",
	"release",
	"event",
]);

function chip(base: string, value: string, known: Set<string>): string {
	const kind = known.has(value) ? ` ${value}` : "";
	return `<span class="${base}${kind}">${escapeHtml(value)}</span>`;
}

function kindCell(task: Task): string {
	return task.status !== "done" && task.kind
		? chip("kind", task.kind, KINDS)
		: "<span></span>";
}

function needCell(task: Task): string {
	return task.status !== "done" && task.need
		? chip("need", task.need, NEEDS)
		: "<span></span>";
}

function waitsCell(task: Task): string {
	if (task.status === "done") {
		return "<span></span>";
	}
	const done = new Set(task.waits_on_done ?? []);
	const condition = task.waits_for ?? "";
	const title = condition ? ` title="${escapeHtml(condition)}"` : "";
	const names = (task.waits_on ?? []).map(
		(name) =>
			`<span class="wchip name${done.has(name) ? " stale" : ""}">${escapeHtml(name)}</span>`,
	);
	const types = task.waits_for_type ?? [];
	const typed = types.map((type) => {
		const known = WAIT_TYPES.has(type) ? ` ${type}` : "";
		const label = type === "decision" ? "your decision" : type;
		return `<span class="wchip${known}"${title}>${escapeHtml(label)}</span>`;
	});
	const untyped =
		condition && types.length === 0
			? [`<span class="wchip"${title}>waits for</span>`]
			: [];
	const parked =
		task.priority === "parked"
			? [
					`<span class="wchip parked"${task.parked_until ? ` title="${escapeHtml(task.parked_until)}"` : ""}>parked</span>`,
				]
			: [];
	const ready =
		task.readiness === "ready" ? ['<span class="ready">ready</span>'] : [];
	const marks = [...ready, ...names, ...typed, ...untyped, ...parked];
	const note = condition
		? `<span class="wnote"${title}>${escapeHtml(condition)}</span>`
		: "";
	return marks.length > 0 || note
		? `<span class="waits">${marks.join("")}${note}</span>`
		: "<span></span>";
}

function taskRow(
	task: Task,
	now: number,
	options: {
		description?: string | null;
		unplaced?: boolean;
		number?: number;
		// The workstream the row is listed under, none for a task in no workstream.
		workstream?: string;
	} = {},
): string {
	const marks = [
		task.stage && `<span class="stage-inline">${escapeHtml(task.stage)}</span>`,
		task.priority &&
			task.priority !== "normal" &&
			task.priority !== "parked" &&
			`<span class="tag">${escapeHtml(task.priority)}</span>`,
		options.unplaced && '<span class="tag">unplaced</span>',
		task.merge_unchecked && '<span class="mark">merge not checked</span>',
	]
		.filter(Boolean)
		.join("");
	const line = `${statusMark(task.status)}<div>${stepNumber(options.number)}<span class="name">${escapeHtml(task.name)}</span>${marks}${taskNotes(task, options.description)}${warnings(task.warnings)}</div>${kindCell(task)}${needCell(task)}${waitsCell(task)}<span class="ago">${age(task, now)}</span>`;
	const could = task.status !== "done" && task.need === "could" ? " could" : "";
	return task.body
		? `<li class="step${could}"><details class="task" data-key="${escapeHtml(`task:${options.workstream ?? ""}:${task.name}`)}"><summary>${line}<span class="more"></span></summary>\n${taskBody(task.body)}</details></li>\n`
		: `<li class="step rowgrid${could}">${line}<span></span></li>\n`;
}

// A step's position in its workstream, as the workstream file numbers it.
function stepNumber(number: number | undefined): string {
	return number === undefined ? "" : `<span class="num">${number}.</span>`;
}

const ROW_HEAD =
	'<li class="rowgrid rowhead"><span>Status</span><span>Task</span><span>Kind</span><span>Need</span><span>Waits</span><span>Last commit</span><span>Details</span></li>\n';

function chevron(): string {
	return '<span class="chev" aria-hidden="true">▶</span>';
}

function progress(steps: Task[], unplaced: Task[]): string {
	const done = steps.filter((task) => task.status === "done").length;
	const flying = [...steps, ...unplaced].filter(
		(task) => task.status === "in_flight",
	).length;
	const bar = steps
		.map((task) => `<u class="${statusClass(task.status)}"></u>`)
		.join("");
	const words = `${done} of ${steps.length} done${flying > 0 ? `, ${flying} in work` : ""}`;
	return `<div class="progress" style="--steps: ${steps.length}"><div class="bar">${bar}</div><span>${words}</span></div>`;
}

// Open steps by what holds them, as the tool's readiness gives it.
function openCounts(steps: Task[]): string {
	const open = steps.filter((task) => task.status !== "done");
	const count = (test: (task: Task) => boolean) => open.filter(test).length;
	const decides = (task: Task) =>
		(task.waits_for_type ?? []).includes("decision");
	const slots: [number, string, string][] = [
		[count((task) => task.need === "must"), "must left", "must"],
		[count((task) => task.readiness === "ready"), "ready", "ready"],
		[
			count((task) => task.readiness === "blocked"),
			"blocked by a task",
			"blocked",
		],
		[
			count((task) => task.readiness === "waiting" && decides(task)),
			"wait for your decision",
			"decision",
		],
		[
			count((task) => task.readiness === "waiting" && !decides(task)),
			"wait for someone else",
			"waiting",
		],
		[count((task) => task.readiness === "parked"), "parked", "parked"],
	];
	const shown = slots
		.filter(([number]) => number > 0)
		.map(
			([number, words, kind]) =>
				`<span class="cnt ${kind}"><b>${number}</b> ${words}</span>`,
		);
	return shown.length > 0
		? `<div class="sub counts-line">${shown.join("")}</div>`
		: "";
}

// What a project's document is rendered with besides itself.
type Shown = {
	// The workstreams starred for this project.
	starred: Set<string>;
	// Whether workstreams carry their ids: only the part left shown does, so an
	// address ending #<workstream> reaches it.
	ids: boolean;
};

// A button submitting the page's one stars form, which a summary may hold
// where a form may not.
function starButton(name: string, starred: boolean): string {
	const [field, mark, label] = starred
		? ["unstar", "★", "Unstar"]
		: ["star", "☆", "Star"];
	return `<button class="star${starred ? " on" : ""}" form="stars" name="${field}" value="${escapeHtml(name)}" aria-label="${label} ${escapeHtml(name)}" aria-pressed="${starred}">${mark}</button>`;
}

function renderStream(
	stream: Stream,
	tasks: Task[],
	now: number,
	shown: Shown,
): string {
	const stepNames = new Set(stream.steps.map((step) => step.name));
	const rows = stream.steps.map((step, index) => {
		const task = tasks.find((entry) => entry.name === step.name);
		return task
			? taskRow(task, now, {
					description: step.description,
					number: index + 1,
					workstream: stream.name,
				})
			: `<li class="step">${stepNumber(index + 1)}<span class="name">${escapeHtml(step.name)}</span></li>\n`;
	});
	const unplaced = tasks.filter(
		(task) =>
			!stepNames.has(task.name) && task.workstreams?.includes(stream.name),
	);
	const stepTasks = stream.steps.flatMap((step) =>
		tasks.filter((task) => task.name === step.name),
	);
	const about = [
		["Goal", stream.goal],
		["Done when", stream.done_when],
	]
		.filter(([, text]) => text)
		.map(
			([title, text]) =>
				`<p class="def"><strong>${title}:</strong> ${inline(text)}</p>`,
		)
		.join("\n");
	const summary = stream.summary
		? `<div class="sub">${inline(stream.summary)}</div>`
		: "";
	const id = shown.ids ? ` id="${escapeHtml(stream.name)}"` : "";
	const star = starButton(stream.name, shown.starred.has(stream.name));
	return `<details class="group"${id} data-key="${escapeHtml(`workstream:${stream.name}`)}"><summary>${chevron()}<div><div class="name">${star}${escapeHtml(stream.name)}</div>${summary}${openCounts(stepTasks)}</div>${progress(stepTasks, unplaced)}</summary>
<div class="body">
${about}${warnings(stream.warnings)}<ol class="steps">
${ROW_HEAD}${[
	...rows,
	...unplaced.map((task) =>
		taskRow(task, now, { unplaced: true, workstream: stream.name }),
	),
].join("")}</ol>
</div></details>
`;
}

function pipe(stage: string | null | undefined): string {
	const at = STAGES.indexOf((stage ?? "").split(":")[0] ?? "");
	return STAGES.map((_, index) => {
		if (at === -1 || index > at) {
			return "<i></i>";
		}
		return index === at ? '<i class="on"></i>' : '<i class="past"></i>';
	}).join("");
}

function workRow(task: Task, now: number, partial: boolean): string {
	const partTags = (task.parts ?? [])
		.map(
			(part) =>
				`<span class="tag">${escapeHtml(part.replace("_", " ").replace(" pr", " PR"))}</span>`,
		)
		.join("");
	const unplaced = task.unplaced ? '<span class="tag">unplaced</span>' : "";
	const tags = partTags + unplaced;
	const summary = task.summary
		? `<div class="sub">${inline(task.summary)}</div>`
		: "";
	const streams = task.workstreams ?? [];
	const stream =
		streams.length > 0
			? `<div class="ws">${streams.map((name) => `<a href="#${escapeHtml(encodeURIComponent(name))}">${escapeHtml(name)}</a>`).join("")}</div>`
			: '<div class="ws none">no workstream</div>';
	return `<div class="work"><div><div class="name">${escapeHtml(task.name)}</div>${summary}<div class="tags">${tags}</div></div><div><div class="pipe">${pipe(task.stage)}</div><span class="stage">${escapeHtml(task.stage ?? "")}</span>${partial ? '<span class="mark" title="Pull requests not checked">not checked</span>' : ""}</div><div class="ago">${age(task, now)}</div>${stream}</div>
`;
}

function section(title: string, body: string): string {
	return `<section><h2>${title}</h2>\n${body}</section>`;
}

const LEGEND =
	'<div class="legend"><span class="st done">done</span><span class="st flight">in flight</span><span class="st">recorded</span><span class="st planned">planned</span></div>';

function looseRank(task: Task): number {
	if (task.status === "in_flight") {
		return 0;
	}
	return task.priority === "parked" ? 2 : 1;
}

// In flight first and parked last, as the accepted page orders them.
function looseOrder(a: Task, b: Task): number {
	return (
		looseRank(a) - looseRank(b) ||
		(b.last_commit ?? 0) - (a.last_commit ?? 0) ||
		a.name.localeCompare(b.name)
	);
}

// The newest commit among a workstream's steps and unplaced tasks, 0 for none.
function latestCommit(stream: Stream, tasks: Task[]): number {
	const steps = new Set(stream.steps.map((step) => step.name));
	return Math.max(
		0,
		...tasks
			.filter(
				(task) =>
					steps.has(task.name) || task.workstreams?.includes(stream.name),
			)
			.map((task) => task.last_commit ?? 0),
	);
}

function renderDocument(document: BoardDocument, shown: Shown): string {
	const tasks = document.tasks ?? [];
	const streams = document.workstreams ?? [];
	const now = timeOf(document.written_at);
	const known = new Set(streams.map((stream) => stream.name));
	const inWork = tasks
		.filter((task) => task.status === "in_flight")
		.sort((a, b) => (b.last_commit ?? 0) - (a.last_commit ?? 0));
	const loose = tasks
		.filter((task) => !task.workstreams?.some((name) => known.has(name)))
		.sort(looseOrder);
	const ordered = streams
		.map((stream) => ({
			stream,
			at: latestCommit(stream, tasks),
			first: shown.starred.has(stream.name) ? 0 : 1,
		}))
		.sort(
			(a, b) =>
				a.first - b.first ||
				b.at - a.at ||
				(a.stream.name < b.stream.name
					? -1
					: a.stream.name > b.stream.name
						? 1
						: 0),
		)
		.map(({ stream }) => stream);
	const active = ordered.filter((stream) => stream.active);
	const other = ordered.filter((stream) => !stream.active);
	const groups = (list: Stream[]) =>
		`<div class="groups">${list.map((stream) => renderStream(stream, tasks, now, shown)).join("")}</div>`;
	const parts: string[] = [];
	const partial = !isFull(document as ProjectDocument);
	parts.push(
		section(
			`In work (${inWork.length})`,
			`${
				inWork.length > 0
					? `<div class="list"><div class="work workhead"><span>Task</span><span>Stage</span><span>Last commit</span><span>Workstream</span></div>\n${inWork.map((task) => workRow(task, now, partial)).join("")}</div>`
					: '<p class="meta">Nothing is in flight.</p>'
			}\n<p class="meta">A session's own status report is finer than these stages.</p>`,
		),
	);
	if (streams.length > 0) {
		parts.push(
			section(
				`Active workstreams (${active.length})`,
				`${active.length > 0 ? groups(active) : '<p class="meta">No workstream is active.</p>'}${LEGEND}`,
			),
		);
	}
	if (other.length > 0) {
		parts.push(
			section(
				`Other workstreams (${other.length})`,
				`<details class="group" data-key="other"><summary>${chevron()}<div><div class="name">${other.length} workstream${other.length === 1 ? "" : "s"}</div><div class="sub">Nothing in work right now</div></div><span></span></summary><div class="body">${groups(other)}</div></details>`,
			),
		);
	}
	if (loose.length > 0) {
		parts.push(
			section(
				"Not in a workstream",
				`<details class="group" data-key="loose"${streams.length > 0 ? "" : " open"}><summary>${chevron()}<div><div class="name">${loose.length} task${loose.length === 1 ? "" : "s"}</div></div><span></span></summary><div class="body"><ul class="steps">\n${ROW_HEAD}${loose.map((task) => taskRow(task, now)).join("")}</ul></div></details>`,
			),
		);
	}
	return parts.join("\n");
}

function readTime(readAt: string): string {
	return `${escapeHtml(readAt.slice(0, 19).replace("T", " "))} UTC`;
}

function keptFor(readAt: string, at: string): string {
	const seconds = Math.floor((Date.parse(at) - Date.parse(readAt)) / 1000);
	if (seconds < 60) {
		return "under a minute";
	}
	if (seconds < 3600) {
		return `${Math.floor(seconds / 60)} min`;
	}
	return seconds < 86400
		? `${Math.floor(seconds / 3600)} h`
		: `${Math.floor(seconds / 86400)} d`;
}

// Each line once, since a kept document and the read past it can miss the same
// thing.
function noticeLines(
	document: ProjectDocument,
	readAt: string,
	latest: LatestRead | undefined,
): string[] {
	const missed = new Set([
		...whatMissed(document),
		...(latest !== undefined && "missed" in latest ? latest.missed : []),
	]);
	const lines = [...missed].map(escapeHtml);
	if (latest === undefined) {
		return lines;
	}
	const kept = `Kept from the read of ${readTime(readAt)}, ${keptFor(readAt, latest.at)} before the latest read, at ${readTime(latest.at)}.`;
	return "reason" in latest
		? [kept, `The latest read failed: ${escapeHtml(latest.reason)}`, ...lines]
		: [kept, ...lines];
}

function counts(state: ProjectState | undefined): string {
	if (state === undefined || state.state === "reading") {
		return '<div class="counts">being read</div>';
	}
	if (state.state === "failed") {
		return `<div class="counts failed">failed: ${escapeHtml(state.reason)}</div>`;
	}
	const document = state.document as BoardDocument;
	const tasks = document.tasks ?? [];
	const inWork = tasks.filter((task) => task.status === "in_flight").length;
	const notice = noticeLines(state.document, state.readAt, state.latest)
		.map((line) => `<div class="warning">${line}</div>`)
		.join("");
	return `<div class="counts">${inWork} in flight, ${tasks.length} tasks. Read ${readTime(state.readAt)}${notice}</div>`;
}

// Plain links, since each workspace has an address and pages carry no script.
const SETTINGS_LINK = '<a class="settings-link" href="/settings">Settings</a>';

// The settings link where there are no tabs to carry it.
function settingsLine(way = ""): string {
	return `<p class="meta way">${way}${SETTINGS_LINK}</p>`;
}

function tabs(names: string[], current: string): string {
	if (names.length < 2) {
		return "";
	}
	const links = names.map(
		(name) =>
			`<a href="${href(name)}"${name === current ? ' aria-current="page"' : ""}>${escapeHtml(name)}</a>`,
	);
	return `<nav class="tabs" aria-label="Workspaces">${links.join("")}${SETTINGS_LINK}</nav>`;
}

function page(title: string, heading: string, body: string): string {
	return layout(title, `<header>${heading}</header>\n${body}`);
}

export function renderIndex(workspaces: Workspace[]): string {
	const rows = workspaces.map(
		({ name, projects }) =>
			`<div class="row"><a class="name" href="${href(name)}">${escapeHtml(name)}</a><div class="counts">${projects.length} project${projects.length === 1 ? "" : "s"}</div></div>`,
	);
	return page(
		"dev-task-board",
		`${settingsLine()}<h1>Workspaces</h1>`,
		`<div class="list">${rows.join("\n")}</div>`,
	);
}

export function renderOverview(
	workspace: Workspace,
	reads: Pick<Reads, "get">,
	workspaceNames: string[] = [],
): string {
	const rows = workspace.projects.map(
		({ name }) =>
			`<div class="row"><a class="name" href="${href(workspace.name, name)}">${escapeHtml(name)}</a>${counts(reads.get(workspace.name, name))}</div>`,
	);
	return page(
		workspace.name,
		`${tabs(workspaceNames, workspace.name) || settingsLine()}<h1>${escapeHtml(workspace.name)}</h1>`,
		`<div class="list">${rows.join("\n")}</div>`,
	);
}

function projectHeading(
	workspaceName: string,
	projectName: string,
	workspaceNames: string[],
): string {
	const way =
		tabs(workspaceNames, workspaceName) ||
		settingsLine(
			`<a href="${href(workspaceName)}">${escapeHtml(workspaceName)}</a>`,
		);
	return `<header class="project">${way}<h1>${escapeHtml(projectName)}</h1></header>\n`;
}

// One part of a project's page; the style shows only the last one sent.
function phase(body: string): string {
	return `<section class="phase">\n${body}\n</section>\n<script>dtbRestore();</script>\n`;
}

function projectState(
	state: ProjectState | undefined,
	starred: Set<string>,
): string {
	if (state === undefined || state.state === "reading") {
		return '<p class="stamp"><span class="spin" role="img" title="Being read" aria-label="Being read">↻</span>Being read</p><p class="meta">This project is being read.</p>';
	}
	if (state.state === "failed") {
		return `<div class="notice">The read failed: ${escapeHtml(state.reason)}</div>`;
	}
	return heldDocument(state, starred, {
		stamp: `Read ${readTime(state.readAt)}`,
		ids: true,
	});
}

function heldDocument(
	state: Extract<ProjectState, { state: "read" }>,
	starred: Set<string>,
	{ stamp, ids }: { stamp: string; ids: boolean },
): string {
	const lines = noticeLines(state.document, state.readAt, state.latest);
	const notice =
		lines.length > 0
			? `<div class="notice">${lines.map((line) => `<span>${line}</span>`).join("")}</div>\n`
			: "";
	return `<p class="stamp">${stamp}</p>\n${notice}${renderDocument(state.document as BoardDocument, { starred, ids })}`;
}

// The first part: what the project held when its page was asked for, or that
// it is being read where it held nothing. Never the last part, so no ids.
function heldPart(
	state: ProjectState | undefined,
	starred: Set<string>,
): string {
	if (state?.state !== "read") {
		return '<p class="stamp"><span class="spin" role="img" title="Being read" aria-label="Being read">↻</span>Being read</p><p class="meta">This project is being read.</p>';
	}
	return heldDocument(state, starred, {
		stamp: `<span class="spin" role="img" title="Being read again" aria-label="Being read again">↻</span>Read ${readTime(state.readAt)}`,
		ids: false,
	});
}

// The parts of a project's page, for a server that sends them as reads end.
export function projectPageStart(
	workspaceName: string,
	projectName: string,
	workspaceNames: string[] = [],
	held?: ProjectState,
	starred: Set<string> = new Set(),
	note?: string,
): string {
	return `${layoutStart(projectName, true)}${projectHeading(workspaceName, projectName, workspaceNames)}${noteBlock(workspaceName, projectName, note)}${starsForm(workspaceName, projectName)}${phase(heldPart(held, starred))}`;
}

// The project's note, drawn once before the parts, since it depends on no read.
// The toggle has no data-key, so the page's script leaves it closed after a save.
function noteBlock(
	workspaceName: string,
	projectName: string,
	note: string | undefined,
): string {
	const text = note ?? "";
	const shown =
		note === undefined
			? '<p class="empty">No note. Write what this project is heading for.</p>'
			: `<p class="text">${escapeHtml(note)}</p>`;
	// HTML drops one line break directly after <textarea>, so one is written
	// there for a note that begins with its own.
	return `<section class="note" id="note"><h2>Focus</h2>\n<details class="edit"><summary>${note === undefined ? "Write a note" : "Edit"}</summary><form method="post" action="${href(workspaceName, projectName, "note")}"><textarea name="note" placeholder="What matters most in this project right now">\n${escapeHtml(text)}</textarea><div class="actions"><button type="submit">Save</button><span class="meta">Stored on this machine, not in the repository.</span></div></form></details>\n${shown}</section>\n`;
}

// The page's one form, which every part's star buttons submit.
function starsForm(workspaceName: string, projectName: string): string {
	return `<form id="stars" method="post" action="${href(workspaceName, projectName)}"></form>\n`;
}

export function quickPart(
	document: ProjectDocument,
	starred: Set<string> = new Set(),
): string {
	// The mark sits where the other parts' stamp does, beside the name, so the
	// document starts at the same height in every part.
	const others = whatMissed(document, { forge: false })
		.map((line) => `<span>${escapeHtml(line)}</span>`)
		.join("");
	const notice = others === "" ? "" : `<div class="notice">${others}</div>\n`;
	return phase(
		`<p class="stamp"><span class="spin" role="img" title="GitHub still being read" aria-label="GitHub still being read">↻</span>Read from git alone; statuses may be wrong.</p>\n${notice}${renderDocument(document as BoardDocument, { starred, ids: false })}`,
	);
}

export function projectPageEnd(
	state: ProjectState | undefined,
	starred: Set<string> = new Set(),
): string {
	return `${phase(projectState(state, starred))}${LAYOUT_END}`;
}

export function renderProject(
	workspaceName: string,
	projectName: string,
	state: ProjectState | undefined,
	workspaceNames: string[] = [],
	starred: Set<string> = new Set(),
	note?: string,
): string {
	return `${layoutStart(projectName, true)}${projectHeading(workspaceName, projectName, workspaceNames)}${noteBlock(workspaceName, projectName, note)}${starsForm(workspaceName, projectName)}${projectPageEnd(state, starred)}`;
}

export function renderStarFailed(
	workspaceName: string,
	projectName: string,
	reason: string,
): string {
	return page(
		"Star not saved",
		"<h1>The star could not be saved</h1>",
		`<div class="notice">${escapeHtml(reason)}</div>\n<p class="meta"><a href="${href(workspaceName, projectName)}">Back to ${escapeHtml(projectName)}</a></p>`,
	);
}

export function renderNoteFailed(
	workspaceName: string,
	projectName: string,
	reason: string,
): string {
	return page(
		"Note not saved",
		"<h1>The note could not be saved</h1>",
		`<div class="notice">${escapeHtml(reason)}</div>\n<p class="meta"><a href="${href(workspaceName, projectName)}">Back to ${escapeHtml(projectName)}</a></p>`,
	);
}

export function renderNotFound(): string {
	return page("Not found", "<h1>Not found</h1>", "");
}

function hidden(name: string, value: string): string {
	return `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
}

// One button posting one action to the settings page.
function settingsButton(
	fields: string,
	name: string,
	value: string,
	label: string,
): string {
	return `<form method="post" action="/settings" class="inline">${fields}<button type="submit" name="${name}" value="${escapeHtml(value)}">${label}</button></form>`;
}

function workspaceSettings(
	workspace: SettingsView["workspaces"][number],
	found: SettingsView["found"],
): string {
	const own = hidden("workspace", workspace.name);
	const held = workspace.projects.map(
		(project) =>
			`<div class="row"><span class="name">${escapeHtml(project)}</span>${settingsButton(own, "remove", project, "Remove")}</div>`,
	);
	const offered = (found ?? [])
		.filter(({ path }) => !workspace.paths.includes(path))
		.map(
			({ name }) =>
				`<div class="row offered"><span class="name">${escapeHtml(name)}</span>${settingsButton(own, "add", name, "Add")}</div>`,
		);
	const byName = `<form method="post" action="/settings" class="row add">${own}<input name="add" value="" placeholder="group/project, or a path" aria-label="Add a project to ${escapeHtml(workspace.name)}"><button type="submit">Add</button></form>`;
	const removal =
		workspace.projects.length === 0
			? settingsButton(
					"",
					"remove_workspace",
					workspace.name,
					"Remove workspace",
				)
			: "";
	return `<section class="settings-workspace" id="workspace-${escapeHtml(encodeURIComponent(workspace.name))}">
<h2>${escapeHtml(workspace.name)}</h2>
<div class="list">${held.join("")}${held.length === 0 ? '<div class="row"><span class="meta">No projects yet.</span></div>' : ""}</div>
${offered.length > 0 ? `<details class="found"><summary>Add from the projects folder (${offered.length})</summary><div class="list">${offered.join("")}</div></details>` : ""}
<div class="list">${byName}</div>
${removal}
</section>`;
}

export function renderSettings(
	view: SettingsView,
	workspaceNames: string[] = [],
): string {
	const back =
		workspaceNames.length > 0
			? '<p class="meta"><a href="/">Board</a></p>'
			: "";
	const folder =
		view.found === undefined
			? `<div class="notice">The projects folder ${escapeHtml(view.projectsDir)} could not be read, so no repository is offered.</div>`
			: "";
	const fault =
		view.fault === undefined
			? ""
			: `<div class="notice">${escapeHtml(view.fault)}</div>`;
	const body = `${fault}<p class="meta">Projects folder: <code>${escapeHtml(view.projectsDir)}</code>. A project is named by its path in it, such as <code>group/project</code>.</p>
${folder}${view.workspaces.map((workspace) => workspaceSettings(workspace, view.found)).join("\n")}
<section class="settings-workspace"><h2>New workspace</h2><form method="post" action="/settings" class="row add"><input name="add_workspace" value="" placeholder="name" aria-label="New workspace's name"><button type="submit">Add workspace</button></form></section>
<p class="meta">Each button saves the settings at once. Saving rewrites the settings file whole, without its comments.</p>`;
	return page("Settings", `${back}<h1>Settings</h1>`, body);
}

export function renderSettingsRefused(status: number, reason: string): string {
	const what =
		status === 400
			? "The settings were not changed"
			: "The settings could not be saved";
	return page(
		what,
		`<h1>${what}</h1>`,
		`<div class="notice">${escapeHtml(reason)}</div>\n<p class="meta"><a href="/settings">Back to the settings</a></p>`,
	);
}
