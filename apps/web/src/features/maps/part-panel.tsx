import type { MapShape } from "@geonosis/logic/maps";
import { AppSheet } from "@geonosis/ui/components/app-sheet";
import { Heading } from "@geonosis/ui/components/heading";
import { Text } from "@geonosis/ui/components/text";
import { useLingui } from "@lingui/react/macro";
import { useRef, useState } from "react";
import { PartFacts } from "./part-facts";

interface PartPanelProps {
	shape: MapShape;
	/** The part that is open. */
	open: string | undefined;
	onSelect: (id: string) => void;
	onClose: () => void;
}

/** The facts of a part beside the map. */
export function PartAside({ shape, open, onSelect }: PartPanelProps) {
	const { t } = useLingui();
	const { target, select } = useSelect<HTMLHeadingElement>(onSelect);
	return (
		<aside aria-label={t`Part`} className="min-w-0 border-l pl-6">
			{open === undefined ? (
				<Text as="p" tone="muted">
					{t`Choose a part to see what it does and promises.`}
				</Text>
			) : (
				<div className="flex flex-col gap-1">
					<Heading
						ref={target}
						tabIndex={-1}
						size="section"
						className="outline-none"
					>
						{open}
					</Heading>
					<PartFacts shape={shape} id={open} onSelect={select} />
				</div>
			)}
		</aside>
	);
}

/** The facts of a part over the map, on a phone. */
export function PartSheet({ shape, open, onSelect, onClose }: PartPanelProps) {
	// The sheet still shows it while it closes.
	const [shown, setShown] = useState(open);
	if (open !== undefined && open !== shown) setShown(open);
	const { target, select } = useSelect<HTMLElement>(onSelect);
	return (
		<AppSheet
			open={open !== undefined}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
			heading={{ title: shown }}
		>
			<section
				ref={target}
				tabIndex={-1}
				aria-label={shown}
				className="p-4 outline-none"
			>
				{shown === undefined ? null : (
					<PartFacts shape={shape} id={shown} onSelect={select} />
				)}
			</section>
		</AppSheet>
	);
}

/** The pressed link goes away with the facts of the part before, so the focus moves. */
function useSelect<T extends HTMLElement>(onSelect: (id: string) => void) {
	const target = useRef<T>(null);
	const select = (id: string) => {
		onSelect(id);
		target.current?.focus();
	};
	return { target, select };
}
