import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdSetsAndAdsAction } from '@/app/actions/meta-advertising';
import { getMarketingWriteContextAction } from '@/app/actions/meta-marketing';
import { AdSetsView, AdSetWithMetrics } from '@/components/advertising/adsets-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Conjuntos de Anuncios | RSD Advertising',
};

export default async function AdvertisingAdSetsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const [{ adSets }, writeContext] = await Promise.all([
    getAdSetsAndAdsAction(),
    getMarketingWriteContextAction(),
  ]);

  return <AdSetsView adSets={adSets as AdSetWithMetrics[]} writeContext={writeContext} />;
}
