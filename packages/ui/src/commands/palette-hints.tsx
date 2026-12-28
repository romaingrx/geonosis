import { t } from "@lingui/core/macro";
import { Text } from "../components/text";
import { formatShortcutChips, type Shortcut } from "../lib/shortcut-format";
import { Kbd } from "../ui/kbd";

/** The keys of a palette page that do one job, and that job. */
export interface KeyHint {
	keys: ReadonlyArray<Shortcut>;
	/** The keys are the ends of a range, such as 1–9. */
	range?: true;
	label: string;
}

function hintChip({ keys, range }: KeyHint): string {
	return keys.flatMap((key) => formatShortcutChips(key)).join(range ? "–" : "");
}

const move = (): KeyHint => ({
	keys: ["ArrowUp", "ArrowDown"],
	label: t`Move`,
});
const select = (): KeyHint => ({ keys: ["Enter"], label: t`Select` });
const back = (): KeyHint => ({ keys: ["Backspace"], label: t`Back` });
const close = (): KeyHint => ({ keys: ["Escape"], label: t`Close` });

/** → opens the actions of a record, or the values of a picker. */
export const rootHints = (): KeyHint[] => [
	move(),
	select(),
	{ keys: ["ArrowRight"], label: t`Actions` },
	close(),
];

/** `digits`: whether a digit picks a row now. */
export const pickerHints = (digits: boolean): KeyHint[] => [
	move(),
	select(),
	...(digits
		? [{ keys: ["1", "9"], range: true, label: t`Pick` } satisfies KeyHint]
		: []),
	back(),
	close(),
];

export const actionsHints = (): KeyHint[] => [
	move(),
	select(),
	back(),
	close(),
];

/** The keys of a palette page. A device with no keyboard shows none. */
export function PaletteHints({ hints }: { hints: ReadonlyArray<KeyHint> }) {
	return (
		<div
			aria-hidden
			className="flex h-8 shrink-0 items-center gap-4 border-t px-4 no-keyboard:hidden"
		>
			{hints.map((hint) => (
				<span key={hint.label} className="flex items-center gap-1.5">
					<Kbd>{hintChip(hint)}</Kbd>
					<Text as="span" size="caption" tone="muted">
						{hint.label}
					</Text>
				</span>
			))}
		</div>
	);
}
