/**
 * Unicode Braille Spinners
 *
 * Ported from https://github.com/gunnargray-dev/unicode-animations
 *
 * Each braille character is a 2-column × 4-row dot grid (U+2800 block).
 * Generators compose those characters into multi-character animated frames.
 *
 * Add new animation types by exporting a new `BrailleAnimation` constant
 * and registering it in `brailleAnimations`. The `Spinner` component accepts
 * any `BrailleAnimation` so you can swap them without touching the component.
 */

export interface BrailleAnimation {
	readonly frames: readonly string[];
	/** Recommended frame interval in milliseconds. */
	readonly interval: number;
}

/**
 * Dot bit positions within a braille codepoint (base U+2800).
 *
 * Layout per braille character:
 *   Row 0:  dot1 (0x01)  dot4 (0x08)
 *   Row 1:  dot2 (0x02)  dot5 (0x10)
 *   Row 2:  dot3 (0x04)  dot6 (0x20)
 *   Row 3:  dot7 (0x40)  dot8 (0x80)
 */
const BRAILLE_DOT_MAP: [number, number][] = [
	// row 0
	[0x01, 0x08],
	// row 1
	[0x02, 0x10],
	// row 2
	[0x04, 0x20],
	// row 3
	[0x40, 0x80],
];

/** Create an empty H×W boolean grid (all false). */
function makeGrid(rows: number, cols: number): boolean[][] {
	if (rows <= 0 || cols <= 0) return [];
	return Array.from({ length: rows }, () =>
		Array.from({ length: cols }, () => false),
	);
}

/**
 * Convert a 2D boolean grid into a braille string.
 * `grid[row][col] === true` means the dot is raised.
 * Width must be even (two dot-columns per braille character).
 */
function gridToBraille(grid: boolean[][]): string {
	const rows = grid.length;
	const cols = grid[0]?.length ?? 0;
	const charCount = Math.ceil(cols / 2);
	let result = "";
	for (let c = 0; c < charCount; c++) {
		let code = 0x2800;
		for (let r = 0; r < 4 && r < rows; r++) {
			for (let d = 0; d < 2; d++) {
				const col = c * 2 + d;
				const bit = BRAILLE_DOT_MAP[r]?.[d];
				if (col < cols && grid[r]?.[col] && bit !== undefined) {
					code |= bit;
				}
			}
		}
		result += String.fromCodePoint(code);
	}
	return result;
}

/**
 * Wave: two sinusoidal strands offset by π scroll horizontally.
 * Produces 16 frames, each 4 braille characters wide (8-col grid).
 */
function genWave(): string[] {
	const H = 4,
		W = 8,
		frames: string[] = [],
		totalFrames = 16;
	for (let f = 0; f < totalFrames; f++) {
		const g = makeGrid(H, W);
		for (let c = 0; c < W; c++) {
			const phase = (f + c) * (Math.PI / 4);
			const y1 = Math.round(((Math.sin(phase) + 1) / 2) * (H - 1));
			const y2 = Math.round(((Math.sin(phase + Math.PI) + 1) / 2) * (H - 1));
			const row1 = g[y1];
			if (row1) row1[c] = true;
			const row2 = g[y2];
			if (row2) row2[c] = true;
		}
		frames.push(gridToBraille(g));
	}
	return frames;
}

/** Braille dot rotation (classic single-char spinner). */
const brailleFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

function genScan(): string[] {
	const H = 4,
		W = 8,
		frames: string[] = [];
	for (let pos = -1; pos < W + 1; pos++) {
		const g = makeGrid(H, W);
		for (let r = 0; r < H; r++) {
			const row = g[r];
			if (!row) continue;
			for (let c = 0; c < W; c++) {
				if (c === pos || c === pos - 1) row[c] = true;
			}
		}
		frames.push(gridToBraille(g));
	}
	return frames;
}

function genPulse(): string[] {
	const H = 4,
		W = 6,
		frames: string[] = [];
	const cx = W / 2 - 0.5,
		cy = H / 2 - 0.5;
	for (const r of [0.5, 1.2, 2, 3, 3.5]) {
		const g = makeGrid(H, W);
		for (let row = 0; row < H; row++) {
			const gridRow = g[row];
			if (!gridRow) continue;
			for (let col = 0; col < W; col++) {
				const dist = Math.sqrt((col - cx) ** 2 + (row - cy) ** 2);
				if (Math.abs(dist - r) < 0.9) gridRow[col] = true;
			}
		}
		frames.push(gridToBraille(g));
	}
	return frames;
}

/**
 * All available animations. Import and pass any value to `<Spinner animation={…} />`.
 *
 * To add a new one: add a generator function above and a new key here.
 */
export const brailleAnimations = {
	wave: { frames: genWave(), interval: 80 },
	braille: { frames: brailleFrames, interval: 80 },
	scan: { frames: genScan(), interval: 70 },
	pulse: { frames: genPulse(), interval: 180 },
} as const satisfies Record<string, BrailleAnimation>;

export type BrailleAnimationName = keyof typeof brailleAnimations;
