import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const swPath = new URL("../public/sw.js", import.meta.url);
const swUpdatePath = new URL("../src/lib/swUpdate.ts", import.meta.url);
const errorRecoveryPath = new URL("../src/lib/errorRecovery.ts", import.meta.url);

function splitHandlers(source) {
  const handlers = {};
  for (const part of source.split("self.addEventListener(").slice(1)) {
    const name = part.slice(0, part.indexOf(",")).replace(/["'\s]/g, "");
    handlers[name] = part;
  }
  return handlers;
}

function element(tag) {
  return {
    tagName: tag.toUpperCase(),
    id: "",
    className: "",
    textContent: "",
    disabled: false,
    children: [],
    attrs: {},
    listeners: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
    click() {
      for (const fn of this.listeners.click || []) fn();
    },
  };
}

function worker(state = "installed") {
  return {
    state,
    messages: [],
    listeners: {},
    postMessage(message) {
      this.messages.push(message);
    },
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
    emit(type) {
      for (const fn of this.listeners[type] || []) fn();
    },
  };
}

function registration() {
  return {
    waiting: null,
    installing: null,
    active: null,
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
    emit(type) {
      for (const fn of this.listeners[type] || []) fn();
    },
  };
}

function installBrowser({ controller, reg }) {
  const byId = new Map();
  const body = element("body");
  body.appendChild = (node) => {
    body.children.push(node);
    if (node.id) byId.set(node.id, node);
    return node;
  };
  define("document", {
    readyState: "complete",
    body,
    createElement: element,
    getElementById: (id) => byId.get(id) || null,
  });

  const serviceWorkerListeners = {};
  const serviceWorker = {
    controller,
    register: async () => reg,
    addEventListener(type, fn) {
      (serviceWorkerListeners[type] ||= []).push(fn);
    },
  };
  define("navigator", { serviceWorker });

  const reloads = [];
  const timeouts = [];
  define("window", {
    location: { reload: () => reloads.push(true) },
    addEventListener() {},
    setTimeout(fn) {
      timeouts.push(fn);
      return timeouts.length;
    },
  });

  return {
    reloads,
    timeouts,
    serviceWorker,
    fire(type) {
      for (const fn of serviceWorkerListeners[type] || []) fn();
    },
  };
}

// Node exposes a read-only `navigator` global, so the browser stubs have to
// replace the properties instead of assigning to them.
function define(name, value) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

async function flush() {
  await new Promise((r) => setTimeout(r, 0));
}

test("service worker never caches API responses", async () => {
  const source = await readFile(swPath, "utf8");
  const fetchHandler = source.slice(source.indexOf('addEventListener("fetch"'));
  const apiBypass = fetchHandler.indexOf('url.pathname.startsWith("/api/")');
  const cacheLookup = fetchHandler.indexOf("caches.match(req)");
  assert.notEqual(apiBypass, -1);
  assert.notEqual(cacheLookup, -1);
  assert.ok(apiBypass < cacheLookup);
});

test("a new build waits instead of taking over immediately", async () => {
  const handlers = splitHandlers(await readFile(swPath, "utf8"));
  assert.ok(handlers.install, "install handler must exist");
  assert.doesNotMatch(handlers.install, /skipWaiting/, "install must not skip the wait");
  assert.ok(handlers.message, "message handler must exist");
  assert.match(handlers.message, /SKIP_WAITING/);
  assert.match(handlers.message, /self\.skipWaiting\(\)/);
});

test("activation never force-navigates open tabs", async () => {
  const source = await readFile(swPath, "utf8");
  const handlers = splitHandlers(source);
  assert.ok(handlers.activate, "activate handler must exist");
  assert.match(handlers.activate, /clients\.claim\(\)/);
  assert.doesNotMatch(source, /\.navigate\(/, "no forced navigation may remain");
  assert.doesNotMatch(source, /SW_UPDATED/);
});

test("no page script reloads itself outside the update prompt", async () => {
  const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(main, /location\.reload/, "main.tsx must not reload on its own");
  const update = await readFile(swUpdatePath, "utf8");
  assert.match(update, /postMessage\(\{ type: "SKIP_WAITING" \}\)/);
  assert.match(update, /addEventListener\("click"/);
});

test("update prompt decision needs both a controller and a waiting worker", async () => {
  const { shouldOfferUpdate } = await import(swUpdatePath.href);
  assert.equal(shouldOfferUpdate({ hasController: false, hasWaiting: true }), false);
  assert.equal(shouldOfferUpdate({ hasController: true, hasWaiting: false }), false);
  assert.equal(shouldOfferUpdate({ hasController: true, hasWaiting: true }), true);
});

test("a first install claims the page without prompting or reloading", async () => {
  const reg = registration();
  reg.active = worker("activated");
  const env = installBrowser({ controller: null, reg });
  const { setupServiceWorkerUpdates } = await import(swUpdatePath.href);

  setupServiceWorkerUpdates();
  await flush();
  assert.equal(globalThis.document.getElementById("sw-update-banner"), null);

  // The new worker claims the still-uncontrolled page: controllerchange fires.
  env.serviceWorker.controller = reg.active;
  env.fire("controllerchange");
  assert.equal(env.reloads.length, 0, "first install must not reload the page");
});

test("an update waits for the user and reloads exactly once after acceptance", async () => {
  const reg = registration();
  const waiting = worker("installed");
  reg.waiting = waiting;
  const active = worker("activated");
  const env = installBrowser({ controller: active, reg });
  const { setupServiceWorkerUpdates } = await import(swUpdatePath.href);

  setupServiceWorkerUpdates();
  await flush();

  const banner = globalThis.document.getElementById("sw-update-banner");
  assert.ok(banner, "an update on a controlled page must show the prompt");
  assert.equal(env.reloads.length, 0, "the page must not reload before the user accepts");

  const button = banner.children.find((child) => child.className === "sw-update-btn");
  assert.ok(button, "the prompt must offer an update button");
  assert.equal(button.textContent, "更新");
  assert.equal(button.disabled, false);

  button.click();
  assert.deepEqual(waiting.messages, [{ type: "SKIP_WAITING" }]);
  assert.equal(button.disabled, true, "the button must not be clicked twice");
  assert.equal(env.reloads.length, 0, "the reload waits for the new worker to take over");

  env.serviceWorker.controller = waiting;
  env.fire("controllerchange");
  assert.equal(env.reloads.length, 1);

  env.fire("controllerchange");
  assert.equal(env.reloads.length, 1, "controllerchange must reload at most once");

  for (const timeout of env.timeouts) timeout();
  assert.equal(env.reloads.length, 1, "the fallback timer must not reload twice");
});

test("an update found after registration still prompts", async () => {
  const reg = registration();
  const active = worker("activated");
  const env = installBrowser({ controller: active, reg });
  const { setupServiceWorkerUpdates } = await import(swUpdatePath.href);

  setupServiceWorkerUpdates();
  await flush();
  assert.equal(globalThis.document.getElementById("sw-update-banner"), null);

  const installing = worker("installing");
  reg.installing = installing;
  reg.emit("updatefound");
  installing.emit("statechange");
  assert.equal(
    globalThis.document.getElementById("sw-update-banner"),
    null,
    "the prompt waits until the worker has finished installing",
  );

  installing.state = "installed";
  reg.waiting = installing;
  installing.emit("statechange");
  assert.ok(globalThis.document.getElementById("sw-update-banner"));
  assert.equal(env.reloads.length, 0);
});

test("accepting an update reloads even when the worker never takes control", async () => {
  const reg = registration();
  reg.waiting = worker("installed");
  const env = installBrowser({ controller: worker("activated"), reg });
  const { setupServiceWorkerUpdates } = await import(swUpdatePath.href);

  setupServiceWorkerUpdates();
  await flush();
  globalThis.document
    .getElementById("sw-update-banner")
    .children.find((child) => child.className === "sw-update-btn")
    .click();
  assert.equal(env.reloads.length, 0);

  assert.ok(env.timeouts.length > 0, "accepting must arm a fallback reload");
  for (const timeout of env.timeouts) timeout();
  assert.equal(env.reloads.length, 1);
});

test("ESM named-export mismatches are treated as recoverable stale modules", async () => {
  const { isRecoverableModuleError } = await import(errorRecoveryPath.href);
  assert.equal(
    isRecoverableModuleError(
      new SyntaxError("The requested module '/src/lib/invoice/fieldValidation.ts' does not provide an export named 'confirmGate'")
    ),
    true,
  );
  assert.equal(
    isRecoverableModuleError(new Error("Failed to fetch dynamically imported module: /src/app/invoice/InvoiceWorkspace.tsx")),
    true,
  );
  assert.equal(isRecoverableModuleError(new Error("Invoice validation failed")), false);
});
