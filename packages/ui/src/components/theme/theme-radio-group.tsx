import { i18n } from "@geonosis/i18n";
import type { CSSProperties } from "react";
import { cn } from "../../lib/utils";
import { Label } from "../../ui/label";
import { RadioGroup, RadioGroupItem } from "../../ui/radio-group";
import { Text } from "../text";
import { THEME_NAMES, THEMES, type Theme } from "./theme";
import { useTheme } from "./use-theme";

/** Each preview shows the tokens of its own color scheme. */
const PREVIEW_SCHEME = {
	light: "scheme-light",
	dark: "scheme-dark",
} as const;

function ThemePreview({
	variant,
	className,
	style,
}: {
	variant: "light" | "dark";
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<div
			className={cn(
				"h-16 overflow-hidden rounded-sm bg-background p-1.5",
				PREVIEW_SCHEME[variant],
				className,
			)}
			style={style}
		>
			<div className="h-6 rounded-sm bg-card p-1.5">
				<div className="h-1.5 w-16 rounded-full bg-control" />
				<div className="mt-1 h-1.5 w-20 rounded-full bg-control" />
			</div>
			<div className="mt-1 flex gap-1">
				<div className="flex h-6 flex-1 items-center gap-1 rounded-sm bg-card p-1">
					<div className="size-2.5 rounded-full bg-control" />
					<div className="h-1.5 w-10 rounded-full bg-control" />
				</div>
				<div className="flex h-6 flex-1 items-center gap-1 rounded-sm bg-card p-1">
					<div className="size-2.5 rounded-full bg-control" />
					<div className="h-1.5 w-10 rounded-full bg-control" />
				</div>
			</div>
		</div>
	);
}

function ThemeTilePreview({ variant }: { variant: Theme }) {
	if (variant === "system") {
		return (
			<div className="relative">
				<ThemePreview variant="light" />
				<ThemePreview
					variant="dark"
					className="absolute inset-0"
					style={{
						clipPath: "polygon(45% 100%, 55% 0, 100% 0, 100% 100%)",
					}}
				/>
			</div>
		);
	}
	return <ThemePreview variant={variant} />;
}

interface ThemeRadioGroupProps {
	/** Applies the picked theme. The group does not call `setTheme` itself. */
	onValueChange: (theme: Theme) => void;
}

export function ThemeRadioGroup({ onValueChange }: ThemeRadioGroupProps) {
	const { theme } = useTheme();

	function handleChange(value: unknown) {
		const parsed = THEME_NAMES.find((name) => name === value);
		if (parsed === undefined)
			throw new Error(`Unknown theme: ${String(value)}`);
		if (parsed === theme) return;
		onValueChange(parsed);
	}

	return (
		<RadioGroup
			onValueChange={handleChange}
			value={theme}
			className="grid w-full grid-cols-3 gap-2 sm:w-auto"
		>
			{THEME_NAMES.map((value) => (
				<div key={value} className="min-w-0">
					<Label className="group/theme relative block cursor-pointer">
						<RadioGroupItem value={value} className="sr-only absolute" />
						<div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-2 transition-colors group-has-focus-visible/theme:ring-2 group-has-focus-visible/theme:ring-ring group-has-data-checked/theme:border-foreground group-has-data-checked/theme:bg-foreground/5 hover:bg-muted/40 hover:text-accent-foreground sm:w-36">
							<div className="rounded-sm border bg-background p-1">
								<ThemeTilePreview variant={value} />
							</div>
							<Text
								as="span"
								size="caption"
								weight="medium"
								className="block truncate text-center"
							>
								{i18n._(THEMES[value].label)}
							</Text>
						</div>
					</Label>
				</div>
			))}
		</RadioGroup>
	);
}
