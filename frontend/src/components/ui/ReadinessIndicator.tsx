import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icons';

export type ReadinessSummary = { ready: boolean; warnings: number } | null | undefined;
export type ReadinessState = 'ready' | 'review' | 'unknown';

const TONE_CLASSES: Record<ReadinessState, string> = {
  ready: 'text-success',
  review: 'text-warning',
  unknown: 'text-secondary',
};

const ICON_NAMES: Record<ReadinessState, IconName> = {
  ready: 'check',
  review: 'warning',
  unknown: 'circle-dot',
};

export function readinessState(readiness: ReadinessSummary): ReadinessState {
  if (!readiness) return 'unknown';
  return readiness.ready ? 'ready' : 'review';
}

export function readinessLabel(
  readiness: ReadinessSummary,
  { showCount = true }: { showCount?: boolean } = {},
): string {
  const state = readinessState(readiness);
  if (state === 'ready') return 'Ready to teach';
  if (state === 'review') {
    const warnings = readiness?.warnings ?? 0;
    return showCount && warnings > 0 ? `${warnings} to review` : 'Needs review';
  }
  return 'Readiness unavailable';
}

export function ReadinessIndicator({
  readiness,
  compact = false,
  showCount = true,
  size,
  className = '',
}: {
  readiness: ReadinessSummary;
  compact?: boolean;
  showCount?: boolean;
  size?: number;
  className?: string;
}): ReactNode {
  const state = readinessState(readiness);
  const label = readinessLabel(readiness, { showCount });
  const tone = TONE_CLASSES[state];
  const icon = (
    <Icon name={ICON_NAMES[state]} size={size ?? (compact ? 11 : 15)} />
  );

  if (compact) {
    return (
      <span
        className={`inline-flex shrink-0 items-center ${tone} ${className}`.trim()}
        role="img"
        aria-label={label}
        title={label}
        data-readiness={state}
      >
        {icon}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 ${tone} ${className}`.trim()}
      data-readiness={state}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}
