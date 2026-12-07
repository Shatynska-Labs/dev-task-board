// Tests derived from the delta spec of `keep-a-project-note`
// (openspec/changes/keep-a-project-note/specs/board-pages/spec.md), for a
// project's page sent in several parts while it is read, read by
// `createReads` through a stub tool as tests/stars-parts.test.ts reads. Each
// assertion's classification is in that change's test-plan.md.
import { mkdirSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createReads } from "../src/reads.js";
import { startServer } from "../src/server.js";
import { fullDocument, step, workstream } from "./support/document.js";
import { isolatedEnvironment } from "./support/fixture.js";
import { attribute, blocks, textOf } from "./support/page.js";
import {
	removeTemporaryDirectories,
	temporaryDirectory,
} from "./support/temporary.js";

vi.setConfig({ testTimeout: 30_000 });

// Declared here, not in tests/support/: see test-plan.md, "Missing shared
// arrangement". `machine`, `get` and the phase helpers follow their
// namesakes in tests/stars-parts.test.ts.

type Reads = ReturnType<typeof createReads>;

const running: Reads[] = [];

// The `Stars` port as tests/stars-parts.test.ts gives it, starring nothing.
function stubStars() {
	return {
		starred: (_projectPath: string) => new Set<string>(),
		set: async (_projectPath: string, _name: string, _on: boolean) => {},
	};
}

// The notes port as design.md decision 1 gives it, held in memory.
function stubNotes(initial: Record<string, string>) {
	const held = new Map<string, string>(Object.entries(initial));
	return {
		note: (projectPath: string) => held.get(projectPath),
		save: async (projectPath: string, text: string) => {
			held.set(projectPath, text);
		},
	};
}

function documentOf(forge: "full" | "none", taskName: string) {
	return fullDocument({
		forge,
		workstreams: [workstream("alpha", [taskName])],
		tasks: [step(taskName, "alpha")],
	});
}

// A machine whose quick and full reads can be told apart, and whose full read
// waits for the quick one, so the page is sent in several parts.
function machine() {
	const root = temporaryDirectory();
	const env = isolatedEnvironment(root);
	for (const name of ["HOME", "XDG_CONFIG_HOME", "PATH"]) {
		vi.stubEnv(name, env[name]);
	}
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	for (const name of Object.keys(process.env)) {
		if (name.startsWith("GIT_")) {
			vi.stubEnv(name, undefined);
		}
	}
	for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_CONFIG_DIR"]) {
		vi.stubEnv(name, undefined);
	}
	writeFileSync(
		join(root, "stubs", "gh"),
		[
			"#!/bin/sh",
			'if [ -n "$GH_CONFIG_DIR" ] && ! mkdir -p "$GH_CONFIG_DIR" 2>/dev/null; then',
			"  echo 'failed to read configuration' >&2",
			"  exit 1",
			"fi",
			"exit 0",
			"",
		].join("\n"),
		{ mode: 0o755 },
	);
	writeFileSync(
		join(root, "quick.json"),
		JSON.stringify(documentOf("none", "quick-task")),
	);
	writeFileSync(
		join(root, "full.json"),
		JSON.stringify(documentOf("full", "full-task")),
	);
	const toolPath = join(root, "stub-tool");
	writeFileSync(
		toolPath,
		[
			`root='${root}'`,
			"if gh pr list >/dev/null 2>&1; then kind=full; else kind=quick; fi",
			'if [ "$kind" = full ]; then',
			"  i=0",
			'  until [ -e "$root/quick-done" ] || [ "$i" -ge 500 ]; do sleep 0.02; i=$((i + 1)); done',
			"  sleep 0.5",
			"fi",
			'cat "$root/$kind.json"',
			'if [ "$kind" = quick ]; then : > "$root/quick-done"; fi',
			"",
		].join("\n"),
		{ mode: 0o644 },
	);
	const project = join(root, "projects", "one");
	mkdirSync(project, { recursive: true });
	return { root, toolPath, project };
}

async function board(note: string) {
	const m = machine();
	const settings = [
		{ name: "work", projects: [{ name: "one", path: m.project }] },
	];
	const reads = createReads(
		settings as unknown as Parameters<typeof createReads>[0],
		{ toolPath: m.toolPath, limitMs: 10_000, graceMs: 200 },
	);
	running.push(reads);
	const port = await startServer(
		{
			workspaces: settings,
			reads,
			stars: stubStars(),
			notes: stubNotes({ [m.project]: note }),
		} as unknown as Parameters<typeof startServer>[0],
		0,
	);
	return port;
}

function get(port: number, path: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const outgoing = httpRequest(
			{
				host: "127.0.0.1",
				port,
				path,
				headers: { Host: `127.0.0.1:${port}` },
				agent: false,
				timeout: 25_000,
			},
			(response) => {
				let body = "";
				response.setEncoding("utf8");
				response.on("data", (chunk: string) => {
					body += chunk;
				});
				response.on("end", () => {
					resolve(body);
				});
			},
		);
		outgoing.on("timeout", () => {
			outgoing.destroy(new Error(`no end for ${path}`));
		});
		outgoing.on("error", reject);
		outgoing.end();
	});
}

const phaseTag =
	/<section\b[^>]*\bclass=["'](?:[^"']*\s)?phase(?:\s[^"']*)?["'][^>]*>/g;

function phaseStarts(html: string): number[] {
	return [...html.matchAll(phaseTag)].map((match) => match.index ?? 0);
}

function phases(html: string): string[] {
	const starts = phaseStarts(html);
	return starts.map((start, i) => html.slice(start, starts[i + 1]));
}

// Every <section> whose class holds `note`.
function noteSections(html: string) {
	return blocks(html, "section").filter((block) => {
		const open = /^<section\b([^>]*)>/.exec(
			html.slice(block.start, block.end),
		)?.[1];
		return (attribute(open ?? "", "class") ?? "").split(/\s+/).includes("note");
	});
}

afterEach(async () => {
	await Promise.all(running.splice(0).map((reads) => reads.stop()));
	vi.unstubAllEnvs();
	removeTemporaryDirectories();
});

describe("A project's page shows its note", () => {
	describe("Once, while the page is read", () => {
		it("holds one section.note, before the first part, in a page sent in several parts", async () => {
			const port = await board("Ship the gate");

			const html = await get(port, "/work/one");
			const parts = phases(html);

			expect(parts.length).toBeGreaterThan(1);
			expect(textOf(parts.at(-1) ?? "")).toContain("full-task");
			const found = noteSections(html);
			expect(found).toHaveLength(1);
			expect(found[0]?.end ?? Infinity).toBeLessThanOrEqual(
				phaseStarts(html)[0] ?? -1,
			);
			for (const part of parts) {
				expect(textOf(part)).not.toContain("Ship the gate");
			}
		});
	});
});
