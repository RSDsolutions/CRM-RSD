import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdSetsAndAdsAction } from '@/app/actions/meta-advertising';
import { getMarketingWriteContextAction } from '@/app/actions/meta-marketing';
import { listCreativeAssetsAction } from '@/app/actions/marketing-creatives';
import { AdsView, AdWithMetrics } from '@/components/advertising/ads-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Anuncios | RSD Advertising',
};

export default async function AdvertisingAdsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const [{ ads }, writeContext, creativeAssets] = await Promise.all([
    getAdSetsAndAdsAction(),
    getMarketingWriteContextAction(),
    listCreativeAssetsAction(),
  ]);

  return (
    <AdsView
      ads={ads as AdWithMetrics[]}
      writeContext={writeContext}
      creativeAssets={creativeAssets}
    />
  );
}
