import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

const badgeVariants = cva(
	"inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3",
	{
		variants: {
			variant: {
				default:
					"bg-primary-fill text-primary-fill-foreground [a&]:hover:bg-primary-fill/95",
				destructive: "border-destructive/30 text-destructive",
				muted:
					"border-transparent bg-muted text-muted-foreground [a&]:hover:bg-track",
				outline:
					"border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
				ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
				link: "underline underline-offset-4",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	},
);

export type BadgeVariants = VariantProps<typeof badgeVariants>;

function Badge({
	className,
	variant = "default",
	render,
	...props
}: useRender.ComponentProps<"span"> & BadgeVariants) {
	return useRender({
		defaultTagName: "span",
		render,
		props: {
			"data-slot": "badge",
			"data-variant": variant,
			className: cn(badgeVariants({ variant }), className),
			...props,
		},
	});
}

/** Each row of badges, so that each row has the same spacing. */
function BadgeGroup({ className, ...props }: ComponentProps<"span">) {
	return (
		<span
			data-slot="badge-group"
			className={cn(
				"inline-flex flex-wrap items-center gap-1 align-middle empty:hidden",
				className,
			)}
			{...props}
		/>
	);
}

export { Badge, BadgeGroup, badgeVariants };
