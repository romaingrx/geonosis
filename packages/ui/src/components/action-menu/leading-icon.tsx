import type { IconLike } from "../../icons";

/**
 * Fixed-size span that renders a menu-item leading icon. The slot's
 * outer bounds are identical regardless of which icon fills it, so the
 * text after it aligns across rows even when icons (Copy, ArrowUpRight,
 * Trash2, …) have very different visual widths. Without an icon, the
 * slot stays empty, so a row without an icon aligns too.
 */
export function LeadingIcon({ icon: Icon }: { icon: IconLike | undefined }) {
	return (
		<span
			aria-hidden
			className="inline-flex size-4 shrink-0 items-center justify-center"
		>
			{Icon && <Icon className="size-4" />}
		</span>
	);
}

/**
 * A list of choices reserves the icon slot on every row when one of its
 * rows has an icon. A list without icons has no empty indent.
 */
export function hasIconSlot(
	rows: ReadonlyArray<{ icon?: IconLike | undefined }>,
): boolean {
	return rows.some((row) => row.icon !== undefined);
}
