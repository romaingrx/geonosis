import type { MapDifference } from "@geonosis/logic/maps";
import { CreateIcon, EditIcon, MinusIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { FactRow, type FactRowSlots } from "../../components/fact-list";
import { type DescribedDifference, describeDifference } from "./difference";

const SIGNS: Record<DescribedDifference["sign"], typeof CreateIcon> = {
	added: CreateIcon,
	removed: MinusIcon,
	changed: EditIcon,
};

/** One difference in words, for a `FactList`. */
export function DifferenceRow({
	difference,
	note,
	...slots
}: FactRowSlots & {
	difference: MapDifference;
	note: string | null;
}) {
	const { i18n } = useLingui();
	const { sign, text, label } = describeDifference(difference, i18n);
	const Icon = SIGNS[sign];
	return (
		<FactRow
			mark={
				<Icon
					className={
						sign === "added"
							? "size-4 text-primary"
							: "size-4 text-muted-foreground"
					}
				/>
			}
			detail={note}
			meta={i18n._(label)}
			{...slots}
		>
			{text}
		</FactRow>
	);
}
