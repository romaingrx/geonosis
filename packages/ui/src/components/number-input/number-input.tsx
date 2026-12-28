import type { ComponentProps, ReactNode } from "react";
import { toWireDecimal } from "../../lib/decimal";
import { cn } from "../../lib/utils";
import { Input } from "../../ui/input";
import { Text } from "../text";

export interface NumberInputProps extends Omit<
	ComponentProps<"input">,
	"type" | "prefix"
> {
	/** Adornment rendered left of the input — typically an operator
	 *  glyph (`≥`, `≤`, `=`). Muted by default. */
	prefix?: ReactNode;
	/** Adornment rendered right of the input — typically a unit
	 *  (`min`, `%`). Muted by default. */
	suffix?: ReactNode;
	/** Frame-level extra classes — applied to the outer wrapper, not
	 *  the inner `<input>`. Use `className` for the input itself. */
	frameClassName?: string;
}

/**
 * Numeric `<input>` primitive used by every filter panel that takes a
 * number. Centralises the cross-cutting concerns the design critique
 * surfaced:
 *
 * - `type="text"` + `inputMode="decimal"` — mobile decimal keypads,
 *   no native steppers, and crucially no browser-level locale filter
 *   that would silently strip `,` before our parser ever sees it.
 *   Same pattern Stripe / Linear use for numeric form fields.
 * - `tabular-nums` so digits don't jitter while the user types.
 * - Optional left / right adornments rendered inside a shared
 *   focusable frame; the `<input>` itself loses its own border so
 *   the frame owns focus.
 * - `aria-invalid` flows through to the underlying `<Input>` so
 *   destructive-ring styling lights up on bad input.
 *
 * Locale tolerance — the *parsing* is the caller's job (see
 * `parseLocaleNumber` below) because filter panels handle commit
 * semantics differently per kind. The primitive only deals with what
 * the user sees.
 */
export function NumberInput({
	prefix,
	suffix,
	frameClassName,
	className,
	...inputProps
}: NumberInputProps) {
	if (prefix === undefined && suffix === undefined) {
		return (
			<Input
				type="text"
				inputMode="decimal"
				autoComplete="off"
				className={cn("tabular-nums", className)}
				{...inputProps}
			/>
		);
	}
	return (
		<div
			className={cn(
				"flex h-8 w-full min-w-0 items-center rounded-md border border-input bg-transparent shadow-sm transition-colors max-md:min-h-11 dark:bg-input/30",
				"focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
				"has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]]:ring-destructive/20 dark:has-[input[aria-invalid=true]]:ring-destructive/40",
				frameClassName,
			)}
		>
			{prefix !== undefined && (
				<Text
					as="span"
					aria-hidden="true"
					tone="muted"
					tabular
					className="pr-1 pl-2"
				>
					{prefix}
				</Text>
			)}
			<Input
				type="text"
				inputMode="decimal"
				autoComplete="off"
				className={cn(
					"h-full border-0 bg-transparent tabular-nums shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent",
					prefix !== undefined && "pl-0",
					suffix !== undefined && "pr-0",
					className,
				)}
				{...inputProps}
			/>
			{suffix !== undefined && (
				<Text
					as="span"
					aria-hidden="true"
					size="caption"
					tone="muted"
					className="pr-2 pl-1"
				>
					{suffix}
				</Text>
			)}
		</div>
	);
}

/**
 * The number that a user typed, with the separators that `toWireDecimal`
 * accepts. A blank is `null`. Text that is not a number, or that has more
 * than *maxDecimals* decimals, is `NaN`: in an amount, `1.234` can mean
 * 1234, so the caller must refuse it.
 */
export function parseLocaleNumber(
	raw: string,
	maxDecimals = Number.POSITIVE_INFINITY,
): number | null {
	const decimal = toWireDecimal(raw);
	if (decimal === null) return null;
	const decimals = decimal.split(".")[1]?.length ?? 0;
	return decimals > maxDecimals ? Number.NaN : Number(decimal);
}
