import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/tiers";

// config.test.ts proves that oxlint runs these rules, not
// that they report. These cases prove that each rule still reports.
RuleTester.describe = describe;
RuleTester.it = it;

function ruleOf(name: string) {
	const rule = plugin.rules[name];
	if (!rule) throw new Error(`plugin does not export ${name}`);
	return rule;
}

const SRC = "/repo/packages/ui/src";
const upward = [{ message: /must not import/ }];

new RuleTester().run("tiers", ruleOf("tiers"), {
	valid: [
		{
			name: "a primitive imports a lower primitive",
			filename: `${SRC}/ui/button.tsx`,
			code: 'import { cn } from "../lib/utils";',
		},
		{
			name: "a composite imports a primitive through a folder index",
			filename: `${SRC}/components/sidebar/sidebar.tsx`,
			code: 'import { PanelLeftIcon } from "../../icons";',
		},
		{
			name: "a composite imports a sibling composite",
			filename: `${SRC}/components/segmented-control/segmented-control.tsx`,
			code: 'import { NumberInput } from "../number-input";',
		},
		{
			name: "forms imports a composite",
			filename: `${SRC}/forms/form-dialog.tsx`,
			code: 'import { useConfirm } from "../components/confirm-dialog/use-confirm";',
		},
		{
			name: "a composite imports a value primitive",
			filename: `${SRC}/components/property/property-chips.tsx`,
			code: 'import { CodeValue } from "../../value/code-value";',
		},
		{
			name: "a pattern imports a composite",
			filename: `${SRC}/patterns/entity-list-layout/entity-list-layout.tsx`,
			code: 'import { Combobox } from "../../components/combobox";',
		},
		{
			name: "a pattern imports a sibling pattern",
			filename: `${SRC}/patterns/record-list/record-list.tsx`,
			code: 'import { EmptyState } from "../empty-state";',
		},
		{
			name: "a subsystem imports a pattern",
			filename: `${SRC}/data-table/core/data-table.tsx`,
			code: 'import { EmptyState } from "../../patterns/empty-state";',
		},
		{
			name: "a subsystem imports a composite",
			filename: `${SRC}/commands/sidebar-commands.tsx`,
			code: 'import { useSidebar } from "../components/sidebar";',
		},
		{
			name: "a subsystem imports its own files",
			filename: `${SRC}/data-table/filters/active-filters.tsx`,
			code: 'import { FieldPicker } from "./field-picker";',
		},
		{
			name: "a root imports a subsystem",
			filename: `${SRC}/providers/ui-provider.tsx`,
			code: 'import { CommandsHotkeysRoot } from "../commands/bridge";',
		},
		{
			name: "a leaf file",
			filename: `${SRC}/value/format.ts`,
			code: 'import { DEFAULT_LOCALE } from "../constants";',
		},
		{
			name: "a package import",
			filename: `${SRC}/ui/form.tsx`,
			code: 'import { FormProvider } from "react-hook-form";',
		},
		{
			name: "a dynamic import from the same folder",
			filename: `${SRC}/components/markdown/lazy-markdown-editor.tsx`,
			code: 'const lazy = () => import("./markdown-editor");',
		},
		{
			name: "a composite imports a loose root file",
			filename: `${SRC}/components/kpi-card/kpi-card.tsx`,
			code: 'import { BRAND } from "../../colors";',
		},
		{
			name: "a Windows path",
			filename: "C:\\repo\\packages\\ui\\src\\ui\\button.tsx",
			code: 'import { cn } from "../lib/utils";',
		},
		{
			name: "a specifier with a .js extension",
			filename: `${SRC}/ui/button.tsx`,
			code: 'import { DEFAULT_LOCALE } from "../constants.js";',
		},
		{
			name: "a dynamic import with a computed specifier",
			filename: `${SRC}/ui/button.tsx`,
			code: "const lazy = (path) => import(path);",
		},
		{
			name: "a file outside packages/ui/src",
			filename: "/repo/apps/web/src/app.tsx",
			code: 'import { x } from "../../commands/hooks";',
		},
	],
	invalid: [
		{
			name: "a primitive imports a composite",
			filename: `${SRC}/ui/form.tsx`,
			code: 'import { useConfirm } from "../components/confirm-dialog/use-confirm";',
			errors: upward,
		},
		{
			name: "a value primitive imports a composite",
			filename: `${SRC}/value/date-value.tsx`,
			code: 'import { useTimezone } from "../components/timezone";',
			errors: upward,
		},
		{
			name: "a composite imports a pattern",
			filename: `${SRC}/components/kpi-card/kpi-card.tsx`,
			code: 'import { SectionHeader } from "../../patterns/section";',
			errors: upward,
		},
		{
			name: "a composite imports forms",
			filename: `${SRC}/components/markdown/markdown-view.tsx`,
			code: 'import { LabeledField } from "../../forms/labeled-field";',
			errors: upward,
		},
		{
			name: "forms imports data-table",
			filename: `${SRC}/forms/select-field.tsx`,
			code: 'import { DataTable } from "../data-table/core/data-table";',
			errors: [{ message: /must not import each other/ }],
		},
		{
			name: "an import through the package name",
			filename: `${SRC}/components/kpi-card/kpi-card.tsx`,
			code: 'import { CommandShortcut } from "@geonosis/ui/commands/components";',
			errors: [{ message: /skips the tier check/ }],
		},
		{
			name: "a type-only import through the package name",
			filename: `${SRC}/components/kpi-card/kpi-card.tsx`,
			code: 'import type { EmptyStateProps } from "@geonosis/ui/patterns/empty-state";',
			errors: [{ message: /skips the tier check/ }],
		},
		{
			name: "a pattern imports a subsystem",
			filename: `${SRC}/patterns/empty-state/empty-state.tsx`,
			code: 'import { useRegisterCommand } from "../../commands/hooks";',
			errors: upward,
		},
		{
			name: "a composite imports a subsystem",
			filename: `${SRC}/components/sidebar/sidebar.tsx`,
			code: 'import { useOptionalCommand } from "../../commands/hooks";',
			errors: upward,
		},
		{
			name: "a type-only import from a higher tier",
			filename: `${SRC}/components/sidebar/sidebar.tsx`,
			code: 'import type { CommandId } from "../../commands/types";',
			errors: upward,
		},
		{
			name: "a named re-export from a higher tier",
			filename: `${SRC}/lib/index.ts`,
			code: 'export { PageHeader } from "../patterns/page-header";',
			errors: upward,
		},
		{
			name: "a star re-export from a higher tier",
			filename: `${SRC}/lib/index.ts`,
			code: 'export * from "../patterns/page-header";',
			errors: upward,
		},
		{
			name: "a composite imports a root",
			filename: `${SRC}/components/combobox/combobox.tsx`,
			code: 'import { UIProvider } from "../../providers/ui-provider";',
			errors: upward,
		},
		{
			name: "a dynamic import from a higher tier",
			filename: `${SRC}/ui/button.tsx`,
			code: 'const lazy = () => import("../patterns/page-header");',
			errors: upward,
		},
		{
			name: "a dynamic import with a plain template literal",
			filename: `${SRC}/ui/button.tsx`,
			code: "const lazy = () => import(`../patterns/page-header`);",
			errors: upward,
		},
		{
			name: "an import type from a higher tier",
			filename: `${SRC}/components/sidebar/sidebar.tsx`,
			code: 'type Id = import("../../commands/types").CommandId;',
			errors: upward,
		},
		{
			name: "a Windows path imports a higher tier",
			filename: "C:\\repo\\packages\\ui\\src\\ui\\form.tsx",
			code: 'import { useConfirm } from "../components/confirm-dialog";',
			errors: upward,
		},
		{
			name: "an import from outside src",
			filename: `${SRC}/ui/button.tsx`,
			code: 'import pkg from "../../package.json";',
			errors: [{ message: /is outside packages\/ui\/src/ }],
		},
		{
			name: "a re-export of request code",
			filename: `${SRC}/components/app-sheet/index.ts`,
			code: 'export { unwrapSdk } from "@geonosis/logic/clients";',
			errors: [{ message: /must not import `@geonosis\/logic`/ }],
		},
		{
			name: "an import type of request code",
			filename: `${SRC}/hooks/use-notes.ts`,
			code: 'type Result = import("@geonosis/logic/clients").SdkResult;',
			errors: [{ message: /must not import `@geonosis\/logic`/ }],
		},
		{
			name: "a dynamic import of the client",
			filename: `${SRC}/hooks/use-notes.ts`,
			code: 'const load = () => import("@geonosis/api/client");',
			errors: [{ message: /must not import `@geonosis\/api`/ }],
		},
		{
			name: "an import of the query library",
			filename: `${SRC}/hooks/use-notes.ts`,
			code: 'import { useQuery } from "@tanstack/react-query";',
			errors: [{ message: /must not import `@tanstack\/react-query`/ }],
		},
		{
			name: "commands imports data-table",
			filename: `${SRC}/commands/components.tsx`,
			code: 'import { DataTable } from "../data-table/core/data-table";',
			errors: [{ message: /must not import each other/ }],
		},
		{
			name: "data-table imports commands",
			filename: `${SRC}/data-table/core/data-table.tsx`,
			code: 'import { useRegisterCommand } from "../../commands/hooks";',
			errors: [{ message: /must not import each other/ }],
		},
		{
			name: "an import from a folder in no tier",
			filename: `${SRC}/ui/button.tsx`,
			code: 'import { x } from "../widgets/x";',
			errors: [{ message: /is in no tier/ }],
		},
		{
			name: "a loose file in components",
			filename: `${SRC}/components/segmented-control.tsx`,
			code: "export const x = 1;",
			errors: [{ message: /is a loose file/ }],
		},
		{
			name: "a loose file in patterns",
			filename: `${SRC}/patterns/empty-state.tsx`,
			code: "export const x = 1;",
			errors: [{ message: /is a loose file/ }],
		},
		{
			name: "a file in a folder in no tier",
			filename: `${SRC}/widgets/x.ts`,
			code: "export const x = 1;",
			errors: [{ message: /is in no tier/ }],
		},
	],
});

new RuleTester().run("no-hooks-in-value", ruleOf("no-hooks-in-value"), {
	valid: [
		{
			name: "a value primitive calls a function",
			filename: `${SRC}/value/int-value.tsx`,
			code: "const text = formatInt(value, user);",
		},
		{
			name: "a value primitive imports a type from react",
			filename: `${SRC}/value/int-value.tsx`,
			code: 'import type { ReactNode } from "react";',
		},
		{
			name: "a primitive outside value/ imports a hook from react",
			filename: `${SRC}/ui/sidebar.tsx`,
			code: 'import { useState } from "react";',
		},
		{
			name: "a primitive outside value/ calls a hook",
			filename: `${SRC}/ui/sidebar.tsx`,
			code: "const [open, setOpen] = useState(false);",
		},
	],
	invalid: [
		{
			name: "a value primitive calls a hook",
			filename: `${SRC}/value/date-value.tsx`,
			code: "const { i18n } = useLingui();",
			errors: [{ message: /must not call `useLingui`/ }],
		},
		{
			name: "a value primitive calls a hook through the React namespace",
			filename: `${SRC}/value/date-value.tsx`,
			code: "const [open, setOpen] = React.useState(false);",
			errors: [{ message: /must not call `useState`/ }],
		},
		{
			name: "a value primitive imports a hook from react under another name",
			filename: `${SRC}/value/date-value.tsx`,
			code: 'import { useState as state } from "react";',
			errors: [{ message: /must not import `useState`/ }],
		},
		{
			name: "a value primitive calls a hook through a namespace import of react",
			filename: `${SRC}/value/date-value.tsx`,
			code: 'import * as R from "react";\nconst value = R.useMemo(() => 1, []);',
			errors: [{ message: /must not call `useMemo`/ }],
		},
		{
			name: "a value primitive calls a hook through a default import of react",
			filename: `${SRC}/value/date-value.tsx`,
			code: 'import Re from "react";\nconst ref = Re.useRef(null);',
			errors: [{ message: /must not call `useRef`/ }],
		},
		{
			name: "a value primitive calls use",
			filename: `${SRC}/value/date-value.tsx`,
			code: "const zone = use(TimezoneContext);",
			errors: [{ message: /must not call `use`/ }],
		},
	],
});
