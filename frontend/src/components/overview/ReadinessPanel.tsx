import type { LessonReadiness } from '../../domain/readiness';
import { Icon } from '../ui/Icons';

export function ReadinessPanel({
  report,
  onReview,
}: {
  report: LessonReadiness;
  onReview: (segmentId: string) => void;
}) {
  const warnings = report.issues.filter((issue) => issue.severity === 'warning');
  const infos = report.issues.filter((issue) => issue.severity === 'info');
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
            : `${warnings.length} ${warnings.length === 1 ? 'thing' : 'things'} to review`}
        </p>
        {ready && infos.length > 0 ? (
          <span className="text-[11px] text-secondary">
            · {infos.length} {infos.length === 1 ? 'note' : 'notes'}
          </span>
        ) : null}
      </div>

      {report.issues.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {report.issues.map((issue) => (
            <li key={issue.id} className="flex items-start gap-2 text-xs">
              <Icon
                name={issue.severity === 'warning' ? 'warning' : 'circle-dot'}
                size={12}
                className={`mt-0.5 shrink-0 ${
                  issue.severity === 'warning' ? 'text-warning' : 'text-secondary'
                }`}
              />
              <span className="min-w-0 flex-1 leading-relaxed">
                {issue.segmentTitle ? (
                  <span className="font-medium">{issue.segmentTitle}: </span>
                ) : null}
                <span className={issue.severity === 'warning' ? 'text-primary' : 'text-secondary'}>
                  {issue.message}
                </span>
              </span>
              {issue.segmentId ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm shrink-0"
                  onClick={() => onReview(issue.segmentId!)}
                >
                  Review
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-secondary">
          Time, assignments, capacity, prompts, and instructions check out.
        </p>
      )}
    </section>
  );
}
