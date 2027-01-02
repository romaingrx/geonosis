import type { ChangeDetails } from "@geonosis/logic/issues";
import { Segments } from "@geonosis/ui/components/segments";
import { StatusGlyph } from "@geonosis/ui/components/status";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { Trans, useLingui } from "@lingui/react/macro";
import { CommitValue } from "../../../components/commit-value";

/** How much of the issue its newest commits prove. */
export function IssueProof({
	change: { covers, proof },
}: {
	change: Pick<ChangeDetails, "covers" | "proof">;
}) {
	const { t } = useLingui();
	const total = covers.length;
	const proven = covers.filter((cover) => cover.is_proven).length;
	if (total === 0) return null;
	return (
		<PropertyGroup title={t`Proof`}>
			<PropertyRow
				icon={
					<StatusGlyph
						stage={proven === total ? "done" : "pending"}
						decorative
					/>
				}
				end={<Segments total={total} done={proven} />}
			>
				<Trans>
					{proven} of {total} proven
				</Trans>
			</PropertyRow>
			{proof?.code.map(({ repo, commit }) => (
				<PropertyRow key={repo} end={<CommitValue commit={commit} />}>
					{repo}
				</PropertyRow>
			))}
		</PropertyGroup>
	);
}
