import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";
import { i18n as diffsI18n } from "@pierre/diffs";
import { CodeView, type CodeViewHandle } from "@pierre/diffs/react";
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
import { DIFF_STYLE, DIFF_THEME } from "./theme";
import type { DiffFile, DiffLayout } from "./types";
import { useSteadyLines } from "./use-steady-lines";

export interface DiffViewHandle {
	scrollTo: (path: string) => void;
}

interface DiffViewProps {
	ref: Ref<DiffViewHandle>;
	files: ReadonlyArray<DiffFile>;
	layout: DiffLayout;
	/** Leads to the same change elsewhere, if there is one. */
	source?: ReactNode;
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
	onScrolled,
}: DiffViewProps) {
	const { resolvedTheme } = useTheme();
	const view = useRef<CodeViewHandle<undefined, undefined>>(null);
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
	const items = useMemo(
		() =>
			files.map((file) => ({
				id: file.path,
				type: "diff" as const,
				version: versionOf(file),
				fileDiff: fileDiff(file),
			})),
		[files],
	);
	return (
		<CodeView
			ref={view}
			containerRef={takeKeys}
			items={items}
			style={DIFF_STYLE}
			className="h-full overflow-auto"
			renderCustomHeader={({ id }) => {
				const file = files.find(({ path }) => path === id);
				return file ? <FileHeader file={file} source={source} /> : null;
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
				diffStyle: layout,
				diffIndicators: "bars",
				lineDiffType: "word",
				hunkSeparators: "line-info-basic",
				overflow: "wrap",
				stickyHeaders: true,
			}}
		/>
	);
}

const versions = new WeakMap<DiffFile, number>();
let newest = 0;

/** The library draws a file again only when this changes. */
function versionOf(file: DiffFile): number {
	const known = versions.get(file);
	if (known !== undefined) return known;
	newest += 1;
	versions.set(file, newest);
	return newest;
}

/** The keys that scroll only reach an element that takes the focus. */
function takeKeys(scroller: HTMLDivElement | null) {
	if (scroller === null) return;
	scroller.tabIndex = 0;
	scroller.role = "region";
	scroller.ariaLabel = t`Differences`;
}
