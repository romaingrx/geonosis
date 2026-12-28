# Infrastructure

- Never run `pulumi up`, `destroy`, `import` or `refresh` with a real account.
  A person does that, after they approved the preview and its cost.
- Tests and CI use no account. `tests/fake-cloud.ts` stands in for it.
- Each kind of resource has one file with one function, which takes typed
  settings. `index.ts` only connects them. Only `config.ts` reads settings.
- What holds data takes the options in `shared/kept.ts`. Add its type to
  `dataKeepers` in the tests.
- This repo is public. Keep account ids, addresses and names of buckets out.
