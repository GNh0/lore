<div align="center">

[English](../../README.md) · [简体中文](README_zh.md) · **日本語** · [한국어](README_ko.md)

この翻訳は英語版 README に基づいています。

# LORE: Living Operational Records & Evidence

### コーディングエージェントがソースから書く保守用ドキュメント。すべての行に根拠付き

**画面、API、モジュール全体のドキュメント作成をエージェントに頼んでください。LORE は毎回同じ形のドキュメントを書かせ、各記述の根拠を残し、すべてを閲覧できる Wiki にリンクします。**

[![MCP](https://img.shields.io/badge/MCP-stdio-blue?style=flat-square)](https://modelcontextprotocol.io)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A522.13-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow?style=flat-square)](../../LICENSE)

[クイックスタート](#quick-start) · [LORE の仕組み](#how-lore-works) · [ドキュメント化できるもの](#what-you-can-document) · [Wiki](#the-wiki) · [FAQ](#faq) · [ドキュメント](#documentation)

<code>npm install --global github:GNh0/lore</code>

</div>

> [!IMPORTANT]
> 公式の配布元は [github.com/GNh0/lore](https://github.com/GNh0/lore) だけです。LORE は 0.x 版で、形式やツールはまだ変わる可能性があります。npm レジストリにはまだ公開していません。上のとおり GitHub からインストールしてください。ドキュメント本文、テンプレート、CLI メッセージは当面韓国語です。エージェントが読むスキルは英語です。

古いシステムのドキュメントは、たいてい存在しないか、古いか、人によって書き方が違います。コーディングエージェントはソースを読めますが、任せきりにすると同じ種類の画面を毎回違う形で説明し、推測を事実として書きます。

LORE は、エージェントが作業に使うローカルの MCP サーバー兼 CLI です。プロファイルはドキュメントが扱うべき項目をエージェントに伝えます。チェックリストと台帳（ledger）によって、エージェントは各記述の出典を記録し、推測しただけのものや確認できなかったものに印を付けます。LORE は保存前にすべての下書きを検査し、変更履歴を残し、リンクされた Markdown の Wiki を出力します。内容はプロジェクト、モジュール、コンポーネント、テーブル、外部接続です。

セットアップで LORE をエージェントに登録します。その後は「受注入力画面をドキュメント化して」のように普通の言葉で頼むだけで、エージェントは同梱の LORE スキルに従います。

<a id="quick-start"></a>
## クイックスタート

### エージェントのセットアップ

Node.js 22.13 以上と Git が必要です。GitHub からのインストールでは、リポジトリをクローンしてビルドします。

```sh
npm install --global github:GNh0/lore
lore --version
```

| エージェント | セットアップ |
| --- | --- |
| Claude Code | `lore setup` で追加される MCP サーバーとスキルを事前に確認できます。`lore setup --yes` で適用します。`lore uninstall` は削除内容を事前に表示します。 |
| Codex、Antigravity、その他の MCP クライアント | `lore mcp` を実行する stdio MCP サーバーを追加し、このリポジトリのスキルフォルダー `.agents/skills/lore` をエージェントに渡します。 |

Windows PowerShell が `npm` をブロックする場合は `npm.cmd` を使ってください。プラグインマーケットプレイスからのインストール（`.claude-plugin`、`.codex-plugin`）は、LORE が npm に公開された後に使えるようになります。

### プロジェクトの登録

プロジェクトのフォルダーから実行します。プロジェクト内にファイルを一切置きたくない場合は、マーカーを別の場所に置き、エージェントにプロジェクト ID を伝えます。

```sh
lore init order-catalog --here --profile generic
# or, keeping the project folder untouched (tell the agent "project order-catalog"):
mkdir -p ~/lore-markers/order-catalog
lore init order-catalog --folder ~/lore-markers/order-catalog --profile generic
```

### エージェントへの頼み方

- 「LORE でプロジェクト概要を書いて。」
- 「受注入力画面とその保存ルーチンをドキュメント化して。」
- 「販売モジュールの全画面をドキュメント化して。」（全範囲の実行。範囲を指定しないとエージェントが範囲を尋ねます）
- 「受注ルーチンの割引ルールを変えた。LORE に記録して。」

### ターミナルから使う

```sh
lore list --project order-catalog            # docs, status and open questions
lore export --project order-catalog --wiki ./wiki            # linked wiki
```

### LORE の更新

インストールコマンドをもう一度実行します。`~/.lore` に保存されたドキュメントと設定はそのまま残ります。

<a id="how-lore-works"></a>
## LORE の仕組み

```mermaid
flowchart LR
  A[Agent reads source] --> B[docs_checklist: questions, template, terms]
  B --> C[Draft + ledger: evidence per claim]
  C --> D{docs_check}
  D -- errors --> C
  D -- ok --> E[docs_save: version, history]
  E --> F[Review loop: re-read source, fix, max 2 rounds]
  F --> G[lore export: linked wiki]
```

- **まず種類を決める。** エージェントは、単位の起点となるもの（ページ、HTTP ルート、ジョブ、CLI コマンド、ウィンドウ、ライブラリ呼び出し、DB ルーチン）を判断します。これによってドキュメントの種類、単位、読む順序が決まります。言語別の注意点は C#、PowerBuilder、Python、JavaScript/TypeScript、Java、Go、Rust、SQL、宣言ファイルを扱います。
- **毎回同じ事実を拾う。** 14 項目の処理契約が、すべての単位から抽出する内容を定めています。入力、条件、計算、値リスト、読み取り、書き込み、トランザクション、出力、エラー、外部呼び出し、設定、不足点です。
- **根拠か印か。** 記述が確認済みになるのは、宣言とその使用箇所を読んだときだけです。それ以外は末尾に `(추정)`（推測）、`(확인 필요)`（要確認）、`(실행 확인 필요)`（要実行確認）を付け、台帳に何を確認すべきかを書きます。
- **名前は LORE が決める。** キー、モジュール（最も近いパッケージマニフェストから）、接続名はコードで決まります。そのため、別のエージェントでも同じドキュメント識別子になります。
- **検査で手抜きを見つける。** `docs_check` は構造上のエラーをブロックし、スタイルの問題を警告します。多数のドキュメントにコピーされた文や、コードのまま書かれたエラー行も対象です。

<a id="what-you-can-document"></a>
## ドキュメント化できるもの

| ドキュメント | 内容 |
| --- | --- |
| プロジェクト概要 | 目的、構成、共通コンポーネント、設定の読み込み方、モジュール、サードパーティライブラリ、ビルドとデプロイ、コード値の規則 |
| コンポーネント | 画面、ページ、ルート、ジョブ、コマンド、ウィンドウ。入力、動作、結果、制限、エラーを扱い、タブやステップごとのビューを持つ |
| ルーチン | 2 つ以上のドキュメント化されたコンポーネントから呼ばれる、または本文をテキストで渡すプロシージャ、ハンドラー、共通関数 |
| 接続 | プログラムがアクセスするデータベース、API、プロセス、ファイルの場所。操作内容と利用元も含む |
| データベースページ | ドキュメントが使うテーブル。提供されたスキーマからの全列、キー、インデックス、画面ごとの列の意味、コード値 |
| 履歴 | 実際の変更ごとの記録。変更したドキュメントにリンク |

プロファイルはスタックごとにテンプレートを調整します。`generic`（任意の言語）、`web-app`（ページ、コンポーネント、ストア、API クライアント、サーバールートとアクション）、`winforms-erp`（業務画面とストアドプロシージャ）があります。PowerBuilder 向けには、PowerBuilder ランタイムなしで `.pbl` ライブラリから直接ソースを取り出すリーダーを同梱しています。各 DataWindow の列、データベース列、キー、更新テーブル、SQL も取り出します。

<a id="the-wiki"></a>
## Wiki

`lore export --wiki <folder>` は、GitHub、VS Code、Obsidian などのノートアプリで読めるプレーンな Markdown を書き出します。

- フォルダーはソースの構造に従います。プロジェクト → モジュール → ドキュメント、そしてプロジェクト → データベース → テーブルです。`lore project set <id> --tree source` を使うと、複数の単位を持つライブラリやファイルが独自の階層を追加します。プロジェクト → モジュール → ライブラリ → ドキュメントです。各ページの先頭には祖先へのパス行があります。
- ドキュメント、接続、テーブルのページはプロパティ（`type`、`key`、`module`、`aliases`、`tags`）を持つので、ノートアプリでプログラム名による検索ができます。プロジェクト、モジュール、ライブラリのページはタグを持つので、グラフを種類別に色分けできます。
- グラフビューでは、関係ごとに 1 本のエッジだけが描かれます。ページは親に、ドキュメントは自分が使うテーブル、ルーチン、ドキュメント、接続にリンクします。子の一覧や利用元の一覧のリンクもクリックすれば動きますが、グラフには出ません。
- ドキュメントが使っていても、取り込んだスキーマにないテーブルは理由付きで一覧にします。理由は、未参照、参照失敗（記録された原因付き）、カタログにない、のいずれかです。
- Wiki フォルダーにはページと画像だけが入ります。LORE 自身の記録はデータフォルダー（`~/.lore`）に保存します。

<a id="faq"></a>
## FAQ

**LORE はプロジェクトやデータベースに触れますか？** いいえ。LORE はデータベースに接続せず、ソースにも書き込みません。スキーマ、コードマスター、集計データは、エージェントが読み取り専用ツールで出力したメタデータとしてだけ LORE に届きます。

**認証情報はどうなりますか？** ドキュメント、台帳、キャプチャには設定名だけを書きます。LORE は、テキストとメタデータ内の既知の秘密情報と接続文字列、そして接続ドキュメント内のアドレスを拒否します。画像は検査しません。

**ドキュメントが最新かどうかはどうわかりますか？** 各ドキュメントは、書く元になったファイルのハッシュを記録しています。エージェントに古いドキュメントを尋ねると、現在のファイルハッシュを `docs_list` に送り、ソースが変わったドキュメントを一覧にします。全範囲の実行でそれらを更新します。

**どのエージェントで動きますか？** stdio サーバーを実行でき、スキルフォルダーを読める MCP クライアントなら動きます。LORE は Claude Code、Codex、Antigravity でテストしています。

**モデルによって違いますか？** 正確さが変わります。正解付きのベンチマークでは、試したどのモデルも契約項目はほぼすべて書きましたが、最も高性能なモデルはエラー経路、トランザクション範囲、復旧手順の誤りがはるかに少なくなりました。ドキュメントは使える中で最も強いモデルで書き、エラー表は頼る前に確認してください。

**データはどこにありますか？** 手元のマシンの `LORE_HOME`（既定は `~/.lore`）配下の SQLite にあります。

<a id="documentation"></a>
## ドキュメント

- [設計](../design.md)（韓国語）：データモデル、プロファイル、検査、Wiki の構成
- [ツール設計](../tool-design.md)：MCP ツールの契約
- [テスト](../testing.md)と[ロードマップ](../roadmap.md)
- [プロファイル](../../profiles/)と[テストデータを使ったウォークスルー](../../examples/README.md)
- エージェントが従う[スキル](../../.agents/skills/lore/SKILL.md)

<a id="contributing"></a>
## コントリビュート

Issue とプルリクエストを受け付けています。MIT ライセンスのもとでのフォークも歓迎します。これは個人プロジェクトで、サポートの約束はありません。報告に返答、修正、マージがないこともあります。バグを報告するときは、LORE のバージョン、コマンドまたはツール呼び出し、期待した結果を書いてください。

<a id="license"></a>
## ライセンス

[MIT](../../LICENSE)。[サードパーティ通知](../../THIRD_PARTY_NOTICES.md)と[変更履歴](../../CHANGELOG.md)も参照してください。
