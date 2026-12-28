import { t } from "@lingui/core/macro";
import type { ComponentProps, ReactNode } from "react";
import { type HeadingProps, SurfaceTitle } from "../../components/heading";
import { Text, type TextProps } from "../../components/text";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

/**
 * Compound page header. Slots are composed by the consumer:
 *
 *   <PageHeader>
 *     <PageHeader.Breadcrumb>...</PageHeader.Breadcrumb>
 *     <PageHeader.Row>
 *       <PageHeader.Title>Runs</PageHeader.Title>
 *       <PageHeader.Actions><Button>New</Button></PageHeader.Actions>
 *     </PageHeader.Row>
 *     <PageHeader.Description>Every run in this organization.</PageHeader.Description>
 *   </PageHeader>
 *
 * Entity-agnostic. Open to extension — consumers can add their own
 * slots without this component growing props.
 */
function PageHeader({ className, ...props }: ComponentProps<"header">) {
	return (
		<header
			data-slot="page-header"
			className={cn("space-y-2 pb-6", className)}
			{...props}
		/>
	);
}

function PageHeaderRow({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="page-header-row"
			className={cn(
				"flex flex-wrap items-start justify-between gap-3",
				className,
			)}
			{...props}
		/>
	);
}

function PageHeaderTitle(props: Omit<HeadingProps, "size">) {
	return <SurfaceTitle data-slot="page-header-title" size="page" {...props} />;
}

function PageHeaderDescription(props: Omit<TextProps<"p">, "as">) {
	return (
		<Text as="p" data-slot="page-header-description" tone="muted" {...props} />
	);
}

function PageHeaderActions({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			data-slot="page-header-actions"
			className={cn("flex shrink-0 items-center gap-2", className)}
		>
			{children}
		</div>
	);
}

function PageHeaderBreadcrumb({ className, ...props }: ComponentProps<"nav">) {
	return (
		<nav
			data-slot="page-header-breadcrumb"
			aria-label={t`Breadcrumb`}
			className={cn(
				"flex items-center gap-1.5",
				textVariants({ tone: "muted" }),
				className,
			)}
			{...props}
		/>
	);
}

PageHeader.Row = PageHeaderRow;
PageHeader.Title = PageHeaderTitle;
PageHeader.Description = PageHeaderDescription;
PageHeader.Actions = PageHeaderActions;
PageHeader.Breadcrumb = PageHeaderBreadcrumb;

export { PageHeader, PageHeaderActions, PageHeaderRow, PageHeaderTitle };
