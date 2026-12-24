import { z } from 'zod';
import type { Role } from './schemas.js';

export type AdminPaymentType = 'membership' | 'trainer_session' | 'trainer_package' | 'store_order';

/** The BGYM team's home page: what needs doing, and how the platform is going (Accra time = UTC). */
export interface AdminOverview {
  /** Things only the BGYM team can move along. */
  waiting: { gyms: number; products: number; reports: number; /** BGYM's own store orders still to be delivered. */ orders: number };
  people: { total: number; newThisMonth: number; /** With a gym membership that is running today. */ withMembership: number };
  gymsLive: number;
  trainersLive: number;
  /** Successful payments this calendar month. BGYM's share is what it keeps (fees, commission, delivery, its own products). */
  money: Record<'memberships' | 'trainers' | 'store', { payments: number; paidPesewas: number; bgymPesewas: number }>;
  /** Successful check-ins at every gym, the last 7 days, oldest first. */
  checkInsByDay: Array<{ date: string; count: number }>;
  recentPayments: Array<{ id: string; type: AdminPaymentType; payer: string; /** The gym, trainer or order it was for. */ detail: string | null; amountPesewas: number; paidAt: string }>;
}

export const ADMIN_PEOPLE_PAGE = 50;

export const adminPeopleQuerySchema = z.object({
  /** joined: has a running gym membership. none: doesn't. work: gym staff, trainers, store partners and the BGYM team. */
  filter: z.enum(['all', 'joined', 'none', 'work']).default('all'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type AdminPeopleQuery = z.output<typeof adminPeopleQuerySchema>;

export interface AdminPerson {
  id: string;
  name: string | null;
  email: string;
  roles: Role[];
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt: string | null;
  memberships: Array<{ gymId: string; gym: string; plan: string; endsAt: string }>;
}

export interface AdminPeople {
  /** Everyone who matches, across all pages. */
  total: number;
  page: number;
  people: AdminPerson[];
}
