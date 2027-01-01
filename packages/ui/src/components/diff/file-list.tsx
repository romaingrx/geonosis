import { t } from "@lingui/core/macro";
import { FileIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import type { Folder } from "./folders";
import { LineCounts } from "./line-counts";
import { visible } from "./visible";

interface FileListProps {
	folders: ReadonlyArray<Folder>;
	/** The path of the file in view. */
	current: string | undefined;
	onOpen: (path: string) => void;
}

export function FileList({ folders, current, onOpen }: FileListProps) {
	return (
		<ul aria-label={t`Changed files`} className="flex flex-col gap-3">
			{folders.map(({ path, files }) => (
				<li key={path} className="flex flex-col">
					{path === "" ? null : (
						<span
							className={cn(
								textVariants({ size: "caption", tone: "muted" }),
								"px-2 pb-1 wrap-anywhere",
							)}
						>
							{visible(path)}
						</span>
					)}
					<ul className="flex flex-col">
						{files.map(({ name, file }) => (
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
										{visible(name)}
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
