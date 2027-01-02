import type { ChangeDetails } from "@geonosis/logic/issues";
import { Segments } from "@geonosis/ui/components/segments";
import { StatusGlyph } from "@geonosis/ui/components/status";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { Trans, useLingui } from "@lingui/react/macro";
import { CommitValue } from "../../../components/commit-value";

/** What proves the newest commits. */
export function IssueProof({
	change: { covers, proof, proof_kind: proofKind },
}: {
	change: Pick<ChangeDetails, "covers" | "proof" | "proof_kind">;
}) {
	const { t } = useLingui();
	const total = covers.length;
	const proven = covers.filter((cover) => cover.is_proven).length;
	if (total === 0) return null;
	return (
		<PropertyGroup title={t`Proof`}>
			{proofKind === "hidden_checks" ? (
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
			) : (
				<PropertyRow>
					<Trans>Review and checks of the repo</Trans>
				</PropertyRow>
			)}
			{proof?.code.map(({ repo, commit }) => (
				<PropertyRow key={repo} end={<CommitValue commit={commit} />}>
					{repo}
				</PropertyRow>
			))}
		</PropertyGroup>
	);
}
