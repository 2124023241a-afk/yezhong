# 上线行动清单 (Launch Action List)

这个清单汇总了代码之外、需要你亲自完成的动作。代码端(功能/测试/性能/品牌页)已全部就绪。

## 1. OCR 精度实测(最重要,决定产品上限)

- [ ] 收集 20-30 张真实发票/领收书:印刷体 60% / 盖章 20% / 手机照片 20%
- [ ] 放入 `samples/ocr/`,按 `labels.example.json` 格式写 `labels.json`
- [ ] 运行 `npm run ocr-accuracy`,查看字段级准确率报告(`samples/ocr/report.json`)
- [ ] 判定:印刷体精确率 >90% → 进入下一步;否则告诉我,继续强化提取/学习
- [ ] 实测数据发布到隐私页「品質の透明性」区段(品牌承诺)

## 2. 支付与配置

- [ ] Creem 注册并创建 4 个产品:Pro 月額 / Pro 年額 / 50回パック / Lifetime(启用 License Keys)
- [ ] 填写 `.env`(参照 `.env.example`):
  - `VITE_PAYMENT_MONTHLY` / `VITE_PAYMENT_ANNUAL` / `VITE_PAYMENT_TOKENS` / `VITE_PAYMENT_LIFETIME`(Creem 结账链接)
  - `CREEM_API_KEY` / `CREEM_PRODUCT_IDS` / `CREEM_TOKEN_PRODUCT_IDS`
  - `VITE_SUPPORT_EMAIL` / `VITE_CUSTOMER_PORTAL_URL` / `VITE_SITE_URL`(正式域名)
- [ ] 每个结账页 return URL 设为 `https://你的域名/?checkout=success`
- [ ] `npm run check:config` 确认通过
- [ ] 测试购买一次(test card),确认:邮件收到 key → 定价页激活 → Pro 解锁(参照 `docs/PAYMENT-TEST.md`)

## 3. 内容替换

- [ ] `src/config/billing.ts`:替换 BUSINESS_NAME / BUSINESS_ADDRESS / BUSINESS_PHONE 为真实信息
- [ ] 法律页(プライバシー/利用規約/返金/特定商取引法/免責)内容由专业律师审核后替换
- [ ] 确认定价文案(事務所向け定位、導入ガイドPDF)认可

## 4. 部署

- [ ] Vercel 或 Netlify 导入仓库,设置全部环境变量
- [ ] `npm run preflight` 通过后 `npm run deploy -- --platform vercel|netlify`
- [ ] 验证:首页/業種AI/定价/隐私页 全部正常;`sitemap.xml` 可访问(29 个 SEO 页)
- [ ] 绑定正式域名;`VITE_SITE_URL` 指向它后重新部署

## 5. 上线后(第一周)

- [ ] 找 2-3 个税理士/記帳代行种子用户免费试用,收集反馈和案例
- [ ] 首页/定价页补「お客様の声」(至少 1-2 例后)
- [ ] 发布精度レポート到隐私页品質区段
- [ ] 观察试用 → 付费转化,决定免费额度(当前 5 次/月)是否需要临时调整
- [ ] IndieHackers / Product Hunt 发布「プライバシー第一の請求書OCR」定位

## 验证命令速查

```bash
npm run verify        # config + lint + test + build + dist 检查
npm run verify:full   # verify + 全部 E2E/OCR/UI/SEO 布局审计
npm run seo-audit     # 静态 SEO 页布局审计(需先 build)
npm run ocr-accuracy  # 精度实测(需样本 labels.json)
```
