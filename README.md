# インハウスデザイナー朝会

毎週水曜 9:00（日本時間）に X スペースで開いている「インハウスデザイナー朝会」（#インハウスデザイナー朝会）のダイジェストを、静的サイトとして残す場所です。音声ファイルは置きません。聞き返すときは、各回の X スペースのアーカイブへリンクします。

公開先は GitHub Pages の https://asakai.kaneko.work/ です。`main` へ push するとビルドされて更新されます。データベースもサーバも要りません。

## ローカルで見る

Node.js 22 以降。

```bash
npm install
npm run dev
```

ブラウザで http://127.0.0.1:4471/ を開きます。

```bash
npm test
npm run build
```

`npm run build` は `dist/` を作ります。中身をそのまま公開できます。

GitHub Pages の独自ドメインに合わせた初期値です。`SITE` は `https://asakai.kaneko.work`、`BASE` は `/`。ビルド結果のリンクと OGP は `https://asakai.kaneko.work/` を指します。別のホストやサブパスで公開する場合は、ビルド前に上書きします。

```bash
SITE=https://example.pages.dev BASE=/ npm run build
```

## 週に1本、ダイジェストを足す

1. テンプレートを日付のファイル名でコピーする。

   ```bash
   cp templates/digest.md src/content/digests/2026-11-25.md
   ```

   ファイル名が URL になります（`/digests/2026-11-25/`）。`date` と同じ日付にしてください。

2. フロントマターを埋める。

3. 本文を、下の「書き方」に沿って書く。

4. `npm run dev` で見て、問題なければ `main` にコミットして push する。GitHub Actions が Pages を更新します。

一覧は日付の新しい順です。年をまたいでも、トップは12件ずつページを分け、年のページ（`/years/2026`）とタグのページからもたどれます。

## フロントマター

```yaml
date: "2026-11-25"          # 引用符つき。YYYY-MM-DD
title: "テーマの名前"
lead: "カードと要約欄に出る、1〜2文。"
punchline:                    # トップの引用。本文でその人が実際に言った一文だけ
  text: "一番楽しかったのは、ハードをやっていたときです。"
  speaker: Masato Suzuki   # speakers の name と一致。オフレコの話は使わない
tags:                         # 2〜3個（上限4）。src/data/tags.ts の定義にあるものだけ
  - UIデザイン               # 例: UIデザイン, 顧客理解, リサーチ, 職能, AI
speakers:
  - name: かねこつよし       # Xの表示名。本文の :::line と完全一致
    handle: tsuyoshi_osiire  # @ は付けない。名前の横に小さく出る
    role: ホスト             # 小さく添えるラベル。ホスト以外は書かなくてよい
    icon: "https://pbs.twimg.com/profile_images/....jpg"
  - name: Masato Suzuki
    handle: masatosuzuki_
    icon: ""                 # 空、または画像が読めないときはイニシャル
spaceUrl: "https://x.com/i/spaces/xxxxxxxxxxxx"
```

### 話者の名前とアイコン

画面に出す名前は、Xの表示名です。「ホスト」「鈴木さん」のような呼び名では書きません。`@` は付けず、`handle` にユーザー名だけを書きます。名前の横に、小さく `@handle` が出ます。朝会のホストには `role: ホスト` を付けると、名前のそばに小さな「ホスト」が付きます。

`icon` には、その人の X プロフィール画像の URL をそのまま書きます（`https://pbs.twimg.com/profile_images/...`）。画像はダウンロードせず、直リンクだけにします。リポジトリには置きません。

- URL が空、または読み込みに失敗したときは、名前の頭文字を丸で出します。
- 名前は `https://x.com/ハンドル` へのリンクになります。引用としてのリンクです。
- 会社名や肩書きは、表示名に含めません。Xの名前そのものが長いときは、人名の部分だけにします。

11月18日の回は、かねこつよし（`@tsuyoshi_osiire`、ホスト）、岩﨑勝利（`@iwsk_designer`）、Masato Suzuki（`@masatosuzuki_`）です。

### タグ

タグは大分類（つくり方 / 相手を知る / 働き方と組織 / テクノロジー / 事業と意思決定）のどれか1つに属します。定義の正本は `src/data/tags.ts`、付け方のルールは `docs/tags.md`。定義に無いタグはビルドで止まります。新しいタグは、既存で足りないことと大分類を決めてから、定義に足します。

## 書き方

録音をもとに、朝会係（AI）が読みものにします。各ダイジェストのいちばん上には、決まった一行が出ます。

> 録音をもとに朝会係（AI）がまとめています

本文は会話劇です。地の文、話者のセリフ、朝会係の補足、音声への誘導を、次の印で書きます。印は `:::` だけで閉じます。

### 地の文 `:::narration`

コラムの声です。問いを立てる。口調はやわらかく、言い切りすぎない。

開き方の例:

> UIデザインって、市民権を得たかわりに、楽しさを手放しちゃったのかも？今週の朝会は、そんなちょっと耳の痛い問いから始まりました。

地の文で人を指すときも、Xの表示名を使います。

### セリフ `:::line 表示名`

```markdown
:::line かねこつよし
メモにある発言を、読みやすく軽く整えた文。
:::
```

- 言っていないことは書かない。軽い言い換えまで。創作の引用はしない。
- **話者を取り違えない。** 文字起こしでその人に付いている区間だけ `:::line` にする。
- 誰の発言か分からない区間は、地の文（`:::narration`）にする。それっぽい人に当てない。「会話の中では」を連ねない。
- `表示名` はフロントマターの `name` と完全に同じ文字にする。そろうとアイコンと X へのリンクが付く。一致しない名前には、別人のアイコンは付けない。
- 11月18日は、Xの再生データで話者が付いた区間だけをセリフにしてある。紙とWebの波打ち際はかねこつよし、人とAIの波打ち際とパトロールと終着点の先のエピローグは岩﨑勝利、コンポーネントの親子は岩﨑勝利、ハードと電卓の検算は Masato Suzuki。同時に話していた区間や、差が小さい区間は、誰のセリフにもしていない。名指しの批判や、きわどい箇所は `:::hold`。

### 朝会係の補足 `:::aside`

朝会係はツッコミも意見もしません。用語の説明、話が飛んだところのつなぎ、背景だけです。吹き出しは小さく、色を落として、読まなくても本筋がつながるようにします。脚注の `※` にはしません。1回のダイジェストで 2〜4 個。本当に助けになるところだけ。

例:

- 「コンポーネントを1個切り替えたら全部変わる」のあと  
  「色やボタンなどの部品を共通にしておくと、1か所直すだけで全画面に反映される仕組みのことです。」
- Masato Suzuki の「ハード」のあと  
  「『ハード』は、画面の中のUIではなく、実物の機器の設計のことです。」

```markdown
:::aside
色やボタンなどの部品を共通にしておくと、1か所直すだけで全画面に反映される仕組みのことです。
:::
```

### 禁則 `:::hold`

次の話は、ダイジェストに書かない。

- ここだけの話。社内の事情、名指しの批判、私的なこと。
- 過激な話、きわどい発言。

その位置には中身を書かず、印だけ置く。

```markdown
:::hold
:::
```

画面には「この先の話は、ぜひスペースの音声で。」が出て、その回のアーカイブへリンクする。`:::hold` と `:::` のあいだに、省いた話そのものを書かない。ファイルに残ると、サイトに出なくても履歴に残ります。

## 年間の振り返り（`/2026/`）

2026年に開催した回を振り返る特設ページです。年一覧（`/years/2026/`）は記事の一覧、こちらは記事の無い回も含む開催の記録です。

- **数字・テーマ・登壇者**: `src/data/yearly-2026.json`。集計の CSV から `npm run yearly:data -- <集計の場所>` で作ります。検査に通らなければ書き出しません。手では直しません。`-- <集計の場所> --check` を付けると、書かずに、いまの JSON が CSV のとおりかだけを確かめます。各回の `seconds` は「開始–終了(JST)」の長さで、話した時間の合計に使います。週を足して取り直すときは、`scripts/build-yearly.mjs` の `EXPECTED` も新しい値にします。`tests/fixtures/yearly-2026-1224.json` は12月24日版の控えなので、取り直しても更新しません。
- **表紙** は `src/lib/yearly.ts` の `featuredWeeks` で選んだ4回の日付から記事に直接リンクします。共有画像の3題は同じファイルの `yearlyCardTopics` で、リプレイ上位3回の日付・開催順・テーマの抜粋を照合します。再集計で候補が変わったときや1位が複数になったときは、画像と紹介文、代替文、テストを見直してください。
- **ランキング**: 「聴いてくれた数（ライブ＋リプレイ）」は、CSV の「参加人数」の列です。「ちがう角度で見ると」の比率と登壇者数は `src/lib/yearly.ts` の `rankAngles` で数え、`scripts/verify-yearly.mjs` が別の書き方で数え直して照合します。
- **引用**: 出せるのは `src/data/yearly-2026-voices.json` の `voices` と `greetings` だけ。記事の日付と全文の控えを持ち、引用した文が記事と1文字でも違えばビルドが止まります。引用していないところの直しや書き足し、`slug:` での URL の変更では止まりません。止まったら、記事の前後を読み直してから控えを直します。`excluded` は載せないと決めたブロックです。フロントマターの `punchline` は採用できません（混ざるとビルドが止まります）。同じことばを載せたいときは、本文のセリフを採用します。
- **地の文**: 見出し・説明・読み上げ用の名前などは、`src/pages/2026/index.astro` とは別に、`scripts/yearly-copy.mjs` に控えを持ちます。1文字でも違えばビルドが止まるので、文を直すときは両方を直します。使ってよい要素と属性、特設のスクリプトに書いた文字（`strings`）、共有画像の照合用の値（`yearlyCardSha256`）、特設だけが読む書体の URL（`stylesheets`）もここに並べてあり、足すときは控えにも足します。未採用のセリフが地の文に混ざるのを防ぐためです。新しい記事を足すときは、触る必要はありません。
- **設定**: `src/data/yearly-2026-settings.ts`。外してほしいと言われた方（`hiddenHandles`）、締めの帯の紙片（`closingConfetti`）、トップの案内を出す最後の日（`noticeUntil`）。
- **記事の有無**: ビルドのたびに `src/content/digests/` と突き合わせます。記事を足すと、年表の行き先が X から記事へ切り替わります。
- トップの一行案内は `noticeUntil` を過ぎると、ビルドで出力されなくなり、ビルドし直していないページでも読み込み時に消えます。JavaScript を使わない閲覧でも消えるように、`.github/workflows/pages.yml` が毎年2月1日 0:10（日本時間）に `main` を出し直します。`noticeUntil` を変えたら、この予定も合わせます。

- **サイト共通の部分**（ヘッダー、フッター、共通の JS・CSS）: 特設と関係なく直してかまいません。控え（`scripts/yearly-copy.mjs` の `frame`）に無い文や要素が増えても公開は止まらず、ビルドの記録に「確認」と出るだけです。目を通して問題なければ `frame` に足すと、次から出ません。止まるのは次のときだけです。
  - 記事のセリフ1文（10文字以上）が、そのまま入っているとき。載せると決めた文なら、`frame` に足すと通ります。照合する相手は `scripts/yearly-spoken.json` の記録で、いまの記事ではありません。記事を足したり直したりしても、公開の可否は変わりません。足した記事のセリフも見張りたいときは `npm run yearly:spoken` で作り直します。記事のセリフがいくつも（5文以上）入った共通のファイルは、検索索引などのデータとみなして止めません。
  - X の user ID の形の数字か、集計の元データが入っているとき。
  - 特設のページにだけ、ほかのページと違うものが付いているとき（いまいる場所の印、そのページの URL と題名の違いは除きます）。

`npm test` は公開時には動きません。push の前に手元で通してください。`npm run build` の最後に `scripts/verify-yearly.mjs` が、できたページを記事・データと照合します。検査そのものを直したときは、`npm run verify:yearly:mutations` で、わざと壊した例を見つけられるかを確かめます。`npm run verify:yearly:builds` は、記事を足す・52週目を足す・テンプレートに未採用のセリフを書くなどの変更をしてビルドし、通るべきものが通り、止まるべきものが止まるかを一時フォルダーで試します（10分ほど）。`npm run verify:yearly:browser` は、手元の Chrome で特設を開き、JavaScript が動いたあとも文が変わらないこと、AI注記が開いてすぐ読めることを確かめます。`npm run verify:yearly -- --strict` は「確認」が1つでもあれば失敗にします。

記事のフロントマターの形と表記のならし方は、`src/lib/digest-schema.ts` にまとめてあります。サイト本体とビルドのあとの検査が同じものを使うので、直すときはここだけを直します。本文の切り分けは Astro の関数を使い、記事の ID は Astro の既定と同じ決め方（`slug:` があればその値、無ければファイル名）です。

「長い数字（X の ID など）が入っています」で止まったら、まず X の ID でないことを確かめます。ID でない定数なら、`scripts/yearly-scan.mjs` の `CONSTANTS` に足します。テーマや引用、記事にある数字と、時間を表す数字（`86400000` など）では止まりません。

## 無料で公開する

`npm run build` のあと、`dist/` を静的ファイルとして置きます。音声もデータベースも不要です。OGP の絶対 URL は、ビルド時の `SITE` と `BASE` から作ります。初期値のままなら `https://asakai.kaneko.work/` になります。

### 共有画像・アイコン・サイトマップ

ビルドで共通カードを `dist/og.png`、記事カードを `dist/og/<記事ID>.png` に生成します。記事カードにはタイトル・日付・確認済みの回数（あるときだけ）とサイト名が入ります。明朝体はリポジトリに同梱した [Noto Serif JP Regular](https://github.com/notofonts/noto-cjk/tree/Serif2.003/Serif/SubsetOTF/JP) を使います。ライセンスは [SIL OFL 1.1](src/assets/fonts/OFL.txt) です。

特設の OG と X は `/2026/og-replay.png` を参照します。「リプレイ1位は？」の下に、デザイナー採用、Figma不要論、Design is Dead を開催順に並べ、画像・代替文・紹介文では答えを伏せます。`public/2026/og-replay.png` をそのまま配信し、以前の `/2026/og.png`、`/2026/og-sunrise.png`、`/2026/og-index.png` にも同じ内容を出力します。ビルド後に採用原稿の SHA-256 と旧 URL の出力を照合します。画像を差し替えるときは、原寸1200×630、中央1200×600、縮小320×160で確認した原稿に新しい URL を付け、`scripts/yearly-copy.mjs` の控えと各検証の参照先も更新します。

表紙用の [M PLUS Rounded 1c ExtraBold](https://github.com/google/fonts/tree/main/ofl/mplusrounded1c) は Copyright 2016 The Rounded M+ Project Authors. [SIL OFL 1.1](src/assets/fonts/OFL.txt) のもとで、欧文・かな・各回のテーマや見出しに使う文字を `pyftsubset` で抜き出したものです。原本から字形を追加する場合は `src/assets/fonts/MPLUSRounded1c-ExtraBold-2026.ttf` を更新してください。

`public/favicon.svg` がアイコンの原画です。ビルドで 32px・Apple 用 180px・manifest 用 192px / 512px の PNG を作ります。`robots.txt` は公開先に応じて `sitemap-index.xml` を指します。ビルドの最後に全ページのメタ情報・画像・サイトマップを照合します。成果物を再確認するときは、ビルド時と同じ `SITE`・`BASE` で `npm run verify:meta` を実行してください。

### Cloudflare Pages

1. リポジトリを Pages に接続する。
2. ビルドコマンド `npm run build`、出力ディレクトリ `dist`。
3. 環境変数 `SITE` に `https://あなたの名前.pages.dev`（または独自ドメイン）を入れる。
4. 無料枠のままで足ります。

### Vercel Hobby

1. リポジトリをインポートする。フレームワークは Astro。
2. 環境変数 `SITE` に本番 URL を入れる。
3. Hobby（無料）プランで、静的出力のまま公開できる。

### GitHub Pages

GitHub Pages の独自ドメイン https://asakai.kaneko.work/ で公開します。`.github/workflows/pages.yml` が、`main` への push のたびにビルドして GitHub Pages へ出します。`SITE` と `BASE` はワークフローに書いてあるので、Actions の変数は要りません。

初回だけ、リポジトリの Settings → Pages → Build and deployment → Source を **GitHub Actions** にします。以降は `main` へ push すれば公開が更新されます。無料です。

## 構成

| 場所 | 役割 |
| --- | --- |
| `src/content/digests/` | 週1本の Markdown |
| `templates/digest.md` | コピー用の雛形 |
| `src/components/Aside.astro` | 朝会係の吹き出し |
| `src/components/Line.astro` | 話者のセリフ |
| `src/components/Hold.astro` | 禁則のとき、音声への誘導 |
| `src/components/Narration.astro` | 地の文 |
| `src/components/SpeakerFace.astro` | X アイコン（失敗時はイニシャル） |
| `src/data/tags.ts` | タグの定義の正本（大分類・定義・付ける／付けない基準） |
