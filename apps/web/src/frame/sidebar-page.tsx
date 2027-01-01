import { commandId, CommandShortcut } from "@geonosis/ui/commands";
import {
	SidebarMenuButton,
	SidebarMenuItem,
} from "@geonosis/ui/components/sidebar";
import { useLingui } from "@lingui/react/macro";
import {
	Link,
	type LinkProps,
	useMatches,
	useMatchRoute,
} from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { useDestination } from "../commands/use-destinations";

/** The link to a page, which stays marked on the pages under it. */
export function SidebarPage({ to }: { to: NonNullable<LinkProps["to"]> }) {
	const { i18n } = useLingui();
	const { title, icon: Icon, command, badge: Badge } = useDestination(to);
	const isSection = useMatches({
		select: (matches) => matches.at(-1)?.staticData.section === to,
	});
	const isHere = useMatchRoute()({ to, fuzzy: true }) !== false;
	const label = i18n._(title);
	return (
		<SidebarMenuItem>
			<SidebarMenuButton
				render={<Link to={to} />}
				tooltip={label}
				isActive={isHere || isSection}
				badge={Badge && <Badge />}
				shortcut={
					<CommandShortcut commandId={commandId(catalog.global, command)} />
				}
			>
				<Icon />
				<span className="min-w-0 truncate">{label}</span>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}
