import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/composition";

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

const placeholder = { message: /placeholder for a missing value/ };

tester.run("no-fake-empty-value", rule("no-fake-empty-value"), {
	valid: [
		{ name: "NoValue", code: "const a = <dd>{x ?? <NoValue />}</dd>;" },
		{
			name: "a separator between children",
			code: "const a = <span>{min} – {max}</span>;",
		},
		{
			name: "a separator between elements",
			code: "const a = <><DateValue value={a} /> – <DateValue value={b} /></>;",
		},
		{
			name: "a string literal between children",
			code: 'const a = <p>{min}{"–"}{max}</p>;',
		},
		{
			name: "a separator element between values",
			code: "const a = <><FloatValue value={a} /><span>–</span><FloatValue value={b} /></>;",
		},
		{
			name: "an aria-hidden separator element",
			code: 'const a = <span aria-hidden="true">–</span>;',
		},
		{
			name: "a bare aria-hidden attribute",
			code: 'const a = <span aria-hidden>{"—"}</span>;',
		},
		{
			name: "text that holds a dash",
			code: "const a = <h1>Issues — open</h1>;",
		},
		{ name: "a join separator", code: 'const a = <p>{parts.join("-")}</p>;' },
		{ name: "a comparison", code: 'const a = <p>{x === "—" ? a : b}</p>;' },
		{ name: "an object key", code: 'const a = <Foo map={{ "-": 1 }} />;' },
		{ name: "a placeholder outside JSX", code: 'const a = x ?? "—";' },
		{ name: "the left side of ??", code: 'const a = <p>{"—" ?? x}</p>;' },
		{ name: "a conditional test", code: 'const a = <p>{"-" ? a : b}</p>;' },
		{ name: "a plain attribute string", code: 'const a = <Foo sep="-" />;' },
		{ name: "a template literal", code: "const a = <p>{`${x ?? '—'}`}</p>;" },
		{ name: "another string", code: 'const a = <p>{x ?? "None"}</p>;' },
	],
	invalid: [
		{
			name: "JSX text that is only a placeholder",
			code: "const a = <dd>—</dd>;",
			errors: [placeholder],
		},
		{
			name: "a placeholder on its own line",
			code: "const a = (\n\t<td>\n\t\tN/A\n\t</td>\n);",
			errors: [{ ...placeholder, line: 2 }],
		},
		{
			name: "a fragment that is only a placeholder",
			code: "const a = <>--</>;",
			errors: [placeholder],
		},
		{
			name: "a string literal child",
			code: 'const a = <dd>{"–"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "a string literal child beside a comment",
			code: 'const a = <dd>{/* empty */}{"–"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "an element after a label only",
			code: "const a = <div><dt>Name</dt><dd>—</dd></div>;",
			errors: [placeholder],
		},
		{
			name: 'aria-hidden="false"',
			code: 'const a = <span aria-hidden="false">—</span>;',
			errors: [placeholder],
		},
		{
			name: "the right side of ??",
			code: 'const a = <dd>{value ?? "—"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "the right side of &&",
			code: 'const a = <dd>{isEmpty && "—"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "a fallback beside other children",
			code: 'const a = <dd><Icon />{value ?? "—"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "the right side of ||",
			code: 'const a = <dd>{value || "n/a"}</dd>;',
			errors: [placeholder],
		},
		{
			name: "a conditional branch in parentheses",
			code: 'const a = <dd>{value ? value : ("NA")}</dd>;',
			errors: [placeholder],
		},
		{
			name: "a nested fallback in an attribute",
			code: 'const a = <Cell label={a ?? (b ? b : "-")} />;',
			errors: [placeholder],
		},
	],
});

const dateFormat = { message: /shared value components/ };

tester.run("no-local-date-format", rule("no-local-date-format"), {
	valid: [
		{ name: "the Time component", code: "const a = <Time value={d} />;" },
		{ name: "number formatting", code: "const s = n.toLocaleString();" },
		{ name: "an ISO string", code: "const s = d.toISOString();" },
		{ name: "Intl.NumberFormat", code: "const f = new Intl.NumberFormat();" },
		{
			name: "the system time zone",
			code: "const z = Intl.DateTimeFormat().resolvedOptions().timeZone;",
		},
	],
	invalid: [
		{
			name: "toLocaleDateString",
			code: "const s = d.toLocaleDateString();",
			errors: [dateFormat],
		},
		{
			name: "toLocaleTimeString with a locale",
			code: 'const s = d.toLocaleTimeString("fr-CH", { hour: "2-digit" });',
			errors: [dateFormat],
		},
		{
			name: "new Intl.DateTimeFormat",
			code: 'const s = new Intl.DateTimeFormat("fr-CH").format(d);',
			errors: [dateFormat],
		},
		{
			name: "Intl.DateTimeFormat without new",
			code: "const s = Intl.DateTimeFormat(locale).format(d);",
			errors: [dateFormat],
		},
		{
			name: "new Intl.RelativeTimeFormat",
			code: "const f = new Intl.RelativeTimeFormat(locale);",
			errors: [dateFormat],
		},
	],
});

const rawHeading = { message: /raw heading/ };
const fontSize = { message: /font size outside the type scale/ };
const inlineStyle = { message: /inline style sets type/ };
const lineHeight = { message: /line height outside the type scale/ };
const weight = { message: /weight outside the type recipes/ };

tester.run("no-raw-typography", rule("no-raw-typography"), {
	valid: [
		{
			name: "the Heading component",
			code: 'const a = <Heading size="section">Parties</Heading>;',
		},
		{
			name: "the Text component",
			code: 'const a = <Text render={<span />} tone="muted">Draft</Text>;',
		},
		{
			name: "a recipe in a class list",
			code: 'const c = cn("truncate", textVariants({ size: "caption" }));',
		},
		{
			name: "a line height through the recipe",
			code: 'const a = <Text leading="row">x</Text>;',
		},
		{
			name: "a weight through the recipe",
			code: 'const c = cn(textVariants({ weight: "medium" }), "truncate");',
		},
		{
			name: "a weight under a variant",
			code: 'const c = cn(textVariants(), "[&_strong]:font-medium data-pressed:font-semibold aria-pressed:!font-bold");',
		},
		{
			name: "a weight under a variant on a plain element",
			code: 'const a = <span className="data-[active=true]:font-medium">x</span>;',
		},
		{
			name: "a font family beside a recipe",
			code: 'const a = <Text className="font-mono">x</Text>;',
		},
		{
			name: "the other text utilities",
			code: 'const c = "text-left text-muted-foreground text-balance text-ellipsis";',
		},
		{ name: "a lowercase component", code: "const a = <hgroup />;" },
		{
			name: "a heading tag as a type",
			code: 'type Props = ComponentProps<"h2">;',
		},
		{
			name: "a color variable and a color value",
			code: 'const c = "text-[var(--link)] text-[color:var(--x)] text-(--link)";',
		},
		{
			name: "an inline style that sets no type",
			code: "const a = <div style={{ width: 4 }} />;",
		},
		{
			name: "copy in a Lingui template that names a class",
			code: "const s = t`Use text-xl and font-semibold for the page title.`;",
		},
		{
			name: "copy in a Lingui message descriptor",
			code: 'const s = msg({ message: "Set leading-5 in a row", context: "docs" });',
		},
		{
			name: "copy in a Lingui plural",
			code: 'const s = plural(n, { one: "# text-xs class", other: "# text-xs classes" });',
		},
	],
	invalid: [
		{
			name: "a raw h1",
			code: "const a = <h1>Issues</h1>;",
			errors: [rawHeading],
		},
		{
			name: "a raw h4 with a class",
			code: 'const a = <h4 className="font-medium">Holder</h4>;',
			errors: [rawHeading, weight],
		},
		{
			name: "a size class on an element",
			code: 'const a = <p className="mt-1 text-sm text-muted-foreground">x</p>;',
			errors: [fontSize],
		},
		{
			name: "a size class under a variant",
			code: 'const c = "flex md:text-base";',
			errors: [fontSize],
		},
		{
			name: "a size class with a line height",
			code: 'const c = "text-xs/5";',
			errors: [fontSize],
		},
		{
			name: "the title step outside a recipe",
			code: 'const c = "text-title font-semibold";',
			errors: [fontSize, weight],
		},
		{
			name: "an arbitrary size",
			code: 'const c = "text-[11px] text-[length:var(--size)]";',
			errors: [fontSize, fontSize],
		},
		{
			name: "an arbitrary size in a viewport, percent, point or ch unit",
			code: 'const c = "text-[2vw] text-[90%] text-[10pt] md:text-[2ch]";',
			errors: [fontSize, fontSize, fontSize, fontSize],
		},
		{
			name: "a Tailwind 4 length variable",
			code: 'const c = "text-(length:--size) lg:text-(length:--big)";',
			errors: [fontSize, fontSize],
		},
		{
			name: "a size class with the important suffix",
			code: 'const c = "text-sm!";',
			errors: [fontSize],
		},
		{
			name: "a font size in an inline style",
			code: 'const a = <p style={{ fontSize: 11, "fontSize": "2vw" }}>x</p>;',
			errors: [inlineStyle, inlineStyle],
		},
		{
			name: "a line height",
			code: 'const c = "py-2 leading-5 md:leading-tight leading-[1.1]";',
			errors: [lineHeight, lineHeight, lineHeight],
		},
		{
			name: "a line height in an inline style",
			code: "const a = <p style={{ lineHeight: 1.2 }}>x</p>;",
			errors: [inlineStyle],
		},
		{
			name: "a weight on a plain element",
			code: 'const a = <span className="truncate font-medium">x</span>;',
			errors: [weight],
		},
		{
			name: "a weight on a control",
			code: 'const a = <Button className="w-full font-normal" />;',
			errors: [weight],
		},
		{
			name: "a weight in a constant",
			code: 'const SEGMENT = "px-2.5 font-medium text-muted-foreground";',
			errors: [weight],
		},
		{
			name: "a weight with the important modifier",
			code: 'const c = "font-semibold! !font-bold";',
			errors: [weight, weight],
		},
		{
			name: "a weight beside a recipe",
			code: 'const c = cn(textVariants(), "truncate font-medium");',
			errors: [weight],
		},
		{
			name: "a weight in a condition beside a recipe",
			code: 'const c = cn(headingVariants({ size: "group" }), on ? "font-normal" : "text-muted-foreground", off && "font-bold");',
			errors: [weight, weight],
		},
		{
			name: "a weight on Text, reported once",
			code: 'const a = <Text className={cn(textVariants(), "font-semibold")}>x</Text>;',
			errors: [weight],
		},
		{
			name: "a weight in an inline style",
			code: "const a = <p style={{ fontWeight: 600 }}>x</p>;",
			errors: [inlineStyle],
		},
		{
			name: "a class string beside copy that names a class",
			code: 'const a = <p className="text-xl">{t`Use text-xl`}</p>;',
			errors: [fontSize],
		},
		{
			name: "a class string in a template that is not a Lingui macro",
			code: "const c = String.raw`text-xs rtl:**:[.x]:rotate-180`;",
			errors: [fontSize],
		},
		{
			name: "a class key in an object of a class call",
			code: 'const c = cn({ "text-xs": compact });',
			errors: [fontSize],
		},
		{
			name: "a heading tag in a string",
			code: 'const Tag = "h2";',
			errors: [rawHeading],
		},
		{
			name: "a heading tag built from the level",
			code: "const Tag = `h${level}`;",
			errors: [rawHeading],
		},
		{
			name: "inside a template literal",
			code: "const c = `p-2 text-lg ${x}`;",
			errors: [fontSize],
		},
	],
});

const layoutBox = { message: /makes <Text> a layout box/ };
const blockChild = { message: /is a block inside <Text>/ };

tester.run("text-is-a-leaf", rule("text-is-a-leaf"), {
	valid: [
		{
			name: "inline children",
			code: 'const a = <Text as="p">Read <a href="/x">the guide</a>, <Trans>then</Trans> <CodeValue value={id} /> <Kbd>K</Kbd> <Time value={at} /> <NoValue /> <span>x</span> <Text as="span" weight="medium">y</Text></Text>;',
		},
		{
			name: "a class that only names flex or grid in a longer utility",
			code: 'const a = <Text as="span" className="min-w-0 flex-1 shrink-0 grid-cols-2">x</Text>;',
		},
		{
			name: "a layout box with the recipe in its class list",
			code: 'const a = <div className={cn(textVariants(), "flex gap-2")}><p>x</p></div>;',
		},
		{
			name: "a block element outside Text",
			code: 'const a = <div><Text as="p">x</Text><ul><li>y</li></ul></div>;',
		},
		{
			name: "a block inside an inline child of Text",
			code: 'const a = <Text as="div"><Tooltip content={<div>tip</div>}>x</Tooltip></Text>;',
		},
	],
	invalid: [
		{
			name: "a flex class",
			code: 'const a = <Text as="div" className="flex items-center gap-2">x</Text>;',
			errors: [layoutBox],
		},
		{
			name: "grid, inline-flex and inline-grid classes",
			code: 'const a = <Text as="span" className="grid inline-flex md:inline-grid">x</Text>;',
			errors: [layoutBox, layoutBox, layoutBox],
		},
		{
			name: "a flex class under a variant",
			code: 'const a = <Text as="span" className="hidden group-hover:flex">x</Text>;',
			errors: [layoutBox],
		},
		{
			name: "a flex class in a class call",
			code: 'const a = <Text as="div" className={cn("flex gap-2", className)}>x</Text>;',
			errors: [layoutBox],
		},
		{
			name: "a flex class in a condition and a template",
			code: 'const a = <Text as="div" className={cn(on ? "flex" : "block", `grid ${x}`)}>x</Text>;',
			errors: [layoutBox, layoutBox],
		},
		{
			name: "a block child",
			code: 'const a = <Text as="div"><div>x</div><ul><li>y</li></ul></Text>;',
			errors: [blockChild, blockChild],
		},
		{
			name: "a paragraph inside Text",
			code: 'const a = <Text as="div"><p>x</p></Text>;',
			errors: [blockChild],
		},
		{
			name: "a block child in a fragment, a condition and a logical expression",
			code: 'const a = <Text as="div"><><pre>x</pre></>{on ? <table /> : <details />}{open && <section />}</Text>;',
			errors: [blockChild, blockChild, blockChild, blockChild],
		},
	],
});

const handWritten = { message: /Render <IconButton label>/ };

tester.run("use-icon-button", rule("use-icon-button"), {
	valid: [
		{
			name: "a text button with a tooltip",
			code: 'const a = <TooltipTrigger render={<Button size="sm" />}>Save</TooltipTrigger>;',
		},
		{
			name: "an icon button without a tooltip",
			code: 'const a = <><TooltipTrigger /><Button size="icon" /></>;',
		},
	],
	invalid: [
		{
			name: "an icon button as the trigger",
			code: 'const a = <TooltipTrigger render={<Button size="icon-sm" />}><X /></TooltipTrigger>;',
			errors: [handWritten],
		},
		{
			name: "a link with the look of an icon button",
			code: 'const a = <TooltipTrigger render={<a className={buttonVariants({ size: "icon-sm" })} />} />;',
			errors: [handWritten],
		},
		{
			name: "an icon size in a condition",
			code: 'const a = <TooltipTrigger render={<Button size={x ? "icon-xs" : "icon"} />} />;',
			errors: [handWritten, handWritten],
		},
		{
			name: "an icon button inside a popover trigger",
			code: 'const a = <TooltipTrigger render={<PopoverTrigger render={<Button size="icon" />} />} />;',
			errors: [handWritten],
		},
	],
});
