import { useLingui } from "@lingui/react/macro";

export function useReasonText() {
	const { t } = useLingui();
	return (reason: string | null) =>
		reason ?? t`The reason stays hidden until the issue is closed.`;
}
