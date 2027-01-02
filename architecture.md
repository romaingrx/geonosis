<!-- Written by `geonosis map write`. Do not edit. -->

# The map

```mermaid
flowchart TD
  part-geo["<b>geo</b><br/>The command line for people and agents"]
  part-infra["<b>infra</b><br/>What Geonosis rents, and the rules of its main branch, as code"]
  subgraph group-1["Server"]
  part-api["<b>api</b><br/>Defines what goes over HTTP"]
  part-auth["<b>auth</b><br/>Proves who is asking"]
  part-kernel["<b>kernel</b><br/>Decides what may happen next, without a clock, a network or a database"]
  part-server["<b>server</b><br/>Keeps the state, and answers people and pods"]
  end
  subgraph group-2["Web"]
  part-i18n["<b>i18n</b><br/>The languages, and the format of dates and numbers"]
  part-ui["<b>ui</b><br/>The design system<br/>⚠ unguarded promises: 1"]
  part-web["<b>web</b><br/>The pages that people use"]
  part-web-auth["<b>web-auth</b><br/>Signs people in on any page of ours"]
  part-web-client["<b>web-client</b><br/>Talks to the server, and holds what pages share without a screen"]
  end
  subgraph outside["Outside the code"]
  part-aws(["<b>aws</b><br/>Rents the machine, keeps the backups and sends the alert"])
  style part-aws stroke-dasharray:5 5
  part-github(["<b>github</b><br/>Holds the code and the rules of its main branch, and signs people in"])
  style part-github stroke-dasharray:5 5
  part-kubernetes(["<b>kubernetes</b><br/>Runs the pods where agents and checks work"])
  style part-kubernetes stroke-dasharray:5 5
  part-postgres(["<b>postgres</b><br/>Stores the state and its history"])
  style part-postgres stroke-dasharray:5 5
  end
  part-auth -.-> part-github
  part-geo --> part-api
  part-geo -.-> part-infra
  part-geo -.-> part-server
  part-i18n -.-> part-ui
  part-i18n -.-> part-web
  part-i18n -.-> part-web-auth
  part-i18n -.-> part-web-client
  part-infra -.-> part-aws
  part-infra -.-> part-github
  part-server --> part-api
  part-server --> part-auth
  part-server --> part-geo
  part-server --> part-kernel
  part-server -.-> part-github
  part-server -.-> part-kubernetes
  part-server -.-> part-postgres
  part-ui --> part-i18n
  part-web --> part-i18n
  part-web --> part-ui
  part-web --> part-web-auth
  part-web --> part-web-client
  part-web-auth --> part-i18n
  part-web-auth --> part-ui
  part-web-auth --> part-web-client
  part-web-client --> part-i18n
  part-web-client -.-> part-server
```

## Legend

```mermaid
flowchart LR
  a["A part"] -- "uses, and the code shows it" --> b["Another part"]
  a -. "calls, and a person declared it" .-> c(["Outside the code"])
  style c stroke-dasharray:5 5
```

## api

Defines what goes over HTTP. Owner: romaingrx.

- The same map change always has the same name, so a yes covers exactly what was shown. Guarded by `api::it maps::the_order_of_the_differences_does_not_change_what_was_approved`.

## auth

Proves who is asking. Owner: romaingrx.

- An answer of GitHub signs in only the browser that asked. Guarded by `auth::it github::an_answer_to_another_question_is_refused`.

## geo

The command line for people and agents. Owner: romaingrx.

- A title cannot send commands to the terminal. Guarded by `geo::it issues::a_title_cannot_add_a_line_or_command_the_terminal`.

## i18n

The languages, and the format of dates and numbers. Owner: romaingrx.

## infra

What Geonosis rents, and the rules of its main branch, as code. Owner: romaingrx.

## kernel

Decides what may happen next, without a clock, a network or a database. Owner: romaingrx.

- Hidden checks never share a pod with the product. Guarded by `kernel::it runs::the_hidden_checks_never_share_a_pod_with_the_product`.
- Nothing lands without every proof and approval that it needs. Guarded by `kernel::it gates::ship_needs_each_part_of_the_way_out`.

## server

Keeps the state, and answers people and pods. Owner: romaingrx.

- A change and its history are saved together. Guarded by `server::it issues::an_issue_is_not_saved_when_its_history_is_not`.
- Only one of many workers gets a claim. Guarded by `server::it records::one_of_many_claims_wins`.
- What is made for people does not exist for pods. Guarded by `server::it listeners::what_is_made_for_people_does_not_exist_for_pods`.

## ui

The design system. Owner: romaingrx.

- Every component works with a keyboard and a screen reader. **Unguarded.**

## web

The pages that people use. Owner: romaingrx.

## web-auth

Signs people in on any page of ours. Owner: romaingrx.

## web-client

Talks to the server, and holds what pages share without a screen. Owner: romaingrx.
