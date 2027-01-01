import type { ChangeDetails } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";

/** What the issue makes true, and whether the newest commits prove it. */
export function CoverList({ covers }: Pick<ChangeDetails, "covers">) {
	const { t } = useLingui();
	const title = t`What must be true`;
	if (covers.length === 0) return <Section title={title} empty />;
	return (
		<Section title={title}>
			<FactList label={title}>
				{covers.map(({ id, text, check, is_proven: isProven }) => (
					<FactRow
						key={id}
						mark={
							<StatusGlyph stage={isProven ? "done" : "pending"} decorative />
						}
						detail={check === null ? null : <InlineMarkdown source={check} />}
						meta={isProven ? t`Proven` : t`Not proven`}
					>
						<InlineMarkdown source={text} />
					</FactRow>
				))}
			</FactList>
		</Section>
	);
}
