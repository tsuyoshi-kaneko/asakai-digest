#!/usr/bin/env bash
set -euo pipefail

base=refs/remotes/origin/main
task=verify:full
if git rev-parse --verify --quiet "${base}^{commit}" >/dev/null; then
  changes=$(mktemp)
  trap 'rm -f "$changes"' EXIT
  # rename は移動元も見る。区切りは NUL にして、空白や改行を含むファイル名も扱う。
  git diff --no-renames --name-only -z "$base" -- >"$changes"
  git ls-files --others --exclude-standard -z >>"$changes"
  task=verify:quick
  reason=''
  while IFS= read -r -d '' file; do
    case "$file" in
      scripts/*|src/lib/*|src/pages/*|tests/*|package.json|package-lock.json)
        task=verify:full
        ;;
    esac
    printf -v name '%q' "$file"
    reason+=" ${name}"
  done <"$changes"
  reason=${reason:-' origin/main との差分なし'}
else
  reason=' origin/main を参照できません'
fi
printf 'verify:auto → %s（%s）\n' "$task" "${reason# }"
if [[ ${1:-} != --dry-run ]]; then
  npm run "$task"
fi
