import {
	Combobox,
	type ComboboxBaseProps,
	type ComboboxName,
} from "../../components/combobox";
import { Text } from "../../components/text";
import { ChevronRightIcon } from "../../icons";
import { cn } from "../../lib/utils";

type SettingsValueComboboxProps<T> = Omit<
	ComboboxBaseProps<T>,
	"renderTrigger"
> &
	ComboboxName & {
		triggerClassName?: string;
	};

export function SettingsValueCombobox<T>({
	triggerClassName,
	contentClassName,
	contentAlign = "end",
	...props
}: SettingsValueComboboxProps<T>) {
	return (
		<Combobox<T>
			{...props}
			contentAlign={contentAlign}
			contentClassName={cn("w-80", contentClassName)}
			renderTrigger={(selection) => (
				<button
					type="button"
					className={cn(
						"group inline-flex w-fit max-w-full cursor-pointer items-center justify-end gap-2 rounded-md px-2 py-1.5 text-right transition-colors",
						"hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
						"disabled:cursor-not-allowed disabled:opacity-disabled",
						triggerClassName,
					)}
				>
					<span className="min-w-0">
						<Text as="span" weight="medium" className="block truncate">
							{selection.label}
						</Text>
						{selection.description ? (
							<Text
								as="span"
								size="caption"
								tone="muted"
								className="block truncate"
							>
								{selection.description}
							</Text>
						) : null}
					</span>
					<ChevronRightIcon
						aria-hidden
						className="size-4 shrink-0 text-muted-foreground opacity-60 transition-transform group-data-popup-open:rotate-90"
					/>
				</button>
			)}
		/>
	);
}
