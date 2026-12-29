import { ActorAvatar, personInitials } from "@geonosis/ui/components/person";

export function AuthorBullet({ name }: { name: string }) {
	return (
		<ActorAvatar
			actor={{ kind: "person", person: { initials: personInitials(name) } }}
		/>
	);
}
