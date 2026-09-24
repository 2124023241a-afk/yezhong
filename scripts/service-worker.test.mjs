import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("service worker never caches API responses", async () => {
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  const fetchHandler = source.slice(source.indexOf('addEventListener("fetch"'));
  const apiBypass = fetchHandler.indexOf('url.pathname.startsWith("/api/")');
  const cacheLookup = fetchHandler.indexOf("caches.match(req)");
  assert.notEqual(apiBypass, -1);
  assert.notEqual(cacheLookup, -1);
  assert.ok(apiBypass < cacheLookup);
});
