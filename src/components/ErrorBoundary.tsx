import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Unexpected application error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Basalt Desktop render error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
        <div className="max-w-md space-y-2 rounded-lg border border-border bg-card p-6">
          <h1 className="text-base font-semibold">Basalt Desktop</h1>
          <p className="font-mono text-xs text-muted-foreground break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="mt-2 inline-flex cursor-pointer items-center rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
}
