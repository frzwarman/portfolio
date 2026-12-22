"use client";

import { Component, type ReactNode } from "react";

/** Goes round what a page can do without: if its file does not arrive, or it breaks, only it is missing. Without this, React takes the whole page down. */
export class Spare extends Component<{ onFail?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail?.();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
