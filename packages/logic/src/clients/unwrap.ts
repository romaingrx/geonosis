import type { ApiErrorBody, ApiErrorType } from "@geonosis/contracts/errors";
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

// The `Record` makes a new error type fail the type check until it is here.
const API_ERROR_TYPES: Record<ApiErrorType, true> = {
	validation_error: true,
	authentication_error: true,
	permission_error: true,
	not_found_error: true,
	conflict_error: true,
	external_service_error: true,
	service_unavailable_error: true,
	server_error: true,
};

const NO_CONTENT_STATUSES = new Set([204, 205, 304]);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIssue(value: unknown): boolean {
	return (
		isRecord(value) &&
		typeof value.code === "string" &&
		typeof value.message === "string" &&
		(value.param === null || typeof value.param === "string")
	);
}

function isApiErrorBody(body: unknown): body is ApiErrorBody {
	if (!isRecord(body)) return false;
	const { type, code, message, errors } = body;
	if (
		typeof type !== "string" ||
		!Object.hasOwn(API_ERROR_TYPES, type) ||
		typeof code !== "string" ||
		typeof message !== "string"
	) {
		return false;
	}
	return (
		type !== "validation_error" ||
		(Array.isArray(errors) && errors.every((issue) => isIssue(issue)))
	);
}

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
		return failed(
			isApiErrorBody(error)
				? new ApiError(status, error)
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
