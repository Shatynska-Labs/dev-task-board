// Tests derived from the delta spec of `keep-a-project-note`
// (openspec/changes/keep-a-project-note/specs/project-notes/spec.md), at the
// level of `src/notes.ts` as design.md decision 1 names it: `notesPath(env,
// home)` and `loadNotes(path)`, giving `note(projectPath)` and
// `save(projectPath, text)`. Each assertion's classification is in that
// change's test-plan.md.
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadNotes, notesPath } from "../src/notes.js";
import {
	removeTemporaryDirectories,
	temporaryDirectory,
} from "./support/temporary.js";

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement". Each follows its namesake in tests/stars.test.ts.

const home = "/home/someone";

// A notes file's path whose directories do not exist yet.
function freshPath(): string {
	return join(temporaryDirectory(), "state", "dev-task-board", "notes.json");
}

function writtenFile(text: string): string {
	const path = freshPath();
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
	return path;
}

function held(path: string): unknown {
	return JSON.parse(readFileSync(path, "utf8"));
}

// The keys of the file's notes, in the order the file holds them.
function keysInOrder(path: string): string[] {
	return Object.keys((held(path) as { notes: object }).notes);
}

// loadNotes may answer at once or with a promise; either refusal counts.
async function expectRefused(path: string): Promise<Error> {
	let caught: unknown;
	try {
		await loadNotes(path);
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(Error);
	return caught as Error;
}

afterEach(removeTemporaryDirectories);

describe("Notes are kept on this machine", () => {
	describe("The state directory from the environment", () => {
		it("is $XDG_STATE_HOME/dev-task-board/notes.json where XDG_STATE_HOME is /s", () => {
			expect(notesPath({ XDG_STATE_HOME: "/s" }, home)).toBe(
				"/s/dev-task-board/notes.json",
			);
		});

		it("is ~/.local/state/dev-task-board/notes.json where XDG_STATE_HOME is unset", () => {
			expect(notesPath({}, home)).toBe(
				"/home/someone/.local/state/dev-task-board/notes.json",
			);
		});

		it("is ~/.local/state/dev-task-board/notes.json where XDG_STATE_HOME is empty", () => {
			expect(notesPath({ XDG_STATE_HOME: "" }, home)).toBe(
				"/home/someone/.local/state/dev-task-board/notes.json",
			);
		});
	});

	describe("No file", () => {
		it("loads a missing file as no notes", async () => {
			const notes = await loadNotes(freshPath());

			expect(notes.note("/p/one")).toBeUndefined();
		});
	});

	describe("A note survives a restart", () => {
		it("holds Ship the gate for /p/one when loaded again from the same file", async () => {
			const path = freshPath();
			const before = await loadNotes(path);
			await before.save("/p/one", "Ship the gate");

			const after = await loadNotes(path);

			expect(after.note("/p/one")).toBe("Ship the gate");
		});
	});

	describe("The file's content", () => {
		it("holds /p/one then /p/two, sorted, after b for /p/two and then a for /p/one, creating the directory", async () => {
			const path = freshPath();
			const notes = await loadNotes(path);

			await notes.save("/p/two", "b");
			await notes.save("/p/one", "a");

			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/one": "a", "/p/two": "b" },
			});
			expect(keysInOrder(path)).toEqual(["/p/one", "/p/two"]);
		});

		it("gives the notes it has saved", async () => {
			const notes = await loadNotes(freshPath());

			await notes.save("/p/two", "b");
			await notes.save("/p/one", "a");

			expect(notes.note("/p/one")).toBe("a");
			expect(notes.note("/p/two")).toBe("b");
			expect(notes.note("/p/three")).toBeUndefined();
		});
	});

	describe("Overlapping saves", () => {
		it("keeps both notes when /p/one and /p/two are saved at once", async () => {
			const path = freshPath();
			const notes = await loadNotes(path);

			await Promise.all([notes.save("/p/one", "a"), notes.save("/p/two", "b")]);

			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/one": "a", "/p/two": "b" },
			});
			const again = await loadNotes(path);
			expect(again.note("/p/one")).toBe("a");
			expect(again.note("/p/two")).toBe("b");
		});
	});

	describe("What is kept", () => {
		it("keeps each \\r\\n and each lone \\r as \\n", async () => {
			const path = freshPath();
			const notes = await loadNotes(path);

			await notes.save("/p/one", "one\r\ntwo\rthree");

			expect(notes.note("/p/one")).toBe("one\ntwo\nthree");
			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/one": "one\ntwo\nthree" },
			});
		});

		it.each([
			["an empty text", ""],
			["a text of only whitespace", " \r\n\t"],
		])("clears the note on %s, leaving no key", async (_name, text) => {
			const path = writtenFile(
				JSON.stringify({ version: 1, notes: { "/p/one": "a", "/p/two": "b" } }),
			);
			const notes = await loadNotes(path);

			await notes.save("/p/one", text);

			expect(notes.note("/p/one")).toBeUndefined();
			expect(held(path)).toEqual({ version: 1, notes: { "/p/two": "b" } });
		});

		it("trims nothing else", async () => {
			const notes = await loadNotes(freshPath());

			await notes.save("/p/one", "  a  \n");

			expect(notes.note("/p/one")).toBe("  a  \n");
		});
	});

	describe("A note that cannot be saved", () => {
		it("rejects the save and holds the note unchanged where the directory cannot be written", async (context) => {
			if (process.getuid?.() === 0) {
				context.skip();
			}
			const directory = join(temporaryDirectory(), "read-only");
			mkdirSync(directory);
			const path = join(directory, "notes.json");
			const notes = await loadNotes(path);
			chmodSync(directory, 0o555);
			try {
				await expect(notes.save("/p/one", "a")).rejects.toThrow();

				expect(notes.note("/p/one")).toBeUndefined();
				expect(existsSync(path)).toBe(false);
			} finally {
				chmodSync(directory, 0o755);
			}
		});
	});
});

describe("A bad notes file refuses the start", () => {
	describe("Not JSON", () => {
		it("refuses {not json, naming the file, and leaves it unchanged", async () => {
			const path = writtenFile("{not json");

			const error = await expectRefused(path);

			expect(error.message).toContain(path);
			expect(readFileSync(path, "utf8")).toBe("{not json");
		});
	});

	describe("Not text", () => {
		it('refuses {"/p/one": ["a"]}, naming the file, and leaves it unchanged', async () => {
			const text = JSON.stringify({ version: 1, notes: { "/p/one": ["a"] } });
			const path = writtenFile(text);

			expect((await expectRefused(path)).message).toContain(path);
			expect(readFileSync(path, "utf8")).toBe(text);
		});

		it.each([
			["notes an array", { version: 1, notes: [] }],
			["a note a number", { version: 1, notes: { "/p/one": 1 } }],
			["a note null", { version: 1, notes: { "/p/one": null } }],
			["no notes", { version: 1 }],
			["notes null", { version: 1, notes: null }],
			["no version", { notes: {} }],
			["not an object", [1]],
			["a string", "notes"],
		])("refuses %s, naming the file", async (_name, content) => {
			const path = writtenFile(JSON.stringify(content));

			expect((await expectRefused(path)).message).toContain(path);
		});
	});

	describe("Another version", () => {
		it("refuses version 2, naming the file and the version", async () => {
			const path = writtenFile(JSON.stringify({ version: 2, notes: {} }));

			const { message } = await expectRefused(path);

			expect(message).toContain(path);
			const rest = message.split(path).join(" ");
			expect(rest).toMatch(/version/i);
			expect(rest).toMatch(/\b2\b/);
		});
	});

	describe("A file that cannot be read", () => {
		it("refuses a notes.json that is a directory, naming it", async () => {
			const path = freshPath();
			mkdirSync(path, { recursive: true });

			expect((await expectRefused(path)).message).toContain(path);
		});
	});

	describe("A hand edit out of order", () => {
		it("accepts disorder, an empty note and a blank one, and the next write sorts the keys and omits them", async () => {
			const path = writtenFile(
				JSON.stringify({
					version: 1,
					notes: {
						"/p/two": "b",
						"/p/one": "",
						"/p/five": " \n",
						"/p/three": "c",
					},
				}),
			);
			const notes = await loadNotes(path);

			expect(notes.note("/p/one")).toBeUndefined();
			expect(notes.note("/p/five")).toBeUndefined();
			expect(notes.note("/p/two")).toBe("b");

			await notes.save("/p/four", "d");

			expect(held(path)).toEqual({
				version: 1,
				notes: { "/p/four": "d", "/p/three": "c", "/p/two": "b" },
			});
			expect(keysInOrder(path)).toEqual(["/p/four", "/p/three", "/p/two"]);
		});
	});
});
