import type { MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import type { z } from "zod";
import { i18n } from "./index";

/** The end of the pattern of a decimal on the wire: `(?:\.\d{0,2})?$/`. */
const DECIMAL_PATTERN = /\(\?:\\\.\\d\{0,(?<decimals>\d+)\}\)\?\$\/$/u;

/** An unset field: `null` for an input that the user cleared, `""` for one
 *  that nobody touched, or a list with no row. */
function isEmpty(input: unknown): boolean {
	return (
		input === null ||
		input === undefined ||
		input === "" ||
		(Array.isArray(input) && input.length === 0)
	);
}

function describe(issue: z.core.$ZodRawIssue): MessageDescriptor | undefined {
	if (isEmpty(issue.input)) return msg`This field is required.`;
	// A decimal is text on the wire, so a number of a form is whole.
	if (
		issue.code === "invalid_type" &&
		(issue.expected === "number" || issue.expected === "int")
	)
		return msg`Enter a whole number.`;
	if (issue.code === "invalid_format" && issue.format === "email")
		return msg`Enter a valid email address.`;
	if (issue.code === "invalid_format" && issue.format === "regex")
		return describePattern(issue.pattern ?? "");
	if (issue.code === "too_small")
		return describeMinimum(issue.origin, Number(issue.minimum));
	if (issue.code === "too_big")
		return describeMaximum(issue.origin, Number(issue.maximum));
	return undefined;
}

function describePattern(pattern: string): MessageDescriptor {
	const decimals = DECIMAL_PATTERN.exec(pattern)?.groups?.["decimals"];
	if (decimals === undefined) return msg`Enter a valid value.`;
	return msg`${plural(Number(decimals), {
		one: "Enter a number with at most # decimal, such as 1234.5.",
		other: "Enter a number with at most # decimals, such as 1234.56.",
	})}`;
}

function describeMinimum(
	origin: string,
	minimum: number,
): MessageDescriptor | undefined {
	switch (origin) {
		case "string":
			return msg`${plural(minimum, {
				one: "Enter at least # character.",
				other: "Enter at least # characters.",
			})}`;
		case "array":
			return msg`${plural(minimum, {
				one: "Choose at least # value.",
				other: "Choose at least # values.",
			})}`;
		case "number":
			return msg`Enter a number of at least ${minimum}.`;
		default:
			return undefined;
	}
}

function describeMaximum(
	origin: string,
	maximum: number,
): MessageDescriptor | undefined {
	switch (origin) {
		case "string":
			return msg`${plural(maximum, {
				one: "Enter at most # character.",
				other: "Enter at most # characters.",
			})}`;
		case "array":
			return msg`${plural(maximum, {
				one: "Choose at most # value.",
				other: "Choose at most # values.",
			})}`;
		case "number":
			return msg`Enter a number of at most ${maximum}.`;
		default:
			return undefined;
	}
}

/**
 * The message of a refused value, in the words of a user. A generated
 * `@geonosis/api` schema states no message, and the locale of Zod names the
 * types and the operators of the library. Only an issue with no message here
 * falls to that locale, and a schema-level `error` still wins over this map.
 */
export const formErrorMap: z.core.$ZodErrorMap = (issue) => {
	const message = describe(issue);
	return message && i18n._(message);
};
