import { i18n } from "@geonosis/i18n";
import { msg } from "@lingui/core/macro";
import { type ApiError, HttpError, NetworkError } from "./errors";
import { errorKind, isApiError, isTransientError } from "./guards";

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
	code?: string;
	status?: number;
	cause?: unknown;
}

export interface TranslateErrorOptions {
	fallbackTitle?: string;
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
		...translate(error, fallbackTitle),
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

function translate(error: unknown, fallbackTitle: string): Translation {
	if (isApiError(error)) return translateApiError(error);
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
	// The text of any other error is for a developer, so only `detail` carries it.
	return { title: fallbackTitle, severity: "error" };
}

function translateApiError(error: ApiError): Translation {
	switch (errorKind(error)) {
		// The message of a server failure can hold internals, so only `detail`
		// carries it.
		case "server":
			return {
				title: i18n._(msg`We hit an unexpected problem.`),
				description: i18n._(msg`Try again in a moment.`),
				severity: "error",
			};
		case "outside":
			return {
				title: i18n._(msg`GitHub did not answer.`),
				description: i18n._(msg`Try again in a moment.`),
				severity: "warning",
			};
		case "invalid":
			return {
				title: i18n._(msg`Check your input.`),
				description: error.body.message,
				severity: "warning",
			};
		case "not_found":
		case "refused":
			return { title: error.body.message, severity: "warning" };
	}
}

function detailOf(error: unknown): ErrorDetail {
	if (isApiError(error)) {
		return { code: error.body.code, status: error.status, cause: error };
	}
	if (error instanceof HttpError) return { status: error.status, cause: error };
	return { cause: error };
}
