import { type ReactNode, useRef } from "react";
import {
	type FieldArray,
	type FieldArrayPath,
	type FieldValues,
	useFieldArray,
} from "react-hook-form";
import { IconButton } from "../components/icon-button";
import { Text } from "../components/text";
import { CreateIcon, DeleteIcon } from "../icons";
import { Button } from "../ui/button";

interface RowsFieldProps<
	TValues extends FieldValues,
	TName extends FieldArrayPath<TValues>,
> {
	name: TName;
	/** The name of the row at `position`, which starts at 1. */
	rowLabel: (position: number) => string;
	addLabel: string;
	removeLabel: (position: number) => string;
	/** The value of an added row. */
	emptyRow: FieldArray<TValues, TName>;
	/** The fields of one row. `path` starts their names. */
	children: (path: `${TName}.${number}`) => ReactNode;
}

/** Numbered rows of the same fields, which a person adds and removes. The last
 *  one stays. A row has no frame, so its fields fit best when they are bare. */
export function RowsField<
	TValues extends FieldValues,
	TName extends FieldArrayPath<TValues>,
>({
	name,
	rowLabel,
	addLabel,
	removeLabel,
	emptyRow,
	children,
}: RowsFieldProps<TValues, TName>) {
	const { fields, append, remove } = useFieldArray<TValues, TName>({ name });
	const addRef = useRef<HTMLButtonElement>(null);
	return (
		<div data-slot="rows-field" className="flex flex-col">
			{fields.map(({ id }, index) => (
				<fieldset
					key={id}
					aria-label={rowLabel(index + 1)}
					className="group/row flex min-w-0 items-start gap-3 border-t py-3"
				>
					<Text
						as="span"
						aria-hidden
						tone="muted"
						tabular
						className="min-w-4 text-right"
					>
						{index + 1}
					</Text>
					<div className="flex min-w-0 flex-1 flex-col gap-1">
						{children(`${name}.${index}`)}
					</div>
					{fields.length > 1 && (
						<IconButton
							type="button"
							label={removeLabel(index + 1)}
							className="-my-1 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100"
							onClick={() => {
								remove(index);
								addRef.current?.focus();
							}}
						>
							<DeleteIcon />
						</IconButton>
					)}
				</fieldset>
			))}
			<div className="border-t pt-2">
				<Button
					ref={addRef}
					type="button"
					variant="ghost"
					size="sm"
					className="-ml-1.5 text-muted-foreground"
					onClick={() => append(emptyRow)}
				>
					<CreateIcon />
					{addLabel}
				</Button>
			</div>
		</div>
	);
}
