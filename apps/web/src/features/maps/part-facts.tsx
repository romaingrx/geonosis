import type { MapPart, MapShape } from "@geonosis/logic/maps";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { inlineLinkClass, textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Section } from "@geonosis/ui/patterns/section";
import { CodeValue } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";

interface PartFactsProps {
	shape: MapShape;
	id: string;
	onSelect: (id: string) => void;
}

/** What the map says about one part or one system outside. */
export function PartFacts({ shape, id, onSelect }: PartFactsProps) {
	const { t } = useLingui();
	const part = shape.parts.find((one) => one.id === id);
	const system = shape.systems.find((one) => one.id === id);
	const usedBy = shape.parts
		.filter(({ uses, calls }) => uses.includes(id) || calls.includes(id))
		.map((one) => one.id);
	return (
		<div className="flex flex-col gap-6">
			<Text as="p" tone="muted">
				{part?.purpose ?? system?.purpose}
			</Text>
			{part ? (
				<Section size="label" tone="muted" title={t`Owner`}>
					<Text as="p">{part.owner}</Text>
				</Section>
			) : null}
			{part ? (
				<Links
					title={t`Uses`}
					ids={[...part.uses, ...part.calls]}
					onSelect={onSelect}
				/>
			) : null}
			<Links title={t`Used by`} ids={usedBy} onSelect={onSelect} />
			{part ? <Promises promises={part.promises} /> : null}
		</div>
	);
}

function Links({
	title,
	ids,
	onSelect,
}: {
	title: string;
	ids: ReadonlyArray<string>;
	onSelect: (id: string) => void;
}) {
	const { t } = useLingui();
	return (
		<Section size="label" tone="muted" title={title}>
			{ids.length === 0 ? (
				<Text as="p" tone="muted">{t`Nothing`}</Text>
			) : (
				<ul className="flex flex-col gap-1">
					{ids.map((id) => (
						<li key={id} className={textVariants()}>
							<button
								type="button"
								className={cn(
									inlineLinkClass,
									"touch-hit-area relative cursor-pointer",
								)}
								onClick={() => onSelect(id)}
							>
								{id}
							</button>
						</li>
					))}
				</ul>
			)}
		</Section>
	);
}

function Promises({ promises }: Pick<MapPart, "promises">) {
	const { t } = useLingui();
	const title = t`Promises`;
	return (
		<Section size="label" tone="muted" title={title}>
			{promises.length === 0 ? (
				<Text as="p" tone="muted">{t`Nothing`}</Text>
			) : (
				<FactList label={title}>
					{promises.map(({ id, text, check }) => (
						<FactRow
							key={id}
							mark={
								<StatusGlyph stage={check ? "done" : "pending"} decorative />
							}
							detail={
								check ? (
									<CodeValue value={check} className="break-all" />
								) : (
									t`No test guards it`
								)
							}
						>
							{text}
						</FactRow>
					))}
				</FactList>
			)}
		</Section>
	);
}
