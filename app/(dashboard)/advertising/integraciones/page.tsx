import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getIntegrationsPanelDataAction } from '@/app/actions/meta-advertising';
import { IntegrationsPanelView } from '@/components/advertising/integrations-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Integraciones & Salud | RSD Advertising',
};

export default async function AdvertisingIntegrationsPage({
  searchParams,
}: {
  searchParams?: { oauth_success?: string; oauth_error?: string; pages?: string; ad_accounts?: string };
}) {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const data = await getIntegrationsPanelDataAction();

  let oauthBanner: { type: 'ok' | 'err'; text: string } | null = null;
  if (searchParams?.oauth_success === '1') {
    oauthBanner = {
      type: 'ok',
      text: `Conexión OAuth completada exitosamente (${searchParams.pages || '0'} páginas y ${searchParams.ad_accounts || '0'} cuentas publicitarias descubiertas).`,
    };
  } else if (searchParams?.oauth_error) {
    oauthBanner = {
      type: 'err',
      text: searchParams.oauth_error,
    };
  }

  return (
    <IntegrationsPanelView
      health={data.health}
      assets={data.assets}
      adAccounts={data.adAccounts}
      recentWebhooks={data.recentWebhooks}
      cronStatus={data.cronStatus}
      oauthBanner={oauthBanner}
    />
  );
}
