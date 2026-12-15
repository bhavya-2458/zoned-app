import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error) {
    console.error('Zoned ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#121216] border border-[rgba(255,255,255,0.08)] p-6 space-y-4 text-center">
            <h1 className="zoned-wordmark text-3xl text-white">Zoned</h1>
            <p className="text-sm text-zinc-300">
              Something interrupted the player view. Your library and preferences are safe.
            </p>
            <p className="text-xs text-zinc-500 font-mono break-all">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#7B1E30] hover:bg-[#93263B] text-xs font-semibold text-white"
            >
              Reload Zoned
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
