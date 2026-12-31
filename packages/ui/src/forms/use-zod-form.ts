import { zodResolver } from "@hookform/resolvers/zod";
import { type DefaultValues, type FieldValues, useForm } from "react-hook-form";
import type { z } from "zod";

/** The state of a form whose fields and submitted value follow from `schema`. */
export function useZodForm<TValues extends FieldValues, TOutput>(
	schema: z.ZodType<TOutput, TValues>,
	defaultValues: DefaultValues<TValues>,
) {
	return useForm<TValues, unknown, TOutput>({
		resolver: zodResolver(schema),
		defaultValues,
	});
}
