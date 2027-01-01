import type { ReactNode } from "react";
import {
	type DeepPartialSkipArrayKey,
	type FieldValues,
	useWatch,
} from "react-hook-form";

interface WatchedFieldsProps<TValues extends FieldValues> {
	children: (values: DeepPartialSkipArrayKey<TValues>) => ReactNode;
}

/** Renders at each change of a field, while the form around it does not. */
export function WatchedFields<TValues extends FieldValues>({
	children,
}: WatchedFieldsProps<TValues>) {
	return children(useWatch<TValues>());
}
