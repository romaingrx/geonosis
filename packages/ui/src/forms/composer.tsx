import { t } from "@lingui/core/macro";
import {
	type ComponentProps,
	type ReactElement,
	type ReactNode,
	useRef,
	useState,
} from "react";
import {
	type ControllerRenderProps,
	type FieldPath,
	type FieldValues,
	type RefCallBack,
	useFormContext,
	useFormState,
	useWatch,
} from "react-hook-form";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuItem,
	ActionMenuTrigger,
} from "../components/action-menu";
import { Combobox } from "../components/combobox";
import { DateTimePicker, type DateIntent } from "../components/date-picker";
import { ChevronRightIcon, type IconLike, MoreIcon } from "../icons";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { ERROR_CLASS, FormError, FormField } from "./form-field";

/** The look of a property chip. A picker with its own trigger, such as
 *  the date picker, takes it as its class. */
const COMPOSER_CHIP_CLASS = "h-7 w-auto max-w-64 gap-1.5 rounded-md px-2";

export interface ComposerChipProps extends Omit<
	ComponentProps<typeof Button>,
	"children" | "value"
> {
	icon?: IconLike;
	/** The name of the property. An empty chip shows it in place of a value. */
	label: string;
	/** The value, or `null` for an empty chip. */
	value: ReactNode;
	/** A crumb has no border: it names the parent of the new record, such
	 *  as its issue, in `ComposerCrumbs`. */
	crumb?: boolean;
}

/** The trigger of the picker of one property of a new record, as in the
 *  issue composer of Linear. */
export function ComposerChip({
	icon: Icon,
	label,
	value,
	crumb = false,
	className,
	...props
}: ComposerChipProps) {
	const empty = value === null;
	return (
		<Button
			type="button"
			variant={crumb ? "ghost" : "outline"}
			size="sm"
			className={cn(
				COMPOSER_CHIP_CLASS,
				textVariants({ size: "inherit", weight: "normal" }),
				empty && "text-muted-foreground",
				"aria-invalid:border-destructive aria-invalid:text-destructive",
				className,
			)}
			{...props}
		>
			{Icon ? <Icon aria-hidden /> : null}
			<span className="truncate">{empty ? label : value}</span>
		</Button>
	);
}

/** The row of property chips under the text of a composer. */
export function ComposerChips({ children }: { children: ReactNode }) {
	return (
		<div data-slot="composer-chips" className="flex flex-wrap gap-1.5">
			{children}
		</div>
	);
}

export interface ComposerCrumbsProps {
	/** The parent of the new record, such as the picker of its issue. */
	parent: ReactNode;
	/** What the composer creates, such as "New task". */
	title: ReactNode;
}

/** The first line of a composer: where the new record goes. */
export function ComposerCrumbs({ parent, title }: ComposerCrumbsProps) {
	return (
		<div
			data-slot="composer-crumbs"
			className={cn(
				"flex min-w-0 items-center gap-1.5 pr-8",
				textVariants({ tone: "muted" }),
			)}
		>
			{parent}
			<ChevronRightIcon aria-hidden className="size-3.5 shrink-0" />
			<span className="truncate text-foreground">{title}</span>
		</div>
	);
}

export interface ComposerTitleFieldProps<TValues extends FieldValues> {
	name: FieldPath<TValues>;
	/** Shows in the empty field and names it for a screen reader. */
	placeholder: string;
}

/** The large title of a composer. It has no label: the placeholder says
 *  what it holds. */
export function ComposerTitleField<TValues extends FieldValues>({
	name,
	placeholder,
}: ComposerTitleFieldProps<TValues>) {
	return (
		<FormField<TValues>
			name={name}
			className="gap-1"
			render={({ field, fieldState }) => (
				<>
					<input
						{...field}
						value={field.value ?? ""}
						type="text"
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- The composer opens to write the title.
						autoFocus
						aria-label={placeholder}
						aria-invalid={fieldState.invalid}
						placeholder={placeholder}
						autoComplete="off"
						className={cn(
							"w-full bg-transparent outline-none placeholder:text-muted-foreground",
							textVariants({ size: "title", weight: "medium" }),
						)}
					/>
					<FormError />
				</>
			)}
		/>
	);
}

/** What `ChipField` gives to its picker. */
interface ChipPicker {
	ref: RefCallBack;
	onBlur: () => void;
	"aria-label": string;
	"aria-invalid": boolean;
	contentClassName: string;
	/** The trigger of the picker: the chip with *value*, or with the
	 *  label when *value* is `null`. */
	chip: (value: ReactNode) => ReactElement;
}

interface ChipFieldProps<TValues extends FieldValues> extends Pick<
	ComposerChipProps,
	"label" | "icon" | "crumb"
> {
	name: FieldPath<TValues>;
	"data-slot"?: string;
	/** The width of the popup of the picker. */
	contentClassName: string;
	children: (
		field: ControllerRenderProps<TValues>,
		picker: ChipPicker,
	) => ReactElement;
}

/** A form field that shows as a composer chip. The children render the
 *  picker, with the chip as its trigger. */
export function ChipField<TValues extends FieldValues>({
	name,
	label,
	icon,
	crumb,
	contentClassName,
	"data-slot": dataSlot,
	children,
}: ChipFieldProps<TValues>) {
	return (
		<FormField<TValues>
			name={name}
			data-slot={dataSlot}
			className="contents"
			render={({ field, fieldState }) =>
				children(field, {
					ref: field.ref,
					onBlur: field.onBlur,
					"aria-label": label,
					"aria-invalid": fieldState.invalid,
					contentClassName,
					chip: (value) => (
						<ComposerChip
							icon={icon}
							label={label}
							crumb={crumb}
							value={value}
						/>
					),
				})
			}
		/>
	);
}

export interface ChipSelectFieldProps<TValues extends FieldValues, T> {
	name: FieldPath<TValues>;
	/** The name of the property, on the empty chip and for a screen reader. */
	label: string;
	icon?: IconLike;
	items: readonly T[];
	getKey: (item: T) => string;
	getLabel: (item: T) => string;
	/** The value on the chip and on each row. Defaults to the label. */
	renderValue?: (item: T) => ReactNode;
	/** The prompt of the search, such as "Change priority to…". */
	placeholder: string;
}

/** A composer chip that picks one of a fixed set of values, such as a
 *  status. The field holds the value itself. */
export function ChipSelectField<TValues extends FieldValues, T>({
	name,
	label,
	icon,
	items,
	getKey,
	getLabel,
	renderValue,
	placeholder,
}: ChipSelectFieldProps<TValues, T>) {
	const show = (item: T) => renderValue?.(item) ?? getLabel(item);
	return (
		<ChipField<TValues>
			name={name}
			label={label}
			icon={icon}
			contentClassName="w-56"
		>
			{(field, { chip, ...picker }) => {
				const value: T | null =
					items.find((item) => item === field.value) ?? null;
				return (
					<Combobox<T>
						{...picker}
						value={value}
						onValueChange={field.onChange}
						items={items}
						getKey={getKey}
						getLabel={getLabel}
						renderItem={renderValue && show}
						placeholder={placeholder}
						renderTrigger={() => chip(value === null ? null : show(value))}
					/>
				);
			}}
		</ChipField>
	);
}

export interface DateTimeChipFieldProps<TValues extends FieldValues> {
	name: FieldPath<TValues>;
	/** The name of the property, on the empty chip. */
	label: string;
	intent: DateIntent;
	/** Opens the picker when the chip mounts, for a chip that the user
	 *  adds from `ComposerMoreChip`. */
	defaultOpen?: boolean;
}

/** A composer chip that picks a day and a time. It can be emptied. */
export function DateTimeChipField<TValues extends FieldValues>({
	name,
	label,
	intent,
	defaultOpen,
}: DateTimeChipFieldProps<TValues>) {
	return (
		<FormField<TValues>
			name={name}
			className="contents"
			render={({ field, fieldState }) => (
				<DateTimePicker
					ref={field.ref}
					intent={intent}
					value={field.value === "" ? null : field.value}
					onChange={field.onChange}
					onBlur={field.onBlur}
					placeholder={label}
					aria-invalid={fieldState.invalid}
					clearable
					defaultOpen={defaultOpen}
					size="sm"
					className={COMPOSER_CHIP_CLASS}
				/>
			)}
		/>
	);
}

export interface ComposerPopoverChipProps<
	TValues extends FieldValues,
> extends Pick<ComposerChipProps, "label" | "icon" | "value"> {
	/** The field that the chip stands for. The chip takes its focus and
	 *  shows its error. */
	name: FieldPath<TValues>;
	/** Opens the popover when the chip mounts, for a chip that the user
	 *  adds from `ComposerMoreChip`. */
	defaultOpen?: boolean;
	/** The width of the popover. */
	contentClassName?: string;
	/** The fields in the popover. */
	children: ReactNode;
}

/** A composer chip that opens a popover of form fields, for a property
 *  that one picker cannot set, such as the start, the end, and the
 *  all-day switch of an event. */
export function ComposerPopoverChip<TValues extends FieldValues>({
	name,
	label,
	icon,
	value,
	defaultOpen,
	contentClassName,
	children,
}: ComposerPopoverChipProps<TValues>) {
	const chipRef = useRef<HTMLButtonElement>(null);
	return (
		<FormField<TValues>
			name={name}
			className="contents"
			render={({ field, fieldState }) => (
				<Popover
					defaultOpen={defaultOpen}
					// A field in the popover takes the focus target of the
					// form. The closed popover gives it back to the chip.
					onOpenChange={(open) => {
						if (!open) field.ref(chipRef.current);
					}}
				>
					<PopoverTrigger
						render={
							<ComposerChip
								ref={(element) => {
									chipRef.current = element;
									field.ref(element);
								}}
								icon={icon}
								label={label}
								value={value}
								aria-invalid={fieldState.invalid}
							/>
						}
					/>
					<PopoverContent
						align="start"
						className={cn("flex w-80 flex-col gap-4", contentClassName)}
					>
						{children}
					</PopoverContent>
				</Popover>
			)}
		/>
	);
}

/** The chip of a property that most records leave empty. */
export interface RareChip {
	name: string;
	/** The chip shows: the user added it, or the field has a value or an
	 *  error. Then it stays. */
	shown: boolean;
	/** The user added the chip from `ComposerMoreChip`, so its picker
	 *  opens. */
	added: boolean;
	add: () => void;
}

/** The state of a rare chip. Its field is empty when it holds `null`. */
export function useRareChip<TValues extends FieldValues>(
	name: FieldPath<TValues>,
): RareChip {
	const { control, getFieldState } = useFormContext<TValues>();
	const value = useWatch({ control, name });
	const { invalid } = getFieldState(
		name,
		useFormState<TValues>({ control, name }),
	);
	const [added, setAdded] = useState(false);
	const [kept, setKept] = useState(false);
	if ((value !== null || invalid) && !kept) setKept(true);
	return { name, shown: kept || added, added, add: () => setAdded(true) };
}

interface ComposerMoreItem {
	label: string;
	icon?: IconLike;
	chip: RareChip;
}

export interface ComposerMoreChipProps {
	/** Names the menu for a screen reader, such as "More properties". */
	label: string;
	/** The rare properties. The menu lists those with no chip yet. */
	items: readonly ComposerMoreItem[];
}

/** The last chip of a composer. A pick adds the chip of a rare property. */
export function ComposerMoreChip({ label, items }: ComposerMoreChipProps) {
	return (
		<ActionMenu>
			<ActionMenuTrigger
				tooltip={label}
				render={
					<Button
						type="button"
						variant="outline"
						size="sm"
						aria-label={label}
						className={cn(COMPOSER_CHIP_CLASS, "px-1.5")}
					/>
				}
			>
				<MoreIcon aria-hidden />
			</ActionMenuTrigger>
			<ActionMenuContent align="start">
				{items
					.filter((item) => !item.chip.shown)
					.map(({ label: name, icon, chip }) => (
						<ActionMenuItem key={chip.name} icon={icon} onClick={chip.add}>
							{name}
						</ActionMenuItem>
					))}
			</ActionMenuContent>
		</ActionMenu>
	);
}

export interface ComposerErrorsProps<TValues extends FieldValues> {
	/** The fields that show as chips. A chip shows no text of its own, so
	 *  its label names it here. */
	fields: ReadonlyArray<{ name: FieldPath<TValues>; label: string }>;
}

/** The errors of the chips of a composer, such as a server refusal of the
 *  case. A chip with an error has a red border, and its text shows here. */
export function ComposerErrors<TValues extends FieldValues>({
	fields,
}: ComposerErrorsProps<TValues>) {
	const { getFieldState } = useFormContext<TValues>();
	// The errors object of a form changes in place, so each message comes
	// from the new form state, not from a read of that object.
	const formState = useFormState<TValues>({
		name: fields.map(({ name }) => name),
	});
	const messages = fields.flatMap(({ name, label }) => {
		const message = getFieldState(name, formState).error?.message;
		return message === undefined ? [] : [{ name, label, message }];
	});
	if (messages.length === 0) return null;
	return (
		<ul data-slot="composer-errors" className={ERROR_CLASS}>
			{messages.map(({ name, label, message }) => (
				<li key={name}>{t`${label}: ${message}`}</li>
			))}
		</ul>
	);
}
