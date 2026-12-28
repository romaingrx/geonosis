import type { IconLike } from "../../icons";
import { cn } from "../../lib/utils";
import { Avatar, AvatarImage } from "../../ui/avatar";
import { PersonAvatar, type PersonAvatarSize } from "./person-avatar";

/** The mark of a person or an application: its id fixes the tint. */
export interface ActorMark {
	seed: string;
	initials: string;
	/** The URL of the photo or the logo. A 404 falls back to the
	 *  initials. */
	src?: string;
}

/** Who made a change: a person, a person through an application, an
 *  application, or a built-in feature. */
export type ActorIdentity =
	| { kind: "person"; person: ActorMark }
	| { kind: "delegated"; person: ActorMark; application: ActorMark }
	| { kind: "application"; application: ActorMark }
	| { kind: "system"; icon: IconLike };

export interface ActorAvatarProps {
	actor: ActorIdentity;
	size?: PersonAvatarSize;
	className?: string;
}

const BADGE_SIZE = {
	sm: "size-2.5 -right-1.5 -bottom-1.5",
	md: "size-3.5 -right-1 -bottom-1",
	lg: "size-5 -right-1 -bottom-1",
	xl: "size-6 -right-1 -bottom-1",
} as const satisfies Record<PersonAvatarSize, string>;

/** The logo of the application on the corner of the avatar of a person. A
 *  badge is too small for initials, so an application without a logo has
 *  none: the text next to the avatar names it. */
function ApplicationBadge({
	mark,
	size,
}: {
	mark: ActorMark;
	size: PersonAvatarSize;
}) {
	if (!mark.src) return null;
	return (
		<Avatar
			aria-hidden="true"
			data-slot="actor-badge"
			className={cn(
				"absolute rounded-sm ring-2 ring-background",
				BADGE_SIZE[size],
			)}
		>
			<AvatarImage src={mark.src} alt="" />
		</Avatar>
	);
}

/**
 * The mark of an actor. A person shows its avatar, an application its
 * logo or its initials on a square, and a built-in feature its icon. A
 * person through an application shows its avatar with the logo of the
 * application as a badge in the corner. Assistive technology skips it: each call
 * site prints the name next to it.
 */
export function ActorAvatar({
	actor,
	size = "sm",
	className,
}: ActorAvatarProps) {
	switch (actor.kind) {
		case "person":
			return (
				<PersonAvatar {...actor.person} size={size} className={className} />
			);
		case "application":
			return (
				<PersonAvatar
					{...actor.application}
					kind="application"
					size={size}
					className={className}
				/>
			);
		case "system":
			return (
				<PersonAvatar
					seed=""
					initials=""
					kind="service"
					icon={actor.icon}
					size={size}
					className={className}
				/>
			);
		case "delegated":
			return (
				<span
					data-slot="actor-avatar"
					className={cn("relative inline-flex shrink-0", className)}
				>
					<PersonAvatar {...actor.person} size={size} />
					<ApplicationBadge mark={actor.application} size={size} />
				</span>
			);
		default:
			return actor satisfies never;
	}
}
