import { type ReactNode, useRef } from "react";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "../../ui/dialog";

interface WindowDialogProps {
	onClose: () => void;
	title: ReactNode;
	/** A list beside the content, and under it on a phone. */
	aside?: ReactNode;
	/** The controls over the end of the content. */
	bar?: ReactNode;
	/** Another value starts the content at its top again. */
	contentKey?: string;
	children: ReactNode;
}

/** A large window over a page, to read something without leaving the page. It
 *  is open while it is mounted. */
export function WindowDialog({
	onClose,
	title,
	aside,
	bar,
	contentKey,
	children,
}: WindowDialogProps) {
	const popup = useRef<HTMLDivElement>(null);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent ref={popup} size="window" initialFocus={popup}>
				<DialogHeader className="border-b py-3.5 pr-12 pl-5">
					<DialogTitle className="truncate text-left">{title}</DialogTitle>
				</DialogHeader>
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
					<div
						key={contentKey}
						// oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the keys that scroll need the focus in here.
						tabIndex={0}
						className="flex min-w-0 flex-1 flex-col px-5 pt-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:overflow-y-auto"
					>
						<div className="mx-auto w-full max-w-180 flex-1 pb-8">
							{children}
						</div>
						{bar ? (
							<div className="sticky bottom-0 flex justify-center pb-4">
								<div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-popover py-1.5 pr-1.5 pl-3 shadow-float">
									{bar}
								</div>
							</div>
						) : null}
					</div>
					{aside === undefined ? null : (
						<aside className="shrink-0 border-t p-3 md:w-64 md:overflow-y-auto md:border-t-0 md:border-l">
							{aside}
						</aside>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
