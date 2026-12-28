import {
	HttpError,
	isApiError,
	isAuthenticationError,
	isConflictError,
	isExternalServiceError,
	isNotFoundError,
	isPermissionError,
	isRejectedRequest,
	isRequestError,
	isServerError,
	isServiceUnavailableError,
	isTransientError,
	isValidationError,
	NetworkError,
} from "@geonosis/logic/errors";
import { apiError, validationError } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";

const GUARDS = {
	validation_error: isValidationError,
	authentication_error: isAuthenticationError,
	permission_error: isPermissionError,
	not_found_error: isNotFoundError,
	conflict_error: isConflictError,
	external_service_error: isExternalServiceError,
	service_unavailable_error: isServiceUnavailableError,
	server_error: isServerError,
};

const API_ERRORS = [
	validationError(),
	apiError("authentication_error"),
	apiError("permission_error"),
	apiError("not_found_error"),
	apiError("conflict_error"),
	apiError("external_service_error"),
	apiError("service_unavailable_error"),
	apiError("server_error"),
];

describe("error guards", () => {
	it.each(API_ERRORS)(
		"only the guard of its type accepts $body.type",
		(error) => {
			const accepting = Object.entries(GUARDS)
				.filter(([, accepts]) => accepts(error))
				.map(([type]) => type);
			expect(accepting).toEqual([error.body.type]);
		},
	);

	it("tells a request error from any other error", () => {
		expect(API_ERRORS.every((error) => isRequestError(error))).toBe(true);
		expect(isRequestError(new HttpError(502, null))).toBe(true);
		expect(isRequestError(new NetworkError("Offline"))).toBe(true);
		expect(isRequestError(new Error("A bug"))).toBe(false);
		expect(isApiError(new HttpError(502, null))).toBe(false);
	});

	it.each<{ error: Error; answer: "transient" | "rejected" | "neither" }>([
		{ error: new NetworkError("Offline"), answer: "transient" },
		{ error: new HttpError(502, null), answer: "transient" },
		{ error: apiError("server_error"), answer: "transient" },
		{ error: apiError("external_service_error"), answer: "transient" },
		{ error: apiError("service_unavailable_error"), answer: "transient" },
		{ error: validationError(), answer: "rejected" },
		{ error: apiError("permission_error"), answer: "rejected" },
		{ error: apiError("not_found_error"), answer: "rejected" },
		{ error: apiError("conflict_error"), answer: "rejected" },
		{ error: apiError("authentication_error"), answer: "neither" },
		{ error: new Error("A bug"), answer: "neither" },
	])("$error.message is $answer", ({ error, answer }) => {
		expect(isTransientError(error)).toBe(answer === "transient");
		expect(isRejectedRequest(error)).toBe(answer === "rejected");
	});
});
