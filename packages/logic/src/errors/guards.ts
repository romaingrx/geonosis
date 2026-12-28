import type { ApiErrorBodyOf, ApiErrorType } from "@geonosis/contracts/errors";
import { ApiError, HttpError, NetworkError, type RequestError } from "./errors";

type ApiErrorOf<T extends ApiErrorType> = ApiError & {
	readonly body: ApiErrorBodyOf<T>;
};

export const isApiError = (value: unknown): value is ApiError =>
	value instanceof ApiError;

function hasType<T extends ApiErrorType>(type: T) {
	return (value: unknown): value is ApiErrorOf<T> =>
		isApiError(value) && value.body.type === type;
}

export const isHttpError = (value: unknown): value is HttpError =>
	value instanceof HttpError;

export const isNetworkError = (value: unknown): value is NetworkError =>
	value instanceof NetworkError;

export const isRequestError = (value: unknown): value is RequestError =>
	isApiError(value) || isHttpError(value) || isNetworkError(value);

export const isValidationError = hasType("validation_error");
export const isAuthenticationError = hasType("authentication_error");
export const isPermissionError = hasType("permission_error");
export const isNotFoundError = hasType("not_found_error");
export const isConflictError = hasType("conflict_error");
export const isExternalServiceError = hasType("external_service_error");
export const isServiceUnavailableError = hasType("service_unavailable_error");
export const isServerError = hasType("server_error");

/** Whether the same request can succeed on a retry. */
export const isTransientError = (value: unknown): boolean =>
	isNetworkError(value) ||
	isHttpError(value) ||
	isExternalServiceError(value) ||
	isServiceUnavailableError(value) ||
	isServerError(value);

/** Whether the server refused the request itself, so a retry cannot succeed.
 *  An authentication error refuses the session, not the request. */
export const isRejectedRequest = (value: unknown): boolean =>
	isValidationError(value) ||
	isPermissionError(value) ||
	isNotFoundError(value) ||
	isConflictError(value);
