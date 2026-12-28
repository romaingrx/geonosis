import type { ErrorCode } from "@geonosis/api/types";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { isApiError } from "../errors";

/**
 * Shows the message of the server on the field that `fields` gives to the
 * error code, and focuses it. Returns `false` when the error belongs to no
 * field, so the caller shows it for the whole form.
 */
export function applyErrorToForm<TFieldValues extends FieldValues>(
	error: unknown,
	form: Pick<UseFormReturn<TFieldValues>, "setError">,
	fields: Partial<Record<ErrorCode, Path<TFieldValues>>>,
): boolean {
	if (!isApiError(error)) return false;
	const { code, message } = error.body;
	const field = fields[code];
	if (field === undefined) return false;
	form.setError(field, { type: code, message }, { shouldFocus: true });
	return true;
}
