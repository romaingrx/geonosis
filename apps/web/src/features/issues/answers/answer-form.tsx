import type { ReactElement } from "react";
import { PickForm } from "./pick-form";
import type { AnswerProps } from "./use-answer";
import { WriteForm } from "./write-form";

interface AnswerFormProps extends AnswerProps {
	/** Whether a person may still have the question before this one in mind. */
	isReplacement: boolean;
}

export function AnswerForm({
	isReplacement,
	...props
}: AnswerFormProps): ReactElement {
	const { input } = props.decision;
	switch (input.kind) {
		case "pick":
			return (
				<PickForm
					{...props}
					options={input.options}
					isReplacement={isReplacement}
				/>
			);
		case "write":
			return <WriteForm {...props} suggestions={input.suggestions} />;
	}
}
