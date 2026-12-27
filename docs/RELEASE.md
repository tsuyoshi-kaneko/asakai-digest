# 公開の流れ

公開（main への push）は、**かねこさんがチャットで「OK」と言ったときだけ**行います。エージェントが自分の判断で公開することはありません。

`scripts/release.sh` はコミット済みの main を push するだけです。未コミットの変更は公開されません。また、release.sh は検証をしないので、公開の前に verify を済ませておきます。

## 直しの大きさで分ける

### 一語の修正など、小さな直し

1. main で直接直す
2. `npm run verify:quick`
3. かねこさんの OK をもらう
4. main でコミットする
5. `scripts/release.sh <パス...>`

### 記事の追加や、大きめの変更

1. ブランチを切って作業する
2. `npm run verify:quick`（変えたのが記事と `src/data` の JSON だけなら、これで十分）
3. ブランチでコミットする
4. プレビューとスクリーンショットを見せる
5. かねこさんの OK をもらう
6. main に取り込む（main にコミットとして入っていることを確かめる）
7. main に取り込んだあと、`npm run verify:auto` をもう一度流す（main が先に進んでいて、取り込みで中身が混ざった場合に備える）
8. `scripts/release.sh <パス...>`

### 仕組みを変えたとき（`scripts/`、`src/lib/`、`src/pages/`、`tests/` など）

上の流れの verify:quick の代わりに `npm run verify:full` を使います。迷ったら `npm run verify:auto` に任せます。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run verify:quick` | 記事やデータだけを直したときの、手早い確認 |
| `npm run verify:full` | 仕組みを変えたときの、すべての確認 |
| `npm run verify:auto` | origin/main との差分を見て、quick と full のどちらかを自動で選ぶ |
| `scripts/release.sh` | コミット済みの main を push し、Actions の完了と公開ページを確かめる（検証はしない） |

### npm run verify:auto

- 比べる相手は `origin/main` です。コミット済みの変更・作業ツリーの変更・未追跡のファイルをすべて見ます
- `scripts/`、`src/lib/`、`src/pages/`、`tests/`、`package.json`、`package-lock.json` のどれかが変わっていれば verify:full、それ以外（記事の `src/content`、`src/data`、`docs` など）なら verify:quick を流します。`origin/main` が参照できないときは full です
- `npm run verify:auto -- --dry-run`：どちらになるかを表示するだけで、検証は流しません
- `src/components/`、`src/layouts/`、`src/styles/`、`src/assets/`、`astro.config.mjs`、`.github/` を変えたときは自動では quick になるので、手で `npm run verify:full` を流します

### scripts/release.sh

```sh
scripts/release.sh [--dry-run] [--expect '<文字列>']... <パス[::文字列]...>

# 例: /2026/ に見出しが出ていること、/digests/2026-02-04/ が 200 になることを確かめる
scripts/release.sh '2026::掛け合いで振り返る名場面' digests/2026-02-04
```

- 次の順に進めます。main にいるか確かめる → `git fetch origin` → fast-forward で push できるか確かめる → push → GitHub Actions の完了を待つ（最大10分）→ 各パスが 200 か確かめる
- 作業ツリーに未コミットの変更があっても止まりません（その変更は push されません）
- 確認の結果は `OK ...` / `NG ...` で1行ずつ出ます。NG が1つでもあれば、終了コードは 1 になります
- パスは `2026`・`/2026/`・`digests/2026-02-04` のどれで書いても大丈夫です。トップは `''`
- `--expect '<文字列>'`：その文字列がページにあるかも確かめます。何回でも指定でき、渡したすべてのパスで確かめます。1ページだけで確かめたいときは `パス::文字列` と書きます
- `--dry-run`：push も設定の変更もしません。fast-forward できるか（いまのブランチ名を含む）と、実行する予定のコマンドを表示します。いま公開中のページも、参考として1回だけ読みにいきます。OK をもらう前の確認に使います。main 以外のブランチで実行すると「ブランチ判定: NG main ではない」となり終了コード 1 になりますが、作業ブランチでは想定どおりです

## 守ること

- `remote.origin.pushurl` は普段 `DISABLED_NO_PUSH` のままにしておきます。release.sh が push の間だけ外し（`git config --unset remote.origin.pushurl` → `env -u GITHUB_TOKEN -u GH_TOKEN git push origin main` → `git config remote.origin.pushurl DISABLED_NO_PUSH`）、終わったら（失敗や Ctrl-C で止まったときも）必ず元に戻します。`kill -9` で止めたときだけは戻らないので、`git config --get remote.origin.pushurl` で確かめてください
- `git push --force` は使いません。fast-forward できないときは、release.sh が push せずに止まります
- 手で `git push` はしません。公開は release.sh で行います
