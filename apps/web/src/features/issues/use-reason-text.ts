import type { AnswerReason } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";

export function useReasonText() {
	const { t } = useLingui();
	return (reason: AnswerReason) =>
		reason.kind === "shown"
			? reason.text
			: t`The reason stays hidden until the issue is closed.`;
}
