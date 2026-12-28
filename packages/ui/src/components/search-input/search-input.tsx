import { t } from "@lingui/core/macro";
import { type ComponentProps, type ReactNode, useRef } from "react";
import { DEFAULT_SEARCH_DEBOUNCE_MS } from "../../constants";
import { useDebouncedMirror } from "../../hooks/use-debounced-mirror";
import { CloseIcon, SearchIcon } from "../../icons";
import { fieldTextClass, textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

interface SearchInputProps extends Omit<
	ComponentProps<"input">,
	"onChange" | "ref" | "value"
> {
	value: string;
	onValueChange: (value: string) => void;
	shortcut?: ReactNode;
	containerClassName?: string;
	/**
	 * Debounce window in milliseconds for the `onValueChange` dispatch.
	 * Defaults to {@link DEFAULT_SEARCH_DEBOUNCE_MS} so server-driven
	 * search bars feel snappy without hammering the server on every
	 * keystroke.
	 *
	 * The clear button and external `value` updates bypass the
	 * debounce — they commit immediately so users always see their
	 * intent reflected without lag.
	 *
	 * Pass `0` for client-side-only filtering where each keystroke
	 * should dispatch.
	 */
	debounceMs?: number;
}

/**
 * Search input with icon, clear button, and an optional keyboard-
 * shortcut chip. Controlled — the caller owns `value` (usually a
 * URL search param so it's shareable); the component handles the
 * debounced dispatch and immediate display via
 * {@link useDebouncedMirror}.
 */
function SearchInput({
	value,
	onValueChange,
	shortcut,
	placeholder = t`Search…`,
	debounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
	className,
	containerClassName,
	...props
}: SearchInputProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const mirror = useDebouncedMirror({
		source: value,
		onChange: onValueChange,
		delay: debounceMs,
	});

	return (
		<div
			data-slot="search-input"
			className={cn("relative w-full max-w-sm", containerClassName)}
		>
			<SearchIcon
				className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
				aria-hidden="true"
			/>
			<input
				ref={inputRef}
				type="search"
				value={mirror.value}
				onChange={(event) => mirror.set(event.target.value)}
				placeholder={placeholder}
				className={cn(
					textVariants(),
					fieldTextClass,
					"flex h-8 w-full rounded-md border border-input bg-transparent py-1 pr-9 pl-8 transition-colors max-md:min-h-11",
					"placeholder:text-muted-foreground",
					"focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
					"disabled:cursor-not-allowed disabled:opacity-disabled",
					"[&::-webkit-search-cancel-button]:hidden",
					className,
				)}
				{...props}
			/>
			{mirror.value ? (
				<button
					type="button"
					aria-label={t`Clear search`}
					onClick={() => {
						mirror.flush("");
						// The button unmounts, and would take the focus with it.
						inputRef.current?.focus();
					}}
					className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
				>
					<CloseIcon className="size-3.5" />
				</button>
			) : shortcut ? (
				<div
					aria-hidden="true"
					className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2"
				>
					{shortcut}
				</div>
			) : null}
		</div>
	);
}

export { SearchInput };
