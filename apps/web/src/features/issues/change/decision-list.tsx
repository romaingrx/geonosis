import type { Decision } from "@geonosis/logic/issues";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { Time } from "@geonosis/ui/components/timezone";
import { Section } from "@geonosis/ui/patterns/section";
import { Trans, useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";

/** What people were asked. A question that still waits comes first. */
export function DecisionList({
	decisions,
}: {
	decisions: ReadonlyArray<Decision>;
}) {
	const { t } = useLingui();
	const title = t`Decisions`;
	if (decisions.length === 0) return <Section title={title} empty />;
	const open = decisions.filter(({ state }) => state.kind === "open");
	const answered = decisions.filter(({ state }) => state.kind === "answered");
	return (
		<Section title={title}>
			<FactList label={title}>
				{[...open, ...answered.toReversed()].map((decision) => (
					<DecisionRow key={decision.id} decision={decision} />
				))}
			</FactList>
			{open.length > 0 ? (
				<Text as="p" size="caption" tone="muted">
					<Trans>This page cannot send an answer yet.</Trans>
				</Text>
			) : null}
		</Section>
	);
}

function DecisionRow({
	decision: { question, state },
}: {
	decision: Decision;
}) {
	const { t } = useLingui();
	if (state.kind === "open") {
		return (
			<FactRow
				mark={<span className="size-2 rounded-full bg-primary" />}
				meta={<Trans>Waits for {state.asked}</Trans>}
			>
				<strong>{question}</strong>
			</FactRow>
		);
	}
	const { option, reason, by, at } = state.answer;
	const options: Record<string, string> = { yes: t`Yes`, no: t`No` };
	const author =
		by.kind === "person" || by.kind === "geo" ? by.login : "Geonosis";
	return (
		<FactRow
			mark={
				<StatusGlyph
					stage={option === "no" ? "cancelled" : "done"}
					decorative
				/>
			}
			detail={`${options[option] ?? option}: ${reason}`}
			meta={
				<>
					{author}, <Time date={at} format="compact" />
				</>
			}
		>
			{question}
		</FactRow>
	);
}
