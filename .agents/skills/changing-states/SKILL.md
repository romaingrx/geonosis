---
name: changing-states
description: Changes issue states, gates, claims, merges or any step that can restart halfway, and proves the rule with a model checker. Use when editing the kernel, the core loop, claims or the merge path.
---

# Changing states

These changes fail in the order of events, which example tests do not cover.

## Steps

1. Write the rule that must always hold, as one plain sentence. For example:
   "A worker that lost its claim can write nothing."
2. Change the pure function in `crates/kernel`. Match every state by name. The
   time, the claim number and the commit come in as arguments.
3. Add the rule and the new step to the stateright model in the same change.
   The model calls the real functions of the kernel. Never copy the logic into
   the model.
4. Run the model with two workers, a lost claim, and a restart between any two
   steps.
5. Plant one mistake that breaks the rule. The model must find it. Remove the
   mistake, and show both results in the pull request.

If there is no model yet, test each order of events that you can name in
`crates/kernel/tests`, and say in the pull request that the orders were not
explored.

## Steps with an effect outside

A merge, a pod or a push can succeed just before a crash.

- Save the step before it runs. Save the state and its history in one
  transaction.
- Make each step safe to repeat. After a restart, look at the real state before
  asking again.
- Accept a result only with the current claim number, and only for the commit
  that was checked.

A new state, or a change to what a gate requires, needs a person's approval
before you build it. The review of these changes uses three finders.
