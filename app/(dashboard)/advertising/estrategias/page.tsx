import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getStrategiesHubDataAction } from '@/app/actions/meta-marketing';
import { StrategiesHubView } from '@/components/advertising/strategies-hub-view';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Estrategias & Sugerencias | RSD Advertising',
};

export default async function AdvertisingStrategiesPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const data = await getStrategiesHubDataAction();

  return (
    <StrategiesHubView
      strategies={data.strategies}
      suggestions={data.suggestions}
      campaigns={data.campaigns}
      auditLogs={data.auditLogs}
      guardrails={data.guardrails}
      markdownBrief={data.markdownBrief}
    />
  );
}
