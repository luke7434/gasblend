import { Component } from "react";

/**
 * Last line of defence: if any screen hits an unexpected error, show a way
 * back instead of a blank white page. Saved fills are in the database and are
 * not affected; only what was typed on screen is lost.
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("GasBlend crashed:", error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main style={{ display: "grid", minHeight: "100vh", placeItems: "center", padding: 16, fontFamily: "Arial, Helvetica, sans-serif" }}>
        <div style={{ maxWidth: 420, background: "#fff", border: "1px solid #fca5a5", borderRadius: 16, padding: 20 }}>
          <h1 style={{ fontSize: 20, fontWeight: 900, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ fontSize: 14, margin: "0 0 12px" }}>
            GasBlend hit an unexpected error. Fills that were already saved are safe. Reload to carry on.
          </p>
          <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 16px", wordBreak: "break-word" }}>{String(this.state.error?.message || this.state.error)}</p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ background: "#0f766e", color: "#fff", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 700, cursor: "pointer" }}>
            Reload GasBlend
          </button>
        </div>
      </main>
    );
  }
}
