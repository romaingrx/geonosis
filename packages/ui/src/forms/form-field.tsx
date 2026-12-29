import { Field } from "@base-ui/react/field";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { useRender } from "@base-ui/react/use-render";
import {
	type ComponentProps,
	createContext,
	type ReactElement,
	type ReactNode,
	useContext,
	useMemo,
} from "react";
import {
	Controller,
	type ControllerProps,
	type FieldError,
	type FieldPath,
	type FieldValues,
} from "react-hook-form";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { Label } from "../ui/label";

interface FormFieldContextValue {
	error: FieldError | undefined;
}

const FormFieldContext = createContext<FormFieldContextValue | null>(null);

function FormFieldErrorProvider({
	error,
	children,
}: {
	error: FieldError | undefined;
	children: ReactNode;
}) {
	const value = useMemo(() => ({ error }), [error]);
	return (
		<FormFieldContext.Provider value={value}>
			{children}
		</FormFieldContext.Provider>
	);
}

function useFormFieldContext(part: string): FormFieldContextValue {
	const context = useContext(FormFieldContext);
	if (context === null) {
		throw new Error(`<${part}> must be inside a <FormField>.`);
	}
	return context;
}

export interface FormFieldProps<
	TValues extends FieldValues = FieldValues,
	TName extends FieldPath<TValues> = FieldPath<TValues>,
> extends Pick<ControllerProps<TValues, TName>, "name" | "control" | "render"> {
	className?: string;
	"data-slot"?: string;
	"data-disabled"?: boolean;
}

/**
 * A react-hook-form `Controller` inside a Base UI `Field.Root`. The form
 * owns the state; the field links the label, the description, and the
 * error to the control.
 */
export function FormField<
	TValues extends FieldValues = FieldValues,
	TName extends FieldPath<TValues> = FieldPath<TValues>,
>({
	name,
	control,
	render,
	className,
	...rootProps
}: FormFieldProps<TValues, TName>) {
	return (
		<Controller<TValues, TName>
			name={name}
			control={control}
			render={(props) => (
				<FormFieldErrorProvider error={props.fieldState.error}>
					<Field.Root
						name={props.field.name}
						invalid={props.fieldState.invalid}
						touched={props.fieldState.isTouched}
						dirty={props.fieldState.isDirty}
						className={cn("grid grid-cols-1 content-start gap-2", className)}
						{...rootProps}
					>
						{render(props)}
					</Field.Root>
				</FormFieldErrorProvider>
			)}
		/>
	);
}

export const LABEL_CLASS = "data-invalid:text-destructive";
export const DESCRIPTION_CLASS = textVariants({ tone: "muted" });
export const ERROR_CLASS = cn(textVariants(), "text-destructive");

type StringClassName<TProps> = Omit<TProps, "className"> & {
	className?: string;
};

export function FormLabel({
	className,
	...props
}: StringClassName<Field.Label.Props>) {
	useFormFieldContext("FormLabel");
	return (
		<Field.Label
			data-slot="form-label"
			className={cn(LABEL_CLASS, className)}
			render={<Label />}
			{...props}
		/>
	);
}

/**
 * Labels a select. A click focuses the trigger and does not open the
 * popup, because the label has no `htmlFor` to the trigger button.
 */
export function FormSelectLabel({
	className,
	...props
}: StringClassName<SelectPrimitive.Label.Props>) {
	useFormFieldContext("FormSelectLabel");
	return (
		<SelectPrimitive.Label
			data-slot="form-label"
			className={cn(LABEL_CLASS, className)}
			render={<Label />}
			{...props}
		/>
	);
}

export function FormDescription({
	className,
	...props
}: StringClassName<Field.Description.Props>) {
	useFormFieldContext("FormDescription");
	return (
		<Field.Description
			data-slot="form-description"
			className={cn(DESCRIPTION_CLASS, className)}
			{...props}
		/>
	);
}

/** The react-hook-form error of the field. Renders nothing while it is valid. */
export function FormError({ className }: { className?: string }) {
	const { error } = useFormFieldContext("FormError");
	if (!error?.message) return null;
	return (
		<Field.Error
			match
			data-slot="form-message"
			className={cn(ERROR_CLASS, className)}
		>
			{error.message}
		</Field.Error>
	);
}

export type FormControlSlotProps = Pick<
	ComponentProps<"input">,
	"id" | "aria-labelledby" | "aria-describedby" | "aria-invalid"
>;

function ControlSlot({
	render,
	...props
}: FormControlSlotProps & { render: ReactElement<FormControlSlotProps> }) {
	return useRender({ render, props });
}

/**
 * Gives the child the field's id, label, description, and error ids. Only
 * these props reach it: the input handlers of `Field.Control` break a custom
 * control such as a picker. A Base UI control, such as the OTP field, merges
 * them with the ids it reads from the field. A prop that the child sets
 * itself wins over the one of the field.
 */
export function FieldControl({
	children,
}: {
	children: ReactElement<FormControlSlotProps>;
}) {
	return (
		<Field.Control
			render={(props) => (
				<ControlSlot
					render={children}
					id={props.id}
					aria-labelledby={props["aria-labelledby"]}
					aria-describedby={props["aria-describedby"]}
					{...(props["aria-invalid"] && { "aria-invalid": true })}
				/>
			)}
		/>
	);
}

export function FormControl({
	children,
}: {
	children: ReactElement<FormControlSlotProps>;
}) {
	useFormFieldContext("FormControl");
	return <FieldControl>{children}</FieldControl>;
}
