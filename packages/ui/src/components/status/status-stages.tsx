import {
	DoneStatusIcon,
	FailedStatusIcon,
	type IconLike,
	QueuedStatusIcon,
	RunningStatusIcon,
} from "../../icons";

/** The lifecycle stages a record status maps to. */
export const STATUS_STAGES = [
	"pending",
	"active",
	"done",
	"cancelled",
] as const;

export type StatusStage = (typeof STATUS_STAGES)[number];

function ActiveStageIcon({ className }: { className?: string }) {
	return <RunningStatusIcon progress={0.5} className={className} />;
}

/** Each stage owns one glyph and one set of colors, so the
 *  chip, the glyph and the border of a stage cannot drift apart. */
export const STAGE = {
	pending: {
		icon: QueuedStatusIcon,
		text: "text-muted-foreground",
		tint: "bg-muted",
		border: "border-border",
	},
	active: {
		icon: ActiveStageIcon,
		text: "text-foreground",
		tint: "bg-muted",
		border: "border-foreground",
	},
	done: {
		icon: DoneStatusIcon,
		text: "text-muted-foreground",
		tint: "bg-muted",
		border: "border-border",
	},
	cancelled: {
		icon: FailedStatusIcon,
		text: "text-destructive",
		tint: "bg-card",
		border: "border-destructive",
	},
} as const satisfies Record<
	StatusStage,
	{ icon: IconLike; text: string; tint: string; border: string }
>;
