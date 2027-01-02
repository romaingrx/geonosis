# What a page looks like

Look at the page to check each rule.

## Shared surfaces

Every page is made of these, in `apps/web/src/components`. A route says only what is special about its page. To change all pages, change the surface. A lint rule refuses a second copy.

- `Page`: the frame, with the breadcrumb, the actions and the panel beside it.
- `ListPage`: a page that holds one list. `EntityList` is the list with its keys, highlight and links, also for a list inside another page. `NextPage` loads more of it. `groupBy` makes its groups, and `WaitsForYou` marks a record with an open question for the person.
- `DetailBody` of `@geonosis/ui`, inside `Page`: a record.
- `PendingPage`: the page until its data is there.

## Order of attention

1. **The task comes first.** The sidebar and the top bar are quieter than the content: secondary text, small icons, no accent.
2. **A person feels the structure and does not see it.** Separate with space or a faint fill first. Use a line only between areas, never between the rows of a list. A table, a phone row and a row in a card keep the lines of the shared component. Put no box inside a box.
3. **Every page has the same frame.** The sidebar holds the pages, the top bar holds the place on the left and the actions on the right. The properties are in groups on the right, under quiet titles and without a line.
4. **One main action.** A page has one filled button at most.

## Levels

There are four, each with its own surface:

| Level | What it is | Its look |
|---|---|---|
| Frame | The edge of the window and the sidebar | `sidebar` |
| Sheet | The page | `background` |
| Card | What stands apart on a page | `bg-card` and a border |
| Floating window | A menu, a dialog, a thread, a toolbar | `surface-floating` and a border |

A shadow is hard to see in the dark theme, so each level is also lighter than the one below it.

## Arranging the page of a record

- **Start from the questions of the reader, in order:** what waits for me, what is it for, can I trust it, what happened.
- **One group for each question.** A field of the data is no reason for a heading, and a clear text needs none.
- **The first group is the only card.** Text and lists follow. History comes last and shows its newest lines.
- **Inside a group,** use the `group` heading and less space than between groups.

## Color

5. **The accent has three uses:** the main button, what waits for the person, and what is new. Links, numbers, headings and the selected tab never have it.
6. **Red means refused or failed,** always beside an icon or a word. Green means proven or done and amber means under way, only on an icon or a bar, or as the mark of words with an open comment (rule 14). Every other state is gray, except what rule 5 names.

## Lists and text

7. **Things of one kind are a list, not cards.** Each has one line: state, name, a short reason, who, when. A group has a name and a count.
8. **Four text sizes at most:** page title, section title, text, small text. Weight and gray make the rest of the difference. A key figure and a Markdown text have their own sizes.
9. **A text to read is 700 px wide at most.** A list uses the full width.
10. **Say it once.** No line repeats the title, and no text explains a control that is clear without it.

## Use

11. **The keyboard can do it all.** `J` and `K` move in a list, `Enter` opens, `Esc` goes back, and `Cmd K` finds a page or runs a command.
12. **On a phone,** a row takes two lines, the main action stays at the bottom within reach, and a finger gets 44 px.
13. **Empty and loading keep the frame.** An empty list says so in one line, with the `section` variant of `EmptyState`. A page that holds only that list uses the default one. A loading page shows the same layout, and does not jump when the data arrives.

## Comments

14. **Words with an open comment have an amber fill and an underline.** Resolved words have no mark.
15. **A thread opens beside its words,** from a small marker at the edge of the text or from the words. On a phone it is a sheet from the bottom. It never stands between two paragraphs. A comment on a row stands under the row.
16. **A comment is smaller than the text it is about:** the text size for its words, the small size for its time.
17. **Selected words get one toolbar, above them:** `FloatingToolbar`, in an editor and in a text to read. Each action in it has an icon and a key.
