import { i18n } from "@geonosis/i18n";
import { msg } from "@lingui/core/macro";
import { type ApiError, HttpError, NetworkError } from "./errors";
import { isApiError, isTransientError } from "./guards";

type Severity = "error" | "warning" | "info";

export interface DisplayableError {
	title: string;
	description?: string;
	severity: Severity;
	/** Whether a surface may offer "Retry". */
	retryable: boolean;
	/** The raw failure, for a log or a bug report. */
	detail: ErrorDetail;
}

export interface ErrorDetail {
	type?: string;
	code?: string;
	status?: number;
	cause?: unknown;
}

export interface TranslateErrorOptions {
	fallbackTitle?: string;
	/** The one field the request wrote: its validation message becomes the
	 *  title, as no form shows it. */
	field?: string;
	/** The copy of one feature. `null` gives the default translation. */
	overrides?: (error: unknown) => Partial<DisplayableError> | null;
}

type Translation = Omit<DisplayableError, "detail" | "retryable">;

export function toDisplayableError(
	error: unknown,
	options: TranslateErrorOptions = {},
): DisplayableError {
	const fallbackTitle =
		options.fallbackTitle ?? i18n._(msg`Something went wrong.`);
	return {
		...translate(error, fallbackTitle, options.field),
		retryable: isTransientError(error),
		detail: detailOf(error),
		...options.overrides?.(error),
	};
}

/** The title and the description as one line. */
export function displayableErrorText(
	error: unknown,
	options: TranslateErrorOptions = {},
): string {
	const { title, description } = toDisplayableError(error, options);
	return description ? `${title} ${description}` : title;
}

function translate(
	error: unknown,
	fallbackTitle: string,
	field: string | undefined,
): Translation {
	if (isApiError(error)) return translateApiError(error, field);
	if (error instanceof HttpError) {
		return {
			title: fallbackTitle,
			description: i18n._(msg`Request failed (HTTP ${error.status}).`),
			severity: "error",
		};
	}
	if (error instanceof NetworkError) {
		return {
			title: i18n._(msg`The server did not answer.`),
			description: i18n._(
				msg`Your last change may not be saved. Check your connection, then reload the page before you try again.`,
			),
			severity: "warning",
		};
	}
	if (error instanceof Error && error.message) {
		return {
			title: fallbackTitle,
			description: error.message,
			severity: "error",
		};
	}
	return { title: fallbackTitle, severity: "error" };
}

function translateApiError(
	{ body }: ApiError,
	field: string | undefined,
): Translation {
	switch (body.type) {
		// The message of a server failure can hold internals, so only `detail`
		// carries it.
		case "server_error":
		case "external_service_error":
			return {
				title: i18n._(msg`We hit an unexpected problem.`),
				description: i18n._(msg`Try again in a moment.`),
				severity: "error",
			};
		case "service_unavailable_error":
			return {
				title: i18n._(msg`Service temporarily unavailable.`),
				description: i18n._(msg`Try again in a moment.`),
				severity: "warning",
			};
		case "validation_error": {
			// A list field also owns the issues of its items, such as `labels.4`.
			const issue =
				field === undefined
					? undefined
					: body.errors.find(
							({ param }) => param === field || param?.startsWith(`${field}.`),
						);
			if (issue !== undefined) {
				return { title: issue.message, severity: "warning" };
			}
			return {
				title: i18n._(msg`Check your input.`),
				description: body.message,
				severity: "warning",
			};
		}
		case "not_found_error":
		case "conflict_error":
			return { title: body.message, severity: "warning" };
		case "permission_error":
			return { title: body.message, severity: "error" };
		case "authentication_error":
			return {
				title: i18n._(msg`Your session ended.`),
				description: i18n._(msg`Sign in again to continue.`),
				severity: "info",
			};
	}
}

function detailOf(error: unknown): ErrorDetail {
	if (isApiError(error)) {
		const { type, code } = error.body;
		return { type, code, status: error.status, cause: error };
	}
	if (error instanceof HttpError) return { status: error.status, cause: error };
	return { cause: error };
}
