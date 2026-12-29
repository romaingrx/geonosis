import type { ErrorBody } from "@geonosis/api/types";

/** The server answered with a declared error body. Narrow it with the guards
 *  of `./guards`. */
export class ApiError extends Error {
	constructor(
		public readonly status: number,
		public readonly body: ErrorBody,
	) {
		super(body.message);
		this.name = "ApiError";
	}
}

/** An answer that no declared body matches, such as the HTML page of a proxy.
 *  Its status can be a success. */
export class HttpError extends Error {
	constructor(
		public readonly status: number,
		public readonly body: unknown,
		options?: { cause?: unknown },
	) {
		super(`Request failed (HTTP ${status})`, options);
		this.name = "HttpError";
	}
}

/**
 * The request got no complete answer: offline, DNS failure, abort, timeout or a
 * lost connection.
 */
export class NetworkError extends Error {
	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = "NetworkError";
	}
}

/** Everything that a request function throws. */
export type RequestError = ApiError | HttpError | NetworkError;
