/**
 * @file src/components/ErrorBoundary.tsx
 * Top-level React error boundary providing a clean recovery reload button without losing IndexedDB data.
 */
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#16181A] text-[#F0F2F4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#1D2023] border border-white/[0.08] rounded-lg p-6 text-center">
            <div className="mx-auto mb-4 w-11 h-11 rounded-md bg-[#24282C] flex items-center justify-center text-[#E3B864]">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="text-base font-semibold text-[#F0F2F4] mb-2">
              Unable to load archive
            </h1>
            <p className="text-sm text-[#9CA3AC] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md btn-primary cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
