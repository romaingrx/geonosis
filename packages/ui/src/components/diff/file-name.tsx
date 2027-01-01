import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import {
	FileAddedIcon,
	FileIcon,
	FileRemovedIcon,
	FileRenamedIcon,
} from "../../icons";
import { cn } from "../../lib/utils";
import type { DiffFileChange } from "./types";

interface FileNameProps {
	change: DiffFileChange;
	children: ReactNode;
	className: string;
}

/** The name of a file, after an icon that says what happened to it. */
export function FileName({ change, children, className }: FileNameProps) {
	return (
		<>
			<ChangeIcon kind={change.kind} />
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

const ICON = "size-4 shrink-0 text-icon-muted";

function ChangeIcon({ kind }: Pick<DiffFileChange, "kind">) {
	switch (kind) {
		case "added":
			return <FileAddedIcon role="img" aria-label={t`New`} className={ICON} />;
		case "modified":
			return <FileIcon aria-hidden className={ICON} />;
		case "removed":
			return (
				<FileRemovedIcon role="img" aria-label={t`Removed`} className={ICON} />
			);
		case "renamed":
			return (
				<FileRenamedIcon role="img" aria-label={t`Renamed`} className={ICON} />
			);
	}
}
