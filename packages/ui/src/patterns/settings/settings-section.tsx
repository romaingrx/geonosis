import { i18n } from "@geonosis/i18n";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { HeadingSection } from "../../components/heading";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Card,
	CardAction,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../../ui/card";
import type { PageSection } from "./page-section";

// Linear-style flat card: hairline border, no drop shadow, soft ~11px
// radius (deliberately overrides the base `Card`'s `shadow-sm`).
// `variant="destructive"` is the restrained danger-zone treatment — a faint
// destructive hairline, no loud fill; the matching title tint lives in
// `settingsSectionTitleVariants` so both parts read one `variant`.
const settingsSectionVariants = cva(
	"gap-2 rounded-xl border-[0.5px] py-3 shadow-none",
	{
		variants: {
			variant: {
				default: "",
				destructive: "border-destructive/30",
			},
		},
		defaultVariants: { variant: "default" },
	},
);

const settingsSectionTitleVariants = cva("", {
	variants: {
		variant: {
			default: "",
			destructive: "text-destructive",
		},
	},
	defaultVariants: { variant: "default" },
});

export type SettingsSectionProps = Omit<
	ComponentProps<typeof Card>,
	"title" | "id"
> &
	VariantProps<typeof settingsSectionVariants> &
	SettingsSectionHeading & {
		description?: ReactNode;
		action?: ReactNode;
		contentClassName?: string;
		headerClassName?: string;
		titleClassName?: string;
		descriptionClassName?: string;
	};

type SettingsSectionHeading =
	/** A section that a link opens: it takes its id and its title. */
	| { section: PageSection; title?: never }
	/** Omit `title` for a title-less card (Linear-style) — the header is
	 *  skipped entirely unless a `title`, `description`, or `action` is
	 *  present. Without a title, the headings of the content take the
	 *  current level, as a title would. */
	| { section?: never; title?: ReactNode };

export function SettingsSection({
	variant,
	section,
	title: ownTitle,
	description,
	action,
	children,
	className,
	contentClassName,
	headerClassName,
	titleClassName,
	descriptionClassName,
	...props
}: SettingsSectionProps) {
	const title = section ? i18n._(section.title) : ownTitle;
	return (
		<Card
			data-slot="settings-section"
			id={section?.id}
			className={cn(
				settingsSectionVariants({ variant }),
				section && "scroll-mt-4",
				className,
			)}
			{...props}
		>
			{title || description || action ? (
				<CardHeader
					data-slot="settings-section-header"
					className={cn("px-5", headerClassName)}
				>
					{title ? (
						<CardTitle
							data-slot="settings-section-title"
							className={cn(
								settingsSectionTitleVariants({ variant }),
								titleClassName,
							)}
						>
							{title}
						</CardTitle>
					) : null}
					{description ? (
						<CardDescription
							data-slot="settings-section-description"
							className={cn(
								textVariants({ size: "caption", tone: "muted" }),
								descriptionClassName,
							)}
						>
							{description}
						</CardDescription>
					) : null}
					{action ? (
						<CardAction data-slot="settings-section-action">
							{action}
						</CardAction>
					) : null}
				</CardHeader>
			) : null}
			<div data-slot="settings-section-content" className={contentClassName}>
				{title ? <HeadingSection>{children}</HeadingSection> : children}
			</div>
		</Card>
	);
}
