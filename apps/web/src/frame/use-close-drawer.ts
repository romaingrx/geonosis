import { useSidebar } from "@geonosis/ui/components/sidebar";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

/** Closes the sidebar of a phone when a page opens. */
export function useCloseDrawer(): void {
	const { setOpenMobile } = useSidebar();
	const router = useRouter();
	// oxlint-disable-next-line effects/no-direct-effect -- the router tells of a new page outside React.
	useEffect(
		() => router.subscribe("onBeforeNavigate", () => setOpenMobile(false)),
		[router, setOpenMobile],
	);
}
