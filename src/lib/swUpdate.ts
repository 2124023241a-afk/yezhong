/**
 * Service worker registration with a user-confirmed update prompt.
 *
 * An update must never discard unsaved form input, so a newly installed worker
 * stays in "waiting" until the user presses 更新. Only that click releases the
 * wait and reloads the tab once, after the new worker takes control.
 */

const BANNER_ID = "sw-update-banner";

export interface UpdatePromptState {
  /** A worker already controls this page; a fresh install has none. */
  hasController: boolean;
  /** A newer build finished installing and waits to activate. */
  hasWaiting: boolean;
}

export function shouldOfferUpdate(state: UpdatePromptState): boolean {
  return state.hasController && state.hasWaiting;
}

function showUpdateBanner(onAccept: () => void): void {
  if (document.getElementById(BANNER_ID)) return;

  const banner = document.createElement("div");
  banner.id = BANNER_ID;
  banner.className = "sw-update";

  const text = document.createElement("span");
  text.className = "sw-update-text";
  text.id = "sw-update-message";
  text.setAttribute("role", "status");
  text.setAttribute("aria-live", "polite");
  text.textContent = "新しいバージョンがあります。";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "sw-update-btn";
  button.textContent = "更新";
  button.setAttribute("aria-describedby", "sw-update-message");
  button.addEventListener("click", () => {
    button.disabled = true;
    button.textContent = "更新中";
    onAccept();
  });

  banner.append(text, button);
  document.body.appendChild(banner);
}

export function setupServiceWorkerUpdates(): void {
  if (!("serviceWorker" in navigator)) return;

  const register = () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        let reloading = false;
        let userAccepted = false;
        let pending: ServiceWorker | null = reg.waiting;

        const reloadOnce = () => {
          if (reloading) return;
          reloading = true;
          window.location.reload();
        };

        const accept = () => {
          userAccepted = true;
          const worker = pending || reg.waiting;
          if (worker) {
            worker.postMessage({ type: "SKIP_WAITING" });
            // If the worker never takes control (already replaced, or blocked),
            // reload anyway: navigations are network-first, so the tab still
            // picks up the newest index.html and chunk hashes.
            window.setTimeout(() => {
              if (!reloading) reloadOnce();
            }, 3000);
            return;
          }
          reloadOnce();
        };

        navigator.serviceWorker.addEventListener("controllerchange", () => {
          // A first install also claims clients; only an accepted update may
          // reload the page.
          if (!userAccepted) return;
          reloadOnce();
        });

        const offer = (worker: ServiceWorker | null) => {
          if (
            !shouldOfferUpdate({
              hasController: Boolean(navigator.serviceWorker.controller),
              hasWaiting: Boolean(worker),
            })
          ) {
            return;
          }
          pending = worker;
          showUpdateBanner(accept);
        };

        offer(reg.waiting);

        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed") offer(worker);
          });
        });
      })
      .catch(() => {});
  };

  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
