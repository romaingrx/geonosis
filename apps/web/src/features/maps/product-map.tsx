import type { ProductMap as SavedMap } from "@geonosis/logic/maps";
import {
	commandSpec,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { AppSheet } from "@geonosis/ui/components/app-sheet";
import { Heading } from "@geonosis/ui/components/heading";
import { Text } from "@geonosis/ui/components/text";
import { Time } from "@geonosis/ui/components/timezone";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { cn } from "@geonosis/ui/lib/utils";
import { CodeValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { catalog } from "../../commands/catalog";
import { drawMap } from "./drawing";
import { BoxText, boxClass, MapCanvas } from "./map-canvas";
import { PartFacts } from "./part-facts";

const SHORT_HASH = 7;

const SCOPE = catalog.scope("map.part", {
	namespace: "map.part",
	context: "mapPart",
});

interface ProductMapProps {
	map: SavedMap;
	/** The part that is open. */
	part: string | undefined;
	onPartChange: (id: string | undefined) => void;
}

/** The map of one product, with the facts of one part beside it. */
export function ProductMap({ map, part, onPartChange }: ProductMapProps) {
	const { t } = useLingui();
	const isMobile = useIsMobile();
	const drawing = drawMap(map.shape);
	const open = drawing.boxes.find(({ id }) => id === part)?.id;
	const close = () => onPartChange(undefined);
	const facts =
		open === undefined ? null : (
			<PartFacts shape={map.shape} id={open} onSelect={onPartChange} />
		);
	return (
		<div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
			<div className="flex min-w-0 flex-col gap-3">
				<MapCanvas drawing={drawing}>
					{(box) => (
						<button
							type="button"
							aria-pressed={box.id === open}
							onClick={() => onPartChange(box.id === open ? undefined : box.id)}
							className={cn(
								boxClass(box),
								"cursor-pointer transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-foreground",
							)}
						>
							<BoxText box={box} />
						</button>
					)}
				</MapCanvas>
				<Text as="p" size="caption" tone="muted">
					<Trans>
						An arrow means “uses”. A person declared the dotted ones, because
						the code cannot show them.
					</Trans>
				</Text>
				<Text as="p" size="caption" tone="muted">
					<Trans>
						From the commit{" "}
						<CodeValue value={map.commit.slice(0, SHORT_HASH)} />, saved{" "}
						<Time date={map.saved_at} />
					</Trans>
				</Text>
			</div>
			{open === undefined ? null : <CloseCommand onClose={close} />}
			{isMobile ? (
				<AppSheet
					open={open !== undefined}
					onOpenChange={(next) => {
						if (!next) close();
					}}
					heading={{ title: open ?? "" }}
				>
					<div className="p-4">{facts}</div>
				</AppSheet>
			) : (
				<aside aria-label={t`Part`} className="min-w-0 border-l pl-6">
					{open === undefined ? (
						<Text as="p" tone="muted">
							{t`Choose a part to see what it does and promises.`}
						</Text>
					) : (
						<div className="flex flex-col gap-1">
							<Heading size="section">{open}</Heading>
							{facts}
						</div>
					)}
				</aside>
			)}
		</div>
	);
}

/** `Esc` closes only a part that is open. */
function CloseCommand({ onClose }: { onClose: () => void }) {
	useActivateScope(SCOPE);
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, catalog.commands.mapPart.close, { run: onClose }),
	]);
	return null;
}
