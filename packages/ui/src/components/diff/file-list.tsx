import { t } from "@lingui/core/macro";
import { FileIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { LineCounts } from "./line-counts";
import type { DiffFile } from "./types";

interface FileListProps {
	files: ReadonlyArray<DiffFile>;
	/** The path of the file in view. */
	current: string | undefined;
	onOpen: (path: string) => void;
}

/** The files of a change under their folders. */
export function FileList({ files, current, onOpen }: FileListProps) {
	const folders = [...new Set(files.map(({ path }) => split(path).folder))];
	return (
		<ul aria-label={t`Changed files`} className="flex flex-col gap-3">
			{folders.map((folder) => (
				<li key={folder} className="flex flex-col">
					{folder === "" ? null : (
						<span
							className={cn(
								textVariants({ size: "caption", tone: "muted" }),
								"px-2 pb-1 wrap-anywhere",
							)}
						>
							{folder}
						</span>
					)}
					<ul className="flex flex-col">
						{files
							.filter(({ path }) => split(path).folder === folder)
							.map((file) => (
								<li key={file.path}>
									<button
										type="button"
										aria-current={file.path === current ? "true" : undefined}
										onClick={() => onOpen(file.path)}
										className={cn(
											textVariants(),
											"flex min-h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current]:bg-accent pointer-coarse:min-h-11",
										)}
									>
										<FileIcon
											aria-hidden
											className="size-4 shrink-0 text-icon-muted"
										/>
										<span
											className={cn(
												"min-w-0 flex-1 wrap-anywhere",
												file.change.kind === "removed" && "line-through",
											)}
										>
											{split(file.path).name}
										</span>
										<LineCounts files={[file]} />
									</button>
								</li>
							))}
					</ul>
				</li>
			))}
		</ul>
	);
}

function split(path: string) {
	const end = path.lastIndexOf("/");
	return { folder: path.slice(0, Math.max(end, 0)), name: path.slice(end + 1) };
}
