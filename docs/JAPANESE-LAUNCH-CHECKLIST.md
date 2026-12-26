# 業種AI 日本上线合规检查表

本文档是“中国开发者面向日本销售数字工具”的可执行清单。目标是在不注册日本公司、
不办日本银行账户的前提下，用最短路径完成公开销售所需的产品与合规准备。

> 本清单不是法律意见。消费税、インボイス（適格請求書）等判断请以 Creem 的税务报告
> 和日本税理士的意见为准。

## 1. 销售形态

- [ ] 运营主体：使用中国公司或个人名义，不在日本注册法人。
- [ ] 结算：通过 Creem（Merchant of Record）收款、开票、退款，不直接接入支付宝/微信。
- [ ] 定价：以日元展示，并在 Creem 创建 Monthly / Annual / 50回パック / Lifetime。
- [ ] 数据处理：确保标准 OCR/转换/帐票生成在浏览器内；AI、社内共享、WebDAV、自托管 API、统计等可选功能均在上线前披露发送数据与目的地。

## 2. 环境变量（部署前必须填写）

复制 `.env.example` 为 `.env`，并在部署平台设置同一组变量：

| 变量 | 用途 | 状态 |
| --- | --- | --- |
| `VITE_PAYMENT_*` | Creem 四个商品的结账 URL | 必需 |
| `VITE_SUPPORT_EMAIL` | 日语客服邮箱，也显示在法律页与 security.txt | 必需 |
| `VITE_CUSTOMER_PORTAL_URL` | Creem 客户门户 | 默认已有 |
| `VITE_BUSINESS_NAME` | 特定商取引法表记：事业者名 | 公开前必需 |
| `VITE_BUSINESS_ADDRESS` | 特定商取引法表记：所在地（中国地址即可） | 公开前必需 |
| `VITE_BUSINESS_PHONE` | 特定商取引法表记：电话 | 公开前必需 |
| `VITE_SITE_URL` | 正式域名，无尾部斜杠 | 必需 |
| `CREEM_API_KEY` / `CREEM_PRODUCT_IDS` | License 校验 | 必需 |
| `CREEM_INVOICE_*` | 请求书AI专用商品 | 可后补 |
| `VITE_ANALYTICS_ENABLED` / `VITE_ANALYTICS_ENDPOINT` | 转化统计 | 可选 |

## 3. 法律页面验收

- [ ] 打开 `/#/legal`，切换到「特定商取引法に基づく表記」。
- [ ] 页面顶部显示绿色「公開設定：完了」后，才能对外公开。
- [ ] 若显示红色「公開設定：未完了」，补齐缺失项后重新构建。
- [ ] 确认隐私政策包含：标准本地处理；AI 图片与月报；社内共享的文件及元数据/审计标识；WebDAV；自托管 API；匿名统计与改善元数据；Creem、License、第三方提供、跨境与删除请求方式。
- [ ] 确认返金政策写明 30 日返金窗口、申请方法、返金后 License 失效。
- [ ] 确认免责声明不承诺法律/税务/会计意见，不宣称「電子帳簿保存法対応」。

## 4. 日本消费者合规要点

- [ ] 网站具备日语客服窗口（`VITE_SUPPORT_EMAIL`），反馈弹窗可发送邮件。
- [ ] 所有页面页脚包含法律页面入口（已加入全局 footer）。
- [ ] 元数据、SEO 落地页为日语，品牌统一为「業種AI」。
- [ ] 标准流程不在本产品服务器保存日本客户文件内容；启用社内共享时，所选文件会按页面披露存入组织指定的 Supabase 存储；邮箱、订单、License 与必要日志按最小范围处理。
- [ ] 匿名改善数据共享保持默认关闭，需用户明确同意。

## 5. 消费税与インボイス策略

- [ ] 初期主攻个人消费者和小规模个人事业主，不需要发行適格請求書。
- [ ] 确认 Creem 后台的日本税务报告，确认是否已代收日本消费税。
- [ ] 若 Creem 未代缴且年课税销售额接近 1000 万日元，咨询日本税理士办理
      「国外事業者登録」或消费税申报。
- [ ] 若日本企业客户要求適格請求書，再考虑注册「適格請求書発行事業者」；
      该注册通常需要日本纳税管理人（税理士）。

## 6. 部署前验证

```powershell
npm run verify:full    # config + lint + test + build + dist 检查 + 全 E2E/OCR/UI/SEO 审计
npm run verify:launch  # 上记 + ocr-accuracy（需 samples/ocr/labels.json）
```

- [ ] `dist/` 中不存在 `example.com`、`prod_xxx`、`support@example.com`、
      `FormatToolkit`、`%SITE_URL%` 等占位残留。
- [ ] `robots.txt`、`sitemap.xml` 使用正式域名。
- [ ] 用真实信用卡完成一笔小额购买，验证邮件、License 激活、退款。

## 7. 上线后 30 天

- [ ] 用 Search Console 提交正式域名与 `sitemap.xml`。
- [ ] 在 X / note 发布日语使用案例，优先面向 freee、Money Forward 用户和税理士。
- [ ] 记录客服邮件与退款请求，按返金政策 5 工作日内确认、14 日内决定。
- [ ] 月销售额稳定后，重新评估消费税登记与インボイス需求。
