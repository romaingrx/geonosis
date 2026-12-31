import { cn } from "@geonosis/ui/lib/utils";
import type { Mark } from "./drawing";
import type { PlacedDrawing, PlacedLine, Point } from "./layout";

const STROKE: Record<Mark, string> = {
	same: "stroke-icon-muted",
	added: "stroke-primary",
	removed: "stroke-icon-muted",
};

const DOTTED = "1 4";
const DASHED = "5 4";

function dashes({ kind, mark }: PlacedLine): string | undefined {
	if (mark === "removed") return DASHED;
	return kind === "calls" ? DOTTED : undefined;
}

const at = ({ x, y }: Point) => `${x},${y}`;

/** Goes through the middle between each two points, and bends at the points. */
function curve(points: ReadonlyArray<Point>): string {
	const [first, ...rest] = points;
	const last = rest.pop();
	if (first === undefined || last === undefined) return "";
	const bends = rest.map((point, index) => {
		const next = rest[index + 1] ?? last;
		const middle = { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 };
		return `Q${at(point)} ${at(middle)}`;
	});
	return [`M${at(first)}`, ...bends, `L${at(last)}`].join(" ");
}

/** The lines under the boxes. Something else on the page says the same in words. */
export function MapLines({ width, height, lines }: PlacedDrawing) {
	return (
		<svg
			aria-hidden
			width={width}
			height={height}
			className="absolute inset-0 fill-none"
		>
			{lines.map((line) => (
				<MapLine key={`${line.from} ${line.to}`} line={line} />
			))}
		</svg>
	);
}

function MapLine({ line }: { line: PlacedLine }) {
	const { points, mark } = line;
	const end = points.at(-1);
	const before = points.at(-2);
	const middle = points[Math.floor(points.length / 2)];
	if (!end || !before || !middle) return null;
	const angle = Math.atan2(end.y - before.y, end.x - before.x);
	return (
		<g
			className={cn(STROKE[mark])}
			strokeWidth={mark === "added" ? 1.75 : 1.25}
		>
			<path
				d={curve(points)}
				strokeDasharray={dashes(line)}
				strokeLinecap="round"
			/>
			<path
				d="M-6,-4 L0,0 L-6,4"
				transform={`translate(${at(end)}) rotate(${(angle * 180) / Math.PI})`}
			/>
			{mark === "removed" ? (
				<path
					d="M-4,-4 L4,4 M-4,4 L4,-4"
					transform={`translate(${at(middle)})`}
					className="stroke-foreground"
				/>
			) : null}
		</g>
	);
}
