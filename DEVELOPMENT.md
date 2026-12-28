# Development

You need [Rust](https://rustup.rs), a C compiler, Docker and `jq`, on Linux or on
a Mac with Apple silicon. Prepare a fresh clone, then run every check:

```bash
scripts/setup.sh
scripts/check.sh
```

The setup keeps its tools in `.tools`, inside the repo. One of them is
[just](https://just.systems), which lists the other commands:

```bash
.tools/bin/just
```

Read [AGENTS.md](AGENTS.md) before you change something. It holds for people
too.
