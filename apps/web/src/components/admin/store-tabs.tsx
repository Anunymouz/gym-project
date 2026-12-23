import { Tabs } from '@/components/ui/tabs';

const TABS = [
  { href: '/admin/store', label: 'Review & partners' },
  { href: '/admin/store/orders', label: 'Orders' },
  { href: '/admin/store/products', label: 'BGYM products' },
  { href: '/admin/store/reviews', label: 'Reviews' },
  { href: '/admin/store/settings', label: 'Delivery & pickup' },
] as const;

/** Sections of the Store area in the admin dashboard. */
export function StoreTabs({ current }: { current: (typeof TABS)[number]['href'] }) {
  return <Tabs label="Store" items={TABS} current={current} />;
}
