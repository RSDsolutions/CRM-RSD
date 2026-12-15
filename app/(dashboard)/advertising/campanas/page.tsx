import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdvertisingDashboardDataAction } from '@/app/actions/meta-advertising';
import { getMarketingWriteContextAction } from '@/app/actions/meta-marketing';
import { CampaignsTableView } from '@/components/advertising/campaigns-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Campañas | RSD Advertising',
};

export default async function AdvertisingCampaignsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const [data, writeCtx] = await Promise.all([
    getAdvertisingDashboardDataAction(),
    getMarketingWriteContextAction(),
  ]);

  return <CampaignsTableView campaigns={data.campaigns} writeContext={writeCtx} />;
}
