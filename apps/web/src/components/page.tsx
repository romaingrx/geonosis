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
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const WIDTH = {
	record: "mx-auto max-w-4xl",
	full: "",
} as const;

const ROOTS = {
	issues: { to: "/issues", label: msg`Issues` },
	map: { to: "/map", label: msg`Map` },
} as const;

type Root = keyof typeof ROOTS;

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	/** The list or the drawing that the page belongs to. */
	root: Root;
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
	const here = ROOTS[root];
	const others = Object.values(ROOTS).filter((one) => one !== here);
	return (
		<>
			<title>{`${title} · Geonosis`}</title>
			<div className="px-4 py-2">
				<DetailTopBar
					breadcrumb={
						<BreadcrumbList>
							<BreadcrumbItem>
								<BreadcrumbLink
									render={<Link to={here.to} activeOptions={{ exact: true }} />}
								>
									{i18n._(here.label)}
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
					{others.map(({ to, label }) => (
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
