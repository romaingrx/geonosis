import type { ErrorCode } from "@geonosis/api/types";
import { ApiError } from "../errors";

const STATUS: Record<ErrorCode, number> = {
	invalid_request: 400,
	invalid_title: 400,
	unknown_path: 404,
	issue_not_found: 404,
	method_not_allowed: 405,
	internal: 500,
};

/** An `ApiError` with the status that the server gives to its code. */
export function apiError(code: ErrorCode, message = `The error ${code}.`) {
	return new ApiError(STATUS[code], { code, message });
}
