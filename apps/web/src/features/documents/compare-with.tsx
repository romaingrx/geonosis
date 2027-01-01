import { versionsQueryOptions } from "@geonosis/logic/documents";
import { SelectControl } from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";

interface CompareWithProps {
	document: string;
	/** The version on the page. */
	number: number;
	value: number | undefined;
	onChange: (number: number | undefined) => void;
}

export function CompareWith({
	document,
	number,
	value,
	onChange,
}: CompareWithProps) {
	const { t } = useLingui();
	const { data } = useSuspenseQuery(
		versionsQueryOptions(useApiClient(), document),
	);
	const others = data.items.filter((version) => version.number !== number);
	if (others.length === 0) return null;
	return (
		<div className="flex max-w-60 flex-col gap-2">
			<SelectControl
				label={t`Compare with`}
				value={value === undefined ? null : String(value)}
				options={[
					{ value: null, label: t`No other version` },
					...others.map((version) => ({
						value: String(version.number),
						label: t`Version ${version.number}`,
					})),
				]}
				onValueChange={(next) =>
					onChange(next === null ? undefined : Number(next))
				}
			/>
		</div>
	);
}
