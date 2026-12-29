import { t } from "@lingui/core/macro";
import { toast } from "./toast";

/**
 * A stable id makes every copy result reuse one toast slot: sonner
 * updates the toast in place instead of stacking a new banner. Rapid
 * re-copies then never pile up.
 */
const COPY_TOAST_ID = "clipboard-copy";

export interface CopyToClipboardOptions {
	/** Toast shown on success. Pass `null` to suppress. */
	successMessage?: string | null;
	/** Toast shown on failure. Pass `null` to suppress. */
	errorMessage?: string | null;
}

/**
 * Write `text` to the clipboard and surface a toast. Handles the
 * absence of `navigator.clipboard` (older browsers, insecure context)
 * by rejecting with a readable error.
 *
 * Kept intentionally simple — callers compose this into menu items
 * or buttons rather than reaching for a one-off `writeText` + toast
 * pair each time.
 */
export async function copyToClipboard(
	text: string,
	options: CopyToClipboardOptions = {},
): Promise<boolean> {
	const {
		successMessage = t`Copied to clipboard.`,
		errorMessage = t`Could not copy to clipboard.`,
	} = options;

	// An insecure context has no `navigator.clipboard`, and the DOM types omit that case.
	const clipboard: Clipboard | undefined =
		typeof navigator === "undefined" ? undefined : navigator.clipboard;
	if (typeof clipboard?.writeText !== "function") {
		if (errorMessage) toast.error(errorMessage, { id: COPY_TOAST_ID });
		return false;
	}

	try {
		await clipboard.writeText(text);
		if (successMessage) toast.success(successMessage, { id: COPY_TOAST_ID });
		return true;
	} catch {
		if (errorMessage) toast.error(errorMessage, { id: COPY_TOAST_ID });
		return false;
	}
}
