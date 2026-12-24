import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/ssr';

const portals = [
  { href: '/gym', title: 'Gyms', text: 'Members, check-ins, plans and payouts' },
  { href: '/trainer', title: 'Trainers', text: 'Your schedule, bookings and earnings' },
  { href: '/partner', title: 'Store partners', text: 'Orders, products and stock' },
  { href: '/admin', title: 'BGYM team', text: 'Approvals, payments and reports' },
] as const;

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col bg-[#121212] text-white scheme-dark">
      <section className="relative isolate flex min-h-[62dvh] flex-col justify-between px-5 py-6 sm:px-10 sm:py-8">
        <Image src="/photos/portal.jpg" alt="" fill priority sizes="100vw" className="-z-20 object-cover" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#121212] via-[#121212]/45 to-[#121212]/60" aria-hidden />
        <header className="flex items-center justify-between">
          <Image src="/brand/bgym-lockup-on-dark.svg" alt="BGYM" width={141} height={40} priority className="h-auto w-28 sm:w-[141px]" />
          <div className="flex items-center gap-1 sm:gap-3">
            <Link href="/apply" className="rounded-control px-3 py-3 text-sm font-bold whitespace-nowrap hover:bg-white/10 sm:px-5">
              List your gym
            </Link>
            <Link href="/sign-in" className="rounded-control bg-flare px-4 py-3 text-sm font-bold whitespace-nowrap text-on-flare hover:bg-flare-hover sm:px-5">
              Sign in
            </Link>
          </div>
        </header>
        <div className="mt-24">
          <h1 className="max-w-4xl font-display text-6xl leading-[0.95] text-balance sm:text-8xl">Run your gym, coaching or store on BGYM.</h1>
          <p className="mt-4 max-w-xl text-lg text-white/80">One place for the businesses that power BGYM members across Accra.</p>
        </div>
      </section>
      <nav aria-label="Dashboards" className="grid px-5 pt-4 pb-10 sm:grid-cols-2 sm:gap-x-10 sm:px-10">
        {portals.map(({ href, title, text }) => (
          <Link key={href} href={href} className="group flex items-center gap-4 border-t border-white/20 py-5">
            <span className="min-w-0 flex-1">
              <span className="block font-display text-3xl">{title}</span>
              <span className="block text-white/70">{text}</span>
            </span>
            <ArrowRight size={24} className="transition-transform group-hover:translate-x-1 group-hover:text-flare" aria-hidden />
          </Link>
        ))}
      </nav>
    </main>
  );
}
