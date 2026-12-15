# 業種AI（InvoiceAI）Phase 2 开发与验收说明

本文档记录 Phase 2 的实现范围、数据模型、导出格式、匿名元数据接口和验收方式。

## 功能范围

- 多客户工作区：客户名、行业、会计软件、默认导出格式；客户之间的批次、文件、
  模板、修正履历在界面上隔离。
- freee / Money Forward 导入 CSV：按常见仕訳/取引模板输出，文件为 UTF-8 BOM。
- 发票注册号校验：`T` + 13 位数字格式校验，界面提示以国税厅公开信息为准。
- 电子账簿保存法対応パック：明细 CSV、汇总 CSV、PDF 摘要、读取/检索说明、
  免责声明、SHA-256 完整性清单，打包为 ZIP 下载。
- 匿名改进元数据：默认关闭；开启后仅发送版式指纹、修正字段名、格式变化类型和
  行业标签，不包含文件内容、金额、日期、发行方名称或 OCR 文本。

## 数据模型

`SCHEMA_VERSION` 保持 localStorage 版本键，旧数据自动迁移到默认客户：

- `InvoiceClient`：`id`、`name`、`industry`、`accountingSoftware`、
  `defaultExportFormat`、`createdAt`、`updatedAt`
- `InvoiceBatch`：`id`、`name`、`clientId`、`status`、`createdAt`、
  `updatedAt`、`itemIds`
- `InvoiceItem`：增加 `clientId`，与 `batchId` 一起用于隔离
- `InvoiceTemplate`：增加 `clientId`，模板匹配只在本客户模板中执行
- `CorrectionLogEntry`：增加 `clientId`

本地存储键：

- `ft-invoice-clients-v1`
- `ft-invoice-batches-v1`
- `ft-invoice-items-v1`
- `ft-invoice-templates-v1`
- `ft-invoice-corrections-v1`
- `ft-invoice-metadata-consent`
- `ft-invoice-metadata-queue-v1`
- `ft-invoice-metadata-sent-v1`
- `ft-invoice-install-id`

## CSV 导出模板

### freee 用 CSV

表头：

```text
収支区分,取引日,決済日,取引先,勘定科目,税区分,金額,税額,備考,品目,部門,メモタグ
```

当前示例行为 `収入 / 売上高 / 10%`，金额按税抜输出。导入前请在 freee 中确认
科目、税区分和当前模板列顺序。

### Money Forward 用 CSV

表头：

```text
取引No,取引日,借方勘定科目,借方補助科目,借方金額(円),貸方勘定科目,貸方補助科目,貸方金額(円),摘要
```

当前示例行为 `売掛金（領収書は現金）/ 売上高`，借贷金额一致并按含税输出。
导入后请在 Money Forward 中确认科目与税区分。

两种模板都可能随软件版本变化，因此界面和 README 均提示“导入前必须测试”。

## 电子账簿保存法対応パック

ZIP 内容：

- `detail.csv`：明细
- `summary-by-issuer.csv`：发行方别汇总
- `summary-by-month.csv`：月份别汇总
- `summary.pdf`：Canvas 生成的日语摘要 PDF
- `readme.txt`：读取、检索、保存年限说明
- `disclaimer.txt`：免责声明
- `SHA256SUMS.txt`：`sha256sum -c` 可用的完整性清单
- `documents/README.txt`：提示将原始 PDF/图片放入该目录

PDF 不包含 OCR 文本或原文件内容，只显示整理后的字段摘要。

## 原票补录与审计证据完整性

会計ボード支持在 OCR 处理完成后，为缺少原票的既有账目补录 PDF 或图片：

- 补录只写入原票及文件元数据，不重新 OCR，也不覆盖既有字段、置信度、OCR 文本或确认状态。
- 浏览器对原票字节计算 SHA-256，并把结果写入 `sourceFileHash` 和 v4 审计事件；操作类型固定为
  `attach-source`，不会与内容修改混用。
- v4 审计内容摘要排除预览 URL、文件大小和 MIME 类型，避免刷新页面产生虚假变更；原票 SHA-256
  仍参与内容摘要和事件哈希，因此替换原票会形成新的链式事件。
- v1〜v3 历史事件继续按原算法验证。旧版若把运行时预览信息计入内容摘要，加载时会建立一次性
  `auditBaseline`，不重写旧事件；后续真实内容变化再追加 v4 事件。
- 审计证据 ZIP 会收録可取得的原票、`documents-index.csv`、`manifest.json` 和 `SHA256SUMS.txt`，
  并列出原票缺失数量。E2E 通过真实文件输入覆盖文件校验、SHA-256、IndexedDB 持久化、
  `attach-source` 事件和 ZIP 收录。

这些机制用于辅助确认端末内数据与文件是否一致，不提供权威时间戳、第三方身份认证、JIIMA 认证，
也不能单独证明原始文件来源、交易真实性或税务处理正确性。`auditBaseline` 是为兼容旧数据保存在
端末内的迁移信息，不是第三方签名。浏览器站点数据被清除、设备损坏或存储被系统回收时，原票仍可能丢失，
因此应定期导出加密备份或审计证据包。

## 匿名元数据 API

前端在用户显式开启共享后，把只含版式特征和字段名的记录放入队列并 POST 到
`/api/metadata`。未配置服务端时接口返回 `{ ok: true, disabled: true }`，应用
不会报错。用户关闭开关后停止收集；点击“删除已共享数据”会清空本地队列并调用
`DELETE /api/metadata?installId=...`。删除请求还必须携带
`X-Metadata-Delete-Token`，该令牌由浏览器首次共享时生成，服务端仅保存其
SHA-256 哈希，因此知道安装 ID 也无法删除其他安装的记录。

环境变量：

```env
METADATA_ENABLED=1
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=service_role_key
SUPABASE_METADATA_TABLE=invoice_metadata
```

建议的 Supabase 表结构：

```sql
create table public.invoice_metadata (
  id text primary key,
  schema_version integer not null default 1,
  app_version text,
  install_id text not null,
  delete_token_hash text not null,
  created_at timestamptz not null default now(),
  fingerprint jsonb not null,
  correction_fields jsonb not null default '[]'::jsonb,
  format_changes jsonb not null default '[]'::jsonb,
  industry text
);
create index invoice_metadata_install_id_idx on public.invoice_metadata (install_id);
create index invoice_metadata_delete_token_idx on public.invoice_metadata (delete_token_hash);
```

已有表需要补充删除令牌哈希列：

```sql
alter table public.invoice_metadata
  add column if not exists delete_token_hash text not null default '';
create index if not exists invoice_metadata_delete_token_idx
  on public.invoice_metadata (delete_token_hash);
```

`default ''` 仅用于兼容迁移前的历史记录；这些旧记录无法从客户端删除，需要
管理员按 `install_id` 单独处理。迁移后新建的记录都会保存有效的令牌哈希。

服务端会拒绝任何包含未允许字段的 payload；允许字段只有：
`id`、`schemaVersion`、`appVersion`、`installId`、`createdAt`、
`deleteToken`、`fingerprint`、`correctionFields`、`formatChanges`、`industry`。

## 测试

`npm test` 使用 Node 内置 test runner，覆盖：

- 发票注册号格式校验（含全角归一化）
- 税抜/税込金额计算
- CSV 转义与 CRLF
- freee / Money Forward 表头与借贷平衡
- 匿名元数据清洗：拒绝 issuer/amount 等业务字段

## 验收对照

- 可以创建和管理 3 个以上客户，且各客户的批次、文件、模板、修正履历互不显示。
- 可以导出 freee / Money Forward 两个导入 CSV 模板，界面提示导入前测试。
- 电子账簿保存法対応パック包含完整性清单和免责声明。
- 匿名元数据默认关闭，开启后 payload 不含业务内容。

## 日本本土化与合规页面

应用外壳（侧边栏、首页、定价、License、工具卡片）已切换为日语，视觉采用
蓝/朱红、细边框、低圆角、Yu Gothic UI / Hiragino / Noto Sans JP 的日式设计。
`/#/legal` 提供日语/中文/英语三种语言的：

- 隐私政策（含 PIPA、GDPR、CCPA/CPRA、匿名元数据、Cloud AI 默认关闭）
- 服务条款
- 退款政策
- 特定商取引法に基づく表記（事业者信息为模板，上线前必须替换）
- 免责声明（OCR 误识别、注册号形式校验、电子账簿保存法、会计软件导入）

特定商取引法页面中的事业者名、所在地、电话、邮箱目前是占位符。公开前请在
环境变量中设置 `VITE_BUSINESS_NAME`、`VITE_BUSINESS_ADDRESS`、
`VITE_BUSINESS_PHONE`，或直接在 `src/components/LegalPage.tsx` 中替换。

## 本地存储与全局 i18n（2026-08-11 自动完善）

- 批量处理“暂停/再開”已修复：`togglePause` 现在会正确切换暂停与恢复状态。
- `server.cjs` 的 License 分流已补齐 `invoice_pro / invoice_tokens`，与
  Vercel/Netlify/Vite dev 保持一致。
- 業種AI 数据迁移到 IndexedDB（库 `ft-invoice-ai`，store `kv`），首次加载时
  自动从旧 localStorage 迁移；IndexedDB 不可用时回退 localStorage。
  迁移函数在 `src/lib/invoice/localDbAsync.ts`。
- 全局 i18n 框架位于 `src/lib/i18n.ts`，Provider 在
  `src/components/AppLocaleProvider.tsx`，hook 在
  `src/components/useAppLocale.ts`。语言选择会持久化到 `ft-app-locale`，
  并同步到業種AI 工作区与法律页面。

## P1 功能增量（2026-08-11 自动完善）

- kintone CSV：`invoiceKintoneCsv` 输出“字段名 / 数据类型 / 明细”三行结构，
  导入前需在 kintone 中确认字段编码与类型。
- 模板复制：`TemplatePanel` 为每个模板提供目标客户下拉，复制时生成新 ID 并归属
  目标客户。
- 多客户权益：免费与 `invoice_tokens` 用户只能保留 1 个客户；`invoice_pro`、
  Pro 试用或通用 Pro 解锁多客户。
- 全数据清除：`clearInvoiceDatabase()` 清空 IndexedDB `kv` store，同时移除
  localStorage 中的業種AI 数据键，然后刷新页面重建默认客户。
- 国税厅 CSV 照合：`src/lib/invoice/registrationLookup.ts` 提供
  `parseRegistrationList` 与 `matchRegistrationNumbers`，纯本地解析，不发送文件。
