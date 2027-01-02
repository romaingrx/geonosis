import type { Run } from "@geonosis/api/types";

/** Whether an agent or a command works on it now. */
export const isAtWork = ({ status }: Pick<Run, "status">): boolean =>
	status === "started";
