import { type Comment, resolveCommentMutation } from "@geonosis/logic/issues";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { Time } from "@geonosis/ui/components/timezone";
import { ErrorText } from "@geonosis/ui/forms";
import { CheckIcon, CommentIcon } from "@geonosis/ui/icons";
import { textVariants } from "@geonosis/ui/lib/typography";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RowAction } from "../../../components/fact-list";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";
import type { Comments } from "./use-comments";

interface CommentListProps {
	comments: Comments;
	shown: ReadonlyArray<Comment>;
	onResolved?: () => void;
}

export function CommentList({ comments, shown, onResolved }: CommentListProps) {
	const { t } = useLingui();
	if (shown.length === 0) return null;
	return (
		<ul aria-label={t`Comments`} className="flex flex-col gap-1.5 pt-1.5">
			{shown.map((comment) => (
				<CommentRow
					key={comment.id}
					comments={comments}
					comment={comment}
					onResolved={onResolved}
				/>
			))}
		</ul>
	);
}

function CommentRow({
	comments: { issue },
	comment: { id, by, text, at },
	onResolved,
}: Omit<CommentListProps, "shown"> & { comment: Comment }) {
	const client = useApiClient();
	const { t } = useLingui();
	const { mutate, error, isPending, isSuccess } = useMutation({
		...resolveCommentMutation(client, useQueryClient(), issue),
		onSuccess: onResolved,
	});
	return (
		<li>
			<div className="flex items-start gap-2">
				<CommentIcon
					aria-hidden
					className="mt-0.5 size-4 shrink-0 text-icon-muted"
				/>
				<div className="min-w-0 flex-1 wrap-break-word whitespace-pre-wrap">
					<Text as="span" weight="medium">
						{by}
					</Text>{" "}
					<InlineMarkdown source={text} />{" "}
					<Time
						date={at}
						format="compact"
						className={textVariants({ size: "caption", tone: "muted" })}
					/>
				</div>
				<RowAction>
					<IconButton
						label={t`Resolve the comment “${text}”`}
						tooltip={t`Resolve`}
						disabled={isPending || isSuccess}
						focusableWhenDisabled
						onClick={() => mutate(id)}
					>
						<CheckIcon />
					</IconButton>
				</RowAction>
			</div>
			{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
		</li>
	);
}
