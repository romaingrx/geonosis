import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";
import { type CodeViewLineSelection, i18n as diffsI18n } from "@pierre/diffs";
import { CodeView } from "@pierre/diffs/react";
import {
	type ReactNode,
	type Ref,
	useImperativeHandle,
	useMemo,
	useRef,
} from "react";
import { useMountEffect } from "../../hooks/use-mount-effect";
import { useTheme } from "../theme";
import { fileDiff } from "./file-diff";
import { FileHeader } from "./file-header";
import { LineAnswer } from "./line-answer";
import { diffLine, type FileLine, lineName } from "./lines";
import { chosenSide, DIFF_CSS, DIFF_STYLE, DIFF_THEME } from "./theme";
import type { DiffFile, DiffLayout, DiffLine } from "./types";
import { useChosenLine } from "./use-chosen-line";
import { useSteadyLines, type View } from "./use-steady-lines";
import { visible } from "./visible";

export interface DiffViewHandle {
	scrollTo: (path: string) => void;
}

export type RenderLine = (line: DiffLine) => ReactNode;

interface DiffViewProps {
	ref: Ref<DiffViewHandle>;
	files: ReadonlyArray<DiffFile>;
	layout: DiffLayout;
	/** Leads to the same change elsewhere, if there is one. */
	source?: ReactNode;
	/** Lets a person choose a line, and shows this under it. */
	renderLine: RenderLine | undefined;
	/** Called with the path of the file at the top. */
	onScrolled: (path: string) => void;
}

/** A file counts as in view a little before its header is at the top. */
const HEADER_HEIGHT = 40;
/** The library puts the number here. */
const COUNT = "{count}";

/** Draws only the lines in view, so a large change stays fast. */
export function DiffView({
	ref,
	files,
	layout,
	source,
	renderLine,
	onScrolled,
}: DiffViewProps) {
	const { resolvedTheme } = useTheme();
	const view = useRef<View>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const { line, press, close, onKeyDown } = useChosenLine(view, files);
	useSteadyLines(view, files);
	useImperativeHandle(ref, () => ({
		scrollTo: (id) =>
			view.current?.scrollTo({ type: "item", id, align: "start" }),
	}));
	useMountEffect(() =>
		diffsI18n.set({
			locale: i18n.locale,
			messages: {
				unmodifiedLines: t`Unchanged lines: ${COUNT}`,
				noNewlineAtEndOfFile: t`No line break at the end of the file`,
			},
		}),
	);
	const plain = useMemo(
		() =>
			files.map((file) => ({
				id: file.path,
				type: "diff" as const,
				version: versionOf(file),
				fileDiff: fileDiff(file),
			})),
		[files],
	);
	const open = renderLine && line?.isOpen ? line : undefined;
	const items = useMemo(
		() =>
			plain.map((item) =>
				item.id === open?.path
					? { ...item, version: nextVersion(), annotations: [open.row.place] }
					: item,
			),
		[plain, open],
	);
	return (
		// The element with the focus is inside, and the library draws it.
		<div
			role="presentation"
			className="h-full"
			onKeyDown={(event) => {
				if (renderLine === undefined) return;
				if (event.key === "Escape" && open) {
					// Without this, the page would also go back.
					event.preventDefault();
					close();
					scroller.current?.focus({ preventScroll: true });
				} else if (event.target === scroller.current) {
					onKeyDown(event);
				}
			}}
		>
			{renderLine && <LineReader line={line} />}
			<CodeView
				ref={view}
				containerRef={(element) => {
					scroller.current = element;
					if (element) takeKeys(element, renderLine !== undefined);
				}}
				items={items}
				selectedLines={line ? selectionOf(line) : null}
				style={{ ...DIFF_STYLE, ...(line && chosenSide(line.row.place.side)) }}
				className="h-full overflow-auto"
				renderCustomHeader={({ id }) => {
					const file = files.find(({ path }) => path === id);
					return file ? <FileHeader file={file} source={source} /> : null;
				}}
				renderAnnotation={(...[place]) => {
					// The library has not made room for a new line yet.
					if (place !== open?.row.place || !renderLine) return null;
					const shown = diffLine(open);
					const name = lineName(shown);
					return (
						<LineAnswer
							key={`${open.path} ${name}`}
							label={name}
							onShown={(answer) => {
								// A person can be writing elsewhere when it scrolls into view.
								if (document.activeElement === scroller.current) {
									answer?.focus({ preventScroll: true });
									answer?.scrollIntoView({ block: "nearest" });
								}
							}}
						>
							{renderLine(shown)}
						</LineAnswer>
					);
				}}
				onScroll={(top, viewer) => {
					const first = files.findLast(({ path }) => {
						const start = viewer.getTopForItem(path);
						return start !== undefined && start <= top + HEADER_HEIGHT;
					});
					if (first) onScrolled(first.path);
				}}
				options={{
					theme: { light: DIFF_THEME, dark: DIFF_THEME },
					themeType: resolvedTheme,
					unsafeCSS: DIFF_CSS,
					diffStyle: layout,
					diffIndicators: "bars",
					lineDiffType: "word",
					hunkSeparators: "line-info-basic",
					overflow: "wrap",
					stickyHeaders: true,
					...(renderLine && {
						lineHoverHighlight: "both",
						onLineClick: (clicked, { item }) => {
							if (clicked.type !== "diff-line" || isTextSelected()) return;
							const { annotationSide: side, lineNumber } = clicked;
							press(item.id, { side, lineNumber });
						},
					}),
				}}
			/>
		</div>
	);
}

/** Says the line that the keys reached. */
function LineReader({ line }: { line: FileLine | undefined }) {
	return (
		<output className="sr-only">
			{line &&
				`${lineName(diffLine(line))}, ${line.path}: ${visible(line.row.text.slice(1))}`}
		</output>
	);
}

const versions = new WeakMap<DiffFile, number>();
let newest = 0;

/** The library draws a file again only when this changes. */
function versionOf(file: DiffFile): number {
	const known = versions.get(file);
	if (known !== undefined) return known;
	const version = nextVersion();
	versions.set(file, version);
	return version;
}

function nextVersion(): number {
	newest += 1;
	return newest;
}

/** The keys only reach an element that takes the focus. */
function takeKeys(scroller: HTMLDivElement, isInteractive: boolean) {
	scroller.tabIndex = 0;
	// A screen reader gives the keys only to such an element.
	scroller.role = isInteractive ? "application" : "region";
	scroller.ariaLabel = isInteractive
		? t`Differences. The arrow keys choose a line, and Enter opens it.`
		: t`Differences`;
}

function selectionOf({
	path,
	row: { place },
}: FileLine): CodeViewLineSelection {
	const { side, lineNumber } = place;
	return {
		id: path,
		range: { start: lineNumber, side, end: lineNumber, endSide: side },
	};
}

/** The click that ends a selection of text chooses no line. */
const isTextSelected = () => window.getSelection()?.type === "Range";
