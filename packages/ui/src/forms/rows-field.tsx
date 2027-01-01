import { type ReactNode, useId, useRef } from "react";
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

/** Rows of the same fields, which a person adds and removes. The last one
 *  stays. */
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
	const labelId = useId();
	const addRef = useRef<HTMLButtonElement>(null);
	return (
		<div data-slot="rows-field" className="flex flex-col gap-6">
			{fields.map(({ id }, index) => (
				<fieldset
					key={id}
					aria-labelledby={`${labelId}-${id}`}
					className="flex min-w-0 flex-col gap-4"
				>
					<div className="flex h-7 items-center justify-between">
						<Text as="span" id={`${labelId}-${id}`} tone="muted">
							{rowLabel(index + 1)}
						</Text>
						{fields.length > 1 && (
							<IconButton
								type="button"
								label={removeLabel(index + 1)}
								onClick={() => {
									remove(index);
									addRef.current?.focus();
								}}
							>
								<DeleteIcon />
							</IconButton>
						)}
					</div>
					{children(`${name}.${index}`)}
				</fieldset>
			))}
			<Button
				ref={addRef}
				type="button"
				variant="outline"
				className="self-start"
				onClick={() => append(emptyRow)}
			>
				<CreateIcon />
				{addLabel}
			</Button>
		</div>
	);
}
