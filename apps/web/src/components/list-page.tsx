import { EntityListLayout } from "@geonosis/ui/patterns/entity-list-layout";
import type { ComponentProps } from "react";
import { Page } from "./page";

type ListPageProps = Pick<
	ComponentProps<typeof Page>,
	"title" | "actions" | "children"
>;

/** A page that holds one list, such as an `EntityList`. */
export function ListPage({ title, actions, children }: ListPageProps) {
	return (
		<Page title={title} actions={actions}>
			<EntityListLayout title={title}>{children}</EntityListLayout>
		</Page>
	);
}
