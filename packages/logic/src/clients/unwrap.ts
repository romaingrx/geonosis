import { zErrorBody } from "@geonosis/api/zod";
import type { z } from "zod";
import {
	ApiError,
	HttpError,
	NetworkError,
	type RequestError,
} from "../errors";

/** The part of a generated SDK result that this module reads. A failed fetch
 *  resolves with its error and no `response`. */
export interface SdkResult<TData, TError> {
	data: TData | undefined;
	error: TError | undefined;
	response?: Response;
}

type RequestResult<TData> =
	| { data: TData; error: undefined }
	| { data: undefined; error: RequestError };

const NO_CONTENT_STATUSES = new Set([204, 205, 304]);

function networkError(cause: unknown): NetworkError {
	return new NetworkError(
		cause instanceof Error ? cause.message : "Network request failed",
		{ cause },
	);
}

function failed(error: RequestError) {
	return { data: undefined, error };
}

/** Whether the connection broke before the whole body arrived. The client
 *  gives the exception as the error. A `SyntaxError` is a body that arrived
 *  and is not JSON. */
function isLostBody(error: unknown): boolean {
	return error instanceof Error && !(error instanceof SyntaxError);
}

/** The result of an SDK call with a typed error. It never throws. A success
 *  counts only when `schema`, the generated one of the operation, accepts its
 *  body. */
export async function toRequestResult<TData, TError>(
	call: Promise<SdkResult<TData, TError>>,
	schema: z.ZodType<TData>,
): Promise<RequestResult<TData>> {
	let result: SdkResult<TData, TError>;
	try {
		result = await call;
	} catch (error) {
		return failed(networkError(error));
	}
	const { data, error, response } = result;
	if (response === undefined || isLostBody(error)) {
		return failed(networkError(error));
	}
	const { status } = response;
	if (error !== undefined) {
		const body = zErrorBody.safeParse(error);
		return failed(
			body.success
				? new ApiError(status, body.data)
				: new HttpError(status, error),
		);
	}
	// The client gives `null` or `{}` for a status without a body.
	const parsed = schema.safeParse(
		NO_CONTENT_STATUSES.has(status) ? undefined : data,
	);
	return parsed.success
		? { data: parsed.data, error: undefined }
		: failed(new HttpError(status, data, { cause: parsed.error }));
}

/** The data of an SDK call. It throws a `RequestError`, which TanStack Query
 *  gives to `onError`. */
export async function unwrapSdk<TData, TError>(
	call: Promise<SdkResult<TData, TError>>,
	schema: z.ZodType<TData>,
): Promise<TData> {
	const result = await toRequestResult(call, schema);
	if (result.error !== undefined) throw result.error;
	return result.data;
}
