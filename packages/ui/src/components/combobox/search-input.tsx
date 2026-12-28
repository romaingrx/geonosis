import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import type { ReactNode } from "react";
import { SearchIcon } from "../../icons";
import { fieldTextClass, textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

/** The search row at the top of a combobox list. */
export function ComboboxSearchInput({
	className,
	leading,
	plain = false,
	...props
}: Omit<ComboboxPrimitive.Input.Props, "className"> & {
	className?: string;
	/** Shows before the text. */
	leading?: ReactNode;
	/** A taller row with no search icon and no divider, for a search that
	 *  is the whole header of its surface, as in the command palette. */
	plain?: boolean;
}) {
	return (
		<div
			data-slot="combobox-search"
			className={cn(
				"flex items-center gap-2",
				plain ? "h-11 px-4" : "h-8 border-b px-3",
			)}
		>
			{!plain && <SearchIcon className="size-4 shrink-0 opacity-50" />}
			{leading}
			<ComboboxPrimitive.Input
				className={cn(
					textVariants(),
					fieldTextClass,
					"flex h-8 w-full rounded-md bg-transparent outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-disabled",
					className,
				)}
				{...props}
			/>
		</div>
	);
}
