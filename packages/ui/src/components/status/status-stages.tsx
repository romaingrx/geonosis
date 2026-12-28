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

/** Each stage owns one glyph and one set of `--status-*` tokens, so the
 *  chip, the glyph and the border of a stage cannot drift apart. */
export const STAGE = {
	pending: {
		icon: QueuedStatusIcon,
		text: "text-status-pending",
		tint: "bg-status-pending-tint",
		border: "border-status-pending",
	},
	active: {
		icon: ActiveStageIcon,
		text: "text-status-active",
		tint: "bg-status-active-tint",
		border: "border-status-active",
	},
	done: {
		icon: DoneStatusIcon,
		text: "text-status-done",
		tint: "bg-status-done-tint",
		border: "border-status-done",
	},
	cancelled: {
		icon: FailedStatusIcon,
		text: "text-status-cancelled",
		tint: "bg-status-cancelled-tint",
		border: "border-status-cancelled",
	},
} as const satisfies Record<
	StatusStage,
	{ icon: IconLike; text: string; tint: string; border: string }
>;
