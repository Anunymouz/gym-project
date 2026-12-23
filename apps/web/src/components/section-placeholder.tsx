import { findSection, dashboards, type DashboardId } from '@/lib/dashboards';
import { PageHeader } from './ui/page-header';

export function SectionPlaceholder({ title, dashboard }: { title: string; dashboard: string }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} subtitle={dashboard} />
      <div className="border-t border-line py-10">
        <h2 className="font-display text-2xl">Coming soon</h2>
        <p className="mt-1 max-w-md text-mute">
          This page isn’t ready yet. The other sections in the menu work.
        </p>
      </div>
    </div>
  );
}

/** A dashboard section that is designed but not built yet. */
export function PlaceholderPage({ dashboard, slug }: { dashboard: DashboardId; slug: string }) {
  const config = dashboards[dashboard];
  const item = findSection(dashboard, slug) ?? config.nav[0]!;
  return <SectionPlaceholder title={item.label} dashboard={config.name} />;
}
