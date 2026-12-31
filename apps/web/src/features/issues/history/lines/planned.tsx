import type { Covered, IssuePlan } from "@geonosis/logic/issues";
import type { MapDifference } from "@geonosis/logic/maps";
import {
	ActivityDetailText,
	ActivityDisclosure,
	ActivityEvent,
} from "@geonosis/ui/components/activity";
import { BulletListIcon } from "@geonosis/ui/icons";
import { NoValue } from "@geonosis/ui/value";
import type { I18n } from "@lingui/core";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	type DescribedDifference,
	describeDifference,
} from "../../../maps/difference";
import { PLAN_FIELDS } from "../labels";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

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

const SIGNS: Record<DescribedDifference["sign"], string> = {
	added: "+",
	removed: "−",
	changed: "~",
};

function differenceText(difference: MapDifference, i18n: I18n): string {
	const { sign, text } = describeDifference(difference, i18n);
	return `${SIGNS[sign]} ${text}`;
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

/** A plan opens on what it says. A later one opens only on what is new. */
export function PlannedLine({ author, at, change }: LineProps<"planned">) {
	const { from, to } = change;
	const { i18n } = useLingui();
	const before = from === null ? NOTHING : planTexts(from, i18n);
	const after = planTexts(to, i18n);
	const changed = FIELDS.filter((field) => before[field] !== after[field]);
	const bullet = <IconBullet icon={BulletListIcon} />;
	if (changed.length === 0) {
		return (
			<ActivityEvent bullet={bullet} time={at}>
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
			time={at}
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
