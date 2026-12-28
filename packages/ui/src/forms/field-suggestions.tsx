import { t } from "@lingui/core/macro";
import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";
import {
	type FieldPath,
	type FieldValues,
	get,
	type PathValue,
	useFormContext,
	useWatch,
} from "react-hook-form";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuItem,
	ActionMenuTrigger,
} from "../components/action-menu";
import { InfoIcon } from "../icons";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";

export type SuggestedValues<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
> = { [K in TName]: PathValue<TValues, K> };

export interface FieldSuggestion<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
> {
	/** Tells the suggestion apart from the others. */
	id: string;
	/** Names the source of the values, such as the address of a mailbox. */
	label: ReactNode;
	/** Sums up the values, such as the hosts of a server. */
	description: ReactNode;
	/** A primitive for each field. The hook compares them with `Object.is`. */
	values: SuggestedValues<TValues, TName>;
}

function blank(value: unknown): boolean {
	return value === null || value === "";
}

/** A cleared input holds `null`, so `null` and `""` are the same
 *  empty value. */
function isSame(a: unknown, b: unknown): boolean {
	return Object.is(a, b) || (blank(a) && blank(b));
}

export interface FieldSuggestionsState<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
> {
	/** The suggestion that the values of the fields match now. */
	chosen: FieldSuggestion<TValues, TName> | null;
	/** Writes all the values of a suggestion. A pick is the choice of the
	 *  user, so it also replaces the values that the user typed. */
	choose: (id: string) => void;
	/** Puts the default value back in each field. */
	clear: () => void;
}

/**
 * Fills a group of fields from a list of suggestions. The fields of a
 * suggestion belong together, such as the host and the port of a server.
 *
 * - One suggestion: the hook writes its values, unless the user changed a
 *   field of the group.
 * - More suggestions: the hook writes nothing, and the user picks one.
 * - The single suggestion goes away: each field that still holds the value
 *   from the hook goes back to its default.
 *
 * A field is the user's when its value is not its default and not the value
 * that the hook wrote. A pick is the choice of the user, so the picked values
 * are the user's too.
 *
 * Pass `fields` from module scope: a new array on each render subscribes
 * again on each render.
 */
function useFieldSuggestions<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
>(
	fields: ReadonlyArray<TName>,
	suggestions: ReadonlyArray<FieldSuggestion<TValues, TName>>,
): FieldSuggestionsState<TValues, TName> {
	const { control, getValues, setValue, formState } = useFormContext<TValues>();
	const filled = useRef(new Map<TName, PathValue<TValues, TName>>());

	const defaultOf = <K extends TName>(name: K): PathValue<TValues, K> =>
		get<typeof formState.defaultValues, PathValue<TValues, K>>(
			formState.defaultValues,
			name,
		);

	const isUsers = (name: TName) => {
		const value = getValues(name);
		const own = filled.current;
		return (
			!isSame(value, defaultOf(name)) &&
			!(own.has(name) && Object.is(value, own.get(name)))
		);
	};

	const write = <K extends TName>(name: K, value: PathValue<TValues, K>) =>
		setValue(name, value, {
			shouldDirty: true,
			shouldValidate: formState.isSubmitted,
		});

	const only = suggestions.length === 1 ? suggestions[0] : undefined;
	const autofill = useEffectEvent(() => {
		if (only) {
			if (fields.some((name) => isUsers(name))) return;
			for (const name of fields) {
				write(name, only.values[name]);
				filled.current.set(name, only.values[name]);
			}
			return;
		}
		for (const name of fields) {
			if (!isUsers(name) && filled.current.has(name)) {
				write(name, defaultOf(name));
			}
		}
		filled.current.clear();
	});
	// oxlint-disable-next-line effects/no-direct-effect -- React Hook Form holds the field values outside React.
	useEffect(() => autofill(), [only?.id]);

	const current = useWatch({ control, name: fields });
	const chosen =
		suggestions.find((suggestion) =>
			fields.every((name, index) =>
				Object.is(current[index], suggestion.values[name]),
			),
		) ?? null;

	const choose = (id: string) => {
		const suggestion = suggestions.find((candidate) => candidate.id === id);
		if (!suggestion) throw new Error(`No suggestion with the id ${id}.`);
		for (const name of fields) write(name, suggestion.values[name]);
		filled.current.clear();
	};

	const clear = () => {
		for (const name of fields) write(name, defaultOf(name));
		filled.current.clear();
	};

	return { chosen, choose, clear };
}

export interface FieldSuggestionsProps<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
> {
	fields: ReadonlyArray<TName>;
	suggestions: ReadonlyArray<FieldSuggestion<TValues, TName>>;
	/** The sentences of the callout, built with `t` so they localize. */
	copy: {
		/** The fields hold the values of `suggestion`. */
		filled: (suggestion: FieldSuggestion<TValues, TName>) => ReactNode;
		/** One suggestion that the fields do not hold. */
		offer: (suggestion: FieldSuggestion<TValues, TName>) => ReactNode;
		/** More suggestions, and the fields hold none of them. */
		several: ReactNode;
		/** The button that opens the list of the suggestions. */
		pick: ReactNode;
	};
}

/**
 * The callout of {@link useFieldSuggestions}, above the fields that it fills.
 * It tells where the values came from and offers to undo the fill, or it
 * offers the suggestions. Nothing shows without a suggestion.
 */
export function FieldSuggestions<
	TValues extends FieldValues,
	TName extends FieldPath<TValues>,
>({ fields, suggestions, copy }: FieldSuggestionsProps<TValues, TName>) {
	const { chosen, choose, clear } = useFieldSuggestions(fields, suggestions);
	const [only] = suggestions;
	if (only === undefined) return null;

	let title: ReactNode;
	let description: ReactNode = null;
	let action: ReactNode = null;
	if (chosen) {
		title = copy.filled(chosen);
		description = chosen.description;
		action = (
			<Button variant="outline" size="sm" onClick={clear}>
				{t`Undo`}
			</Button>
		);
	} else if (suggestions.length === 1) {
		title = copy.offer(only);
		description = only.description;
		action = (
			<Button variant="outline" size="sm" onClick={() => choose(only.id)}>
				{t`Use them`}
			</Button>
		);
	} else {
		title = copy.several;
		action = (
			<ActionMenu>
				<ActionMenuTrigger
					render={
						<Button variant="outline" size="sm">
							{copy.pick}
						</Button>
					}
				/>
				<ActionMenuContent align="end" title={copy.several}>
					{suggestions.map((suggestion) => (
						<ActionMenuItem
							key={suggestion.id}
							description={suggestion.description}
							onClick={() => choose(suggestion.id)}
						>
							{suggestion.label}
						</ActionMenuItem>
					))}
				</ActionMenuContent>
			</ActionMenu>
		);
	}

	return (
		// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the Alert lays out the callout; a polite status does not cut into the typing of the user.
		<Alert variant="info" role="status" data-slot="field-suggestions">
			<InfoIcon aria-hidden />
			<AlertTitle className="line-clamp-none">{title}</AlertTitle>
			{description ? <AlertDescription>{description}</AlertDescription> : null}
			<AlertAction>{action}</AlertAction>
		</Alert>
	);
}
