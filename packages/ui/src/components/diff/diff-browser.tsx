import { t } from "@lingui/core/macro";
import { type ReactNode, Suspense, useRef, useState } from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { lazyComponent } from "../../lib/lazy-component";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";
import { ChangedFiles } from "./changed-files";
import type { DiffViewHandle, RenderLine } from "./diff-view";
import { filesIn, foldersOf } from "./folders";
import type { DiffFile, DiffLayout } from "./types";

// Its library is large, so only a page with a diff fetches it.
const DiffView = lazyComponent(() =>
	import("./diff-view").then((module) => module.DiffView),
);

export interface DiffBrowserProps {
	files: ReadonlyArray<DiffFile>;
	/** False when the change has more files than these. */
	isWhole: boolean;
	/** Leads to the whole change, for all that is missing here. */
	source?: ReactNode;
	/** A phone always gets one column. */
	layout: DiffLayout;
	/** Lets a person choose a line, and shows this under it. */
	renderLine?: RenderLine | undefined;
	/** Shown over the list of the files. */
	children?: ReactNode;
}

/** The files of a change and their differences. Fills the height of its
 *  parent, and scrolls inside. */
export function DiffBrowser({
	files,
	isWhole,
	source,
	layout,
	renderLine,
	children,
}: DiffBrowserProps) {
	const isMobile = useIsMobile();
	const folders = foldersOf(files);
	const inOrder = filesIn(folders);
	const view = useRef<DiffViewHandle>(null);
	const [chosen, setCurrent] = useState<string>();
	// The chosen one can be gone.
	const { path: current } =
		inOrder.find(({ path }) => path === chosen) ?? inOrder[0] ?? {};
	return (
		<>
			{isWhole ? null : (
				<output className={cn(textVariants(), "block border-b px-4 py-2")}>
					{t`This change is too large to show here. Some files are missing.`}{" "}
					{source}
				</output>
			)}
			<div className="flex min-h-0 flex-1 flex-col md:flex-row">
				<div className="flex shrink-0 flex-col gap-3 border-b p-3 md:w-72 md:overflow-y-auto md:border-r md:border-b-0">
					{children}
					<ChangedFiles
						folders={folders}
						current={current}
						onOpen={(path) => {
							setCurrent(path);
							view.current?.scrollTo(path);
						}}
					/>
				</div>
				<div className="min-h-0 min-w-0 flex-1">
					<Suspense fallback={<Skeleton className="m-4 h-40" />}>
						<DiffView
							ref={view}
							files={inOrder}
							layout={isMobile ? "unified" : layout}
							source={source}
							renderLine={renderLine}
							onScrolled={setCurrent}
						/>
					</Suspense>
				</div>
			</div>
		</>
	);
}
