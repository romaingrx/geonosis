import type { CommentPart } from "@geonosis/logic/issues";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { CommentIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { type ReactNode, useRef } from "react";
import type { FactRowSlots } from "../../../components/fact-list";
import { CommentForm } from "./comment-form";
import { CommentList } from "./comment-list";
import { partKey } from "./part-key";
import type { Comments } from "./use-comments";

interface CommentedPartProps {
	comments: Comments;
	about: CommentPart;
	/** Names the part for a screen reader. */
	name: string;
	children: (slots: Required<FactRowSlots>) => ReactNode;
}

/** Adds the comments on one part to its row, with a button to write one. */
export function CommentedPart({
	comments,
	about,
	name,
	children,
}: CommentedPartProps) {
	const { t } = useLingui();
	const button = useRef<HTMLButtonElement>(null);
	const key = partKey(about);
	const open = comments.open.filter((one) => partKey(one.about) === key);
	const draft = comments.drafts.find((one) => partKey(one.about) === key);
	return children({
		action: (
			<IconButton
				ref={button}
				label={t`Comment on “${name}”`}
				tooltip={t`Comment`}
				aria-expanded={draft !== undefined}
				onClick={() => {
					if (!draft) comments.write({ about, name, text: null });
				}}
			>
				<CommentIcon />
			</IconButton>
		),
		below: (
			<>
				<CommentList
					comments={comments}
					shown={open}
					onResolved={() => button.current?.focus()}
				/>
				{draft ? (
					<CommentForm
						comments={comments}
						draft={draft}
						onClose={() => {
							comments.drop(about);
							button.current?.focus();
						}}
					/>
				) : null}
			</>
		),
	});
}
