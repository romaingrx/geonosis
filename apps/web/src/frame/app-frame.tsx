import { ToggleSidebarCommand } from "@geonosis/ui/commands/sidebar-commands";
import { SidebarInset, SidebarProvider } from "@geonosis/ui/components/sidebar";
import { SkipLink } from "@geonosis/ui/components/skip-link";
import type { ReactNode } from "react";
import { catalog } from "../commands/catalog";
import { AppSidebar } from "./app-sidebar";
import { CONTENT_ID } from "./content";
import { useSidebarStore } from "./sidebar-store";

/** What stays in place while the pages change. */
export function AppFrame({ children }: { children: ReactNode }) {
	const { isOpen, setOpen, width, setWidth } = useSidebarStore();
	return (
		<SidebarProvider
			open={isOpen}
			onOpenChange={setOpen}
			width={width}
			onWidthChange={setWidth}
		>
			<SkipLink targetId={CONTENT_ID} />
			<ToggleSidebarCommand scope={catalog.global} />
			<AppSidebar />
			<SidebarInset>{children}</SidebarInset>
		</SidebarProvider>
	);
}
