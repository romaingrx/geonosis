/** The elements that a person types in or picks a value from. */
export const TEXT_FIELDS =
	"input:not([type=button], [type=reset], [type=submit]), select, textarea, [contenteditable]:not([contenteditable=false])";

/**
 * Keys that a text field edits or moves with, also with `Mod` held. `[`
 * and `]` are here so that the history commands do not take `Mod+[` and
 * `Mod+]` from a person who types. A text field gives other `Mod` and
 * `Escape` shortcuts to the command.
 */
const TEXT_FIELD_KEYS: ReadonlySet<string> = new Set([
	"Backspace",
	"Delete",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
	"Home",
	"End",
	"PageUp",
	"PageDown",
	"A",
	"C",
	"V",
	"X",
	"Y",
	"Z",
	"[",
	"]",
]);

const ARROW_CONTROLS =
	"[role=combobox], [role=listbox], [role=menuitem], [role=option], [role=radio], [role=slider], [role=spinbutton]";
// A popup trigger opens its popup with Up and Down. A tab of a tab list
// moves with Left and Right.
const UP_DOWN_CONTROLS = `[aria-haspopup], ${ARROW_CONTROLS}`;
const SIDE_ARROW_CONTROLS = `${ARROW_CONTROLS}, [role=tab]`;

/**
 * The keys that a focused control uses itself, and the controls that use
 * them. A key binding on one of these keys gives the key to them. TSH has
 * its own list, but it also gives Shift+Arrow to a toolbar and letters to
 * a select, so a single-key shortcut does not use it.
 */
const CONTROL_KEYS: ReadonlyMap<string, string> = new Map([
	[
		"Space",
		"button, summary, [role=button], [role=checkbox], [role=menuitem], [role=option], [role=radio], [role=switch], [role=tab]",
	],
	[
		"Enter",
		"a[href], button, input[type=button], input[type=reset], input[type=submit], summary, [role=button], [role=checkbox], [role=combobox], [role=gridcell], [role=link], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=radio], [role=row], [role=switch], [role=tab], [role=treeitem]",
	],
	["ArrowDown", UP_DOWN_CONTROLS],
	["ArrowUp", UP_DOWN_CONTROLS],
	["ArrowLeft", SIDE_ARROW_CONTROLS],
	["ArrowRight", SIDE_ARROW_CONTROLS],
]);

export interface KeyModifiers {
	ctrl: boolean;
	meta: boolean;
}

/** The selector of the focused elements that keep `key` with `modifiers`
 *  for themselves. `key` is a TSH key name, such as `Space`. */
export function controlsThatUseKey(
	key: string,
	{ ctrl, meta }: KeyModifiers,
): string | null {
	const textFieldUsesKey =
		TEXT_FIELD_KEYS.has(key) || (!ctrl && !meta && key !== "Escape");
	const control = CONTROL_KEYS.get(key);
	const controls = [
		...(textFieldUsesKey ? [TEXT_FIELDS] : []),
		...(control === undefined ? [] : [control]),
	];
	return controls.length > 0 ? controls.join(", ") : null;
}

/** True when the target of `event` is inside an element of `controls`. */
export function targetUsesKey(
	event: Pick<KeyboardEvent, "target">,
	controls: string | null,
): boolean {
	return (
		controls !== null &&
		event.target instanceof Element &&
		event.target.closest(controls) !== null
	);
}

const SIDE_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight"]);
// oxlint-disable-next-line lingui/no-unlocalized-strings -- a key name, not text that a person reads.
const SPACE_KEY = "Space";

/** True when a box between `target` and `root` scrolls sideways, such as a
 *  wide table: the side arrows scroll it. */
function inSidewaysScroller(target: Element, root: Element): boolean {
	for (
		let box: Element | null = target;
		box !== null && box !== root;
		box = box.parentElement
	) {
		const { overflowX } = getComputedStyle(box);
		if (
			(overflowX === "auto" || overflowX === "scroll") &&
			box.scrollWidth > box.clientWidth
		) {
			return true;
		}
	}
	return false;
}

/**
 * True when a single-key binding of `root`, such as an arrow of a carousel,
 * may take `event`. No other handler took the key, no modifier is held,
 * and the focused element inside `root` does not use the key itself.
 */
export function keyIsFree(
	event: Pick<
		KeyboardEvent,
		| "defaultPrevented"
		| "key"
		| "target"
		| "altKey"
		| "ctrlKey"
		| "metaKey"
		| "shiftKey"
	>,
	root: Element,
): boolean {
	if (event.defaultPrevented) return false;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
		return false;
	}
	const { target } = event;
	// The map names keys as TSH does, and TSH names the space bar `Space`.
	const key = event.key === " " ? SPACE_KEY : event.key;
	if (!(target instanceof Element) || !root.contains(target)) return false;
	if (
		targetUsesKey(event, controlsThatUseKey(key, { ctrl: false, meta: false }))
	) {
		return false;
	}
	return !(SIDE_KEYS.has(key) && inSidewaysScroller(target, root));
}
