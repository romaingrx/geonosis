import { plural } from "@lingui/core/macro";
import { useState } from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import { FileList, type FileListProps } from "./file-list";
import { filesIn } from "./folders";
import { LineCounts } from "./line-counts";

const SUMMARY = cn(
	textVariants({ size: "caption", tone: "muted" }),
	"flex items-center gap-2 px-2",
);

/** The list of the files under its summary. A phone shows it on request. */
export function ChangedFiles({ folders, current, onOpen }: FileListProps) {
	const isMobile = useIsMobile();
	const [isOpen, setIsOpen] = useState(false);
	if (!isMobile) {
		return (
			<>
				<div className={SUMMARY}>
					<Summary folders={folders} />
				</div>
				<FileList folders={folders} current={current} onOpen={onOpen} />
			</>
		);
	}
	return (
		<Collapsible open={isOpen} onOpenChange={setIsOpen}>
			<CollapsibleTrigger className={cn(SUMMARY, "min-h-11 w-full")}>
				<Summary folders={folders} />
				<CollapsibleChevron />
			</CollapsibleTrigger>
			<CollapsibleContent className="max-h-[50dvh] overflow-y-auto">
				<FileList
					folders={folders}
					current={current}
					onOpen={(path) => {
						setIsOpen(false);
						onOpen(path);
					}}
				/>
			</CollapsibleContent>
		</Collapsible>
	);
}

function Summary({ folders }: Pick<FileListProps, "folders">) {
	const files = filesIn(folders);
	return (
		<>
			<span className="flex-1 text-left">
				{plural(files.length, { one: "# file", other: "# files" })}
			</span>
			<LineCounts files={files} />
		</>
	);
}
