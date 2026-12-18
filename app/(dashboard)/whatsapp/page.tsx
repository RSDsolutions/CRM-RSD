import { redirect } from 'next/navigation';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { WhatsAppInboxView } from '@/components/whatsapp/whatsapp-inbox-view';
import type {
  WhatsAppAccountPublic,
  WhatsAppConversation,
} from '@/types/database.types';

export const revalidate = 0;

export default async function WhatsAppInboxPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin' && auth.role !== 'comercial') redirect('/');

  const admin = createAdminClient();
  const [{ data: accountRows }, { data: convRows }] = await Promise.all([
    admin
      .from('whatsapp_accounts')
      .select(
        'id, workspace_key, waba_id, phone_number_id, display_phone_number, verified_name, mode, capi_dataset_id, embedded_config_id, access_token_encrypted, is_default, is_active, webhook_subscribed, quality_rating, last_synced_at, created_at'
      )
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true }),
    admin
      .from('whatsapp_conversations')
      .select('*, leads(id, company_name, contact_name, status, lead_source)')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('last_message_at', { ascending: false })
      .limit(100),
  ]);

  const accounts: WhatsAppAccountPublic[] = (accountRows || []).map((a) => ({
    id: a.id,
    workspace_key: a.workspace_key,
    waba_id: a.waba_id,
    phone_number_id: a.phone_number_id,
    display_phone_number: a.display_phone_number,
    verified_name: a.verified_name,
    mode: a.mode,
    capi_dataset_id: a.capi_dataset_id,
    embedded_config_id: a.embedded_config_id,
    has_custom_token: Boolean(a.access_token_encrypted),
    is_default: a.is_default,
    is_active: a.is_active,
    webhook_subscribed: a.webhook_subscribed,
    quality_rating: a.quality_rating,
    last_synced_at: a.last_synced_at,
    created_at: a.created_at,
  }));

  return (
    <WhatsAppInboxView
      role={auth.role}
      initialAccounts={accounts}
      initialConversations={(convRows || []) as unknown as WhatsAppConversation[]}
    />
  );
}
