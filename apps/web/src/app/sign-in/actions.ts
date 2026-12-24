'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { emailSchema, otpCodeSchema, type AuthSession, type RequestEmailCodeResponse } from '@bgym/shared';
import { ApiError, publicApi } from '@/lib/api.server';
import { writeSession } from '@/lib/auth/cookies';
import { canOpen, homeFor } from '@/lib/consoles';
import type { DashboardId } from '@/lib/dashboards';

export type SignInState =
  | { step: 'email'; error?: string; email?: string }
  | { step: 'code'; email: string; error?: string; resent?: boolean };

/**
 * The page they were trying to open, if it's one of this site's dashboards (prevents open
 * redirects) and one they can use; otherwise their own dashboard.
 */
function landing(value: FormDataEntryValue | null, roles: readonly string[]): string {
  const next = typeof value === 'string' ? value : '';
  if (next === '/apply') return next;
  const id = /^\/(gym|trainer|partner|admin)(\/[a-z0-9-]*)*$/.exec(next)?.[1] as DashboardId | undefined;
  return id && canOpen(roles, id) ? next : homeFor(roles);
}

export async function requestCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse(form.get('email'));
  if (!parsed.success) return { step: 'email', error: parsed.error.issues[0]?.message ?? 'Enter a valid email address', email: String(form.get('email') ?? '') };
  try {
    await publicApi<RequestEmailCodeResponse>('/v1/auth/email/request', { method: 'POST', body: JSON.stringify({ email: parsed.data }) });
    return { step: 'code', email: parsed.data, resent: form.get('resend') === '1' };
  } catch (err) {
    return { step: 'email', email: parsed.data, error: err instanceof ApiError ? err.message : 'Something went wrong.' };
  }
}

export async function verifyCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = emailSchema.safeParse(form.get('email'));
  if (!email.success) return { step: 'email', error: 'Start again with your email.' };
  const code = otpCodeSchema.safeParse(String(form.get('code') ?? '').replace(/\D/g, ''));
  if (!code.success) return { step: 'code', email: email.data, error: 'Enter the 6-digit code.' };

  let session: AuthSession;
  try {
    session = await publicApi<AuthSession>('/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: email.data, code: code.data }) });
  } catch (err) {
    return { step: 'code', email: email.data, error: err instanceof ApiError ? err.message : 'Something went wrong.' };
  }
  writeSession(await cookies(), session);
  redirect(landing(form.get('next'), session.user.roles));
}
