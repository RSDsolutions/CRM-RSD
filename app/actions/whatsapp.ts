'use server';

import { revalidatePath } from 'next/cache';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import {
  saveWhatsAppAccount,
  sendWhatsAppCapiConversion,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  subscribeWabaToAppWebhook,
} from '@/lib/whatsapp/service';
import type { WhatsAppAccountMode, WhatsAppConversationStatus } from '@/types/database.types';

async function requireStaff() {
  const auth = await getVerifiedAuthContext();
  if (!auth) throw new Error('Sesión expirada. Inicia sesión nuevamente.');
  if (auth.role !== 'admin' && auth.role !== 'comercial') {
    throw new Error('No tienes permisos para acceder a WhatsApp Inbox.');
  }
  return auth;
}

async function requireAdmin() {
  const auth = await requireStaff();
  if (auth.role !== 'admin') {
    throw new Error('Solo el Administrador puede cambiar la configuración de cuentas WhatsApp.');
  }
  return auth;
}

export async function sendWhatsAppReplyAction(conversationId: string, text: string) {
  try {
    const auth = await requireStaff();
    const res = await sendWhatsAppTextMessage({
      actorUserId: auth.user.id,
      conversationId,
      text,
    });
    revalidatePath('/whatsapp');
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error enviando mensaje.' };
  }
}

export async function sendWhatsAppTestTemplateAction(input: {
  toPhone: string;
  templateName?: string;
  languageCode?: string;
  accountId?: string;
}) {
  try {
    const auth = await requireStaff();
    const res = await sendWhatsAppTemplateMessage({
      actorUserId: auth.user.id,
      toPhone: input.toPhone,
      templateName: input.templateName || 'hello_world',
      languageCode: input.languageCode || 'en_US',
      accountId: input.accountId,
    });
    revalidatePath('/whatsapp');
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error enviando plantilla.' };
  }
}

export async function markConversationReadAction(conversationId: string) {
  try {
    await requireStaff();
    const admin = createAdminClient();
    await admin
      .from('whatsapp_conversations')
      .update({ unread_count: 0 })
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('id', conversationId);
    revalidatePath('/whatsapp');
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function updateConversationStatusAction(
  conversationId: string,
  status: WhatsAppConversationStatus
) {
  try {
    await requireStaff();
    const admin = createAdminClient();
    await admin
      .from('whatsapp_conversations')
      .update({ status })
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('id', conversationId);
    revalidatePath('/whatsapp');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error actualizando estado.' };
  }
}

export async function sendWhatsAppCapiConversionAction(input: {
  conversationId: string;
  eventName: 'LeadSubmitted' | 'QualifiedLead' | 'Schedule' | 'Purchase';
  valueUsd?: number | null;
}) {
  try {
    const auth = await requireStaff();
    const res = await sendWhatsAppCapiConversion({
      actorUserId: auth.user.id,
      ...input,
    });
    revalidatePath('/whatsapp');
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error enviando señal CAPI.' };
  }
}

export async function saveWhatsAppAccountAction(input: {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  mode: WhatsAppAccountMode;
  capiDatasetId?: string | null;
  accessTokenPlain?: string | null;
  embeddedConfigId?: string | null;
}) {
  try {
    await requireAdmin();
    const res = await saveWhatsAppAccount(input);
    revalidatePath('/whatsapp');
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error guardando cuenta.' };
  }
}

export async function subscribeWhatsAppWebhookAction(accountId?: string) {
  try {
    await requireAdmin();
    const res = await subscribeWabaToAppWebhook(accountId);
    revalidatePath('/whatsapp');
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Error suscribiendo webhook.' };
  }
}
