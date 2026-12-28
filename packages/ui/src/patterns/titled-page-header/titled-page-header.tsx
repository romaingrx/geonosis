import type { ReactNode } from "react";
import { PageHeader } from "../page-header";

interface TitledPageHeaderProps {
	title: ReactNode;
	description?: ReactNode;
	/** The main action of the page, at the right end of the title row. */
	actions?: ReactNode;
}

/**
 * The header of a settings page: the title and the action on one row,
 * then the description. The title row keeps the height of an
 * icon button, so the body under it starts at the same place on each
 * page, with or without an action.
 */
export function TitledPageHeader({
	title,
	description,
	actions,
}: TitledPageHeaderProps) {
	return (
		<PageHeader data-slot="titled-page-header">
			<PageHeader.Row className="min-h-8 flex-nowrap items-center">
				<PageHeader.Title className="min-w-0 truncate">
					{title}
				</PageHeader.Title>
				{actions !== undefined && (
					<PageHeader.Actions>{actions}</PageHeader.Actions>
				)}
			</PageHeader.Row>
			{description !== undefined && (
				<PageHeader.Description>{description}</PageHeader.Description>
			)}
		</PageHeader>
	);
}
