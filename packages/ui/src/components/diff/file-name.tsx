import { FileIcon } from "../../icons";
import { cn } from "../../lib/utils";
import type { DiffFileChange } from "./types";
import { visible } from "./visible";

interface FileNameProps {
	/** The path, or the part of it that its place does not show. */
	name: string;
	change: DiffFileChange;
	className: string;
}

export function FileName({ name, change, className }: FileNameProps) {
	return (
		<>
			<FileIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
			<span
				className={cn(
					"min-w-0",
					change.kind === "removed" && "line-through",
					className,
				)}
			>
				{visible(name)}
			</span>
		</>
	);
}
