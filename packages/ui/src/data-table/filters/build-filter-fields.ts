import type { FilterKind } from "@geonosis/contracts/filters";
import { MissingFilterFieldError } from "./errors";
import type { UiFilterField } from "./kinds";

/** The wire half of a filter: a `FilterSpec` from `@geonosis/logic/lists`. */
interface WireFilter {
	readonly key: string;
	readonly kind: FilterKind;
}

/** The presentation half of a filter: its field without the wire data. */
type FilterFieldDecoration<K extends FilterKind> = Omit<
	Extract<UiFilterField, { kind: K }>,
	"key" | "kind"
>;

/**
 * One decoration for each spec key. A missing key, an extra key, or a
 * decoration of the wrong kind fails the type check. A spec array
 * without literal keys resolves to `never`, because it would turn the
 * record into an index signature and lose the check.
 */
type FilterFieldDecorations<TSpecs extends ReadonlyArray<WireFilter>> =
	string extends TSpecs[number]["key"]
		? never
		: {
				[S in TSpecs[number] as S["key"]]: FilterFieldDecoration<S["kind"]>;
			};

/** The filter fields of a list, in spec order. */
export function buildFilterFields<
	const TSpecs extends ReadonlyArray<WireFilter>,
>(
	specs: TSpecs,
	decorations: FilterFieldDecorations<TSpecs>,
): ReadonlyArray<UiFilterField> {
	const byKey: Readonly<Record<string, FilterFieldDecoration<FilterKind>>> =
		decorations;
	return specs.map((spec) => {
		const decoration = byKey[spec.key];
		if (!decoration) throw new MissingFilterFieldError(spec.key);
		return { ...decoration, key: spec.key, kind: spec.kind };
	});
}
