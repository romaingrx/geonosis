import type { Covered, IssuePlan, MapDifference } from "@geonosis/logic/issues";
import {
	ActivityDetailText,
	ActivityDisclosure,
	ActivityEvent,
} from "@geonosis/ui/components/activity";
import { BulletListIcon } from "@geonosis/ui/icons";
import { NoValue } from "@geonosis/ui/value";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { IconBullet } from "./icon-bullet";
import { PLAN_FIELDS } from "./labels";

type Field = keyof IssuePlan;
type Texts = Record<Field, string>;

const FIELDS: ReadonlyArray<Field> = [
	"goal",
	"covers",
	"repos",
	"map_change",
	"blocked_by",
];

function coveredText(covered: Covered): string {
	switch (covered.kind) {
		case "criterion":
			return `${covered.id} v${covered.revision}`;
		case "promise":
			return covered.text;
		default:
			return covered satisfies never;
	}
}

function linkText(from: string, to: string, i18n: I18n): string {
	return i18n._(msg`${from} uses ${to}`);
}

function differenceText(difference: MapDifference, i18n: I18n): string {
	switch (difference.kind) {
		case "part_added":
			return `+ ${difference.part}`;
		case "part_removed":
			return `− ${difference.part}`;
		case "link_added":
			return `+ ${linkText(difference.from, difference.to, i18n)}`;
		case "link_removed":
			return `− ${linkText(difference.from, difference.to, i18n)}`;
		case "interface_changed":
			return `~ ${difference.part}`;
		case "library_added":
			return `+ ${difference.part}: ${difference.library}`;
		case "library_removed":
			return `− ${difference.part}: ${difference.library}`;
		case "promise_changed":
			return difference.text
				? `~ ${difference.text}`
				: `− ${difference.promise}`;
		case "safeguard_changed":
			return `~ ${difference.file}`;
		default:
			return difference satisfies never;
	}
}

const issueNumber = (number: number) => `#${number}`;

const listed = (texts: string[]) => texts.toSorted().join(", ");

/** An empty text means that the plan has nothing there. Only the order of the
 *  repos says something: they land in it. */
function planTexts(plan: IssuePlan, i18n: I18n): Texts {
	return {
		goal: plan.goal === null ? "" : issueNumber(plan.goal),
		covers: listed(plan.covers.map(coveredText)),
		repos: plan.repos.join(", "),
		map_change: listed(
			plan.map_change.map((difference) => differenceText(difference, i18n)),
		),
		blocked_by: listed(plan.blocked_by.map(issueNumber)),
	};
}

const NOTHING: Texts = {
	goal: "",
	covers: "",
	repos: "",
	map_change: "",
	blocked_by: "",
};

interface PlanLineProps {
	author: ReactNode;
	time: string;
	from: IssuePlan | null;
	to: IssuePlan;
}

/** A plan opens on what it says. A later one opens only on what is new. */
export function PlanLine({ author, time, from, to }: PlanLineProps) {
	const { i18n } = useLingui();
	const before = from === null ? NOTHING : planTexts(from, i18n);
	const after = planTexts(to, i18n);
	const changed = FIELDS.filter((field) => before[field] !== after[field]);
	const bullet = <IconBullet icon={BulletListIcon} />;
	if (changed.length === 0) {
		return (
			<ActivityEvent bullet={bullet} time={time}>
				{from === null ? (
					<Trans>{author} made an empty plan</Trans>
				) : (
					<Trans>{author} made the same plan again</Trans>
				)}
			</ActivityEvent>
		);
	}
	return (
		<ActivityDisclosure
			bullet={bullet}
			time={time}
			summary={
				from === null ? (
					<Trans>{author} made the plan</Trans>
				) : (
					<Trans>{author} changed the plan</Trans>
				)
			}
		>
			{changed.map((field) => (
				<ActivityDetailText key={field} label={i18n._(PLAN_FIELDS[field])}>
					{from === null ? null : (
						<>
							<Side text={before[field]} /> →{" "}
						</>
					)}
					<Side text={after[field]} />
				</ActivityDetailText>
			))}
		</ActivityDisclosure>
	);
}

function Side({ text }: { text: string }) {
	const { t } = useLingui();
	return text === "" ? <NoValue label={t`None`} /> : text;
}
