import type { Metadata } from 'next';
import { Suspense } from 'react';
import { UnsubscribeForm } from './unsubscribe-form';
import { BrandMark } from '@/components/ui/brand-mark';

export const metadata: Metadata = { title: 'Email settings', referrer: 'no-referrer' };

export default function UnsubscribePage({ searchParams }: PageProps<'/unsubscribe'>) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <BrandMark />
        <Suspense>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<'/unsubscribe'>['searchParams'] }) {
  const { t } = await searchParams;
  return <UnsubscribeForm token={typeof t === 'string' ? t : ''} />;
}
