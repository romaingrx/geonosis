import type { ESTree } from "@oxlint/plugins";
import { staticSpecifier } from "./ast-names.ts";

type ModuleSourceHolder =
	| ESTree.ImportDeclaration
	| ESTree.ExportNamedDeclaration
	| ESTree.ExportAllDeclaration
	| ESTree.ImportExpression
	| ESTree.TSImportType;

/**
 * Visits the path of each import, in every form. A type import counts too: it
 * couples two modules the same way. A path that the code computes is skipped.
 */
export function moduleSources(
	check: (source: ESTree.Node, specifier: string) => void,
) {
	const visit = ({ source }: ModuleSourceHolder) => {
		// `export { x }` has no source.
		const specifier = source === null ? null : staticSpecifier(source);
		if (source !== null && specifier !== null) check(source, specifier);
	};
	return {
		ImportDeclaration: visit,
		ExportNamedDeclaration: visit,
		ExportAllDeclaration: visit,
		ImportExpression: visit,
		TSImportType: visit,
	};
}
