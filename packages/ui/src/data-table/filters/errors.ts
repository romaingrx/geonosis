export class FilterError extends Error {
	override name = "FilterError";
}

export class MissingFilterFieldError extends FilterError {
	override name = "MissingFilterFieldError";
	constructor(key: string) {
		super(`Filter "${key}" has no filter field.`);
	}
}

export class UnknownFilterOperatorError extends FilterError {
	override name = "UnknownFilterOperatorError";
	constructor(kind: string, operator: string) {
		super(
			`Operator "${operator}" is not registered for filter kind "${kind}".`,
		);
	}
}
