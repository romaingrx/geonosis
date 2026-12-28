import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { type IconLike, ServiceIcon } from "../../icons";
import { tagToneFromSeed, toneSurfaceClass } from "../../lib/tone";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "../../ui/avatar";

/** Keeps the initials from flashing before a cached photo loads. */
const FALLBACK_DELAY_MS = 600;

/** The mark of a person without a name. */
const UNNAMED = "·";

const personAvatarVariants = cva("", {
	variants: {
		size: {
			sm: "size-5",
			md: "size-7",
			lg: "size-10",
			xl: "size-14",
		},
		kind: {
			person: "rounded-full",
			company: "rounded-md",
			application: "rounded-md",
			service: "rounded-full",
		},
	},
	defaultVariants: { size: "sm", kind: "person" },
});

/** `AvatarFallback` sets its own font size, so the size of the initials
 *  goes on the fallback, not on the root. */
const FALLBACK_SIZE = {
	sm: cn(
		textVariants({ size: "caption", weight: "medium", leading: "none" }),
		"tracking-tight [&>svg]:size-3",
	),
	md: cn(textVariants({ weight: "medium" }), "[&>svg]:size-4"),
	lg: cn(textVariants({ size: "title", weight: "medium" }), "[&>svg]:size-5"),
	xl: cn(textVariants({ size: "display", weight: "medium" }), "[&>svg]:size-6"),
} as const;

export type PersonAvatarSize = keyof typeof FALLBACK_SIZE;
export type PersonKind = "person" | "company" | "application" | "service";

export interface PersonAvatarProps extends Omit<
	ComponentProps<typeof Avatar>,
	"children" | "size"
> {
	/** The id of the person. The same id gives the same tint on every
	 *  page. */
	seed: string;
	/** Two letters, from {@link personInitials} or from the server. An
	 *  empty string shows a dot. */
	initials: string;
	/** A company and an application show a square. A service shows its
	 *  `icon` in place of the initials and the image. */
	kind?: PersonKind;
	/** The icon of a service. */
	icon?: IconLike;
	/** The URL of the photo. A 404 falls back to the initials. */
	src?: string;
	size?: PersonAvatarSize;
}

/** The props that name the person of a `PersonAvatar`. */
export type PersonIdentity = Pick<
	PersonAvatarProps,
	"seed" | "initials" | "kind" | "icon" | "src"
>;

/**
 * The mark of a person or a company: a photo, or two initials on a tint
 * that the id fixes. Assistive technology skips it: each call site prints
 * the name next to it.
 */
export function PersonAvatar({
	seed,
	initials,
	kind = "person",
	icon: Icon = ServiceIcon,
	src,
	size = "sm",
	className,
	...rest
}: PersonAvatarProps) {
	const image = kind === "service" ? undefined : src;
	return (
		<Avatar
			aria-hidden="true"
			data-kind={kind}
			className={cn(personAvatarVariants({ size, kind }), className)}
			{...rest}
		>
			{image ? <AvatarImage src={image} alt="" /> : null}
			<AvatarFallback
				delay={image ? FALLBACK_DELAY_MS : undefined}
				className={cn(
					FALLBACK_SIZE[size],
					kind === "service"
						? "bg-muted text-muted-foreground"
						: toneSurfaceClass(tagToneFromSeed(seed)),
				)}
			>
				{kind === "service" ? <Icon aria-hidden /> : initials || UNNAMED}
			</AvatarFallback>
		</Avatar>
	);
}
