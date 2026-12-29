import { Field as BaseField } from "@base-ui/react/field";
import type { ReactElement, ReactNode } from "react";
import { cn } from "../lib/utils";
import { Label } from "../ui/label";
import {
	FieldControl,
	type FormControlSlotProps,
	DESCRIPTION_CLASS,
	ERROR_CLASS,
	LABEL_CLASS,
} from "./form-field";
import { SelectControl, type SelectControlProps } from "./select-control";

interface FieldFrameProps {
	description?: ReactNode;
	/** The problem with the value. The field shows it under the control. */
	error?: string;
	className?: string;
}

export interface FieldProps extends FieldFrameProps {
	label: ReactNode;
	children: ReactElement<FormControlSlotProps>;
}

/**
 * A label, a control, a description, and an error, for a value that the
 * caller owns. A react-hook-form form uses `FormField` instead.
 */
export function Field({ label, children, ...frame }: FieldProps) {
	return (
		<FieldFrame {...frame}>
			<BaseField.Label className={LABEL_CLASS} render={<Label />}>
				{label}
			</BaseField.Label>
			<FieldControl>{children}</FieldControl>
		</FieldFrame>
	);
}

export type FieldSelectProps<V extends string = string> = FieldFrameProps &
	Pick<
		SelectControlProps<V>,
		| "label"
		| "value"
		| "options"
		| "onValueChange"
		| "retiredLabel"
		| "placeholder"
		| "disabled"
	>;

/** The select sibling of {@link Field}. */
export function FieldSelect<V extends string = string>({
	label,
	value,
	options,
	onValueChange,
	retiredLabel,
	placeholder,
	disabled,
	...frame
}: FieldSelectProps<V>) {
	return (
		<FieldFrame {...frame}>
			<SelectControl<V>
				label={label}
				value={value}
				options={options}
				onValueChange={onValueChange}
				retiredLabel={retiredLabel}
				placeholder={placeholder}
				disabled={disabled}
			/>
		</FieldFrame>
	);
}

function FieldFrame({
	description,
	error,
	className,
	children,
}: FieldFrameProps & { children: ReactNode }) {
	return (
		<BaseField.Root
			data-slot="field"
			invalid={error !== undefined}
			className={cn("grid grid-cols-1 content-start gap-2", className)}
		>
			{children}
			{description !== undefined && (
				<BaseField.Description className={DESCRIPTION_CLASS}>
					{description}
				</BaseField.Description>
			)}
			{error !== undefined && (
				<BaseField.Error match className={ERROR_CLASS}>
					{error}
				</BaseField.Error>
			)}
		</BaseField.Root>
	);
}
