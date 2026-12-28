"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import type { CSSProperties } from "react";
import { cn } from "../lib/utils";

function Tabs({
	className,
	orientation = "horizontal",
	...props
}: TabsPrimitive.Root.Props) {
	return (
		<TabsPrimitive.Root
			data-slot="tabs"
			data-orientation={orientation}
			orientation={orientation}
			className={cn(
				"group/tabs flex gap-2 data-[orientation=horizontal]:flex-col",
				className,
			)}
			{...props}
		/>
	);
}

const tabsListVariants = cva(
	"group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-[orientation=horizontal]/tabs:h-8 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none",
	{
		variants: {
			variant: {
				default: "bg-muted",
				line: "relative gap-1 bg-transparent",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	},
);

function TabsList({
	className,
	variant = "default",
	activateOnFocus = true,
	children,
	...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
	return (
		<TabsPrimitive.List
			data-slot="tabs-list"
			data-variant={variant}
			activateOnFocus={activateOnFocus}
			className={cn(tabsListVariants({ variant }), className)}
			{...props}
		>
			{children}
			{variant === "line" && (
				<TabsPrimitive.Indicator
					data-slot="tabs-indicator"
					className={cn(
						"absolute bg-foreground transition-transform duration-160 ease-standard",
						"data-[orientation=horizontal]:bottom-[-0.5px] data-[orientation=horizontal]:left-0 data-[orientation=horizontal]:h-0.5 data-[orientation=horizontal]:w-px data-[orientation=horizontal]:origin-left",
						"data-[orientation=vertical]:top-0 data-[orientation=vertical]:right-0 data-[orientation=vertical]:h-px data-[orientation=vertical]:w-0.5 data-[orientation=vertical]:origin-top",
					)}
					style={lineIndicatorStyle}
				/>
			)}
		</TabsPrimitive.List>
	);
}

/**
 * Layout places the bar on the cross axis, 2 px past the tab's border, so
 * the browser snaps it to a pixel row. A transform slides and stretches a
 * 1 px bar along the tab inside its 1 px border. Each end is rounded on
 * its own, as the browser snaps the edges of a box, so the bar stays sharp
 * and as long as a laid-out underline.
 */
function lineIndicatorStyle({
	orientation,
	activeTabPosition: at,
	activeTabSize: size,
}: TabsPrimitive.Indicator.State): CSSProperties | undefined {
	if (at === null || size === null) return undefined;
	const [tabStart, tabLength] =
		orientation === "horizontal"
			? [at.left, size.width]
			: [at.top, size.height];
	const start = Math.round(tabStart + 1);
	const end = Math.round(tabStart + tabLength - 1);
	return {
		transform:
			orientation === "horizontal"
				? `translateX(${start}px) scaleX(${end - start})`
				: `translateY(${start}px) scaleY(${end - start})`,
	};
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
	return (
		<TabsPrimitive.Tab
			data-slot="tabs-trigger"
			className={cn(
				"touch-hit-area relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:data-active:shadow-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
				"group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
				"data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
	return (
		<TabsPrimitive.Panel
			data-slot="tabs-content"
			// The closing panel stays mounted until its exit animation ends.
			// It has no animation, so it hides at once and the open panel
			// does not show below it for a frame.
			className={cn(
				"flex-1 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-ending-style:hidden",
				className,
			)}
			{...props}
		/>
	);
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
