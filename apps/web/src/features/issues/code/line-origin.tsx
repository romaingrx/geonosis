import type { LastBuild, OriginIssue } from "@geonosis/logic/issues";
import type { DiffLine } from "@geonosis/ui/components/diff";
import { Trans } from "@lingui/react/macro";
import { LineStory } from "./line-story";
import { OlderLine } from "./older-line";
import { BuildFact, GoalFact, IssueName } from "./origin-facts";
import type { ShownPart } from "./shown-part";

interface LineOriginProps {
	issue: OriginIssue;
	/** What made the new lines. */
	build: LastBuild;
	part: ShownPart;
	line: DiffLine;
}

/** Why a line is there. A new one belongs to the issue on the page. */
export function LineOrigin({ issue, build, part, line }: LineOriginProps) {
	if (line.kind === "old") {
		return (
			<OlderLine
				issue={issue.number}
				part={part}
				path={line.path}
				line={line.before}
			/>
		);
	}
	return (
		<LineStory
			title={
				<Trans>
					New, for <IssueName issue={issue} />
				</Trans>
			}
		>
			<GoalFact goal={issue.goal} />
			<BuildFact issue={issue.number} build={build} />
		</LineStory>
	);
}
