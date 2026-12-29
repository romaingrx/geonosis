import { t } from "@lingui/core/macro";
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { CheckIcon, WarningIcon } from "../../icons";
import { isAllowedHref } from "../../lib/link-href";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Input } from "../../ui/input";
import { ToolButton } from "./tool-button";

const MAIL = /^[^\s/@:]+@[^\s/@:]+$/;
/** `example.com:3000` has a port, not a scheme. */
const SCHEME = /^[a-z][a-z\d+.-]*:(?!\d)/i;

/** The link to what a person typed, with the scheme that they left out. */
function toHref(typed: string): string | null {
	const address = typed.trim();
	if (address === "" || /\s/.test(address)) return null;
	const scheme = MAIL.test(address) ? "mailto:" : "https://";
	const href = SCHEME.test(address) ? address : `${scheme}${address}`;
	return isAllowedHref(href) ? href : null;
}

interface LinkFormProps {
	editor: Editor;
	onClose: () => void;
}

/** Sets the address of the selected text, or of the link at the caret. An
 *  empty address removes the link. */
export function LinkForm({ editor, onClose }: LinkFormProps) {
	const [address, setAddress] = useState(() =>
		String(editor.getAttributes("link").href ?? ""),
	);
	const [refused, setRefused] = useState(false);

	const save = () => {
		const href = address.trim() === "" ? "" : toHref(address);
		if (href === null) {
			setRefused(true);
			return;
		}
		// `focus` acts at once, even in a chain that never runs.
		const link = editor.chain().focus().extendMarkRange("link");
		(href === "" ? link.unsetLink() : link.setLink({ href })).run();
		onClose();
	};

	return (
		<>
			<Input
				// oxlint-disable-next-line jsx-a11y/no-autofocus -- the person just asked for this input.
				autoFocus
				aria-label={t`Link address`}
				aria-invalid={refused}
				placeholder={t`Paste or type a link`}
				value={address}
				onChange={(event) => {
					setAddress(event.target.value);
					setRefused(false);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					// The form around the editor must not submit, and the page
					// must not go back.
					if (event.key === "Enter") {
						event.preventDefault();
						event.stopPropagation();
						save();
					}
					if (event.key === "Escape") {
						event.preventDefault();
						event.stopPropagation();
						onClose();
						editor.commands.focus();
					}
				}}
				className="h-7 w-64 border-0 bg-transparent px-2 focus-visible:ring-0 aria-invalid:text-destructive dark:bg-transparent"
			/>
			{refused ? (
				<span
					role="alert"
					className={cn(
						textVariants({ size: "caption" }),
						"flex items-center gap-1 text-destructive",
					)}
				>
					<WarningIcon className="size-3.5" />
					{t`Not a web address`}
				</span>
			) : null}
			<ToolButton icon={CheckIcon} label={t`Save the link`} onClick={save} />
		</>
	);
}
