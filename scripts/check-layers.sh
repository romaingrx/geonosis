#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../crates/server/src"

failed=0

# Prints each line of the files that matches, with the reason why it is not allowed there.
# A comment may name anything.
refuse() {
  local pattern=$1 reason=$2 found
  shift 2
  (($# > 0)) || return 0
  found=$(grep --with-filename --line-number --extended-regexp "$pattern" "$@" \
    | grep --invert-match --extended-regexp '^[^:]+:[0-9]+:[[:space:]]*//' || true)
  if [[ -n $found ]]; then
    echo "$found"
    echo "$reason" >&2
    failed=1
  fi
}

# A service is service.rs, and every other file that opens a transaction. `inner` files
# belong to a subject and are not <subject>.rs itself.
services=() stores=() routes=() plain=() inner=()
while IFS= read -r file; do
  case $file in
    ./context.rs | ./history.rs | ./history/*) continue ;;
    */store.rs) stores+=("$file") ;;
    */routes.rs) routes+=("$file") ;;
    */service.rs) services+=("$file") ;;
    # These start the program, or know HTTP or the database for all the others.
    ./main.rs | ./app.rs | ./serving.rs | ./http.rs | ./http/* | ./state.rs | ./pages.rs | ./database.rs) ;;
    *)
      if grep --quiet --extended-regexp 'Change::(begin|by_core)|\.begin\(\)' "$file"; then
        services+=("$file")
      else
        plain+=("$file")
      fi
      ;;
  esac
  [[ $file != ./*/* ]] || inner+=("$file")
done < <(find . -name '*.rs' | sort)

sql='sqlx::(raw_sql|query)|query(_as|_scalar)?!|\.execute\('
http='axum|StatusCode|\bhttp::'

refuse '::parse\b|\.parse(::<.*>)?\(' 'A service takes types that are valid already. Parse where the value comes in.' "${services[@]}"
refuse 'format!\(' 'A service writes no text. The type that the text is about does.' "${services[@]}"
refuse "$sql" 'SQL lives in store.rs.' "${services[@]}" "${routes[@]}" "${plain[@]}"
refuse "$http" 'Only routes and the files for all subjects know HTTP.' "${services[@]}" "${stores[@]}" "${plain[@]}" context.rs
refuse 'Caller::(Web|Geo|Run)' 'Ask the caller with a method, such as person().' "${services[@]}"
mapfile -t others < <(find . -name '*.rs' ! -path ./steps.rs ! -path ./people/service.rs ! -path ./saved_maps/service.rs ! -path ./setups/service.rs ! -path ./history/changes.rs)
refuse 'by_core' 'Only the steps of core, adding a person or a setup at the start, and the command that saves a map need no role. Ask with authorize().' "${others[@]}"
mapfile -t others < <(find . -name '*.rs' ! -path ./main.rs ! -path './people/*')
refuse '\b(enroll|enroll_account|make_only_admin)\(' 'Only the start of the program adds people without asking for a role.' "${others[@]}"
refuse 'impl Subject for' 'A fact lives next to the model, in <subject>.rs.' "${inner[@]}"
refuse '\bhistory::|\bCaller\b|\.begin\(' 'Only a service opens a transaction, asks who calls and writes the history.' "${stores[@]}" "${routes[@]}"
mapfile -t others < <(find . -name '*.rs' ! -path ./documents/store.rs)
refuse '\bdocument_version\b|\b(from|join|into|update|truncate)[[:space:]]+(only[[:space:]]+)?document\b' 'Only documents/store.rs reads and writes versions.' "${others[@]}"
mapfile -t others < <(find . -name '*.rs' ! -path ./comments/store.rs)
refuse '\b(content|kind|product)_of\(' 'Ask Documents. Only the comments need many documents in one query.' "${others[@]}"
subjects=$(sed -nE 's/^(pub(\(crate\))? )?mod ([a-z_]+);$/\3/p' lib.rs \
  | grep --invert-match --line-regexp --extended-regexp 'authorization|columns|context|documents|history|keys|people|products' \
  | paste --serial --delimiters='|')
refuse "\b($subjects)::" 'What a text is for depends on the documents, never the other way.' documents.rs documents/*.rs
# The gateway only asks whether a run is at work, and has no service.
asking=()
for file in "${routes[@]}"; do
  [[ $file == ./gateway/routes.rs ]] || asking+=("$file")
done
refuse '\bstore\b' 'A route asks a service, never a store.' "${asking[@]}"
refuse '\bExtension\b' 'A missing extension fails only at runtime. Use Depends, or a typed state.' "${routes[@]}" "${plain[@]}" app.rs serving.rs state.rs

((failed == 0)) || exit 1
echo 'layers ok'
