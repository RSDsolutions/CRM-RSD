import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdvertisingConfigDataAction } from '@/app/actions/meta-advertising';
import { AdvertisingConfigView } from '@/components/advertising/configuration-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Configuración | RSD Advertising',
};

export default async function AdvertisingConfigurationPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const data = await getAdvertisingConfigDataAction();

  return (
    <AdvertisingConfigView
      initialSettings={data.settings}
      initialStages={data.stages}
      initialAdvisors={data.advisorsPool}
    />
  );
}
