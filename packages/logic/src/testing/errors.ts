import type { ErrorCode } from "@geonosis/api/types";
import { ApiError } from "../errors";

const STATUS: Record<ErrorCode, number> = {
	invalid_request: 400,
	invalid_title: 400,
	invalid_product: 400,
	not_signed_in: 401,
	unknown_token: 401,
	not_allowed: 403,
	unknown_path: 404,
	issue_not_found: 404,
	goal_not_found: 404,
	document_not_found: 404,
	decision_not_found: 404,
	comment_not_found: 404,
	message_not_found: 404,
	run_not_found: 404,
	conversation_not_found: 404,
	map_not_found: 404,
	code_not_found: 404,
	method_not_allowed: 405,
	outdated: 409,
	already_claimed: 409,
	on_hold: 409,
	not_ready: 409,
	run_ended: 409,
	conversation_full: 409,
	internal: 500,
	code_host_failed: 502,
};

/** An `ApiError` with the status that the server gives to its code. */
export function apiError(code: ErrorCode, message = `The error ${code}.`) {
	return new ApiError(STATUS[code], { code, message });
}

/** An answer with the status and the shape that the server gives to a code. */
export function errorResponse(code: ErrorCode): Response {
	const { status, body } = apiError(code);
	return Response.json(body, { status });
}
