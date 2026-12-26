'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { X } from '@phosphor-icons/react';
import type { StaffChallenge, StaffChallengePerson } from '@bgym/shared';
import { cancelChallenge, challengePeople } from '@/app/(dashboards)/gym-actions';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { ChallengeEditor } from './challenge-editor';

const PHASE = { live: ['success', 'Running'], upcoming: ['info', 'Coming up'], ended: ['neutral', 'Ended'] } as const;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The gym's challenges, newest first, with who's in each one. */
export function ChallengesManager({ challenges, manage, today }: { challenges: StaffChallenge[]; manage: boolean; today: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (challenges.length === 0) {
    return (
      <div className="flex flex-col items-start border-t border-line py-10">
        <p className="font-display text-2xl">No challenges yet</p>
        <p className="mt-1 max-w-prose text-mute">{manage ? 'Try “Train 20 days in a month”. Tell your members to find your gym in the BGYM app and join.' : 'Owners and managers can add one.'}</p>
      </div>
    );
  }
  return (
    <>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
      <ul className="divide-y divide-line border-y border-line">
        {challenges.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-10 gap-y-4 py-5">
            <div className="min-w-64 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl">{c.title}</h2>
                <Badge tone={PHASE[c.phase][0]}>{PHASE[c.phase][1]}</Badge>
              </div>
              <p className="text-sm text-mute">Train {days(c.goalDays)}, {formatDate(c.startsOn)} to {formatDate(c.endsOn)}</p>
              {c.prize && <p className="mt-1 text-sm"><span className="font-bold">Prize:</span> {c.prize}</p>}
            </div>
            <dl className="flex gap-8">
              {[['Joined', c.people], ['Reached the goal', c.finished]].map(([label, n]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-sm text-mute">{label}</dt>
                  <dd className="font-display text-4xl tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <People challenge={c} manage={manage} />
              {manage && <ChallengeEditor challenge={c} today={today} />}
              {manage && c.phase !== 'ended' && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Cancel “${c.title}”? It disappears from the app for everyone, with its leaderboard.`)) start(async () => setError((await cancelChallenge(c.id)).error ?? null));
                  }}
                  className="h-10 rounded-control px-3 text-sm font-bold text-danger hover:bg-danger-soft disabled:opacity-60"
                >
                  Cancel it
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The leaderboard, with how many days have nothing but the person's word. */
function People({ challenge: c, manage }: { challenge: StaffChallenge; manage: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [people, setPeople] = useState<StaffChallengePerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = (removeId?: string) =>
    start(async () => {
      const r = await challengePeople(c.id, removeId);
      if (r.people) setPeople(r.people);
      setError(r.error ?? null);
    });
  return (
    <>
      <button type="button" onClick={() => { dialog.current?.showModal(); load(); }} className="h-10 rounded-control border-[1.5px] border-outline px-3.5 text-sm font-bold hover:bg-soft">Leaderboard</button>
      <dialog ref={dialog} aria-labelledby={uid} className="m-auto max-h-[85vh] w-[min(92vw,560px)] rounded-card p-0 backdrop:bg-black/60">
        <div className="flex flex-col gap-3 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id={uid} className="font-display text-3xl">{c.title}</h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-soft"><X size={20} /></button>
          </div>
          <p className="text-sm text-mute">Days “on their word” are ones where they only tapped “I trained today”, with no BGYM workout or gym check-in. Check with your own records before giving a prize.</p>
          {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
          {!people && !error && <p className="py-4 text-mute">Loading…</p>}
          {people?.length === 0 && <p className="py-4 text-mute">Nobody has joined yet.</p>}
          <ol className="divide-y divide-line">
            {people?.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <span className="w-8 font-display text-2xl tabular-nums">{p.place}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{p.name}</span>
                  <span className="block text-sm text-mute">{days(p.days)}{p.selfLogged > 0 && `, ${p.selfLogged} on their word`}{p.days >= c.goalDays && '. Reached the goal'}</span>
                </span>
                {manage && (
                  <button type="button" disabled={pending} onClick={() => { if (confirm(`Take ${p.name} off this challenge? They can’t join it again.`)) load(p.id); }} className="h-10 rounded-control px-3 text-sm font-bold text-danger hover:bg-danger-soft disabled:opacity-60">Remove</button>
                )}
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </>
  );
}
