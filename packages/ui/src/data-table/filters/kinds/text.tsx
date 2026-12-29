import { msg, t } from "@lingui/core/macro";
import { useState } from "react";
import { Button } from "../../../ui/button";
import { Input } from "../../../ui/input";
import { NoValue } from "../../../value/no-value";
import { usePanelDraft } from "../panel-draft";
import type { KindLabelProps, KindPanelProps, UiKindHandler } from "./types";
import { useFieldAutoFocus } from "./use-field-auto-focus";

/**
 * Substring-match filter. Apply happens on Enter or blur — keeps the
 * popover stable while the user types and avoids debounced
 * speculative URL updates. Empty value clears.
 */
function TextPanel({
	field,
	current,
	onApply,
	onClear,
}: KindPanelProps<"text", string>) {
	const [draft, setDraft] = useState(current.value);
	const autoFocus = useFieldAutoFocus();

	function commit() {
		const trimmed = draft.trim();
		if (!trimmed) {
			if (current.value) onClear();
			return;
		}
		if (trimmed === current.value) return;
		onApply({
			kind: "text",
			key: field.key,
			operator: "contains",
			value: trimmed,
		});
	}

	usePanelDraft({ isEdited: () => draft !== current.value, commit });

	return (
		<div className="flex flex-col gap-2 p-2">
			<Input
				// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
				autoFocus={autoFocus}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				placeholder={t`Filter ${field.label.toLowerCase()}…`}
				onKeyDown={(event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						commit();
					}
				}}
				onBlur={commit}
			/>
			{current.value && (
				<Button
					type="button"
					variant="ghost"
					size="xs"
					// The press must not blur the input, because a blur applies the draft.
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => {
						setDraft("");
						onClear();
					}}
					className="w-full text-muted-foreground"
				>
					{t`Clear ${field.label.toLowerCase()}`}
				</Button>
			)}
		</div>
	);
}

function TextLabel({ entry }: KindLabelProps<"text", string>) {
	if (!entry.value) return <NoValue />;
	return <span>{entry.value}</span>;
}

export const textUiHandler: UiKindHandler<"text", string> = {
	kind: "text",
	defaultOperator: "contains",
	operators: [{ value: "contains", label: msg`contains` }],
	emptyValue: () => "",
	Panel: TextPanel,
	Label: TextLabel,
};
