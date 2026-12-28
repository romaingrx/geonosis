import { t } from "@lingui/core/macro";
import { type ReactNode, useCallback, useRef, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "../../ui/alert-dialog";
import { ConfirmDescription } from "./confirm-description";
import {
	ConfirmContext,
	type ConfirmFn,
	type ConfirmOptions,
} from "./use-confirm";

interface DialogState {
	title: ReactNode;
	subject?: string | null;
	description?: ReactNode;
	confirmLabel: ReactNode;
	cancelLabel: ReactNode;
	variant: "default" | "destructive";
}

interface QueueEntry {
	resolve: (value: boolean) => void;
	onConfirm?: () => void;
	onCancel?: () => void;
	state: DialogState;
	settled: boolean;
}

/**
 * Shows one confirmation at a time. An entry stays on screen until its
 * close animation completes, then the next entry in the queue opens.
 */
export function ConfirmProvider({
	children,
	defaults,
}: {
	children: ReactNode;
	defaults?: Pick<ConfirmOptions, "confirmLabel" | "cancelLabel">;
}) {
	const [shown, setShown] = useState<QueueEntry | null>(null);
	const [open, setOpen] = useState(false);
	const shownRef = useRef<QueueEntry | null>(null);
	const queueRef = useRef<QueueEntry[]>([]);

	const show = useCallback((entry: QueueEntry | null) => {
		shownRef.current = entry;
		setShown(entry);
		setOpen(entry !== null);
	}, []);

	const defaultConfirmLabel = defaults?.confirmLabel ?? t`Continue`;
	const defaultCancelLabel = defaults?.cancelLabel ?? t`Cancel`;

	const confirm = useCallback<ConfirmFn>(
		(options) => {
			return new Promise<boolean>((resolve) => {
				const entry: QueueEntry = {
					resolve,
					onConfirm: options.onConfirm,
					onCancel: options.onCancel,
					state: {
						title: options.title,
						subject: options.subject,
						description: options.description,
						confirmLabel: options.confirmLabel ?? defaultConfirmLabel,
						cancelLabel: options.cancelLabel ?? defaultCancelLabel,
						variant: options.variant ?? "default",
					},
					settled: false,
				};
				if (shownRef.current === null) {
					show(entry);
				} else {
					queueRef.current.push(entry);
				}
			});
		},
		[defaultConfirmLabel, defaultCancelLabel, show],
	);

	const settle = useCallback((result: boolean) => {
		const entry = shownRef.current;
		if (!entry || entry.settled) return;
		entry.settled = true;
		if (result) {
			entry.onConfirm?.();
		} else {
			entry.onCancel?.();
		}
		entry.resolve(result);
		setOpen(false);
	}, []);

	return (
		<ConfirmContext.Provider value={confirm}>
			{children}
			<AlertDialog
				open={open}
				onOpenChange={(next) => {
					if (!next) settle(false);
				}}
				onOpenChangeComplete={(next) => {
					if (!next) show(queueRef.current.shift() ?? null);
				}}
			>
				{shown && (
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>{shown.state.title}</AlertDialogTitle>
							<ConfirmDescription
								subject={shown.state.subject}
								description={shown.state.description}
							/>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>{shown.state.cancelLabel}</AlertDialogCancel>
							<AlertDialogAction
								onClick={() => settle(true)}
								variant={
									shown.state.variant === "destructive"
										? "destructive"
										: "default"
								}
							>
								{shown.state.confirmLabel}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				)}
			</AlertDialog>
		</ConfirmContext.Provider>
	);
}
