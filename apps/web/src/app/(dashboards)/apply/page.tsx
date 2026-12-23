import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowLeft } from '@phosphor-icons/react/ssr';
import { getMe } from '@/lib/session.server';
import { ApplyForm } from './apply-form';
import { BrandMark } from '@/components/ui/brand-mark';

export const metadata: Metadata = { title: 'List your gym' };

export default function ApplyPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-lg">
        <Link href="/gym" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Back to the dashboard
        </Link>
        <div>
          <BrandMark />
          <h1 className="mt-4 font-display text-5xl">List your gym on BGYM</h1>
          <p className="mt-1 mb-6 text-mute">Start with the basics. Next you’ll add your hours, plans and payout account, then send it to us for review.</p>
          <Suspense>
            <Form />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function Form() {
  const me = await getMe();
  return <ApplyForm askName={!me.name} />;
}
