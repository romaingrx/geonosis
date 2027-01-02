import { t } from "@lingui/core/macro";
import { type ReactNode, useId } from "react";
import { mediaQueryHook } from "../../hooks/media-query";
import { CloseIcon } from "../../icons/core";
import { AppSheet } from "../app-sheet";
import { Heading } from "../heading";
import { IconButton } from "../icon-button";

/** A narrower window has no room for the page and the panel. */
const useIsNarrow = mediaQueryHook("(max-width: 1023px)");

interface SidePanelProps {
	open: boolean;
	onClose: () => void;
	title: ReactNode;
	/** A mark after the title. */
	badge?: ReactNode;
	/** Facts and controls at the end of the header. */
	trailing?: ReactNode;
	/** Fills the panel, and scrolls on its own. */
	children: ReactNode;
}

/** A panel beside the page, which stays readable. A narrow window shows it as a
 *  full page. */
export function SidePanel(props: SidePanelProps) {
	const Panel = useIsNarrow() ? FullPage : Docked;
	return <Panel {...props} />;
}

function Docked({
	open,
	onClose,
	title,
	badge,
	trailing,
	children,
}: SidePanelProps) {
	const id = useId();
	if (!open) return null;
	return (
		<aside
			ref={borrowFocus}
			tabIndex={-1}
			aria-labelledby={id}
			data-slot="side-panel"
			className="flex w-104 shrink-0 flex-col border-l bg-card text-card-foreground outline-none xl:w-120"
		>
			<header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
				<Heading id={id} size="section" className="min-w-0 truncate">
					{title}
				</Heading>
				{badge}
				<div className="ml-auto flex shrink-0 items-center gap-1">
					{trailing}
					<IconButton
						label={t`Close`}
						onClick={onClose}
						className="-mr-1.5 text-muted-foreground hover:text-foreground"
					>
						<CloseIcon />
					</IconButton>
				</div>
			</header>
			<div className="min-h-0 flex-1">{children}</div>
		</aside>
	);
}

const FullPage = ({
	open,
	onClose,
	title,
	badge,
	trailing,
	children,
}: SidePanelProps) => (
	<AppSheet
		open={open}
		onOpenChange={(next) => {
			if (!next) onClose();
		}}
		heading={{
			title: (
				<span className="flex min-w-0 items-center gap-2">
					<span className="truncate">{title}</span>
					{badge}
				</span>
			),
			trailing,
		}}
		className="inset-0 size-full rounded-none bg-card text-card-foreground ring-0 sm:max-w-none"
	>
		{children}
	</AppSheet>
);

/** Gives the focus back to what opened the panel, unless it is elsewhere by then. */
function borrowFocus(panel: HTMLElement | null) {
	if (panel === null) return undefined;
	const before = document.activeElement;
	panel.focus({ preventScroll: true });
	return () => {
		if (panel.contains(document.activeElement) && before instanceof HTMLElement)
			before.focus({ preventScroll: true });
	};
}
