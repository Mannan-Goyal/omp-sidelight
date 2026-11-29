import assert from "node:assert/strict";
import { test } from "node:test";
import { repaintPeriod, resolveMotion, spinnerFrame } from "../src/spinner.ts";

test("omp's defaults: full motion, 80 ms spinner, classic shimmer", () => {
	assert.deepEqual(resolveMotion(undefined, undefined, undefined), { spinnerInterval: 80, shimmer: "classic" });
	assert.deepEqual(resolveMotion("full", undefined, "kitt"), { spinnerInterval: 80, shimmer: "kitt" });
});

test("reduced motion: 250 ms spinner and no shimmer; no motion: still spinner", () => {
	assert.deepEqual(resolveMotion("reduced", undefined, "classic"), { spinnerInterval: 250, shimmer: null });
	assert.deepEqual(resolveMotion("none", undefined, "classic"), { spinnerInterval: 0, shimmer: null });
});

test("a spinner interval the user set wins over the preset, 0 included", () => {
	assert.deepEqual(resolveMotion("none", 120, "classic"), { spinnerInterval: 120, shimmer: null });
	assert.deepEqual(resolveMotion("full", 0, "classic"), { spinnerInterval: 0, shimmer: "classic" });
});

test("shimmer set to disabled draws the message plain", () => {
	assert.equal(resolveMotion("full", undefined, "disabled").shimmer, null);
});

test("the frame follows the wall clock at the spinner's period", () => {
	assert.equal(spinnerFrame(100, 10, 0), 0);
	assert.equal(spinnerFrame(100, 10, 250), 2);
	assert.equal(spinnerFrame(100, 10, 1050), 0);
});

test("still spinners and empty frame lists show frame 0", () => {
	assert.equal(spinnerFrame(0, 10, 12_345), 0);
	assert.equal(spinnerFrame(80, 0, 1000), 0);
});

test("repaints follow the spinner, or 80 ms for a shimmer alone, or stop", () => {
	assert.equal(repaintPeriod({ spinnerInterval: 120, shimmer: "classic" }), 120);
	assert.equal(repaintPeriod({ spinnerInterval: 0, shimmer: "kitt" }), 80);
	assert.equal(repaintPeriod({ spinnerInterval: 0, shimmer: null }), 0);
});
