import {
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@geonosis/ui/breadcrumb";
import { CommandButton, PALETTE_COMMAND_ID } from "@geonosis/ui/commands";
import { cn } from "@geonosis/ui/lib/utils";
import { DetailTopBar } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const WIDTH = {
	/** One record, or a message. */
	record: "mx-auto max-w-4xl",
	/** A list. */
	full: "",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The place of the page under the list of issues, such as `#7`. */
	place?: string;
	width?: keyof typeof WIDTH;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({ title, place, width = "record", children }: PageProps) {
	const { t } = useLingui();
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="px-4 py-2">
				<DetailTopBar
					breadcrumb={
						<BreadcrumbList>
							<BreadcrumbItem>
								<BreadcrumbLink
									render={<Link to="/issues" activeOptions={{ exact: true }} />}
								>
									{t`Issues`}
								</BreadcrumbLink>
							</BreadcrumbItem>
							{place !== undefined && (
								<>
									<BreadcrumbSeparator />
									<BreadcrumbItem>
										<BreadcrumbPage>{place}</BreadcrumbPage>
									</BreadcrumbItem>
								</>
							)}
						</BreadcrumbList>
					}
				>
					<CommandButton commandId={PALETTE_COMMAND_ID} size="icon-sm" />
				</DetailTopBar>
			</div>
			<main className={cn("w-full p-4", WIDTH[width])}>{children}</main>
		</>
	);
}
