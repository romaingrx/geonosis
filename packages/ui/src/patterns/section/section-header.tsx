import { t } from "@lingui/core/macro";
import type { ComponentProps, ReactNode } from "react";
import { Heading, HeadingCount } from "../../components/heading";
import { Text } from "../../components/text";
import type { Tone } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value";

/** The row of a one-line section: an empty section or a folded details
 *  grid. `DetailLayout` joins two of them that are next to each other. */
export const sectionLineClass = "flex min-h-9 items-center gap-3 border-t";
/** The title of a one-line section. The titles form a column from md up. */
export const sectionLineTitleClass = "md:w-52";

export type SectionSize = "section" | "group" | "label";

export interface SectionHeaderBaseProps extends Omit<
	ComponentProps<"header">,
	"title"
> {
	title: ReactNode;
	/** The count of items in the section, after the title. */
	count?: number;
	description?: ReactNode;
	action?: ReactNode;
	/** `group` titles a section inside a section. `label` is a quiet title
	 *  above a rail group or a sub-list. */
	size?: SectionSize;
	tone?: Tone;
}

export interface EmptySectionProps {
	/** Shows the section as one line: the title, a muted "None", and the
	 *  action. An empty section does not outweigh a full one. */
	empty: true;
	size?: never;
	count?: never;
	description?: never;
}

export type SectionHeaderProps = SectionHeaderBaseProps &
	({ empty?: false } | EmptySectionProps);

/** Borderless section header: the title, an optional description, and an
 *  optional action at the end. */
export function SectionHeader({
	title,
	count,
	description,
	action,
	empty,
	size = "section",
	tone,
	className,
	...props
}: SectionHeaderProps) {
	return (
		<header
			data-slot="section-header"
			className={cn(
				"flex justify-between gap-3",
				description ? "items-start" : "items-center",
				empty && sectionLineClass,
				className,
			)}
			{...props}
		>
			<div
				className={cn(
					"flex min-w-0 flex-col gap-1",
					empty && sectionLineTitleClass,
				)}
			>
				<Heading
					size={empty ? "group" : size}
					tone={tone}
					className={cn(
						count !== undefined && "flex items-baseline gap-2",
						empty && "truncate",
					)}
				>
					{title}
					{count === undefined ? null : <HeadingCount value={count} />}
				</Heading>
				{description ? (
					<Text as="p" size="caption" tone="muted">
						{description}
					</Text>
				) : null}
			</div>
			{empty ? (
				<Text as="span" className="flex-1">
					<NoValue label={t`None`} />
				</Text>
			) : null}
			{action ? <div className="shrink-0">{action}</div> : null}
		</header>
	);
}
