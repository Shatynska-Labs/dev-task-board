// Tests derived from the delta specs of `keep-a-project-note`
// (openspec/changes/keep-a-project-note/specs/), run against the server with
// a stub of the `reads` port, a stub of the `Stars` port, and a stub of the
// notes port that design.md decision 1 and the change's tasks name
// (`note(projectPath)`, `save(projectPath, text)`), given to the server as
// `notes` beside `stars`. Each assertion's classification is in that change's
// test-plan.md.
import { request as httpRequest } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { startServer } from "../src/server.js";
import { fullDocument, step, workstream } from "./support/document.js";
import {
	attribute,
	blocks,
	decode,
	enclosing,
	selectorsDeclaring,
	takesRule,
	textOf,
} from "./support/page.js";

vi.setConfig({ testTimeout: 15_000 });

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement".

// The notes port as design.md decision 1 gives it, held in memory. It keeps
// the text exactly as the server hands it over.
function stubNotes(initial: Record<string, string> = {}, failure?: Error) {
	const held = new Map<string, string>(Object.entries(initial));
	const saves: Array<[string, string]> = [];
	return {
		held,
		saves,
		note(projectPath: string): string | undefined {
			return held.get(projectPath);
		},
		async save(projectPath: string, text: string): Promise<void> {
			saves.push([projectPath, text]);
			if (failure !== undefined) {
				throw failure;
			}
			held.set(projectPath, text);
		},
	};
}

type Notes = ReturnType<typeof stubNotes>;

// The `Stars` port as tests/stars-server.test.ts gives it, starring nothing.
function stubStars() {
	return {
		starred: (_projectPath: string) => new Set<string>(),
		set: async (_projectPath: string, _name: string, _on: boolean) => {},
	};
}

// The `reads` port as tests/stars-server.test.ts gives it, every project read
// and holding `document`, with its reads counted.
function stubReads(document: unknown) {
	return {
		get: () => ({ state: "read", document, readAt: "2026-11-01T22:18:00Z" }),
		quick: vi.fn(async () => undefined),
		refresh: vi.fn(async () => {}),
	};
}

const oneWorkspace = [
	{
		name: "work",
		projects: [
			{ name: "one", path: "/srv/one" },
			{ name: "two words", path: "/srv/two words" },
		],
	},
];

const aDocument = fullDocument({
	workstreams: [workstream("alpha", ["s-1"])],
	tasks: [step("s-1", "alpha")],
});

async function serve(options: { notes?: Notes; workspaces?: unknown } = {}) {
	const reads = stubReads(aDocument);
	const notes = options.notes ?? stubNotes();
	const port = await startServer(
		{
			workspaces: options.workspaces ?? oneWorkspace,
			reads,
			stars: stubStars(),
			notes,
		} as unknown as Parameters<typeof startServer>[0],
		0,
	);
	return { port, reads, notes };
}

type Answer = {
	status: number;
	location: string | undefined;
	body: string;
};

// fetch cannot set Host. A header given as undefined is not sent. Follows
// tests/stars-server.test.ts.
function send(
	port: number,
	method: string,
	path: string,
	headers: Record<string, string | undefined> = {},
	body?: string,
): Promise<Answer> {
	const sent: Record<string, string> = { Host: `127.0.0.1:${port}` };
	for (const [name, value] of Object.entries(headers)) {
		if (value === undefined) {
			delete sent[name];
		} else {
			sent[name] = value;
		}
	}
	if (body !== undefined) {
		sent["Content-Length"] = String(Buffer.byteLength(body));
	}
	return new Promise((resolve, reject) => {
		let answered = false;
		const outgoing = httpRequest(
			{
				host: "127.0.0.1",
				port,
				method,
				path,
				headers: sent,
				agent: false,
				timeout: 10_000,
			},
			(response) => {
				answered = true;
				let text = "";
				response.setEncoding("utf8");
				response.on("data", (chunk: string) => {
					text += chunk;
				});
				response.on("end", () => {
					resolve({
						status: response.statusCode ?? 0,
						location: response.headers.location,
						body: text,
					});
				});
			},
		);
		outgoing.on("timeout", () => {
			outgoing.destroy(new Error(`no answer for ${method} ${path}`));
		});
		outgoing.on("error", (error) => {
			// A server refusing a long body may close before reading it all.
			if (!answered) reject(error);
		});
		outgoing.end(body);
	});
}

function ownPage(port: number) {
	const host = `127.0.0.1:${port}`;
	return {
		Host: host,
		Origin: `http://${host}`,
		"Sec-Fetch-Site": "same-origin",
		"Content-Type": "application/x-www-form-urlencoded",
	};
}

function post(
	port: number,
	path: string,
	body: string,
	headers: Record<string, string | undefined> = {},
): Promise<Answer> {
	return send(port, "POST", path, { ...ownPage(port), ...headers }, body);
}

async function pageOf(port: number, path: string): Promise<string> {
	const answer = await send(port, "GET", path);
	expect(answer.status).toBe(200);
	return answer.body;
}

const phaseTag =
	/<section\b[^>]*\bclass=["'](?:[^"']*\s)?phase(?:\s[^"']*)?["'][^>]*>/g;

function firstPhaseStart(html: string): number {
	const [first] = [...html.matchAll(phaseTag)];
	if (first === undefined) throw new Error("the page has no phase");
	return first.index ?? 0;
}

type NoteBlock = { start: number; end: number; html: string; open: string };

// Every <section> whose class holds `note`, with its opening tag's attributes.
function noteSections(html: string): NoteBlock[] {
	return blocks(html, "section")
		.map((block) => {
			const blockHtml = html.slice(block.start, block.end);
			const open = /^<section\b([^>]*)>/.exec(blockHtml)?.[1] ?? "";
			return { ...block, html: blockHtml, open };
		})
		.filter((block) =>
			(attribute(block.open, "class") ?? "").split(/\s+/).includes("note"),
		)
		.sort((a, b) => a.start - b.start);
}

function theNoteSection(html: string): NoteBlock {
	const found = noteSections(html);
	expect(found).toHaveLength(1);
	return found[0] as NoteBlock;
}

// The block's <details> toggle: its opening tag's attributes, its summary's
// text, and its body.
function toggleOf(block: NoteBlock) {
	const [details] = blocks(block.html, "details");
	if (details === undefined) throw new Error("the block has no details");
	const html = block.html.slice(details.start, details.end);
	const open = /^<details\b([^>]*)>/.exec(html)?.[1] ?? "";
	const summary = /<summary\b[^>]*>([\s\S]*?)<\/summary>/.exec(html);
	return {
		start: block.start + details.start,
		end: block.start + details.end,
		html,
		open,
		summary: summary === null ? null : textOf(summary[1] ?? "").trim(),
	};
}

// The block with its toggle left out: what it shows while the toggle is shut.
function shownOutsideToggle(block: NoteBlock): string {
	const toggle = toggleOf(block);
	const from = toggle.start - block.start;
	const to = toggle.end - block.start;
	return block.html.slice(0, from) + block.html.slice(to);
}

// The text as a reader sees it, keeping line breaks: <br> and literal line
// breaks are both kept as "\n", and nothing else is collapsed.
function textKeepingLines(html: string): string {
	return decode(
		html
			.replace(/<br\s*\/?>/gi, "\n")
			.replace(/<style[\s\S]*?<\/style>/g, "")
			.replace(/<[^>]*>/g, ""),
	);
}

type Form = { open: string; inner: string };

function formsIn(html: string): Form[] {
	return [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].map(
		(match) => ({ open: match[1] ?? "", inner: match[2] ?? "" }),
	);
}

type Textarea = { open: string; raw: string };

function textareasIn(html: string): Textarea[] {
	return [...html.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)].map(
		(match) => ({ open: match[1] ?? "", raw: match[2] ?? "" }),
	);
}

// A textarea's value as an HTML parser gives it: its content's character
// references decoded, line endings normalised, and one line feed directly
// after the start tag ignored (HTML's parsing rule for <textarea>).
function parsedValue(textarea: Textarea): string {
	const decoded = decode(textarea.raw.replace(/\r\n?/g, "\n"));
	return decoded.startsWith("\n") ? decoded.slice(1) : decoded;
}

function noteFormOf(html: string): { form: Form; textarea: Textarea } {
	const block = theNoteSection(html);
	const toggle = toggleOf(block);
	const forms = formsIn(toggle.html);
	expect(forms).toHaveLength(1);
	const form = forms[0] as Form;
	const textareas = textareasIn(form.inner).filter(
		(textarea) => attribute(textarea.open, "name") === "note",
	);
	expect(textareas).toHaveLength(1);
	return { form, textarea: textareas[0] as Textarea };
}

describe("The page saves a note", () => {
	describe("Saving", () => {
		it("answers 303 to /work/one#note, keeps Ship the gate as one's note, and starts no read", async () => {
			const { port, reads, notes } = await serve();

			const answer = await post(
				port,
				"/work/one/note",
				"note=Ship%20the%20gate",
			);

			expect(answer.status).toBe(303);
			expect(answer.location).toBe("/work/one#note");
			expect(notes.note("/srv/one")).toBe("Ship the gate");
			expect(reads.quick).not.toHaveBeenCalled();
			expect(reads.refresh).not.toHaveBeenCalled();
		});

		it("percent-encodes the project's name in the address it answers with", async () => {
			const { port, notes } = await serve();

			const answer = await post(port, "/work/two%20words/note", "note=a");

			expect(answer.status).toBe(303);
			expect(answer.location).toBe("/work/two%20words#note");
			expect(notes.note("/srv/two words")).toBe("a");
		});
	});

	describe("A note that cannot be saved", () => {
		it("answers 500 with a page saying the note could not be saved and why, escaped, and the note is unchanged", async () => {
			const notes = stubNotes(
				{ "/srv/one": "kept" },
				new Error("EACCES <denied> here"),
			);
			const { port } = await serve({ notes });

			const answer = await post(port, "/work/one/note", "note=a");

			expect(answer.status).toBe(500);
			expect(textOf(answer.body)).toMatch(/note could not be saved/i);
			expect(answer.body).toContain("EACCES &lt;denied&gt; here");
			expect(answer.body).not.toContain("<denied>");
			expect(notes.note("/srv/one")).toBe("kept");
		});
	});
});

describe("Notes are kept on this machine", () => {
	describe("One project in two workspaces", () => {
		it("shows on /b/one the note saved from /a/one", async () => {
			const { port } = await serve({
				workspaces: [
					{ name: "a", projects: [{ name: "one", path: "/p/one" }] },
					{ name: "b", projects: [{ name: "one", path: "/p/one" }] },
				],
			});

			expect((await post(port, "/a/one/note", "note=Shared")).status).toBe(303);
			const block = theNoteSection(await pageOf(port, "/b/one"));

			expect(textKeepingLines(shownOutsideToggle(block))).toContain("Shared");
		});
	});
});

describe("Only the board's own page saves a note", () => {
	describe("From another site", () => {
		it.each([
			["Sec-Fetch-Site cross-site", { "Sec-Fetch-Site": "cross-site" }],
			["Origin http://evil.example", { Origin: "http://evil.example" }],
		])(
			"answers 403 with %s, and the note is unchanged",
			async (_name, headers) => {
				const { port, notes } = await serve();

				const answer = await post(port, "/work/one/note", "note=a", headers);

				expect(answer.status).toBe(403);
				expect(notes.note("/srv/one")).toBeUndefined();
				expect(notes.saves).toEqual([]);
			},
		);
	});

	describe("Without the headers", () => {
		it.each([
			["no Sec-Fetch-Site", { "Sec-Fetch-Site": undefined }],
			["no Origin", { Origin: undefined }],
		])(
			"answers 403 with %s, and the note is unchanged",
			async (_name, headers) => {
				const { port, notes } = await serve();

				const answer = await post(port, "/work/one/note", "note=a", headers);

				expect(answer.status).toBe(403);
				expect(notes.note("/srv/one")).toBeUndefined();
				expect(notes.saves).toEqual([]);
			},
		);
	});

	describe("A long note within the limit", () => {
		it("answers 303 to 2000 Cyrillic characters, percent-encoded, and the note holds them", async () => {
			const { port, notes } = await serve();
			const text = "ж".repeat(2000);

			const answer = await post(
				port,
				"/work/one/note",
				`note=${encodeURIComponent(text)}`,
			);

			expect(answer.status).toBe(303);
			expect(notes.note("/srv/one")).toBe(text);
		});
	});

	describe("A long body", () => {
		it("answers 413 to a body of 70000 bytes, and the note is unchanged", async () => {
			const { port, notes } = await serve({
				notes: stubNotes({ "/srv/one": "kept" }),
			});

			const answer = await post(
				port,
				"/work/one/note",
				`note=${"a".repeat(69995)}`,
			);

			expect(answer.status).toBe(413);
			expect(notes.note("/srv/one")).toBe("kept");
			expect(notes.saves).toEqual([]);
		});
	});

	describe("A malformed body", () => {
		it.each([
			["an empty body", ""],
			["two note fields", "note=a&note=b"],
			["another field", "star=alpha"],
		])("answers 400 to %s, and the note is unchanged", async (_name, body) => {
			const { port, notes } = await serve({
				notes: stubNotes({ "/srv/one": "kept" }),
			});

			const answer = await post(port, "/work/one/note", body);

			expect(answer.status).toBe(400);
			expect(notes.note("/srv/one")).toBe("kept");
			expect(notes.saves).toEqual([]);
		});
	});

	describe("An unknown project", () => {
		it("answers 404 to /work/nothing/note, and no note is kept", async () => {
			const { port, notes } = await serve();

			const answer = await post(port, "/work/nothing/note", "note=a");

			expect(answer.status).toBe(404);
			expect(notes.held.size).toBe(0);
			expect(notes.saves).toEqual([]);
		});
	});

	describe("The first failing check decides", () => {
		it("answers 403 to a body of 70000 bytes with no Origin", async () => {
			const { port } = await serve();

			const answer = await post(
				port,
				"/work/one/note",
				`note=${"a".repeat(69995)}`,
				{ Origin: undefined },
			);

			expect(answer.status).toBe(403);
		});

		it("answers 413 to star=alpha in a body of 70000 bytes", async () => {
			const { port } = await serve();

			const answer = await post(
				port,
				"/work/one/note",
				`star=alpha${"a".repeat(69990)}`,
			);

			expect(answer.status).toBe(413);
		});

		it("answers 404 to /work/nothing/note with no Origin", async () => {
			const { port } = await serve();

			const answer = await post(port, "/work/nothing/note", "note=a", {
				Origin: undefined,
			});

			expect(answer.status).toBe(404);
		});
	});
});

describe("Addresses reach workspaces and projects", () => {
	describe("One workspace", () => {
		it("shows the overview of work at /", async () => {
			const { port } = await serve();

			const root = await send(port, "GET", "/");
			const overview = await send(port, "GET", "/work");

			expect(root.status).toBe(200);
			expect(root.body).toBe(overview.body);
		});
	});

	describe("Several workspaces", () => {
		it("links to /a and /b at /", async () => {
			const { port } = await serve({
				workspaces: [
					{ name: "a", projects: [{ name: "one", path: "/srv/one" }] },
					{ name: "b", projects: [{ name: "one", path: "/srv/one" }] },
				],
			});

			const answer = await send(port, "GET", "/");

			expect(answer.status).toBe(200);
			expect(answer.body).toMatch(/href=["']\/a["']/);
			expect(answer.body).toMatch(/href=["']\/b["']/);
		});
	});

	describe("An unknown address", () => {
		it.each(["/nobody", "/work/nothing", "/%E0", "/work/one/note"])(
			"answers a GET of %s with 404",
			async (path) => {
				const { port } = await serve();

				expect((await send(port, "GET", path)).status).toBe(404);
			},
		);
	});

	describe("Another method", () => {
		it("answers a POST to /work with 404, from the board's own page", async () => {
			const { port, notes } = await serve();

			const answer = await post(port, "/work", "note=a");

			expect(answer.status).toBe(404);
			expect(notes.saves).toEqual([]);
		});

		it.each(["/work/one", "/work/one/note", "/settings"])(
			"answers a PUT to %s with 404, from the board's own page",
			async (path) => {
				const { port, notes } = await serve();

				const answer = await send(port, "PUT", path, ownPage(port), "note=a");

				expect(answer.status).toBe(404);
				expect(notes.saves).toEqual([]);
			},
		);
	});
});

describe("A project's page shows its note", () => {
	describe("A note shown", () => {
		it("draws one section.note with id note, headed Focus, before the first part and before In work", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "First\n<b>gate</b>" }),
			});

			const html = await pageOf(port, "/work/one");
			const block = theNoteSection(html);

			expect(attribute(block.open, "id")).toBe("note");
			expect(block.html).toMatch(/<h[1-6]\b[^>]*>\s*Focus\s*<\/h[1-6]>/);
			expect(block.end).toBeLessThanOrEqual(firstPhaseStart(html));
			expect(block.end).toBeLessThan(html.indexOf("In work"));
		});

		it("shows First and <b>gate</b> as escaped text on two lines", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "First\n<b>gate</b>" }),
			});

			const html = await pageOf(port, "/work/one");
			const block = theNoteSection(html);
			const shown = shownOutsideToggle(block);

			expect(html).not.toContain("<b>gate</b>");
			expect(textKeepingLines(shown)).toContain("First\n<b>gate</b>");
		});

		it("keeps the line break visible: a <br>, or an element whose white-space keeps it", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "First\n<b>gate</b>" }),
			});

			const html = await pageOf(port, "/work/one");
			const shown = shownOutsideToggle(theNoteSection(html));
			const between = /First([\s\S]*?)&lt;b&gt;gate/.exec(shown)?.[1];

			expect(between).toBeDefined();
			if (/<br\s*\/?>/i.test(between ?? "")) return;
			expect(between).toContain("\n");
			const block = theNoteSection(html);
			const toggle = toggleOf(block);
			const inBlock = block.html.indexOf("First");
			const at =
				block.start + inBlock >= toggle.start
					? block.start + block.html.indexOf("First", toggle.end - block.start)
					: block.start + inBlock;
			const stack = enclosing(html, at);
			const keeps =
				stack.some((element) => element.tag === "pre") ||
				takesRule(
					stack,
					selectorsDeclaring(html, /white-space:\s*pre/),
					/white-space:\s*pre/,
				);
			expect(keeps).toBe(true);
		});

		it("gives the block a toggle reading Edit, a details without a data-key", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "First\n<b>gate</b>" }),
			});

			const toggle = toggleOf(theNoteSection(await pageOf(port, "/work/one")));

			expect(toggle.summary).toBe("Edit");
			expect(attribute(toggle.open, "data-key")).toBeNull();
		});
	});

	describe("No note", () => {
		it("says there is no note, and its toggle reads Write a note", async () => {
			const { port } = await serve();

			const block = theNoteSection(await pageOf(port, "/work/one"));
			const toggle = toggleOf(block);

			expect(textOf(shownOutsideToggle(block))).toMatch(/no note/i);
			expect(toggle.summary).toBe("Write a note");
			expect(attribute(toggle.open, "data-key")).toBeNull();
		});

		it("gives the toggle a form with an empty textarea named note", async () => {
			const { port } = await serve();

			const { textarea } = noteFormOf(await pageOf(port, "/work/one"));

			expect(parsedValue(textarea)).toBe("");
		});
	});

	describe("The form", () => {
		it("posts to /work/one/note, with a textarea named note holding a & b escaped, and a Save button", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "a & b" }),
			});

			const { form, textarea } = noteFormOf(await pageOf(port, "/work/one"));

			expect(attribute(form.open, "action")).toBe("/work/one/note");
			expect((attribute(form.open, "method") ?? "").toLowerCase()).toBe("post");
			expect(textarea.raw).toContain("a &amp; b");
			expect(textarea.raw).not.toContain("a & b");
			expect(parsedValue(textarea)).toBe("a & b");
			const save = [
				...form.inner.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi),
			].filter((match) => textOf(match[2] ?? "").trim() === "Save");
			expect(save).toHaveLength(1);
			// A button that submits with no script.
			expect(
				(attribute(save[0]?.[1] ?? "", "type") ?? "submit").toLowerCase(),
			).toBe("submit");
		});

		it("percent-encodes the project's name in the form's address", async () => {
			const { port } = await serve();

			const { form } = noteFormOf(await pageOf(port, "/work/two%20words"));

			expect(attribute(form.open, "action")).toBe("/work/two%20words/note");
		});

		it("cannot be closed early by a note holding </textarea>", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "</textarea><b>x</b>" }),
			});

			const html = await pageOf(port, "/work/one");
			const { textarea } = noteFormOf(html);

			expect(html).not.toContain("</textarea><b>x");
			expect(parsedValue(textarea)).toBe("</textarea><b>x</b>");
		});
	});

	describe("A note beginning with a line break", () => {
		it("gives the textarea, as parsed, the value \\nfirst", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "\nfirst" }),
			});

			const { textarea } = noteFormOf(await pageOf(port, "/work/one"));

			expect(parsedValue(textarea)).toBe("\nfirst");
		});
	});

	describe("Not on the overview", () => {
		it("holds no section.note on /work", async () => {
			const { port } = await serve({
				notes: stubNotes({ "/srv/one": "Ship the gate" }),
			});

			const html = await pageOf(port, "/work");

			expect(noteSections(html)).toEqual([]);
			// The project's own page does hold it, so the absence above is not
			// merely the absence of any note block anywhere.
			expect(noteSections(await pageOf(port, "/work/one"))).toHaveLength(1);
		});
	});
});
