import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import App from './App';
import './index.css';
import i18n from './i18n/config';
import { initSentry } from './lib/sentry';

initSentry();

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <Sentry.ErrorBoundary
        fallback={
          <div className="min-h-screen bg-steel-50 flex items-center justify-center p-6 text-center">
            <div className="max-w-sm bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <h1 className="text-lg font-extrabold text-steel-900">
                {i18n.t('common.error')}
              </h1>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[48px] px-5 rounded-lg bg-brand-600 text-white font-bold text-sm"
              >
                {i18n.t('common.retry')}
              </button>
            </div>
          </div>
        }
      >
        <App />
      </Sentry.ErrorBoundary>
    </React.StrictMode>
  );
}
