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
import type { ReactElement, ReactNode } from "react";
import { useSection } from "../commands/use-destinations";
import { PageContent } from "./page-content";

const WIDTH = {
	full: "",
	/** For a short form, such as the settings. */
	narrow: "mx-auto max-w-4xl",
	/** As high as the window allows, for a page that scrolls inside. */
	fill: "flex h-full flex-col p-0 md:p-0",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The link to the record that the page is a part of. */
	parent?: ReactElement;
	place?: string;
	/** The number of the record that the page shows, before its title. */
	record?: string;
	/** The buttons at the end of the top bar. */
	actions?: ReactNode;
	width?: keyof typeof WIDTH;
	/** A panel beside the page, such as a `SidePanel`. */
	aside?: ReactNode;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({
	title,
	parent,
	place,
	record,
	actions,
	width = "full",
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
					<div className="flex h-12 shrink-0 items-center gap-2 px-4">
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
											{parent !== undefined && (
												<>
													<BreadcrumbSeparator />
													<BreadcrumbItem>
														<BreadcrumbLink render={parent} />
													</BreadcrumbItem>
												</>
											)}
											{place !== undefined && (
												<>
													<BreadcrumbSeparator />
													<BreadcrumbItem>
														<BreadcrumbPage>{place}</BreadcrumbPage>
													</BreadcrumbItem>
												</>
											)}
											{record !== undefined && (
												<>
													<BreadcrumbSeparator />
													<BreadcrumbItem>
														<BreadcrumbPage className="flex min-w-0 gap-2">
															<span className="shrink-0 text-muted-foreground">
																{record}
															</span>{" "}
															<span className="truncate max-md:hidden">
																{title}
															</span>
														</BreadcrumbPage>
													</BreadcrumbItem>
												</>
											)}
										</BreadcrumbList>
									)
								}
							>
								{actions}
							</DetailTopBar>
						</div>
					</div>
					<PageContent>
						{/* The padding is in here, so a sticky header sticks to the edge. */}
						<div
							className={cn(
								"w-full px-4 pt-4 pb-8 md:px-6 md:pt-8",
								WIDTH[width],
							)}
						>
							{children}
						</div>
					</PageContent>
				</div>
				{aside}
			</div>
		</>
	);
}
