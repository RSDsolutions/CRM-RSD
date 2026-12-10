import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdvertisingLeadsAction } from '@/app/actions/meta-advertising';
import { AdLeadsView } from '@/components/advertising/ad-leads-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Leads Publicitarios | RSD Advertising',
};

export default async function AdvertisingLeadsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin' && auth.role !== 'comercial') redirect('/');

  const data = await getAdvertisingLeadsAction();

  return (
    <AdLeadsView
      initialRows={data.rows}
      campaigns={data.campaigns}
      ads={data.ads}
      role={data.role}
    />
  );
}
