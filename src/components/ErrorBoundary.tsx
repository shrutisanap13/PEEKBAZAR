import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Peekbazar UI ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center shadow-sm space-y-4">
            <span className="material-symbols-outlined text-5xl text-error">error</span>
            <h1 className="text-xl font-bold text-on-surface">
              Something went wrong / काहीतरी चूक झाली
            </h1>
            <p className="text-sm text-on-surface-variant">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container"
            >
              Reload App / पुन्हा लोड करा
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
