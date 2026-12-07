import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import type { Notes } from "./notes.js";
import type { Reads } from "./reads.js";
import {
	projectPageEnd,
	projectPageStart,
	quickPart,
	renderIndex,
	renderNoteFailed,
	renderNotFound,
	renderOverview,
	renderSettings,
	renderSettingsRefused,
	renderStarFailed,
} from "./render.js";
import type { Workspace } from "./settings.js";
import {
	actionOf,
	SaveFailed,
	SaveRefused,
	type SettingsAction,
	type SettingsView,
} from "./settings-file.js";
import type { Stars } from "./stars.js";

const HOST = "127.0.0.1";

export type BoardState = {
	workspaces: Workspace[];
	reads: Pick<Reads, "get" | "refresh" | "quick">;
	// Absent, nothing is starred and no star can be kept.
	stars?: Stars;
	// Absent, no project has a note and none can be kept.
	notes?: Notes;
	// Absent, there is no settings page.
	settings?: {
		view(): SettingsView;
		// Saves the action and replaces the board's workspaces with the result.
		save(action: SettingsAction): Promise<void>;
	};
};

const NO_STARS: Stars = {
	starred: () => new Set(),
	set: async () => {
		throw new Error("this board keeps no stars");
	},
};

const NO_NOTES: Notes = {
	note: () => undefined,
	save: async () => {
		throw new Error("this board keeps no notes");
	},
};

const BODY_LIMIT = 4096;
// A note percent-encoded: a Cyrillic character takes six bytes.
const NOTE_BODY_LIMIT = 65536;

const HEADERS = {
	"content-type": "text/html; charset=utf-8",
	"cache-control": "no-store",
};

function answer(response: ServerResponse, status: number, html: string): void {
	response.writeHead(status, HEADERS);
	response.end(html);
}

// A page sent in parts: a function that writes them as its reads end.
type Streamed = (response: ServerResponse) => Promise<void>;

function projectPage(
	workspace: string,
	project: string,
	names: string[],
	reads: BoardState["reads"],
	// Called as each part is drawn, so a star set meanwhile shows in it.
	starred: () => Set<string>,
	note: string | undefined,
): Streamed {
	return async (response) => {
		response.writeHead(200, HEADERS);
		// Taken before the reads start, so it is what was held when asked.
		const held = reads.get(workspace, project);
		response.write(
			projectPageStart(workspace, project, names, held, starred(), note),
		);
		let fullEnded = false;
		const full = reads.refresh(workspace, project).then(() => {
			fullEnded = true;
		});
		// Where a document is held, it stays until the full read ends, and no quick
		// read starts: it would only show a less complete picture before the last.
		if (held?.state !== "read") {
			const quick = reads.quick(workspace, project);
			const document = await Promise.race([quick, full.then(() => undefined)]);
			if (document !== undefined && !fullEnded) {
				response.write(quickPart(document, starred()));
			}
		}
		await full;
		response.end(projectPageEnd(reads.get(workspace, project), starred()));
	};
}

function decodedSegments(url: string): string[] | undefined {
	const [path = ""] = url.split("?");
	if (!path.startsWith("/")) {
		return undefined;
	}
	try {
		return path.split("/").slice(1).map(decodeURIComponent);
	} catch {
		return undefined;
	}
}

// A page's request starts reads, so a page on another site must not be able to
// make one. The Host check stops only DNS rebinding.
function fromAnotherSite(site: string | string[] | undefined): boolean {
	return site === "cross-site" || site === "same-site";
}

async function pageFor(
	url: string,
	state: BoardState,
): Promise<string | Streamed | undefined> {
	const segments = decodedSegments(url);
	const { workspaces, reads, stars = NO_STARS } = state;
	const names = workspaces.map(({ name }) => name);
	if (segments === undefined || segments.length > 2) {
		return undefined;
	}
	const [first = "", project] = segments;
	if (first === "settings" && project === undefined) {
		return state.settings === undefined
			? undefined
			: renderSettings(state.settings.view(), names);
	}
	if (first === "" && project === undefined) {
		const [only, ...others] = workspaces;
		if (only === undefined || others.length > 0) {
			return renderIndex(workspaces);
		}
		return renderOverview(only, reads, names);
	}
	const workspace = workspaces.find(({ name }) => name === first);
	if (workspace === undefined) {
		return undefined;
	}
	if (project === undefined) {
		return renderOverview(workspace, reads, names);
	}
	const found = workspace.projects.find(({ name }) => name === project);
	if (found === undefined) {
		return undefined;
	}
	return projectPage(
		workspace.name,
		project,
		names,
		reads,
		() => stars.starred(found.path),
		(state.notes ?? NO_NOTES).note(found.path),
	);
}

// The workspace and project a POST's address names, where it names one.
function projectAt(url: string, workspaces: Workspace[]) {
	const segments = decodedSegments(url);
	if (segments === undefined || segments.length !== 2) {
		return undefined;
	}
	const [first, second] = segments;
	const workspace = workspaces.find(({ name }) => name === first);
	const project = workspace?.projects.find(({ name }) => name === second);
	return workspace && project ? { workspace, project } : undefined;
}

// The body up to the limit, or "long" past it, read to its end either way;
// "aborted" where the client went away before it ended.
function bodyOf(
	request: IncomingMessage,
	limit = BODY_LIMIT,
): Promise<string | "long" | "aborted"> {
	return new Promise((resolve) => {
		const chunks: Buffer[] = [];
		let length = 0;
		request.on("data", (chunk: Buffer) => {
			length += chunk.length;
			if (length <= limit) {
				chunks.push(chunk);
			}
		});
		request.on("end", () => {
			resolve(length > limit ? "long" : Buffer.concat(chunks).toString("utf8"));
		});
		request.on("error", () => resolve("aborted"));
	});
}

// A star from the board's own page: the checks run in the order the
// specification gives, the first that fails deciding the answer. It reads
// nothing, checking the workstream against the document held.
async function setStar(
	request: IncomingMessage,
	response: ServerResponse,
	state: BoardState,
): Promise<void> {
	const target = projectAt(request.url ?? "", state.workspaces);
	if (target === undefined) {
		request.resume();
		answer(response, 404, renderNotFound());
		return;
	}
	if (!fromOwnPage(request)) {
		request.resume();
		answer(response, 403, renderNotFound());
		return;
	}
	const body = await bodyOf(request);
	if (body === "aborted") {
		response.destroy();
		return;
	}
	if (body === "long") {
		answer(response, 413, renderNotFound());
		return;
	}
	const fields = [...new URLSearchParams(body)];
	const [field] = fields;
	if (
		fields.length !== 1 ||
		field === undefined ||
		(field[0] !== "star" && field[0] !== "unstar")
	) {
		answer(response, 400, renderNotFound());
		return;
	}
	const [action, stream] = field;
	const { workspace, project } = target;
	const held = state.reads.get(workspace.name, project.name);
	const streams =
		held?.state === "read"
			? ((held.document.workstreams as { name: string }[] | undefined) ?? [])
			: [];
	if (!streams.some(({ name }) => name === stream)) {
		answer(response, 404, renderNotFound());
		return;
	}
	try {
		await (state.stars ?? NO_STARS).set(
			project.path,
			stream,
			action === "star",
		);
	} catch (error) {
		answer(
			response,
			500,
			renderStarFailed(
				workspace.name,
				project.name,
				error instanceof Error ? error.message : String(error),
			),
		);
		return;
	}
	const address = [workspace.name, project.name]
		.map(encodeURIComponent)
		.join("/");
	redirect(response, `/${address}#${encodeURIComponent(stream)}`);
}

// A project's note from its page, checked as a star is, with a larger body.
async function saveNote(
	request: IncomingMessage,
	response: ServerResponse,
	state: BoardState,
	address: string,
): Promise<void> {
	const target = projectAt(address, state.workspaces);
	if (target === undefined) {
		request.resume();
		answer(response, 404, renderNotFound());
		return;
	}
	if (!fromOwnPage(request)) {
		request.resume();
		answer(response, 403, renderNotFound());
		return;
	}
	const body = await bodyOf(request, NOTE_BODY_LIMIT);
	if (body === "aborted") {
		response.destroy();
		return;
	}
	if (body === "long") {
		answer(response, 413, renderNotFound());
		return;
	}
	const fields = [...new URLSearchParams(body)];
	const [field] = fields;
	if (fields.length !== 1 || field === undefined || field[0] !== "note") {
		answer(response, 400, renderNotFound());
		return;
	}
	const { workspace, project } = target;
	try {
		await (state.notes ?? NO_NOTES).save(project.path, field[1]);
	} catch (error) {
		answer(
			response,
			500,
			renderNoteFailed(
				workspace.name,
				project.name,
				error instanceof Error ? error.message : String(error),
			),
		);
		return;
	}
	const at = [workspace.name, project.name].map(encodeURIComponent).join("/");
	redirect(response, `/${at}#note`);
}

// The project's address a note's address names: /<workspace>/<project>/note.
function noteAddress(path: string): string | undefined {
	const segments = path.split("/");
	return segments.length === 4 && segments[3] === "note"
		? segments.slice(0, 3).join("/")
		: undefined;
}

// Whether a POST comes from the board's own page.
function fromOwnPage(request: IncomingMessage): boolean {
	const { host, origin } = request.headers;
	return (
		request.headers["sec-fetch-site"] === "same-origin" &&
		origin === `http://${host}`
	);
}

function redirect(response: ServerResponse, location: string): void {
	response.writeHead(303, { ...HEADERS, location });
	response.end();
}

// A save from the settings page: the checks in the order the specification
// gives, the first that fails deciding the answer and the file unchanged.
async function saveSettings(
	request: IncomingMessage,
	response: ServerResponse,
	state: BoardState,
): Promise<void> {
	const { settings } = state;
	if (settings === undefined) {
		request.resume();
		answer(response, 404, renderNotFound());
		return;
	}
	if (!fromOwnPage(request)) {
		request.resume();
		answer(response, 403, renderNotFound());
		return;
	}
	const body = await bodyOf(request);
	if (body === "aborted") {
		response.destroy();
		return;
	}
	if (body === "long") {
		answer(response, 413, renderNotFound());
		return;
	}
	const action = actionOf([...new URLSearchParams(body)]);
	if (action === undefined) {
		answer(
			response,
			400,
			renderSettingsRefused(400, "a save takes exactly one action"),
		);
		return;
	}
	try {
		await settings.save(action);
	} catch (error) {
		if (error instanceof SaveRefused || error instanceof SaveFailed) {
			const status = error instanceof SaveRefused ? 400 : 500;
			answer(response, status, renderSettingsRefused(status, error.message));
			return;
		}
		throw error;
	}
	redirect(
		response,
		action.kind === "remove_workspace"
			? "/settings"
			: `/settings#workspace-${encodeURIComponent(action.workspace)}`,
	);
}

export function startServer(
	state: BoardState,
	port: number,
	signal?: AbortSignal,
): Promise<number> {
	let bound = port;
	const server = createServer(async (request, response) => {
		const { host } = request.headers;
		if (
			(host !== `127.0.0.1:${bound}` && host !== `localhost:${bound}`) ||
			fromAnotherSite(request.headers["sec-fetch-site"])
		) {
			answer(response, 403, renderNotFound());
			return;
		}
		const path = (request.url ?? "").split("?")[0];
		if (request.method === "POST") {
			const note = noteAddress(path ?? "");
			await (path === "/settings"
				? saveSettings(request, response, state)
				: note !== undefined
					? saveNote(request, response, state, note)
					: setStar(request, response, state));
			return;
		}
		if (
			request.method === "GET" &&
			path === "/" &&
			state.workspaces.length === 0
		) {
			redirect(response, "/settings");
			return;
		}
		const page =
			request.method === "GET"
				? await pageFor(request.url ?? "", state)
				: undefined;
		if (page === undefined) {
			answer(response, 404, renderNotFound());
		} else if (typeof page === "string") {
			answer(response, 200, page);
		} else {
			await page(response);
		}
	});
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen({ port, host: HOST, signal }, () => {
			server.off("error", reject);
			bound = (server.address() as AddressInfo).port;
			resolve(bound);
		});
	});
}
