// Tests derived from the delta spec of `hold-the-workstream-heading`
// (openspec/changes/hold-the-workstream-heading/specs/board-pages/spec.md),
// before its implementation: the script a project's page carries, run as the
// page carries it. Each page is rendered as the board renders it and written
// into a happy-dom window, so that the script under test is the one in the
// markup. happy-dom lays nothing out, so the geometry each scenario states (the
// heading's height, where a block or its summary stands) is given by a stub of
// `getBoundingClientRect`; the window's scrolling, animation frames and
// `sessionStorage` are under the test's control. Each assertion's
// classification, and the scenario each test covers, is in that change's
// test-plan.md.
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

// Active `alpha` and `gamma`; inactive `beta`, within the group of other
// workstreams; a task in no workstream.
const activeDocument = fullDocument({
	workstreams: [
		workstream("alpha", ["a-1"]),
		workstream("gamma", ["g-1"]),
		inactive("beta", ["b-1"]),
	],
	tasks: [
		step("a-1", "alpha", { body: "the body of a-1" }),
		step("g-1", "gamma"),
		step("b-1", "beta"),
		task("loose-1"),
	],
});

// Active `gamma`; inactive `alpha` and `beta`, within the group of other
// workstreams; a task in no workstream.
const groupDocument = fullDocument({
	workstreams: [
		workstream("gamma", ["g-1"]),
		inactive("alpha", ["a-1"]),
		inactive("beta", ["b-1"]),
	],
	tasks: [
		step("g-1", "gamma"),
		step("a-1", "alpha", { body: "the body of a-1" }),
		step("b-1", "beta"),
		task("loose-1"),
	],
});

// The page as rendered, with the blocks of `keys` rendered open.
function renderedOpen(html: string, keys: string[]): string {
	let result = html;
	for (const key of keys) {
		const attribute = `data-key="${key}"`;
		expect(result).toContain(`${attribute}>`);
		result = result.replace(`${attribute}>`, `${attribute} open>`);
	}
	return result;
}

// Where the page's blocks stand in the window, as a browser would lay them out:
// the heading's height; the top of each keyed block and of its summary, and
// each summary's height, by the block's key. Anything not given stands far
// below the window.
type Geometry = {
	head: number;
	blockTops: Record<string, number>;
	summaryTops: Record<string, number>;
	summaryHeights: Record<string, number>;
};

const FAR = 5000;
const SUMMARY_HEIGHT = 60;

function geometry(fields: Partial<Geometry> = {}): Geometry {
	return {
		head: 112,
		blockTops: {},
		summaryTops: {},
		summaryHeights: {},
		...fields,
	};
}

function rect(top: number, height: number) {
	return {
		x: 0,
		y: top,
		left: 0,
		top,
		width: 1000,
		height,
		right: 1000,
		bottom: top + height,
		toJSON() {
			return { top, height };
		},
	};
}

type Node = ReturnType<Window["document"]["createElement"]>;
type Details = Node & { open: boolean };

// Each window's geometry, read by one stub on the element prototype.
const geometries = new WeakMap<object, Geometry>();
const STUBBED = Symbol("geometry stub");

function stubGeometry(window: Window): void {
	const prototype = window.Element.prototype as unknown as Record<
		PropertyKey,
		unknown
	>;
	if (prototype[STUBBED]) return;
	const original = prototype.getBoundingClientRect as (this: Node) => unknown;
	prototype[STUBBED] = true;
	prototype.getBoundingClientRect = function (this: Node) {
		const shape = geometries.get(this.ownerDocument);
		if (shape === undefined) return original.call(this);
		if (this.matches("header.project")) return rect(0, shape.head);
		if (this.tagName === "SUMMARY") {
			const key = this.parentElement?.getAttribute("data-key");
			if (key !== null && key !== undefined) {
				return rect(
					shape.summaryTops[key] ?? FAR,
					shape.summaryHeights[key] ?? SUMMARY_HEIGHT,
				);
			}
		}
		if (this.tagName === "DETAILS") {
			const key = this.getAttribute("data-key");
			if (key !== null) return rect(shape.blockTops[key] ?? FAR, 2000);
		}
		return rect(FAR, 0);
	};
}

// A browser tab: what its session storage holds across the pages loaded in it.
type Tab = { storage: Map<string, string> };

function newTab(): Tab {
	return { storage: new Map() };
}

const opened: Window[] = [];

afterEach(async () => {
	await Promise.all(opened.splice(0).map((window) => window.happyDOM.close()));
});

async function load(html: string, options: { geometry: Geometry; tab?: Tab }) {
	const tab = options.tab ?? newTab();
	const shape = options.geometry;
	const window = new Window({
		url: "http://127.0.0.1:8766/work/alpha",
		width: 1400,
		height: 900,
		settings: {
			enableJavaScriptEvaluation: true,
			suppressInsecureJavaScriptEnvironmentWarning: true,
		},
	});
	opened.push(window);
	const document = window.document;
	geometries.set(document, shape);
	stubGeometry(window);
	for (const [key, value] of tab.storage) {
		window.sessionStorage.setItem(key, value);
	}
	const errors: unknown[] = [];
	window.addEventListener("error", (event) => {
		errors.push((event as unknown as { error?: unknown }).error ?? event);
	});

	// Animation frames run when the test settles the page.
	const frames = new Map<number, (time: number) => void>();
	let lastFrame = 0;
	Object.assign(window, {
		requestAnimationFrame: (callback: (time: number) => void) => {
			lastFrame += 1;
			frames.set(lastFrame, callback);
			return lastFrame;
		},
		cancelAnimationFrame: (id: number) => {
			frames.delete(id);
		},
	});

	// Every position the page is scrolled to, by the test or by the script.
	const positions: number[] = [];
	const setY = (y: number) => {
		const bounded = Math.max(0, y);
		positions.push(bounded);
		document.documentElement.scrollTop = bounded;
	};
	const scrolling =
		(relative: boolean) => (first?: unknown, second?: unknown) => {
			let y: number;
			if (typeof first === "object" && first !== null) {
				const top = (first as { top?: number }).top;
				y = Number(top ?? (relative ? 0 : window.scrollY));
			} else {
				y = Number(second ?? 0);
			}
			setY(relative ? window.scrollY + y : y);
		};
	Object.assign(window, {
		scrollTo: scrolling(false),
		scroll: scrolling(false),
		scrollBy: scrolling(true),
	});

	async function settle(): Promise<void> {
		for (let i = 0; i < 5; i++) {
			await new Promise((resolve) => setTimeout(resolve, 0));
			const due = [...frames.values()];
			frames.clear();
			for (const callback of due) callback(window.performance.now());
		}
	}

	let seenY = 0;
	function fireScroll(): void {
		seenY = window.scrollY;
		document.dispatchEvent(new window.Event("scroll", { bubbles: true }));
	}

	// A browser fires `scroll`, after the fact, whenever the position changed,
	// whoever changed it; happy-dom does not.
	async function afterwards(): Promise<void> {
		await settle();
		if (window.scrollY !== seenY) {
			fireScroll();
			await settle();
		}
	}

	function phases(): Node[] {
		return [...document.querySelectorAll("section.phase")] as Node[];
	}

	function block(key: string): Details {
		const shown = phases().at(-1);
		const found = shown?.querySelector(`details[data-key="${key}"]`);
		if (found === null || found === undefined) {
			throw new Error(`no block keyed ${key}`);
		}
		return found as Details;
	}

	// A click as a browser makes it: listeners first, then, unless a listener
	// prevented it, the default. happy-dom toggles a summary's block while the
	// click is still on its way, so that is undone before any listener above
	// the block hears the click.
	async function click(target: Node): Promise<void> {
		const summary = target.closest("summary");
		const details =
			summary?.parentElement?.tagName === "DETAILS"
				? (summary.parentElement as Details)
				: null;
		const before = details?.open ?? false;
		const undo = () => {
			if (details !== null && details.open !== before) details.open = before;
		};
		const above = details?.parentNode ?? null;
		above?.addEventListener("click", undo);
		const event = new window.MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			composed: true,
		});
		target.dispatchEvent(event);
		above?.removeEventListener("click", undo);
		if (details !== null && !event.defaultPrevented) {
			details.open = !details.open;
		}
		await afterwards();
	}

	// The operator presses the block's own summary.
	async function press(key: string): Promise<void> {
		const summary = block(key).querySelector(":scope > summary");
		if (summary === null) throw new Error(`the block ${key} has no summary`);
		await click(summary as Node);
	}

	// The operator scrolls the page, by whatever means.
	async function scroll(y: number): Promise<void> {
		window.scrollTo(0, y);
		fireScroll();
		await settle();
	}

	async function resize(): Promise<void> {
		window.dispatchEvent(new window.Event("resize"));
		await afterwards();
	}

	// The page's part arrives again, as a later part would.
	async function arriveAgain(): Promise<void> {
		const last = phases().at(-1);
		const parent = last?.parentNode;
		if (last === undefined || parent === null || parent === undefined) {
			throw new Error("no part to follow");
		}
		const template = document.createElement("template");
		template.innerHTML = html.slice(html.search(/<section class="phase"/));
		// A script parsed into a template does not run; one the document made
		// does, once connected, as a script the parser reaches would.
		for (const old of [...template.content.querySelectorAll("script")]) {
			const fresh = document.createElement("script");
			fresh.textContent = old.textContent;
			old.replaceWith(fresh);
		}
		for (const node of [...template.content.childNodes]) {
			parent.appendChild(node);
		}
		await afterwards();
	}

	async function leave(): Promise<void> {
		window.dispatchEvent(new window.Event("pagehide"));
		await settle();
		tab.storage.clear();
		const storage = window.sessionStorage;
		for (let i = 0; i < storage.length; i++) {
			const key = storage.key(i);
			if (key !== null) tab.storage.set(key, storage.getItem(key) ?? "");
		}
		await window.happyDOM.close();
	}

	// The root element's `--head`, as the script set it.
	function head(): string {
		const root = document.documentElement;
		return (
			root.style.getPropertyValue("--head").trim() ||
			window.getComputedStyle(root).getPropertyValue("--head").trim()
		);
	}

	function held(): boolean {
		return document.documentElement.classList.contains("held");
	}

	document.write(html);
	await afterwards();

	return {
		window,
		document,
		tab,
		errors,
		positions,
		block,
		press,
		scroll,
		resize,
		arriveAgain,
		leave,
		head,
		held,
	};
}

describe("An open block's heading stays in view", () => {
	describe("The height is measured", () => {
		it("sets --head to 112px once a part arrives, then to 150px once the heading is 150px tall and the window is resized", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });

			expect(view.head()).toBe("112px");

			shape.head = 150;
			await view.resize();

			expect(view.head()).toBe("150px");
		});

		it("measures the heading again when a later part arrives", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			expect(view.head()).toBe("112px");

			shape.head = 130;
			await view.arriveAgain();

			expect(view.head()).toBe("130px");
		});
	});
});

describe("A held heading lifts the fade", () => {
	describe("The fade is lifted while a heading is held", () => {
		it("sets held while alpha's summary's top is at 112px, and removes it once it is at 400px", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			await view.press("workstream:alpha");
			expect(view.block("workstream:alpha").open).toBe(true);

			shape.summaryTops["workstream:alpha"] = 112;
			await view.scroll(500);
			expect(view.held()).toBe(true);

			shape.summaryTops["workstream:alpha"] = 400;
			await view.scroll(800);
			expect(view.held()).toBe(false);
		});

		it.each([
			[111.2, true],
			[112.9, true],
			[113.5, false],
			[110.5, false],
		])(
			"with alpha's summary's top at %spx under a 112px heading, has held %s",
			async (top, expected) => {
				const shape = geometry({ head: 112 });
				const view = await load(page(activeDocument), { geometry: shape });
				await view.press("workstream:alpha");

				shape.summaryTops["workstream:alpha"] = top;
				await view.scroll(500);

				expect(view.held()).toBe(expected);
			},
		);

		it("checks after each measurement, with no scroll", async () => {
			const shape = geometry({
				head: 112,
				summaryTops: { "workstream:alpha": 112 },
			});
			const html = renderedOpen(page(activeDocument), ["workstream:alpha"]);

			const view = await load(html, { geometry: shape });
			expect(view.block("workstream:alpha").open).toBe(true);
			expect(view.held()).toBe(true);

			shape.head = 150;
			shape.summaryTops["workstream:alpha"] = 400;
			await view.resize();
			expect(view.held()).toBe(false);

			shape.summaryTops["workstream:alpha"] = 150;
			await view.resize();
			expect(view.held()).toBe(true);
		});
	});

	describe("Without a heading held", () => {
		it("does not set held when the page is scrolled with every block closed, even with a closed block's summary at the heading's height", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			const blocks = [...view.document.querySelectorAll("details")];
			expect(blocks.length).toBeGreaterThan(0);
			for (const each of blocks) expect((each as Details).open).toBe(false);
			for (const each of blocks) {
				const key = each.getAttribute("data-key");
				if (key !== null) shape.summaryTops[key] = 112;
			}

			await view.scroll(500);
			expect(view.held()).toBe(false);
			await view.scroll(900);
			expect(view.held()).toBe(false);
		});
	});
});

describe("Closing a block from below returns to it", () => {
	describe("Closed from below", () => {
		it("closes alpha and scrolls the page up by 1020px", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			await view.press("workstream:alpha");
			expect(view.block("workstream:alpha").open).toBe(true);
			await view.scroll(3000);

			shape.blockTops["workstream:alpha"] = -900;
			shape.summaryTops["workstream:alpha"] = 112;
			await view.press("workstream:alpha");

			expect(view.block("workstream:alpha").open).toBe(false);
			expect(view.window.scrollY).toBe(3000 - 1020);
		});

		it("does not lower the line by an open block that does not hold alpha", async () => {
			const shape = geometry({
				head: 112,
				summaryHeights: { other: 48, loose: 48 },
			});
			const view = await load(page(activeDocument), { geometry: shape });
			await view.press("other");
			await view.press("loose");
			await view.press("workstream:alpha");
			expect(view.block("other").open).toBe(true);
			expect(view.block("loose").open).toBe(true);
			await view.scroll(3000);

			shape.blockTops["workstream:alpha"] = -900;
			await view.press("workstream:alpha");

			expect(view.block("workstream:alpha").open).toBe(false);
			expect(view.window.scrollY).toBe(3000 - 1020);
		});
	});

	describe("Closed within the group of other workstreams", () => {
		it("closes alpha and scrolls the page up by 1068px", async () => {
			const shape = geometry({
				head: 112,
				summaryHeights: { other: 48 },
			});
			const view = await load(page(groupDocument), { geometry: shape });
			await view.press("other");
			await view.press("workstream:alpha");
			expect(view.block("other").open).toBe(true);
			expect(view.block("workstream:alpha").open).toBe(true);
			await view.scroll(3000);

			shape.blockTops["workstream:alpha"] = -900;
			shape.summaryTops.other = 112;
			shape.summaryTops["workstream:alpha"] = 112;
			await view.press("workstream:alpha");

			expect(view.block("workstream:alpha").open).toBe(false);
			expect(view.window.scrollY).toBe(3000 - 1068);
		});
	});

	describe("Closed in view", () => {
		it("closes alpha and does not scroll the page", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			await view.press("workstream:alpha");
			await view.scroll(3000);
			const before = view.positions.length;

			shape.blockTops["workstream:alpha"] = 300;
			shape.summaryTops["workstream:alpha"] = 300;
			await view.press("workstream:alpha");

			expect(view.block("workstream:alpha").open).toBe(false);
			expect(view.window.scrollY).toBe(3000);
			expect(view.positions.slice(before)).toEqual([]);
		});
	});

	describe("Closed by a reload", () => {
		it("closes alpha, remembered as closed, and scrolls only to the remembered position", async () => {
			const html = renderedOpen(page(activeDocument), ["workstream:alpha"]);
			const tab = newTab();
			const first = await load(html, {
				tab,
				geometry: geometry({
					head: 112,
					blockTops: { "workstream:alpha": 300 },
					summaryTops: { "workstream:alpha": 300 },
				}),
			});
			expect(first.block("workstream:alpha").open).toBe(true);
			await first.press("workstream:alpha");
			expect(first.block("workstream:alpha").open).toBe(false);
			await first.scroll(500);
			await first.leave();

			const again = await load(html, {
				tab,
				geometry: geometry({
					head: 112,
					blockTops: { "workstream:alpha": -900 },
					summaryTops: { "workstream:alpha": -900 },
				}),
			});

			expect(again.block("workstream:alpha").open).toBe(false);
			expect(again.window.scrollY).toBe(500);
			expect(again.positions.length).toBeGreaterThan(0);
			for (const position of again.positions) expect(position).toBe(500);
		});
	});
});

describe("A project's page shows its document", () => {
	describe("The heading stays in view", () => {
		it("leaves the heading's and the read time's position and top to the style, through measuring, holding, resizing and closing", async () => {
			const shape = geometry({ head: 112 });
			const view = await load(page(activeDocument), { geometry: shape });
			await view.press("workstream:alpha");
			shape.summaryTops["workstream:alpha"] = 112;
			await view.scroll(3000);
			shape.head = 150;
			await view.resize();
			shape.blockTops["workstream:alpha"] = -900;
			await view.press("workstream:alpha");

			const placed = [
				...view.document.querySelectorAll("header.project, .stamp"),
			].map((element) => {
				const style = (element as Node).style;
				return [
					style.getPropertyValue("position"),
					style.getPropertyValue("top"),
				];
			});
			expect(placed.length).toBeGreaterThanOrEqual(2);
			for (const each of placed) expect(each).toEqual(["", ""]);
		});
	});
});
