# 書類AI（InvoiceAI）

面向日本中小企业和税理士的请求书/领收书数据化与文件格式转换工具。所有转换都在
浏览器端完成，文件不会离开设备。产品提供免费额度、7 天 Pro 试用、Pro 工具每日
转换上限与请求书 AI 每月免费额度、托管式结账页面，以及通过 Creem License Key
激活的付费访问。

## Features

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the repository map,
server-side request flow, platform adapters, and migration checklist.

### 書類AI（InvoiceAI）- Phase 2

`/#/invoice` 是面向日本中小企业和税理士的请求书/领收书垂直工作区：

- 日语锁定界面（i18n 字典保留 en/zh，未来恢复多语言前应用固定日语）
- PDF / JPEG / PNG / WebP / BMP 本地上传，支持拖拽、粘贴和批量处理
- Tesseract.js 本地 OCR（`jpn`/`eng`/`chi_sim`/`jpn_vert`，按需加载，默认仅日语）
- 请求书/领收书字段提取、置信度高亮、人工确认界面
- 版式模板保存与自动匹配，模板按客户隔离
- 多客户工作区：客户名、行业、会计软件、默认导出格式，数据按客户隔离
- Excel / CSV（UTF-8 BOM）/ freee CSV / Money Forward CSV 导出
- 发票注册号格式校验（`T` + 13 位数字），并提示以国税厅公开信息为准
- 电子账簿保存法対応パック：CSV + PDF 摘要 + 读取/检索说明 + SHA-256 完整性清单 + 免责声明
- 匿名改进元数据共享，默认关闭，仅发送版式特征与修正字段名，不包含业务内容
- 免费额度每月 5 次成功处理；InvoiceAI Pro / 50 次包通过 Creem License Key 解锁
- 上传按套餐限制：免费 20MB / 付费 200MB，单批上限 50 / 200 件
- 免责声明与“文件不出设备”提示
- 漏斗埋点：文件选择、转换成功/失败、模板保存、导出、checkout、license 激活
  均在本地记录；配置 `VITE_ANALYTICS_ENABLED` 与 `VITE_ANALYTICS_ENDPOINT`
  后才会上报，默认不上传。
- 图片内存保护：单张图片上限 10000×10000px / 4000 万像素，批量处理前估算
  解码内存，超过 1.5GB 时给出日语提示并停止，避免浏览器崩溃。
- 日语 SEO 长尾页：新增「請求書 OCR 無料」「領収書 スキャン freee CSV」，
  含 FAQ/HowTo schema，并同步到 sitemap。
- 模板匹配失败原因：请求书 AI 会显示“纸张尺寸不同 / 页数不同 / 布局差异 /
  匹配率过低 / 无模板”等日语原因和最近匹配率。
- SEO 批量生成器 `scripts/generate-seo.mjs`：可继续批量产出日语长尾落地页并
  自动重建 sitemap；OCR 构建只保留 LSTM wasm 变体，首载仍约 5.8MB。
- OCR worker 复用：同一浏览器会话内第二次 OCR 不再重建 worker、不重复下载
  OCR 资源，`npm run ocr-audit` 会自动验证复用后零新增下载。
- Pro 批量扩展：OCR、PDF 透かし、PDF 表抽出、PDF 暗号化/解除支持多文件批量
  处理，Pro/试用/点数包用户可一键 ZIP 下载全部结果。
- 安全审计修复：HTML 预览前会清理 `style` 中的 `url()`/`@import`/
  `expression()` 等危险 CSS；Creem 默认实例名已改为 `shorui-ai-web`。
- 请求书 AI 付费工作流：新增「月次集計レポート」（按月份/发行方/类型汇总并
  导出 CSV，Pro/InvoiceAI Pro 可用）和「仕訳プレビュー」（导入会计软件前确认
  借方/贷方/金额）。
- 日本客户向界面：首页新增「最近使用したツール」快捷入口；目录行悬停强调、
  推荐套餐顶部强调线、定价状态胶囊、按钮 42px 触控高度等高级感细节。
- 请求书・领收书作成模块：新增「作成」页面，可编辑发行方、客户、日期、
  明细分项并实时预览，草稿自动保存在本机，PDF 导出为 Pro/InvoiceAI Pro 能力。
- 作成模块升级为多草稿工作区：支持新建/重命名/复制/删除多份请求书，明细行
  可上移/下移/复制，支持 CSV 导入明细分项和 CSV 导出（与 PDF 同为付费能力）。
- 安全加固：依赖审计 0 漏洞；草稿数量/明细分行/CSV 导入均设上限，下载文件名
  已过滤路径字符，HTML 输出转义覆盖单引号。
- 2026-08-16/17 设计系统升级（design-v2）：`src/design-v2.css` 为当前生效设计系统
  （加载顺序 japan.css → design.css → design-v2.css），暖白背景、浅绿 accent
  （#8ab98f / 深绿 #42614b）、CTA 与印章橙红（#ca3202）、8px 圆角、14.5px 正文、
  tabular-nums 数字、palt 字距优化，浅色为主；首页、定价页、PDF 合并工具与全局
  组件（Toast、反馈弹窗、文件拖拽、命令面板、请求书工作区面板、i18n）同步打磨。
- 创建器 CSV 与资料字段（2026-08-17）：单草稿 CSV 导出、全草稿合并 CSV 导出、
  CSV 示例文件下载；新增支付期限（支払期限）选项与公司资料字段（发行方、注册号、
  银行/振込先等），自动保存到本机并应用到新草稿；单测扩至 40 项。
- 取引台帳・重複検知・テンプレート記憶（2026-08-17 护城河批次）：新增「取引台帳」
  面板，可按月份/状态筛选并导出台账 CSV；同一发行方+番号或同额+同月自动标记
  「重複の可能性」；保存版式模板时记录稳定字段（发行方、支付方式、振込先、注册号、
  備考、品目），下次匹配同一版式自动填入并标为高置信度，实现端内“越用越准”；
  并入第二批评测，当前单测合计 45 项。
- 支払状況・発行元マスタ・精度ダッシュボード（2026-08-17 第二批）：取引台帳新增
  入金済み/未入金切换、未入金筛选与未入金残高；确认文书时自动学习发行方的支付方式、
  振込先、注册号等稳定字段，下次 OCR 或手动修改发行方时自动填入；台账显示平均置信度
  与低置信度件数并随 CSV 导出；并入后续批次，当前单测合计 48 项。
- 勘定科目・回収予定・一括補完（2026-08-18 第三批）：文书新增「勘定科目」字段，
  随发行方一起学习并在 freee 导入 CSV 中直接使用；取引台帳按月份×发行方汇总未入金
  单据形成回収予定表并可导出 CSV；合规面板可一键把发行方档案批量应用到本客户全部
  待确认/已确认单据；单测扩至 46 项。
- 帳票四类型与转换（2026-08-18 第四批）：创建器支持見積書・納品書・請求書・領収書
  四种文书，可一键「変換して複製」（見積→納品→請求→領収書），预览/PDF/CSV 按类型
  显示对应标题与宛先标签；適格請求書チェック仅对請求書显示；并入后续批次，当前
  单测合计 53 项。
- 送付・入金管理（2026-08-18 第五批）：创建器每份文书可标记送付済み/入金済み并记录
  日期，工具栏显示未送付/未入金件数，全件 CSV 增加送付状況・入金状況列；复制/转换
  新文书时状态自动清空。
- OCR 务实优化（2026-08-18 第五批）：图片 OCR 前自动放大、白底化、灰度化与对比度
  拉伸（2000 万像素以内）；平均置信度过低时在确认列表和详情页提示「低画質」并建议
  用高画质图片重新上传。
- 送付状PDF・メール文面（2026-08-18 第五批）：创建器可一键生成 A4 送付状 PDF，
  并可复制日式商务邮件文面（标题+正文含文书编号/金额/期限），配合送付・入金状态
  完成「作成 → 送付 → 入金」闭环；单测扩至 51 项。
- UI/UX 优化（2026-08-18 第六批）：创建器工具栏按「文书 / 数据 / 输出」分组，
  减少按钮过载；请求书工作区在移动端显示固定底部操作栏（文件追加 / 確定・一括確認 /
  書き出し），桌面端不显示。
- 台账体验优化（2026-08-18 第七批）：台账与回収予定拆分为两个 tab；移动端台账和
  回収予定表格自动转为卡片列表（隐藏表头、字段带标签）；平均置信度按 90/75 分档
  着色（绿/黄/橙红），低置信度件数高亮。
- 无障碍基础修复（2026-08-18 第八批）：所有纯图标按钮补齐 `aria-label`
  （反馈、关闭、模板删除、发行方删除、明細行上移/下移/複製/削除等）；反馈弹窗与
  模板复制控件补充可访问名称。
- 竞争力补强（2026-08-18 第九批）：OCR 金额/日期后处理自动纠正 O/l/I 常见误读；
  新增 AES-GCM + PBKDF2 加密备份/恢复，可把全部数据加密导出到其他设备恢复，
  缓解无账号/无云同步的跨设备迁移问题；单测扩至 53 项。
- 体验与视觉优化（2026-08-19 第十批）：首页主 CTA 区分主次（請求書AI 实心、
  作成描边）；全局按钮/输入框增加 `focus-visible` 焦点环；模板与台账空状态增加
  「確認画面へ / ファイルを追加」引导按钮。
- 定价与台账优化（2026-08-19 第十一批）：定价页当前方案高亮（Pro 双卡 / 点数包 /
  免费），带「現在のプラン」徽章与描边；台账新增「列を選択」菜单，12 列可按需
  隐藏且至少保留一列，移动端菜单自动左对齐。
- 科目マスタ・A4 预览・对比度（2026-08-19 第十二批）：合规面板可新增/删除自定义
  勘定科目（按客户隔离、计入备份、上限 50 个），科目建议=内置 + 自定义 + 学习；
  创建器预览改为 A4 纸面样式（比例、白底、投影、内部滚动）；muted 文字加深到
  `#5f5f5f`，首页竖排标签透明度从 0.6 提到 0.9，单测扩至 54 项。
- 作成页排版重排（2026-08-19 第十三批）：種別/帳票変換 改为两列并排，不再各占
  整行；送付・入金管理移到明細・合計之后，流程变为「基本情報 → 明細 → 合計 →
  送付・入金 → 適格請求書チェック」；明細行操作列加宽避免按钮挤压；预览区改为
  中性工作台底色并居中显示 A4 纸面。
- 定价页体验重构（2026-08-21 批次）：套餐卡改为「3 主卡 + 2 购买方式」均衡布局，
  推荐卡（Pro 年額）居中并作为唯一实心 CTA，其余卡描边次级；年額/点数包新增
  省价胶囊（2か月分お得 / 1回あたり ¥39.6）；「今日の無料枠 残り n/n 回」与
  「7日間フルProトライアル」合并为单张状态卡（带剩余比例进度条），License 输入
  默认折叠为「ライセンスキーをお持ちの方」展开按钮；整页高度压缩约 20%
  （模块卡单行 5 卡、税理士功能双列、对比表/支付说明紧凑），字号保持 12px+
  可读下限；同步修复 `.plan-price span` 后代选择器误伤省价胶囊、旧
  `flex: 1 1 380px` 撑高 License 区、module-card 旧 span 规则等遗留问题。
- 开发体验补全（2026-08-21 批次）：新增 `AGENTS.md` 说明开发/验证流程（开发用
  `npm run dev` + HMR，4173 生产服务器服务静态 dist 需先 `npm run build` 再硬
  刷新）；`启动書類AI.cmd` 启动前自动检测 src/public/api/server 是否比 dist 新
  并重建；E2E 固定日语 locale，消除本机浏览器语言导致的 `（副本）/（コピー）`
  断言循环；PricingModal 与重排后的 PLANS 保持一致。
- 转化优化（2026-08-21 批次）：请求书 AI 免费额度从每月 3 次提升到 5 次；
  全站新增 Pro 试用横幅（试用中显示剩余天数、结束后引导查看套餐）；请求书
  工作区在从未备份且数据达到 5 件时提前显示备份引导；定价页新增 ROI 文案
  （每月可省 30 小时以上）与「端末内処理 vs クラウドOCR」隐私对比表。
- 明细行与税率（2026-08-21 批次）：OCR 采集词级坐标，新增 `extractDetailRows`
  按表格列边界提取品名/数量/単価/金額（确认页可编辑、freee CSV 按明细行
  展开导出）；新增 `extractTaxBreakdown` 识别多税率内訳（确认页提示、freee
  CSV 按税率拆分导出）；创建器新增按客户隔离的请求番号连番计数器（前缀/
  位数可配置、跨年重置、删除草稿不重复）。单测扩至 89 项。
- 精度与转化（2026-08-21 批次）：新增 `reconcileAmounts` 勾稽校验自动纠错
  （合計=小計+税、明細合計推导、税率范围内缺失项推导，修正字段置信度 95%），
  确认页明細合計与合計不一致时红色警告；确认单据自动学习版式（同版式合并
  字段位置、新版式自动入库，上限 50 个，模板列表可管理）；创建器新增全件
  PDF ZIP 打包；PWA 安装引导（beforeinstallprompt）；定价页新增「記帳代行・
  税理士事務所向け」定位与「会計ソフトの前段処理として」生态区段；新增
  `npm run ocr-accuracy` 精度评测脚本（samples/ocr 放样本 + labels.json，
  输出字段级准确率报告）。单测扩至 95 项。

Pro 工具按“成功完成一次转换”计费：打开工具不扣次数，转换成功后才扣减免费额度
或 token；7 天试用也从第一次成功的 Pro 转换开始计算。

Cloud AI Mode 属于后续阶段，默认关闭且不在 Phase 2 范围内。

### 日本本土化与合规（2026-08-11 更新）

- 默认界面为日语：侧边栏、首页、工具卡片、定价、License 管理、法律页面均使用
  日本向け文案。
- 日式视觉设计：蓝/朱红配色、细边框、低圆角、Yu Gothic UI / Hiragino / Noto Sans JP
  字体、印章式“書”标志、导航活动项朱红竖线、区块标题竖线、首页信任徽章
  （プライバシー重視 / 日本語UI / 会計ソフト連携）。
- 全面重设计（2026-08-11）：首页改为左对齐文案 + 印章数据卡的不对称布局，
  深蓝工作区头部、卡片 hover 朱红顶线、统一 8px 圆角、无负字距；桌面与移动端
  均无横向溢出。
- 第二次全面重设计（2026-08-11）：按本机已安装的设计 skill（high-end /
  minimalist / taste）统一为“墨色 + 单一朱红 accent”系统：单强调色、白色工作台
  窗口预览、柔和嵌入式阴影、8px 圆角、无渐变装饰；侧边栏与主区同底色，视觉更
  收敛。
- 完全重设计（2026-08-11）：移除侧边栏，改为顶部导航外壳；工具区从卡片网格
  改为横向可扫描列表行；请求书 AI、定价、法律页面统一沿用新外壳，移动端导航
  自动折行并横向滚动。
- 从零重设计（2026-08-11）：新建独立设计系统 `src/japan.css`，不再继承旧
  App.css 的视觉规则；首页重写为 `src/components/Home.tsx`，采用“编辑目录”
  结构：大标题 + 请求书预览卡 + 01/02/03 安心要点 + 双栏工具目录 + 升级条。
  pricing / invoice / legal 继续使用同一套新 CSS。
- 可用性与布局优化（2026-08-11）：补齐进度条、工具操作区等共享组件样式；
  移动端顶部导航折行更紧凑，首页首屏更短，目录行保证 52px 点击高度；修复后
  桌面/移动端均无横向溢出。预览截图保存为 `.ui-preview-home.png` 与
  `.ui-preview-invoice.png`。
- 配色重调（2026-08-11）：按已安装 skill 的 Soft Structuralism / 单强调色
  原则，将主色从朱红改为低饱和深森林绿，背景使用冷白灰，默认主题切换为浅色，
  更符合日本 B2B 工具的信任感。
- 可读性与排版优化（2026-08-11）：基础字号提升到 15px，正文行高 1.7，次级文字
  最小 12px；首页目录行改为 64px 高的大卡片并加大间距；表单、字段、状态徽章、
  定价、法律页字号全面上调，降低 muted 文字与背景的对比度问题。预览截图更新为
  `.ui-preview-home.png`、`.ui-preview-invoice.png`、`.ui-preview-tool.png`。
- 法律页面包含日语/中文/英语三种语言的隐私政策、服务条款、退款政策、特定商取引法
  に基づく表記、免责声明。
- 隐私政策补充日本个人信息保护法（PIPA）、匿名改进元数据（默认关闭）和 Cloud AI
  （默认关闭）条款。
- 所有法律内容为模板，正式上线前需由人工替换实际事业者信息并审核。

### 基础设施完善（2026-08-11 自动完善）

- 批量处理的“暂停/再開”已修复，可以真正恢复未完成的 OCR 队列。
- OCR 首载瘦身：默认只加载日语语言包，首次识别实测约 5.8MB；OCR 工具可选
  英语/中文，请求书 AI 默认日语识别。
- `server.cjs` 已支持 `invoice_pro / invoice_tokens` 授权分流，Node/Docker 部署时
  InvoiceAI 产品不会再被误判为普通 Pro。
- 請求書AI 的客户、批次、文件、模板和修正记录已迁移到 IndexedDB，旧
  localStorage 数据会在首次加载时自动迁移；IndexedDB 不可用时回退到
  localStorage。
- 新增全局 i18n 框架（`src/lib/i18n.ts`）和顶栏语言切换器，App 外壳、首页、
  定价、License、命令面板、法律页面和請求書AI 工作区已接入日/英/中切换。

### P1 功能增量（2026-08-11 自动完善）

- kintone 导入 CSV：在导出区新增 `kintone用CSV`，包含字段名、数据类型行和明细行。
- 模板跨客户复制：模板列表可为每个模板选择复制到其他客户。
- 税理士版多客户 gating：免费/个人包只能管理 1 个客户，InvoiceAI Pro（税理士版）
  解锁多客户工作区。
- 全局清除数据：合规面板新增“すべてのローカルデータを消去”，一键清空 IndexedDB
  和 localStorage 中的請求書AI数据。
- 国税厅登録番号 CSV 本地照合：选择国税厅公表网站下载的 CSV，在本机比对当前
  发票的注册号，显示登録済み/未登録/照合対象外，文件不出设备。

| Tool | Description |
|------|-------------|
| Word to PDF | Convert DOCX to PDF with formatting preserved |
| PDF to Word | Extract PDF text into editable DOCX |
| Word to HTML / TXT | Export Word as HTML or plain text |
| Merge PDFs | Combine multiple PDFs into one, drag to reorder |
| Split PDF | Split every page into its own PDF |
| PDF to Images | Render PDF pages as high-res PNG files |
| Images to PDF | Combine PNG, JPEG, WebP, and BMP images into one PDF |
| Image Convert | Convert between PNG, JPEG, WebP, and BMP, one by one or in batch |
| Image Compress | Reduce image file size while preserving quality, with batch mode |
| PDF Watermark | Add diagonal text watermarks to every page |
| PDF Table Extract | Extract tables from PDF into Excel |
| PDF Encrypt / Decrypt | Protect PDFs with a password or remove one |
| Web Image Extractor | Extract images from the current page or pasted HTML |
| Excel Tools | Convert between XLSX, CSV, and JSON |
| OCR Recognition | Extract text from scanned images with Tesseract |
| Document Diff | Compare two documents with added/removed highlights |

## Monetization Model

Free users get:

- 3 Pro tool conversions per day (InvoiceAI free quota is separate: 5 successful documents per month)
- Files up to 20 MB
- All basic conversion tools
- A 7-day full Pro trial starting on first use

Pro users get:

- Unlimited conversions
- Files up to 200 MB
- Advanced batch workflows and ZIP downloads
- All OCR languages
- Priority support

Plans are defined in `src/config/billing.ts`. Displayed prices are reference
prices in JPY and must match the prices configured in Creem:

- Pro Monthly: ¥980/month
- Pro Annual: ¥9,800/year
- 50 Conversion Pack: ¥1,980 one-time
- Lifetime: ¥9,800 one-time

The paywall is client-side, which is appropriate for a private, local-processing
tool. For stricter entitlement enforcement you would need to move processing or
at least the output generation to a server. The license API already validates
keys server-side against your Creem store and product IDs.

## Payment Setup

1. Create a Creem account and create products for the plans you want to sell.
   Enable License Keys for the Pro and token products. Creem supports personal
   merchant accounts, which keeps the compliance burden low for mainland-China
   developers selling to US/EU customers.
2. Copy the hosted checkout URLs into your environment. Copy `.env.example`
   to `.env`, fill every value, and keep the file out of git. `npm run dev`,
   `npm run build`, and `node server.cjs` fail fast while any required value is
   empty or still contains a placeholder.

   Also set `VITE_SITE_URL` to the real deployed origin without a trailing
   slash. It is used for canonical links, Open Graph/Twitter metadata,
   `sitemap.xml`, `robots.txt`, and the SEO landing pages under `public/seo/`.

3. Configure the server-side license API:

```bash
CREEM_API_KEY=creem_xxxxxxxxxxxxxxxx
CREEM_PRODUCT_IDS=prod_pro_1,prod_pro_2
CREEM_TOKEN_PRODUCT_IDS=prod_tokens
CREEM_API_BASE=https://api.creem.io/v1
```

`CREEM_PRODUCT_IDS` and `CREEM_TOKEN_PRODUCT_IDS` are required by the startup
check. They prevent a key from another product from activating your Pro tier.
`CREEM_TOKEN_PRODUCT_IDS` lists the product ID of your 50-conversion pack, so a
token purchase returns a `tokens` entitlement instead of unlimited Pro. Use
`CREEM_API_BASE=https://test-api.creem.io/v1` while testing.

4. Run locally:

```bash
npm install
npm run dev
```

The hosted checkout buttons open your payment links. After checkout, the buyer
receives a license key by email and activates it on the pricing page.
Set each checkout's return URL to
`https://YOUR_DOMAIN/?checkout=success`, replacing `YOUR_DOMAIN` with the real
deployed domain, so buyers land on a "Payment successful" screen that guides
them to the license key field.

Before launch, replace the built-in Terms, Privacy, and Refunds content with
your own legal text if required by your jurisdiction or payment provider. The
pages are available from the sidebar footer.

Creem account setup and the payment test checklist live in
[docs/CREEM-SETUP.md](docs/CREEM-SETUP.md) and
[docs/PAYMENT-TEST.md](docs/PAYMENT-TEST.md).

## License Activation Flow

The app stores the license key and Creem instance ID in the browser and
keeps a 24-hour offline grace period after a successful validation.

Pro keys unlock unlimited access. Token keys grant 50 Pro conversions, counted
locally and deducted each time a Pro tool is opened. Token balances are stored
on the device because processing is client-side; strict server-authoritative
quotas would require moving processing to a server.

- `POST /api/license` with `{ action: "activate", key }` creates a device
  instance and activates the key.
- `POST /api/license` with `{ action: "validate", key, instanceId }` checks the
  key when the app loads.
- `POST /api/license` with `{ action: "deactivate", key, instanceId }` releases
  the device instance when the user removes the license.

The API is implemented in `api/license.mjs` for Vercel. The Vite dev server also
exposes the same route through a local middleware so the whole flow works
without deploying.

## Deployment

### Vercel (recommended)

1. Push this repository to GitHub/GitLab.
2. Import the project in Vercel.
3. Set `CREEM_API_KEY`, `CREEM_PRODUCT_IDS`, `CREEM_TOKEN_PRODUCT_IDS`, and
   the `VITE_PAYMENT_*` and `VITE_SITE_URL` variables.
4. Deploy. Vercel builds `dist/` and runs `api/license.mjs` automatically.

### Netlify

```bash
npm run build
# Deploy the repository to Netlify.
```

`netlify.toml` builds `dist/`, serves the SPA fallback, and exposes the license
API through `netlify/functions/license.mjs`. Set the same Creem
environment variables in the Netlify dashboard.

### Node Server / VPS

```bash
npm run build
CREEM_API_KEY=... CREEM_PRODUCT_IDS=... node server.cjs
```

`server.cjs` serves `dist/` and includes the same license API.

### Docker

```bash
docker build -t formattoolkit .
docker run -p 5173:5173 \
  -e CREEM_API_KEY=... \
  -e CREEM_PRODUCT_IDS=... \
  -e CREEM_TOKEN_PRODUCT_IDS=... \
  formattoolkit
```

### Chrome Extension

```bash
npm run build
# Open chrome://extensions, enable Developer mode, and load dist/.
# public/manifest-chrome.json is the extension manifest; rename it to
# manifest.json before packaging if you want the extension-specific manifest.
```

## Development

```bash
npm run dev      # Start Vite at http://localhost:5173
npm run build    # Type-check and build dist/
npm run lint     # Run oxlint
npm test         # Run Node-based invoice unit tests
npm run test:e2e # Headless Edge E2E: template copy and multi-client gating
npm run test:e2e:tools # Headless Edge E2E: all 16 tool routes render correctly
npm run preflight # Check config, lint, build, and verify dist files/placeholders
npm run deploy -- --platform vercel   # Preflight, then deploy to Vercel
npm run deploy -- --platform netlify  # Preflight, then deploy to Netlify
```

Deploy commands use `npx` and do not require a global CLI install. Pass
`--token=YOUR_TOKEN` for non-interactive Vercel/Netlify deploys.

Every tool is deep-linkable: `/#/tool/merge`, `/#/tool/ocr`, etc. Pricing and
legal pages live at `/#/pricing` and `/#/legal`. Page titles and descriptions
update as you navigate, and the public site ships `sitemap.xml`, `robots.txt`,
Open Graph, JSON-LD metadata, and SEO landing pages under `public/seo/` (generated
by `scripts/generate-seo.mjs`) for search engines and social sharing. The pages are written
to `dist/seo/` by the Vite build and use the `VITE_SITE_URL` origin for their
canonical and Open Graph URLs.

## Privacy

All file processing happens locally. The only network requests are:

- OCR engine and English/Chinese language data served from the site's own
  static assets (no OCR content is sent to a CDN)
- Hosted payment pages when a user chooses to buy
- License validation through `/api/license`
- Anonymous layout metadata to `/api/metadata` only after the user explicitly
  enables sharing; payloads contain layout fingerprints and field names, never
  document content, amounts, or issuer names

No uploaded file, converted document, or extracted text is sent to the app's
server.

## Security Notes

- Document HTML previews are sanitized in the browser before rendering, and
  generated HTML is escaped in document diffs.
- `server.cjs`, `vercel.json`, and `netlify.toml` send Content Security Policy
  plus `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Permissions-Policy`, `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy`, and HSTS headers. License API responses
  include the same core headers, and `server.cjs` adds basic per-IP rate
  limiting and request-size limits. Vercel and Netlify apply their
  platform-level request limits.
- The paywall and token balance live in the browser because processing is
  client-side. A determined user can bypass these limits by editing local
  storage. Server-side processing is required for strict entitlement
  enforcement.

## Launch Checklist

- Create Creem products for Monthly, Annual, 50 Conversions, and Lifetime,
  with License Keys enabled.
- Fill all `VITE_PAYMENT_*` links, `VITE_SUPPORT_EMAIL`, and
  `VITE_CUSTOMER_PORTAL_URL` in `.env` or the deployment dashboard, and set
  `VITE_SITE_URL` to the real deployed origin.
- Set `CREEM_API_KEY`, `CREEM_PRODUCT_IDS`, and `CREEM_TOKEN_PRODUCT_IDS` in
  the deployment platform.
- Set every checkout's return URL to
  `https://YOUR_DOMAIN/?checkout=success`, using the real domain.
- Review and replace the Terms, Privacy, and Refunds text.
- Run `npm run build` and `npm run lint`, then deploy to Vercel, Netlify, or
  Docker.
- Make one real test purchase with a test card, confirm the license key email,
  activate it in the app, and verify Pro unlocks.

## 30-Day Launch Plan

See [docs/launch-plan-30days.md](docs/launch-plan-30days.md) for a week-by-week
plan covering preparation, payment testing, seed users, Product Hunt / Indie
Hackers / Reddit / SEO distribution, feedback loops, and pricing experiments
for a solo operator.

For the day-of deployment checklist, see
[docs/GO-LIVE.md](docs/GO-LIVE.md).
