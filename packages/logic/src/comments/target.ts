import type { CommentPart, PassageSource } from "@geonosis/api/types";

type Passage = Extract<CommentPart, { kind: "passage" }>;

type SourceOf<TKind extends PassageSource["kind"]> = Passage & {
	source: Extract<PassageSource, { kind: TKind }>;
};

export type DocumentSource = SourceOf<"document">["source"];

/** A text of a document, whatever its version. */
export type DocumentText = Omit<DocumentSource, "version">;

export type RunSource = SourceOf<"run">["source"];

/** What a new comment is about. Words of a document belong to the document, and
 *  every other part to an issue. */
export type CommentTarget =
	| { issue?: undefined; about: SourceOf<"document"> }
	| {
			issue: number;
			about: Exclude<CommentPart, Passage> | SourceOf<"run">;
	  };
