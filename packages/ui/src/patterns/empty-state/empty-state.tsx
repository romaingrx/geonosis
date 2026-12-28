import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { Heading, SurfaceTitle } from "../../components/heading";
import { Text } from "../../components/text";
import { SearchIcon } from "../../icons";
import type { IconLike } from "../../icons/types";
import { cn } from "../../lib/utils";

interface PageEmptyStateProps {
	/** The default. An empty page, list, or card: the icon, the title, one
	 *  line of help, and one action, in the centre. */
	variant?: "page";
	icon?: IconLike;
	title: ReactNode;
	description?: ReactNode;
	action?: ReactNode;
	className?: string;
}

interface SectionEmptyStateProps {
	/** An empty section of a record: one muted line, then the action that
	 *  fills the section, such as "Add party". */
	variant: "section";
	title: ReactNode;
	action?: ReactNode;
	className?: string;
}

type EmptyStateProps = PageEmptyStateProps | SectionEmptyStateProps;

interface StateFrameProps extends Omit<PageEmptyStateProps, "title"> {
	heading: ReactNode;
}

function StateFrame({
	icon: Icon,
	heading,
	description,
	action,
	className,
}: StateFrameProps) {
	return (
		<div
			data-slot="empty-state"
			className={cn(
				"flex flex-col items-center justify-center gap-3 px-6 py-12 text-center",
				className,
			)}
		>
			{Icon && (
				<div
					data-slot="empty-state-icon"
					className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
				>
					<Icon className="size-5" />
				</div>
			)}
			{heading}
			{description && (
				<Text
					as="p"
					data-slot="empty-state-description"
					tone="muted"
					className="max-w-sm"
				>
					{description}
				</Text>
			)}
			{action && (
				<div data-slot="empty-state-action" className="mt-2 empty:hidden">
					{action}
				</div>
			)}
		</div>
	);
}

/**
 * The one empty state of the product. A `page` state tells what the
 * place holds and how to start; a `section` state is one quiet line in a
 * record, so that an empty section does not outweigh a full one.
 */
function EmptyState(props: EmptyStateProps) {
	if (props.variant === "section") {
		const { title, action, className } = props;
		return (
			<div
				data-slot="empty-state"
				className={cn(
					"flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1",
					className,
				)}
			>
				<Text as="p" tone="muted">
					{title}
				</Text>
				{action ? (
					<div data-slot="empty-state-action" className="flex empty:hidden">
						{action}
					</div>
				) : null}
			</div>
		);
	}
	const { title, ...rest } = props;
	return (
		<StateFrame
			heading={
				<Heading data-slot="empty-state-title" size="section">
					{title}
				</Heading>
			}
			{...rest}
		/>
	);
}

type ErrorStateProps = Omit<PageEmptyStateProps, "variant">;

/**
 * An error or a not-found state that replaces the whole surface. Its title
 * is the title of the surface: the `h1` of a page, or the `h2` of a sheet.
 */
function ErrorState({ title, ...props }: ErrorStateProps) {
	return (
		<StateFrame
			heading={
				<SurfaceTitle data-slot="empty-state-title" size="section">
					{title}
				</SurfaceTitle>
			}
			{...props}
		/>
	);
}

interface NoSearchResultsProps {
	/** Title override — defaults to `No <resourceLabel> found`. Use for
	 *  context-bearing variants (e.g. a saved view's name). */
	title?: ReactNode;
	/** The active query — shown in the description for context. */
	query?: string;
	/** Entity label, pluralized. Defaults to "results". */
	resourceLabel?: string;
	/** Description override. Defaults to a text about `query`. */
	description?: ReactNode;
	/** Optional CTA (usually "Clear search"). */
	action?: ReactNode;
	className?: string;
}

/**
 * No-match variant shown when a filter or query yields zero rows.
 * Distinct from `<EmptyState>` (first-run) so the caller doesn't
 * conflate "nothing exists" with "nothing matched".
 */
function NoSearchResults({
	title,
	query,
	resourceLabel,
	description,
	action,
	className,
}: NoSearchResultsProps) {
	// Two distinct messages instead of interpolating the "results"
	// default into one: the generic sentence translates as a whole,
	// while the parameterized one keeps the caller's entity label as an
	// ICU placeholder.
	const defaultTitle =
		resourceLabel === undefined
			? t`No results found`
			: t`No ${resourceLabel} found`;
	return (
		<EmptyState
			icon={SearchIcon}
			title={title ?? defaultTitle}
			description={
				description ??
				(query
					? t`Nothing matches “${query}”. Try a different search.`
					: t`Try a different search or clear your filters.`)
			}
			action={action}
			className={className}
		/>
	);
}

export { EmptyState, ErrorState, NoSearchResults };
