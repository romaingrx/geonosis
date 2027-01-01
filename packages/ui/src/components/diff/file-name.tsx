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

function ChangeIcon({ kind }: Pick<DiffFileChange, "kind">) {
	switch (kind) {
		case "added":
			return <LabeledIcon icon={FileAddedIcon} label={t`New`} />;
		case "modified":
			return <LabeledIcon icon={FileIcon} />;
		case "removed":
			return <LabeledIcon icon={FileRemovedIcon} label={t`Removed`} />;
		case "renamed":
			return <LabeledIcon icon={FileRenamedIcon} label={t`Renamed`} />;
	}
}

function LabeledIcon({
	icon: Icon,
	label,
}: {
	icon: typeof FileIcon;
	label?: string;
}) {
	return (
		<>
			<Icon aria-hidden className="size-4 shrink-0 text-icon-muted" />
			{label === undefined ? null : <span className="sr-only">{label}</span>}
		</>
	);
}
