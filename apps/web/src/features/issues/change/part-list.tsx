import type { ChangedCode, Decision, PartCode } from "@geonosis/logic/issues";
import { LineCounts } from "@geonosis/ui/components/diff";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { ChevronRightIcon, FileIcon } from "@geonosis/ui/icons";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Plural, Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface PartListProps {
	decision: Decision;
	/** Undefined when nobody asked for it, or until it is loaded. */
	code?: ChangedCode | undefined;
}

/** What a merge changes: its parts in the order in which they land. Each opens
 *  its code. */
export function PartList({ decision: { id, subject }, code }: PartListProps) {
	if (subject.kind !== "merge" || subject.code.length === 0) return null;
	return (
		<ol className="flex flex-col">
			{subject.code.map(({ repo, head, title }, index) => (
				<li key={`${repo} ${head}`}>
					<Link
						to="/issues/$number/changes/$decision"
						params={{ number: subject.issue, decision: id }}
						search={{ part: index + 1 }}
						className={cn(
							textVariants(),
							"-mx-2 flex min-h-row items-center gap-2.5 rounded-md px-2 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
						)}
					>
						<FileIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
						<span className="min-w-0 flex-1 wrap-break-word">
							{title === null ? (
								<Trans>Changes in {repo}</Trans>
							) : (
								<>
									{repo}: <InlineMarkdown source={title} />
								</>
							)}
						</span>{" "}
						<PartSize part={code?.parts[index]} />
						<ChevronRightIcon
							aria-hidden
							className="size-4 shrink-0 text-icon-muted"
						/>
					</Link>
				</li>
			))}
		</ol>
	);
}

function PartSize({ part }: { part: PartCode | undefined }) {
	if (part === undefined) return null;
	const { files, is_whole: isWhole } = part;
	const count = <Plural value={files.length} one="# file" other="# files" />;
	return (
		<>
			<span className={textVariants({ size: "caption", tone: "muted" })}>
				{isWhole ? count : <Trans>At least {count}</Trans>}
			</span>{" "}
			<LineCounts files={files} />
		</>
	);
}
