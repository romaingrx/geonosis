import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Section } from "../section";

interface PropertyGroupProps {
	title: string;
	/** Each is a `PropertyRow`. */
	children: ReactNode;
}

/** Facts of one kind in a sidebar, under a quiet title. */
export function PropertyGroup({ title, children }: PropertyGroupProps) {
	return (
		<Section title={title} size="label" tone="muted">
			<ul aria-label={title} className="flex flex-col">
				{children}
			</ul>
		</Section>
	);
}

interface PropertyRowProps {
	/** A glyph of 16 px. */
	icon?: ReactNode;
	/** A quiet value, such as a time or a cost. */
	end?: ReactNode;
	children: ReactNode;
}

export function PropertyRow({ icon, end, children }: PropertyRowProps) {
	return (
		<li className={cn(textVariants(), "flex min-h-8 min-w-0 gap-2 py-1.5")}>
			{icon ? (
				<span className="mt-px flex size-4 shrink-0 items-center justify-center">
					{icon}
				</span>
			) : null}
			<span className="min-w-0 flex-1 wrap-break-word">{children}</span>
			{end ? (
				<span
					className={cn(
						textVariants({ tone: "muted", tabular: true }),
						"flex h-lh shrink-0 items-center",
					)}
				>
					{end}
				</span>
			) : null}
		</li>
	);
}
