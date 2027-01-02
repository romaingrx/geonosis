import { PersonAvatar, personInitials } from "@geonosis/ui/components/person";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { TruncatedText } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";

interface RecordMetaProps {
	record: { owner: string; product: string };
}

/** Whose record it is, and of which product. */
export function RecordMeta({ record: { owner, product } }: RecordMetaProps) {
	return (
		<MetaRow>
			<span className="flex min-w-0 items-center gap-1.5 text-foreground">
				<span className="sr-only">
					<Trans>Owner</Trans>
				</span>
				<PersonAvatar initials={personInitials(owner)} />
				<TruncatedText text={owner} />
			</span>
			<span className="flex min-w-0">
				<span className="sr-only">
					<Trans>Product</Trans>
				</span>
				<TruncatedText text={product} />
			</span>
		</MetaRow>
	);
}
