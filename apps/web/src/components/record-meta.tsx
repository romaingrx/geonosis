import { PersonAvatar, personInitials } from "@geonosis/ui/components/person";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";

interface RecordMetaProps {
	record: { owner: string; product: string };
}

/** Whose record it is, and of which product. */
export function RecordMeta({ record: { owner, product } }: RecordMetaProps) {
	return (
		<MetaRow>
			<span className="flex min-w-0 items-center gap-1.5 text-foreground">
				<PersonAvatar initials={personInitials(owner)} />
				<span className="truncate">{owner}</span>
			</span>
			<span className="truncate">{product}</span>
		</MetaRow>
	);
}
