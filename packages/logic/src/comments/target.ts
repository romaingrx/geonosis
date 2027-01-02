import type { CommentPart, PassageSource } from "@geonosis/api/types";

type Passage = Extract<CommentPart, { kind: "passage" }>;

type PassageOf<TSource extends PassageSource> = Passage & { source: TSource };

export type DocumentSource = Extract<PassageSource, { kind: "document" }>;

/** A text of a document, whatever its version. */
export type DocumentText = Omit<DocumentSource, "version">;

/** A text that never changes, which a run wrote for an issue. */
export type RunText = Exclude<PassageSource, DocumentSource>;

/** What a new comment is about. Words of a document belong to the document, and
 *  every other part to an issue. */
export type CommentTarget =
	| { issue?: undefined; about: PassageOf<DocumentSource> }
	| {
			issue: number;
			about: Exclude<CommentPart, Passage> | PassageOf<RunText>;
	  };
