class CommandError extends Error {
	override name = "CommandError";
}

export class DuplicateCommandError extends CommandError {
	override name = "DuplicateCommandError";
	constructor(id: string) {
		super(`Command "${id}" is already registered.`);
	}
}

export class UnknownCommandError extends CommandError {
	override name = "UnknownCommandError";
	constructor(id: string) {
		super(`Command "${id}" is not registered.`);
	}
}

export class UnknownScopeError extends CommandError {
	override name = "UnknownScopeError";
	constructor(scope: string) {
		super(`Scope "${scope}" is not declared. Declare it with the catalog.`);
	}
}

export class CatalogError extends CommandError {
	override name = "CatalogError";
}

/** Two active scopes of one overlay layer are not on one chain. */
export class ScopeChainError extends CommandError {
	override name = "ScopeChainError";
	constructor(scope: string, other: string) {
		super(
			`Scopes "${scope}" and "${other}" are active in one overlay layer, but neither extends the other, so the catalog cannot check their keys together.`,
		);
	}
}

export class CommandMetadataDriftError extends CommandError {
	override name = "CommandMetadataDriftError";
	constructor(id: string, field: string) {
		super(
			`Command "${id}" changed its \`${field}\` after registration. The registry snapshots every field except \`label\`, \`icon\`, \`enabled\`, and \`subject\` on first mount; swap the id (typically by swapping the caller component) to re-register with new metadata, or extend updateCommands for this field.`,
		);
	}
}
