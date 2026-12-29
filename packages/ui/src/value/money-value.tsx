import type { ComponentProps } from "react";
import { cn } from "../lib/utils";
import { type FormatMoneyOptions, formatMoney } from "./format";
import { NoValue } from "./no-value";

export interface MoneyValueProps
	extends
		Omit<ComponentProps<"span">, "children">,
		Omit<FormatMoneyOptions, "value"> {
	value: FormatMoneyOptions["value"] | null | undefined;
}

export function MoneyValue({
	value,
	currency,
	className,
	...props
}: MoneyValueProps) {
	if (value == null) {
		return <NoValue className={className} {...props} />;
	}
	return (
		<span className={cn("tabular-nums", className)} {...props}>
			{formatMoney({ value, currency })}
		</span>
	);
}
