import { Suspense } from 'react';
import { createAdminClient } from '@/utils/supabase/admin';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { getOrganicConnectionSummary } from '@/lib/meta/organic-publish';
import { OrganicPostsStudioView } from '@/components/organic/organic-posts-studio-view';
import type {
  MarketingCreativeAsset,
  OrganicContentPillar,
  OrganicPost,
} from '@/types/database.types';

export const revalidate = 0;

export default async function OrganicPostsPage() {
  const auth = await getVerifiedAuthContext();
  const admin = createAdminClient();

  const [conn, { data: pillars }, { data: posts }, { data: creativeLibrary }] = await Promise.all([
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
      .from('marketing_creative_assets')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('created_at', { ascending: false })
      .limit(60),
  ]);

  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-400">Cargando estudio orgánico...</div>}>
      <OrganicPostsStudioView
        role={auth?.role || 'comercial'}
        connection={conn}
        pillars={(pillars || []) as unknown as OrganicContentPillar[]}
        posts={(posts || []) as unknown as OrganicPost[]}
        creativeLibrary={(creativeLibrary || []) as unknown as MarketingCreativeAsset[]}
      />
    </Suspense>
  );
}
