import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : typeof error === 'string' && error.trim()
          ? error
          : 'Unexpected simulation error';
    return { hasError: true, message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#181d26] text-[#f4f1ea] p-6">
          <div className="max-w-md w-full rounded-xl border border-[#f4f1ea]/15 bg-[#202632] p-6 space-y-4">
            <h1 className="font-display text-xl font-bold">Campus Simulation Paused</h1>
            <p className="text-sm text-[#c7cdd6] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#e09f3e] text-[#181d26] text-sm font-semibold hover:bg-[#eab354] transition-colors"
            >
              Reload Campus
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
