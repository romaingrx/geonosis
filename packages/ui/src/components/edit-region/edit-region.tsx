import { useRender } from "@base-ui/react/use-render";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "../../lib/utils";

interface EditRegionProps {
	onEdit: () => void;
	/** Renders this element instead of a `div`, such as a `span` in a heading. */
	render?: useRender.RenderProp;
	className?: string;
	children: ReactNode;
}

/** A text that a click starts to edit. Links in it still work, and a person can
 *  still select its words. The page needs a button for the keyboard too. */
export function EditRegion({
	onEdit,
	render,
	className,
	children,
}: EditRegionProps) {
	return useRender({
		defaultTagName: "div",
		render,
		props: {
			"data-slot": "edit-region",
			className: cn(
				"-mx-2 cursor-text rounded-md px-2 transition-colors hover:bg-accent",
				className,
			),
			onClick: (event: MouseEvent) => {
				if (!isOnControl(event.target) && !hasSelection()) onEdit();
			},
			children,
		},
	});
}

const isOnControl = (target: EventTarget) =>
	target instanceof Element && target.closest("a, button") !== null;

const hasSelection = () => window.getSelection()?.isCollapsed === false;
