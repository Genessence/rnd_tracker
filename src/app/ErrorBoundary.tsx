// Phase 05 (5F): an unexpected page error never leaves a blank app. The route boundary keeps the shell and offers
// Reload / Return to workspace; the root boundary (shell itself failed) also offers an explicit demo reset. The error
// goes to the browser console for diagnosis; no stack trace is shown to users.
import { Component, type ReactNode } from 'react';
import { button } from '../design';

interface Props { children: ReactNode; home: string; root?: boolean }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error) { console.error('[R&D Control Tower] page error', error); }
  render() {
    if (!this.state.error) return this.props.children;
    const go = (hash: string) => { window.location.hash = hash; window.location.reload(); };
    return (
      <div role="alert" className={this.props.root ? 'grid min-h-screen place-items-center bg-background p-6' : 'py-16'}>
        <div className="mx-auto flex max-w-md flex-col items-start gap-3">
          <h1 className="text-section text-foreground">This page could not be shown</h1>
          <p className="text-body text-foreground-secondary">Reload the page or return to your workspace. Demo data is not changed.</p>
          {import.meta.env.DEV && <pre className="max-w-full whitespace-pre-wrap break-words rounded-input border border-border bg-surface p-2 font-mono text-meta text-foreground-secondary">{this.state.error.message}</pre>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button('primary')} onClick={() => window.location.reload()}>Reload page</button>
            <button type="button" className={button('secondary')} onClick={() => go(`#${this.props.home}`)}>Return to workspace</button>
            {this.props.root && (
              <button type="button" className={button('ghost')} onClick={() => { try { localStorage.removeItem('rd-control-tower'); } catch { /* ignore */ } go('#/'); }}>
                Reset demo data
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
