import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = fileURLToPath(new URL("../src/", import.meta.url));

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (entry.name.endsWith(".tsx")) out.push(path);
  }
  return out;
}

// Every modal backdrop must be paired with a dialog container that exposes
// role="dialog" / aria-modal. New modals should reuse useModalA11y or ModalShell
// instead of hand-rolling the backdrop.
test("every modal backdrop renders an accessible dialog", async () => {
  const files = await walk(srcDir);
  const offenders = [];
  for (const path of files) {
    const rel = relative(srcDir, path);
    // App.tsx only queries existing backdrops; ModalShell.tsx owns the canonical markup.
    if (rel === "App.tsx" || rel.replaceAll("\\", "/") === "components/ModalShell.tsx") continue;
    const source = await readFile(path, "utf8");
    const lines = source.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!line.includes("cons-modal-backdrop")) return;
      // The dialog element immediately after the backdrop must receive the
      // accessible props from the shared hook (directly or via {...dialog}).
      const window = lines.slice(index, index + 4).join("\n");
      const dialogOpen = lines[index + 1] ?? "";
      const wired =
        window.includes("{...dialog}") ||
        window.includes("useModalA11y") ||
        dialogOpen.includes("ModalShell");
      if (!wired) offenders.push(`${rel}:${index + 1}`);
    });
  }
  assert.deepEqual(offenders, [], `modal backdrops without dialog semantics:\n${offenders.join("\n")}`);
});

test("useModalA11y wires focus trap, scroll lock and focus restore", async () => {
  const source = await readFile(new URL("../src/components/useModalA11y.ts", import.meta.url), "utf8");
  assert.match(source, /role: "dialog"/);
  assert.match(source, /"aria-modal": true/);
  assert.match(source, /document\.body\.style\.overflow = "hidden"/);
  assert.match(source, /previouslyFocused\.focus\(\)/);
  assert.match(source, /e\.key !== "Tab"/);
});
