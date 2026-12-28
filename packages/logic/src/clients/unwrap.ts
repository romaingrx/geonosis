import { zErrorBody } from "@geonosis/api/zod";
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

/** The result of an SDK call with a typed error. It never throws. */
export async function toRequestResult<TData, TError>(
	call: Promise<SdkResult<TData, TError>>,
): Promise<RequestResult<TData>> {
	let result: SdkResult<TData, TError>;
	try {
		result = await call;
	} catch (error) {
		return failed(networkError(error));
	}
	const { data, error, response } = result;
	if (response === undefined) return failed(networkError(error));
	const { status } = response;
	if (error !== undefined) {
		const body = zErrorBody.safeParse(error);
		return failed(
			body.success
				? new ApiError(status, body.data)
				: new HttpError(status, error),
		);
	}
	if (data === undefined && !NO_CONTENT_STATUSES.has(status)) {
		return failed(new HttpError(status, null));
	}
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the check above lets only a status with no body pass without data, whose `TData` is `void`.
	return { data: data as TData, error: undefined };
}

/** The data of an SDK call. It throws a `RequestError`, which TanStack Query
 *  gives to `onError`. */
export async function unwrapSdk<TData, TError>(
	call: Promise<SdkResult<TData, TError>>,
): Promise<TData> {
	const result = await toRequestResult(call);
	if (result.error !== undefined) throw result.error;
	return result.data;
}
