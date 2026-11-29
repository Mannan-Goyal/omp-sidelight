# Changelog

## Unreleased

- Sidelight loads on omp 19.3 and needs it from now on (first ported to omp 19.2 by @weihong-xu-hpe in #7). omp 19.2 replaced its old terminal UI library (`@oh-my-pi/pi-tui` components and `@oh-my-pi/pi-tui/theme`) with a new reactive one, so the plugin failed to load with "imports `@oh-my-pi/pi-tui/theme`, which omp no longer provides". The reader now draws on omp's new UI and gets the mouse through it (omp 19.3 added mouse input for custom views). Every reader key, mouse action and feature works as before. The question box and the search field are Sidelight's own now: they keep the chat composer's default send, new-line, editing and undo keys, but not its kill ring (`Ctrl+Y`, `Alt+Y`), selection (`Shift`+arrows, `Super+A`) or page moves inside the box. Pasted text loses terminal escape codes and control characters. The answering spinner and shimmer follow omp's `tui.motion`, `tui.spinnerInterval` and `display.shimmer` settings, and links follow `tui.hyperlinks`.
- Links in the reader open: click one, or press `l` on its line (with several, pick one by number). Web and mail links go to your default browser or mail app; other kinds are not opened.
- Reference-style links (`[text][ref]` with a `[ref]: url` line on its own elsewhere in the document) render like inline links, and the definition lines no longer show. If a label is defined twice, the first definition wins. Definitions inside lists and quotes aren't collected yet.
- After scrolling with the mouse wheel, the cursor sits near the top of what's on screen, so `j` `k`, `[` `]` and `{` `}` carry on from there instead of jumping back to where the keyboard last left it. A jump from the blank line between two blocks now goes to the neighbouring block instead of the start of the document.

## 0.2.0

- The reader shows a scrollbar on the document's right edge. The thumb's size shows how much of the document fits on screen, and its position shows where you are. Unless the window is tiny, it touches the top only at the start and the bottom only at the end. It disappears when the whole document fits.

## 0.1.1

- Published to npm: `omp plugin install omp-sidelight`.
- The README works on npm too (absolute image links), with badges and a clearer pitch.
- The npm package no longer ships the demo GIFs and screenshots.

## 0.1.0

First public release of Sidelight.

- `explain` tool: the agent publishes long explanations as versioned markdown documents.
- Full-screen reader (`/read`, `ctrl+n`) with keyboard and mouse selection, outline, search, zoom and change markers.
- Side threads: ask about any passage; answers never enter the conversation. Quick asks `1`–`6`, multi-line follow-ups, threads grouped by state.
- Guided first-run tour (`/read tour`) and a full key reference (`?`).
