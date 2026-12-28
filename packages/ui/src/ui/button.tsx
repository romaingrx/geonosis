import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type { MouseEvent } from "react";
import { cn } from "../lib/utils";
import { Spinner } from "./spinner";

const buttonVariants = cva(
	cn(
		"touch-hit-area relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap outline-none",
		"transition-[color,background-color,border-color,opacity,scale] duration-100 ease-out",
		"focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring",
		"disabled:pointer-events-none disabled:opacity-disabled data-disabled:pointer-events-none data-disabled:opacity-disabled",
		"aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
		"[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		// Tactile press feedback. Disabled via the `static` prop for cases
		// where the surrounding motion would be distracting.
		"active:scale-[0.96] data-[static=true]:active:scale-100",
	),
	{
		variants: {
			variant: {
				default:
					"bg-primary-fill text-primary-fill-foreground hover:bg-primary-fill/95",
				destructive:
					"bg-destructive text-destructive-foreground hover:bg-destructive/95",
				outline:
					"border bg-background hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-well dark:hover:bg-track",
				secondary: "bg-secondary text-secondary-foreground hover:bg-track",
				ghost:
					"hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
				link: "underline underline-offset-4 active:scale-100",
			},
			// A finger needs 44 px. Below 768 px a text button
			// grows to it. On a touch screen, `touch-hit-area` extends the hit
			// area of every size to it without a change of its size.
			size: {
				default: "h-8 px-3 py-2 has-[>svg]:px-2.5 max-md:min-h-11",
				xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
				sm: "h-7 gap-1.5 rounded-md px-2.5 has-[>svg]:px-2",
				lg: "h-9 rounded-md px-5 has-[>svg]:px-4 max-md:min-h-11",
				icon: "size-8",
				"icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
				"icon-sm": "size-7",
				"icon-lg": "size-9",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

function Button({
	className,
	variant = "default",
	size = "default",
	render,
	loading = false,
	static: isStatic = false,
	disabled,
	focusableWhenDisabled = false,
	onClick,
	children,
	...props
}: useRender.ComponentProps<"button"> &
	VariantProps<typeof buttonVariants> & {
		/** Shows a spinner and blocks the press. Implies `focusableWhenDisabled`. */
		loading?: boolean;
		/**
		 * A disabled button keeps the focus: it gets `aria-disabled`, because
		 * a native `disabled` drops the focus to `<body>`. The name and the
		 * behavior follow the Base UI `Button`.
		 */
		focusableWhenDisabled?: boolean;
		/** Disable the scale-on-press feedback (useful inside animated lists). */
		static?: boolean;
	}) {
	const focusableDisabled = loading || (focusableWhenDisabled && !!disabled);
	return useRender({
		defaultTagName: "button",
		render,
		props: {
			"data-slot": "button",
			"data-variant": variant,
			"data-size": size,
			"data-static": isStatic || undefined,
			"data-disabled": focusableDisabled || undefined,
			disabled: focusableDisabled ? undefined : disabled,
			"aria-disabled": focusableDisabled || undefined,
			"aria-busy": loading || undefined,
			// `preventDefault` also stops the submit of a submit button,
			// including the implicit submit on Enter in a field.
			onClick: focusableDisabled
				? (event: MouseEvent<HTMLButtonElement>) => event.preventDefault()
				: onClick,
			className: cn(buttonVariants({ variant, size, className })),
			...props,
			children: (
				<>
					{loading && (
						<Spinner
							animation="braille"
							aria-hidden="true"
							className="size-[1em]"
						/>
					)}
					{children}
				</>
			),
		},
	});
}

export type ButtonVariants = VariantProps<typeof buttonVariants>;

export { Button, buttonVariants };
