import test from "node:test";
import assert from "node:assert/strict";
import { hashFileSha256 } from "../src/lib/invoice/fileHash.ts";

// "abc" の SHA-256（既知の値）
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test("hashFileSha256 returns the SHA-256 of the file bytes", async () => {
  const file = new File([new TextEncoder().encode("abc")], "sample.txt", { type: "text/plain" });
  assert.equal(await hashFileSha256(file), ABC_SHA256);
});

test("hashFileSha256 returns an empty string when the file cannot be read", async () => {
  const broken = { arrayBuffer: async () => { throw new Error("unreadable"); } };
  assert.equal(await hashFileSha256(broken), "");
});
