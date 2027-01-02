import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { FileName } from "./file-name";
import { splitPath } from "./folders";
import { LineCounts } from "./line-counts";
import type { DiffFile } from "./types";
import { visible } from "./visible";

interface FileHeaderProps {
	file: DiffFile;
	/** Leads to the same change elsewhere, for a file without lines here. */
	source?: ReactNode;
}

/** The line over the code of a file. Its height is the one that the library
 *  counts with. */
export function FileHeader({ file, source }: FileHeaderProps) {
	const { path, change, added, removed, patch } = file;
	const [folder, name] = splitPath(path);
	return (
		<div className={cn(textVariants(), "flex h-11 items-center gap-2 px-4")}>
			<FileName change={change} className="flex">
				{/* On a narrow screen the folder gives way first. */}
				<span className="min-w-0 truncate text-muted-foreground">
					{visible(folder)}
				</span>
				<span className="max-w-full shrink-0 truncate">{visible(name)}</span>
			</FileName>
			{change.kind === "renamed" ? <OldName path={change.from} /> : null}
			<span className="flex-1" />
			{patch === null ? (
				<MissingNote isLarge={added + removed > 0} source={source} />
			) : (
				<LineCounts files={[file]} />
			)}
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

/** A phone has no room for the link, which the page then shows elsewhere. */
function MissingNote({
	isLarge,
	source,
}: Pick<FileHeaderProps, "source"> & { isLarge: boolean }) {
	return (
		<span
			className={cn(
				textVariants({ size: "caption", tone: "muted" }),
				"shrink-0",
			)}
		>
			{isLarge ? t`Too large to show` : t`No lines to show`}{" "}
			<span className="max-md:hidden">{source}</span>
		</span>
	);
}
