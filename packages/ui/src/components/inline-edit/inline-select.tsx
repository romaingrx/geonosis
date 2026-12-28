import { type ReactNode, useState } from "react";
import { LoaderCircleIcon } from "../../icons";
import { cn } from "../../lib/utils";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../../ui/select";

export interface InlineSelectOption<T extends string | null> {
	value: T;
	label: ReactNode;
}

export interface InlineSelectProps<T extends string | null> {
	value: T;
	options: readonly InlineSelectOption<T>[];
	onChange: (next: T) => void | Promise<void>;
	disabled?: boolean;
	size?: "sm" | "default";
	triggerClassName?: string;
	ariaLabel: string;
	/** Shows the value as this node, for example a pill, in a trigger
	 *  without a field border. Without it, the trigger is a select field. */
	renderValue?: (value: T) => ReactNode;
}

/**
 * Select bound to an async mutation. Shows a spinner while the save is
 * in flight and locks interaction; swaps back to the normal trigger on
 * success. On failure it re-throws; the caller is expected to surface
 * the error (toast, inline message).
 */
export function InlineSelect<T extends string | null>({
	value,
	options,
	onChange,
	disabled = false,
	size = "sm",
	triggerClassName,
	ariaLabel,
	renderValue,
}: InlineSelectProps<T>) {
	const [isPending, setIsPending] = useState(false);

	async function handleChange(next: T | null) {
		if (next === value) return;
		const picked = options.find((option) => option.value === next);
		if (picked === undefined) {
			throw new Error(`InlineSelect has no option for ${String(next)}.`);
		}
		setIsPending(true);
		try {
			await onChange(picked.value);
		} catch (error) {
			setIsPending(false);
			throw error;
		}
		setIsPending(false);
	}

	return (
		<Select
			value={value}
			items={options}
			onValueChange={handleChange}
			disabled={disabled || isPending}
		>
			<SelectTrigger
				aria-label={ariaLabel}
				size={size}
				className={cn(
					renderValue === undefined
						? "min-w-32"
						: "touch-hit-area relative -mx-1 gap-1 border-transparent bg-transparent px-1 py-0.5 shadow-none hover:bg-accent data-[size=sm]:h-auto max-md:min-h-11 dark:bg-transparent dark:hover:bg-accent",
					triggerClassName,
				)}
			>
				{isPending ? (
					<LoaderCircleIcon className="size-3.5 animate-spin text-muted-foreground" />
				) : null}
				{renderValue === undefined ? <SelectValue /> : renderValue(value)}
			</SelectTrigger>
			<SelectContent>
				{options.map((option) => (
					<SelectItem key={String(option.value)} value={option.value}>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
