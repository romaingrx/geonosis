import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { CircleIcon } from "lucide-react";
import { cn } from "../lib/utils";

function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
	return (
		<RadioGroupPrimitive
			data-slot="radio-group"
			className={cn("grid gap-3", className)}
			{...props}
		/>
	);
}

function RadioGroupItem({ className, ...props }: RadioPrimitive.Root.Props) {
	return (
		<RadioPrimitive.Root
			data-slot="radio-group-item"
			className={cn(
				"touch-hit-area relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-control text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-disabled:cursor-not-allowed data-disabled:opacity-disabled dark:aria-invalid:ring-destructive/40",
				className,
			)}
			{...props}
		>
			<RadioPrimitive.Indicator
				data-slot="radio-group-indicator"
				className="relative flex items-center justify-center"
			>
				<CircleIcon className="absolute top-1/2 left-1/2 size-2 -translate-1/2 fill-foreground" />
			</RadioPrimitive.Indicator>
		</RadioPrimitive.Root>
	);
}

/**
 * A visual radio circle with no behavior. Use it in a row whose parent
 * owns the click and the selection, such as a combobox row.
 */
function RadioDot({ checked }: { checked: boolean }) {
	return (
		<span
			aria-hidden="true"
			data-checked={checked || undefined}
			className={cn(
				"relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-control text-foreground transition-colors data-checked:border-foreground",
			)}
		>
			{checked && (
				<CircleIcon className="absolute top-1/2 left-1/2 size-2 -translate-1/2 fill-foreground" />
			)}
		</span>
	);
}

export { RadioGroup, RadioGroupItem, RadioDot };
