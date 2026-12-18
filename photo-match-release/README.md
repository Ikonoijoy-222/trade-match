# 生写真マッチ 1.2 公開用パッケージ

V3の試作画面をサーバー型に変更した公開候補版です。HTML単体では動作しません。初期状態は登録受付停止。Cloudflare・Xの本番設定、法的確認、公開前の実機テストを済ませた後で受付を開始してください。

## 機能
- X OAuth 2.0（PKCE）でログイン、サイト専用UUIDを自動発行。Xの数値ID、ユーザー名、サイトIDは他人に送信しない。相互承認後に限り相手のXプロフィールURLを返す（本人の設定画面は例外）。Xのユーザー名はログイン時に取得・更新。X APIのアクセストークンは保存しない。
- 譲・求それぞれ最大20種類、各99枚。OR（どれか1枚）、AND（全部まとめて）、1対多・多対1・多対多。郵送・複数公演のうち共通条件を照合。公演名と日付の両方が一致する必要がある。
- 申請、承認、見送り、取消、連絡先公開終了。承認は交換契約ではない。承認済みの募集は自動終了、同じ募集への他の申請は失効。同じ現物を別の募集として重複登録しないことは利用者の責任。
- 募集30日、申請7日、承認後の連絡先公開30日。1人50件の有効募集、50件の有効な送信申請。候補は100件ずつ表示（最大5100候補行まで）。
- 通報・ブロック、退会、セッション管理、CSRF対策、入力検証、レート制限、期限切れ自動処理。受信一覧は画面を開くか更新ボタンで取得する（プッシュ通知なし）。
- 広告枠のHTMLは用意済みだが実広告は無効・非表示。衣装は外部JSONを別管理。ランダムグッズは未実装。

## 公開手順（PC、Node.js 22以降）
1. ZIPを展開して、そのフォルダでターミナルを開く。
2. `npm install` と `npx wrangler login` を実行する。
3. `npx wrangler d1 create photo-match` でD1を作り、表示されたdatabase_idを `wrangler.toml` に貼る。既に同名DBを作成済みならそのIDを使用（既存データを不用意に消さない）。
4. `npx wrangler d1 migrations apply photo-match --remote` を実行する。
5. X Developer ConsoleでWeb App（confidential client）のOAuth 2.0を有効化し、読み取りスコープ `tweet.read users.read` を利用できる設定にする。Callback URLは `https://wandering-thunder-4e81.darekato.workers.dev/auth/callback`、Website URLは `https://wandering-thunder-4e81.darekato.workers.dev/`。X API契約・利用料金・Developer Termsを確認する。Xの利用者向けアカウントが無料でも、運営側APIの料金がかかる可能性がある。
6. `wrangler.toml` の `X_CLIENT_ID`、`OPERATOR_CONTACT`（公開する問い合わせ窓口）、`PUBLIC_ORIGIN` を確認。`name` は既存Workerの `wandering-thunder-4e81` に合わせている。既存版を上書きするため、必要なら先にバックアップし、別名のテスト用Workerを作って検証する。その場合はXのCallback URLも合わせる。
7. `OPEN_REGISTRATION = "no"` のまま `npx wrangler deploy` を実行する。`npx wrangler secret put X_CLIENT_SECRET` でXのClient Secretを登録する。SecretはHTML、GitHub、wrangler.tomlに記載しない。
8. テスト用環境で `OPEN_REGISTRATION = "yes"` に変更して再度 `npx wrangler deploy`。自分のXアカウントと別の協力者のアカウントから登録し、下記チェックを実施する。本番は法的確認・準備が終わった後に開く。停止する場合は `no` に戻して再デプロイ。

## 公開前チェック（必須）
- 総合通信局に「自由記述なし・特定ユーザーへの交換希望申請と承認・双方承認後のSNSリンク公開・広告予定」を伝え、電気通信事業の届出要否を確認。届出不要と断定していない。必要なら事前に手続する。広告導入時は外部送信規律等も確認。古物の取引・受託・決済は行わない。
- 運営者の連絡先、個人情報の取扱い、未成年利用、X Developer Terms、データ削除要請、Cloudflareのデータ処理、通報対応を実態に合わせて見直す。規約・プライバシーの初稿はHTMLに内蔵しているが法的レビューは未実施。
- 2台以上でOAuthログイン、異なるユーザーID、募集登録、OR/AND、会場日照合、申請、承認、Xリンク表示、取り消し、退会、ブロックを確認。承認前のAPI応答に相手のIDやX情報が存在しないことも確認。
- Xのユーザー名変更・再利用への対策、アカウント削除や停止時のX規約上の同期・対応を確認する。現版はログイン時更新のみで常時同期ではない。承認後に取得済みの情報は後から消せない。
- CloudflareのWAF/レート制限、D1のプラン・クォータ、ログ・バックアップ、X API利用上限を確認。大量アクセスの負荷テストと外部セキュリティレビューは未実施。
- 広告は審査通過後、広告コードとCSPの変更、必要な同意・外部送信の開示を行う。デフォルトでは外部広告通信を一切行わない。ログイン後のページへの広告掲載可否も広告事業者のポリシーを確認。

## 衣装データベース
`public/catalog.json` を別途作成したデータに差し替えて再デプロイする。画面とサーバーが同じファイルを読む。`catalog.example.json` は架空の書式例（本番に自動登録されない）。衣装IDは全グループで一意、変更しない。member/poseを検証する。登録済みの衣装と名前が一致した手入力もIDへ正規化する。DB整備前の手入力募集は衣装IDがないため、データ追加後に古い募集を編集・再保存する必要がある。衣装IDや名称の変更を避ける。

## 運営・通報対応
通報はD1に保存。管理画面は未実装。CloudflareのD1コンソールで以下を実行し定期確認する（データベースの閲覧権限は運営者限定）。
```sql
SELECT id, target, reason, created FROM reports WHERE resolved=0 ORDER BY created DESC;
-- 調査の上で必要なときだけ該当IDを使用
UPDATE users SET banned=1 WHERE id='対象の内部ID';
UPDATE reports SET resolved=1 WHERE id='対象の通報ID';
```
解除は `UPDATE users SET banned=0 WHERE id='対象の内部ID';`。利用停止はセッションからのAPI利用も拒否し、相手の連絡先公開も停止する。運営者の取引作業は不要だが、通報・問い合わせ対応は必要。

## テスト
`npm test`（Node.js 22以降）。実際のWorkerハンドラーをSQLiteのD1互換テストアダプタで実行。OAuth通信はモック。ブラウザUIスモークは試みたが実行環境のナビゲーション制限で未完了。本番Cloudflare・実X OAuth・iPhone・高負荷でのテストは未実施。

参考: https://developers.cloudflare.com/workers/static-assets/ / https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code / https://docs.x.com/x-api/users/get-my-user / https://www.soumu.go.jp/menu_seisaku/ictseisaku/denkitsushin_suishin/tetsuzuki/

## 1.2 My Ideals 3グループ連携（公開前確認版）
- 提供された `equal-love.json` (revision 34、258衣装、8412アイテム)、`not-equal-me.json` (revision 27、175衣装、6174アイテム)、`nearly-equal-joy.json` (revision 24、86衣装、3090アイテム) を名前・ID等のみのカタログに変換済み。計519衣装、17676アイテム。作者：もなか / https://github.com/monaka-ikonoi/my-ideals-template-ikonoijoy 。画像URL・画像データは収録・取得しない。
- **外部利用・広告付き利用・再配布の許諾を確認するまでは、このカタログを含むパッケージを公開・デプロイしないこと。** 登録停止でも静的ファイルは公開され得る。広告配信は無効のまま。X/Cloudflare本番確認、届出等の確認も引き続き必要。
- `node tools/convert-my-ideals.mjs /path/to/equal-love.json /path/to/not-equal-me.json /path/to/nearly-equal-joy.json` でカタログを生成し直す。元JSONはパッケージに同梱せず、提供されたファイルを保管して使用する。自動取得・自動更新なし。
- 生写真は template/collection/item と種類（通常・直筆）で照合。特殊なポーズ・集合写真もテンプレートのアイテム名をそのまま選択。衣装検索あり。カタログ導入済みグループは選択式のみ、未導入グループは従来の手入力。既存の手入力募集は新IDとの互換性がないため、必要に応じて編集・再登録する。DBの構造変更は不要。
- 「My Idealsから一括取り込み」に提案形式 `Base64(GZIP(JSON))` (`magic: trade-record-v1`) を貼り付ける。所持・希望の候補を表示し、利用者が選んだものだけ編集中の募集に追加。自動公開しない。未登録IDは除外し件数を表示する。1募集につき各20種類、各99枚。ORでは求各1枚が必要（枚数が多い候補は削除して手動で再追加）。直筆はインポート形式に区別がないので通常として取り込み、必要に応じ手動再登録。My Ideals側がこの形式を実際に出力することは未確認。サンプルで互換性をテストした。
- 新テストは `npm test`。実ブラウザやiPhoneでの確認は別途必要。3グループのカタログ選択を使うUIスモークを同梱。旧IDの自動移行は未実装。≒JOYテンプレートに revision 4 のID変更履歴（ooshida-mitsuki → oshida-mitsuki、oonishi-aoi → onishi-aoi）があるため、古い交換データはMy Ideals側で更新してから出力する。未知IDは取り込まない。
