import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    store.set(key, String(value));
  },
  removeItem: (key) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

const subscriptions = await import("../src/lib/subscriptions.ts");

beforeEach(() => {
  store.clear();
});

test("board subscriptions mark, read, and remove a board", () => {
  assert.equal(subscriptions.isBoardSubscribed("invoice"), false);

  subscriptions.markBoardSubscribed("invoice");
  assert.equal(subscriptions.isBoardSubscribed("invoice"), true);

  subscriptions.markBoardUnsubscribed("invoice");
  assert.equal(subscriptions.isBoardSubscribed("invoice"), false);
});

test("board subscriptions ignore malformed and non-boolean values", () => {
  localStorage.setItem("ft-board-subs", "{not-json");
  assert.deepEqual(subscriptions.loadBoardSubscriptions(), {});

  localStorage.setItem(
    "ft-board-subs",
    JSON.stringify({ invoice: true, construction: "yes", care: false })
  );
  assert.deepEqual(subscriptions.loadBoardSubscriptions(), {
    invoice: true,
    care: false,
  });
  assert.equal(subscriptions.isBoardSubscribed("care"), false);
});
