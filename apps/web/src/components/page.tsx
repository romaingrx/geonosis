import {
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@geonosis/ui/breadcrumb";
import { SidebarTrigger } from "@geonosis/ui/components/sidebar";
import { cn } from "@geonosis/ui/lib/utils";
import { DetailTopBar } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkProps } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useDestinations } from "../commands/use-destinations";
import { CONTENT_ID } from "../frame/content";

const WIDTH = {
	record: "mx-auto max-w-4xl",
	full: "",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The destination that the page belongs to. A failure belongs to none. */
	root?: LinkProps["to"];
	place?: string;
	width?: keyof typeof WIDTH;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({
	title,
	root,
	place,
	width = "record",
	children,
}: PageProps) {
	const { i18n } = useLingui();
	const here = useDestinations().find(({ to }) => to === root);
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
				<SidebarTrigger className="-ml-1" />
				<div className="min-w-0 flex-1">
					<DetailTopBar
						breadcrumb={
							here && (
								<BreadcrumbList>
									<BreadcrumbItem>
										<BreadcrumbLink
											render={
												<Link to={here.to} activeOptions={{ exact: true }} />
											}
										>
											{i18n._(here.title)}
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
							)
						}
					/>
				</div>
			</div>
			<div
				id={CONTENT_ID}
				tabIndex={-1}
				className="min-h-0 flex-1 overflow-y-auto outline-none"
			>
				{/* The padding is in here, so a sticky header sticks to the edge. */}
				<div className={cn("w-full px-4 pt-4 pb-8 md:px-6", WIDTH[width])}>
					{children}
				</div>
			</div>
		</>
	);
}
