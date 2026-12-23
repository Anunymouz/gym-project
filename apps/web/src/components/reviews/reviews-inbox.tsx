'use client';

import { useState, useTransition } from 'react';
import { ChatCircleText, CircleNotch, Flag, Star } from '@phosphor-icons/react';
import { MAX_REVIEW_REPLY_LENGTH, REPORT_REASONS, type ReceivedReview, type ReceivedReviews, type ReportReason } from '@bgym/shared';
import { loadReviews, removeReviewReply, replyToReview, reportReview, type ReviewSource } from '@/app/(dashboards)/review-actions';
import { Button } from '@/components/ui/button';
import { formatDate, initials } from '@/lib/format';
import { mediaSrc } from '@/lib/media';

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex gap-px">
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} weight={n <= Math.round(value) ? 'fill' : 'regular'} className={n <= Math.round(value) ? 'text-star' : 'text-[#C9CDE0]'} aria-hidden />)}
    </span>
  );
}

/** The reviews someone has received: the average, then each review with a public reply. */
export function ReviewsInbox({ source, initial, canReply }: { source: ReviewSource; initial: ReceivedReviews; canReply: boolean }) {
  // Page 1 comes fresh from the server after each change; older pages are added here.
  const [older, setOlder] = useState<{ reviews: ReceivedReview[]; nextCursor: string | null } | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const seen = new Set(initial.reviews.map((r) => r.id));
  const reviews = [...initial.reviews, ...(older?.reviews ?? []).filter((r) => !seen.has(r.id))];
  const nextCursor = older ? older.nextCursor : initial.nextCursor;
  const { rating, breakdown } = initial.summary;

  if (!rating) {
    return (
      <div className="grid place-items-center rounded-card border border-line bg-white px-6 py-14 text-center">
        <Star size={36} weight="duotone" className="text-violet" aria-hidden />
        <p className="mt-3 font-bold">No reviews yet</p>
        <p className="mt-1 max-w-sm text-mute">Only people who paid through BGYM can leave one. Reviews and your replies are public in the app.</p>
      </div>
    );
  }

  const more = () =>
    start(async () => {
      const res = await loadReviews(source, nextCursor!);
      setError(res.error ?? null);
      if (res.data) setOlder((o) => ({ reviews: [...(o?.reviews ?? []), ...res.data!.reviews], nextCursor: res.data!.nextCursor }));
    });
  const patch = (id: string, reply: ReceivedReview['reply']) => setOlder((o) => (o ? { ...o, reviews: o.reviews.map((r) => (r.id === id ? { ...r, reply } : r)) } : o));

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Average rating" className="flex flex-wrap items-center gap-x-10 gap-y-5 rounded-card border border-line bg-white p-5 sm:p-6">
        <div>
          <p className="text-5xl font-extrabold tabular-nums">{rating.average.toFixed(1)}</p>
          <div className="mt-2"><Stars value={rating.average} size={18} /></div>
          <p className="mt-1 text-sm text-mute">{rating.count} {rating.count === 1 ? 'review' : 'reviews'}</p>
        </div>
        <ul className="flex min-w-56 flex-1 flex-col gap-1.5">
          {[5, 4, 3, 2, 1].map((n) => (
            <li key={n} className="flex items-center gap-3 text-sm">
              <span className="w-12 text-mute">{n} {n === 1 ? 'star' : 'stars'}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-cloud" aria-hidden><span className="block h-full rounded-full bg-star" style={{ width: `${(breakdown[n - 1]! / rating.count) * 100}%` }} /></span>
              <span className="w-8 text-right font-semibold tabular-nums">{breakdown[n - 1]}</span>
            </li>
          ))}
        </ul>
      </section>

      {reviews.map((r) => <ReviewRow key={r.id} review={r} canReply={canReply} onReplied={(reply) => patch(r.id, reply)} />)}
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
      {nextCursor && <Button variant="secondary" disabled={pending} onClick={more} className="self-center">{pending && <CircleNotch size={16} className="animate-spin" aria-hidden />} Show older reviews</Button>}
    </div>
  );
}

function ReviewRow({ review: r, canReply, onReplied }: { review: ReceivedReview; canReply: boolean; onReplied: (reply: ReceivedReview['reply']) => void }) {
  const [mode, setMode] = useState<'view' | 'reply' | 'report'>('view');
  const [draft, setDraft] = useState('');
  const [reported, setReported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ error?: string }>, done: () => void) =>
    start(async () => {
      const res = await fn();
      setError(res.error ?? null);
      if (!res.error) {
        setMode('view');
        done();
      }
    });
  const open = (next: 'reply' | 'report') => {
    setError(null);
    setDraft(r.reply?.body ?? '');
    setMode(next);
  };
  const link = 'inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-sm font-bold hover:bg-cloud disabled:opacity-60';

  return (
    <article className="rounded-card border border-line bg-white p-5">
      <div className="flex items-start gap-3">
        {r.author.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- server-resized thumbnail
          <img src={mediaSrc(r.author.avatarUrl)} alt="" className="size-10 rounded-full object-cover" />
        ) : (
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-violet-50 text-sm font-bold text-violet" aria-hidden>{initials(r.author.name, '')}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-bold">{r.author.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-mute"><Stars value={r.rating} /> {formatDate(r.createdAt)}{r.edited && ' · edited'}{r.subject && ` · ${r.subject}`}</p>
        </div>
      </div>
      {r.body && <p className="mt-3 max-w-prose whitespace-pre-wrap">{r.body}</p>}

      {r.reply && mode !== 'reply' && (
        <div className="mt-4 max-w-prose rounded-control bg-cloud p-4">
          <p className="text-sm"><span className="font-bold">Your reply</span> <span className="text-mute">· {formatDate(r.reply.at)}</span></p>
          <p className="mt-1 whitespace-pre-wrap">{r.reply.body}</p>
        </div>
      )}

      {mode === 'reply' && (
        <form className="mt-4 flex max-w-prose flex-col gap-2" onSubmit={(e) => { e.preventDefault(); const body = draft.trim(); act(() => replyToReview(r.id, body), () => onReplied({ body, at: new Date().toISOString() })); }}>
          <label htmlFor={`reply-${r.id}`} className="text-sm font-bold">Your public reply</label>
          <textarea id={`reply-${r.id}`} autoFocus rows={3} required minLength={2} maxLength={MAX_REVIEW_REPLY_LENGTH} value={draft} onChange={(e) => setDraft(e.target.value)} className="w-full rounded-control border border-line bg-white p-3 outline-none focus:border-flare" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || draft.trim().length < 2}>{pending && <CircleNotch size={16} className="animate-spin" aria-hidden />} {r.reply ? 'Save reply' : 'Post reply'}</Button>
            <Button variant="secondary" disabled={pending} onClick={() => setMode('view')}>Cancel</Button>
          </div>
        </form>
      )}

      {mode === 'report' && (
        <fieldset className="mt-4 rounded-control bg-cloud p-4">
          <legend className="sr-only">Report this review</legend>
          <p className="text-sm font-bold">Why are you reporting it? The BGYM team will check. A low rating alone isn’t a reason to remove a review.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(Object.keys(REPORT_REASONS) as ReportReason[]).map((reason) => <Button key={reason} variant="secondary" disabled={pending} onClick={() => act(() => reportReview(r.id, reason), () => setReported(true))}>{REPORT_REASONS[reason]}</Button>)}
            <Button variant="secondary" disabled={pending} onClick={() => setMode('view')}>Cancel</Button>
          </div>
        </fieldset>
      )}

      {mode === 'view' && (
        <div className="mt-3 -ml-2.5 flex flex-wrap items-center gap-1">
          {canReply && <button type="button" disabled={pending} onClick={() => open('reply')} className={link}><ChatCircleText size={18} aria-hidden /> {r.reply ? 'Edit reply' : 'Reply'}</button>}
          {canReply && r.reply && <button type="button" disabled={pending} onClick={() => { if (confirm('Delete your reply?')) act(() => removeReviewReply(r.id), () => onReplied(null)); }} className={`${link} text-danger`}>Delete reply</button>}
          {reported ? <span role="status" className="px-2.5 text-sm font-semibold text-success">Reported. Thanks, we’ll check it.</span> : <button type="button" disabled={pending} onClick={() => open('report')} className={`${link} text-mute`}><Flag size={18} aria-hidden /> Report</button>}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
    </article>
  );
}
