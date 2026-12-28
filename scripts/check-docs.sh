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

# Decision records keep the names of their time, so only their links are checked.
while IFS=: read -r file line text; do
  text=${text#\`}
  text=${text%\`}
  case $text in
    *[\<\>\*\{\}\$]*) ;;
    'just '*)
      recipe=${text#just }
      [[ $recipes == *" ${recipe%% *} "* ]] || refuse "$file" "$line" "the justfile has no '${recipe%% *}'"
      ;;
    *' '*) ;;
    */*)
      # A path counts when its first folder exists, here or beside the file.
      for root in . "$(dirname "$file")"; do
        [[ -d $root/${text%%/*} && -n ${text%%/*} ]] || continue
        [[ -e $root/$text ]] || refuse "$file" "$line" "there is no $text"
        break
      done
      ;;
  esac
done < <(git grep --only-matching --line-number --extended-regexp "\`[^\`]+\`" -- '*.md' ':!docs/decisions/0*')

while IFS=: read -r file line skill; do
  skill=${skill#\`}
  skill=${skill%%\`*}
  [[ -f .agents/skills/$skill/SKILL.md ]] || refuse "$file" "$line" "there is no skill '$skill'"
done < <(git grep --only-matching --line-number --extended-regexp "\`[a-z-]+\` skill" -- '*.md')

for file in .agents/skills/*/SKILL.md; do
  name=$(basename "$(dirname "$file")")
  grep --quiet --line-regexp "name: $name" "$file" || refuse "$file" 1 "the name must be '$name', like its folder"
done

[[ $failed == 0 ]] || exit 1
echo 'docs ok'
