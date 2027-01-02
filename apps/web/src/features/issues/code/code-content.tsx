import type {
	Decision,
	Issue,
	PartCode,
	PartDifference,
} from "@geonosis/logic/issues";
import { DiffBrowser } from "@geonosis/ui/components/diff";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { CommitValue } from "../../../components/commit-value";
import { usePreferences } from "../../preferences/embeds";
import { CodeHeader } from "./code-header";
import { CodeNotices } from "./code-notices";
import { LayoutControl } from "./layout-control";
import { MergeAnswer } from "./merge-answer";
import { PartSteps } from "./part-steps";
import { SourceLink } from "./source-link";

interface CodeContentProps {
	issue: Issue;
	decision: Decision["id"];
	parts: ReadonlyArray<PartCode>;
	/** The number of the part to show, from 1. */
	part: number;
}

export function CodeContent({
	issue,
	decision,
	parts,
	part,
}: CodeContentProps) {
	const isMobile = useIsMobile();
	const layout = usePreferences((state) => state.diffLayout);
	const shown = parts[part - 1] ?? parts[0];
	return (
		<>
			<CodeHeader
				title={shown?.difference.title ?? issue.title}
				facts={shown ? <PartFacts difference={shown.difference} /> : undefined}
			>
				<LayoutControl />
				{isMobile ? null : (
					<MergeAnswer key={decision} issue={issue.number} shown={decision} />
				)}
			</CodeHeader>
			<CodeNotices issue={issue.number} shown={decision} parts={parts} />
			{shown ? (
				<DiffBrowser
					key={shown.difference.head}
					files={shown.files}
					isWhole={shown.is_whole}
					source={<SourceLink difference={shown.difference} />}
					layout={layout}
				>
					<PartSteps parts={parts} current={shown} />
				</DiffBrowser>
			) : null}
			{isMobile ? (
				<div className="border-t px-4 py-3 empty:hidden">
					<MergeAnswer key={decision} issue={issue.number} shown={decision} />
				</div>
			) : null}
		</>
	);
}

function PartFacts({ difference }: { difference: PartDifference }) {
	return (
		<MetaRow>
			{difference.repo}
			<CommitValue commit={difference.head} />
			<SourceLink difference={difference} />
		</MetaRow>
	);
}
