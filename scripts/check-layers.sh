#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../crates/server/src"

failed=0

# Prints each line of the files that matches, with the reason why it is not allowed there.
refuse() {
  local pattern=$1 reason=$2
  shift 2
  if (($# > 0)) && grep --with-filename --line-number --extended-regexp "$pattern" "$@"; then
    echo "$reason" >&2
    failed=1
  fi
}

# Every file that opens a transaction is a service, whatever its name is.
services=() stores=() routes=() others=()
while IFS= read -r file; do
  case $file in
    ./context.rs | ./history.rs | ./history/*) ;;
    */store.rs) stores+=("$file") ;;
    */routes.rs) routes+=("$file") ;;
    */service.rs) services+=("$file") ;;
    *)
      if grep --quiet --extended-regexp 'Change::(begin|receive)|\.begin\(\)' "$file"; then
        services+=("$file")
      else
        others+=("$file")
      fi
      ;;
  esac
done < <(find . -name '*.rs' | sort)

sql='sqlx::(raw_sql|query)|query(_as|_scalar)?!'

refuse '::parse\(' 'A service takes types that are valid already. Parse where the value comes in.' "${services[@]}"
refuse 'format!\(' 'A service writes no text. The type that the text is about does.' "${services[@]}"
refuse "$sql" 'SQL lives in store.rs.' "${services[@]}" "${routes[@]}"
refuse 'axum|StatusCode|http::' 'Only routes, http.rs and state.rs know HTTP.' "${services[@]}" "${stores[@]}" context.rs
refuse 'Caller::(Web|Geo|Run)' 'Ask the caller with a method, such as person().' "${services[@]}"
refuse 'impl Fact for' 'A fact lives next to the model, in <subject>.rs.' "${services[@]}" "${stores[@]}" "${routes[@]}"
refuse '\b(Change|Caller)\b' 'A store takes a connection and what it saves, and decides nothing.' "${stores[@]}"
refuse '\bExtension\b' 'A missing extension fails only at runtime. Use Depends, or a typed state.' "${routes[@]}" "${others[@]}"

((failed == 0)) || exit 1
echo 'layers ok'
