import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_TOOLS_PORT || 4181);
const DEBUG_PORT = Number(process.env.E2E_TOOLS_DEBUG_PORT || 9226);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const TOOL_ROUTES = [
  "docx2pdf",
  "pdf2docx",
  "docx2html",
  "merge",
  "split",
  "pdf2img",
  "img2pdf",
  "imgconvert",
  "webimages",
  "ocr",
  "watermark",
  "tableextract",
  "excel",
  "diff",
  "compress",
  "pdfencrypt",
];

const EXPECTED_HEADINGS = {
  docx2pdf: "WordをPDFに変換",
  pdf2docx: "PDFをWordに変換",
  docx2html: "WordをHTML / TXTに",
  merge: "PDFを結合",
  split: "PDFを分割",
  pdf2img: "PDFを画像に変換",
  img2pdf: "画像をPDFに変換",
  imgconvert: "画像形式を変換",
  webimages: "Web画像抽出",
  ocr: "OCR文字認識",
  watermark: "PDF透かし",
  tableextract: "PDF表抽出",
  excel: "Excelツール",
  diff: "文書差分",
  compress: "画像圧縮",
  pdfencrypt: "PDF暗号化・解除",
};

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
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-tools-"));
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
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1360,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.navigate", { url: `${BASE_URL}/` });
    await waitFor(send, ".app");

    // Regression: an exhausted free quota must lock Pro deep links instead of
    // bypassing the paywall. Reset the quota before the per-tool loop.
    await evaluate(
      send,
      `localStorage.setItem("ft-pro-usage", JSON.stringify({ date: new Date().toDateString(), count: 3, firstUse: 0 }))`
    );
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=0#/tool/ocr` });
    await waitFor(send, ".pro-gate");
    const gateOk = await evaluate(
      send,
      `JSON.stringify({ locked: !!document.querySelector(".pro-gate"), upgrade: !!document.querySelector(".pro-gate button") })`
    );
    if (!gateOk.locked || !gateOk.upgrade) {
      throw new Error("Pro gate did not render when the free quota was exhausted");
    }
    await evaluate(send, `localStorage.removeItem("ft-pro-usage")`);
    await evaluate(send, `localStorage.removeItem("ft-recent-tools")`);
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_home=1#/` });
    await waitFor(send, ".app");
    await waitFor(send, ".board-tier-active .board-card");
    const quickTools = await evaluate(
      send,
      `JSON.stringify((() => {
        const section = document.querySelector(".home-quick-tools");
        const board = document.querySelector(".board-selector");
        const buttons = [...(section?.querySelectorAll(".recent-chip") || [])];
        return {
          source: section?.dataset.source || "missing",
          title: section?.querySelector("h2")?.textContent?.trim() || "",
          toolIds: buttons.map((button) => button.dataset.toolId || ""),
          afterHero: !!section && !!document.querySelector(".home-head")
            && !!(document.querySelector(".home-head").compareDocumentPosition(section)
              & Node.DOCUMENT_POSITION_FOLLOWING),
          beforeBoards: !!section && !!board
            && !!(section.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING),
          columns: section ? getComputedStyle(section.querySelector(".home-recent-list")).gridTemplateColumns
            .split(" ").filter(Boolean).length : 0
        };
      })())`
    );
    const quickToolsPassed = quickTools.source === "recommended"
      && quickTools.title === "人気のツール"
      && JSON.stringify(quickTools.toolIds) === JSON.stringify(["docx2pdf", "merge", "split", "img2pdf"])
      && quickTools.afterHero
      && quickTools.beforeBoards
      && quickTools.columns === 4;
    if (!quickToolsPassed) {
      throw new Error(`Home quick tools regression: ${JSON.stringify(quickTools)}`);
    }
    const desktopScreenshot = join(tmpdir(), "project1-quick-tools-desktop.png");
    const desktopImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(desktopScreenshot, Buffer.from(desktopImage.data, "base64"));
    const boardHierarchy = await evaluate(
      send,
      `JSON.stringify((() => {
        const activeGrid = document.querySelector(".board-tier-active .board-grid");
        const betaGrid = document.querySelector(".board-tier-beta .board-grid");
        return {
          count: document.querySelectorAll(".board-card").length,
          activeCount: document.querySelectorAll(".board-tier-active .board-card").length,
          betaCount: document.querySelectorAll(".board-tier-beta .board-card").length,
          activeTitle: document.querySelector(".board-tier-active .board-tier-badge")?.textContent?.trim(),
          betaTitle: document.querySelector(".board-tier-beta .board-tier-badge")?.textContent?.trim(),
          summaryCount: document.querySelectorAll(".board-tier-summary").length,
          betaColumns: betaGrid ? getComputedStyle(betaGrid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
          activeWidth: Math.round(document.querySelector(".board-tier-active")?.getBoundingClientRect().width || 0),
          betaWidth: Math.round(document.querySelector(".board-tier-beta")?.getBoundingClientRect().width || 0),
          catalogBeforeShared: !!(document.querySelector(".home-catalog")
            && !!document.querySelector(".shared-files")
            && document.querySelector(".home-catalog").compareDocumentPosition(document.querySelector(".shared-files"))
              & Node.DOCUMENT_POSITION_FOLLOWING),
          activeGridPresent: !!activeGrid,
          betaGridPresent: !!betaGrid,
        };
      })())`
    );
    const boardHierarchyPassed = boardHierarchy.count === 5
      && boardHierarchy.activeCount === 1
      && boardHierarchy.betaCount === 4
      && boardHierarchy.activeTitle === "正式提供中"
      && boardHierarchy.betaTitle === "β検証プログラム"
      && boardHierarchy.summaryCount === 0
      && boardHierarchy.betaColumns === 2
      && boardHierarchy.activeWidth < boardHierarchy.betaWidth
      && boardHierarchy.catalogBeforeShared
      && boardHierarchy.activeGridPresent
      && boardHierarchy.betaGridPresent;
    if (!boardHierarchyPassed) {
      throw new Error(`Board hierarchy regression: ${JSON.stringify(boardHierarchy)}`);
    }
    const homeHierarchy = await evaluate(
      send,
      `JSON.stringify((() => {
        const officialIcon = document.querySelector(".board-card.active:not(.beta) .board-icon");
        const betaIcon = document.querySelector(".board-card.beta .board-icon");
        const mutedProbe = document.createElement("span");
        mutedProbe.style.display = "none";
        mutedProbe.style.color = "var(--text-muted)";
        document.querySelector(".app-home").append(mutedProbe);
        const mutedColor = getComputedStyle(mutedProbe).color;
        mutedProbe.remove();
        const quotaRects = [
          document.querySelector(".home-status-head span")?.getBoundingClientRect(),
          document.querySelector(".home-status-card > strong")?.getBoundingClientRect(),
          document.querySelector(".home-status-cta")?.getBoundingClientRect()
        ].filter(Boolean);
        const quotaCenters = quotaRects.map((rect) => rect.top + rect.height / 2);
        const activeBoard = document.querySelector(".board-tier-active .board-card")?.getBoundingClientRect();
        const betaBoard = document.querySelector(".board-tier-beta .board-card")?.getBoundingClientRect();
        const boardIntro = document.querySelector(".board-selector-head p");
        const homeStyle = getComputedStyle(document.querySelector(".main-home"));
        return {
          utilityActions: document.querySelectorAll(".home-utility-row .home-utility-btn").length,
          topnavPlan: !!document.querySelector(".topnav-plan"),
          quotaCard: !!document.querySelector(".home-status-card"),
          quotaTrack: !!document.querySelector(".home-quota-track"),
          quotaHint: !!document.querySelector(".home-status-card p"),
          heroEyebrow: !!document.querySelector(".home-eyebrow"),
          heroDecoration: getComputedStyle(document.querySelector(".home-head-copy"), "::before").display,
          homeBackground: homeStyle.backgroundColor,
          homeBackgroundImage: homeStyle.backgroundImage,
          homeBackgroundSize: homeStyle.backgroundSize,
          quotaDesktopSingleRow: quotaCenters.length === 3
            && Math.max(...quotaCenters) - Math.min(...quotaCenters) <= 8
            && getComputedStyle(document.querySelector(".home-status-head small")).display === "none",
          boardIntroDisplay: boardIntro ? getComputedStyle(boardIntro).display : "missing",
          boardCardsAligned: !!activeBoard && !!betaBoard && Math.abs(activeBoard.top - betaBoard.top) <= 1,
          flowPreview: !!document.querySelector(".home-flow-card"),
          quotaShadow: getComputedStyle(document.querySelector(".home-status-card")).boxShadow,
          quotaBackground: getComputedStyle(document.querySelector(".home-status-card")).backgroundColor,
          planActionBackground: document.querySelector(".home-status-cta")
            ? getComputedStyle(document.querySelector(".home-status-cta")).backgroundColor
            : "missing",
          trustSignals: document.querySelectorAll(".home-trust-strip > span").length,
          privacyBanner: !!document.querySelector(".home-privacy-banner"),
          officialIconColor: officialIcon ? getComputedStyle(officialIcon).color : "",
          betaIconColor: betaIcon ? getComputedStyle(betaIcon).color : "",
          betaIconBackground: betaIcon ? getComputedStyle(betaIcon).backgroundColor : "",
          betaIconMuted: !!betaIcon
            && getComputedStyle(betaIcon).color === mutedColor
            && getComputedStyle(betaIcon).backgroundColor === "rgba(0, 0, 0, 0)"
        };
      })())`
    );
    const homeHierarchyPassed = homeHierarchy.utilityActions === 2
      && !homeHierarchy.topnavPlan
      && homeHierarchy.quotaCard
          && !homeHierarchy.quotaTrack
          && !homeHierarchy.quotaHint
          && !homeHierarchy.heroEyebrow
          && homeHierarchy.heroDecoration === "none"
          && homeHierarchy.homeBackground === "rgb(247, 244, 238)"
          && homeHierarchy.homeBackgroundImage.includes("radial-gradient")
          && homeHierarchy.homeBackgroundSize.includes("8px 8px")
          && homeHierarchy.quotaDesktopSingleRow
          && homeHierarchy.boardIntroDisplay === "none"
          && homeHierarchy.boardCardsAligned
          && !homeHierarchy.flowPreview
          && homeHierarchy.quotaShadow === "none"
          && homeHierarchy.quotaBackground === "rgba(0, 0, 0, 0)"
          && homeHierarchy.planActionBackground === "rgba(0, 0, 0, 0)"
      && homeHierarchy.trustSignals === 3
      && homeHierarchy.privacyBanner
      && homeHierarchy.officialIconColor !== homeHierarchy.betaIconColor;
    if (!homeHierarchyPassed) {
      throw new Error(`Home hierarchy regression: ${JSON.stringify(homeHierarchy)}`);
    }
    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    const mobileScreenshot = join(tmpdir(), "project1-quick-tools-mobile.png");
    const mobileImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(mobileScreenshot, Buffer.from(mobileImage.data, "base64"));
    const homeMobile = await evaluate(
      send,
      `JSON.stringify((() => {
        const actions = [...document.querySelectorAll(".home-utility-row .home-utility-btn")];
        const first = actions[0]?.getBoundingClientRect();
        const second = actions[1]?.getBoundingClientRect();
        const quotaLabel = document.querySelector(".home-status-head span")?.getBoundingClientRect();
        const quotaValue = document.querySelector(".home-status-card > strong")?.getBoundingClientRect();
        const quotaAction = document.querySelector(".home-status-cta")?.getBoundingClientRect();
        const betaBadge = document.querySelector(".home-status-head small");
        const activeCard = document.querySelector(".board-tier-active .board-card")?.getBoundingClientRect();
        const mainRect = document.querySelector(".main")?.getBoundingClientRect();
        const box = (rect) => rect ? {
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        } : null;
        const quotaCenters = [quotaLabel, quotaValue, quotaAction]
          .filter(Boolean)
          .map((rect) => rect.top + rect.height / 2);
        const quickSection = document.querySelector(".home-quick-tools");
        const quickCards = [...(quickSection?.querySelectorAll(".recent-chip") || [])];
        const quickGrid = quickSection?.querySelector(".home-recent-list");
        return {
          quotaCardVisible: !!document.querySelector(".home-status-card")
            && getComputedStyle(document.querySelector(".home-status-card")).display !== "none",
          quotaSingleRow: quotaCenters.length === 3
            && Math.max(...quotaCenters) - Math.min(...quotaCenters) <= 8
            && betaBadge && getComputedStyle(betaBadge).display === "none",
          quotaLayout: {
            label: box(quotaLabel), value: box(quotaValue), action: box(quotaAction),
            badgeDisplay: betaBadge ? getComputedStyle(betaBadge).display : "missing",
            statusDisplay: getComputedStyle(document.querySelector(".home-status-head")).display,
            cardColumns: getComputedStyle(document.querySelector(".home-status-card")).gridTemplateColumns,
            actionCount: document.querySelectorAll(".home-status-cta").length
          },
          boardsFollowQuickTools: !!quickSection && !!activeCard
            && quickSection.compareDocumentPosition(document.querySelector(".board-selector"))
              & Node.DOCUMENT_POSITION_FOLLOWING,
          quickToolsVisible: !!quickSection && !!quickGrid && quickCards.length === 4
            && quickCards.every((card) => {
              const rect = card.getBoundingClientRect();
              return rect.top >= mainRect.top && rect.bottom <= mainRect.bottom;
            }),
          quickToolsColumns: quickGrid ? getComputedStyle(quickGrid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
          actionsShareRow: !!first && !!second && Math.abs(first.top - second.top) <= 1 && second.left > first.left,
          overflow: document.documentElement.scrollWidth - window.innerWidth
        };
      })())`
    );
    await send("Emulation.clearDeviceMetricsOverride");
    const homeMobilePassed = homeMobile.quotaCardVisible
      && homeMobile.quotaSingleRow
      && homeMobile.quickToolsVisible
      && homeMobile.quickToolsColumns === 2
      && homeMobile.boardsFollowQuickTools
      && homeMobile.actionsShareRow
      && homeMobile.overflow <= 1;
    if (!homeMobilePassed || !homeHierarchy.betaIconMuted) {
      throw new Error(`Home mobile hierarchy regression: ${JSON.stringify({ homeHierarchy, homeMobile })}`);
    }
    await send("Emulation.clearDeviceMetricsOverride");

    await evaluate(send, `document.activeElement?.blur()`);
    let keyboardFocus = { toolId: "", visible: false, tabCount: 0 };
    for (let tabCount = 1; tabCount <= 40; tabCount++) {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Tab",
        code: "Tab",
        windowsVirtualKeyCode: 9,
      });
      keyboardFocus = await evaluate(
        send,
        `JSON.stringify({
          toolId: document.activeElement?.dataset?.toolId || "",
          visible: document.activeElement?.matches(":focus-visible") || false
        })`
      );
      if (keyboardFocus.toolId === "docx2pdf") {
        keyboardFocus.tabCount = tabCount;
        break;
      }
    }
    if (keyboardFocus.toolId !== "docx2pdf" || !keyboardFocus.visible) {
      throw new Error(`Quick tool keyboard focus regression: ${JSON.stringify(keyboardFocus)}`);
    }
    await evaluate(send, `document.querySelector('.home-quick-tools .recent-chip[data-tool-id="docx2pdf"]')?.click()`);
    await waitFor(send, ".tool-page");
    const quickToolOpened = await evaluate(
      send,
      `JSON.stringify({
        heading: document.querySelector(".tool-page h2")?.textContent?.trim() || "",
        storedRecent: JSON.parse(localStorage.getItem("ft-recent-tools") || "[]")[0] || ""
      })`
    );
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=0#/` });
    await waitFor(send, '.home-quick-tools[data-source="recent"] .recent-chip');
    const recentTools = await evaluate(
      send,
      `JSON.stringify({
        source: document.querySelector(".home-quick-tools")?.dataset.source || "",
        firstToolId: document.querySelector(".home-quick-tools .recent-chip")?.dataset.toolId || "",
        title: document.querySelector(".home-quick-tools h2")?.textContent?.trim() || ""
      })`
    );
    if (quickToolOpened.heading !== EXPECTED_HEADINGS.docx2pdf
      || quickToolOpened.storedRecent !== "docx2pdf"
      || recentTools.source !== "recent"
      || recentTools.firstToolId !== "docx2pdf"
      || recentTools.title !== "最近使用したツール") {
      throw new Error(`Recent tools loop regression: ${JSON.stringify({ quickToolOpened, recentTools })}`);
    }

    await waitFor(send, ".catalog-filter");
    const catalogInitial = await evaluate(
      send,
      `JSON.stringify({
        buttons: document.querySelectorAll(".catalog-filter button").length,
        groups: document.querySelectorAll(".catalog-group").length,
        allPressed: document.querySelector(".catalog-filter button")?.getAttribute("aria-pressed"),
        countsAligned: [...document.querySelectorAll(".catalog-filter button")].every((button) => {
          const label = button.querySelector("span")?.getBoundingClientRect();
          const count = button.querySelector("small")?.getBoundingClientRect();
          return !!label && !!count
            && Math.abs(label.top + label.height / 2 - count.top - count.height / 2) <= 2;
        })
      })`
    );
    await evaluate(
      send,
      `[...document.querySelectorAll(".catalog-filter button")].find((button) => button.textContent.includes("OCR"))?.click()`
    );
    await sleep(150);
    const catalogFiltered = await evaluate(
      send,
      `JSON.stringify({
        groups: document.querySelectorAll(".catalog-group").length,
        heading: document.querySelector(".catalog-head span")?.textContent?.trim(),
        active: document.querySelector(".catalog-filter button.active span")?.textContent?.trim(),
        allPressed: document.querySelector(".catalog-filter button")?.getAttribute("aria-pressed")
      })`
    );
    await evaluate(send, `document.querySelector(".catalog-filter button")?.click()`);
    await sleep(150);
    const catalogRestored = await evaluate(
      send,
      `JSON.stringify({
        groups: document.querySelectorAll(".catalog-group").length,
        allPressed: document.querySelector(".catalog-filter button")?.getAttribute("aria-pressed"),
        overflow: document.documentElement.scrollWidth - window.innerWidth
      })`
    );
    const catalogPassed = catalogInitial.buttons === 6
      && catalogInitial.groups === 5
      && catalogInitial.allPressed === "true"
      && catalogInitial.countsAligned
      && catalogFiltered.groups === 1
      && catalogFiltered.heading === "OCR・AI"
      && catalogFiltered.active === "OCR・AI"
      && catalogFiltered.allPressed === "false"
      && catalogRestored.groups === 5
      && catalogRestored.allPressed === "true"
      && catalogRestored.overflow <= 1;
    if (!catalogPassed) {
      throw new Error(`Catalog filter regression: ${JSON.stringify({ catalogInitial, catalogFiltered, catalogRestored })}`);
    }

    const results = [];
    for (let index = 0; index < TOOL_ROUTES.length; index++) {
      const route = TOOL_ROUTES[index];
      await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=${index + 1}#/tool/${route}` });
      await waitFor(send, ".tool-page");
      await sleep(300);
      const state = await evaluate(
        send,
        `JSON.stringify({
          heading: document.querySelector(".tool-page h2") ? document.querySelector(".tool-page h2").textContent.trim() : "",
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          error: document.body.innerText.includes("エラーが発生") || document.body.innerText.includes("Something went wrong")
        })`
      );
      const expected = EXPECTED_HEADINGS[route];
      results.push({ route, ...state, expected, passed: state.heading === expected && !state.error && state.overflow <= 1 });
    }
    const passed = results.every((result) => result.passed);
    console.log(JSON.stringify({ passed, quickTools, quickToolOpened, keyboardFocus, recentTools, screenshots: {
      desktop: desktopScreenshot,
      mobile: mobileScreenshot,
    }, boardHierarchy, catalogFilter: {
      initial: catalogInitial,
      filtered: catalogFiltered,
      restored: catalogRestored
    }, results }, null, 2));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
    if (!passed) process.exitCode = 1;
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
        await sleep(200);
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
