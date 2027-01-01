import { toDisplayableError } from "@geonosis/logic/errors";
import { type MapDifference, mapQueryOptions } from "@geonosis/logic/maps";
import { Text } from "@geonosis/ui/components/text";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";
import { drawDifference, drawingAt, type MapView } from "./drawing";
import { BoxText, boxClass } from "./map-box";
import { MapCanvas } from "./map-canvas";

interface DifferenceMapProps {
	product: string;
	differences: ReadonlyArray<MapDifference>;
	view: MapView;
}

/** The saved map of a product with a change on it. */
export function DifferenceMap({
	product,
	differences,
	view,
}: DifferenceMapProps) {
	const client = useApiClient();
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
