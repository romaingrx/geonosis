"use client";

import { useCommandAudit } from "./audit";

/**
 * Headless wrapper so `<GeonosisCommands>` can conditionally mount the
 * audit hook. `useCommandAudit` itself guards on `import.meta.env.DEV`
 * so production is always a no-op.
 */
export function CommandAuditMount() {
	useCommandAudit();
	return null;
}
