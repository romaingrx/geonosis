import type { ErrorCode } from "@geonosis/api/types";
import { ApiError, HttpError, NetworkError, type RequestError } from "./errors";

/** What a failure means for the person who sees it. */
export type ErrorKind =
	| "invalid"
	| "not_found"
	| "refused"
	| "outside"
	| "server";

// The `Record` makes a new error code fail the type check until it is here.
const KINDS: Record<ErrorCode, ErrorKind> = {
	invalid_request: "invalid",
	invalid_title: "invalid",
	invalid_product: "invalid",
	method_not_allowed: "invalid",
	unknown_path: "not_found",
	issue_not_found: "not_found",
	goal_not_found: "not_found",
	document_not_found: "not_found",
	decision_not_found: "not_found",
	comment_not_found: "not_found",
	message_not_found: "not_found",
	run_not_found: "not_found",
	conversation_not_found: "not_found",
	map_not_found: "not_found",
	code_not_found: "not_found",
	not_signed_in: "refused",
	unknown_token: "refused",
	not_allowed: "refused",
	outdated: "refused",
	already_claimed: "refused",
	on_hold: "refused",
	not_ready: "refused",
	run_ended: "refused",
	conversation_full: "refused",
	code_host_failed: "outside",
	internal: "server",
};

export const errorKind = ({ body }: ApiError): ErrorKind => KINDS[body.code];

export const isApiError = (value: unknown): value is ApiError =>
	value instanceof ApiError;

function hasKind(kind: ErrorKind) {
	return (value: unknown): value is ApiError =>
		isApiError(value) && errorKind(value) === kind;
}

export const isHttpError = (value: unknown): value is HttpError =>
	value instanceof HttpError;

export const isNetworkError = (value: unknown): value is NetworkError =>
	value instanceof NetworkError;

export const isRequestError = (value: unknown): value is RequestError =>
	isApiError(value) || isHttpError(value) || isNetworkError(value);

export const isInvalidError = hasKind("invalid");
export const isNotFoundError = hasKind("not_found");
/** The request was valid, but the object or the caller does not allow it now. */
export const isRefusedError = hasKind("refused");
/** Somebody that the server needs did not answer it. */
const isOutsideError = hasKind("outside");
export const isServerError = hasKind("server");

export const isNotSignedInError = (value: unknown): value is ApiError =>
	isApiError(value) && value.body.code === "not_signed_in";

/** Whether the same request can succeed on a retry. */
export const isTransientError = (value: unknown): boolean =>
	isNetworkError(value) ||
	isHttpError(value) ||
	isOutsideError(value) ||
	isServerError(value);

/** Whether the server refused the request itself, so a retry cannot succeed. */
export const isRejectedRequest = (value: unknown): boolean =>
	isInvalidError(value) || isNotFoundError(value) || isRefusedError(value);
