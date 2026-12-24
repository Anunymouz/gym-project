import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  return (
    <main className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <div className="relative isolate flex h-56 shrink-0 flex-col justify-between bg-[#121212] p-5 text-white sm:p-10 lg:h-auto">
        <Image src="/photos/portal.jpg" alt="" fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="-z-20 object-cover" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#121212]/90 to-[#121212]/40" aria-hidden />
        <Link href="/" className="self-start"><Image src="/brand/bgym-lockup-on-dark.svg" alt="BGYM" width={127} height={36} priority /></Link>
        <p className="max-w-lg font-display text-4xl text-balance lg:text-7xl lg:leading-[0.95]">Your gym floor, from the front desk.</p>
      </div>
      <div className="flex flex-1 flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Suspense fallback={<Heading applying={false} />}>
            <Form searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<'/sign-in'>['searchParams'] }) {
  const { next } = await searchParams;
  return (
    <>
      <Heading applying={next === '/apply'} />
      <SignInForm next={typeof next === 'string' ? next : ''} />
    </>
  );
}

/** Gym owners who tapped "List your gym" have no account yet: the same email code creates one. */
function Heading({ applying }: { applying: boolean }) {
  return (
    <>
      <h1 className="font-display text-5xl">{applying ? 'List your gym' : 'Sign in'}</h1>
      <p className="mt-2 text-mute">{applying ? 'Start with your email. New to BGYM? We’ll set up your account as you go.' : 'For gyms, trainers, store partners and the BGYM team.'}</p>
    </>
  );
}
