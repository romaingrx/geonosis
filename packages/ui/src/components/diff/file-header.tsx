import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { FileName } from "./file-name";
import { LineCounts } from "./line-counts";
import type { DiffFile } from "./types";
import { visible } from "./visible";

interface FileHeaderProps {
	file: DiffFile;
	/** Leads to the same change elsewhere, for a file without lines here. */
	source: ReactNode;
}

/** The line over the code of a file. Its height is the one that the library
 *  counts with. */
export function FileHeader({ file, source }: FileHeaderProps) {
	const { path, change, added, removed, patch } = file;
	return (
		<div className={cn(textVariants(), "flex h-11 items-center gap-2 px-4")}>
			<FileName name={path} change={change} className="truncate" />
			{change.kind === "renamed" ? <OldName path={change.from} /> : null}
			<span className="flex-1" />
			{patch === null ? (
				<span
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"shrink-0",
					)}
				>
					{added + removed > 0 ? t`Too large to show` : t`No lines to show`}{" "}
					{source}
				</span>
			) : null}
			<LineCounts files={[file]} />
		</div>
	);
}

function OldName({ path }: Pick<DiffFile, "path">) {
	const old = visible(path);
	return (
		<span
			className={cn(
				textVariants({ size: "caption", tone: "muted" }),
				"min-w-0 truncate",
			)}
		>
			{t`was ${old}`}
		</span>
	);
}
