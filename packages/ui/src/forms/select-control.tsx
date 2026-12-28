import { Select as SelectPrimitive } from "@base-ui/react/select";
import type { ReactNode, Ref } from "react";
import { retiredOptions } from "../lib/retired-options";
import { cn } from "../lib/utils";
import { Label } from "../ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import { LABEL_CLASS } from "./form-field";

/** One choice of a select. A null value is the empty choice. */
export interface SelectControlOption<V extends string = string> {
	value: V | null;
	label: ReactNode;
}

export interface SelectControlProps<V extends string = string> {
	label: ReactNode;
	/** See `LabeledField`. */
	hideLabel?: boolean;
	value: string | null;
	options: ReadonlyArray<SelectControlOption<V>>;
	onValueChange: (value: V | null) => void;
	/** Opts in to a retired value: a `value` that no option holds shows as
	 *  one more option with this label, until the member picks another. The
	 *  options then must not have an empty choice. */
	retiredLabel?: (value: string) => ReactNode;
	placeholder?: ReactNode;
	inputRef?: Ref<HTMLInputElement>;
	onBlur?: () => void;
	disabled?: boolean;
}

/** A labeled select. The field around it shows its description and its
 *  error. */
export function SelectControl<V extends string = string>({
	label,
	hideLabel = false,
	value,
	options,
	onValueChange,
	retiredLabel,
	placeholder,
	inputRef,
	onBlur,
	disabled,
}: SelectControlProps<V>) {
	const hasEmpty = options.some((option) => option.value === null);
	// Base UI sends null when the selected option leaves the list, as the
	// retired option does after a pick. With an empty choice, that null would
	// replace the pick, and its reason does not tell it from a member action.
	if (retiredLabel !== undefined && hasEmpty) {
		throw new Error("A select with a retired value has no empty choice.");
	}
	const retired =
		retiredLabel === undefined || value === null
			? []
			: retiredOptions([value], options, retiredLabel);
	const items: ReadonlyArray<{ value: string | null; label: ReactNode }> = [
		...options,
		...retired,
	];
	return (
		<Select<string | null>
			value={value}
			items={items}
			inputRef={inputRef}
			onValueChange={(next) => {
				// Base UI sends null after a pick when the option that was
				// selected leaves the list. Only an empty choice means null.
				if (next === null && !hasEmpty) return;
				if (retired.some((option) => option.value === next)) return;
				const picked = options.find((option) => option.value === next);
				if (picked === undefined) {
					throw new Error(`The select has no option "${String(next)}".`);
				}
				onValueChange(picked.value);
			}}
			disabled={disabled}
		>
			<SelectPrimitive.Label
				data-slot="form-label"
				className={cn(LABEL_CLASS, hideLabel && "sr-only")}
				render={<Label />}
			>
				{label}
			</SelectPrimitive.Label>
			<SelectTrigger className="w-full" onBlur={onBlur}>
				<SelectValue placeholder={placeholder} />
			</SelectTrigger>
			<SelectContent>
				{items.map((option) => (
					<SelectItem key={option.value ?? ""} value={option.value}>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
