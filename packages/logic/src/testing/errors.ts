import type {
	ApiErrorBodyOf,
	ApiErrorType,
	ValidationErrorBody,
	ValidationIssue,
} from "@geonosis/contracts/errors";
import { ApiError } from "../errors";

type PlainErrorType = Exclude<ApiErrorType, "validation_error">;

const STATUS: Record<PlainErrorType, number> = {
	authentication_error: 401,
	permission_error: 403,
	not_found_error: 404,
	conflict_error: 409,
	server_error: 500,
	external_service_error: 502,
	service_unavailable_error: 503,
};

/** An `ApiError` with the status that the server gives to its type. */
export function apiError<T extends PlainErrorType>(
	type: T,
	message = `A ${type}.`,
) {
	const body = { type, code: type, message };
	return new ApiError(STATUS[type], body as ApiErrorBodyOf<T>);
}

export function validationError(
	errors: ValidationIssue[] = [],
	message = "Validation failed.",
): ApiError<ValidationErrorBody> {
	return new ApiError(400, {
		type: "validation_error",
		code: "invalid",
		message,
		errors,
	});
}
