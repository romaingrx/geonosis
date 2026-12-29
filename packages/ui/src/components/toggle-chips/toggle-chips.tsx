import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { ReactNode } from "react";
import { CheckIcon } from "../../icons";
import { cn } from "../../lib/utils";
import { badgeVariants } from "../../ui/badge";

type ToggleChipProps = Toggle.Props;

/**
 * A chip that a user turns on or off. It has the size and the shape of an
 * outline `Badge`. A chosen chip also shows a check, so its state does not
 * depend on color alone. On a narrow screen it grows to the 44 px target
 * of a finger.
 */
export function ToggleChip({ className, children, ...props }: ToggleChipProps) {
	return (
		<Toggle
			className={cn(
				badgeVariants({ variant: "outline" }),
				"group/toggle-chip h-7 cursor-pointer px-2.5 max-md:min-h-11 max-md:px-3.5",
				"text-muted-foreground hover:bg-accent/50 hover:text-foreground",
				"data-pressed:border-foreground/40 data-pressed:bg-accent data-pressed:text-foreground",
				className,
			)}
			{...props}
		>
			<CheckIcon
				className="hidden size-3 shrink-0 group-data-pressed/toggle-chip:block"
				aria-hidden
			/>
			{children}
		</Toggle>
	);
}

interface ToggleChipsOption<T extends string> {
	value: T;
	label: ReactNode;
}

export interface ToggleChipsProps<T extends string> {
	value: ReadonlyArray<T>;
	options: ReadonlyArray<ToggleChipsOption<T>>;
	/** Receives the selection in the order of `options`. */
	onChange: (value: T[]) => void;
	"aria-label": string;
	className?: string;
}

/** Pick any number of options. The chips wrap onto more lines when needed. */
export function ToggleChips<T extends string>({
	value,
	options,
	onChange,
	"aria-label": ariaLabel,
	className,
}: ToggleChipsProps<T>) {
	return (
		<ToggleGroup<T>
			multiple
			value={value}
			onValueChange={(next) =>
				onChange(
					options
						.map((option) => option.value)
						.filter((option) => next.includes(option)),
				)
			}
			aria-label={ariaLabel}
			className={cn("flex flex-wrap gap-2", className)}
		>
			{options.map((option) => (
				<ToggleChip key={option.value} value={option.value}>
					{option.label}
				</ToggleChip>
			))}
		</ToggleGroup>
	);
}
