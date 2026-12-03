import type { LessonReadiness } from '../../domain/readiness';
import { Icon } from '../ui/Icons';

export function ReadinessPanel({
  report,
  onReview,
}: {
  report: LessonReadiness;
  onReview: (segmentId: string) => void;
}) {
  const ready = report.ready;

  return (
    <section
      className={`mt-4 rounded-md border bg-surface p-3 print:hidden ${
        ready ? 'border-default' : 'border-warning/40'
      }`}
      aria-label="Ready to teach check"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Icon
          name={ready ? 'check' : 'warning'}
          size={15}
          className={ready ? 'text-success' : 'text-warning'}
        />
        <p className="text-sm font-medium">
          {ready
            ? 'Ready to teach'
            : `${report.warnings} ${report.warnings === 1 ? 'thing' : 'things'} to review`}
        </p>
        {report.info > 0 ? (
          <span className="text-[11px] text-secondary">
            · {report.info} {report.info === 1 ? 'note' : 'notes'}
          </span>
        ) : null}
      </div>

      {report.issues.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {report.issues.map((issue) => {
            const segmentId = issue.segmentId;
            return (
              <li key={issue.id} className="flex items-start gap-2 text-xs">
                <Icon
                  name={issue.severity === 'warning' ? 'warning' : 'circle-dot'}
                  size={12}
                  className={`mt-0.5 shrink-0 ${
                    issue.severity === 'warning' ? 'text-warning' : 'text-secondary'
                  }`}
                />
                <span className="min-w-0 flex-1 leading-relaxed">
                  <span className="sr-only">
                    {issue.severity === 'warning' ? 'Warning: ' : 'Note: '}
                  </span>
                  {issue.segmentTitle ? (
                    <span className="font-medium">{issue.segmentTitle}: </span>
                  ) : null}
                  <span
                    className={issue.severity === 'warning' ? 'text-primary' : 'text-secondary'}
                  >
                    {issue.message}
                  </span>
                </span>
                {segmentId ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm shrink-0"
                    aria-label={`Review ${issue.segmentTitle ?? 'segment'}`}
                    onClick={() => onReview(segmentId)}
                  >
                    Review
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-secondary">
          Time, assignments, capacity, prompts, and instructions check out.
        </p>
      )}
    </section>
  );
}
