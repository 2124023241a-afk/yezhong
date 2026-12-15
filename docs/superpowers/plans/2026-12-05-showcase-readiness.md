# Showcase Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add one globally available, trustworthy data-management entry and close the current security/documentation gaps without changing backup formats or existing workspace behavior.

**Architecture:** A root-level React context owns the single `BackupAllModal` instance and summarizes browser storage health. A top-nav button opens it from every route; the invoice workspace reuses the same context instead of mounting a second modal. A dedicated CDP E2E verifies desktop and mobile entry points, while dependency and documentation updates make the recorded security posture accurate.

**Tech Stack:** React 19, TypeScript, Vite 6.4.6, Web Storage APIs, Node test runner, Edge/CDP E2E, oxlint.

**Spec:** `docs/superpowers/specs/2026-12-05-showcase-readiness-design.md`

## Global Constraints

- All new user-facing strings are Japanese.
- Standard processing and backup setup remain browser-local; no new network requests.
- Reuse `src/components/BackupAllModal.tsx`; do not change encrypted backup schema or crypto behavior.
- The only data-management modal instance lives inside `DataSafetyProvider`.
- `Vite` version is `6.4.6`.
- Development server host is `127.0.0.1`.
- Runtime audit must remain `npm audit --omit=dev --audit-level=high` with exit code 0.
- The worktree already contains many unrelated user changes. Stage and commit only files whose entire diff is part of this task; never revert unrelated changes.

---

### Task 1: Add a Tested Data-Safety Status Summary

**Files:**
- Modify: `src/lib/storageHealth.ts`
- Test: `scripts/storage-health.test.mjs`

**Interfaces:**
- Consumes: existing `StorageHealth` with `status`, `persisted`, and `supported` fields.
- Produces: `export type DataSafetyStatus = "normal" | "attention" | "unknown"`.
- Produces: `export function summarizeDataSafety(health: StorageHealth | null): DataSafetyStatus`.

- [ ] **Step 1: Write failing summary tests**

Add to `scripts/storage-health.test.mjs`:

```js
import {
  computeStorageHealth,
  formatBytes,
  STORAGE_CRITICAL_RATIO,
  STORAGE_WARNING_RATIO,
  summarizeDataSafety,
} from "../src/lib/storageHealth.ts";

test("data safety: normal storage without persistence is attention", () => {
  const health = computeStorageHealth(20, 100, false);
  assert.equal(summarizeDataSafety(health), "attention");
});

test("data safety: persisted normal storage is normal", () => {
  const health = computeStorageHealth(20, 100, true);
  assert.equal(summarizeDataSafety(health), "normal");
});

test("data safety: warning and critical storage are attention", () => {
  assert.equal(summarizeDataSafety(computeStorageHealth(80, 100, true)), "attention");
  assert.equal(summarizeDataSafety(computeStorageHealth(95, 100, true)), "attention");
});

test("data safety: unsupported or unknown storage is unknown", () => {
  assert.equal(summarizeDataSafety(null), "unknown");
  assert.equal(summarizeDataSafety(computeStorageHealth(null, null, null)), "unknown");
});
```

- [ ] **Step 2: Run the tests to verify failure**

Run:

```powershell
node --test scripts/storage-health.test.mjs
```

Expected: FAIL because `summarizeDataSafety` is not exported.

- [ ] **Step 3: Implement the summary function**

Add to `src/lib/storageHealth.ts`:

```ts
export type DataSafetyStatus = "normal" | "attention" | "unknown";

export function summarizeDataSafety(health: StorageHealth | null): DataSafetyStatus {
  if (!health || !health.supported || health.status === "unknown") return "unknown";
  if (health.status === "warning" || health.status === "critical") return "attention";
  if (health.persisted === false) return "attention";
  return "normal";
}
```

- [ ] **Step 4: Verify the task**

Run:

```powershell
node --test scripts/storage-health.test.mjs
npm run lint
```

Expected: all storage tests pass and lint exits 0.

- [ ] **Step 5: Commit only the isolated task changes if practical**

```powershell
git add -- scripts/storage-health.test.mjs src/lib/storageHealth.ts
git diff --cached --check
git commit -m "feat: summarize data safety status"
```

If either file already contains unrelated user edits, do not commit the mixed diff; leave the task changes unstaged and record that in the final report.

---

### Task 2: Add the Root Data-Safety Context and Global Button

**Files:**
- Create: `src/components/DataSafetyContext.tsx`
- Create: `src/components/DataSafetyButton.tsx`
- Modify: `src/components/BackupAllModal.tsx`
- Modify: `src/lib/i18n.ts`
- Modify: `src/design-v2.css`
- Test: `npm test`, `npm run lint`, `npm run build`

**Interfaces:**
- Consumes: `checkStorageHealth()`, `summarizeDataSafety()`, `BackupAllModal`, `useAppLocale()`.
- Produces: `DataSafetyProvider`.
- Produces: `useDataSafety(): DataSafetyContextValue`.
- Produces: `DataSafetyButton`.
- Extends `BackupAllModal` props with `onHealthChange?: (health: StorageHealth) => void`.

- [ ] **Step 1: Extend `BackupAllModal` health reporting**

Change the props interface in `src/components/BackupAllModal.tsx`:

```ts
import type { StorageHealth } from "../lib/storageHealth";

interface Props {
  onClose: () => void;
  onRestored?: () => void;
  onHealthChange?: (health: StorageHealth) => void;
}
```

Change the component signature and health refresh:

```tsx
export default function BackupAllModal({ onClose, onRestored, onHealthChange }: Props) {
  const refreshHealth = useCallback(async () => {
    const next = await checkStorageHealth();
    setHealth(next);
    onHealthChange?.(next);
  }, [onHealthChange]);
```

Remove the duplicate standalone `StorageHealth` import from the existing storage-health import block so the type is imported once.

- [ ] **Step 2: Add Japanese copy keys**

Add to the `ja` object in `src/lib/i18n.ts` near the existing storage keys:

```ts
dataSafetyOpen: "データ管理・バックアップ",
dataSafetyAttention: "端末ストレージを確認してください",
dataSafetyUnknown: "端末ストレージの状態を取得できません",
dataSafetyReady: "端末内データとバックアップを管理",
```

- [ ] **Step 3: Create the context provider**

Create `src/components/DataSafetyContext.tsx`:

```tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import BackupAllModal from "./BackupAllModal";
import {
  checkStorageHealth,
  summarizeDataSafety,
  type DataSafetyStatus,
  type StorageHealth,
} from "../lib/storageHealth";

interface DataSafetyContextValue {
  openDataSafety: () => void;
  closeDataSafety: () => void;
  status: DataSafetyStatus;
  refresh: () => Promise<void>;
}

const DataSafetyContext = createContext<DataSafetyContextValue | null>(null);

export function DataSafetyProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<StorageHealth | null>(null);

  const refresh = useCallback(async () => {
    setHealth(await checkStorageHealth());
  }, []);

  useEffect(() => {
    void refresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [refresh]);

  const openDataSafety = useCallback(() => {
    setOpen(true);
    void refresh();
  }, [refresh]);

  const closeDataSafety = useCallback(() => {
    setOpen(false);
    void refresh();
  }, [refresh]);

  const onHealthChange = useCallback((next: StorageHealth) => setHealth(next), []);
  const status = summarizeDataSafety(health);
  const value = useMemo(
    () => ({ openDataSafety, closeDataSafety, status, refresh }),
    [closeDataSafety, openDataSafety, refresh, status]
  );

  return (
    <DataSafetyContext.Provider value={value}>
      {children}
      {open && (
        <BackupAllModal
          onClose={closeDataSafety}
          onRestored={() => window.location.reload()}
          onHealthChange={onHealthChange}
        />
      )}
    </DataSafetyContext.Provider>
  );
}

export function useDataSafety(): DataSafetyContextValue {
  const value = useContext(DataSafetyContext);
  if (!value) throw new Error("useDataSafety must be used within DataSafetyProvider");
  return value;
}
```

- [ ] **Step 4: Create the global button**

Create `src/components/DataSafetyButton.tsx`:

```tsx
import { DatabaseBackup } from "lucide-react";
import { useDataSafety } from "./DataSafetyContext";
import { useAppLocale } from "./useAppLocale";

export default function DataSafetyButton() {
  const { t } = useAppLocale();
  const { openDataSafety, status } = useDataSafety();
  const label = status === "attention"
    ? t("dataSafetyAttention")
    : status === "unknown"
      ? t("dataSafetyUnknown")
      : t("dataSafetyReady");

  return (
    <button
      className={`topnav-search data-safety-trigger ${status}`}
      type="button"
      onClick={openDataSafety}
      title={label}
      aria-label={label}
    >
      <DatabaseBackup size={16} />
      {status !== "normal" && <span className="data-safety-dot" aria-hidden="true" />}
    </button>
  );
}
```

- [ ] **Step 5: Style the button state**

Add near the existing `.topnav-search` rules in `src/design-v2.css`:

```css
button.data-safety-trigger {
  position: relative;
}

.data-safety-dot {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--danger, #b13b32);
  box-shadow: 0 0 0 2px var(--surface, #f7f4ee);
}

.data-safety-trigger.unknown .data-safety-dot {
  background: var(--text-muted, #777);
}
```

- [ ] **Step 6: Verify the component layer**

Run:

```powershell
npm run lint
npm run build
```

Expected: both commands exit 0.

---

### Task 3: Integrate the Single Modal Into App and Invoice Workspace

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/app/invoice/InvoiceWorkspace.tsx`
- Test: `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`

**Interfaces:**
- Consumes: `DataSafetyProvider`, `DataSafetyButton`, `useDataSafety()`.
- Produces: one global modal mounted by `DataSafetyProvider`.
- Produces: invoice backup button calls `openDataSafety()`.

- [ ] **Step 1: Mount the provider at the app root**

Import in `src/App.tsx`:

```tsx
import { DataSafetyProvider } from "./components/DataSafetyContext";
import DataSafetyButton from "./components/DataSafetyButton";
```

Wrap `AppInner` in `DataSafetyProvider`:

```tsx
export default function App() {
  return (
    <AppLocaleProvider>
      <DataSafetyProvider>
        <AppInner />
      </DataSafetyProvider>
    </AppLocaleProvider>
  );
}
```

- [ ] **Step 2: Add the global button to the top navigation**

Insert after the optional install button and before the OCR settings button:

```tsx
<DataSafetyButton />
```

- [ ] **Step 3: Replace the invoice-local modal state**

In `src/app/invoice/InvoiceWorkspace.tsx`, remove:

```tsx
import BackupAllModal from "../../components/BackupAllModal";
const [backupAllOpen, setBackupAllOpen] = useState(false);
{backupAllOpen && (
  <BackupAllModal onClose={() => setBackupAllOpen(false)} onRestored={() => window.location.reload()} />
)}
```

Add:

```tsx
import { useDataSafety } from "../../components/DataSafetyContext";
```

Inside the component before other derived state:

```tsx
const { openDataSafety } = useDataSafety();
```

Change the invoice toolbar button:

```tsx
<button type="button" className="btn-secondary" onClick={openDataSafety}>
  <DatabaseBackup size={14} /> {t("backupAll")}
</button>
```

- [ ] **Step 4: Verify integration and invoice regressions**

Run:

```powershell
npm test
npm run lint
npm run build
npm run test:e2e
```

Expected: all commands exit 0, and the invoice audit evidence flow remains green.

---

### Task 4: Add Dedicated Data-Safety E2E Coverage

**Files:**
- Create: `scripts/e2e-data-safety.mjs`
- Modify: `package.json`
- Modify: `AGENTS.md`
- Test: `npm run test:e2e:data-safety`

**Interfaces:**
- Consumes: `.data-safety-trigger`, `.backup-modal`, `.storage-health`, `.cons-modal-close`.
- Produces: exit code 0 and JSON with `passed`, `home`, `construction`, `mobile390`, `mobile360`, and screenshot paths.

- [ ] **Step 1: Create the E2E harness**

Create `scripts/e2e-data-safety.mjs`. Reuse the exact browser discovery, CDP connection, `evaluate`, `waitFor`, preview spawn, and cleanup patterns from `scripts/e2e-tools.mjs:1-134`, changing:

```js
const PORT = Number(process.env.E2E_DATA_SAFETY_PORT || 4184);
const DEBUG_PORT = Number(process.env.E2E_DATA_SAFETY_DEBUG_PORT || 9227);
const BASE_URL = `http://127.0.0.1:${PORT}`;
```

The main test body must contain:

```js
const openDataSafety = async (label) => evaluate(
  send,
  `(async () => {
    const button = document.querySelector(".data-safety-trigger");
    if (!button) return JSON.stringify({ label: ${JSON.stringify(label)}, button: false });
    button.click();
    for (let index = 0; index < 40; index += 1) {
      if (document.querySelector(".backup-modal")) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const modal = document.querySelector(".backup-modal");
    const rect = modal?.getBoundingClientRect();
    const result = {
      label: ${JSON.stringify(label)},
      button: true,
      modal: !!modal,
      modalCount: document.querySelectorAll(".backup-modal").length,
      hasPassword: !!modal?.querySelector('input[type="password"]'),
      hasBackup: !![...modal?.querySelectorAll("button") || []]
        .find((button) => button.textContent.includes("暗号化バックアップ")),
      hasRestore: !![...modal?.querySelectorAll("button") || []]
        .find((button) => button.textContent.includes("選択")),
      withinViewport: !!rect && rect.left >= -1 && rect.right <= innerWidth + 1,
      pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      modalOverflow: !!modal && modal.scrollWidth > modal.clientWidth + 1
    };
    modal?.querySelector(".cons-modal-close")?.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return JSON.stringify(result);
  })()`
);
```

Execute it on the home route and after navigating to `#/construction`. Then set device metrics to 390x844 and 360x740, open the modal on each width, and record the same geometry checks.

Capture screenshots:

```js
const desktopScreenshot = join(tmpdir(), "project1-data-safety-desktop.png");
const mobileScreenshot = join(tmpdir(), "project1-data-safety-mobile.png");
const desktopImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
writeFileSync(desktopScreenshot, Buffer.from(desktopImage.data, "base64"));
```

Pass condition:

```js
const passed = [home, construction, mobile390, mobile360].every((result) =>
  result.button &&
  result.modal &&
  result.modalCount === 1 &&
  result.hasPassword &&
  result.hasBackup &&
  result.hasRestore &&
  result.withinViewport &&
  !result.pageOverflow &&
  !result.modalOverflow
);
if (!passed) process.exitCode = 1;
console.log(JSON.stringify({ passed, home, construction, mobile390, mobile360, desktopScreenshot, mobileScreenshot }));
```

- [ ] **Step 2: Add scripts and verification wiring**

In `package.json`, add:

```json
"test:e2e:data-safety": "node scripts/e2e-data-safety.mjs"
```

Append it to `verify:full` after `npm run test:e2e:create`.

Update the verification list in `AGENTS.md` so future agents run it with the other E2E suites, serially.

- [ ] **Step 3: Run the dedicated E2E**

Run:

```powershell
npm run test:e2e:data-safety
```

Expected: `passed: true`, exactly one modal instance, and all three viewport checks true.

---

### Task 5: Close the Security Baseline and Verify the Full Showcase

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `vite.config.ts`
- Modify: `docs/SECURITY.md`
- Modify: `docs/RELEASE-CHECK.md`
- Modify: `docs/DEVLOG.md`
- Test: full verification commands

**Interfaces:**
- Consumes: the implemented global data safety flow and dedicated E2E.
- Produces: Vite `6.4.6`, local-only development binding, accurate audit documentation.

- [ ] **Step 1: Upgrade Vite**

Run:

```powershell
npm install --save-dev --save-exact vite@6.4.6
npm audit --omit=dev --audit-level=high
```

Expected: install succeeds and runtime audit reports 0 vulnerabilities.

- [ ] **Step 2: Bind the dev server to localhost**

In `vite.config.ts`, change the server configuration to:

```ts
server: {
  host: "127.0.0.1",
  headers: {
    "Cache-Control": "no-store",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  },
},
```

- [ ] **Step 3: Correct the security record**

Update the dependency table and limitations in `docs/SECURITY.md` with:

```md
| Production dependency audit | `npm audit --omit=dev --audit-level=high` = 0 vulnerabilities |
| Development dependency audit | Full `npm audit` may report upstream advisories in Vite build tools; record the exact date and advisory chain during release checks |
| Development exposure | Vite dev server binds to `127.0.0.1` |
```

Add a dated entry to `docs/RELEASE-CHECK.md` that states the exact production audit result and names any remaining development-only advisory. Add a concise entry to `docs/DEVLOG.md` describing the global data-management entry and security baseline update.

- [ ] **Step 4: Run the full ordered verification**

Run serially:

```powershell
npm run lint
npm test
npm run build
npm run test:e2e
npm run test:e2e:tools
npm run test:e2e:pricing
npm run test:e2e:create
npm run test:e2e:boards
npm run test:e2e:data-safety
npm run test:api
npm run ocr-audit
npm run ui-audit:deep
npm run ocr-accuracy
node scripts/check-dist.cjs
npm audit --omit=dev --audit-level=high
```

Expected: every command exits 0. OCR accuracy remains 100% for judged fields in the current synthetic sample set.

- [ ] **Step 5: Inspect showcase screenshots**

Open:

```text
%TEMP%\project1-data-safety-desktop.png
%TEMP%\project1-data-safety-mobile.png
```

Expected: the global button is visible, the modal fits the viewport, no controls are clipped, and text does not overlap.
