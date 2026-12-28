import type { ReactNode } from "react";
import { Text } from "../../components/text";
import { cn } from "../../lib/utils";

export interface SettingsGroupProps {
	children: ReactNode;
	className?: string;
}

export function SettingsGroup({ children, className }: SettingsGroupProps) {
	return (
		<div data-slot="settings-group" className={cn("divide-y", className)}>
			{children}
		</div>
	);
}

export interface SettingsRowProps {
	/** A mark before the title, such as the logo of an application. */
	leading?: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	children: ReactNode;
	className?: string;
	copyClassName?: string;
	controlClassName?: string;
	align?: "start" | "center";
}

export function SettingsRow({
	leading,
	title,
	description,
	children,
	className,
	copyClassName,
	controlClassName,
	align = "center",
}: SettingsRowProps) {
	return (
		<div
			data-slot="settings-row"
			data-align={align}
			className={cn(
				"flex flex-col gap-3 px-5 py-2 sm:flex-row sm:justify-between",
				align === "center" ? "sm:items-center" : "sm:items-start",
				className,
			)}
		>
			<div
				className={cn(
					"flex min-w-0 gap-3",
					align === "center" ? "items-center" : "items-start",
				)}
			>
				{leading}
				{/* At the top, the title centres on the first line of an h-8 control. */}
				<div
					className={cn(
						"min-w-0 space-y-1",
						align === "start" && "sm:pt-2",
						copyClassName,
					)}
				>
					<Text
						as="div"
						data-slot="settings-row-title"
						weight="medium"
						leading="none"
					>
						{title}
					</Text>
					{description ? (
						<Text
							as="p"
							data-slot="settings-row-description"
							size="caption"
							tone="muted"
							className="max-w-md"
						>
							{description}
						</Text>
					) : null}
				</div>
			</div>
			<div
				data-slot="settings-row-control"
				className={cn(
					"flex w-full justify-start sm:w-auto sm:justify-end",
					controlClassName,
				)}
			>
				{children}
			</div>
		</div>
	);
}
