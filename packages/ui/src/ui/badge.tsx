import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

const badgeVariants = cva(
	"inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3",
	{
		variants: {
			variant: {
				default: "bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
				destructive:
					"bg-destructive-tint text-destructive [a&]:hover:bg-destructive-tint/80",
				success: "bg-success-tint text-success [a&]:hover:bg-success-tint/80",
				warning: "bg-warning-tint text-warning [a&]:hover:bg-warning-tint/80",
				info: "bg-info-tint text-info [a&]:hover:bg-info-tint/80",
				muted:
					"border-transparent bg-muted text-muted-foreground [a&]:hover:bg-muted/80",
				outline:
					"border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
				ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
				link: "text-link underline-offset-4 [a&]:hover:underline",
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
