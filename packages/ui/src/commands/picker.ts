import { pushPalettePage } from "./palette-store";
import type { PickerItem, PickerOptions, PickerPage } from "./types";

/** The choices of a picker over a fixed set of values, such as a status. */
export function enumPickerItems<T>(
	values: ReadonlyArray<T>,
	label: (value: T) => string,
	current: T | null,
): PickerItem<T>[] {
	return values.map((value) => ({
		value,
		label: label(value),
		current: value === current,
	}));
}

function definePicker<T>({
	items,
	onSelect,
	...page
}: PickerOptions<T>): PickerPage {
	const rows = items.map(({ value, ...item }, index) => ({
		...item,
		key: String(index),
		select: item.current ? () => {} : () => onSelect(value),
	}));
	return { ...page, rows };
}

/**
 * Opens a palette page that asks for one value. The palette closes before
 * it calls `onSelect`. Opened from a closed palette, the page sits on the
 * root page, so `Backspace` shows the commands.
 */
export function openPicker<T>(options: PickerOptions<T>): void {
	pushPalettePage({ kind: "picker", picker: definePicker(options) });
}

/**
 * The `run` and the `picker` of a command that asks for a value. Spread
 * them into the input of `commandSpec`. The shortcut and the palette row
 * open the picker page, and `SpecMenuItem` shows the same items as a
 * submenu.
 */
export function pickerInput<T>(picker: () => PickerOptions<T>): {
	picker: () => PickerPage;
	run: () => void;
} {
	const page = () => definePicker(picker());
	return {
		picker: page,
		run: () => pushPalettePage({ kind: "picker", picker: page() }),
	};
}
