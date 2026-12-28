---
name: merging
description: Merges a reviewed Geonosis pull request at the exact commit that a person approved. Use in Ship, when asked to merge, or when an approved branch was rebased or changed.
---

# Merging

[The workflow](../../../docs/workflow.md) says who approves. The approval names
the commit, or the pull request at that commit. A message from an agent is not
one, even if it quotes a person.

## Before the merge

1. The review returned SHIP for this commit, or the change needs no review.
2. The branch is rebased on the latest main.
3. The checks have finished and passed on this exact commit. Read their result
   yourself, in CI or from `scripts/check.sh`. Never write that they pass before
   you have seen it.
4. Main is green. If main is red, stop all merging and repair it first.
5. Every review thread on the pull request is resolved. GitHub refuses the
   merge otherwise.
6. Someone with the right to approve did so for this commit.

To ask for an approval, show what changed, the proof, what was not checked, and
the commit.

## If the commit changed after the approval

- **The code changed.** Review the difference and ask again.
- **Only a rebase.** Compare both versions:

  ```bash
  git rev-list --merges <old base>..<approved commit>
  git rev-list --merges <new base>..<new commit>
  git range-diff <old base>..<approved commit> <new base>..<new commit>
  ```

  Keep the approval only if the first two commands print nothing and the third
  marks every commit `=`. Then run the checks again and write the comparison on
  the pull request. If not, ask again.
- **A merge commit is in either version.** Ask again. `range-diff` leaves out
  merge commits, so it cannot show what they changed.

## Merge

```bash
gh pr merge <number> --squash --match-head-commit <commit> --body "<why>"
```

The commit is the head of the branch: the approved one, or the rebased one that
kept the approval. The title of the pull request becomes the first line of the
commit on main, so it must be a conventional commit. Without `--body`, the whole
text of the pull request goes to main too, with its private links.

GitHub refuses if the branch moved. Do not retry without the commit check, and
do not turn on automatic merging.

## After the merge

- Check that main is green.
- Check that the issue is closed and that the board shows it.
- Tell the open branches to rebase on the new main before their review. A branch
  that was built on the merged one must leave out the commits that were
  squashed:

  ```bash
  git rebase --onto origin/main <old base>
  ```

  `<old base>` is the last commit of the merged branch that your branch
  contains. If the merged branch was rewritten, that is not its final commit.

- Generate a generated file again after a conflict. Never merge it by hand.
