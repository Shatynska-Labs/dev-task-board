import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeWhole } from "./stars.js";

// A note per project, by project path: what the operator wants to see first.
// Kept on this machine, never written to a repository.
export type Notes = {
	note(projectPath: string): string | undefined;
	save(projectPath: string, text: string): Promise<void>;
};

export class NotesError extends Error {}

const VERSION = 1;

export function notesPath(
	env: Record<string, string | undefined>,
	home: string,
): string {
	const base = env.XDG_STATE_HOME || join(home, ".local", "state");
	return join(base, "dev-task-board", "notes.json");
}

// A note of nothing but whitespace is no note.
function isNote(text: string): boolean {
	return text.trim() !== "";
}

function parse(path: string, text: string): Map<string, string> {
	let content: unknown;
	try {
		content = JSON.parse(text);
	} catch (error) {
		throw new NotesError(
			`${path}: not valid JSON: ${(error as Error).message}`,
		);
	}
	if (
		typeof content !== "object" ||
		content === null ||
		Array.isArray(content)
	) {
		throw new NotesError(`${path}: not an object`);
	}
	const { version, notes } = content as Record<string, unknown>;
	if (version !== VERSION) {
		throw new NotesError(
			`${path}: version ${JSON.stringify(version)} is not known; this board reads version ${VERSION}`,
		);
	}
	if (typeof notes !== "object" || notes === null || Array.isArray(notes)) {
		throw new NotesError(`${path}: "notes" is not an object`);
	}
	const held = new Map<string, string>();
	for (const [project, note] of Object.entries(notes)) {
		if (typeof note !== "string") {
			throw new NotesError(`${path}: the note of ${project} is not text`);
		}
		if (isNote(note)) {
			held.set(project, note);
		}
	}
	return held;
}

function serialise(held: Map<string, string>): string {
	const notes: Record<string, string> = {};
	for (const project of [...held.keys()].sort()) {
		notes[project] = held.get(project) as string;
	}
	return `${JSON.stringify({ version: VERSION, notes }, null, 2)}\n`;
}

export async function loadNotes(path: string): Promise<Notes> {
	let text: string | undefined;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			throw new NotesError(
				`${path} could not be read: ${(error as Error).message}`,
			);
		}
	}
	let held = text === undefined ? new Map<string, string>() : parse(path, text);
	// Saves one at a time, each from the result of the last.
	let queue: Promise<unknown> = Promise.resolve();
	return {
		note(projectPath) {
			return held.get(projectPath);
		},
		save(projectPath, sent) {
			const note = sent.replace(/\r\n?/g, "\n");
			const next = queue.then(async () => {
				const changed = new Map(held);
				if (isNote(note)) {
					changed.set(projectPath, note);
				} else {
					changed.delete(projectPath);
				}
				await writeWhole(path, serialise(changed));
				held = changed;
			});
			queue = next.catch(() => {});
			return next;
		},
	};
}
