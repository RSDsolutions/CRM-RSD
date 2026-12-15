import { createAdminClient } from '@/utils/supabase/admin';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { getOrganicConnectionSummary } from '@/lib/meta/organic-publish';
import { OrganicOverviewView } from '@/components/organic/organic-overview-view';
import type {
  OrganicContentPillar,
  OrganicPost,
  OrganicSocialSnapshot,
} from '@/types/database.types';

export const revalidate = 0;

export default async function OrganicOverviewPage() {
  const auth = await getVerifiedAuthContext();
  const admin = createAdminClient();

  const [conn, { data: pillars }, { data: posts }, { data: snapshots }] = await Promise.all([
    getOrganicConnectionSummary(),
    admin
      .from('organic_content_pillars')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('display_order', { ascending: true }),
    admin
      .from('organic_posts')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('week_number', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    admin
      .from('organic_social_snapshots')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('published_at', { ascending: false })
      .limit(30),
  ]);

  return (
    <OrganicOverviewView
      role={auth?.role || 'comercial'}
      connection={conn}
      pillars={(pillars || []) as unknown as OrganicContentPillar[]}
      posts={(posts || []) as unknown as OrganicPost[]}
      snapshots={(snapshots || []) as unknown as OrganicSocialSnapshot[]}
    />
  );
}
