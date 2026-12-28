# 0006: Any model provider, harness and credential fits one interface

Status: accepted by Romain, December 2026. Replaces
[0004](0004-any-model-and-any-harness.md).

## Context

A harness is the program that drives a model, such as Claude Code. 0004 allowed
only API keys and Anthropic models at first. People also have access through a
cloud provider or their own subscription. Some providers, Anthropic among them,
do not let a product store or pass on the sign-in of a person.

## Decision

- A profile names the provider, model and harness of a role. Code never does.
- There are three kinds of credential: an API key, a cloud identity, and the
  sign-in of a person.
- A gateway holds the first two and adds them to each request. A pod has only a
  token that names its run and ends with it.
- A sign-in stays on the machine of its owner and serves only their own runs. The
  harness uses it directly, and Geonosis never reads it.
- A run uses the one model that its profile names. When that model refuses, the
  run ends.

## Alternatives

- **API keys only.** One path to protect, but it shuts out people who already pay
  in another way.
- **Give each pod its credential.** No gateway to run, but an agent that goes
  wrong could send the key away.
- **Let the harness change to another model.** Fewer runs stop, but then nobody
  knows which model did the work.

## Consequences

- A new provider is a profile, and a new harness is one implementation.
- Every pod depends on the gateway.
- Work with a personal subscription happens only on a person's own machine.
- There is still no spending limit, so the cost of a run must be visible.
