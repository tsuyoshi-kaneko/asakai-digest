#!/usr/bin/env bash
# 公開用スクリプト。main を origin へ fast-forward で push し、Actions の完了と公開ページを確かめる。
#
# 使い方:
#   scripts/release.sh [--dry-run] [--expect '<文字列>']... <確認するパス[::文字列]...>
#   --expect は渡したすべてのページで確かめる。1ページだけで確かめたいときは「パス::文字列」
# 例:
#   scripts/release.sh '2026::掛け合いで振り返る名場面' digests/2026-02-04
#   scripts/release.sh --dry-run --expect 'インハウスデザイナー' 2026 digests/2026-02-04 ''
#   （'' はトップ）
#
# 公開は、かねこさんがチャットで OK と言ったときだけ実行する。手順は docs/RELEASE.md を参照。
# --force は使わない。remote.origin.pushurl は普段 DISABLED_NO_PUSH にしておき、
# このスクリプトが push の間だけ外して、終わったら（失敗・中断でも）必ず戻す。
set -euo pipefail

REPO_SLUG="tsuyoshi-kaneko/asakai-digest"
SITE_HOST="asakai.kaneko.work"
SITE_IP="185.199.108.153"
PUSHURL_GUARD="DISABLED_NO_PUSH"
ACTIONS_TIMEOUT_SEC=600      # Actions を待つ上限（10分）
ACTIONS_POLL_SEC=15
CURL_TRIES=6                 # CDN の反映待ちの再試行回数（上限）
CURL_WAIT_SEC=20

usage() {
  sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//'
}

DRY_RUN=0
EXPECTS=()
PATHS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --expect)
      [ $# -ge 2 ] || { echo "NG --expect に文字列がありません" >&2; exit 2; }
      EXPECTS+=("$2"); shift 2 ;;
    --expect=*) EXPECTS+=("${1#--expect=}"); shift ;;
    -h|--help) usage; exit 0 ;;
    --) shift; while [ $# -gt 0 ]; do PATHS+=("$1"); shift; done ;;
    -*) echo "NG 知らないオプション: $1" >&2; usage >&2; exit 2 ;;
    *) PATHS+=("$1"); shift ;;
  esac
done

if [ ${#PATHS[@]} -eq 0 ]; then
  echo "NG 確認するパスを1つ以上渡してください（トップは ''）" >&2
  usage >&2
  exit 2
fi

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

FAILED=0
ok() { echo "OK $*"; }
ng() { echo "NG $*"; FAILED=1; }
dry() { echo "DRY-RUN: $*"; }

# 「パス::文字列」の形なら、そのページだけで確かめる文字列として扱う。
# PAGE_PATH に表示用パス、PAGE_EXP に（--expect 全部 ＋ そのページだけの文字列）を入れる。
set_page() {
  local entry="$1" raw extra=""
  if [[ "$entry" == *::* ]]; then
    raw="${entry%%::*}"; extra="${entry#*::}"
  else
    raw="$entry"
  fi
  PAGE_PATH="$(norm_path "$raw")"
  PAGE_EXP=(${EXPECTS[@]+"${EXPECTS[@]}"})
  if [ -n "$extra" ]; then PAGE_EXP+=("$extra"); fi
}

# パスの前後の / を外して、URL の表示用パス（/2026/ など）を作る
norm_path() {
  local p="$1"
  while [ "${p#/}" != "$p" ]; do p="${p#/}"; done
  while [ "${p%/}" != "$p" ]; do p="${p%/}"; done
  if [ -z "$p" ]; then echo "/"; else echo "/$p/"; fi
}

restore_pushurl() {
  git -C "$REPO_ROOT" config remote.origin.pushurl "$PUSHURL_GUARD" || true
}

# ---------- 1. ブランチと fast-forward の確認 ----------
BRANCH="$(git symbolic-ref --quiet --short HEAD 2>/dev/null || echo '(detached HEAD)')"
HEAD_SHA="$(git rev-parse HEAD)"
SHORT_SHA="$(git rev-parse --short HEAD)"

if [ "$DRY_RUN" -eq 1 ]; then
  dry "いまのブランチ: $BRANCH（HEAD $SHORT_SHA）"
  if [ "$BRANCH" = "main" ]; then
    dry "ブランチ判定: main なので続けられる"
  else
    dry "ブランチ判定: NG main ではない（本番なら、ここで push せずに失敗で終わる）"
    FAILED=1
  fi
  dry "git fetch origin は実行しない（refs を変えないため）。代わりに git ls-remote origin refs/heads/main で読むだけ"
  REMOTE_SHA="$(git ls-remote origin refs/heads/main 2>/dev/null | awk '{print $1}' || true)"
  if [ -z "$REMOTE_SHA" ]; then
    REMOTE_SHA="$(git rev-parse --verify --quiet refs/remotes/origin/main || true)"
    dry "ls-remote が使えなかったので、手元の origin/main で判定する: ${REMOTE_SHA:-(なし)}"
  else
    dry "origin の main: ${REMOTE_SHA:0:7}"
  fi
  if [ -z "$REMOTE_SHA" ]; then
    dry "fast-forward 判定: NG origin/main が分からない"
    FAILED=1
  elif ! git cat-file -e "${REMOTE_SHA}^{commit}" 2>/dev/null; then
    dry "fast-forward 判定: NG origin の main（${REMOTE_SHA:0:7}）が手元にない＝手元が遅れている（ブランチ: $BRANCH）"
    FAILED=1
  elif git merge-base --is-ancestor "$REMOTE_SHA" HEAD; then
    AHEAD="$(git rev-list --count "${REMOTE_SHA}..HEAD")"
    dry "fast-forward 判定: OK origin/main（${REMOTE_SHA:0:7}）は HEAD（$SHORT_SHA, ブランチ: $BRANCH）の祖先。push されるコミット数: $AHEAD"
  else
    dry "fast-forward 判定: NG origin/main（${REMOTE_SHA:0:7}）は HEAD（$SHORT_SHA, ブランチ: $BRANCH）の祖先ではない"
    FAILED=1
  fi
  dry "git config --unset remote.origin.pushurl  （いまの値: $(git config --get remote.origin.pushurl || echo '(未設定)')）"
  dry "env -u GITHUB_TOKEN -u GH_TOKEN git push origin main"
  dry "git config remote.origin.pushurl $PUSHURL_GUARD  （trap で、成功・失敗・中断のどれでも戻す）"
  dry "env -u GITHUB_TOKEN -u GH_TOKEN gh run list -R $REPO_SLUG --commit $HEAD_SHA --json databaseId,headSha,status,conclusion,workflowName  （完了まで最大 $((ACTIONS_TIMEOUT_SEC / 60)) 分待つ）"
  for p in "${PATHS[@]}"; do
    set_page "$p"; np="$PAGE_PATH"
    dry "curl -sS --resolve $SITE_HOST:443:$SITE_IP https://$SITE_HOST$np  （200 を確認、最大 $CURL_TRIES 回）"
    for e in ${PAGE_EXP[@]+"${PAGE_EXP[@]}"}; do
      dry "  そのページに「$e」が含まれるか確認"
    done
    # 読み取りだけなので、いま公開中のページを1回だけ試す（参考。終了コードには入れない）
    body="$(mktemp)"
    code="$(curl -sS -o "$body" -w '%{http_code}' --max-time 20 \
      --resolve "$SITE_HOST:443:$SITE_IP" "https://$SITE_HOST$np" 2>/dev/null || echo "000")"
    dry "  （参考・いま公開中）HTTP $code $np"
    for e in ${PAGE_EXP[@]+"${PAGE_EXP[@]}"}; do
      if [ "$code" = "200" ] && grep -qF -- "$e" "$body"; then
        dry "  （参考・いま公開中）文字列あり「$e」 $np"
      else
        dry "  （参考・いま公開中）文字列なし「$e」 $np"
      fi
    done
    rm -f "$body"
  done
  if [ "$FAILED" -eq 0 ]; then
    dry "判定: 本番で実行すれば push に進める状態"
  else
    dry "判定: いまの状態では本番実行は失敗で止まる（push はしない）"
  fi
  exit "$FAILED"
fi

if [ "$BRANCH" != "main" ]; then
  ng "ブランチが main ではありません（いま: $BRANCH）。push しません"
  exit 1
fi

if ! git fetch origin; then
  ng "git fetch origin に失敗しました。push しません"
  exit 1
fi
if ! git rev-parse --verify --quiet refs/remotes/origin/main >/dev/null; then
  ng "origin/main がありません。push しません"
  exit 1
fi
if ! git merge-base --is-ancestor refs/remotes/origin/main HEAD; then
  ng "origin/main が main の祖先ではありません（fast-forward できない）。push しません"
  exit 1
fi
ok "fast-forward 可 origin/main $(git rev-parse --short refs/remotes/origin/main) → main $SHORT_SHA"

# ---------- 2〜4. pushurl を一時的に外して push し、必ず戻す ----------
trap restore_pushurl EXIT
trap 'echo "NG 中断されました"; exit 130' INT
trap 'echo "NG 終了させられました"; exit 143' TERM HUP

git config --unset remote.origin.pushurl || true

if env -u GITHUB_TOKEN -u GH_TOKEN git push origin main; then
  restore_pushurl
  ok "push $SHORT_SHA"
else
  restore_pushurl
  ng "push に失敗しました（$SHORT_SHA）"
  exit 1
fi

# ---------- 5. Actions の完了を待つ ----------
wait_actions() {
  local deadline=$(( $(date +%s) + ACTIONS_TIMEOUT_SEC ))
  local runs pending
  while :; do
    runs="$(env -u GITHUB_TOKEN -u GH_TOKEN gh run list -R "$REPO_SLUG" --commit "$HEAD_SHA" \
      --json databaseId,headSha,status,conclusion,workflowName \
      --jq ".[] | select(.headSha == \"$HEAD_SHA\") | \"\(.databaseId)\t\(.status)\t\(.conclusion)\t\(.workflowName)\"" 2>/dev/null || true)"
    if [ -n "$runs" ]; then
      pending="$(printf '%s\n' "$runs" | awk -F'\t' '$2 != "completed"' || true)"
      if [ -z "$pending" ]; then
        local id status conclusion name
        while IFS=$'\t' read -r id status conclusion name; do
          if [ "$conclusion" = "success" ]; then
            ok "Actions run $id $conclusion ($name)"
          else
            ng "Actions run $id ${conclusion:-unknown} ($name)"
          fi
        done <<< "$runs"
        return 0
      fi
    fi
    if [ "$(date +%s)" -ge "$deadline" ]; then
      if [ -z "$runs" ]; then
        ng "Actions run が $((ACTIONS_TIMEOUT_SEC / 60)) 分以内に現れませんでした（$SHORT_SHA）"
      else
        ng "Actions run が $((ACTIONS_TIMEOUT_SEC / 60)) 分以内に終わりませんでした: $(printf '%s' "$pending" | cut -f1 | tr '\n' ' ')"
      fi
      return 0
    fi
    sleep "$ACTIONS_POLL_SEC"
  done
}
wait_actions

# ---------- 6. 公開ページの確認 ----------
TMP_BODY="$(mktemp)"
trap 'rm -f "$TMP_BODY"; restore_pushurl' EXIT

check_page() {
  local np="$1" url="https://$SITE_HOST$1" try code missing
  for (( try = 1; try <= CURL_TRIES; try++ )); do
    code="$(curl -sS -o "$TMP_BODY" -w '%{http_code}' --max-time 30 \
      --resolve "$SITE_HOST:443:$SITE_IP" "$url" 2>/dev/null || echo "000")"
    missing=()
    if [ "$code" = "200" ]; then
      for e in ${PAGE_EXP[@]+"${PAGE_EXP[@]}"}; do
        grep -qF -- "$e" "$TMP_BODY" || missing+=("$e")
      done
      if [ ${#missing[@]} -eq 0 ]; then break; fi
    fi
    if [ "$try" -lt "$CURL_TRIES" ]; then sleep "$CURL_WAIT_SEC"; fi
  done
  if [ "$code" = "200" ]; then
    ok "200 $np"
    for e in ${PAGE_EXP[@]+"${PAGE_EXP[@]}"}; do
      if grep -qF -- "$e" "$TMP_BODY"; then
        ok "文字列あり「$e」 $np"
      else
        ng "文字列なし「$e」 $np"
      fi
    done
  else
    ng "$code $np（$CURL_TRIES 回試しました）"
  fi
}

for p in "${PATHS[@]}"; do
  set_page "$p"
  check_page "$PAGE_PATH"
done

# ---------- 7. 全体の成否 ----------
if [ "$FAILED" -eq 0 ]; then
  echo "OK 全体 公開できました（$SHORT_SHA）"
else
  echo "NG 全体 確認に失敗した項目があります（$SHORT_SHA）"
fi
exit "$FAILED"
