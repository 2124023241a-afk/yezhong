import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider } from "./components/Toast";
import ErrorBoundary from "./components/ErrorBoundary";
import "./index.css";
import App from "./App";
import "./japan.css";
import "./design.css";
import "./design-v2.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider><ErrorBoundary>
      <App />
    </ErrorBoundary></ToastProvider>
  </StrictMode>
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((reg) => {
      const RELOAD_KEY = "ft-sw-reloaded";
      let reloading = false;
      const reloadOnce = () => {
        if (reloading) return;
        try {
          if (sessionStorage.getItem(RELOAD_KEY)) return;
          sessionStorage.setItem(RELOAD_KEY, "1");
        } catch {}
        reloading = true;
        window.location.reload();
      };
      if (reg.waiting) {
        reloadOnce();
        return;
      }
      const onControllerChange = () => {
        reloadOnce();
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      navigator.serviceWorker.addEventListener("message", (e) => {
        if (e.data && e.data.type === "SW_UPDATED") reloadOnce();
      });
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (worker) worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            reloadOnce();
          }
        });
      });
    }).catch(() => {});
  });
}
