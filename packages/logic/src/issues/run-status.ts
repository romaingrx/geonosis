import type { Run } from "@geonosis/api/types";

const IS_OVER: Record<Run["status"], boolean> = {
	asked: false,
	started: false,
	passed: true,
	failed: true,
	wrong_check: true,
	broken: true,
	stopped: true,
};

export const hasStarted = ({ status }: Run): boolean => status !== "asked";

/** Whether an agent or a command works on it now. */
export const isAtWork = ({ status }: Pick<Run, "status">): boolean =>
	status === "started";

/** Whether nothing more comes from this run. */
export const isOver = ({ status }: Run): boolean => IS_OVER[status];
