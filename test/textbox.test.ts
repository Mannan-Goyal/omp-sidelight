import assert from "node:assert/strict";
import { test } from "node:test";
import { type Key, TextBox } from "../src/textbox.ts";

const width = (grapheme: string): number => (/[\u4e00-\u9fff]/.test(grapheme) ? 2 : 1);
const plain = { dim: (text: string) => text };
const caret = { ...plain, caret: (cell: string) => `[${cell}]` };

function box(multiline = true, maxRows = 8): TextBox {
	return new TextBox(width, { multiline, maxRows, placeholder: "Ask…" });
}

function type(target: TextBox, text: string): void {
	for (const ch of text) target.key({ id: ch === " " ? "space" : ch, text: ch });
}

function press(target: TextBox, ...ids: string[]): string[] {
	return ids.map(id => target.key({ id } satisfies Key));
}

test("printable keys type; Enter submits without changing the text", () => {
	const b = box();
	type(b, "why so?");
	assert.equal(b.text, "why so?");
	assert.deepEqual(press(b, "enter"), ["submit"]);
	assert.equal(b.text, "why so?");
});

test("Shift+Enter, Alt+Enter, Ctrl+Enter and Ctrl+J start a new line; a one-line box leaves them", () => {
	const b = box();
	type(b, "a");
	press(b, "shift+enter");
	type(b, "b");
	press(b, "alt+enter", "ctrl+enter", "ctrl+j");
	assert.equal(b.text, "a\nb\n\n\n");
	const search = box(false, 1);
	type(search, "x");
	assert.deepEqual(press(search, "shift+enter"), ["ignored"]);
	assert.equal(search.text, "x");
});

test("Ctrl and Alt chords never type their letter; Esc, Tab and PgUp are left to the owner", () => {
	const b = box();
	assert.equal(b.key({ id: "ctrl+x" }), "ignored");
	assert.equal(b.key({ id: "alt+x" }), "ignored");
	assert.deepEqual(press(b, "escape", "tab", "pageUp"), ["ignored", "ignored", "ignored"]);
	assert.equal(b.text, "");
});

test("caret moves and deletes by grapheme, word and line", () => {
	const b = box();
	b.setText("one two three");
	press(b, "backspace");
	assert.equal(b.text, "one two thre");
	press(b, "ctrl+w");
	assert.equal(b.text, "one two ");
	press(b, "home");
	press(b, "alt+d");
	assert.equal(b.text, " two ");
	press(b, "end", "alt+left");
	type(b, "X");
	assert.equal(b.text, " Xtwo ");
	press(b, "ctrl+k");
	assert.equal(b.text, " X");
	press(b, "ctrl+u");
	assert.equal(b.text, "");
});

test("Ctrl+U at a line's start joins it to the line above; Delete removes forward", () => {
	const b = box();
	b.setText("ab\ncd");
	press(b, "home", "ctrl+u");
	assert.equal(b.text, "abcd");
	press(b, "left", "delete");
	assert.equal(b.text, "acd");
});

test("an emoji is one step for the caret", () => {
	const b = box();
	b.setText("a👍🏽b");
	press(b, "left", "left", "backspace");
	assert.equal(b.text, "👍🏽b");
});

test("rows wrap after the last space that fits and pad to the width", () => {
	const b = box();
	b.setText("hello there world");
	const rows = b.render(12, plain);
	assert.deepEqual(rows, ["hello there ", "world       "]);
});

test("the caret cell is drawn by the caret style, after the text at its end", () => {
	const b = box();
	b.setText("hi");
	assert.deepEqual(b.render(6, caret), ["hi[ ]   "]);
	press(b, "left");
	assert.deepEqual(b.render(6, caret), ["h[i]    "]);
});

test("an empty box shows the placeholder", () => {
	assert.deepEqual(box().render(8, caret), ["[ ]Ask…   "]);
	assert.deepEqual(box().render(8, plain), [" Ask…   "]);
});

test("up and down move between rows keeping the column", () => {
	const b = box();
	b.setText("abcdef\nxy");
	b.render(10, plain);
	press(b, "up");
	type(b, "Q");
	assert.equal(b.text, "abQcdef\nxy");
	press(b, "down");
	type(b, "Z");
	assert.equal(b.text, "abQcdef\nxyZ");
	assert.deepEqual(press(b, "down"), ["ignored"]);
	press(b, "up", "up");
	assert.deepEqual(press(b, "up"), ["ignored"]);
});

test("on a soft-wrapped row, down lands on the next row, not past it", () => {
	const b = box();
	b.setText("aaaa bbbb cc");
	b.render(6, plain);
	press(b, "home");
	press(b, "down");
	type(b, "X");
	assert.equal(b.text, "aaaa Xbbbb cc");
});

test("a tall text shows maxRows rows, scrolled to the caret", () => {
	const b = box(true, 2);
	b.setText("1\n2\n3\n4");
	assert.deepEqual(b.render(4, plain), ["3   ", "4   "]);
	press(b, "up", "up", "up");
	assert.deepEqual(b.render(4, plain), ["1   ", "2   "]);
});

test("wide characters count two cells", () => {
	const b = box();
	b.setText("字字字");
	assert.deepEqual(b.render(5, plain), ["字字 ", "字   "]);
});

test("paste keeps newlines in the question box and joins them in a one-line box", () => {
	const b = box();
	b.paste("a\r\nb");
	assert.equal(b.text, "a\nb");
	const search = box(false, 1);
	search.paste("a\nb");
	assert.equal(search.text, "a b");
});

test("pasted escape sequences and control characters are dropped, tabs become spaces", () => {
	const b = box();
	b.paste("\x1b[31mred\x1b[0m\x07\tend");
	assert.equal(b.text.startsWith("red"), true);
	assert.equal(/[\x00-\x09\x0b-\x1f]/.test(b.text), false);
	assert.match(b.text, /^red +end$/);
});

test("charset, keypad and 8-bit escapes leave nothing behind", () => {
	const b = box();
	b.paste("a\x1b(B\x1b[mb\x1b=c\x1b7d\u009b31me\u009cf");
	assert.equal(b.text, "abcdef");
});

test("Ctrl+- and Ctrl+_ undo: a run of typing is one step, each delete and paste another", () => {
	const b = box();
	type(b, "one");
	b.key({ id: "space", text: " " });
	type(b, "two");
	b.paste(" three");
	press(b, "backspace");
	assert.equal(b.text, "one two thre");
	press(b, "ctrl+-");
	assert.equal(b.text, "one two three");
	press(b, "ctrl+_");
	assert.equal(b.text, "one two");
	press(b, "left", "ctrl+-");
	assert.equal(b.text, "");
	assert.deepEqual(press(b, "ctrl+-"), ["handled"]);
});

test("a blank wider than one cell wraps to the next row instead of overflowing", () => {
	const wide = new TextBox(g => (g === "\u3000" ? 2 : 1), { multiline: true, maxRows: 4 });
	wide.setText("abcd\u3000ef");
	const rows = wide.render(6, plain);
	assert.deepEqual(rows, ["abcd  ", "\u3000ef  "]);
});
