import { Trans } from "@lingui/react/macro";
import type { LineProps } from "./line";
import { StateLine } from "./state-line";
import { StateName } from "./state-name";

export function AdvancedLine({ author, at, change }: LineProps<"advanced">) {
	const from = <StateName state={change.from} />;
	const to = <StateName state={change.to} />;
	return (
		<StateLine to={change.to} at={at}>
			<Trans>
				{author} moved the issue: {from} → {to}
			</Trans>
		</StateLine>
	);
}
