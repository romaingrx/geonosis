import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../lib/utils";

const alertVariants = cva(
	"@container relative grid w-full grid-cols-[0_1fr] items-start gap-x-0 gap-y-0.5 rounded-lg border text-sm has-[>[data-slot=alert-title]]:grid-rows-[auto_auto] has-[>svg]:grid-cols-[--spacing(4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
	{
		variants: {
			variant: {
				default: "bg-card text-card-foreground",
				destructive:
					"border-destructive/20 bg-destructive-tint text-foreground [&>svg]:text-destructive",
				success:
					"border-success/20 bg-success-tint text-foreground [&>svg]:text-success",
				warning:
					"border-warning/20 bg-warning-tint text-foreground [&>svg]:text-warning",
				info: "border-info/20 bg-info-tint text-foreground [&>svg]:text-info",
			},
			size: {
				default: "px-4 py-3",
				compact:
					"items-center px-3 py-1.5 **:data-[slot=alert-description]:text-xs **:data-[slot=alert-title]:text-xs [&>svg]:translate-y-0",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

function Alert({
	className,
	variant,
	size,
	...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
	return (
		<div
			data-slot="alert"
			role="alert"
			className={cn(alertVariants({ variant, size }), className)}
			{...props}
		/>
	);
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-title"
			className={cn(
				"col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDescription({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-description"
			className={cn(
				"col-start-2 grid min-w-0 grid-cols-1 justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
				className,
			)}
			{...props}
		/>
	);
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-action"
			className={cn(
				"col-start-3 row-span-full flex items-center gap-2 self-center justify-self-end pl-3",
				"@max-md:col-start-2 @max-md:row-auto @max-md:mt-1.5 @max-md:justify-self-start @max-md:pl-0",
				className,
			)}
			{...props}
		/>
	);
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
