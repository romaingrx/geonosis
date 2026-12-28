import { matchRequestUrl } from "msw";
import type { ZodType } from "zod";

/** One entry of the `operations` that the contract plugin generates. */
export interface ContractOperation {
	readonly path: string;
	readonly method: string;
	readonly query: readonly string[];
	readonly body?: readonly string[];
	readonly response?: ZodType;
	readonly errors: Readonly<Partial<Record<string, ZodType>>>;
}

function pattern({ path }: ContractOperation): string {
	return `*${path.replaceAll(/\{(\w+)\}/g, ":$1")}`;
}

function paramCount({ path }: ContractOperation): number {
	return path.split("{").length;
}

function findOperation(
	operations: readonly ContractOperation[],
	url: URL,
	method: string,
): ContractOperation | string {
	// A literal segment wins over a path param, as in the router of the server.
	const [first, ...others] = operations
		.filter((operation) => matchRequestUrl(url, pattern(operation)).matches)
		.toSorted((a, b) => paramCount(a) - paramCount(b));
	if (first === undefined) {
		return `the schema publishes no path ${url.pathname}`;
	}
	return (
		[first, ...others].find(
			(operation) =>
				operation.path === first.path && operation.method === method,
		) ?? `the schema publishes no ${method} ${first.path}`
	);
}

async function readJson(message: Request | Response): Promise<unknown> {
	if (!message.headers.get("content-type")?.includes("application/json")) {
		return undefined;
	}
	const text = await message.text();
	return text === "" ? undefined : (JSON.parse(text) as unknown);
}

function requestFaults(
	operation: ContractOperation,
	url: URL,
	body: unknown,
): string[] {
	const faults = [...new Set(url.searchParams.keys())]
		.filter((key) => !operation.query.includes(key))
		.map((key) => `unknown query param "${key}"`);
	const declared = operation.body;
	if (declared !== undefined && typeof body === "object" && body !== null) {
		faults.push(
			...Object.keys(body)
				.filter((key) => !declared.includes(key))
				.map((key) => `unknown body key "${key}"`),
		);
	}
	return faults;
}

function schemaFaults(schema: ZodType, body: unknown, label: string): string[] {
	const parsed = schema.safeParse(body);
	if (parsed.success) return [];
	return parsed.error.issues.map(
		(issue) => `${label} ${issue.path.join(".") || "body"}: ${issue.message}`,
	);
}

function responseFaults(
	operation: ContractOperation,
	status: number,
	body: unknown,
): string[] {
	if (body === undefined) return [];
	if (status < 400) {
		return operation.response === undefined
			? []
			: schemaFaults(operation.response, body, "response");
	}
	const schema = operation.errors[String(status)];
	return schema === undefined
		? [`the schema publishes no ${status} error`]
		: schemaFaults(schema, body, `${status} error`);
}

/**
 * The faults of a request and of its mocked response, against the generated
 * `operations`:
 *
 * - an unknown path or method;
 * - a query param or a JSON body key that the operation does not declare;
 * - a JSON response that the schema of its status refuses;
 * - a JSON error with a status that the operation does not declare.
 *
 * An error body that is not JSON stands for a failure outside the API, such
 * as a proxy, so the function does not check it.
 */
export async function contractFaults(
	operations: readonly ContractOperation[],
	request: Request,
	response: Response,
): Promise<string[]> {
	const url = new URL(request.url);
	const operation = findOperation(operations, url, request.method);
	if (typeof operation === "string") return [operation];

	const faults = requestFaults(operation, url, await readJson(request));
	// `HttpResponse.error()` has the status 0.
	if (response.status >= 200) {
		faults.push(
			...responseFaults(operation, response.status, await readJson(response)),
		);
	}
	return faults.map((fault) => `${request.method} ${url.pathname}: ${fault}`);
}
