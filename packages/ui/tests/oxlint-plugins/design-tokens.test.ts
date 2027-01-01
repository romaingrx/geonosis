import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/design-tokens";

// config.test.ts proves that oxlint runs these rules, not
// that they report. These cases prove that each rule still reports.
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

function rule(name: string) {
	const found = plugin.rules[name];
	if (!found) throw new Error(`plugin does not export ${name}`);
	return found;
}

tester.run("duration-scale", rule("duration-scale"), {
	valid: [
		'const c = "transition-colors duration-160 data-[state=closed]:duration-100";',
		"const c = `ease-standard duration-240 ${open ? 'x' : 'y'}`;",
		'const c = "duration-400";',
	],
	invalid: [
		{
			name: "an off-scale duration",
			code: 'const c = "transition-colors duration-200";',
			errors: [{ message: /off the motion scale/ }],
		},
		{
			name: "an off-scale duration under a variant",
			code: 'const c = "data-[state=open]:duration-500";',
			errors: [{ message: /off the motion scale/ }],
		},
		{
			name: "an arbitrary duration",
			code: 'const c = "duration-[180ms]";',
			errors: [{ message: /off the motion scale/ }],
		},
		{
			name: "inside a template literal",
			code: "const c = `p-2 duration-150 ${x}`;",
			errors: [{ message: /off the motion scale/ }],
		},
	],
});

tester.run("no-transition-all", rule("no-transition-all"), {
	valid: ['const c = "transition-colors transition-[opacity,scale]";'],
	invalid: [
		{
			code: 'const c = "border transition-all outline-none";',
			errors: [{ message: /animates layout/ }],
		},
	],
});

tester.run("compositor-transitions", rule("compositor-transitions"), {
	valid: [
		'const c = "transition-colors transition-[opacity,translate] transition-[color,background-color,scale]";',
		'const c = "transition-transform transition-opacity";',
	],
	invalid: [
		{
			name: "a layout property",
			code: 'const c = "transition-[width] duration-160";',
			errors: [{ message: /layout or shadow property/ }],
		},
		{
			name: "a layout property in a list",
			code: 'const c = "md:transition-[opacity,max-width]";',
			errors: [{ message: /layout or shadow property/ }],
		},
		{
			name: "a shadow",
			code: 'const c = "transition-shadow";',
			errors: [{ message: /layout or shadow property/ }],
		},
	],
});

tester.run("ease-scale", rule("ease-scale"), {
	valid: ['const c = "ease-out data-[open]:ease-standard ease-linear";'],
	invalid: [
		{
			name: "a deleted ease",
			code: 'const c = "transition-opacity ease-in";',
			errors: [{ message: /off the easing scale/ }],
		},
		{
			name: "a deleted ease under a variant",
			code: 'const c = "data-closed:ease-in-out";',
			errors: [{ message: /off the easing scale/ }],
		},
		{
			name: "an arbitrary curve",
			code: 'const c = "ease-[cubic-bezier(0.5,0,0.5,1)]";',
			errors: [{ message: /off the easing scale/ }],
		},
		{
			name: "a curve from a variable",
			code: 'const c = "ease-(--my-curve)";',
			errors: [{ message: /off the easing scale/ }],
		},
	],
});

tester.run("no-raw-color", rule("no-raw-color"), {
	valid: [
		'const c = "bg-background text-tag-orange";',
		'const c = "bg-[var(--chart-1)]";',
		'const id = "#app";',
		'const text = "Issue #123456";',
		'const a = <p title="#456">{"#1234"}</p>;',
		'const c = <Callout border="Issue #1234" />;',
		'const error = new Error("The amount is rounded to cents");',
	],
	invalid: [
		{
			name: "a hex utility",
			code: 'const c = "bg-[#ecedef] text-foreground";',
			errors: [{ message: /raw color/ }],
		},
		{
			name: "a hex utility under a variant",
			code: 'const c = "dark:text-[#a794ff]";',
			errors: [{ message: /raw color/ }],
		},
		...[
			'const stroke = "#fff";',
			'const s = { color: dark ? "#123" : null };',
			'const s = { "background-color": "#123" };',
			'const s = { "--chart-1": "#123" };',
			'const c = <path fill={on ? "#123" : undefined} />;',
			'const c = new Foo("bg-[#ff0000]");',
			'const c = "linear-gradient(rgb(0 0 0), red)";',
			'const c = "color(display-p3 1 0 0)";',
		].map((code) => ({
			name: code,
			code,
			errors: [{ message: /raw color/ }],
		})),
		...["border-t-[#ff0000]", "ring-offset-[#fff]", "[color:#ff0000]"].map(
			(name) => ({
				name,
				code: `const c = "${name}";`,
				errors: [{ message: /raw color/ }],
			}),
		),
		...[
			"#fff",
			"rgb(255 0 0)",
			"0 1px 2px #000000",
			"color-mix(in oklab, red, blue)",
		].map((value) => ({
			name: `an inline style with ${value}`,
			code: `const style = { boxShadow: "${value}" };`,
			errors: [{ message: /raw color/ }],
		})),
		{
			name: "a bare hex literal",
			code: 'const fill = "#17181c";',
			errors: [{ message: /raw color/ }],
		},
	],
});

tester.run("no-stock-palette", rule("no-stock-palette"), {
	valid: [
		'const c = "bg-success-tint text-success bg-tag-teal-tint";',
		'const c = "bg-card ring-border";',
		'const c = "text-red";',
	],
	invalid: [
		{
			name: "a stock hue on one side",
			code: 'const c = "border-t-red-500 ring-offset-white";',
			errors: [{ message: /stock/ }, { message: /stock/ }],
		},
		{
			name: "a stock hue step",
			code: 'const c = "bg-sky-50 text-sky-700";',
			errors: [{ message: /stock Tailwind palette/ }, { message: /stock/ }],
		},
		{
			name: "white and black",
			code: 'const c = "text-white dark:ring-black/5";',
			errors: [{ message: /stock Tailwind palette/ }, { message: /stock/ }],
		},
		{
			name: "a stock hue with opacity under a variant",
			code: 'const c = "dark:bg-emerald-500/15";',
			errors: [{ message: /stock Tailwind palette/ }],
		},
	],
});

tester.run("no-arbitrary-z", rule("no-arbitrary-z"), {
	valid: ['const c = "z-50 fixed";'],
	invalid: [
		{
			code: 'const c = "z-[9999]";',
			errors: [{ message: /z-index scale/ }],
		},
	],
});

tester.run("no-arbitrary-spacing", rule("no-arbitrary-spacing"), {
	valid: [
		'const c = "mt-3 gap-1 px-2.5 -mx-1 space-y-4 inset-x-0";',
		'const c = "pb-[env(safe-area-inset-bottom)] mt-[12vh] left-[calc(var(--sidebar-width)*-1)]";',
		'const c = "w-[3px] h-[13px] size-[18px]";',
	],
	invalid: [
		{
			name: "an arbitrary margin",
			code: 'const c = "mt-[13px] text-sm";',
			errors: [{ message: /off the spacing scale/ }],
		},
		{
			name: "an arbitrary gap under a variant",
			code: 'const c = "md:gap-[3px]";',
			errors: [{ message: /off the spacing scale/ }],
		},
		{
			name: "a negative arbitrary inset",
			code: 'const c = "-top-[0.5rem] bottom-[-0.5px]";',
			errors: [
				{ message: /off the spacing scale/ },
				{ message: /off the spacing scale/ },
			],
		},
		{
			name: "inside a template literal",
			code: "const c = `p-[3px] ${x}`;",
			errors: [{ message: /off the spacing scale/ }],
		},
	],
});

tester.run("shadow-scale", rule("shadow-scale"), {
	valid: [
		'const c = "shadow-float";',
		'const a = <p title="No drop shadow" />;',
		"const text = t`A shadow`;",
	],
	invalid: [
		{
			name: "a filter shadow and an inner shadow",
			code: 'const c = "drop-shadow-lg inset-shadow-sm";',
			errors: [
				{ message: /not a shadow of the design/ },
				{ message: /not a shadow of the design/ },
			],
		},
		{
			name: "a stock shadow",
			code: 'const c = "rounded-md shadow-sm";',
			errors: [{ message: /not a shadow of the design/ }],
		},
		{
			name: "an arbitrary shadow under a variant",
			code: 'const c = "hover:shadow-[0_0_0_1px_var(--border)]";',
			errors: [{ message: /not a shadow of the design/ }],
		},
	],
});

tester.run("radius-scale", rule("radius-scale"), {
	valid: [
		'const c = "rounded-md rounded-t-xl rounded-l-none rounded-full";',
		'const a = <p title="The amount is rounded up" />;',
	],
	invalid: [
		{
			name: "a stock radius",
			code: 'const c = "rounded-2xl";',
			errors: [{ message: /off the radius scale/ }],
		},
		{
			name: "a radius without a step",
			code: 'const c = "md:rounded border";',
			errors: [{ message: /off the radius scale/ }],
		},
		{
			name: "an arbitrary radius on one side",
			code: 'const c = "rounded-t-[4px]";',
			errors: [{ message: /off the radius scale/ }],
		},
	],
});

tester.run("opaque-ring", rule("opaque-ring"), {
	valid: [
		'const c = "focus-visible:ring-2 focus-visible:ring-ring";',
		'const c = "ring-1 ring-foreground/10";',
		'const c = "border-destructive/30";',
	],
	invalid: [
		"focus-visible:ring-ring/50",
		"ring-sidebar-ring/50",
		"aria-invalid:ring-destructive/20",
		"data-selected:ring-primary/(--faint)",
		"focus-visible:ring-foreground/10",
		"focus-within:outline-primary/40",
		"ring-chart-1/50",
		"aria-invalid:ring-(--color)/50",
		"ring-[#123456]/50",
		"focus-visible:border-ring/50",
	].map((name) => ({
		code: `const c = "${name}";`,
		errors: [{ message: /makes the ring faint/ }],
	})),
});

tester.run("no-brand-value", rule("no-brand-value"), {
	valid: ['const c = "bg-card h-(--sidebar-width)";'],
	invalid: [
		{
			code: 'const c = "bg-(--brand-surface)";',
			errors: [{ message: /skips theme.css/ }],
		},
	],
});

tester.run("control-size", rule("control-size"), {
	valid: [
		'const a = <Button size="lg" className="min-h-12 flex-1" />;',
		'const a = <div className="h-9" />;',
		'const a = <Button className={cn("w-full", x)} />;',
	],
	invalid: [
		{
			name: "a raw height on a button",
			code: 'const a = <Button className="h-9 px-2" />;',
			errors: [{ message: /bypasses the density scale/ }],
		},
		{
			name: "a raw size on a toggle",
			code: 'const a = <Toggle className="size-8" />;',
			errors: [{ message: /bypasses the density scale/ }],
		},
	],
});
