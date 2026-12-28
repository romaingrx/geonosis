import type { HttpHandler } from "msw";
import { type SetupServer, setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { type ContractOperation, contractFaults } from "./contract";

interface MswServerOptions {
	/** The generated `operations` of the API. */
	operations: readonly ContractOperation[];
	handlers?: readonly HttpHandler[];
}

/**
 * An MSW server for the tests of one file. A test fails when it sends a
 * request that no handler answers, or when a request or a mocked response
 * breaks the API contract. The handlers that a test adds with
 * `server.use(...)` stay until the next test starts, so the app of the test
 * can unmount in any `afterEach`.
 */
export function setupMswServer({
	operations,
	handlers = [],
}: MswServerOptions): SetupServer {
	const server = setupServer(...handlers);
	// A handler can read the body, so the check gets a copy from the start.
	const requests = new Map<string, Request>();
	const checks: Array<Promise<string[]>> = [];
	const unhandled = new Set<string>();

	server.events.on("request:start", ({ request, requestId }) => {
		requests.set(requestId, request.clone());
	});
	server.events.on("request:unhandled", ({ request }) => {
		unhandled.add(`no handler answers ${request.method} ${request.url}`);
	});
	server.events.on("response:mocked", ({ requestId, response }) => {
		const request = requests.get(requestId);
		requests.delete(requestId);
		if (request === undefined) return;
		checks.push(contractFaults(operations, request, response.clone()));
	});

	beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
	beforeEach(({ onTestFinished }) => {
		server.resetHandlers();
		// This runs after each `afterEach`, so it sees the requests of an unmount.
		onTestFinished(async () => {
			const faults = [
				...unhandled,
				...(await Promise.all(checks.splice(0))).flat(),
			];
			unhandled.clear();
			requests.clear();
			if (faults.length > 0) {
				throw new Error(`The API contract refuses:\n${faults.join("\n")}`);
			}
		});
	});
	afterAll(() => server.close());
	return server;
}
