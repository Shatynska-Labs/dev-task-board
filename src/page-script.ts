// The one script a project's page carries, embedded as this function's source:
// it sets a star in place, keeps which blocks are open, and how far the page is
// scrolled, across a reload, holds an open block's heading under the project's,
// and returns to a block closed from below. It reads nothing and starts no read. It closes
// over nothing from this module, so that its source runs on its own.
export function pageScript(win: Window & typeof globalThis): void {
	const doc = win.document;
	const storeKey = `dev-task-board:view:${win.location.pathname}`;

	// What was remembered when the page was last left in this tab, or null.
	let remembered: { open: Record<string, boolean>; y: number } | null = null;
	try {
		const text = win.sessionStorage.getItem(storeKey);
		const saved = text === null ? null : JSON.parse(text);
		if (
			saved !== null &&
			typeof saved === "object" &&
			typeof saved.open === "object" &&
			saved.open !== null &&
			typeof saved.y === "number"
		) {
			const open: Record<string, boolean> = {};
			for (const [key, value] of Object.entries(saved.open)) {
				if (typeof value === "boolean") open[key] = value;
			}
			remembered = { open, y: saved.y };
		}
	} catch {
		remembered = null;
	}
	try {
		win.history.scrollRestoration = "manual";
	} catch {
		// The browser's own restoring stays; the page still works.
	}

	// Blocks the operator opened or closed since this load began.
	const changed = new Map<string, boolean>();
	// Whether the operator has scrolled, and where the script last scrolled to.
	let scrolled = false;
	let reached: number | null = null;
	// Workstreams whose star request is on its way.
	const pending = new Set<string>();

	const shownPart = (): Element | null => {
		const parts = doc.querySelectorAll("section.phase");
		return parts[parts.length - 1] ?? null;
	};
	const blocksIn = (part: Element): HTMLDetailsElement[] =>
		Array.from(part.querySelectorAll<HTMLDetailsElement>("details[data-key]"));
	const has = (record: Record<string, boolean>, key: string): boolean =>
		Object.hasOwn(record, key);

	// The project's heading's height, under which an open block's heading is held.
	const headHeight = (): number => {
		const head = doc.querySelector("header.project");
		return head === null ? 0 : head.getBoundingClientRect().height;
	};
	// While an open block's heading is held under it, the heading's fade is lifted.
	const markHeld = (): void => {
		const line = headHeight();
		const held = Array.from(
			doc.querySelectorAll("details.group[open] > summary"),
		).some(
			(summary) => Math.abs(summary.getBoundingClientRect().top - line) < 1,
		);
		doc.documentElement.classList.toggle("held", held);
	};
	const measure = (): void => {
		if (doc.querySelector("header.project") === null) return;
		doc.documentElement.style.setProperty("--head", `${headHeight()}px`);
		markHeld();
	};
	let framed = false;
	const markSoon = (): void => {
		if (framed) return;
		framed = true;
		win.requestAnimationFrame(() => {
			framed = false;
			markHeld();
		});
	};
	// A block the operator closed, scrolled back into view below the headings
	// still held above it, where its top is above them.
	const returnTo = (block: Element): void => {
		let line = headHeight();
		for (
			let holder = block.parentElement?.closest("details.group[open]");
			holder;
			holder = holder.parentElement?.closest("details.group[open]")
		) {
			const summary = holder.querySelector(":scope > summary");
			if (summary !== null) line += summary.getBoundingClientRect().height;
		}
		const top = block.getBoundingClientRect().top;
		if (top < line) win.scrollBy(0, top - line - 8);
	};

	const showStar = (button: HTMLButtonElement, on: boolean): void => {
		const name = button.value;
		button.name = on ? "unstar" : "star";
		button.textContent = on ? "★" : "☆";
		button.classList.toggle("on", on);
		button.setAttribute("aria-pressed", String(on));
		button.setAttribute("aria-label", `${on ? "Unstar" : "Star"} ${name}`);
	};

	const setStar = async (button: HTMLButtonElement): Promise<void> => {
		const name = button.value;
		const field = button.name;
		const form = doc.getElementById("stars") as HTMLFormElement | null;
		if (form === null || pending.has(name)) return;
		pending.add(name);
		let set = false;
		try {
			const answer = await win.fetch(form.action, {
				method: "POST",
				body: new URLSearchParams([[field, name]]),
				redirect: "manual",
			});
			set = answer.type === "opaqueredirect" || answer.status === 303;
		} catch {
			set = false;
		}
		pending.delete(name);
		if (!set) {
			form.requestSubmit(button);
			return;
		}
		for (const each of Array.from(
			doc.querySelectorAll<HTMLButtonElement>("button.star"),
		)) {
			if (each.value === name) showStar(each, field === "star");
		}
	};

	doc.addEventListener("click", (event) => {
		const target = event.target as Element | null;
		if (target === null || typeof target.closest !== "function") return;
		const button = target.closest<HTMLButtonElement>("button.star");
		if (button !== null) {
			event.preventDefault();
			void setStar(button);
			return;
		}
		const summary = target.closest("summary");
		const block = summary?.parentElement;
		if (
			summary &&
			block &&
			block.tagName === "DETAILS" &&
			block.firstElementChild === summary
		) {
			const key = block.getAttribute("data-key");
			if (key !== null) {
				changed.set(key, !(block as HTMLDetailsElement).open);
			}
			if (
				block.classList.contains("group") &&
				(block as HTMLDetailsElement).open
			) {
				win.requestAnimationFrame(() => {
					if (!(block as HTMLDetailsElement).open) returnTo(block);
				});
			}
		}
	});

	doc.addEventListener("scroll", () => {
		if (reached === null || win.scrollY !== reached) scrolled = true;
		markSoon();
	});
	win.addEventListener("resize", measure);

	// Called after each part arrives: sets its blocks as the operator left them,
	// else as remembered, and returns to the remembered position until the
	// operator scrolls.
	(win as unknown as { dtbRestore: () => void }).dtbRestore = () => {
		measure();
		const part = shownPart();
		if (part === null) return;
		for (const block of blocksIn(part)) {
			const key = block.getAttribute("data-key") ?? "";
			const open = changed.has(key)
				? changed.get(key)
				: remembered !== null && has(remembered.open, key)
					? remembered.open[key]
					: undefined;
			if (open !== undefined && block.open !== open) block.open = open;
		}
		if (remembered !== null && !scrolled) {
			win.scrollTo(0, remembered.y);
			reached = win.scrollY;
		}
		// The part's blocks are open as left only now, and a scroll to where the
		// page already is fires no event, so what is held is checked again.
		markHeld();
	};

	win.addEventListener("pagehide", () => {
		const open: Record<string, boolean> = {};
		if (remembered !== null) Object.assign(open, remembered.open);
		for (const [key, value] of changed) open[key] = value;
		const part = shownPart();
		if (part !== null) {
			for (const block of blocksIn(part)) {
				open[block.getAttribute("data-key") ?? ""] = block.open;
			}
		}
		const y = remembered !== null && !scrolled ? remembered.y : win.scrollY;
		try {
			win.sessionStorage.setItem(storeKey, JSON.stringify({ open, y }));
		} catch {
			// Nothing is remembered; the next load shows as rendered.
		}
	});
}
