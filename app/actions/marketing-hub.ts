'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getVerifiedAuthContext, requireVerifiedAdmin } from '@/utils/auth/server-role';
import {
  getMarketingHubOverview,
  updateMarketingHubDocumentStatus,
  type MarketingHubOverviewData,
} from '@/lib/marketing/hub-service';
import { MARKETING_HUB_DOC_STATUSES } from '@/lib/marketing/hub-schema';
import type { MarketingHubDocStatus } from '@/types/database.types';

export async function getMarketingHubDataAction(): Promise<MarketingHubOverviewData> {
  const auth = await getVerifiedAuthContext();
  if (!auth || (auth.role !== 'admin' && auth.role !== 'comercial')) {
    throw new Error('Acceso no autorizado al Centro de Marketing IA.');
  }
  return getMarketingHubOverview(auth.role);
}

const updateDocStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(MARKETING_HUB_DOC_STATUSES),
});

export async function updateMarketingHubDocumentStatusAction(input: {
  id: string;
  status: MarketingHubDocStatus;
}): Promise<{ ok: true }> {
  const auth = await requireVerifiedAdmin();
  const parsed = updateDocStatusSchema.parse(input);
  await updateMarketingHubDocumentStatus(parsed.id, parsed.status, auth.user.id);
  revalidatePath('/advertising/marketing');
  revalidatePath('/advertising/estrategias');
  return { ok: true };
}
