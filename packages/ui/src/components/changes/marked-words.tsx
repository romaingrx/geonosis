import { type ReactNode, use, useCallback } from "react";
import { useStore } from "zustand";
import { cn } from "../../lib/utils";
import { ChangesContext } from "./changes";
import type { ChangesStore } from "./store";

export interface MarkedChange {
	/** Unique in its `Changes`. Words that take the place of others have the same. */
	change: string;
	children?: ReactNode;
}

const INSERTED =
	"rounded-sm bg-primary/10 text-primary underline decoration-primary/50 underline-offset-2 [del+&]:ml-1";
const DELETED = "rounded-sm text-muted-foreground line-through";

export const Inserted = ({ change, children }: MarkedChange) => (
	<Marked as="ins" change={change} className={INSERTED}>
		{children}
	</Marked>
);

export const Deleted = ({ change, children }: MarkedChange) => (
	<Marked as="del" change={change} className={DELETED}>
		{children}
	</Marked>
);

interface MarkedProps extends MarkedChange {
	as: "ins" | "del";
	className: string;
}

/** A comparison without a `Changes` has nothing to go through. */
function Marked(props: MarkedProps) {
	const changes = use(ChangesContext);
	if (changes) return <Counted {...props} changes={changes} />;
	const { as: Element, className, children } = props;
	return <Element className={className}>{children}</Element>;
}

function Counted({
	as: Element,
	change,
	changes,
	className,
	children,
}: MarkedProps & { changes: ChangesStore }) {
	const isCurrent = useStore(
		changes.store,
		({ current }) => current === change,
	);
	const ref = useCallback(
		(element: HTMLElement | null) =>
			element ? changes.add(change, element) : undefined,
		[changes, change],
	);
	return (
		<Element
			ref={ref}
			data-current={isCurrent || undefined}
			className={cn(className, "data-current:bg-track")}
		>
			{children}
		</Element>
	);
}
