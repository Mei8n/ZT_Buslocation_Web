# 概念データモデル

## 1. 共通方針

実装技術に依存しない概念モデルを示す。主キーは不変の内部 ID とし、業務コードを主キーにしない。

- 日時基準は `Asia/Tokyo`。暦日時と運行日を分離する。
- 原則として物理削除せず、`is_active`、`archived_at` 等で無効化・アーカイブする。
- 主要エンティティは作成・更新日時と作成・更新者を持つ。
- 不明値は仮値や空文字で埋めず、nullable 項目や状態で明示する。
- 操作履歴は業務データと分離し、追記型とする。

## 2. 関係の概要

```text
User 1 ── * Submission * ── 1 OperationFragment
  ├── * Session
  └── * AuditLog

ServiceCalendar 1 ── * CalendarRule
ServiceCalendar 1 ── * Trip
Route 1 ── * RoutePoint
Route 1 ── * Trip
Trip 1 ── * TripStop * ── 1 Stop

Vehicle 1 ── * VehicleOperation 1 ── * OperationElement
OperationElement * ── 0..1 Trip
OperationElement * ── 0..1 OperationFragment
OperationFragment * ── * FragmentRelation
```

## 3. 認証

### User

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id` | Yes | 内部 ID |
| `login_id` | Yes | 管理者発行の一意な ID |
| `password_hash` | Yes | パスワードハッシュ |
| `role` | Yes | `ADMIN` / `MEMBER` |
| `display_name` | Yes | 表示名 |
| `is_active` | Yes | ログイン可否 |
| `must_change_password` | Yes | 初回ログイン等でのパスワード変更要否 |
| `created_at`, `updated_at` | Yes | 作成・更新日時 |
| `last_login_at` | No | 最終ログイン日時 |

`login_id` は正規化後に一意とし、平文パスワードは保存しない。

### Session

`id`、`user_id`、`token_hash`、`expires_at`、`created_at`、`last_used_at`、`revoked_at` を持つ。セッショントークン自体は保存せずハッシュのみを保持し、失効時は物理削除せず `revoked_at` を記録する。User の物理削除を前提としたカスケード削除は行わない。

## 4. 停留所・経路

### Stop

`id`、`name`、`latitude`（-90～90）、`longitude`（-180～180）、`is_active`、`archived_at` を持つ。

### Route

`id`、`name`、`version`、`is_active`、`archived_at` を持つ。形状を直接上書きせず、既存の便が参照する版を維持する。

### RoutePoint

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id`, `route_id` | Yes | ID と所属経路 |
| `sequence` | Yes | 経路内の順序 |
| `latitude`, `longitude` | Yes | 座標 |
| `stop_id` | No | 対応する停留所 |
| `point_kind` | Yes | `STOP` / `WAYPOINT` / `SHAPE` |

`(route_id, sequence)` は一意。`STOP` の場合は原則 `stop_id` を必須とする。

## 5. ダイヤ

### ServiceCalendar

`id`、`name`、`service_class`（`WEEKDAY` / `SATURDAY` / `SUNDAY_HOLIDAY`）、`valid_from`、`valid_to`、有効・アーカイブ状態を持つ。

### CalendarRule

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id` | Yes | 内部 ID |
| `calendar_id` | No | 適用ダイヤ。運休時は空を許容 |
| `rule_type` | Yes | 通常区分または `SPECIAL_DATE` |
| `service_date` | No | 特別日の運行日 |
| `is_suspended` | Yes | 運休日か |
| `priority` | Yes | 競合時の優先順位 |
| `description`, `is_active` | No / Yes | 根拠と有効状態 |

特別日を通常規則より優先し、競合時の結果を一意にする。祝日データの版または根拠も追跡可能にする。

## 6. 便

### Trip

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id`, `trip_code` | Yes | ID とダイヤ内識別子 |
| `calendar_id`, `route_id` | Yes | ダイヤと経路 |
| `origin_stop_id`, `destination_stop_id` | Yes | 始点・終点 |
| `start_service_seconds`, `end_service_seconds` | Yes | 運行日 00:00 からの秒数 |
| `is_active`, `archived_at` | Yes / No | 状態 |

`service_seconds` は 24 時間超を許容する。翌日 01:15 は `25:15` 相当として元の運行日を維持できる。

### TripStop

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id`, `trip_id`, `stop_id` | Yes | ID、便、停留所 |
| `sequence`, `route_point_id` | Yes | 通過順と経路上の点 |
| `arrival_service_seconds` | No | 到着時刻 |
| `departure_service_seconds` | No | 出発時刻 |
| `time_status` | Yes | `KNOWN` / `UNKNOWN` |

- `(trip_id, sequence)` は一意。
- 始点の出発、終点の到着は必須。経由停留所は時刻不明を許容する。
- 既知時刻は進行順に減少しない。
- `route_point_id` は便の経路に属し、停留所順と整合する。
- 経由点は `RoutePoint` として保持する。

## 7. 車両・画像

### Vehicle

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id` | Yes | 内部 ID |
| `fleet_number` | No | 社番 |
| `registration_number` | No | 表示用ナンバー |
| `registration_number_normalized` | No | 検索用正規化値 |
| `registration_last4` | No | ナンバー下 4 桁 |
| `model_code`, `model_name` | No | 型式、車種名 |
| `notes`, `icon_asset_id` | No | 備考、正面画像 |
| `is_active`, `archived_at` | Yes / No | 状態 |

社番またはナンバーを必須とする。社番は有効データ内で一意とし、下 4 桁は形式検証する。

### MediaAsset

`id`、`storage_key`、`content_type`、`size_bytes`、`checksum`、`width`、`height`、有効・アーカイブ状態を持つ。画像の形式、サイズ、内容を検証する。

## 8. 車両運用と断片

### VehicleOperation

一つの運行日における同一車両の運用。`id`、`service_date`、nullable な `vehicle_id`、`status`（`DRAFT` / `CONFIRMED` / `ARCHIVED`）、有効・アーカイブ状態を持つ。

### OperationElement

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id`, `operation_id`, `sequence` | Yes | ID、運用、順序 |
| `element_type` | Yes | `SERVICE` / `DEADHEAD` / `PULL_OUT` / `PULL_IN` / `WAIT` / `UNKNOWN` |
| `trip_id`, `route_id` | No | 便と経路 |
| `origin_stop_id`, `destination_stop_id` | No | 判明している始終点 |
| `start_service_seconds`, `end_service_seconds` | No | 運行日基準時刻 |
| `fragment_id`, `confidence`, `notes` | No | 根拠、確度、備考 |
| `is_active`, `archived_at` | Yes / No | 状態 |

`(operation_id, sequence)` は有効データ内で一意。既知の終了時刻は開始以降とし、同一車両の重複は矛盾として検出する。

### OperationFragment

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id` | Yes | 内部 ID |
| `service_date`, `vehicle_id` | No | 判明・推定している運行日と車両 |
| `element_type`, `trip_id`, `route_id` | No | 判明している運用情報 |
| `start_service_seconds`, `end_service_seconds` | No | 判明している時刻 |
| `raw_notes` | No | 調査内容 |
| `status` | Yes | `DRAFT` / `LINKED` / `SUPERSEDED` / `ARCHIVED` |
| `source_type` | Yes | `ADMIN_ENTRY` / `MEMBER_SUBMISSION` / `OTHER` |
| `created_by`, `created_at` | Yes | 登録者・日時 |

### FragmentRelation

`from_fragment_id`、`to_fragment_id`、`relation_type`（`CONNECTS_TO` / `SPLIT_INTO` / `MERGED_INTO` / `SUPERSEDES`）、`reason`、操作者・日時を持つ。元断片は削除せず、循環を防ぎ、接続・分割・統合をトランザクション処理する。

## 9. 投稿・承認

### Submission

| 属性 | 必須 | 説明 |
|---|---:|---|
| `id`, `submitted_by`, `submitted_at` | Yes | ID、投稿者・日時 |
| `source_context` | No | 検証済みの地図上の文脈 |
| `fragment_id` | Yes | 投稿内容の運用断片 |
| `status` | Yes | `PENDING` / `APPROVED` / `REJECTED` |
| `reviewed_by`, `reviewed_at` | No | 確認者・日時 |
| `review_comment` | No | 判断理由 |
| `approved_target_type`, `approved_target_id` | No | 正式データ反映先 |
| `version` | Yes | 排他制御用の版 |

```text
PENDING ── approve ──> APPROVED
   └────── reject ───> REJECTED
```

- `MEMBER` 投稿は `PENDING` で開始し、承認・却下は `ADMIN` のみ行う。
- 確認済み状態では確認者・日時を必須とする。
- 承認と正式データ反映を一トランザクションで行い、二重反映を防ぐ。

## 10. 操作履歴

### AuditLog

今回の認証基盤では `id`、`created_at`、nullable な `user_id`、`action`、`entity_type`、nullable な `entity_id`、秘密情報を除外した nullable な `before_data` / `after_data` を実装する。将来の業務機能実装時に `reason`、`request_id` 等の拡張を検討する。

- 通常の更新処理から変更・削除できない追記型とする。
- パスワードハッシュ、トークン、Cookie 等を含めない。
- 接続・分割・統合は同一 `request_id` 等で一連の変更を追跡する。

## 11. 推定位置（導出データ）

推定位置は実測値として永続化せず、次から算出する。

1. `Asia/Tokyo` の現在日時から対象運行日を決める。
2. `CalendarRule` から適用する `ServiceCalendar` を決める。
3. `VehicleOperation` から現在時刻に該当する `OperationElement` を選ぶ。
4. `TripStop` の前後の既知時刻、または要素の開始・終了時刻から経過割合を求める。
5. 対応する `RoutePoint` 間のポリライン距離に沿って補間する。

結果には車両、算出時刻、運行日、経路と版、根拠の運用要素、推定可否を含める。推定不能時は理由を返し、架空の座標を生成しない。

## 12. インデックス候補

- `User.login_id` に一意制約。
- 車両の社番、正規化ナンバー、ナンバー下 4 桁に検索用インデックス。
- `Trip(calendar_id, start_service_seconds, end_service_seconds)`。
- `VehicleOperation(service_date, vehicle_id)`。
- `OperationElement(operation_id, sequence)` と時刻範囲。
- `Submission(status, submitted_at)`。
- `AuditLog(target_type, target_id, occurred_at)`。
- 論理削除済みレコードを考慮した一意制約を採用する。
