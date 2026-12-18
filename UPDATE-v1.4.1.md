# 生写真マッチ Ver.1.4.1（Ver.1.4の画像表示修正）

画像URLの誤りを修正しました。My Idealsの現行仕様では、
imageHash がある場合、{root}/{collectionId}/{itemId}.{imageHash}.webp、
ない場合は {root}/{collectionId}/{itemId}.webp です。
画像URLに revision のクエリを付けません。
参考: https://github.com/monaka-ikonoi/my-ideals/blob/main/docs/ja/template.md

＝LOVE、≠ME、≒JOYの元テンプレートから17,547件のハッシュを抽出しました。
ハッシュなしの129件にはハッシュなしのURLを使用します。
My Idealsの公開画面で実URLを確認し、大谷映美里 ヒキの画像URLを単独で開き、144×207の画像を確認できました。
全種類の実画像取得や、デプロイ済み生写真マッチ内での表示は未確認です。
Node.jsテスト18件成功、失敗0件。画像取得に失敗したものは引き続き「画像なし」となります。

## Ver.1.4からの更新

このZIPをGitHubにアップロードし、Codespacesのリポジトリ直下で実行してください。

```sh
git pull --no-rebase --no-edit origin main
unzip -o photo-match-update-v1.4.1.zip
npm test
npx wrangler deploy
```

テストが18件成功してからデプロイし、サイトを再読み込みしてください。
フッターがVer.1.4.1になっていることを確認し、
＝LOVEの2026 December-II ぬいぐるみマスコット②で画像表示を試してください。

wrangler.toml・D1データベース・catalog.json・ユーザー・募集・管理者設定には変更を加えません。
DBマイグレーションは不要です。

衣装データを更新する場合は3グループのテンプレートを同時に変換してください。
```sh
node tools/convert-my-ideals.mjs equal-love.json not-equal-me.json nearly-equal-joy.json
```
従来のcatalog.jsonと新しいハッシュ入りphoto-sources.jsonが同時生成されます。
