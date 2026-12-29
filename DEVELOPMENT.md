# Development

You need [Rust](https://rustup.rs), [pnpm](https://pnpm.io), a C compiler, Docker,
`curl`, `git`, `jq` and `tar`, on Linux or on a Mac with Apple silicon. Prepare a
fresh clone, then run every check:

```bash
scripts/setup.sh
scripts/check.sh
```

The setup keeps its tools in `.tools`, inside the repo. One of them is
[just](https://just.systems), which lists the other commands:

```bash
.tools/bin/just
```

CI also runs [hawk](https://github.com/astral-sh/hawk), which finds unused public
code. It needs its own version of Rust, so the `hawk` job in
[ci.yml](.github/workflows/ci.yml) shows how to run it.

Read [AGENTS.md](AGENTS.md) before you change something. It holds for people
too.
