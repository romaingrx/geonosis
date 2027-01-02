import { ownWordsSchema } from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { saveErrorText } from "../../../components/save-error-text";
import { OpenCommentCount } from "./open-comment-count";
import { type AnswerProps, useAnswer } from "./use-answer";

interface WriteFormProps extends AnswerProps {
	suggestions: ReadonlyArray<string>;
}

export function WriteForm({ suggestions, ...props }: WriteFormProps) {
	const { draft, onKeep, onDrop } = props;
	const { t } = useLingui();
	const form = useZodForm(ownWordsSchema, { words: draft });
	const { send, error, isSent } = useAnswer(props, ({ option, reason }) =>
		suggestions.includes(option) ? reason : option,
	);
	return (
		<Form {...form} navigationGuard={false}>
			<form
				noValidate
				aria-label={inlineMarkdownText(props.decision.question)}
				className="flex flex-col gap-3"
				onChange={() => {
					const words = form.getValues("words");
					if (words === null) onDrop();
					else onKeep(words);
				}}
				onSubmit={form.handleSubmit(({ words }) =>
					send({ option: words, reason: null }),
				)}
			>
				<TextareaField<{ words: string | null }>
					name="words"
					label={t`Your answer`}
					hideLabel
					placeholder={
						suggestions.length === 0
							? t`Write your answer`
							: t`Write your answer, or add to one of these`
					}
					readOnly={isSent}
					className="border-transparent bg-well"
				/>
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap items-center gap-2">
					{suggestions.map((suggestion) => (
						<Button
							key={suggestion}
							type="button"
							variant="outline"
							className="h-auto min-h-8 max-w-full shrink py-1 text-left wrap-anywhere whitespace-normal"
							disabled={isSent}
							focusableWhenDisabled
							onClick={() =>
								send({ option: suggestion, reason: form.getValues("words") })
							}
						>
							{suggestion}
						</Button>
					))}
					<Button type="submit" disabled={isSent} focusableWhenDisabled>
						{t`Send answer`}
					</Button>
					<OpenCommentCount comments={props.comments} />
				</div>
			</form>
		</Form>
	);
}
