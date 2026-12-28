/**
 * The MSW helpers that need no server or worker, so a test in Node and a
 * test in a browser can use them.
 */

import type {
	DefaultBodyType,
	HttpHandler,
	HttpResponseResolver,
	PathParams,
} from "msw";

/** Where a test registers its handlers: an MSW server in Node, or an MSW
 *  worker in a browser. */
export interface MockBackend {
	use: (...handlers: HttpHandler[]) => void;
}

function unresolved(): void {}

/** A response that a handler returns, and that the test sends when it
 *  calls `resolve`. */
export function heldResponse(): {
	promise: Promise<Response>;
	resolve: (response: Response) => void;
} {
	let settle: (response: Response) => void = unresolved;
	const promise = new Promise<Response>((resolve) => {
		settle = resolve;
	});
	return { promise, resolve: settle };
}

export interface RequestCapture<TBody> {
	/** The most recently captured JSON body, or `undefined` until called. */
	body: TBody | undefined;
	/** Number of times the captured handler was invoked. */
	calls: number;
}

/**
 * Override one endpoint on `server` for the duration of the current test.
 * `handle` is a generated `handle*` function, so the URL and the body
 * types follow the API schema. The capture records the JSON body of each
 * request, and `respond` gives the response.
 *
 * ```ts
 * const captured = captureRequest(server, handleFooCreate, () =>
 *   HttpResponse.json(makeFoo()),
 * );
 * await user.click(submit);
 * expect(captured.body).toEqual({ name: "alice" });
 * ```
 */
export function captureRequest<
	TParams extends PathParams<keyof TParams>,
	TBody extends DefaultBodyType,
	TResponse extends DefaultBodyType,
>(
	server: MockBackend,
	handle: (
		resolver: HttpResponseResolver<TParams, TBody, TResponse>,
	) => HttpHandler,
	respond: HttpResponseResolver<TParams, TBody, TResponse>,
): RequestCapture<TBody> {
	const capture: RequestCapture<TBody> = { body: undefined, calls: 0 };
	server.use(
		handle(async (info) => {
			capture.calls += 1;
			const text = await info.request.clone().text();
			if (text.length > 0) {
				capture.body = JSON.parse(text) as TBody;
			}
			return respond(info);
		}),
	);
	return capture;
}
