import { useLingui } from "@lingui/react/macro";

/** The words of an option. Only `yes` and `no` are the same for every question. */
export function useOptionLabel() {
	const { t } = useLingui();
	const labels: Record<string, string> = { yes: t`Yes`, no: t`No` };
	return (option: string) => labels[option] ?? option;
}
