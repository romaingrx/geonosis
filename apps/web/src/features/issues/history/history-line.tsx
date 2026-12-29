import type { IssueEvent, IssueState } from "@geonosis/logic/issues";
import { ActivityEvent, ActivityNote } from "@geonosis/ui/components/activity";
import { ActorAvatar, personInitials } from "@geonosis/ui/components/person";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import { CreateIcon, HelpIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { ISSUE_STATES } from "../issue-state";
import { AuthorName } from "./author-name";
import { IconBullet } from "./icon-bullet";
import { APPROVALS, CAUSES, JOBS, OUTCOMES } from "./labels";
import { PlanLine } from "./plan-changes";

type Change = IssueEvent["change"];
export type RunChange = Extract<Change, { run: string }>;
type OtherChange = Exclude<Change, RunChange>;

export function isRunChange(change: Change): change is RunChange {
	return "run" in change;
}

/** One event on the timeline. */
export function HistoryLine({ event }: { event: IssueEvent }) {
	const { change, at, by } = event;
	if (isRunChange(change)) {
		return (
			<ActivityEvent bullet={<RunBullet change={change} />} time={at}>
				<RunSentence author={<AuthorName author={by} />} change={change} />
			</ActivityEvent>
		);
	}
	return <OtherLine event={event} change={change} />;
}

export function RunBullet({ change }: { change: RunChange }) {
	switch (change.kind) {
		case "run_asked":
			return <StatusGlyph stage="pending" decorative />;
		case "run_started":
		case "run_renewed":
			return <StatusGlyph stage="active" decorative />;
		case "run_ended":
			return <StatusGlyph stage={OUTCOMES[change.outcome].stage} decorative />;
		default:
			return change satisfies never;
	}
}

interface RunSentenceProps {
	author: ReactNode;
	change: RunChange;
}

export function RunSentence({ author, change }: RunSentenceProps) {
	const { i18n } = useLingui();
	const job = <strong>{i18n._(JOBS[change.job])}</strong>;
	switch (change.kind) {
		case "run_asked":
			return (
				<Trans>
					{author} asked for {job}
				</Trans>
			);
		case "run_started":
			return (
				<Trans>
					{author} started {job}
				</Trans>
			);
		case "run_renewed": {
			const from = <Moment date={change.from} />;
			const to = <Moment date={change.to} />;
			return (
				<Trans>
					{author} moved the end of {job}: {from} → {to}
				</Trans>
			);
		}
		case "run_ended": {
			const outcome = <strong>{i18n._(OUTCOMES[change.outcome].label)}</strong>;
			if (change.cause === null) {
				return (
					<Trans>
						{author} ended {job}: {outcome}
					</Trans>
				);
			}
			const cause = i18n._(CAUSES[change.cause]);
			return (
				<Trans>
					{author} ended {job}: {outcome}, {cause}
				</Trans>
			);
		}
		default:
			return change satisfies never;
	}
}

function Moment({ date }: { date: string }) {
	return (
		<strong>
			<Time date={date} format="absolute" showTime tooltip={false} />
		</strong>
	);
}

function State({ state }: { state: IssueState }) {
	const { i18n } = useLingui();
	return <strong>{i18n._(ISSUE_STATES[state].label)}</strong>;
}

function OtherLine({
	event: { at, by },
	change,
}: {
	event: IssueEvent;
	change: OtherChange;
}) {
	const { i18n } = useLingui();
	const author = <AuthorName author={by} />;
	switch (change.kind) {
		case "created":
			return (
				<ActivityEvent bullet={<IconBullet icon={CreateIcon} />} time={at}>
					<Trans>{author} created the issue</Trans>
				</ActivityEvent>
			);
		case "advanced":
		case "went_back": {
			const from = <State state={change.from} />;
			const to = <State state={change.to} />;
			const { stage } = ISSUE_STATES[change.to];
			return (
				<ActivityEvent
					bullet={<StatusGlyph stage={stage} decorative />}
					time={at}
				>
					{change.kind === "advanced" ? (
						<Trans>
							{author} moved the issue: {from} → {to}
						</Trans>
					) : change.failed ? (
						<Trans>
							{author} sent the issue back after a failure: {from} → {to}
						</Trans>
					) : (
						<Trans>
							{author} sent the issue back: {from} → {to}
						</Trans>
					)}
				</ActivityEvent>
			);
		}
		case "reassigned": {
			const from = <strong>{change.from}</strong>;
			const to = <strong>{change.to}</strong>;
			return (
				<ActivityEvent bullet={<AuthorBullet name={change.to} />} time={at}>
					<Trans>
						{author} changed the owner: {from} → {to}
					</Trans>
				</ActivityEvent>
			);
		}
		case "question_reassigned": {
			const from = <strong>{change.from}</strong>;
			const to = <strong>{change.to}</strong>;
			return (
				<ActivityEvent bullet={<IconBullet icon={HelpIcon} />} time={at}>
					<Trans>
						{author} passed a question on: {from} → {to}: {change.question}
					</Trans>
				</ActivityEvent>
			);
		}
		case "dropped": {
			const from = <State state={change.from} />;
			const to = <State state="closed" />;
			return (
				<ActivityNote
					bullet={<AuthorBullet name={by.name} />}
					time={at}
					header={
						<Trans>
							{author} closed the issue without a change: {from} → {to}
						</Trans>
					}
				>
					{change.reason}
				</ActivityNote>
			);
		}
		case "planned":
			return (
				<PlanLine author={author} time={at} from={change.from} to={change.to} />
			);
		case "asked":
			return (
				<ActivityEvent bullet={<IconBullet icon={HelpIcon} />} time={at}>
					<Question author={author} change={change} />
				</ActivityEvent>
			);
		case "answered": {
			const option = <strong>{change.option}</strong>;
			const approval =
				change.topic === "question" ? null : i18n._(APPROVALS[change.topic]);
			return (
				<ActivityNote
					bullet={<AuthorBullet name={by.name} />}
					time={at}
					header={
						approval === null ? (
							<Trans>
								{author} answered {option}: {change.question}
							</Trans>
						) : change.option === "yes" ? (
							<Trans>
								{author} approved {approval}
							</Trans>
						) : (
							<Trans>
								{author} refused {approval}
							</Trans>
						)
					}
				>
					{change.reason}
				</ActivityNote>
			);
		}
		default:
			return change satisfies never;
	}
}

function AuthorBullet({ name }: { name: string }) {
	return (
		<ActorAvatar
			actor={{ kind: "person", person: { initials: personInitials(name) } }}
		/>
	);
}

function Question({
	author,
	change,
}: {
	author: ReactNode;
	change: Extract<OtherChange, { kind: "asked" }>;
}) {
	const { i18n } = useLingui();
	const { question, topic } = change;
	const person = <strong>{change.person}</strong>;
	if (change.person === null) {
		return (
			<Trans>
				{author} asked: {question}
			</Trans>
		);
	}
	if (topic === "question") {
		return (
			<Trans>
				{author} asked {person}: {question}
			</Trans>
		);
	}
	const approval = i18n._(APPROVALS[topic]);
	return (
		<Trans>
			{author} asked {person} to approve {approval}
		</Trans>
	);
}
