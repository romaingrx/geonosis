declare global {
	interface ImportMetaEnv {
		readonly DEV: boolean;
	}

	interface ImportMeta {
		readonly env: ImportMetaEnv;
	}
}

// oxlint-disable-next-line unicorn/require-module-specifiers -- makes this file a module
export {};
