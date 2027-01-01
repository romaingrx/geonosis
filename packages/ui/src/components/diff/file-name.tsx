import type { ReactNode } from "react";
import { FileIcon } from "../../icons";
import { cn } from "../../lib/utils";
import type { DiffFileChange } from "./types";

interface FileNameProps {
	change: DiffFileChange;
	children: ReactNode;
	className: string;
}

/** The icon of a file and its name, which a removed file has struck out. */
export function FileName({ change, children, className }: FileNameProps) {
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
				{children}
			</span>
		</>
	);
}
