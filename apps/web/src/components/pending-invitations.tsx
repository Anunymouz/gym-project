'use client';

import { useState, useTransition } from 'react';
import { CircleNotch, EnvelopeOpen } from '@phosphor-icons/react';
import { GYM_ROLE_LABELS, type MyInvitation } from '@bgym/shared';
import { respondToInvitation } from '@/app/(dashboards)/actions';

/** Invitations waiting for the signed-in person, shown at the top of the gym dashboard. */
export function PendingInvitations({ invitations, askName }: { invitations: MyInvitation[]; askName: boolean }) {
  const [name, setName] = useState({ firstName: '', lastName: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const respond = (id: string, accept: boolean) => {
    setBusy(id);
    start(async () => {
      const res = await respondToInvitation(id, accept, askName && accept ? name : undefined);
      setError(res.error ?? null);
      setBusy(null);
    });
  };

  return (
    <div className="mb-6 flex flex-col gap-3">
      {invitations.map((inv) => (
        <section key={inv.id} className="flex flex-wrap items-center gap-4 rounded-card bg-link-soft p-5">
          <span className="grid size-12 shrink-0 place-items-center rounded-card bg-surface text-link"><EnvelopeOpen size={26} weight="duotone" aria-hidden /></span>
          <div className="min-w-[60%] flex-1 sm:min-w-0">
            <h2 className="text-2xl font-display">Join {inv.gymName}</h2>
            <p className="text-sm text-ink/80">{inv.invitedBy ?? 'The gym'} invited you as <span className="font-bold">{GYM_ROLE_LABELS[inv.role]}</span>, {inv.gymArea}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {askName && (
              <>
                <label htmlFor={`first-${inv.id}`} className="sr-only">First name</label>
                <input id={`first-${inv.id}`} value={name.firstName} onChange={(e) => setName({ ...name, firstName: e.target.value })} placeholder="First name" autoComplete="given-name" maxLength={30} className="h-11 w-36 rounded-control border border-transparent bg-soft px-3 outline-none focus:border-flare" />
                <label htmlFor={`last-${inv.id}`} className="sr-only">Last name</label>
                <input id={`last-${inv.id}`} value={name.lastName} onChange={(e) => setName({ ...name, lastName: e.target.value })} placeholder="Last name" autoComplete="family-name" maxLength={30} className="h-11 w-36 rounded-control border border-transparent bg-soft px-3 outline-none focus:border-flare" />
              </>
            )}
            <button type="button" disabled={busy !== null} onClick={() => respond(inv.id, false)} className="h-11 rounded-control border-[1.5px] border-outline bg-surface px-4 text-sm font-bold hover:bg-soft">Decline</button>
            <button type="button" disabled={busy !== null} onClick={() => respond(inv.id, true)} className="inline-flex h-11 items-center gap-2 rounded-control bg-flare px-5 text-sm font-bold text-on-flare hover:bg-flare-hover disabled:opacity-70">
              {busy === inv.id && <CircleNotch size={18} className="animate-spin" aria-hidden />} Accept
            </button>
          </div>
        </section>
      ))}
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
