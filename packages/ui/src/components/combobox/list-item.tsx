import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

type ComboboxListItemProps = Omit<ComboboxPrimitive.Item.Props, "className"> & {
	className?: string;
};

/** One row of a combobox or an autocomplete list. On a phone, a row is
 *  44 px high at least. */
export function ComboboxListItem({
	className,
	...props
}: ComboboxListItemProps) {
	return (
		<ComboboxPrimitive.Item
			data-slot="combobox-list-item"
			className={cn(
				textVariants(),
				"group/item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-disabled data-highlighted:bg-accent data-highlighted:text-accent-foreground max-md:min-h-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-']):not([data-slot=checkbox]_svg)]:text-muted-foreground",
				className,
			)}
			{...props}
		/>
	);
}
