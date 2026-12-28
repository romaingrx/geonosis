/**
 * The error bodies of the server, until the server publishes them in its
 * OpenAPI file. The generated types then replace this file.
 */
interface ErrorBody<TType extends string> {
	type: TType;
	code: string;
	message: string;
}

export interface ValidationIssue {
	code: string;
	message: string;
	/** The dotted path of the refused field, or `null` for the whole body. */
	param: string | null;
}

export interface ValidationErrorBody extends ErrorBody<"validation_error"> {
	errors: ValidationIssue[];
}

export type ApiErrorBody =
	| ValidationErrorBody
	| ErrorBody<"authentication_error">
	| ErrorBody<"permission_error">
	| ErrorBody<"not_found_error">
	| ErrorBody<"conflict_error">
	| ErrorBody<"external_service_error">
	| ErrorBody<"service_unavailable_error">
	| ErrorBody<"server_error">;

export type ApiErrorType = ApiErrorBody["type"];

export type ApiErrorBodyOf<T extends ApiErrorType> = Extract<
	ApiErrorBody,
	{ type: T }
>;
