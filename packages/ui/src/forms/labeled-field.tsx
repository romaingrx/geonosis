import type { ComponentProps, ReactElement, ReactNode } from "react";
import type {
	ControllerRenderProps,
	FieldPath,
	FieldValues,
} from "react-hook-form";
import { Input } from "../ui/input";
import {
	FormControl,
	FormDescription,
	FormError,
	FormField,
	FormLabel,
} from "./form-field";

type InputProps = Omit<
	ComponentProps<typeof Input>,
	"name" | "value" | "onChange"
>;

/**
 * A control carries a string; "unset" is `null`. Whitespace
 * alone is unset too: the server trims before it judges a blank, so
 * anything else reaches the API as a rejected "".
 */
export const blankToNull = (raw: string) => (raw.trim() === "" ? null : raw);

export interface LabeledFieldProps<
	TValues extends FieldValues = FieldValues,
	TName extends FieldPath<TValues> = FieldPath<TValues>,
> extends InputProps {
	name: TName;
	label: ReactNode;
	/** Screen readers read the label, and the screen does not show it.
	 *  Use it only where the place of the field names it, such as the
	 *  text box of a composer. */
	hideLabel?: boolean;
	description?: ReactNode;
	/**
	 * Optional render prop for non-text controls (`PasswordInput`,
	 * `OtpInput`, custom widgets). When omitted, renders a plain
	 * `<Input>` with the remaining props forwarded. A custom control
	 * owns the value it writes; the plain `<Input>` writes `null` for an
	 * empty one. A custom control must pass `field.ref` and
	 * `field.onBlur` to its focusable element.
	 */
	render?: (field: ControllerRenderProps<TValues, TName>) => ReactElement;
}

/**
 * A single labelled form field: label, control, description, and error
 * in one shot. Drop into any form mounted under a `<Form {...form}>`
 * provider.
 *
 * Generic over `TValues` so the consumer's `useForm<TValues>()` shape
 * narrows the `name` prop to a typed path. Pass `TName` too, so `render`
 * gets the type of the value of that field:
 *
 * ```tsx
 * <LabeledField<LoginValues> name="identifier" label="Email" />
 * <LabeledField<LoginValues, "password">
 *   name="password"
 *   label="Password"
 *   render={(field) => <PasswordInput {...field} />}
 * />
 * ```
 */
export function LabeledField<
	TValues extends FieldValues = FieldValues,
	TName extends FieldPath<TValues> = FieldPath<TValues>,
>({
	name,
	label,
	hideLabel = false,
	description,
	render,
	...inputProps
}: LabeledFieldProps<TValues, TName>) {
	return (
		<FormField<TValues, TName>
			name={name}
			data-slot="labeled-field"
			render={({ field }) => (
				<>
					<FormLabel className={hideLabel ? "sr-only" : undefined}>
						{label}
					</FormLabel>
					<FormControl>
						{render ? (
							render(field)
						) : (
							<Input
								{...inputProps}
								{...field}
								value={field.value ?? ""}
								onChange={(event) =>
									field.onChange(blankToNull(event.target.value))
								}
							/>
						)}
					</FormControl>
					{description ? (
						<FormDescription>{description}</FormDescription>
					) : null}
					<FormError />
				</>
			)}
		/>
	);
}
