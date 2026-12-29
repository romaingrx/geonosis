import { mapListQueryOptions, mapSearchSchema } from "@geonosis/logic/maps";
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
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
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
	loader: async ({ context: { client, queryClient } }) => {
		await queryClient.infiniteQuery({
			...mapListQueryOptions(client),
			staleTime: "static",
		});
	},
	component: MapRoute,
	pendingComponent: MapPending,
});

function MapRoute() {
	const { client } = Route.useRouteContext();
	const { product, part } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { t } = useLingui();
	const { data, hasNextPage, isFetchingNextPage, fetchNextPage } =
		useSuspenseInfiniteQuery(mapListQueryOptions(client));
	const maps = data.pages.flatMap((page) => page.items);
	const map = maps.find((one) => one.product === product) ?? maps[0];
	if (map === undefined) {
		return (
			<Page title={t`Map`} root="map" width="full">
				<EmptyState
					icon={MapIcon}
					title={t`No map yet`}
					description={t`Run “geonosis map save” in the repo of a product to show its map here.`}
				/>
			</Page>
		);
	}
	return (
		<Page title={t`Map`} root="map" place={map.product} width="full">
			<div className="flex flex-col gap-4">
				{maps.length > 1 ? (
					<div className="flex items-center gap-2">
						<Select
							value={map.product}
							onValueChange={(next) =>
								void navigate({ search: { product: next ?? undefined } })
							}
						>
							<SelectTrigger aria-label={t`Product`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{maps.map((one) => (
									<SelectItem key={one.product} value={one.product}>
										{one.product}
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
				) : null}
				<ProductMap
					map={map}
					part={part}
					onPartChange={(next) =>
						void navigate({
							search: { product, part: next },
							replace: true,
						})
					}
				/>
			</div>
		</Page>
	);
}

function MapPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} root="map" width="full">
			<output className="sr-only">{title}</output>
			<Skeleton className="h-96 w-full" />
		</Page>
	);
}
