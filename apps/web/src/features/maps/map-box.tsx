import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { useLingui } from "@lingui/react/macro";
import type { PlacedBox } from "./layout";

/** The look of a box, for the element that the caller renders. */
export function boxClass({ kind, mark }: PlacedBox): string {
	return cn(
		textVariants({ weight: "medium", leading: "tight" }),
		"flex size-full flex-col items-center justify-center rounded-lg border bg-card px-2 text-center",
		kind === "system" && "border-dashed bg-transparent text-muted-foreground",
		mark === "added" && "border-primary",
		mark === "removed" &&
			"border-dashed bg-transparent text-muted-foreground line-through",
	);
}

export function BoxText({ box: { id, kind, mark } }: { box: PlacedBox }) {
	const { t } = useLingui();
	const note = {
		added: t`New`,
		removed: t`Removed`,
		same: kind === "system" ? t`Outside` : null,
	}[mark];
	return (
		<>
			<span className="max-w-full truncate">{id}</span>
			{note === null ? null : (
				<span
					className={cn(
						textVariants({ size: "caption" }),
						"inline-block",
						mark === "added" ? "text-primary" : "text-muted-foreground",
					)}
				>
					{note}
				</span>
			)}
		</>
	);
}
