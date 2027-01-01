# Value primitives

Read the current exports under `packages/ui/src/value/`.
They own consistent missing-value, typography, locale, and display behavior.

A text that a person or an agent wrote is Markdown.
Show a title or a short text with `InlineMarkdown`, and a text with paragraphs or lists with `MarkdownView`, both from `@geonosis/ui/components/markdown`.
Where only a string fits, such as an `aria-label`, use `inlineMarkdownText`.
`ProseValue` shows the exact characters, such as the output of a build or a draft to copy.

Use the primitive for the value's meaning: boolean, date, duration, integer, float, money, code, or prose.
Do not format a numeric value as a string before passing it to a numeric primitive.
Keep date-only values distinct from instants.
Use the shared timezone provider and locale formatting where the primitive expects them.

`NoValue` represents an absent display value.
Do not use it to hide a request failure or an unexpected contract error.
A false boolean and numeric zero are real values.

Use `IconValue` or `ValueLabel` according to the current exported props.
Do not copy a repeated icon/text/missing-value wrapper into each feature.
Keep identifier typography on the identifier itself.
Do not apply tabular-number styling to a whole label/value row if only the value needs it.

A link-valued primitive must retain its accessible name and intentional destination behavior.
Long values need a deliberate wrapping or truncation strategy.
Check full-value access by keyboard when truncation hides meaningful content.
