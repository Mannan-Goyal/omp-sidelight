import type { Width } from "./links";

/** A key as omp reports it: the chord id (`enter`, `shift+enter`, `ctrl+w`, `a`, `shift+g`) and the text it types. */
export interface Key {
	id: string;
	text?: string;
}

/** What a key did: `submit` for Enter; `ignored` for keys the box leaves to its owner (Esc, Tab, PgUp…). */
export type KeyResult = "submit" | "handled" | "ignored";

/** One wrapped row: text offsets `start` (inclusive) to `end` (exclusive), and whether a newline ends it. */
interface Row {
	start: number;
	end: number;
	hard: boolean;
}

const graphemes = new Intl.Segmenter();
const NEWLINE_KEYS: Readonly<Record<string, true>> = { "shift+enter": true, "alt+enter": true, "ctrl+enter": true, "ctrl+j": true };
/** Terminal escape sequences (CSI, OSC, other ESC forms, the 8-bit CSI) in pasted text: drawn as-is they would restyle the screen. */
const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|[P_^X][^\x1b]*(?:\x1b\\)?|[ -/]*[0-~])|\u009b[0-?]*[ -/]*[@-~]/g;
/** Control characters other than tab and newline, C1 included (U+009B is an 8-bit CSI). */
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
/** Undo steps kept, as many as omp's composer keeps. */
const UNDO_LIMIT = 200;
/** omp's tab width: a pasted tab becomes this many spaces. */
const TAB = "   ";

function isSpace(char: string | undefined): boolean {
	return char !== undefined && /\s/.test(char);
}

/**
 * The reader's text box: the multi-line question box (Enter submits, Shift+Enter, Alt+Enter,
 * Ctrl+Enter or Ctrl+J start a new line, like the chat composer) and the one-line search field.
 * Editing keys follow the chat composer's defaults: arrows, Home/End and Ctrl+A/E, Alt/Ctrl
 * arrows and Alt+B/F by word, Backspace/Delete, Ctrl+W and Alt+Backspace (word back), Alt+D
 * (word forward), Ctrl+U/K (to line start/end), Ctrl+- or Ctrl+_ (undo).
 */
export class TextBox {
	#text = "";
	/** UTF-16 offset of the caret, always on a grapheme boundary. */
	#cursor = 0;
	/** First visible row when the text is taller than `maxRows`. */
	#scroll = 0;
	/** Column up/down aim for, kept across a run of vertical moves. */
	#goal: number | null = null;
	/** Cells per row at the last draw (one less than the box, keeping a cell for the caret); up/down use it. */
	#rowWidth = 0;
	/** Text and caret before each edit, newest last; a run of typed characters is one step. */
	#undo: Array<{ text: string; cursor: number }> = [];
	#typing = false;

	readonly width: Width;
	readonly options: { multiline: boolean; maxRows: number; placeholder?: string };

	constructor(width: Width, options: { multiline: boolean; maxRows: number; placeholder?: string }) {
		this.width = width;
		this.options = options;
	}

	get text(): string {
		return this.#text;
	}

	/** Replace the text and put the caret at its end; undo starts over. */
	setText(text: string): void {
		this.#text = this.options.multiline ? text : text.replace(/\r?\n/g, " ");
		this.#cursor = this.#text.length;
		this.#goal = null;
		this.#undo = [];
		this.#typing = false;
	}

	/** Insert pasted text at the caret, without control characters and with tabs as spaces; a one-line box joins its lines with spaces. */
	paste(text: string): void {
		const clean = text.replace(/\r\n?/g, "\n").replace(ESCAPES, "").replace(CONTROLS, "").replaceAll("\t", TAB);
		this.#typing = false;
		this.#insert(this.options.multiline ? clean : clean.replace(/\n/g, " "));
	}

	key(key: Key): KeyResult {
		const id = key.id;
		if (id !== "up" && id !== "down") this.#goal = null;
		const typed = key.text !== undefined && !/^(?:ctrl|alt|super)\+/.test(id) && !NEWLINE_KEYS[id] && id !== "enter";
		if (!typed) this.#typing = false;
		if (id === "enter") return "submit";
		if (id === "ctrl+-" || id === "ctrl+_") {
			const last = this.#undo.pop();
			if (last) {
				this.#text = last.text;
				this.#cursor = last.cursor;
			}
		} else if (NEWLINE_KEYS[id]) {
			if (!this.options.multiline) return "ignored";
			this.#insert("\n");
		} else if (id === "backspace" || id === "shift+backspace") this.#delete(this.#prev(this.#cursor), this.#cursor);
		else if (id === "delete" || id === "ctrl+d") this.#delete(this.#cursor, this.#next(this.#cursor));
		else if (id === "left" || id === "ctrl+b") this.#cursor = this.#prev(this.#cursor);
		else if (id === "right" || id === "ctrl+f") this.#cursor = this.#next(this.#cursor);
		else if (id === "home" || id === "ctrl+a") this.#cursor = this.#lineStart(this.#cursor);
		else if (id === "end" || id === "ctrl+e") this.#cursor = this.#lineEnd(this.#cursor);
		else if (id === "alt+left" || id === "ctrl+left" || id === "alt+b") this.#cursor = this.#wordLeft(this.#cursor);
		else if (id === "alt+right" || id === "ctrl+right" || id === "alt+f") this.#cursor = this.#wordRight(this.#cursor);
		else if (id === "ctrl+w" || id === "alt+backspace" || id === "ctrl+backspace") this.#delete(this.#wordLeft(this.#cursor), this.#cursor);
		else if (id === "alt+d" || id === "alt+delete" || id === "ctrl+delete") this.#delete(this.#cursor, this.#wordRight(this.#cursor));
		else if (id === "ctrl+u") {
			const start = this.#lineStart(this.#cursor);
			this.#delete(start === this.#cursor ? Math.max(0, start - 1) : start, this.#cursor);
		} else if (id === "ctrl+k") {
			const end = this.#lineEnd(this.#cursor);
			this.#delete(this.#cursor, end === this.#cursor ? Math.min(this.#text.length, end + 1) : end);
		} else if ((id === "up" || id === "down") && this.options.multiline) {
			if (!this.#moveRow(id === "up" ? -1 : 1)) return "ignored";
		} else if (typed && key.text) {
			this.#insert(key.text);
			this.#typing = true;
		} else return "ignored";
		return "handled";
	}

	/**
	 * The box's rows at `width`, each `width` cells wide: at most `maxRows`, scrolled to keep the
	 * caret in view. With `caret`, the cell under the caret is drawn by it; an empty box shows the
	 * placeholder in `dim`.
	 */
	render(width: number, style: { caret?: (cell: string) => string; dim: (text: string) => string }): string[] {
		const w = Math.max(2, width);
		const pad = (text: string, used: number): string => text + " ".repeat(Math.max(0, w - used));
		// One cell stays free at each row's end for a caret sitting after the last character.
		this.#rowWidth = w - 1;
		if (!this.#text) {
			this.#scroll = 0;
			const placeholder = this.#fitPlain(this.options.placeholder ?? "", w - 1);
			const head = style.caret ? style.caret(" ") : " ";
			return [pad(`${head}${style.dim(placeholder)}`, 1 + this.#plainWidth(placeholder))];
		}
		const rows = this.#layout(this.#rowWidth);
		const at = this.#rowOf(rows, this.#cursor);
		const room = Math.max(1, this.options.maxRows);
		if (at < this.#scroll) this.#scroll = at;
		if (at >= this.#scroll + room) this.#scroll = at - room + 1;
		this.#scroll = Math.max(0, Math.min(this.#scroll, Math.max(0, rows.length - room)));
		return rows.slice(this.#scroll, this.#scroll + room).map((row, i) => {
			const index = this.#scroll + i;
			const slice = this.#text.slice(row.start, row.end);
			if (!style.caret || index !== at) return pad(slice, this.#plainWidth(slice));
			const before = this.#text.slice(row.start, this.#cursor);
			const under = this.#cursor < row.end ? this.#text.slice(this.#cursor, this.#next(this.#cursor)) : "";
			const after = this.#text.slice(this.#cursor + under.length, row.end);
			const cell = under || " ";
			return pad(`${before}${style.caret(cell)}${after}`, this.#plainWidth(before) + this.#plainWidth(cell) + this.#plainWidth(after));
		});
	}

	// ── editing ─────────────────────────────────────────────────────────

	#insert(text: string): void {
		if (!text) return;
		if (!this.#typing) this.#saveUndo();
		this.#text = this.#text.slice(0, this.#cursor) + text + this.#text.slice(this.#cursor);
		this.#cursor += text.length;
	}

	#delete(from: number, to: number): void {
		if (to <= from) return;
		this.#saveUndo();
		this.#text = this.#text.slice(0, from) + this.#text.slice(to);
		this.#cursor = from;
	}

	#saveUndo(): void {
		this.#undo.push({ text: this.#text, cursor: this.#cursor });
		if (this.#undo.length > UNDO_LIMIT) this.#undo.shift();
	}

	// ── positions ───────────────────────────────────────────────────────

	#prev(offset: number): number {
		if (offset <= 0) return 0;
		let boundary = 0;
		for (const { index } of graphemes.segment(this.#text.slice(0, offset))) boundary = index;
		return boundary;
	}

	#next(offset: number): number {
		if (offset >= this.#text.length) return this.#text.length;
		const first = graphemes.segment(this.#text.slice(offset))[Symbol.iterator]().next().value;
		return offset + (first?.segment.length ?? 1);
	}

	#lineStart(offset: number): number {
		return this.#text.lastIndexOf("\n", offset - 1) + 1;
	}

	#lineEnd(offset: number): number {
		const end = this.#text.indexOf("\n", offset);
		return end < 0 ? this.#text.length : end;
	}

	#wordLeft(offset: number): number {
		let i = offset;
		while (i > 0 && isSpace(this.#text[i - 1])) i--;
		while (i > 0 && !isSpace(this.#text[i - 1])) i--;
		return i;
	}

	#wordRight(offset: number): number {
		let i = offset;
		while (i < this.#text.length && isSpace(this.#text[i])) i++;
		while (i < this.#text.length && !isSpace(this.#text[i])) i++;
		return i;
	}

	// ── layout ──────────────────────────────────────────────────────────

	#plainWidth(text: string): number {
		let cells = 0;
		for (const { segment } of graphemes.segment(text)) cells += this.width(segment);
		return cells;
	}

	#fitPlain(text: string, width: number): string {
		let out = "";
		let cells = 0;
		for (const { segment } of graphemes.segment(text)) {
			const w = this.width(segment);
			if (cells + w > width) break;
			out += segment;
			cells += w;
		}
		return out;
	}

	/** Rows of the text wrapped at `width` cells: at the last space that fits, else mid-word. */
	#layout(width: number): Row[] {
		const rows: Row[] = [];
		let lineStart = 0;
		for (const line of this.#text.split("\n")) {
			const lineEnd = lineStart + line.length;
			let start = lineStart;
			let cells = 0;
			let lastBreak = -1;
			for (const { segment, index } of graphemes.segment(line)) {
				const at = lineStart + index;
				const w = this.width(segment);
				if (cells + w > width && at > start) {
					// A one-cell space that does not fit hangs in the cell kept free at the row's end.
					const end = isSpace(segment) && w === 1 ? at + segment.length : lastBreak > start ? lastBreak : at;
					rows.push({ start, end, hard: false });
					start = end;
					cells = this.#plainWidth(this.#text.slice(start, at));
					lastBreak = -1;
					if (end > at) continue;
				}
				cells += w;
				if (isSpace(segment)) lastBreak = at + segment.length;
			}
			rows.push({ start, end: lineEnd, hard: true });
			lineStart = lineEnd + 1;
		}
		return rows;
	}

	/** The row holding `offset`; a caret at a soft wrap belongs to the row it starts. */
	#rowOf(rows: Row[], offset: number): number {
		for (let i = 0; i < rows.length; i++) {
			const row = rows[i];
			if (offset < row.end || (offset === row.end && row.hard)) return i;
		}
		return Math.max(0, rows.length - 1);
	}

	/** Move the caret one row up or down, keeping its column; false at the first or last row. */
	#moveRow(direction: -1 | 1): boolean {
		// Rows at the width the box was last drawn at (before the first draw, a guess).
		const rows = this.#layout(this.#rowWidth || 40);
		const at = this.#rowOf(rows, this.#cursor);
		const target = rows[at + direction];
		if (!target) return false;
		const row = rows[at];
		this.#goal ??= this.#plainWidth(this.#text.slice(row.start, this.#cursor));
		let offset = target.start;
		let cells = 0;
		for (const { segment } of graphemes.segment(this.#text.slice(target.start, target.end))) {
			const w = this.width(segment);
			if (cells + w > this.#goal) break;
			cells += w;
			offset += segment.length;
		}
		// A soft-wrapped row's end is the next row's start: stop before it so the caret stays on this row.
		if (!target.hard && offset >= target.end && target.end > target.start) offset = this.#prev(target.end);
		this.#cursor = offset;
		return true;
	}
}
