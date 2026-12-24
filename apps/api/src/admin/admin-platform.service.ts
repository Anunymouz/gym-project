import { Injectable } from '@nestjs/common';
import { ADMIN_PEOPLE_PAGE, type AdminOverview, type AdminPeople, type AdminPeopleQuery } from '@bgym/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DAY = 24 * 60 * 60 * 1000;

/** The BGYM team's view of the whole platform: the overview and everyone with an account. */
@Injectable()
export class AdminPlatformService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(): Promise<AdminOverview> {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const weekAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6));
    const account = { status: { not: 'deleted' } } satisfies Prisma.UserWhereInput;

    const [gyms, products, reports, orders, total, newThisMonth, withMembership, gymsLive, trainersLive, money, checkIns, payments] = await Promise.all([
      this.prisma.gym.count({ where: { status: 'pending_review' } }),
      this.prisma.product.count({ where: { status: 'pending_review' } }),
      this.prisma.report.count({ where: { status: 'open' } }),
      this.prisma.order.count({ where: { seller: { type: 'platform' }, status: { in: ['paid', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivery_failed'] } } }),
      this.prisma.user.count({ where: account }),
      this.prisma.user.count({ where: { ...account, createdAt: { gte: monthStart } } }),
      this.prisma.user.count({ where: { ...account, memberships: { some: running(now) } } }),
      this.prisma.gym.count({ where: { status: 'active' } }),
      this.prisma.trainer.count({ where: { status: 'active', listed: true } }),
      this.prisma.payment.groupBy({ by: ['type'], where: { status: 'success', paidAt: { gte: monthStart } }, _count: true, _sum: { amountPesewas: true, platformFeePesewas: true } }),
      this.prisma.$queryRaw<Array<{ day: string; count: bigint }>>`
        SELECT to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*) AS count
        FROM check_ins WHERE result = 'ok' AND "createdAt" >= ${weekAgo} GROUP BY 1`,
      this.prisma.payment.findMany({
        where: { status: 'success', paidAt: { not: null } },
        orderBy: { paidAt: 'desc' },
        take: 8,
        select: {
          id: true, type: true, amountPesewas: true, paidAt: true,
          user: { select: { name: true, email: true } },
          membership: { select: { gym: { select: { name: true } } } },
          booking: { select: { trainer: { select: { user: { select: { name: true } } } } } },
          packagePurchase: { select: { trainer: { select: { user: { select: { name: true } } } } } },
          orders: { select: { number: true }, orderBy: { number: 'asc' } },
        },
      }),
    ]);

    const sum = (...types: Array<(typeof money)[number]['type']>) => {
      const rows = money.filter((m) => types.includes(m.type));
      return {
        payments: rows.reduce((t, r) => t + r._count, 0),
        paidPesewas: rows.reduce((t, r) => t + (r._sum.amountPesewas ?? 0), 0),
        bgymPesewas: rows.reduce((t, r) => t + (r._sum.platformFeePesewas ?? 0), 0),
      };
    };
    const byDay = new Map(checkIns.map((c) => [c.day, Number(c.count)]));

    return {
      waiting: { gyms, products, reports, orders },
      people: { total, newThisMonth, withMembership },
      gymsLive,
      trainersLive,
      money: { memberships: sum('membership'), trainers: sum('trainer_session', 'trainer_package'), store: sum('store_order') },
      checkInsByDay: Array.from({ length: 7 }, (_, i) => {
        const date = new Date(weekAgo.getTime() + i * DAY).toISOString().slice(0, 10);
        return { date, count: byDay.get(date) ?? 0 };
      }),
      recentPayments: payments.map((p) => ({
        id: p.id,
        type: p.type,
        payer: p.user.name ?? p.user.email,
        detail: p.membership?.gym.name ?? p.booking?.trainer.user.name ?? p.packagePurchase?.trainer.user.name ?? (p.orders.map((o) => o.number).join(', ') || null),
        amountPesewas: p.amountPesewas,
        paidAt: p.paidAt!.toISOString(),
      })),
    };
  }

  async people({ filter, q, page }: AdminPeopleQuery): Promise<AdminPeople> {
    const now = new Date();
    const where: Prisma.UserWhereInput = {
      status: { not: 'deleted' },
      ...(filter === 'joined' && { memberships: { some: running(now) } }),
      ...(filter === 'none' && { memberships: { none: running(now) } }),
      ...(filter === 'work' && { roles: { hasSome: ['gym_staff', 'trainer', 'partner', 'admin'] } }),
      ...(q && { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] }),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * ADMIN_PEOPLE_PAGE,
        take: ADMIN_PEOPLE_PAGE,
        select: {
          id: true, name: true, email: true, roles: true, status: true, createdAt: true, lastLoginAt: true,
          memberships: { where: running(now), orderBy: { endsAt: 'desc' }, select: { endsAt: true, gymId: true, gym: { select: { name: true } }, plan: { select: { name: true } } } },
        },
      }),
    ]);
    return {
      total,
      page,
      people: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        roles: u.roles,
        status: u.status === 'suspended' ? 'suspended' : 'active',
        createdAt: u.createdAt.toISOString(),
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        memberships: u.memberships.map((m) => ({ gymId: m.gymId, gym: m.gym.name, plan: m.plan.name, endsAt: m.endsAt.toISOString() })),
      })),
    };
  }
}

/** A membership that is paid and covers today. */
const running = (now: Date) => ({ status: 'active', startsAt: { lte: now }, endsAt: { gt: now } }) satisfies Prisma.MembershipWhereInput;
