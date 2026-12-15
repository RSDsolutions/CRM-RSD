import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { listCreativeAssetsAction } from '@/app/actions/marketing-creatives';
import { CreativesStudioView } from '@/components/advertising/creatives-studio-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Subir Creativos | RSD Advertising',
};

export default async function AdvertisingCreativesPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin' && auth.role !== 'comercial') {
    redirect('/');
  }

  const assets = await listCreativeAssetsAction();

  return <CreativesStudioView initialAssets={assets} role={auth.role} />;
}
