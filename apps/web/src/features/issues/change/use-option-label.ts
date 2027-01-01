import { useLingui } from "@lingui/react/macro";

export function useOptionLabel() {
	const { t } = useLingui();
	const labels: Record<string, string> = {
		yes: t`Yes`,
		no: t`No`,
		"the change is wrong": t`The change is wrong`,
		"the checks are wrong": t`The checks are wrong`,
	};
	return (option: string) => labels[option] ?? option;
}
