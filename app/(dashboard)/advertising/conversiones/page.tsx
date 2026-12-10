import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getConversionsPanelDataAction } from '@/app/actions/meta-advertising';
import { ConversionsPanelView } from '@/components/advertising/conversions-panel-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Conversiones CAPI CRM | RSD Advertising',
};

export default async function AdvertisingConversionsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const data = await getConversionsPanelDataAction();

  return (
    <ConversionsPanelView
      summary={data.summary}
      events={data.events}
      logsByEvent={data.logsByEvent}
      settings={data.settings}
    />
  );
}
