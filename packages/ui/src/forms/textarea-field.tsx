import type { ComponentProps, ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { Textarea } from "../ui/textarea";
import { blankToNull, LabeledField } from "./labeled-field";

type TextareaProps = Omit<
	ComponentProps<typeof Textarea>,
	"name" | "value" | "onChange"
>;

export interface TextareaFieldProps<
	TValues extends FieldValues = FieldValues,
> extends TextareaProps {
	name: FieldPath<TValues>;
	label: ReactNode;
	hideLabel?: boolean;
	description?: ReactNode;
}

/** The multi-line sibling of {@link LabeledField}: a blank is `null` too. */
export function TextareaField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	hideLabel,
	description,
	...textareaProps
}: TextareaFieldProps<TValues>) {
	return (
		<LabeledField<TValues>
			name={name}
			label={label}
			hideLabel={hideLabel}
			description={description}
			render={(field) => (
				<Textarea
					{...textareaProps}
					{...field}
					value={field.value ?? ""}
					onChange={(event) => field.onChange(blankToNull(event.target.value))}
				/>
			)}
		/>
	);
}
