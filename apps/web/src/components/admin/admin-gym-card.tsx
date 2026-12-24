import Link from 'next/link';
import { ArrowSquareOut, CheckCircle, MapPin, Phone, UserCircle, WarningCircle } from '@phosphor-icons/react/ssr';
import { formatGhs, pesewas, planPeriodLabel, type AdminGym } from '@bgym/shared';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { mediaSrc } from '@/lib/media';
import { GymDecision } from './gym-decision';
import { GymFeeEditor } from './gym-fee-editor';

export const gymStatus: Record<AdminGym['status'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Live', tone: 'success' },
  pending_review: { label: 'Waiting for review', tone: 'warning' },
  draft: { label: 'Draft', tone: 'info' },
  suspended: { label: 'Paused', tone: 'danger' },
};

/** Everything the BGYM team needs to decide on a gym, with the decision buttons. */
export function AdminGymCard({ gym, defaultFeeBps }: { gym: AdminGym; defaultFeeBps: number }) {
  return (
    <article className="border-t border-line pt-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-display"><Link href={`/admin/gyms/${gym.id}`} className="hover:underline">{gym.name}</Link></h2>
            <Badge tone={gymStatus[gym.status].tone}>{gymStatus[gym.status].label}</Badge>
          </div>
          <p className="text-sm text-mute">
            {gym.addressText}, {gym.submittedAt ? `sent ${formatDate(gym.submittedAt)}` : `created ${formatDate(gym.createdAt)}`}
          </p>
        </div>
        <AdminGymDecision gym={gym} />
      </div>
      <AdminGymDetails gym={gym} defaultFeeBps={defaultFeeBps} />
    </article>
  );
}

export const AdminGymDecision = ({ gym }: { gym: AdminGym }) => <GymDecision gymId={gym.id} gymName={gym.name} status={gym.status} canApprove={gym.payoutReady && gym.plans.some((p) => p.isActive) && gym.photos.length > 0} />;

/** Photos, contact, location, payout state, BGYM's fee and plans. */
export function AdminGymDetails({ gym, defaultFeeBps }: { gym: AdminGym; defaultFeeBps: number }) {
  const mapUrl = `https://www.google.com/maps?q=${gym.location.lat},${gym.location.lng}`;
  return (
    <div>

      {gym.photos.length > 0 ? (
        <ul className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label={`${gym.name} photos`}>
          {gym.photos.map((src, i) => (
            <li key={src} className="shrink-0">
              <a href={mediaSrc(src.replace('_t.webp', '.webp'))} target="_blank" rel="noopener noreferrer" aria-label={`Open photo ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- server-resized thumbnail */}
                <img src={mediaSrc(src)} alt="" width={160} height={120} loading="lazy" className="h-[90px] w-[120px] rounded-control object-cover" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm font-semibold text-danger">No photos yet</p>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-1.5 text-sm">
          <p className="inline-flex items-center gap-1.5"><UserCircle size={18} className="text-mute" aria-hidden /> {gym.owner ? `${gym.owner.name ?? 'No name'}, ${gym.owner.email}` : 'No owner'}</p>
          {gym.phone && <p className="inline-flex items-center gap-1.5"><Phone size={18} className="text-mute" aria-hidden /> <a href={`tel:${gym.phone}`} className="hover:underline">{gym.phone}</a></p>}
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-flare-text hover:underline">
            <MapPin size={18} aria-hidden /> Check location on Google Maps <ArrowSquareOut size={14} aria-hidden />
          </a>
          <p className={`inline-flex items-center gap-1.5 font-semibold ${gym.payoutReady ? 'text-success' : 'text-danger'}`}>
            {gym.payoutReady ? <CheckCircle size={18} weight="fill" aria-hidden /> : <WarningCircle size={18} weight="fill" aria-hidden />}
            {gym.payoutReady ? 'Payout account connected' : 'No payout account yet'}
          </p>
          <GymFeeEditor gymId={gym.id} gymName={gym.name} feeBps={gym.feeBps} defaultBps={defaultFeeBps} />
        </div>
        <p className="text-sm text-ink/80 md:col-span-1">{gym.description ?? <span className="text-mute">No description</span>}</p>
        <ul className="flex flex-col gap-1 text-sm">
          {gym.plans.length === 0 && <li className="text-mute">No plans</li>}
          {gym.plans.map((p) => (
            <li key={p.name} className={p.isActive ? 'flex justify-between gap-2' : 'flex justify-between gap-2 text-mute line-through'}>
              <span>{p.name} <span className="text-mute">{planPeriodLabel(p.durationDays)}</span></span>
              <span className="font-bold tabular-nums">{formatGhs(pesewas(p.pricePesewas))}</span>
            </li>
          ))}
        </ul>
      </div>
      {gym.reviewNote && <p className="mt-4 rounded-control bg-soft p-3 text-sm"><span className="font-bold">Last note to the owner:</span> {gym.reviewNote}</p>}
    </div>
  );
}
