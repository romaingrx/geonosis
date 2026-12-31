import type { Client } from "@geonosis/api/client";
import type { Decision } from "@geonosis/logic/issues";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList } from "../../../components/fact-list";
import { AnsweredDecision } from "./answered-decision";
import { OpenDecision } from "./open-decision";
import { UnsentDraft } from "./unsent-draft";
import { useDrafts } from "./use-drafts";

interface DecisionListProps {
	client: Client;
	/** The number of the issue that the decisions are about. */
	issue: number;
	decisions: ReadonlyArray<Decision>;
}

/** What people were asked. A question that still waits comes first. */
export function DecisionList({ client, issue, decisions }: DecisionListProps) {
	const { t } = useLingui();
	const { drafts, write } = useDrafts();
	const title = t`Decisions`;
	const open = decisions.flatMap((decision) =>
		decision.state.kind === "open"
			? [{ decision, asked: decision.state.asked }]
			: [],
	);
	const answered = decisions.flatMap(({ id, question, state }) =>
		state.kind === "answered" ? [{ id, question, answer: state.answer }] : [],
	);
	const isOpen = (id: string) =>
		open.some(({ decision }) => decision.id === id);
	const unsent = drafts.filter(({ id }) => !isOpen(id));
	if (decisions.length === 0 && unsent.length === 0) {
		return <Section title={title} empty />;
	}
	return (
		<Section title={title}>
			<FactList label={title}>
				{open.map(({ decision, asked }, index) => (
					<OpenDecision
						key={decision.id}
						client={client}
						issue={issue}
						decision={decision}
						asked={asked}
						isMain={index === 0}
						draft={drafts.find(({ id }) => id === decision.id)?.reason ?? null}
						onDraft={(reason) => write(decision, reason)}
					/>
				))}
				{answered.toReversed().map(({ id, question, answer }) => (
					<AnsweredDecision key={id} question={question} answer={answer} />
				))}
			</FactList>
			<output className="flex flex-col gap-3 empty:hidden">
				{unsent.map((draft) => (
					<UnsentDraft key={draft.id} draft={draft} />
				))}
			</output>
		</Section>
	);
}
