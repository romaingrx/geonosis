import type { ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupTextarea,
} from "../ui/input-group";
import { blankToNull, LabeledField } from "./labeled-field";

interface MessageComposerProps<TValues extends FieldValues> {
	/** The field of the form around it. */
	name: FieldPath<TValues>;
	label: string;
	placeholder: string;
	readOnly?: boolean;
	/** Sends the text. */
	action: ReactNode;
	/** What a message does, in a few words. */
	hint: ReactNode;
	/** Why the text was not sent. It stands in place of the hint. */
	problem?: ReactNode;
}

/** Where a person writes, under a conversation. */
export function MessageComposer<TValues extends FieldValues>({
	name,
	label,
	placeholder,
	readOnly,
	action,
	hint,
	problem,
}: MessageComposerProps<TValues>) {
	return (
		<div data-slot="message-composer" className="shrink-0 p-4 pt-2">
			<InputGroup className="items-stretch rounded-xl bg-muted has-[[data-slot=input-group-control]:focus-visible]:ring-0">
				<LabeledField<TValues>
					name={name}
					label={label}
					hideLabel
					render={(field) => (
						<InputGroupTextarea
							{...field}
							value={field.value ?? ""}
							onChange={(event) =>
								field.onChange(blankToNull(event.target.value))
							}
							placeholder={placeholder}
							readOnly={readOnly}
							className="max-h-48 min-h-10"
						/>
					)}
				/>
				<InputGroupAddon align="block-end">
					<div
						className={cn(
							textVariants({
								size: "caption",
								tone: "muted",
								weight: "normal",
							}),
							"min-w-0 flex-1 px-0.5",
						)}
					>
						{problem ?? hint}
					</div>
					{action}
				</InputGroupAddon>
			</InputGroup>
		</div>
	);
}
