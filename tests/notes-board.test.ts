// Tests derived from the delta spec of `keep-a-project-note`
// (openspec/changes/keep-a-project-note/specs/project-notes/spec.md), run
// against the built command as tests/stars-board.test.ts runs it. Each
// assertion's classification is in that change's test-plan.md.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	buildFixtureRepository,
	isolatedEnvironment,
} from "./support/fixture.js";
import { attribute, blocks, decode } from "./support/page.js";
import {
	removeTemporaryDirectories,
	temporaryDirectory,
} from "./support/temporary.js";

vi.setConfig({ testTimeout: 60_000 });

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement". Each follows its namesake in tests/stars-board.test.ts.

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const builtCommand = join(repositoryRoot, "dist", "cli.js");

type Board = {
	child: ChildProcess;
	stdout(): string;
	stderr(): string;
	exited: Promise<{ code: number | null; signal: string | null }>;
};

const boards: Board[] = [];

// A machine with one valid project, its own state directory, and no
// XDG_STATE_HOME inherited from the machine running the tests.
function machine(state: "set" | "unset" | "empty" = "set") {
	const root = temporaryDirectory();
	const env = isolatedEnvironment(root);
	const project = join(root, "one");
	buildFixtureRepository(project, env, "docs/backlog/AGENTS.md");
	const settings = join(String(env.XDG_CONFIG_HOME), "dev-task-board");
	mkdirSync(settings, { recursive: true });
	writeFileSync(
		join(settings, "config.toml"),
		`[workspaces.work]\nprojects = ${JSON.stringify([project])}\n`,
	);
	if (state === "set") {
		env.XDG_STATE_HOME = join(root, "state");
	} else if (state === "empty") {
		env.XDG_STATE_HOME = "";
	} else {
		delete env.XDG_STATE_HOME;
	}
	const fromEnvironment = join(root, "state", "dev-task-board", "notes.json");
	const byDefault = join(
		String(env.HOME),
		".local",
		"state",
		"dev-task-board",
		"notes.json",
	);
	return {
		env,
		project,
		notesFile: state === "set" ? fromEnvironment : byDefault,
		fromEnvironment,
		byDefault,
	};
}

function write(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

function run(args: string[], env: NodeJS.ProcessEnv) {
	return spawnSync(process.execPath, [builtCommand, ...args], {
		cwd: String(env.HOME),
		env,
		encoding: "utf8",
		timeout: 15_000,
		killSignal: "SIGKILL",
	});
}

function start(args: string[], env: NodeJS.ProcessEnv): Board {
	const child = spawn(process.execPath, [builtCommand, ...args], {
		cwd: String(env.HOME),
		env,
		stdio: ["ignore", "pipe", "pipe"],
	});
	let stdout = "";
	let stderr = "";
	child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
		stdout += chunk;
	});
	child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
		stderr += chunk;
	});
	const board: Board = {
		child,
		stdout: () => stdout,
		stderr: () => stderr,
		exited: new Promise((resolve) => {
			child.on("exit", (code, signal) => {
				resolve({ code, signal });
			});
		}),
	};
	boards.push(board);
	return board;
}

async function waitUntil(condition: () => boolean, ms = 10_000): Promise<void> {
	const deadline = Date.now() + ms;
	while (!condition()) {
		if (Date.now() > deadline) {
			throw new Error("timed out waiting");
		}
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
}

async function listening(board: Board, port: number): Promise<void> {
	const exited = board.exited.then(({ code, signal }) => {
		throw new Error(
			`the command exited (${code ?? signal}) before listening: ${board.stderr()}`,
		);
	});
	await Promise.race([
		waitUntil(() => board.stdout().includes(`127.0.0.1:${port}`)),
		exited,
	]);
}

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			server.close(() => {
				if (address === null || typeof address === "string") {
					reject(new Error("no port"));
				} else {
					resolve(address.port);
				}
			});
		});
	});
}

type Answer = { status: number; body: string };

function send(
	port: number,
	method: string,
	path: string,
	body?: string,
): Promise<Answer> {
	const host = `127.0.0.1:${port}`;
	const headers: Record<string, string> = { Host: host };
	if (body !== undefined) {
		headers.Origin = `http://${host}`;
		headers["Sec-Fetch-Site"] = "same-origin";
		headers["Content-Type"] = "application/x-www-form-urlencoded";
		headers["Content-Length"] = String(Buffer.byteLength(body));
	}
	return new Promise((resolve, reject) => {
		const outgoing = httpRequest(
			{
				host: "127.0.0.1",
				port,
				method,
				path,
				headers,
				agent: false,
				timeout: 30_000,
			},
			(response) => {
				let text = "";
				response.setEncoding("utf8");
				response.on("data", (chunk: string) => {
					text += chunk;
				});
				response.on("end", () => {
					resolve({ status: response.statusCode ?? 0, body: text });
				});
			},
		);
		outgoing.on("timeout", () => {
			outgoing.destroy(new Error(`no answer for ${method} ${path}`));
		});
		outgoing.on("error", reject);
		outgoing.end(body);
	});
}

function expectRefused(result: ReturnType<typeof run>): void {
	expect(result.error).toBeUndefined();
	expect(result.status).not.toBe(0);
	expect(result.status).not.toBeNull();
	expect(result.stdout).toBe("");
	expect(result.stderr).not.toMatch(/^\s+at /m);
}

async function starts(env: NodeJS.ProcessEnv): Promise<number> {
	const port = await freePort();
	const board = start(["--port", String(port)], env);
	await listening(board, port);
	expect((await send(port, "GET", "/")).status).toBe(200);
	return port;
}

async function stop(): Promise<void> {
	for (const board of boards.splice(0)) {
		if (board.child.exitCode === null && board.child.signalCode === null) {
			board.child.kill("SIGTERM");
			const killed = setTimeout(() => {
				board.child.kill("SIGKILL");
			}, 8000);
			await board.exited;
			clearTimeout(killed);
		}
	}
}

async function refusesStart(env: NodeJS.ProcessEnv) {
	const result = run(["--port", String(await freePort())], env);
	expectRefused(result);
	return result;
}

// The text the project's page shows in its section.note, outside its
// toggle, with tags dropped and character references decoded.
function noteShown(html: string): string {
	const sections = blocks(html, "section")
		.map((block) => html.slice(block.start, block.end))
		.filter((section) =>
			(attribute(/^<section\b([^>]*)>/.exec(section)?.[1] ?? "", "class") ?? "")
				.split(/\s+/)
				.includes("note"),
		);
	expect(sections).toHaveLength(1);
	const section = sections[0] ?? "";
	const outside = section.replace(/<details\b[\s\S]*<\/details>/, "");
	return decode(outside.replace(/<[^>]*>/g, " "));
}

afterEach(async () => {
	await stop();
	removeTemporaryDirectories();
});

describe("Notes are kept on this machine", () => {
	describe("No file", () => {
		it("starts with no notes file, and the project shows no note", async () => {
			const { env } = machine();

			const port = await starts(env);
			const page = await send(port, "GET", "/work/one");

			expect(page.status).toBe(200);
			expect(noteShown(page.body)).toMatch(/no note/i);
		});
	});

	describe("The state directory from the environment", () => {
		it("writes a note saved from the page to $XDG_STATE_HOME/dev-task-board/notes.json, keyed by the project's path", async () => {
			const { env, project, fromEnvironment } = machine("set");
			const port = await starts(env);

			const answer = await send(port, "POST", "/work/one/note", "note=a");

			expect(answer.status).toBe(303);
			expect(JSON.parse(readFileSync(fromEnvironment, "utf8"))).toEqual({
				version: 1,
				notes: { [project]: "a" },
			});
		});

		it("reads the notes file under XDG_STATE_HOME: a bad one there refuses the start", async () => {
			const { env, fromEnvironment } = machine("set");
			write(fromEnvironment, "{not json");

			const result = await refusesStart(env);

			expect(result.stderr).toContain(fromEnvironment);
		});

		it("does not read ~/.local/state where XDG_STATE_HOME is set", async () => {
			const { env, project, byDefault, fromEnvironment } = machine("set");
			write(byDefault, "{not json");

			const port = await starts(env);
			const answer = await send(port, "POST", "/work/one/note", "note=a");

			expect(answer.status).toBe(303);
			expect(readFileSync(byDefault, "utf8")).toBe("{not json");
			expect(JSON.parse(readFileSync(fromEnvironment, "utf8"))).toEqual({
				version: 1,
				notes: { [project]: "a" },
			});
		});

		it.each(["unset", "empty"] as const)(
			"reads ~/.local/state/dev-task-board/notes.json where XDG_STATE_HOME is %s",
			async (state) => {
				const { env, byDefault } = machine(state);
				write(byDefault, "{not json");

				const result = await refusesStart(env);

				expect(result.stderr).toContain(byDefault);
			},
		);
	});

	describe("A note survives a restart", () => {
		it("shows Ship the gate on the project's page after the board is stopped and started again", async () => {
			const { env } = machine();
			const first = await starts(env);
			expect(
				(await send(first, "POST", "/work/one/note", "note=Ship%20the%20gate"))
					.status,
			).toBe(303);
			await stop();

			const second = await starts(env);
			const page = await send(second, "GET", "/work/one");

			expect(page.status).toBe(200);
			expect(noteShown(page.body)).toContain("Ship the gate");
		});
	});
});

describe("A bad notes file refuses the start", () => {
	describe("Not JSON", () => {
		it("exits non-zero naming the file, and leaves the file unchanged", async () => {
			const { env, notesFile } = machine();
			write(notesFile, "{not json");

			const result = await refusesStart(env);

			expect(result.stderr).toContain(notesFile);
			expect(readFileSync(notesFile, "utf8")).toBe("{not json");
		});
	});

	describe("Not text", () => {
		it('exits non-zero naming the file for {"/p/one": ["a"]}', async () => {
			const { env, notesFile } = machine();
			const text = JSON.stringify({ version: 1, notes: { "/p/one": ["a"] } });
			write(notesFile, text);

			const result = await refusesStart(env);

			expect(result.stderr).toContain(notesFile);
			expect(readFileSync(notesFile, "utf8")).toBe(text);
		});
	});

	describe("Another version", () => {
		it("exits non-zero naming the file and version 2", async () => {
			const { env, notesFile } = machine();
			write(notesFile, JSON.stringify({ version: 2, notes: {} }));

			const result = await refusesStart(env);

			expect(result.stderr).toContain(notesFile);
			const rest = result.stderr.split(notesFile).join(" ");
			expect(rest).toMatch(/version/i);
			expect(rest).toMatch(/\b2\b/);
		});
	});

	describe("A hand edit out of order", () => {
		it("starts with keys out of order, an empty note and a blank one, and the next save sorts the keys and omits them", async () => {
			const { env, project, notesFile } = machine();
			write(
				notesFile,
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

			const port = await starts(env);
			const answer = await send(port, "POST", "/work/one/note", "note=d");

			expect(answer.status).toBe(303);
			const expected: Record<string, string> = {
				"/p/three": "c",
				"/p/two": "b",
				[project]: "d",
			};
			const file = JSON.parse(readFileSync(notesFile, "utf8"));
			expect(file).toEqual({ version: 1, notes: expected });
			expect(Object.keys(file.notes)).toEqual(Object.keys(expected).sort());
		});
	});
});
