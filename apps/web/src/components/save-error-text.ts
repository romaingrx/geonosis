import {
	displayableErrorText,
	isHttpError,
	isNetworkError,
} from "@geonosis/logic/errors";
import { t } from "@lingui/core/macro";

/** Why a form was not saved. The form still holds what a person typed, so
 *  they must not reload the page. */
export const saveErrorText = (error: unknown): string =>
	displayableErrorText(error, {
		overrides: (failure) =>
			isNetworkError(failure) || isHttpError(failure)
				? {
						description: t`It may still have saved this. Check your connection before you try again.`,
					}
				: null,
	});
