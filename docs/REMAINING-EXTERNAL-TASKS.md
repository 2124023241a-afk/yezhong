# 剩余外部配置与上线事项

以下事项无法由代码仓库单独完成，需要真实账号、域名或人工资料。代码侧可自动化的部分已接入
`npm run test:e2e`。

可自动完成的部分已整理在 [JAPANESE-LAUNCH-CHECKLIST.md](JAPANESE-LAUNCH-CHECKLIST.md)，
部署前按该清单逐项验收。

## 1. 真实域名与部署

- [ ] 注册/确认主域名（建议日文可读的 `.jp` 域名）。
- [ ] 配置 DNS、A/AAAA、CNAME、TXT 验证记录。
- [ ] 在 Vercel 或 Netlify 导入仓库并设置环境变量。
- [ ] 绑定自定义域名并确认 HTTPS。
- [ ] 部署后运行 `npm run preflight` 和 `npm run test:e2e`。

## 2. Creem 支付与 License

- [ ] 注册 Creem 并完成商家/收款设置。
- [ ] 创建 Monthly、Annual、50 Conversions、Lifetime 四个产品并启用 License Key。
- [ ] 为需要付费解锁的行业台创建商品（可先只建一个台验证），并在 `CREEM_BOARD_PRODUCT_IDS`
      配置 `台ID=商品ID` 映射；同一台有月付/年付时用 `|` 连接两个商品 ID。
- [ ] 配置每个产品的 success URL 为 `https://<真实域名>/?checkout=success`。
- [ ] 填入 `VITE_PAYMENT_*`、`CREEM_API_KEY`、`CREEM_PRODUCT_IDS`、
      `CREEM_TOKEN_PRODUCT_IDS`、`CREEM_BOARD_PRODUCT_IDS`。
- [ ] 按 `docs/PAYMENT-TEST.md` 完成 Test Mode 全流程。
- [ ] 切换 Live Mode 后做一笔真实小额购买，验证邮件、激活、退款。
- [ ] 接通 Creem 退款/订阅失效通知，验证权益在服务端失效后不会被 24 小时离线宽限长期保留。

## 3. 真实事业者信息

- [ ] 确认运营主体名称、地址、电话、支持邮箱。
- [ ] 在部署环境设置 `VITE_BUSINESS_NAME`、`VITE_BUSINESS_ADDRESS`、
      `VITE_BUSINESS_PHONE`、`VITE_SUPPORT_EMAIL`。
- [ ] 替换 `docs/compliance/privacy-ops.md` 中所有 `[待填写 ...]`。
- [x] 日语校对已完成（2026-08-14，术语依据国税厅、消费者厅及会计软件官方资料）。
- [x] LegalPage 已加入「公開設定：完了 / 未完了」状态条，配置完整前会提示缺失项。

## 4. 运营与增长

- [ ] 建立 20-30 人目标用户访谈名单。
- [x] 站内反馈表单已实现（打开邮件客户端发送）；需配置真实 `VITE_SUPPORT_EMAIL`。
- [x] 转化事件埋点已实现且默认关闭；需配置 `VITE_ANALYTICS_ENABLED=1` 与
      `VITE_ANALYTICS_ENDPOINT` 才能上报（变量已加入 `.env.example`）。
- [ ] 启动日本 X / note 内容计划。
- [ ] 接入真实统计后台并验证漏斗数据。
