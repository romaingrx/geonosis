import type { VersionInfo } from "@geonosis/api/types";

const LONGEST_PAUSE_MS = 30 * 60 * 1000;

/** What one person saved in one go, from new to old. */
export type Sitting = readonly [VersionInfo, ...VersionInfo[]];

/** The version that was there before somebody started to write this one. What
 *  they wrote in the first sitting starts from the first version. */
export function versionBefore(
	versions: readonly VersionInfo[],
	number: number,
): number | undefined {
	const sittings = sittingsOf(versions);
	const at = sittings.findIndex((sitting) =>
		sitting.some((version) => version.number === number),
	);
	if (at === -1) return undefined;
	const before = sittings[at + 1]?.[0] ?? sittings[at]?.at(-1);
	return before?.number === number ? undefined : before?.number;
}

/** Groups versions, from new to old. A text that is saved while a person types
 *  has one for each pause. */
export function sittingsOf(versions: readonly VersionInfo[]): Sitting[] {
	const sittings: [VersionInfo, ...VersionInfo[]][] = [];
	for (const version of versions) {
		const sitting = sittings.at(-1);
		const after = sitting?.at(-1);
		if (
			sitting !== undefined &&
			after?.by === version.by &&
			Date.parse(after.at) - Date.parse(version.at) < LONGEST_PAUSE_MS
		) {
			sitting.push(version);
		} else {
			sittings.push([version]);
		}
	}
	return sittings;
}
