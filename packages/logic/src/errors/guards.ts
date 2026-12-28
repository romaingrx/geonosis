import type { ErrorCode } from "@geonosis/api/types";
import { ApiError, HttpError, NetworkError, type RequestError } from "./errors";

/** What a failure means for the person who sees it. */
export type ErrorKind = "invalid" | "not_found" | "server";

// The `Record` makes a new error code fail the type check until it is here.
const KINDS: Record<ErrorCode, ErrorKind> = {
	invalid_request: "invalid",
	invalid_title: "invalid",
	method_not_allowed: "invalid",
	unknown_path: "not_found",
	issue_not_found: "not_found",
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
export const isServerError = hasKind("server");

/** Whether the same request can succeed on a retry. */
export const isTransientError = (value: unknown): boolean =>
	isNetworkError(value) || isHttpError(value) || isServerError(value);

/** Whether the server refused the request itself, so a retry cannot succeed. */
export const isRejectedRequest = (value: unknown): boolean =>
	isInvalidError(value) || isNotFoundError(value);
