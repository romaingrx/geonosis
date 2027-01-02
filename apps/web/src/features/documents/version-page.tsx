import type { VersionInfo } from "@geonosis/logic/documents";
import { DetailBody } from "@geonosis/ui/patterns/detail-layout";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { CompareWith } from "./compare-with";

interface ReadVersion<TWords> {
	info: VersionInfo;
	content: { content: TWords };
}

interface VersionPageProps<TWords> {
	version: ReadVersion<TWords>;
	other: ReadVersion<TWords> | undefined;
	document: string;
	/** The `VersionHeader`. */
	header: ReactNode;
	properties: ReactNode;
	/** The `VersionsList`. */
	reference: ReactNode;
	onCompare: (since: number | undefined) => void;
	renderWords: (words: TWords) => ReactNode;
	renderComparison: (before: TWords, after: TWords) => ReactNode;
}

/** One version, or what changed between it and another one. */
export function VersionPage<TWords>({
	document,
	version,
	other,
	header,
	properties,
	reference,
	onCompare,
	renderWords,
	renderComparison,
}: VersionPageProps<TWords>) {
	const { t } = useLingui();
	const compared = () => {
		if (other === undefined) return renderWords(version.content.content);
		const isOlder = version.info.number < other.info.number;
		const [before, after] = isOlder ? [version, other] : [other, version];
		return (
			<Section
				title={t`What changed from version ${before.info.number} to version ${after.info.number}`}
			>
				{renderComparison(before.content.content, after.content.content)}
			</Section>
		);
	};
	return (
		<DetailBody header={header} properties={properties} reference={reference}>
			<CompareWith
				document={document}
				number={version.info.number}
				value={other?.info.number}
				onChange={onCompare}
			/>
			{compared()}
		</DetailBody>
	);
}
