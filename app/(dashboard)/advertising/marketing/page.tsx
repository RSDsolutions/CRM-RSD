import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getMarketingHubDataAction } from '@/app/actions/marketing-hub';
import { MarketingHubView } from '@/components/advertising/marketing-hub-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Centro de Marketing IA | RSD Advertising',
};

export default async function AdvertisingMarketingHubPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin' && auth.role !== 'comercial') {
    redirect('/');
  }

  const data = await getMarketingHubDataAction();

  return <MarketingHubView data={data} />;
}
