import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import type { ChangeDetails } from "@geonosis/logic/issues";
import { type MapDifference, mapQueryOptions } from "@geonosis/logic/maps";
import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { Text } from "@geonosis/ui/components/text";
import { CreateIcon, EditIcon, MinusIcon } from "@geonosis/ui/icons";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FactList, FactRow } from "../../../components/fact-list";
import {
	type DescribedDifference,
	describeDifference,
	differenceKey,
} from "../../maps/difference";
import {
	drawDifference,
	drawingAt,
	type MapView,
	movesShape,
} from "../../maps/drawing";
import { BoxText, boxClass, MapCanvas } from "../../maps/map-canvas";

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
	const missing = proof ? without(planned, proof.map) : [];
	const unplanned = proof ? without(proof.map, planned) : [];
	if (shown.length === 0 && missing.length === 0) {
		return <Section title={title} empty />;
	}
	const isDrawn = movesShape(shown);
	return (
		<Section
			title={title}
			action={
				isDrawn ? (
					<SegmentedControl
						aria-label={t`Show the map`}
						value={view}
						onChange={setView}
						options={[
							{ value: "difference", label: t`Difference` },
							{ value: "before", label: t`Before` },
							{ value: "after", label: t`After` },
						]}
					/>
				) : undefined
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
				{shown.map((difference) => (
					<DifferenceRow
						key={differenceKey(difference)}
						difference={difference}
						note={unplanned.includes(difference) ? t`Not in the plan` : null}
					/>
				))}
				{missing.map((difference) => (
					<DifferenceRow
						key={differenceKey(difference)}
						difference={difference}
						note={t`Planned, but not in the code`}
					/>
				))}
			</FactList>
			<Text as="p" size="caption" tone="muted">
				{proof === null
					? t`This is the plan. No code is proven yet.`
					: missing.length + unplanned.length === 0
						? t`The code does exactly what was planned.`
						: t`The code does not do exactly what was planned.`}
			</Text>
		</Section>
	);
}

function without(
	differences: ReadonlyArray<MapDifference>,
	others: ReadonlyArray<MapDifference>,
): ReadonlyArray<MapDifference> {
	const keys = new Set(others.map((one) => differenceKey(one)));
	return differences.filter((one) => !keys.has(differenceKey(one)));
}

interface DifferenceMapProps {
	client: Client;
	product: string;
	differences: ReadonlyArray<MapDifference>;
	view: MapView;
}

function DifferenceMap({
	client,
	product,
	differences,
	view,
}: DifferenceMapProps) {
	const { t } = useLingui();
	const { data, error, refetch } = useQuery(mapQueryOptions(client, product));
	if (data === undefined) {
		return error ? (
			<QueryError
				error={toDisplayableError(error)}
				onRetry={() => void refetch()}
			/>
		) : (
			<Skeleton className="h-60 w-full" />
		);
	}
	const shape = data?.shape ?? { parts: [], systems: [] };
	return (
		<>
			<MapCanvas drawing={drawingAt(drawDifference(shape, differences), view)}>
				{(box) => (
					<div className={boxClass(box)}>
						<BoxText box={box} />
					</div>
				)}
			</MapCanvas>
			{data === null ? (
				<Text as="p" size="caption" tone="muted">
					{t`No map of this product is saved, so only the change is drawn.`}
				</Text>
			) : null}
		</>
	);
}

const SIGNS: Record<DescribedDifference["sign"], typeof CreateIcon> = {
	added: CreateIcon,
	removed: MinusIcon,
	changed: EditIcon,
};

function DifferenceRow({
	difference,
	note,
}: {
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
		>
			{text}
		</FactRow>
	);
}
