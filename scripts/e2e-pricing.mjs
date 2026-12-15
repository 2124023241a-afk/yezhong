import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_PRICING_PORT || 4182);
const DEBUG_PORT = Number(process.env.E2E_PRICING_DEBUG_PORT || 9227);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "msedge";
}

async function waitForJson(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function connectCdp() {
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  let list = [];
  for (let i = 0; i < 40; i++) {
    list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
    if (list.length) break;
    await sleep(250);
  }
  const page =
    list.find((target) => target.type === "page" && target.url === "about:blank") ||
    list.find((target) => target.type === "page");
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) item.reject(new Error(msg.error.message));
    else item.resolve(msg.result);
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  await send("Runtime.enable");
  await send("Page.enable");
  return { ws, send };
}

async function evaluate(send, expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "evaluation failed");
  const raw = res.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function waitFor(send, selector) {
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(send, `JSON.stringify({ ready: !!document.querySelector(${JSON.stringify(selector)}) })`);
    if (ready.ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-pricing-"));
  const browserPath = findBrowser();
  const edge = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true }
  );

  try {
    await waitForJson(`${BASE_URL}/`);
    const { ws, send } = await connectCdp();
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_pricing=1#/pricing` });
    await waitFor(send, ".pricing-page");
    await sleep(400);
    const state = await evaluate(
      send,
      `JSON.stringify({
        hero: !!document.querySelector(".pricing-hero"),
        heroActions: document.querySelectorAll(".pricing-hero-actions button").length,
        viewPlansCta: [...document.querySelectorAll(".pricing-hero-actions button")]
          .some((button) => button.textContent.includes("プランを見る")),
        proposalCta: [...document.querySelectorAll(".pricing-hero-actions button")]
          .some((button) => button.textContent.includes("提案資料を生成")),
        statusCard: !!document.querySelector(".pricing-status-card"),
        quotaTrack: !!document.querySelector(".pricing-quota-track"),
        licenseToggle: !!document.querySelector(".license-toggle"),
        moduleCards: document.querySelectorAll(".module-card").length,
        moduleRows: [...new Set([...document.querySelectorAll(".module-card")].map((c) => Math.round(c.getBoundingClientRect().top)))].length,
        taxSection: !!document.querySelector(".pricing-tax"),
        compareTable: !!document.querySelector(".compare-table"),
        activeBoardGroups: document.querySelectorAll(".board-price-tier-active").length,
        betaBoardGroups: document.querySelectorAll(".board-price-tier-beta").length,
        betaBoardCards: document.querySelectorAll(".board-price-grid-beta > .board-price-card").length,
        betaBoardMonthlyPrices: [...document.querySelectorAll(".board-price-grid-beta > .board-price-card")]
          .filter((card) => /¥[0-9]/.test(card.textContent || "")).length,
        mainPlans: document.querySelectorAll(".plan-grid:not(.plan-grid-options) > .plan-card").length,
        optionPlans: document.querySelectorAll(".plan-grid-options > .plan-card").length,
        recommendedCenter: (() => {
          const cards = [...document.querySelectorAll(".plan-grid:not(.plan-grid-options) > .plan-card")];
          if (cards.length !== 3) return false;
          const xs = cards.map((c) => Math.round(c.getBoundingClientRect().x));
          const rec = cards.findIndex((c) => c.classList.contains("recommended"));
          return rec === 1 && xs[0] < xs[1] && xs[1] < xs[2] && Math.round(cards[0].getBoundingClientRect().width) === Math.round(cards[1].getBoundingClientRect().width);
        })(),
        savingChips: document.querySelectorAll(".plan-saving").length,
        lifetimePrice: (() => {
          const card = [...document.querySelectorAll(".plan-card")].find((el) => el.textContent.includes("Lifetime"));
          return card?.querySelector(".plan-price > span")?.textContent?.trim() || "";
        })(),
        annualPrice: (() => {
          const card = [...document.querySelectorAll(".plan-card")].find((el) => el.textContent.includes("Pro 年額"));
          return card?.querySelector(".plan-price > span")?.textContent?.trim() || "";
        })(),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        error: document.body.innerText.includes("エラーが発生") || document.body.innerText.includes("Something went wrong")
      })`
    );
    const passed = state.hero
      && state.heroActions === 2
      && state.viewPlansCta
      && state.proposalCta
      && !state.statusCard
      && !state.quotaTrack
      && state.licenseToggle
      && state.moduleCards >= 5
      && state.moduleRows === 1
      && state.taxSection
      && state.compareTable
      && state.activeBoardGroups === 1
      && state.betaBoardGroups === 1
      && state.betaBoardCards === 4
      && state.betaBoardMonthlyPrices === 0
      && state.mainPlans === 3
      && state.optionPlans === 2
      && state.recommendedCenter
      && state.savingChips >= 2
      && state.lifetimePrice === "¥29,800"
      && state.annualPrice === "¥9,800"
      && !state.error
      && state.overflow <= 1;

    await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_pricing_mobile=1#/pricing` });
    await waitFor(send, ".pricing-hero-actions");
    await sleep(400);
    const mobile = await evaluate(
      send,
      `JSON.stringify((() => {
        const actions = document.querySelector(".pricing-hero-actions");
        const buttons = [...actions.querySelectorAll("button")];
        const valuePoints = document.querySelector(".pricing-hero-points");
        const rects = buttons.map((button) => button.getBoundingClientRect());
        return {
          buttons: buttons.length,
          actionsAbovePoints: actions.getBoundingClientRect().top < valuePoints.getBoundingClientRect().top,
          buttonsVisible: rects.every((rect) => rect.width > 0 && rect.height >= 44 && rect.left >= 0 && rect.right <= window.innerWidth),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          error: document.body.innerText.includes("エラーが発生") || document.body.innerText.includes("Something went wrong")
        };
      })())`
    );
    const mobilePassed = mobile.buttons === 2
      && mobile.actionsAbovePoints
      && mobile.buttonsVisible
      && mobile.overflow <= 1
      && !mobile.error;

    // Checkout return flow: Stripe redirects back to /?checkout=success#/pricing.
    // The app must show the success notice and strip the query param so a refresh
    // does not re-trigger it.
    await send("Page.navigate", { url: `${BASE_URL}/?checkout=success#/pricing` });
    await waitFor(send, ".checkout-success");
    await sleep(400);
    const checkout = await evaluate(
      send,
      `JSON.stringify({
        notice: !!document.querySelector(".checkout-success"),
        title: document.querySelector(".checkout-success strong")?.textContent?.trim() || "",
        desc: document.querySelector(".checkout-success span")?.textContent?.trim() || "",
        search: window.location.search,
        hash: window.location.hash
      })`
    );
    const checkoutPassed = checkout.notice
      && checkout.title === "お支払いが完了しました"
      && checkout.desc.length > 0
      && !checkout.search.includes("checkout")
      && checkout.hash === "#/pricing";
    console.log(JSON.stringify({ passed: passed && mobilePassed && checkoutPassed, result: state, mobile, checkout }, null, 2));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
    if (!(passed && mobilePassed && checkoutPassed)) process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
