import type { ComponentProps, ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { headingVariants } from "../lib/typography";
import { cn } from "../lib/utils";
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
	/** The text has no box around it. Use it where the surface around the field is the frame. */
	bare?: boolean;
	/** `title` is for a bare text that names the record. */
	size?: keyof typeof SIZE_CLASS;
}

const SIZE_CLASS = {
	body: "",
	title: cn(headingVariants({ size: "page" }), "md:text-page"),
} as const;

const BARE_CLASS =
	"min-h-0 resize-none rounded-none border-0 p-0 focus-visible:ring-0 aria-invalid:text-destructive dark:bg-transparent";

/** The multi-line sibling of {@link LabeledField}: a blank is `null` too. */
export function TextareaField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	hideLabel,
	description,
	bare = false,
	size = "body",
	className,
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
					className={cn(bare && BARE_CLASS, SIZE_CLASS[size], className)}
					{...field}
					value={field.value ?? ""}
					onChange={(event) => field.onChange(blankToNull(event.target.value))}
				/>
			)}
		/>
	);
}
