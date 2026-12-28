import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import type { ReactNode } from "react";
import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerDescription,
	DrawerHeader,
	DrawerTitle,
	DrawerVirtualKeyboardProvider,
} from "../../ui/drawer";

export interface FullScreenSheetProps {
	open: boolean;
	onOpenChange: (
		open: boolean,
		eventDetails: DrawerPrimitive.Root.ChangeEventDetails,
	) => void;
	title: ReactNode;
	description?: ReactNode;
	/** The control before the title in the top bar, e.g. a close button. */
	leading: ReactNode;
	/** The control after the title in the top bar, e.g. Save. */
	trailing: ReactNode;
	children: ReactNode;
}

/**
 * The phone frame of a record form: a top bar with the title
 * between two controls, over a body that scrolls. A swipe down closes it
 * when the body is at the top. `dvh` keeps the bar on screen when the
 * browser bars change the viewport.
 */
export function FullScreenSheet({
	open,
	onOpenChange,
	title,
	description,
	leading,
	trailing,
	children,
}: FullScreenSheetProps) {
	return (
		<Drawer open={open} onOpenChange={onOpenChange}>
			<DrawerVirtualKeyboardProvider>
				<DrawerContent className="top-0 h-dvh max-h-none rounded-none border-t-0 pb-0">
					{/* Equal side columns keep the title in the centre. */}
					<DrawerHeader className="grid shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 border-b px-2 pt-[calc(0.25rem+env(safe-area-inset-top))] pb-1">
						<div className="justify-self-start">{leading}</div>
						<DrawerTitle className="truncate text-center">{title}</DrawerTitle>
						<div className="justify-self-end">{trailing}</div>
					</DrawerHeader>
					<DrawerBody className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
						{description === undefined ? null : (
							<DrawerDescription className="mb-4">
								{description}
							</DrawerDescription>
						)}
						{children}
					</DrawerBody>
				</DrawerContent>
			</DrawerVirtualKeyboardProvider>
		</Drawer>
	);
}
