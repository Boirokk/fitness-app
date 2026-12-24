import '@fontsource-variable/figtree';
import './styles.css';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App.tsx';

/** Keeps one broken screen from leaving a blank page in the middle of a workout. */
class CrashGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash">
        <h1>This screen stopped working</h1>
        <p>Your recorded sets and timers are saved. Reload to carry on.</p>
        <div className="wrap"><button type="button" className="btn primary lg" onClick={() => window.location.reload()}>Reload</button><a className="btn lg" href="/">Go to Today</a></div>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><CrashGuard><BrowserRouter><App /></BrowserRouter></CrashGuard></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js').catch(() => { /* not available over plain HTTP */ });
