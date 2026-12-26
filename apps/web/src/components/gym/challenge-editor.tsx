'use client';

import { useActionState, useEffect, useId, useRef } from 'react';
import { CircleNotch, PencilSimple, Plus, X } from '@phosphor-icons/react';
import { MAX_CHALLENGE_GOAL, type StaffChallenge } from '@bgym/shared';
import { saveChallenge, type ChallengeFormState } from '@/app/(dashboards)/gym-actions';

const DAY = 86_400_000;
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Add a challenge, or edit one. After it starts, only its name and details can change. */
export function ChallengeEditor({ challenge: c, today }: { challenge?: StaffChallenge; today: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [state, action, pending] = useActionState(saveChallenge, {} as ChallengeFormState);
  useEffect(() => {
    if (state.ok) dialog.current?.close();
  }, [state]);

  const started = !!c && c.phase !== 'upcoming';
  const v = state.ok ? undefined : state.values;
  const field = 'h-11 w-full rounded-control border border-transparent bg-soft px-3 outline-none focus:border-flare aria-[invalid=true]:border-danger read-only:text-mute';
  const input = (name: 'title' | 'goalDays' | 'startsOn' | 'endsOn' | 'prize', label: string, value: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${uid}-${name}`} className="text-sm font-bold">{label}</label>
      <input id={`${uid}-${name}`} name={name} defaultValue={v?.[name] ?? value} aria-invalid={!!state.fieldErrors?.[name]} aria-describedby={`${uid}-${name}-error`} className={field} {...props} />
      {state.fieldErrors?.[name] && <p id={`${uid}-${name}-error`} className="text-sm font-semibold text-danger">{state.fieldErrors[name]}</p>}
    </div>
  );

  return (
    <>
      {c ? (
        <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex h-10 items-center gap-1.5 rounded-control bg-ink px-3.5 text-sm font-bold text-on-ink hover:opacity-85">
          <PencilSimple size={16} weight="bold" aria-hidden /> Edit
        </button>
      ) : (
        <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex h-11 items-center gap-2 rounded-control bg-flare px-4 text-sm font-bold text-on-flare hover:bg-flare-hover">
          <Plus size={20} weight="bold" aria-hidden /> New challenge
        </button>
      )}
      <dialog ref={dialog} aria-labelledby={uid} className="m-auto w-[min(92vw,480px)] rounded-card p-0 backdrop:bg-black/60">
        <form action={action} className="flex flex-col gap-4 p-6 text-left" noValidate>
          <div className="flex items-center justify-between">
            <h2 id={uid} className="font-display text-3xl">{c ? 'Edit challenge' : 'New challenge'}</h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid size-9 place-items-center rounded-full hover:bg-soft"><X size={20} /></button>
          </div>
          {c && <input type="hidden" name="challengeId" value={c.id} />}
          {started && <p className="text-sm text-mute">It has started, so only the name and details can change. People joined for this goal, these dates and this prize.</p>}
          {input('title', 'Name', c?.title ?? '', { maxLength: 60, placeholder: 'e.g. New year, 20 days' })}
          {input('goalDays', 'Days to train', String(c?.goalDays ?? 20), { type: 'number', min: 1, max: MAX_CHALLENGE_GOAL, readOnly: started })}
          <div className="grid grid-cols-2 gap-3">
            {input('startsOn', 'First day', c?.startsOn ?? today, { type: 'date', min: started ? undefined : today, readOnly: started })}
            {input('endsOn', 'Last day', c?.endsOn ?? plus(today, 29), { type: 'date', min: started ? undefined : today, readOnly: started })}
          </div>
          {input('prize', 'Prize (optional)', c?.prize ?? '', { maxLength: 120, placeholder: 'e.g. A free month for the winner', readOnly: started })}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-details`} className="text-sm font-bold">Details (optional)</label>
            <textarea id={`${uid}-details`} name="details" defaultValue={v?.details ?? c?.details ?? ''} maxLength={400} rows={3} placeholder="Who it’s for, how the winner is chosen…" className="w-full rounded-control border border-transparent bg-soft px-3 py-2 outline-none focus:border-flare" />
          </div>
          {state.error && <p role="alert" className="text-sm font-semibold text-danger">{state.error}</p>}
          <button type="submit" disabled={pending} className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-flare font-bold text-on-flare hover:bg-flare-hover disabled:opacity-70">
            {pending && <CircleNotch size={20} className="animate-spin" aria-hidden />}
            {c ? 'Save changes' : 'Add challenge'}
          </button>
        </form>
      </dialog>
    </>
  );
}
