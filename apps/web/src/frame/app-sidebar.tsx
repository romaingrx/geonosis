import type { Session } from "@geonosis/logic/session";
import {
	PALETTE_COMMAND_ID,
	SHORTCUTS_SHEET_COMMAND_ID,
} from "@geonosis/ui/commands";
import { SidebarMenuCommandButton } from "@geonosis/ui/commands/sidebar-commands";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
} from "@geonosis/ui/components/sidebar";
import { Text } from "@geonosis/ui/components/text";
import { ChevronLeftIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { Link, useMatchRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Mark } from "../components/mark";
import { AccountRow } from "./account-row";
import { APP_PAGES, SETTINGS, SETTINGS_PAGES } from "./navigation";
import { SidebarPage } from "./sidebar-page";
import { useCloseDrawer } from "./use-close-drawer";

export function AppSidebar({ session }: { session: Session }) {
	const { t } = useLingui();
	const isInSettings = useMatchRoute()({ to: SETTINGS, fuzzy: true }) !== false;
	useCloseDrawer();
	return (
		<Sidebar variant="inset" collapsible="icon">
			<SidebarHeader>
				<SidebarMenu>
					{isInSettings ? (
						<HomeLink icon={<ChevronLeftIcon />} label={t`Back to the app`} />
					) : (
						<HomeLink icon={<Mark />} label="Geonosis" />
					)}
					<SidebarMenuItem>
						<SidebarMenuCommandButton commandId={PALETTE_COMMAND_ID} />
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>
			<SidebarContent>
				<nav aria-label={isInSettings ? t`Settings` : t`Pages`}>
					<SidebarGroup>
						<SidebarGroupContent>
							<SidebarMenu>
								{(isInSettings ? SETTINGS_PAGES : APP_PAGES).map((to) => (
									<SidebarPage key={to} to={to} />
								))}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				</nav>
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem className="no-keyboard:hidden">
						<SidebarMenuCommandButton commandId={SHORTCUTS_SHEET_COMMAND_ID} />
					</SidebarMenuItem>
					{!isInSettings && <SidebarPage to={SETTINGS} />}
					{session.way !== "nothing" && <AccountRow session={session} />}
				</SidebarMenu>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}

function HomeLink({ icon, label }: { icon: ReactNode; label: string }) {
	return (
		<SidebarMenuItem>
			<SidebarMenuButton render={<Link to="/" />} tooltip={label}>
				{icon}
				<Text as="span" size="inherit" weight="medium">
					{label}
				</Text>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}
