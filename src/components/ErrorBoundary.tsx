import { Component, type ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { error: Error | null; }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(e: Error) { return { error: e }; }
  render() {
    if (this.state.error) {
      return (
        <div className="error-box">
          <strong>Something went wrong</strong>
          <p style={{ marginTop: 8, opacity: 0.8 }}>{this.state.error.message}</p>
          <button onClick={() => this.setState({ error: null })} style={{ marginTop: 12 }}>Try Again</button>
        </div>
      );
    }
    return this.props.children;
  }
}
