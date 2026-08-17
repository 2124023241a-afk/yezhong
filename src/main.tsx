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

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
