import { isNetworkError, toDisplayableError } from "@geonosis/logic/errors";
import { t } from "@lingui/core/macro";

/** The default text warns about an unsaved change, and a page load has none. */
export const loadErrorDisplay = (error: unknown) =>
	toDisplayableError(error, {
		overrides: (failure) =>
			isNetworkError(failure)
				? { description: t`Check your connection, then try again.` }
				: null,
	});
