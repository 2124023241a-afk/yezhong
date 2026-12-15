import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider } from "./components/Toast";
import ErrorBoundary from "./components/ErrorBoundary";
import { setupServiceWorkerUpdates } from "./lib/swUpdate";
import "./index.css";
import App from "./App";
import "./japan.css";
import "./design.css";
import "./design-v2.css";
import "./home.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider><ErrorBoundary>
      <App />
    </ErrorBoundary></ToastProvider>
  </StrictMode>
);

// Updates are applied only when the user accepts the prompt in swUpdate.ts, so
// an open form is never thrown away by a background reload.
if (import.meta.env.PROD) setupServiceWorkerUpdates();
