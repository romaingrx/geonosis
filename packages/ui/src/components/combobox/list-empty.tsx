import type { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { ComboboxEmpty } from "../../ui/combobox";

/** The "no match" row of a combobox or an autocomplete list. */
export function ComboboxListEmpty({
	children,
}: Pick<ComboboxPrimitive.Empty.Props, "children">) {
	return (
		<ComboboxEmpty className="flex py-6 text-popover-foreground empty:p-0">
			{children}
		</ComboboxEmpty>
	);
}
