import type { ComponentProps, ReactNode } from "react";
import { HeadingSection } from "../../components/heading";
import { cn } from "../../lib/utils";
import {
	type EmptySectionProps,
	SectionHeader,
	type SectionHeaderBaseProps,
	type SectionSize,
} from "./section-header";

const GAP: Record<SectionSize, string> = {
	section: "gap-3",
	group: "gap-2",
	label: "gap-1",
};

interface SectionBaseProps
	extends
		Omit<ComponentProps<"section">, "title" | "children">,
		Pick<
			SectionHeaderBaseProps,
			"title" | "size" | "tone" | "count" | "description" | "action"
		> {
	/** Aligns the header with content that pads itself, for example
	 *  `px-3` above the padded rows of a property list. */
	headerClassName?: string;
}

export type SectionProps = SectionBaseProps &
	(
		| { empty?: false; children: ReactNode }
		| (EmptySectionProps & { children?: never; headerClassName?: never })
	);

/** A titled section: a SectionHeader over the content, with one gap for
 *  each size. The title takes the current level, and the headings of the
 *  content rank one level under it. */
export function Section({
	title,
	size = "section",
	tone,
	count,
	description,
	action,
	empty,
	className,
	headerClassName,
	children,
	...props
}: SectionProps) {
	return (
		<section
			data-slot="section"
			data-line={empty ? "" : undefined}
			className={cn("flex flex-col", GAP[size], className)}
			{...props}
		>
			<SectionHeader
				title={title}
				tone={tone}
				action={action}
				{...(empty ? { empty } : { size, count, description })}
				className={headerClassName}
			/>
			{empty ? null : <HeadingSection>{children}</HeadingSection>}
		</section>
	);
}
