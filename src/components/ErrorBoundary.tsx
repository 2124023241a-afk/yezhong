import { Component, type ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { error: Error | null; }

function isStaleChunkError(e: Error): boolean {
  const message = e && e.message ? e.message : "";
  return (
    message.includes("Failed to fetch dynamically imported module") ||
    message.includes("Importing a module script failed") ||
    message.includes("Error loading dynamically imported module")
  );
}

function tryAutoRecover(): boolean {
  const KEY = "ft-recover-once";
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, "1");
  } catch {
    // sessionStorage may be unavailable; still attempt recovery.
  }
  window.location.reload();
  return true;
}

// "Try Again" must always force a full reload, even if the automatic
// one-shot recovery already ran. A stale tab keeps referencing deleted
// build chunks until the page is reloaded against the new index.html.
function forceReload(): void {
  try {
    sessionStorage.removeItem("ft-recover-once");
  } catch {
    // ignore
  }
  window.location.reload();
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(e: Error) { return { error: e }; }
  componentDidCatch(error: Error) {
    if (isStaleChunkError(error)) {
      tryAutoRecover();
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="error-box">
          <strong>Something went wrong</strong>
          <p style={{ marginTop: 8, opacity: 0.8 }}>{this.state.error.message}</p>
          <button onClick={() => { forceReload(); }} style={{ marginTop: 12 }}>Try Again</button>
        </div>
      );
    }
    return this.props.children;
  }
}
