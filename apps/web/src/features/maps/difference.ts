import type { MapDifference } from "@geonosis/logic/maps";
import type { I18n, MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

type Sign = "added" | "removed" | "changed";

export interface DescribedDifference {
	sign: Sign;
	/** What it is about, such as the name of a part. */
	text: string;
	label: MessageDescriptor;
}

const linkText = (from: string, to: string, i18n: I18n) =>
	i18n._(msg`${from} uses ${to}`);

export function describeDifference(
	difference: MapDifference,
	i18n: I18n,
): DescribedDifference {
	switch (difference.kind) {
		case "part_added":
			return {
				sign: "added",
				text: difference.part,
				label: msg`New part or system`,
			};
		case "part_removed":
			return {
				sign: "removed",
				text: difference.part,
				label: msg`Removed part or system`,
			};
		case "link_added":
			return {
				sign: "added",
				text: linkText(difference.from, difference.to, i18n),
				label: msg`New link`,
			};
		case "link_removed":
			return {
				sign: "removed",
				text: linkText(difference.from, difference.to, i18n),
				label: msg`Removed link`,
			};
		case "interface_changed":
			return {
				sign: "changed",
				text: difference.part,
				label: msg`Changed interface`,
			};
		case "library_added":
			return {
				sign: "added",
				text: `${difference.part}: ${difference.library}`,
				label: msg`New library`,
			};
		case "library_removed":
			return {
				sign: "removed",
				text: `${difference.part}: ${difference.library}`,
				label: msg`Removed library`,
			};
		case "promise_changed":
			return difference.text == null
				? {
						sign: "removed",
						text: difference.promise,
						label: msg`Removed promise`,
					}
				: {
						sign: "changed",
						text: difference.text,
						label: msg`New or changed promise`,
					};
		case "safeguard_changed":
			return {
				sign: "changed",
				text: difference.file,
				label: msg`Changed safeguard`,
			};
		default:
			return difference satisfies never;
	}
}

/** Two differences that say the same have the same key. */
export const differenceKey = (difference: MapDifference): string =>
	JSON.stringify(
		Object.entries(difference).toSorted(([a], [b]) => a.localeCompare(b)),
	);
