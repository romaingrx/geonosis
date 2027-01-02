import { type CommentTarget, partKey } from "@geonosis/logic/comments";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { CommentIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { type ReactNode, useRef } from "react";
import type { FactRowSlots } from "../../components/fact-list";
import { FoldButton } from "./fold-button";
import { PartComments } from "./part-comments";
import type { IssueComments } from "./use-comments";
import { useFold } from "./use-fold";

interface CommentedPartProps {
	comments: IssueComments;
	about: Extract<CommentTarget, { issue: number }>["about"];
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
	const draft = comments.drafts.find((one) => partKey(one.about) === key);
	const fold = useFold(
		comments,
		comments.all.filter((one) => partKey(one.about) === key),
	);
	return children({
		action: (
			<IconButton
				ref={button}
				label={t`Comment on “${name}”`}
				tooltip={t`Comment`}
				aria-expanded={draft !== undefined}
				onClick={() => {
					if (!draft)
						comments.write({ issue: comments.issue, about, name, text: null });
				}}
			>
				<CommentIcon />
			</IconButton>
		),
		below: (
			<>
				<PartComments
					comments={comments}
					about={about}
					shown={fold.shown}
					place="change"
					onDone={() => button.current?.focus()}
				/>
				<FoldButton fold={fold} />
			</>
		),
	});
}
