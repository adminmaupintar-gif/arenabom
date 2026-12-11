import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Terjadi kesalahan tidak terduga.',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Caught application error:', error, errorInfo);
  }

  private formatFriendlyMessage(raw: string): string {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.operationType) {
        return `Gagal memproses data cloud (${parsed.operationType} pada ${parsed.path || 'database'}): ${parsed.error}`;
      }
    } catch {
      // bukan JSON FirestoreErrorInfo
    }
    return raw;
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen flex items-center justify-center bg-slate-950 text-white p-6 select-none">
          <div className="max-w-md w-full bg-slate-900 border-4 border-rose-500 rounded-3xl p-6 text-center shadow-2xl space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8 text-rose-400" />
            </div>
            <h2 className="text-xl font-black text-rose-300">Ups, Terjadi Kendala!</h2>
            <p className="text-xs text-slate-300 leading-relaxed break-words">
              {this.formatFriendlyMessage(this.state.errorMessage)}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-2xl text-sm flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Muat Ulang Arena</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
