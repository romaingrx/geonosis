import {
	mapListQueryOptions,
	mapQueryOptions,
	mapSearchSchema,
} from "@geonosis/logic/maps";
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
import { Skeleton } from "@geonosis/ui/skeleton";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
	useSuspenseInfiniteQuery,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { Page } from "../components/page";
import { ProductMap } from "../features/maps/product-map";

export const Route = createFileRoute("/map")({
	staticData: {
		destination: {
			title: msg`Map`,
			icon: MapIcon,
			command: catalog.commands.global.goToMap,
		},
	},
	validateSearch: mapSearchSchema,
	loaderDeps: ({ search: { product } }) => ({ product }),
	loader: async ({ context: { client, queryClient }, deps }) => {
		const maps = await queryClient.infiniteQuery({
			...mapListQueryOptions(client),
			staleTime: "static",
		});
		const product = deps.product ?? maps.pages[0]?.items[0]?.product;
		if (product !== undefined) {
			await queryClient.query({
				...mapQueryOptions(client, product),
				staleTime: "static",
			});
		}
	},
	component: MapRoute,
	pendingComponent: MapPending,
});

function MapRoute() {
	const { client } = Route.useRouteContext();
	const search = Route.useSearch();
	const { t } = useLingui();
	const { data } = useSuspenseInfiniteQuery(mapListQueryOptions(client));
	const product = search.product ?? data.pages[0]?.items[0]?.product;
	return (
		<Page title={t`Map`} root="map" place={product} width="full">
			{product === undefined ? (
				<EmptyState
					icon={MapIcon}
					title={t`No map yet`}
					description={t`Run “geonosis map save” in the repo of a product to show its map here.`}
				/>
			) : (
				<div className="flex flex-col gap-4">
					<ProductPicker product={product} />
					<MapOfProduct product={product} />
				</div>
			)}
		</Page>
	);
}

function MapOfProduct({ product }: { product: string }) {
	const { client } = Route.useRouteContext();
	const { part } = Route.useSearch();
	const navigate = Route.useNavigate();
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
	return (
		<ProductMap
			map={map}
			part={part}
			onPartChange={(next) =>
				void navigate({ search: { product, part: next }, replace: true })
			}
		/>
	);
}

/** Only for a person who can choose between products. */
function ProductPicker({ product }: { product: string }) {
	const { client } = Route.useRouteContext();
	const navigate = Route.useNavigate();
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
				onValueChange={(next) =>
					void navigate({ search: { product: next ?? undefined } })
				}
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

function MapPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} root="map" width="full">
			<output className="sr-only">{title}</output>
			<div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
				<Skeleton className="h-96 w-full" />
				<Skeleton className="h-40 w-full max-md:hidden" />
			</div>
		</Page>
	);
}
