FROM scratch AS claude-amd64
ADD --chmod=755 --checksum=sha256:b4867406bbf4053e627d466a46dde08b509962e4f0cd240deefc08ed440617d5 \
  https://downloads.claude.ai/claude-code-releases/2.1.358/linux-x64/claude /

FROM scratch AS claude-arm64
ADD --chmod=755 --checksum=sha256:8e28298e689f84b8fbe66f09ecf9acade601a50383a2bf4631bb33dd1c21c401 \
  https://downloads.claude.ai/claude-code-releases/2.1.358/linux-arm64/claude /

FROM claude-${TARGETARCH} AS claude

FROM ghcr.io/astral-sh/uv:python3.14-trixie-slim@sha256:e77ac878fd4efce2e1def4c187ce5c96b81ad57ef7a744adb29e668650479e02
RUN apt-get update && apt-get install --yes --no-install-recommends git && rm -r /var/lib/apt/lists
COPY --from=claude /claude /usr/local/bin/
WORKDIR /tests
ENV PATH="/tests/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
COPY pyproject.toml uv.lock ./
RUN uv sync --locked
COPY *.py ./
