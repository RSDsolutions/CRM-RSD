import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { OrganicStrategyView } from '@/components/organic/organic-strategy-view';
import type { OrganicContentPillar, OrganicPost } from '@/types/database.types';

export const revalidate = 0;

export default async function OrganicStrategyPage() {
  const admin = createAdminClient();
  const [{ data: pillars }, { data: posts }] = await Promise.all([
    admin
      .from('organic_content_pillars')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('display_order', { ascending: true }),
    admin
      .from('organic_posts')
      .select('id, pillar_code, format, status, channel')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY),
  ]);

  return (
    <OrganicStrategyView
      pillars={(pillars || []) as unknown as OrganicContentPillar[]}
      posts={(posts || []) as unknown as Array<Pick<OrganicPost, 'id' | 'pillar_code' | 'format' | 'status' | 'channel'>>}
    />
  );
}
