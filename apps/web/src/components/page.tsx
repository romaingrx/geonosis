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
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const WIDTH = {
	record: "mx-auto max-w-4xl",
	full: "",
} as const;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The list or the drawing that the page belongs to. */
	root?: "issues" | "map";
	place?: string;
	width?: keyof typeof WIDTH;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({
	title,
	root = "issues",
	place,
	width = "record",
	children,
}: PageProps) {
	const { t } = useLingui();
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="px-4 py-2">
				<DetailTopBar
					breadcrumb={
						<BreadcrumbList>
							<BreadcrumbItem>
								{root === "issues" ? (
									<BreadcrumbLink
										render={
											<Link to="/issues" activeOptions={{ exact: true }} />
										}
									>
										{t`Issues`}
									</BreadcrumbLink>
								) : (
									<BreadcrumbPage>{t`Map`}</BreadcrumbPage>
								)}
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
					<Button
						variant="ghost"
						size="sm"
						render={<Link to={root === "issues" ? "/map" : "/issues"} />}
					>
						{root === "issues" ? t`Map` : t`Issues`}
					</Button>
					<CommandButton commandId={PALETTE_COMMAND_ID} size="icon-sm" />
				</DetailTopBar>
			</div>
			<main className={cn("w-full p-4", WIDTH[width])}>{children}</main>
		</>
	);
}
