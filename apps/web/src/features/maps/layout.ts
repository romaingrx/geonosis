import {
	type EdgeLabel,
	Graph,
	type GraphLabel,
	layout,
	type NodeLabel,
	type Point,
} from "@dagrejs/dagre";
import type { Box, Drawing, Line } from "./drawing";

export type { Point };

export const BOX = { width: 144, height: 48 } as const;

export interface PlacedBox extends Box {
	left: number;
	top: number;
}

export interface PlacedLine extends Line {
	/** From the edge of one box to the edge of the other. */
	points: ReadonlyArray<Point>;
}

export interface PlacedDrawing {
	width: number;
	height: number;
	boxes: ReadonlyArray<PlacedBox>;
	lines: ReadonlyArray<PlacedLine>;
}

/** Gives everything a place. Only this function knows the library that does it. */
export function layoutDrawing({ boxes, lines }: Drawing): PlacedDrawing {
	const graph = new Graph<GraphLabel, NodeLabel, EdgeLabel>();
	graph.setGraph({ nodesep: 28, ranksep: 44, marginx: 20, marginy: 20 });
	for (const { id } of boxes) graph.setNode(id, { ...BOX });
	for (const { from, to } of lines) graph.setEdge(from, to, {});
	layout(graph);
	const { width = 0, height = 0 } = graph.graph();
	return {
		width,
		height,
		boxes: boxes.map((box) => {
			const { x = 0, y = 0 } = graph.node(box.id);
			return { ...box, left: x - BOX.width / 2, top: y - BOX.height / 2 };
		}),
		lines: lines.map((line) => ({
			...line,
			points: graph.edge(line.from, line.to).points ?? [],
		})),
	};
}
