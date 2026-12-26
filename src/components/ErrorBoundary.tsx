import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'حدث خطأ غير متوقع.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] p-6 text-center text-[#f3efe6]"
        >
          <div className="max-w-md rounded-xl border border-[#c9a96e]/30 bg-[#111318] p-6 shadow-2xl">
            <h1 className="font-display text-2xl font-bold text-[#e4c890]">
              حدث خطأ في الاتصال أو العرض
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#9b9588]">
              يرجى إعادة تحميل الصفحة للمتابعة. إذا تكررت المشكلة، تأكد من تسجيل الدخول بحساب Google الموثّق.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 cursor-pointer rounded-md bg-[#c9a96e] px-5 py-2 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b]"
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
