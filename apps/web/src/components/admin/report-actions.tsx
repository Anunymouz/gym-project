'use client';

import { useState, useTransition } from 'react';
import { CircleNotch } from '@phosphor-icons/react';
import type { ReportTarget } from '@bgym/shared';
import { dismissReport, removeReported, removeReportedReply } from '@/app/(dashboards)/admin-actions';

const NOUN: Record<ReportTarget, string> = { post: 'post', comment: 'comment', story: 'story', review: 'review' };

export function ReportActions({ reportId, targetType, targetId, hasReply }: { reportId: string; targetType: ReportTarget; targetId: string | null; hasReply?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (fn: () => Promise<{ error?: string }>) => start(async () => setError((await fn()).error ?? null));
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={pending} onClick={() => act(() => dismissReport(reportId))} className="h-10 rounded-control border-[1.5px] border-outline bg-surface px-3.5 text-sm font-bold hover:bg-soft">Dismiss</button>
        {targetId && hasReply && (
          <button type="button" disabled={pending} onClick={() => { if (confirm('Remove only the reply? The review stays, and all reports on it are closed.')) act(() => removeReportedReply(targetId)); }} className="h-10 rounded-control border-[1.5px] border-outline bg-surface px-3.5 text-sm font-bold text-danger hover:bg-danger-soft">Remove reply</button>
        )}
        {targetId && (
          <button type="button" disabled={pending} onClick={() => { if (confirm(`Remove this ${NOUN[targetType]} for everyone? All reports on it are closed.`)) act(() => removeReported(targetType, targetId)); }} className="inline-flex h-10 items-center gap-1.5 rounded-control bg-danger px-3.5 text-sm font-bold text-on-ink disabled:opacity-60">
            {pending && <CircleNotch size={16} className="animate-spin" aria-hidden />} Remove {NOUN[targetType]}
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
