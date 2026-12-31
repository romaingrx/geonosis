import { useLingui } from "@lingui/react/macro";

export function useOptionLabel() {
	const { t } = useLingui();
	const labels: Record<string, string> = { yes: t`Yes`, no: t`No` };
	return (option: string) => labels[option] ?? option;
}
