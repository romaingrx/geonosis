import type { ESTree } from "@oxlint/plugins";

export function memberName(node: ESTree.MemberExpression): string | null {
	if (node.property.type === "Identifier" && !node.computed)
		return node.property.name;
	if (
		node.property.type === "Literal" &&
		typeof node.property.value === "string"
	)
		return node.property.value;
	return null;
}

export function keyName(node: ESTree.PropertyKey): string | null {
	if (node.type === "Identifier") return node.name;
	if (node.type === "Literal" && typeof node.value === "string")
		return node.value;
	return null;
}

export function importedName(specifier: ESTree.ImportSpecifier): string {
	return specifier.imported.type === "Identifier"
		? specifier.imported.name
		: specifier.imported.value;
}

/** The path of an import, or null when the code computes it. */
export function staticSpecifier(source: ESTree.Expression): string | null {
	if (source.type === "Literal") {
		return typeof source.value === "string" ? source.value : null;
	}
	if (source.type === "TemplateLiteral" && source.expressions.length === 0) {
		return source.quasis[0]?.value.cooked ?? null;
	}
	return null;
}

/**
 * The names that hold the `react` module: its default and namespace imports,
 * and the global `React`.
 */
export class ReactNamespaces {
	private readonly names = new Set(["React"]);

	/** Record the default and namespace imports of a `react` import. */
	add(node: ESTree.ImportDeclaration): void {
		if (node.source.value !== "react") return;
		for (const specifier of node.specifiers) {
			if (specifier.type !== "ImportSpecifier")
				this.names.add(specifier.local.name);
		}
	}

	has(name: string): boolean {
		return this.names.has(name);
	}

	/** The member that `node` reads from react, such as `useState` in `React.useState`. */
	member(node: ESTree.Node): string | null {
		return node.type === "MemberExpression" &&
			node.object.type === "Identifier" &&
			this.names.has(node.object.name)
			? memberName(node)
			: null;
	}
}
