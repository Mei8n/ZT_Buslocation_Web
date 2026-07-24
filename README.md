# ZT Bus Location Web

時刻表と車両運用情報から、バスの推定位置を地図上に表示する Web サービスです。GPS は使用せず、現在時刻と登録済みの経路ポリラインから位置を推定します。

## 現在の状態

Next.js の仮トップページと、PostgreSQL・Prisma ORM 6 による認証用データベース基盤を実装済みです。ログイン画面、ログイン API、地図および運行関連機能はまだ実装していません。

## 主な機能要件

- 管理者発行の ID とパスワードによるログイン
- `ADMIN` / `MEMBER` のロール別アクセス制御
- 時刻表に基づく推定車両位置の地図表示
- 平日・土曜・日祝、祝日・特別日、深夜便の運行日判定
- 営業便・回送・出庫・入庫・待機・不明区間を含む車両運用管理
- 断片的な運用調査データの登録、接続、分割、統合
- 地図画面からの運用情報投稿と管理者承認
- 社番またはナンバー下 4 桁による車両検索
- データの無効化・アーカイブと操作履歴

すべての日時処理では `Asia/Tokyo` を使用します。

## ドキュメント

- [要件定義](docs/REQUIREMENTS.md)
- [概念データモデル](docs/DATA_MODEL.md)
- [開発エージェント向け規則](AGENTS.md)

## ローカルデータベース

1. `.env.example` を `.env` にコピーし、開発環境専用の値を設定します。
2. `docker compose up -d` で PostgreSQL を起動します。
3. `npm run db:generate` で Prisma Client を生成します。
4. `npm run db:migrate` でマイグレーションを適用します。
5. `INITIAL_ADMIN_ID` と `INITIAL_ADMIN_PASSWORD` を設定した上で `npm run db:seed` を実行します。

初期管理者のパスワードは Argon2id でハッシュ化され、初回ログイン時の変更が必要な状態で保存されます。seed は同じログイン ID が存在する場合には何も変更しません。秘密情報を含む `.env` と `.env.local` は Git 管理対象外です。

### データベース用コマンド

- `npm run db:generate`: Prisma Client の生成
- `npm run db:migrate`: 開発用マイグレーションの作成・適用
- `npm run db:seed`: 初期管理者の作成
- `npm run db:studio`: Prisma Studio の起動

## 開発を始める前に

開発時は `AGENTS.md` の型安全、入力検証、認証・認可、テスト、秘密情報管理の規則に従ってください。
