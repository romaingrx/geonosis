# syntax=docker/dockerfile:1
# Where agents work on Geonosis itself. A pod has no network, so everything that the checks need is here.

FROM node:slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS node
WORKDIR /geonosis
COPY package.json .
RUN npm install --global @anthropic-ai/claude-code@2.1.358 \
    "@pnpm/exe@$(node --print 'require("./package.json").packageManager.split("@")[1]')" \
  && mkdir /programs \
  && cp -L "$(command -v claude)" "$(command -v pnpm)" /programs

FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd
RUN apt-get update \
  && apt-get install --yes --no-install-recommends \
    build-essential ca-certificates curl git jq postgresql python3 rustup \
  && rm -rf /var/lib/apt/lists/* \
  && userdel --remove ubuntu \
  && useradd --create-home --uid 1000 geo \
  && install --directory --owner geo /cache /work /work/romaingrx
COPY --from=node /programs /usr/local/bin/

# The home and work folders of a pod start empty, so nothing may live there.
ENV CARGO_HOME=/cache/cargo \
  CARGO_INCREMENTAL=0 \
  CARGO_TARGET_DIR=/cache/target \
  PATH=/cache/programs/bin:/usr/lib/postgresql/18/bin:$PATH \
  PREK_HOME=/cache/prek \
  RUSTUP_HOME=/cache/rustup \
  pnpm_config_cache_dir=/cache/pnpm/cache \
  pnpm_config_store_dir=/cache/pnpm/store
USER geo

# At the place where a pod checks it out, so that cargo finds its first build again.
WORKDIR /work/romaingrx/geonosis
COPY --chown=geo . .
# The first call of cargo installs what rust-toolchain.toml names.
RUN git init --quiet && cargo --version && scripts/setup.sh && mv .tools /cache/tools
RUN CARGO_TARGET_DIR=/tmp/programs cargo install --locked --root /cache/programs --path crates/geo \
  && CARGO_TARGET_DIR=/tmp/programs cargo install --locked --root /cache/programs --path crates/server \
  && rm -rf /tmp/programs
RUN cargo clippy --workspace --all-targets --all-features --locked --quiet \
  && /cache/tools/bin/cargo-nextest nextest run --workspace --all-features --locked --cargo-quiet --no-run \
  && rm -rf /work/romaingrx/geonosis
ENV CARGO_NET_OFFLINE=true GEONOSIS_TOOLS=/cache/tools
WORKDIR /work
