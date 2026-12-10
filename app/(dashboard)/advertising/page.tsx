import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdvertisingDashboardDataAction } from '@/app/actions/meta-advertising';
import { AdvertisingDashboardView } from '@/components/advertising/advertising-dashboard-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'RSD Advertising | Resumen Publicitario',
  description: 'Panel ejecutivo de Meta Ads, atribución comercial y conversiones CRM de RSD Solutions.',
};

export default async function AdvertisingOverviewPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const dateTo = new Date().toISOString().slice(0, 10);
  const dateFrom = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const initialFilters = { dateFrom, dateTo };

  const initialData = await getAdvertisingDashboardDataAction(initialFilters);

  return (
    <AdvertisingDashboardView
      initialData={initialData}
      initialFilters={initialFilters}
    />
  );
}
