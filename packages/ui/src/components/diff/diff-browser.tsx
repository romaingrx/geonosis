import { plural } from "@lingui/core/macro";
import { type ReactNode, Suspense, useRef, useState } from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { lazyComponent } from "../../lib/lazy-component";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { Skeleton } from "../../ui/skeleton";
import { CollapsibleChevron } from "../collapsible-chevron";
import type { DiffViewHandle } from "./diff-view";
import { FileList } from "./file-list";
import { foldersOf } from "./folders";
import { LineCounts } from "./line-counts";
import type { DiffFile, DiffLayout } from "./types";

// Its library is large, so only a page with a diff fetches it.
const DiffView = lazyComponent(() =>
	import("./diff-view").then((module) => module.DiffView),
);

export interface DiffBrowserProps {
	files: ReadonlyArray<DiffFile>;
	/** A phone always gets one column. */
	layout: DiffLayout;
	/** What to say about a file without a patch. */
	renderMissing: (file: DiffFile) => ReactNode;
	/** Shown over the list of the files. */
	children?: ReactNode;
}

/** The files of a change and their differences. Fills the height of its
 *  parent, and scrolls inside. */
export function DiffBrowser({
	files,
	layout,
	renderMissing,
	children,
}: DiffBrowserProps) {
	const isMobile = useIsMobile();
	const folders = foldersOf(files);
	const inOrder = folders.flatMap((folder) =>
		folder.files.map(({ file }) => file),
	);
	const view = useRef<DiffViewHandle>(null);
	const [current, setCurrent] = useState(inOrder[0]?.path);
	const [isListOpen, setIsListOpen] = useState(false);
	const list = (
		<FileList
			folders={folders}
			current={current}
			onOpen={(path) => {
				setIsListOpen(false);
				setCurrent(path);
				view.current?.scrollTo(path);
			}}
		/>
	);
	const summary = (
		<>
			<span className="flex-1 text-left">
				{plural(files.length, { one: "# file", other: "# files" })}
			</span>
			<LineCounts files={files} />
		</>
	);
	const row = cn(
		textVariants({ size: "caption", tone: "muted" }),
		"flex items-center gap-2 px-2",
	);
	return (
		<div className="flex min-h-0 flex-1 flex-col md:flex-row">
			<div className="flex shrink-0 flex-col gap-3 border-b p-3 md:w-72 md:overflow-y-auto md:border-r md:border-b-0">
				{children}
				{isMobile ? (
					<Collapsible open={isListOpen} onOpenChange={setIsListOpen}>
						<CollapsibleTrigger className={cn(row, "min-h-11 w-full")}>
							{summary}
							<CollapsibleChevron />
						</CollapsibleTrigger>
						<CollapsibleContent className="max-h-[50dvh] overflow-y-auto">
							{list}
						</CollapsibleContent>
					</Collapsible>
				) : (
					<>
						<div className={row}>{summary}</div>
						{list}
					</>
				)}
			</div>
			<div className="min-h-0 min-w-0 flex-1">
				<Suspense fallback={<Skeleton className="m-4 h-40" />}>
					<DiffView
						ref={view}
						files={inOrder}
						layout={isMobile ? "unified" : layout}
						renderMissing={renderMissing}
						onScrolled={setCurrent}
					/>
				</Suspense>
			</div>
		</div>
	);
}
