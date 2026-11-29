import { Component, type ErrorInfo, type ReactNode } from 'react';
import { serializeLesson } from '../../domain/serialize';
import type { Lesson } from '../../domain/types';
import { downloadText } from '../../lib/download';
import { slugify } from '../../lib/format';
import { BUILD_ID } from '../../lib/pilot';
import { currentLessonDocument } from '../../stores/lessonStore';
import { Icon } from '../ui/Icons';

interface State {
  error: Error | null;
  recoveryLesson: Lesson | null;
  recoveryNote: string | null;
  recoveryError: string | null;
  copyState: 'idle' | 'copied' | 'failed';
}

/**
 * Last-resort containment. It must not use Router hooks or the normal page
 * shell because either may be the thing that failed. The in-memory lesson is
 * captured before the editor's close cleanup can clear it.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {
    error: null,
    recoveryLesson: null,
    recoveryNote: null,
    recoveryError: null,
    copyState: 'idle',
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    let recoveryLesson: Lesson | null = null;
    try {
      recoveryLesson = currentLessonDocument();
    } catch {
      // The store itself may be unavailable; the fallback still renders.
    }
    return { error, recoveryLesson };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[LeViz] Unhandled UI error', error, info);
  }

  private details(): string {
    const error = this.state.error;
    const route =
      typeof window === 'undefined' ? 'unknown' : window.location.hash || window.location.pathname;
    const userAgent = typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent;
    return [
      'LeViz error report',
      `Build: ${BUILD_ID}`,
      `Route: ${route}`,
      `Time: ${new Date().toISOString()}`,
      `User agent: ${userAgent}`,
      '',
      `${error?.name ?? 'Error'}: ${error?.message ?? 'Unknown error'}`,
      error?.stack ?? '',
    ].join('\n');
  }

  private downloadRecovery = (): void => {
    try {
      const lesson = this.state.recoveryLesson;
      if (!lesson) {
        this.setState({ recoveryError: 'No lesson is open in this tab.', recoveryNote: null });
        return;
      }
      downloadText(
        `${slugify(lesson.title || 'lesson')}-recovery.leviz.json`,
        serializeLesson(lesson),
      );
      this.setState({ recoveryNote: 'Recovery copy downloaded.', recoveryError: null });
    } catch (cause) {
      this.setState({
        recoveryError: cause instanceof Error ? cause.message : 'Could not create a recovery copy.',
        recoveryNote: null,
      });
    }
  };

  private copyDetails = async (): Promise<void> => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard is unavailable.');
      await navigator.clipboard.writeText(this.details());
      this.setState({ copyState: 'copied' });
    } catch {
      this.setState({ copyState: 'failed' });
    }
  };

  private backToLessons = (): void => {
    window.location.hash = '#/';
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    const details = this.details();

    return (
      <main className="flex min-h-full flex-col items-center justify-center bg-page px-6 py-16">
        <div className="w-full max-w-xl">
          <p className="section-label">LeViz</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Something went wrong.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-secondary">
            Your lesson has not been deleted. It is still in this browser. If you can,
            download a recovery copy before reloading, then send the error details through
            the feedback form.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={this.downloadRecovery}>
              <Icon name="download" size={14} />
              Download recovery copy
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
              Reload page
            </button>
            <button type="button" className="btn btn-secondary" onClick={this.backToLessons}>
              Back to lessons
            </button>
          </div>

          {this.state.recoveryNote ? (
            <p className="mt-3 text-xs text-success">{this.state.recoveryNote}</p>
          ) : null}
          {this.state.recoveryError ? (
            <p className="mt-3 text-xs text-danger" role="alert">
              {this.state.recoveryError}
            </p>
          ) : null}

          <details className="mt-6 rounded-md border border-default bg-surface p-3">
            <summary className="cursor-pointer text-xs font-medium text-secondary">
              Error details
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed text-secondary">
              {details}
            </pre>
            <button
              type="button"
              className="btn btn-ghost btn-sm mt-2"
              onClick={() => void this.copyDetails()}
            >
              {this.state.copyState === 'copied'
                ? 'Copied'
                : this.state.copyState === 'failed'
                  ? 'Copy failed — select the text above'
                  : 'Copy error details'}
            </button>
          </details>
        </div>
      </main>
    );
  }
}
