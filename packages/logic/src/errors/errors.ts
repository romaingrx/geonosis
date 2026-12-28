import type { ApiErrorBody } from "@geonosis/contracts/errors";

/** The server answered with a declared error body. Narrow it with the guards
 *  of `./guards`. */
export class ApiError<TBody extends ApiErrorBody = ApiErrorBody> extends Error {
	constructor(
		public readonly status: number,
		public readonly body: TBody,
	) {
		super(body.message);
		this.name = "ApiError";
	}
}

/** An answer that no declared body matches, such as the HTML page of a proxy. */
export class HttpError extends Error {
	constructor(
		public readonly status: number,
		public readonly body: unknown,
	) {
		super(`Request failed (HTTP ${status})`);
		this.name = "HttpError";
	}
}

/** The request got no answer: offline, DNS failure, abort or timeout. */
export class NetworkError extends Error {
	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = "NetworkError";
	}
}

/** Everything that a request function throws. */
export type RequestError = ApiError | HttpError | NetworkError;
