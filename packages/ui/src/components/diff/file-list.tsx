import { t } from "@lingui/core/macro";
import { rowClass } from "../../lib/row";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { FileName } from "./file-name";
import type { Folder } from "./folders";
import { LineCounts } from "./line-counts";
import { visible } from "./visible";

export interface FileListProps {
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
									className={rowClass}
								>
									<FileName
										change={file.change}
										className="flex-1 wrap-anywhere"
									>
										{visible(name)}
									</FileName>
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
