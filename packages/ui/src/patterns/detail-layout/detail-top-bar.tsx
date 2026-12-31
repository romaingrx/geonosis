import type { ReactNode } from "react";
import { PageHeader } from "../page-header";

interface DetailTopBarProps {
	/** The crumbs of the path to the record: a `BreadcrumbList`. */
	breadcrumb?: ReactNode;
	/** The place of the record in the list that the reader came from. */
	stepper?: ReactNode;
	/** The primary action. */
	children?: ReactNode;
}

/** The bar above a record page: the breadcrumb, then the stepper and the
 *  primary action on the right. */
export function DetailTopBar({
	breadcrumb,
	stepper,
	children,
}: DetailTopBarProps) {
	return (
		<PageHeader className="pb-0">
			<PageHeader.Row className="min-h-8 flex-nowrap items-center">
				{breadcrumb ? (
					<PageHeader.Breadcrumb className="min-w-0">
						{breadcrumb}
					</PageHeader.Breadcrumb>
				) : null}
				<PageHeader.Actions className="ml-auto gap-3">
					{stepper}
					{children}
				</PageHeader.Actions>
			</PageHeader.Row>
		</PageHeader>
	);
}
