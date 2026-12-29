import type { Client } from "@geonosis/api/client";
import { mapListQueryOptions, mapQueryOptions } from "@geonosis/logic/maps";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { MapIcon } from "@geonosis/ui/icons";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@geonosis/ui/select";
import { useLingui } from "@lingui/react/macro";
import {
	useSuspenseInfiniteQuery,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { ProductMap } from "./product-map";

interface MapBrowserProps {
	client: Client;
	/** None when no product has a map. */
	product: string | undefined;
	/** The part that is open. */
	part: string | undefined;
	onProductChange: (product: string | undefined) => void;
	onPartChange: (part: string | undefined) => void;
}

/** The map of one product, and the choice between them. */
export function MapBrowser({
	client,
	product,
	part,
	onProductChange,
	onPartChange,
}: MapBrowserProps) {
	const { t } = useLingui();
	if (product === undefined) {
		return (
			<EmptyState
				icon={MapIcon}
				title={t`No map yet`}
				description={t`Run “geonosis map save” in the repo of a product to show its map here.`}
			/>
		);
	}
	return (
		<div className="flex flex-col gap-4">
			<ProductPicker
				client={client}
				product={product}
				onProductChange={onProductChange}
			/>
			<MapOfProduct
				client={client}
				product={product}
				part={part}
				onPartChange={onPartChange}
			/>
		</div>
	);
}

function MapOfProduct({
	client,
	product,
	part,
	onPartChange,
}: Pick<MapBrowserProps, "client" | "part" | "onPartChange"> & {
	product: string;
}) {
	const { t } = useLingui();
	const { data: map } = useSuspenseQuery(mapQueryOptions(client, product));
	if (map === null) {
		return (
			<EmptyState
				icon={MapIcon}
				title={t`No map of ${product}`}
				description={t`It has no saved map, or you cannot see this product.`}
			/>
		);
	}
	return <ProductMap map={map} part={part} onPartChange={onPartChange} />;
}

/** Only for a person who can choose between products. */
function ProductPicker({
	client,
	product,
	onProductChange,
}: Pick<MapBrowserProps, "client" | "onProductChange"> & { product: string }) {
	const { t } = useLingui();
	const { data, hasNextPage, isFetchingNextPage, fetchNextPage } =
		useSuspenseInfiniteQuery(mapListQueryOptions(client));
	const products = data.pages.flatMap((page) =>
		page.items.map((map) => map.product),
	);
	if (products.every((one) => one === product)) return null;
	return (
		<div className="flex items-center gap-2">
			<Select
				value={product}
				onValueChange={(next) => onProductChange(next ?? undefined)}
			>
				<SelectTrigger aria-label={t`Product`}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{products.map((one) => (
						<SelectItem key={one} value={one}>
							{one}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<LoadMoreButton
				hasMore={hasNextPage}
				loading={isFetchingNextPage}
				onLoadMore={() => void fetchNextPage()}
			/>
		</div>
	);
}
