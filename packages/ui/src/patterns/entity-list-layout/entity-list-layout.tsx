import type { ComponentProps, ReactNode } from "react";
import { PageHeader } from "../page-header";

interface EntityListLayoutProps extends Omit<
	ComponentProps<"section">,
	"title"
> {
	/** The name of the list. The top bar shows it in the breadcrumb, so
	 *  the page gives it only to assistive technology. */
	title: string;
	toolbar?: ReactNode;
}

/**
 * The scaffold of each list page: the toolbar and the body. The top bar
 * holds the title. It knows no entity.
 */
function EntityListLayout({
	title,
	toolbar,
	children,
	...props
}: EntityListLayoutProps) {
	return (
		<section data-slot="entity-list-layout" {...props}>
			<PageHeader.Title className="sr-only">{title}</PageHeader.Title>
			{toolbar && (
				<div data-slot="entity-list-toolbar-wrapper" className="pb-3">
					{toolbar}
				</div>
			)}
			{children}
		</section>
	);
}

export { EntityListLayout };
