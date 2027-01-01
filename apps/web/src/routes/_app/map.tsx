import {
	mapListQueryOptions,
	mapQueryOptions,
	mapSearchSchema,
} from "@geonosis/logic/maps";
import { MapIcon } from "@geonosis/ui/icons";
import { Skeleton } from "@geonosis/ui/skeleton";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { Page } from "../../components/page";
import { MapBrowser } from "../../features/maps/map-browser";
import { shownProduct } from "../../features/maps/shown-product";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/map")({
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
		const product = shownProduct(deps.product, maps);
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
	const client = useApiClient();
	const { product: asked, part } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { t } = useLingui();
	const { data } = useSuspenseInfiniteQuery(mapListQueryOptions(client));
	const product = shownProduct(asked, data);
	return (
		<Page title={t`Map`} place={product} width="full">
			<MapBrowser
				product={product}
				part={part}
				onProductChange={(next) => void navigate({ search: { product: next } })}
				onPartChange={(next) =>
					void navigate({ search: { product, part: next }, replace: true })
				}
			/>
		</Page>
	);
}

function MapPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
				<Skeleton className="h-96 w-full" />
				<Skeleton className="h-40 w-full max-md:hidden" />
			</div>
		</Page>
	);
}
