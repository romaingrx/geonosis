import type { Run } from "@geonosis/api/types";

export const hasStarted = ({ status }: Run): boolean => status !== "asked";

/** Whether nothing more comes from this run. */
export const isOver = ({ status }: Run): boolean =>
	status !== "asked" && status !== "started";
