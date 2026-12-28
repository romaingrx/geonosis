import { ErrorCode } from "@geonosis/api/types";
import {
	HttpError,
	isApiError,
	isInvalidError,
	isNotFoundError,
	isRefusedError,
	isRejectedRequest,
	isRequestError,
	isServerError,
	isTransientError,
	NetworkError,
} from "@geonosis/logic/errors";
import { apiError } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";

const GUARDS = {
	invalid: isInvalidError,
	not_found: isNotFoundError,
	refused: isRefusedError,
	server: isServerError,
};

describe("error guards", () => {
	it.each([
		["invalid_title", "invalid"],
		["issue_not_found", "not_found"],
		["already_claimed", "refused"],
		["internal", "server"],
	] as const)("%s is accepted by the %s guard only", (code, kind) => {
		const accepting = Object.entries(GUARDS)
			.filter(([, accepts]) => accepts(apiError(code)))
			.map(([name]) => name);
		expect(accepting).toEqual([kind]);
	});

	it("tells a request error from any other error", () => {
		const codes = Object.values(ErrorCode);
		expect(codes.every((code) => isRequestError(apiError(code)))).toBe(true);
		expect(isRequestError(new HttpError(502, null))).toBe(true);
		expect(isRequestError(new NetworkError("Offline"))).toBe(true);
		expect(isRequestError(new Error("A bug"))).toBe(false);
		expect(isApiError(new HttpError(502, null))).toBe(false);
	});

	it.each<{ error: Error; answer: "transient" | "rejected" | "neither" }>([
		{ error: new NetworkError("Offline"), answer: "transient" },
		{ error: new HttpError(502, null), answer: "transient" },
		{ error: apiError("internal"), answer: "transient" },
		{ error: apiError("invalid_title"), answer: "rejected" },
		{ error: apiError("issue_not_found"), answer: "rejected" },
		{ error: apiError("on_hold"), answer: "rejected" },
		{ error: new Error("A bug"), answer: "neither" },
	])("$error.message is $answer", ({ error, answer }) => {
		expect(isTransientError(error)).toBe(answer === "transient");
		expect(isRejectedRequest(error)).toBe(answer === "rejected");
	});
});
