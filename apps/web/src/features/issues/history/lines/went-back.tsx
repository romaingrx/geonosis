import { Trans } from "@lingui/react/macro";
import type { LineProps } from "./line";
import { StateLine } from "./state-line";
import { StateName } from "./state-name";

export function WentBackLine({ author, at, change }: LineProps<"went_back">) {
	const from = <StateName state={change.from} />;
	const to = <StateName state={change.to} />;
	return (
		<StateLine to={change.to} at={at}>
			{change.failed ? (
				<Trans>
					{author} sent the issue back after a failure: {from} → {to}
				</Trans>
			) : (
				<Trans>
					{author} sent the issue back: {from} → {to}
				</Trans>
			)}
		</StateLine>
	);
}
