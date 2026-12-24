import type { Role } from '@bgym/shared';
import type { DashboardId } from './dashboards';

/**
 * Whose console is whose. Used by sign-in, proxy.ts, the page gate and the menu, so they always
 * agree. This only decides what to show: the API checks roles on every request.
 */
const consoleRole: Record<DashboardId, Role> = { admin: 'admin', gym: 'gym_staff', partner: 'partner', trainer: 'trainer' };

/** The consoles these roles have, the main one first. */
export const consolesFor = (roles: readonly string[]) => (Object.keys(consoleRole) as DashboardId[]).filter((id) => roles.includes(consoleRole[id]));

/** Where someone starts. People without a console yet get the gym one, which offers to list a gym. */
export const homeFor = (roles: readonly string[]) => `/${consolesFor(roles)[0] ?? 'gym'}`;

/** The gym console is open to everyone signed in: invitations are accepted there. */
export const canOpen = (roles: readonly string[], id: DashboardId) => id === 'gym' || roles.includes(consoleRole[id]);
