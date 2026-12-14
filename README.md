# TCCM

[流帖（nagarecho）v1.13](https://github.com/marionette1994/nagarecho) をベースにした、PC ブラウザ向けの単一 HTML タスクシュート時間記録アプリです。外部 CDN・外部 JS/CSS に一切依存せず、`file://`・ローカルサーバー・GitHub Pages のいずれでもオフラインで完結して動作します。

## 主な特徴

- **レスポンシブ 2 カラムレイアウト**
  - **広い幅（`>= 900px`）**：左カラムに選択日のタスクリスト（実行中バー・セクション別一覧・並べ替え等）を常時表示し、右カラムで「やること」「他アプリ取込」「ルーチン」「ふりかえり」「設定」を独立スクロールで操作できます。
  - **狭い幅（`< 900px`）**：従来の 1 カラム＋下部ナビ＋ FAB（`＋`）へ自動切替。PC 画面端に細く常駐させる運用にも対応します。
  - **キーボード操作**：モーダルは PC 幅では画面中央ダイアログで表示され、`Esc` で閉じる、`N` キーでタスク追加モーダルを開けます（入力欄フォーカス外）。
- **ローカル JSON ファイル自動同期（File System Access API + IndexedDB）**
  - PC 上の任意の JSON ファイル（OneDrive / Google Drive / Dropbox 同期フォルダ等）と連携し、変更のたびに自動上書き保存（約 800ms デバウンス）できます。
  - ページ再読込後に書き込み権限の再確認が必要な場合は、ヘッダーと設定画面に「同期を再開（クリックで許可）」ボタンが表示されます。
  - File System Access API 非対応ブラウザでは、通常のバックアップ JSON ダウンロード／読み込みに自動でフォールバックします。
- **カレンダー（`.ics`）予定取込・Markdown / CSV 書き出し**
  - `.ics`（iCalendar）ファイルから表示中の日付の予定をプレビュー付きで取り込めます。
  - Obsidian デイリーノート向けの Markdown コピー／`.md` 保存／共有、および全記録の CSV 出力に対応しています。
- **他アプリ JSON 取込（`tccm-import` v1）**
  - 他のツールや自作アプリが出力した JSON を、重複防止つきでタスク・実績・やること・ルーチンへ取り込めます。

---

## PC での使い方

1. `index.html` を Chrome / Edge 等のブラウザで開く（またはローカル HTTP サーバー／GitHub Pages で配信して開く）だけで使い始められます。
2. 日常のデータは自動的にブラウザ内 `localStorage`（キー：`tccm.v1`）へ保存されます。
3. **ローカル JSON 自動同期を設定する場合**（Chrome / Edge 推奨）：
   - 「設定」→「ローカル JSON 自動同期」から **「新規ファイルを作成して同期連携」**（既定名 `TCCM_backup.json`）または **「既存の JSON ファイルと同期連携」** を選択します。
   - 既存ファイル連携時は「ファイルを読み込んで復元」か「現在のデータで上書き」かを選べます。
   - 連携後は変更時に自動で上書き保存されます。ブラウザ再起動後にヘッダーへ「⚠ 同期を再開」が表示されたら、1 クリックで権限を再開できます。

---

## 流帖（nagarecho v1.13）とのデータ互換性

- データ構造（`days`, `routines`, `projects`, `modes`, `inbox`, `runs`, `settings`）は流帖 v1.13 と完全互換です。
- 流帖からエクスポートした `流帖_backup.json` を TCCM の「設定」→「復元（JSON）」からそのまま読み込めます。
- TCCM で追加される取込履歴（`importLog`）や取込元メタ情報（`extApp`, `extKey`）があっても、流帖形式との相互運用を壊しません。

---

## 他アプリ連携 JSON 仕様（`tccm-import` v1）

「他アプリ取込」タブでは、以下の 3 通りの方法で外部アプリの JSON を取り込めます。いずれの場合も **取込前プレビュー** を確認してから確定できます。

1. **連携 JSON ファイル登録（File System Access API）**：他アプリが出力する JSON ファイルを登録し、「再読込」ボタンで最新差分を取り込む。
2. **ファイル選択 / ドラッグ＆ドロップ**（複数ファイル対応）。
3. **JSON テキスト貼り付け**。

### 標準ルートスキーマ

```json
{
  "format": "tccm-import",
  "version": 1,
  "app": "my-other-app",
  "exportedAt": "2026-12-14T09:00:00+09:00",
  "items": [
    {
      "externalId": "unique-id-001",
      "target": "task",
      "date": "2026-12-14",
      "name": "タスク名",
      "est": 25,
      "project": "プロジェクト名",
      "mode": "集中",
      "section": "午前",
      "start": "09:00",
      "end": "09:25",
      "note": "メモ"
    }
  ]
}
```

標準形式のほか、以下の簡易形式も自動認識します：
- ルートが配列：`[ { ... }, ... ]`
- `{ "tasks": [...] }` / `{ "inbox": [...] }` / `{ "routines": [...] }`
- 流帖 / TCCM のバックアップ形式：`{ "days": { "YYYY-MM-DD": { "tasks": [...] } }, "inbox": [...], "routines": [...] }`

### アイテムフィールド一覧

| フィールド | 型 | 必須 | 説明 |
|---|---|---|---|
| `name` | string | 必須 | タスク名（`title` / `task` も可） |
| `target` | string | 任意 | 取込先：`"task"`（既定・`"today"` も同義）、`"inbox"`（やること）、`"routine"`（ルーチン） |
| `externalId` | string | 任意 | アプリ内の一意 ID。指定すると `app:externalId` で重複判定（冪等インポート）されます |
| `date` | string | 任意 | `YYYY-MM-DD` 形式の日付（`target: "task"` 時。省略時は表示中の日付） |
| `est` | number | 任意 | 見積時間（分）。省略時は `start`/`end` から算出、それも無ければ 15 分 |
| `project` | string | 任意 | プロジェクト名。既存に同名があれば紐づけ、無ければ自動で新規作成（`projectId` も可） |
| `mode` | string | 任意 | モード名。既存に同名があれば紐づけ（`modeId` も可） |
| `section` | string | 任意 | セクション名。省略時は `start` 時刻のセクション、無ければ先頭セクション（`sectionId` も可） |
| `start` | string \| number | 任意 | 開始時刻（`"HH:MM"`、ISO 日時文字列、ミリ秒/秒タイムスタンプ） |
| `end` | string \| number | 任意 | 終了時刻。`start` と `end` の両方があると **完了実績タスク** として取り込まれます |
| `note` | string | 任意 | メモ |
| `keep` | boolean | 任意 | `target: "inbox"` 時、開始してもリストに残すか（既定 `false`） |
| `type` | string | 任意 | `target: "routine"` 時の繰り返し種別：`"daily"`（既定）/ `"weekdays"` / `"weekly"` |
| `days` | number[] | 任意 | `type: "weekly"` 時の曜日配列（`0`=日 〜 `6`=土） |
| `active` | boolean | 任意 | `target: "routine"` 時の有効フラグ（既定 `true`） |

### 重複防止（冪等インポート）

- 各アイテムには一意キー `extKey`（`externalId` 指定時は `${app}:${externalId}`、省略時は `${app}:${target}:${date}:${name}:${start}`）が付与され、取込履歴（`importLog`）および各アイテムに保存されます。
- 再取込時はプレビュー画面で以下のいずれかを選べます：
  - **新規のみ追加（重複はスキップ）**（既定）
  - **重複項目を上書き更新**

サンプルファイルは [`examples/sample-import.json`](examples/sample-import.json) を参照してください。
