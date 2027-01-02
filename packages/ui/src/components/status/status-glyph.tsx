import { RunningStatusIcon } from "../../icons";
import { cn } from "../../lib/utils";
import { STAGE, type StatusStage } from "./status-stages";

export type StatusGlyphProps = {
	stage: StatusStage;
	/** From 0 to 1, for an active stage that knows how far it is. */
	progress?: number;
	className?: string;
} & (
	| {
			/** The status name, which the glyph shows without text. */
			label: string;
			decorative?: never;
	  }
	| {
			/** Text next to the glyph names the status, so assistive
			 *  technology skips the glyph. */
			decorative: true;
			label?: never;
	  }
);

/** A 16 px glyph of a lifecycle stage, for a row lead or a group header. */
export function StatusGlyph({
	stage,
	label,
	decorative,
	progress,
	className,
}: StatusGlyphProps) {
	const { icon: Icon, glyph } = STAGE[stage];
	const iconClass = cn("size-4", glyph);
	return (
		<span
			role={decorative ? undefined : "img"}
			aria-label={label}
			aria-hidden={decorative}
			title={label}
			data-slot="status-glyph"
			data-stage={stage}
			className={cn("inline-flex size-4 shrink-0", className)}
		>
			{stage === "active" && progress !== undefined ? (
				<RunningStatusIcon progress={progress} className={iconClass} />
			) : (
				<Icon className={iconClass} />
			)}
		</span>
	);
}
