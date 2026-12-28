import { t } from "@lingui/core/macro";
import { AlertIcon, CheckIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Infotip } from "../infotip";
import type { AutosaveStatus } from "./use-autosave";

interface SaveStatusProps {
	status: AutosaveStatus;
	/** Why the last save failed. The status shows it on hover or tap. */
	reason?: string;
	className?: string;
}

/** A short line that tells where the last change of an autosaved value is. */
export function SaveStatus({ status, reason, className }: SaveStatusProps) {
	const failed = status === "failed";
	const label = {
		saved: t`Saved`,
		unsaved: t`Unsaved changes`,
		saving: t`Saving…`,
		failed: t`Not saved`,
	}[status];
	const line = (
		<>
			{status === "saved" && <CheckIcon aria-hidden className="size-3.5" />}
			{failed && <AlertIcon aria-hidden className="size-3.5" />}
			{label}
		</>
	);
	// The live region stays mounted: a screen reader announces only a change
	// inside a region that it knows.
	return (
		<output
			aria-live="polite"
			data-slot="save-status"
			data-status={status}
			className={cn(
				textVariants({ size: "caption", tone: "muted" }),
				"inline-flex items-center gap-1",
				failed && "text-destructive",
				className,
			)}
		>
			{failed && reason !== undefined ? (
				<Infotip content={reason} className="items-center gap-1">
					{line}
				</Infotip>
			) : (
				line
			)}
		</output>
	);
}
