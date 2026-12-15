import { createAdminClient } from '@/utils/supabase/admin';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { getOrganicConnectionSummary } from '@/lib/meta/organic-publish';
import { OrganicMetricsView } from '@/components/organic/organic-metrics-view';
import type { OrganicSocialSnapshot } from '@/types/database.types';

export const revalidate = 0;

export default async function OrganicMetricsPage() {
  const auth = await getVerifiedAuthContext();
  const admin = createAdminClient();
  const [conn, { data: snapshots }] = await Promise.all([
    getOrganicConnectionSummary(),
    admin
      .from('organic_social_snapshots')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('published_at', { ascending: false })
      .limit(50),
  ]);

  return (
    <OrganicMetricsView
      role={auth?.role || 'comercial'}
      connection={conn}
      snapshots={(snapshots || []) as unknown as OrganicSocialSnapshot[]}
    />
  );
}
