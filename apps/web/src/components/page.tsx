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
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useSection } from "../commands/use-destinations";
import { PageContent } from "./page-content";

const WIDTH = {
	record: "mx-auto max-w-4xl",
	full: "",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	place?: string;
	width?: keyof typeof WIDTH;
	/** A panel beside the page, such as a `SidePanel`. */
	aside?: ReactNode;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({
	title,
	place,
	width = "record",
	aside,
	children,
}: PageProps) {
	const { i18n } = useLingui();
	const here = useSection();
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="flex min-h-0 flex-1">
				<div className="flex min-w-0 flex-1 flex-col">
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
														<Link
															to={here.to}
															activeOptions={{ exact: true }}
														/>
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
					<PageContent>
						{/* The padding is in here, so a sticky header sticks to the edge. */}
						<div className={cn("w-full px-4 pt-4 pb-8 md:px-6", WIDTH[width])}>
							{children}
						</div>
					</PageContent>
				</div>
				{aside}
			</div>
		</>
	);
}
