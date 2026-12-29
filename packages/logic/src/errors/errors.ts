import type { ErrorBody } from "@geonosis/api/types";

/** The server answered with a declared error body. Narrow it with the guards
 *  of `./guards`. */
export class ApiError extends Error {
	public readonly status: number;
	public readonly body: ErrorBody;

	constructor(status: number, body: ErrorBody) {
		super(body.message);
		this.status = status;
		this.body = body;
		this.name = "ApiError";
	}
}

/** An answer that no declared body matches, such as the HTML page of a proxy.
 *  Its status can be a success. */
export class HttpError extends Error {
	public readonly status: number;
	public readonly body: unknown;

	constructor(status: number, body: unknown, options?: { cause?: unknown }) {
		super(`Request failed (HTTP ${status})`, options);
		this.status = status;
		this.body = body;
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
