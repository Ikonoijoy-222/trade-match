# 生写真マッチ Ver.1.3 — 既存 v1.2 向け更新パック

## 変更内容
- 一般画面の「譲・求登録」で、管理者が登録したグループ・公演・会場・開催日のイベントを選択できる（郵送併用・複数選択可、1募集10方法まで）。
- 自分のXでログインした管理者のみ「イベント管理」が表示される。公演名・会場・開催日・グループをスマホで登録。複数日開催は初日と最終日を入れて31日間まで日別一括追加。
- イベントは固有IDで照合。日付は日本時間。当日を過ぎたイベントは選択肢・新規マッチから外れる。イベントの掲載停止・再掲載も管理可能。
- 過去の募集との互換性：既存郵送はそのまま。旧版の手入力イベントも保存され、旧版同士の照合は維持（開催日の終了後を除く）。管理イベントとの自動変換は行わないので、旧手入力募集は必要に応じ編集して登録イベントを選び直す。新規登録では自由入力不可。
- 募集で使用したイベントの重要情報（グループ・名称・会場・日付）は編集不可。誤登録時は掲載停止し修正版を新規追加する。停止したイベントだけの承認待ち申請は終了。郵送など他の有効な方法がある申請は、その方法で引き続き承認できる。成立済みの申請・公開済みリンクは勝手に変更しない。
- X認証・D1の既存データ・衣装カタログ・設定を保持。広告はまだ無効。

## 更新手順（Cloudflare の Access を有効にしたまま）
1. 既存 GitHub リポジトリ `trade-match` の直下にこのZIPを追加する。**wrangler.toml / package.json / package-lock.json / 既存 migrations/0001.sql / catalog.json を上書きする必要はない（このZIPには含めない）。**
2. Codespaces のリポジトリ直下で、次を1行ずつ実行する。

   ```bash
   git pull origin main
   unzip -o photo-match-update-v1.3.zip
   npm test
   ```

   v1.2に対する追加・置換ファイルのみの更新。16件の自動テストを確認する。ローカルの wrangler.toml の X_CLIENT_ID、PUBLIC_ORIGIN、DB 設定を維持する。万が一のため、Cloudflare Access の限定公開を継続。

3. D1 の追加マイグレーションを適用する（既存DB trade-match を指定。確認画面では y）。

   ```bash
   npx wrangler d1 migrations apply trade-match --remote
   ```

4. 管理者にする本人のXアカウントは一度サイトにログイン済みであること。数値X IDを手元で取得する。SELF_HANDLE を自分のXユーザー名（@なし）に置換する。名前で認証するのではなく、この数値IDを使うため、ユーザー名変更でも権限が維持される。

   ```bash
   npx wrangler d1 execute trade-match --remote --command "SELECT x_id FROM users WHERE handle='SELF_HANDLE';"
   ```

   表示された数値だけをコピー。次のコマンドを実行し、入力欄に貼り付ける。複数管理者を明示的に許可する場合だけ数値IDをカンマ区切りにする。管理者IDをチャットに送る必要はない。

   ```bash
   npx wrangler secret put ADMIN_X_IDS
   ```

   ADMIN_X_IDS未設定や誤設定時は管理者なし。クライアント側の表示を偽装しても管理APIは403で拒否される。既存 X_CLIENT_SECRET を変更・削除しない。

5. テスト利用者限定の状態でデプロイ。OPEN_REGISTRATION=yes はテスト環境のアクセス制限が維持されている場合に限る。

   ```bash
   npx wrangler deploy
   ```

6. サイトを開き、管理者本人でログイン。「イベント管理」が表示されること、通常利用者には表示されず管理APIへアクセスできないことを確認。管理画面でダミーの未来イベントを登録→一般画面で選択→両者の条件一致・申請・承認確認→ダミーイベント掲載停止。開催日を過ぎたイベントは新規選択に表示されない。実際の一般公開は公開前チェック完了後。
7. 動作確認後、ソースをGitHubにも保存。展開済みの元ZIPフォルダ/node_modules/設定秘密はコミットしない。

   ```bash
   git add src/worker.js src/match.js src/events.js public/app.js public/match.js public/style.css public/index.html migrations/0002_events.sql tests/integration.test.js tests/ui_smoke.py tests/ui_events_smoke.py UPDATE-v1.3.md
   git commit -m "Add administrator event management v1.3"
   git push origin main
   ```

   ※ GitHub 自動デプロイを使っている場合、GitHub側のwrangler.tomlが古いと旧設定へ戻る可能性がある。最新の PUBLIC_ORIGIN、X_CLIENT_ID、DB情報を確認し、公開受付の設定も意図どおりか確認。秘密値（X_CLIENT_SECRET、ADMIN_X_IDS）は Git に含めない。一般公開の許可が未確認の間は Access を解除しない。

## テスト結果と制限
- Node.js 24 + SQLite の D1 互換アダプタで既存12件 + 追加4件の計16件合格（管理権限、データ整合性、日別追加・停止・複数方法、追加マイグレーション）。
- JS構文チェック済み。
- モバイルUI用スモークテストを更新/追加したが、作業環境では Chromium の実行バイナリが存在せずブラウザテストは未実施。Cloudflare実環境でのマイグレーション、iPhone上の管理画面操作は利用者限定の実環境で確認する必要がある。
- 本パックはコード更新のみ。現在稼働中のサイトには自動反映しない。追加されたイベントはD1に保存され、その後追加・編集する際には再デプロイ不要。
- 運営者用画面はイベント管理に限る（通報管理などは既存のD1運用のまま）。
