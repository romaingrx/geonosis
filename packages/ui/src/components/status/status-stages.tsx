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
	"ended",
	"cancelled",
] as const;

export type StatusStage = (typeof STATUS_STAGES)[number];

function ActiveStageIcon({ className }: { className?: string }) {
	return <RunningStatusIcon progress={0.5} className={className} />;
}

/** Each stage owns one glyph and one set of colors, so the chip, the glyph
 *  and the border of a stage cannot drift apart. `glyph` is not for words,
 *  which need more contrast. */
export const STAGE = {
	pending: {
		icon: QueuedStatusIcon,
		glyph: "text-muted-foreground",
		text: "text-muted-foreground",
		tint: "bg-muted",
		border: "border-border",
	},
	active: {
		icon: ActiveStageIcon,
		glyph: "text-attention",
		text: "text-foreground",
		tint: "bg-muted",
		border: "border-foreground",
	},
	done: {
		icon: DoneStatusIcon,
		glyph: "text-positive",
		text: "text-muted-foreground",
		tint: "bg-muted",
		border: "border-border",
	},
	/** Over, without a word on how it went. */
	ended: {
		icon: DoneStatusIcon,
		glyph: "text-muted-foreground",
		text: "text-muted-foreground",
		tint: "bg-muted",
		border: "border-border",
	},
	cancelled: {
		icon: FailedStatusIcon,
		glyph: "text-destructive",
		text: "text-destructive",
		tint: "bg-card",
		border: "border-destructive",
	},
} as const satisfies Record<
	StatusStage,
	{ icon: IconLike; glyph: string; text: string; tint: string; border: string }
>;
