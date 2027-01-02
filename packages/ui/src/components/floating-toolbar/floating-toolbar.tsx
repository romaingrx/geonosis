import { useRender } from "@base-ui/react/use-render";
import type { ReactNode, Ref } from "react";

interface FloatingToolbarProps {
	/** The name for a screen reader. */
	label: string;
	/** Renders this element instead of a `div`, such as one that gives the
	 *  toolbar its place. */
	render?: useRender.RenderProp;
	ref?: Ref<HTMLElement>;
	children: ReactNode;
}

/** What a person can do with the words that they selected, in an editor and
 *  in a text to read. */
export function FloatingToolbar({
	label,
	render,
	ref,
	children,
}: FloatingToolbarProps) {
	return useRender({
		defaultTagName: "div",
		render,
		ref,
		props: {
			role: "toolbar",
			"aria-label": label,
			className:
				"z-50 flex max-w-[calc(100vw-(--spacing(4)))] items-center gap-0.5 overflow-x-strip rounded-lg border surface-floating p-0.5 outline-none *:shrink-0 focus-visible:border-ring",
			children,
		},
	});
}
