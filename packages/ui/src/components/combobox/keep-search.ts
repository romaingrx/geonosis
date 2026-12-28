import type { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";

/**
 * An `onInputValueChange` that keeps the typed search when an item is
 * pressed. In multiple mode, Base UI clears the input on a pick.
 */
export function keepSearchOnItemPress(setSearch: (search: string) => void) {
	return (
		value: string,
		details: ComboboxPrimitive.Root.ChangeEventDetails,
	) => {
		if (details.isItemPress) {
			details.cancel();
			return;
		}
		setSearch(value);
	};
}
