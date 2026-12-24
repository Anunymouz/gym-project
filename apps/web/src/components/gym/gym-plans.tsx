import { feeFor, formatGhs, formatPercent, pesewas, planPeriodLabel, type StaffGym, type StaffPlan } from '@bgym/shared';
import { setPlanActive } from '@/app/(dashboards)/gym-actions';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { canManagePlans, getGymFee } from '@/lib/session.server';
import { PlanEditor } from './plan-editor';

/** `role` is null for the BGYM team, who can look but not change a gym's plans. */
export async function GymPlans({ gym }: { gym: Pick<StaffGym, 'id' | 'name'> & { role: StaffGym['role'] | null } }) {
  const [plans, fee] = await Promise.all([api<StaffPlan[]>(`/v1/staff/gyms/${gym.id}/plans`), getGymFee(gym.id)]);
  const admin = gym.role === null;
  const manage = canManagePlans(gym);

  return (
    <div className="flex flex-col gap-5">
      {!admin && <PageHeader
        title="Plans"
        subtitle={manage ? 'What members can buy in the BGYM app. Changes show in the app straight away.' : 'Only owners and managers can change plans.'}
        actions={manage ? <PlanEditor mode="create" feeBps={fee.bps} /> : undefined}
      />}

      {plans.length === 0 ? (
        <div className="flex flex-col items-start border-t border-line py-10">
          <p className="font-display text-2xl">No plans yet</p>
          <p className="mt-1 text-mute">{admin ? `${gym.name} hasn’t added a plan, so members can’t join it in the app.` : <>Add a plan so members can join {gym.name} in the app.</>}</p>
        </div>
      ) : (
        <ul className="grid gap-x-12 gap-y-8 md:grid-cols-2 2xl:grid-cols-3">
          {plans.map((p) => (
            <li key={p.id} className={p.isActive ? 'flex flex-col border-t border-line pt-5' : 'flex flex-col border-t border-line pt-5 opacity-60'}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-2xl font-display">{p.name}</h2>
                  <p className="text-sm text-mute">{planPeriodLabel(p.durationDays)}</p>
                </div>
                <Badge tone={p.isActive ? 'success' : 'info'}>{p.isActive ? 'On sale' : 'Paused'}</Badge>
              </div>
              <p className="mt-3 text-5xl font-display tabular-nums">{formatGhs(pesewas(p.pricePesewas))}</p>
              <p className="mt-1.5 text-sm text-mute">{admin ? 'The gym receives' : 'You receive'} <span className="font-bold text-ink">{formatGhs(pesewas(p.pricePesewas - feeFor(p.pricePesewas, fee.bps)))}</span> per sale</p>
              {p.description && <p className="mt-2 text-sm text-mute">{p.description}</p>}
              <p className="mt-3 text-sm font-semibold">{p.activeMembers} active {p.activeMembers === 1 ? 'member' : 'members'}</p>
              {manage && (
                <div className="mt-auto flex gap-2 pt-4">
                  <PlanEditor mode="edit" plan={p} feeBps={fee.bps} />
                  <form action={setPlanActive}>
                    <input type="hidden" name="planId" value={p.id} />
                    <input type="hidden" name="isActive" value={String(!p.isActive)} />
                    <button type="submit" className="h-10 rounded-control border-[1.5px] border-outline px-3.5 text-sm font-bold hover:bg-soft">
                      {p.isActive ? 'Pause sales' : 'Put on sale'}
                    </button>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-mute">
        BGYM’s fee is {formatPercent(fee.bps)} of each sale{fee.source === 'gym' ? admin ? ' (a special rate)' : ' (your special rate)' : ''}; Paystack’s processing fee also comes out of {admin ? 'the gym’s' : 'your'} share. {manage && 'Pausing a plan stops new sales. Members who already paid keep their access until their end date.'}
      </p>
    </div>
  );
}
