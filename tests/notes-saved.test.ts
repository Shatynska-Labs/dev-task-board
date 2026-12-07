// Tests derived from the delta spec of `keep-a-project-note`
// (openspec/changes/keep-a-project-note/specs/project-notes/spec.md), run
// against the server holding notes loaded by `loadNotes` from a file of the
// test's own, so what a request saves is read back from that file. Each
// assertion's classification is in that change's test-plan.md.
import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadNotes } from "../src/notes.js";
import { startServer } from "../src/server.js";
import { fullDocument } from "./support/document.js";
import { textOf } from "./support/page.js";
import {
	removeTemporaryDirectories,
	temporaryDirectory,
} from "./support/temporary.js";

vi.setConfig({ testTimeout: 15_000 });

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement".

// The `Stars` port as tests/stars-server.test.ts gives it, starring nothing.
function stubStars() {
	return {
		starred: (_projectPath: string) => new Set<string>(),
		set: async (_projectPath: string, _name: string, _on: boolean) => {},
	};
}

// The `reads` port as tests/stars-server.test.ts gives it, with its reads
// counted.
function stubReads() {
	return {
		get: () => ({
			state: "read",
			document: fullDocument(),
			readAt: "2026-11-01T22:18:00Z",
		}),
		quick: vi.fn(async () => undefined),
		refresh: vi.fn(async () => {}),
	};
}

const oneWorkspace = [
	{
		name: "work",
		projects: [
			{ name: "one", path: "/p/one" },
			{ name: "two", path: "/p/two" },
		],
	},
];

// A board holding the notes kept in `path`.
async function serve(path: string) {
	const notes = await loadNotes(path);
	const reads = stubReads();
	const port = await startServer(
		{
			workspaces: oneWorkspace,
			reads,
			stars: stubStars(),
			notes,
		} as unknown as Parameters<typeof startServer>[0],
		0,
	);
	return { port, notes, reads };
}

function freshPath(): string {
	return join(temporaryDirectory(), "state", "dev-task-board", "notes.json");
}

function held(path: string): {
	version: number;
	notes: Record<string, string>;
} {
	return JSON.parse(readFileSync(path, "utf8"));
}

type Answer = { status: number; location: string | undefined; body: string };

// A POST from the board's own page. Follows tests/stars-server.test.ts.
function post(port: number, path: string, body: string): Promise<Answer> {
	const host = `127.0.0.1:${port}`;
	return new Promise((resolve, reject) => {
		const outgoing = httpRequest(
			{
				host: "127.0.0.1",
				port,
				method: "POST",
				path,
				headers: {
					Host: host,
					Origin: `http://${host}`,
					"Sec-Fetch-Site": "same-origin",
					"Content-Type": "application/x-www-form-urlencoded",
					"Content-Length": String(Buffer.byteLength(body)),
				},
				agent: false,
				timeout: 10_000,
			},
			(response) => {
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
			outgoing.destroy(new Error(`no answer for POST ${path}`));
		});
		outgoing.on("error", reject);
		outgoing.end(body);
	});
}

afterEach(removeTemporaryDirectories);

describe("The page saves a note", () => {
	describe("Saving", () => {
		it("keeps Ship the gate in the notes file under one's path, starting no read", async () => {
			const path = freshPath();
			const { port, reads } = await serve(path);

			const answer = await post(
				port,
				"/work/one/note",
				"note=Ship%20the%20gate",
			);

			expect(answer.status).toBe(303);
			expect(answer.location).toBe("/work/one#note");
			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/one": "Ship the gate" },
			});
			expect(reads.quick).not.toHaveBeenCalled();
			expect(reads.refresh).not.toHaveBeenCalled();
		});
	});

	describe("Line breaks", () => {
		it("keeps one%0D%0Atwo%0Dthree as one\\ntwo\\nthree", async () => {
			const path = freshPath();
			const { port, notes } = await serve(path);

			const answer = await post(
				port,
				"/work/one/note",
				"note=one%0D%0Atwo%0Dthree",
			);

			expect(answer.status).toBe(303);
			expect(notes.note("/p/one")).toBe("one\ntwo\nthree");
			expect(held(path).notes["/p/one"]).toBe("one\ntwo\nthree");
		});
	});

	describe("Clearing", () => {
		it.each([
			["note=", "note="],
			["note=%20%0D%0A", "note=%20%0D%0A"],
		])(
			"answers %s with 303, and one has no note and no key in the file",
			async (_name, body) => {
				const path = freshPath();
				const { port, notes } = await serve(path);
				expect((await post(port, "/work/one/note", "note=a")).status).toBe(303);
				expect((await post(port, "/work/two/note", "note=b")).status).toBe(303);

				const answer = await post(port, "/work/one/note", body);

				expect(answer.status).toBe(303);
				expect(notes.note("/p/one")).toBeUndefined();
				expect(held(path)).toEqual({ version: 1, notes: { "/p/two": "b" } });
			},
		);
	});

	describe("A note that cannot be saved", () => {
		it("answers 500 with a page saying so where the file's directory cannot be written, and the note is unchanged", async (context) => {
			if (process.getuid?.() === 0) {
				context.skip();
			}
			const directory = join(temporaryDirectory(), "read-only");
			mkdirSync(directory);
			const path = join(directory, "notes.json");
			const { port, notes } = await serve(path);
			chmodSync(directory, 0o555);
			try {
				const answer = await post(port, "/work/one/note", "note=a");

				expect(answer.status).toBe(500);
				expect(textOf(answer.body)).toMatch(/note could not be saved/i);
				expect(notes.note("/p/one")).toBeUndefined();
				expect(existsSync(path)).toBe(false);
			} finally {
				chmodSync(directory, 0o755);
			}
		});
	});
});

describe("Notes are kept on this machine", () => {
	describe("Overlapping saves", () => {
		it("keeps both notes when /work/one and /work/two are saved by two requests at once", async () => {
			const path = freshPath();
			const { port } = await serve(path);

			const answers = await Promise.all([
				post(port, "/work/one/note", "note=a"),
				post(port, "/work/two/note", "note=b"),
			]);

			expect(answers.map((answer) => answer.status)).toEqual([303, 303]);
			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/one": "a", "/p/two": "b" },
			});
		});
	});
});
