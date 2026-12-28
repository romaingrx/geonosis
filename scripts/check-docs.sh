#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export PATH="$PWD/.tools/bin:$PATH"

recipes=" $(just --summary) "
failed=0
refuse() {
  echo "$1:$2: $3" >&2
  failed=1
}

# Prints `file:line:match` for the docs. Decision records keep the names of their time.
in_docs() {
  git grep --no-color --no-column --only-matching --line-number --extended-regexp "$1" \
    -- '*.md' ':!docs/decisions/0*' || [[ $? == 1 ]]
}

# A path is gone when its first folder exists, here or beside the file, but the path does not.
is_gone() {
  local path=$1 beside=$2 first=${1%%/*}
  [[ -n $first && (-d $first || -d $beside/$first) ]] || return 1
  [[ ! -e $path && ! -e $beside/$path ]] && ! git check-ignore --quiet "$path"
}

# A script counts everywhere, also in a command or in a code block.
names=$({
  in_docs "\`[^\`]+\`" && in_docs '([[:alnum:]_.-]+/)*scripts/[[:alnum:]_-]+\.sh'
} | tr -d '\`' | sort --unique)
while IFS=: read -r file line text; do
  case $text in
    *[\<\>\*\{\}\$]* | *...* | *::*) ;;
    'just '[a-z]*)
      recipe=${text#just }
      recipe=${recipe%% *}
      [[ $recipes == *" $recipe "* ]] || refuse "$file" "$line" "the justfile has no '$recipe'"
      ;;
    *' '*) ;;
    */*)
      path=${text%%#*}
      path=${path%%:[0-9]*}
      ! is_gone "$path" "$(dirname "$file")" || refuse "$file" "$line" "there is no $path"
      ;;
  esac
done <<<"$names"

skills=$(in_docs "\`[a-z-]+\` skill")
while IFS=: read -r file line skill; do
  [[ -n $skill ]] || continue
  skill=${skill#\`}
  skill=${skill%%\`*}
  [[ -f .agents/skills/$skill/SKILL.md ]] || refuse "$file" "$line" "there is no skill '$skill'"
done <<<"$skills"

for file in .agents/skills/*/SKILL.md; do
  name=$(basename "$(dirname "$file")")
  grep --quiet --line-regexp "name: $name" "$file" || refuse "$file" 1 "the name must be '$name', like its folder"
done

[[ $failed == 0 ]] || exit 1
echo 'docs ok'
