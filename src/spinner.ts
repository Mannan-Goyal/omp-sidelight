/**
 * How omp animates its working indicator, from its settings: `tui.motion` picks a preset (full,
 * reduced, none), `tui.spinnerInterval` overrides the preset's spinner period when set (0 keeps
 * spinners still), and `display.shimmer` picks the shimmer, which runs only under full motion.
 */
export type ShimmerMode = "classic" | "kitt";

export interface Motion {
	/** Milliseconds between spinner frames; 0 when spinners stay still. */
	spinnerInterval: number;
	/** The working message's shimmer, or null when it is drawn plain. */
	shimmer: ShimmerMode | null;
}

/** omp's `tui.motion` presets: the spinner period an unset `tui.spinnerInterval` takes, and whether shimmer runs. */
const PRESETS: Readonly<Record<string, { spinnerInterval: number; effects: boolean }>> = {
	full: { spinnerInterval: 80, effects: true },
	reduced: { spinnerInterval: 250, effects: false },
	none: { spinnerInterval: 0, effects: false },
};

/** The motion the three settings give; unknown or unset values take omp's defaults (full, classic). */
export function resolveMotion(mode: unknown, spinnerInterval: unknown, shimmer: unknown): Motion {
	const preset = PRESETS[typeof mode === "string" ? mode : "full"] ?? PRESETS.full;
	const interval = typeof spinnerInterval === "number" && spinnerInterval >= 0 ? spinnerInterval : preset.spinnerInterval;
	const style = shimmer === "kitt" || shimmer === "disabled" ? shimmer : "classic";
	return { spinnerInterval: interval, shimmer: preset.effects && style !== "disabled" ? style : null };
}

/** Index of the spinner glyph to draw at `now`, in step with omp's own spinners; 0 when spinners are still. */
export function spinnerFrame(interval: number, frameCount: number, now: number = Date.now()): number {
	if (frameCount <= 0 || interval <= 0) return 0;
	return Math.floor(now / interval) % frameCount;
}

/** How often the reader repaints while an answer streams: the spinner's period, or 80 ms for a shimmer alone; 0 for none. */
export function repaintPeriod(motion: Motion): number {
	if (motion.spinnerInterval > 0) return motion.spinnerInterval;
	return motion.shimmer ? 80 : 0;
}
