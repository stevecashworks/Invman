'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { parseFriendlyError } from '@/lib/firestoreErrors';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: parseFriendlyError(error, 'An unexpected error occurred in the interface.'),
    };
  }

  componentDidCatch(error: Error): void {
    console.error('INVMAN UI ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 text-red-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-semibold text-[#0F172A]">Something interrupted this view</h1>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
