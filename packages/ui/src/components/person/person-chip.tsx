import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Badge } from "../../ui/badge";
import { Text } from "../text";
import { ActorAvatar, type ActorIdentity } from "./actor-avatar";
import { PersonAvatar, type PersonIdentity } from "./person-avatar";

interface ChipText {
	/** The name, or a link that holds it. Only the name truncates. */
	name: ReactNode;
	/** The part that the person plays here, such as "Author", as a pill
	 *  after the name. */
	roleLabel?: ReactNode;
	/** A muted line under the name, such as the dates of a holding. */
	meta?: ReactNode;
	className?: string;
}

export interface PersonChipProps extends PersonIdentity, ChipText {}

interface ActorChipProps extends ChipText {
	actor: ActorIdentity;
}

/** A person, the same on every page: the 20 px avatar, the name and the
 *  role on one line, and an optional muted line under the name. */
export function PersonChip({
	name,
	roleLabel,
	meta,
	className,
	...avatar
}: PersonChipProps) {
	return (
		<Chip
			avatar={<PersonAvatar {...avatar} />}
			name={name}
			roleLabel={roleLabel}
			meta={meta}
			className={className}
		/>
	);
}

/** The actor of a change, laid out as a `PersonChip`. */
export function ActorChip({ actor, ...text }: ActorChipProps) {
	return <Chip avatar={<ActorAvatar actor={actor} />} {...text} />;
}

function Chip({
	avatar,
	name,
	roleLabel,
	meta,
	className,
}: ChipText & { avatar: ReactNode }) {
	return (
		<span
			data-slot="person-chip"
			className={cn(
				textVariants(),
				"grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5",
				className,
			)}
		>
			{avatar}
			<span className="flex min-w-0 items-center gap-2">
				<span
					className="min-w-0 truncate"
					title={typeof name === "string" ? name : undefined}
				>
					{name}
				</span>
				{roleLabel === undefined ? null : (
					<Badge variant="outline">{roleLabel}</Badge>
				)}
			</span>
			{meta === undefined ? null : (
				<Text as="span" size="caption" tone="muted" className="col-start-2">
					{meta}
				</Text>
			)}
		</span>
	);
}
