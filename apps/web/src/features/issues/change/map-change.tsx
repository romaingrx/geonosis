import type { Client } from "@geonosis/api/client";
import type { ChangeDetails } from "@geonosis/logic/issues";
import type { MapDifference } from "@geonosis/logic/maps";
import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { FactList } from "../../../components/fact-list";
import { comparePlan, type Match } from "../../maps/comparison";
import { DifferenceMap } from "../../maps/difference-map";
import { DifferenceRow } from "../../maps/difference-row";
import { type MapView, movesShape } from "../../maps/drawing";

interface MapChangeProps {
	client: Client;
	product: string;
	planned: ReadonlyArray<MapDifference>;
	proof: ChangeDetails["proof"];
}

/** What the change does to the map: what the code does once it is proven, and what is
 *  planned until then. */
export function MapChange({ client, product, planned, proof }: MapChangeProps) {
	const { t } = useLingui();
	const [view, setView] = useState<MapView>("difference");
	const title = proof ? t`What moved on the map` : t`What will move on the map`;
	const shown = proof?.map ?? planned;
	const rows = comparePlan(planned, shown);
	if (rows.length === 0) return <Section title={title} empty />;
	const isDrawn = movesShape(shown);
	const notes: Record<Match, string | null> = {
		same: null,
		unplanned: t`Not in the plan`,
		missing: t`Planned, but not in the code`,
	};
	return (
		<Section
			title={title}
			action={
				isDrawn ? <ViewSwitch value={view} onChange={setView} /> : undefined
			}
		>
			{isDrawn ? (
				<DifferenceMap
					client={client}
					product={product}
					differences={shown}
					view={view}
				/>
			) : null}
			<FactList label={title}>
				{rows.map(({ key, difference, match }) => (
					<DifferenceRow
						key={key}
						difference={difference}
						note={notes[match]}
					/>
				))}
			</FactList>
			<Text as="p" size="caption" tone="muted">
				{proof === null
					? t`This is the plan. No code is proven yet.`
					: rows.every(({ match }) => match === "same")
						? t`The code does exactly what was planned.`
						: t`The code does not do exactly what was planned.`}
			</Text>
		</Section>
	);
}

function ViewSwitch({
	value,
	onChange,
}: {
	value: MapView;
	onChange: (view: MapView) => void;
}) {
	const { t } = useLingui();
	return (
		<SegmentedControl
			aria-label={t`Show the map`}
			value={value}
			onChange={onChange}
			options={[
				{ value: "difference", label: t`Difference` },
				{ value: "before", label: t`Before` },
				{ value: "after", label: t`After` },
			]}
		/>
	);
}
