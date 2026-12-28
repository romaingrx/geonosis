import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { type IconLike, ServiceIcon } from "../../icons";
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

/** The initials of a person, a company or an application. */
interface InitialsIdentity {
	/** Two letters, from {@link personInitials} or from the server. An
	 *  empty string shows a dot. */
	initials: string;
	/** A company and an application show a square. */
	kind?: "person" | "company" | "application";
	/** The URL of the photo. A 404 falls back to the initials. */
	src?: string;
	icon?: undefined;
}

/** A service shows its icon in place of the initials and the image. */
interface ServiceIdentity {
	kind: "service";
	icon?: IconLike;
	initials?: undefined;
	src?: undefined;
}

/** The props that name the person of a `PersonAvatar`. */
export type PersonIdentity = InitialsIdentity | ServiceIdentity;
export type PersonKind = NonNullable<PersonIdentity["kind"]>;

export type PersonAvatarProps = PersonIdentity &
	Omit<ComponentProps<typeof Avatar>, "children" | "size"> & {
		size?: PersonAvatarSize;
	};

/**
 * The mark of a person or a company: a photo, or two initials. Assistive
 * technology skips it: each call site prints the name next to it.
 */
export function PersonAvatar({
	initials,
	kind = "person",
	icon: Icon = ServiceIcon,
	src,
	size = "sm",
	className,
	...rest
}: PersonAvatarProps) {
	return (
		<Avatar
			aria-hidden="true"
			data-kind={kind}
			className={cn(personAvatarVariants({ size, kind }), className)}
			{...rest}
		>
			{src ? <AvatarImage src={src} alt="" /> : null}
			<AvatarFallback
				delay={src ? FALLBACK_DELAY_MS : undefined}
				className={cn(
					FALLBACK_SIZE[size],
					kind === "service"
						? "bg-muted text-muted-foreground"
						: "bg-muted text-foreground",
				)}
			>
				{kind === "service" ? (
					<Icon aria-hidden />
				) : initials === "" ? (
					UNNAMED
				) : (
					initials
				)}
			</AvatarFallback>
		</Avatar>
	);
}
