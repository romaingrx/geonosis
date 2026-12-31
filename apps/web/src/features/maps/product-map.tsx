import type { ProductMap as SavedMap } from "@geonosis/logic/maps";
import {
	commandSpec,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { Text } from "@geonosis/ui/components/text";
import { Time } from "@geonosis/ui/components/timezone";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import { useRef } from "react";
import { catalog } from "../../commands/catalog";
import { CommitValue } from "../../components/commit-value";
import { drawMap } from "./drawing";
import { BoxText, boxClass } from "./map-box";
import { MapCanvas } from "./map-canvas";
import { PartAside, PartSheet } from "./part-panel";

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
	const isMobile = useIsMobile();
	const drawing = drawMap(map.shape);
	const open = drawing.boxes.find(({ id }) => id === part)?.id;
	const boxes = useRef(new Map<string, HTMLButtonElement>());
	const close = () => {
		onPartChange(undefined);
		if (open !== undefined) boxes.current.get(open)?.focus();
	};
	const Panel = isMobile ? PartSheet : PartAside;
	return (
		<div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
			<div className="flex min-w-0 flex-col gap-3">
				<MapCanvas drawing={drawing}>
					{(box) => (
						<button
							type="button"
							ref={(element) => {
								if (element === null) return undefined;
								boxes.current.set(box.id, element);
								return () => void boxes.current.delete(box.id);
							}}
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
						From the commit <CommitValue commit={map.commit} />, saved{" "}
						<Time date={map.saved_at} />
					</Trans>
				</Text>
			</div>
			{open === undefined ? null : <CloseCommand onClose={close} />}
			<Panel
				shape={map.shape}
				open={open}
				onSelect={onPartChange}
				onClose={close}
			/>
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
