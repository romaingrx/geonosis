import {
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@geonosis/ui/breadcrumb";
import { Button } from "@geonosis/ui/button";
import { CommandButton, PALETTE_COMMAND_ID } from "@geonosis/ui/commands";
import { cn } from "@geonosis/ui/lib/utils";
import { DetailTopBar } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkProps } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { useDestinations } from "../commands/use-destinations";

const WIDTH = {
	record: "mx-auto max-w-4xl",
	full: "",
	/** As high as the window under the top bar, for a page that scrolls inside. */
	fill: "flex h-[calc(100dvh-3rem)] flex-col p-0",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The destination that the page belongs to. A failure belongs to none. */
	root?: LinkProps["to"];
	/** The link to the record that the page is a part of. */
	parent?: ReactElement;
	place?: string;
	width?: keyof typeof WIDTH;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({
	title,
	root,
	parent,
	place,
	width = "record",
	children,
}: PageProps) {
	const { i18n } = useLingui();
	const destinations = useDestinations();
	const here = destinations.find(({ to }) => to === root);
	const others = destinations.filter((one) => one !== here);
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="px-4 py-2">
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
							</BreadcrumbList>
						)
					}
				>
					{others.map(({ to, title: label }) => (
						<Button
							key={to}
							variant="ghost"
							size="sm"
							render={<Link to={to} />}
						>
							{i18n._(label)}
						</Button>
					))}
					<CommandButton commandId={PALETTE_COMMAND_ID} size="icon-sm" />
				</DetailTopBar>
			</div>
			<main className={cn("w-full p-4", WIDTH[width])}>{children}</main>
		</>
	);
}
