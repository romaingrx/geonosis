import type { FormControlSlotProps } from "./form-field";

/** The frame of an editor in a form: the border and the focus ring of an input. */
export const EDITOR_FIELD_CLASS =
	"w-full rounded-md border border-input bg-transparent px-3 py-2 shadow-sm transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive dark:bg-input/30";

/** The attributes of the editable element. They link the label, the description, and the error of the field. */
export function editorAttributes({
	id,
	"aria-labelledby": labelledBy,
	"aria-describedby": describedBy,
	"aria-invalid": invalid,
}: FormControlSlotProps): Record<string, string> {
	return {
		...(id && { id }),
		...(describedBy && { "aria-describedby": describedBy }),
		...(labelledBy && { "aria-labelledby": labelledBy }),
		"aria-invalid": String(invalid === true || invalid === "true"),
		"aria-multiline": "true",
	};
}
