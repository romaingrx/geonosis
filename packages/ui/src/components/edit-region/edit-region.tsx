import { useRender } from "@base-ui/react/use-render";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { NOT_TEXT } from "../text-notes";

interface EditRegionProps {
	onEdit: () => void;
	/** Renders this element instead of a `div`, such as a `span` in a heading. */
	render?: useRender.RenderProp;
	className?: string;
	children: ReactNode;
}

/** A text that a click starts to edit. Links and notes in it still work, and a
 *  person can still select its words. The page needs a button for the keyboard too. */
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
				"-mx-2 cursor-text rounded-md px-2 transition-colors [&:hover:not(:has([data-slot=noted-words]:hover,[data-not-text]:hover,[data-not-text]:focus-within))]:bg-accent",
				className,
			),
			onClick: (event: MouseEvent) => {
				// A window of the text stands elsewhere in the page.
				const isInside =
					event.target instanceof Node &&
					event.currentTarget.contains(event.target);
				if (isInside && !isOnControl(event.target) && !hasSelection()) onEdit();
			},
			children,
		},
	});
}

const isOnControl = (target: EventTarget) =>
	target instanceof Element &&
	target.closest(`a, button, [data-slot="noted-words"], [${NOT_TEXT}]`) !==
		null;

const hasSelection = () => window.getSelection()?.isCollapsed === false;
