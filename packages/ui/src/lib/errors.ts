import { t } from "@lingui/core/macro";

/** Best-effort message extraction for primitives that surface a thrown
 *  error inline (InlineEdit). Anything richer — typed
 *  error narrowing, severity, diagnostic detail — belongs in
 *  `@geonosis/logic/errors`. */
export function extractErrorMessage(err: unknown): string {
	if (err instanceof Error) return err.message;
	return t`Something went wrong.`;
}
