'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import type {
  UserRole,
  WhatsAppAccountMode,
  WhatsAppAccountPublic,
  WhatsAppConversation,
  WhatsAppMessage,
} from '@/types/database.types';
import { WHATSAPP_QUICK_REPLIES } from '@/lib/whatsapp/helpers';
import {
  markConversationReadAction,
  saveWhatsAppAccountAction,
  sendWhatsAppCapiConversionAction,
  sendWhatsAppReplyAction,
  sendWhatsAppTestTemplateAction,
  subscribeWhatsAppWebhookAction,
  updateConversationStatusAction,
} from '@/app/actions/whatsapp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  MessageCircle,
  Send,
  Search,
  Settings,
  Plus,
  Check,
  CheckCheck,
  Smartphone,
  Monitor,
  Megaphone,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  Clock,
  RefreshCw,
  ExternalLink,
  Zap,
} from 'lucide-react';

function isFutureIso(iso?: string | null): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() > Date.now();
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function WhatsAppInboxView({
  role,
  initialAccounts,
  initialConversations,
}: {
  role: UserRole;
  initialAccounts: WhatsAppAccountPublic[];
  initialConversations: WhatsAppConversation[];
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const isAdmin = role === 'admin';
  const [isPending, startTransition] = useTransition();

  const [accounts] = useState<WhatsAppAccountPublic[]>(initialAccounts);
  const [conversations, setConversations] = useState<WhatsAppConversation[]>(initialConversations);
  const [selectedId, setSelectedId] = useState<string | null>(initialConversations[0]?.id || null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [showQuickReplies, setShowQuickReplies] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'ctwa' | 'unread' | 'resolved'>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [showNewTestModal, setShowNewTestModal] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testTemplate, setTestTemplate] = useState('hello_world');
  const [testLang, setTestLang] = useState('en_US');

  const activeAccount = accounts[0] || null;
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [cfgWaba, setCfgWaba] = useState(activeAccount?.waba_id || '');
  const [cfgPhoneId, setCfgPhoneId] = useState(activeAccount?.phone_number_id || '');
  const [cfgDisplay, setCfgDisplay] = useState(activeAccount?.display_phone_number || '');
  const [cfgMode, setCfgMode] = useState<WhatsAppAccountMode>(activeAccount?.mode || 'test_sandbox');
  const [cfgDataset, setCfgDataset] = useState(activeAccount?.capi_dataset_id || '931837959574062');
  const [cfgEmbedded, setCfgEmbedded] = useState(activeAccount?.embedded_config_id || '');
  const [cfgToken, setCfgToken] = useState('');

  const [showCapiMenu, setShowCapiMenu] = useState(false);
  const [capiValue, setCapiValue] = useState('175');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const selectedConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId]
  );

  const refreshConversations = useCallback(async () => {
    const { data } = await supabase
      .from('whatsapp_conversations')
      .select('*, leads(id, company_name, contact_name, status, lead_source)')
      .order('last_message_at', { ascending: false })
      .limit(100);
    if (data) {
      setConversations(data as unknown as WhatsAppConversation[]);
    }
  }, [supabase]);

  const loadMessages = useCallback(
    async (convId: string) => {
      setLoadingMsgs(true);
      const { data } = await supabase
        .from('whatsapp_messages')
        .select('*')
        .eq('conversation_id', convId)
        .order('wa_timestamp', { ascending: true })
        .limit(200);
      setMessages((data || []) as unknown as WhatsAppMessage[]);
      setLoadingMsgs(false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    },
    [supabase]
  );

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    loadMessages(selectedId);
    const conv = conversations.find((c) => c.id === selectedId);
    if (conv && conv.unread_count > 0) {
      markConversationReadAction(selectedId);
      setConversations((prev) =>
        prev.map((c) => (c.id === selectedId ? { ...c, unread_count: 0 } : c))
      );
    }
  }, [selectedId, loadMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suscripción Supabase Realtime para mensajes y conversaciones en vivo
  useEffect(() => {
    const channel = supabase
      .channel('rsd-whatsapp-inbox')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_conversations' },
        () => {
          refreshConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_messages' },
        (payload) => {
          const row = (payload.new || {}) as Partial<WhatsAppMessage>;
          if (selectedId && row.conversation_id === selectedId) {
            loadMessages(selectedId);
          }
          refreshConversations();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, selectedId, loadMessages, refreshConversations]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === 'ctwa' && !c.is_from_ctwa_ad) return false;
      if (filter === 'unread' && c.unread_count <= 0) return false;
      if (filter === 'resolved' && c.status !== 'resuelta') return false;
      if (q) {
        const hay = `${c.profile_name || ''} ${c.wa_id} ${c.last_message_preview || ''} ${c.referral_headline || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, search, filter]);

  const handleSendReply = () => {
    if (!selectedId || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setShowQuickReplies(false);
    setFeedback(null);

    startTransition(async () => {
      const res = await sendWhatsAppReplyAction(selectedId, text);
      if (!res.success) {
        setDraft(text);
        setFeedback({ type: 'err', msg: ('error' in res && res.error) || 'No se pudo enviar.' });
      } else {
        await loadMessages(selectedId);
        await refreshConversations();
      }
    });
  };

  const handleSendTestTemplate = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await sendWhatsAppTestTemplateAction({
        toPhone: testPhone,
        templateName: testTemplate,
        languageCode: testLang,
        accountId: activeAccount?.id,
      });
      if (!res.success) {
        setFeedback({ type: 'err', msg: ('error' in res && res.error) || 'Error enviando plantilla.' });
      } else {
        setShowNewTestModal(false);
        setFeedback({ type: 'ok', msg: `Plantilla "${testTemplate}" enviada a ${testPhone}.` });
        await refreshConversations();
        if ('conversationId' in res && res.conversationId) {
          setSelectedId(res.conversationId);
          setMobileShowChat(true);
        }
      }
    });
  };

  const handleSaveConfig = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveWhatsAppAccountAction({
        wabaId: cfgWaba,
        phoneNumberId: cfgPhoneId,
        displayPhoneNumber: cfgDisplay,
        mode: cfgMode,
        capiDatasetId: cfgDataset,
        embeddedConfigId: cfgEmbedded,
        accessTokenPlain: cfgToken.trim() || undefined,
      });
      if (!res.success) {
        setFeedback({ type: 'err', msg: ('error' in res && res.error) || 'Error guardando configuración.' });
      } else {
        setCfgToken('');
        setShowConfigModal(false);
        setFeedback({ type: 'ok', msg: 'Cuenta de WhatsApp guardada (token cifrado en backend).' });
        router.refresh();
      }
    });
  };

  const handleSubscribeWebhook = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await subscribeWhatsAppWebhookAction(activeAccount?.id);
      if (!res.success) {
        setFeedback({ type: 'err', msg: ('error' in res && res.error) || 'No se pudo suscribir el webhook.' });
      } else {
        setFeedback({ type: 'ok', msg: 'WABA suscrita correctamente al webhook del CRM.' });
        router.refresh();
      }
    });
  };

  const handleSendCapi = (eventName: 'QualifiedLead' | 'Schedule' | 'Purchase') => {
    if (!selectedConv) return;
    setFeedback(null);
    setShowCapiMenu(false);
    startTransition(async () => {
      const val = eventName === 'Purchase' ? Number(capiValue) || 175 : null;
      const res = await sendWhatsAppCapiConversionAction({
        conversationId: selectedConv.id,
        eventName,
        valueUsd: val,
      });
      if (!res.success) {
        setFeedback({ type: 'err', msg: ('error' in res && res.error) || 'Error enviando señal CAPI.' });
      } else {
        const ds = 'datasetId' in res ? res.datasetId : '';
        setFeedback({
          type: 'ok',
          msg: `Señal "${eventName}" enviada a Meta CAPI Mensajes (Dataset ${ds}).`,
        });
      }
    });
  };

  const modeBadge =
    activeAccount?.mode === 'coexistence'
      ? { label: 'Coexistencia (App + CRM)', variant: 'emerald' as const }
      : activeAccount?.mode === 'cloud_api'
        ? { label: 'Cloud API Producción', variant: 'indigo' as const }
        : { label: 'Modo Prueba (Sandbox)', variant: 'amber' as const };

  return (
    <div className="max-w-7xl w-full mx-auto p-3 sm:p-6 space-y-4">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Badge variant={modeBadge.variant}>{modeBadge.label}</Badge>
            {activeAccount && (
              <Badge variant="slate">{activeAccount.display_phone_number}</Badge>
            )}
            <Badge variant="emerald">Realtime activo</Badge>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-400" />
            WhatsApp Business Inbox
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Captura leads con atribución de anuncio (`ctwa_clid`), sincroniza respuestas del celular
            en Coexistencia y retroalimenta a Meta CAPI.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowNewTestModal(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Probar / Plantilla
          </Button>
          {isAdmin && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowConfigModal(true)}
              leftIcon={<Settings className="w-4 h-4" />}
            >
              Configurar
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Contenedor 2 paneles tipo WhatsApp Web */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100dvh-16rem)] min-h-[500px]">
        {/* Panel izquierdo: Lista de chats */}
        <div
          className={`md:col-span-4 lg:col-span-4 border-r border-slate-800 flex flex-col min-h-0 ${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-slate-800 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nombre, teléfono o mensaje..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  ['all', 'Todas'],
                  ['ctwa', 'Anuncios'],
                  ['unread', 'No leídas'],
                  ['resolved', 'Resueltas'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                    filter === k
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                <MessageCircle className="w-8 h-8 text-slate-700 mx-auto" />
                <p>No hay conversaciones en esta vista todavía.</p>
                <p className="text-[11px] text-slate-500">
                  Usa <strong>&ldquo;Probar / Plantilla&rdquo;</strong> para enviarte un mensaje de
                  prueba `hello_world` o escribe al número conectado.
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      setMobileShowChat(true);
                    }}
                    className={`w-full text-left p-3.5 transition-colors hover:bg-slate-800/60 ${
                      active ? 'bg-slate-800/90' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {conv.profile_name || `+${conv.wa_id}`}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">+{conv.wa_id}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-[10px] text-slate-500">
                          {formatShortTime(conv.last_message_at)}
                        </span>
                        {conv.unread_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black leading-none">
                            {conv.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 truncate mt-1.5">
                      {conv.last_message_preview || '...'}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                      {conv.is_from_ctwa_ad && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/30 text-[10px] font-semibold text-indigo-200">
                          <Megaphone className="w-2.5 h-2.5" /> Anuncio
                        </span>
                      )}
                      {conv.leads?.status && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300">
                          Lead: {conv.leads.status}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Panel derecho: Chat activo */}
        <div
          className={`md:col-span-8 lg:col-span-8 flex flex-col min-h-0 bg-slate-950/60 ${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400 space-y-2">
              <MessageCircle className="w-10 h-10 text-slate-700" />
              <p className="font-semibold text-slate-300">Selecciona una conversación</p>
              <p className="max-w-sm text-slate-500">
                Aquí verás los mensajes entrantes, los ecos que respondas desde tu celular en modo
                Coexistencia y podrás enviar señales de calidad a Meta CAPI.
              </p>
            </div>
          ) : (
            <>
              {/* Header del chat */}
              <div className="p-3 sm:p-4 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden p-1.5 rounded-lg bg-slate-800 text-slate-200"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-black text-white truncate">
                        {selectedConv.profile_name || `+${selectedConv.wa_id}`}
                      </h2>
                      {selectedConv.is_from_ctwa_ad && (
                        <Badge variant="indigo">Click-to-WhatsApp</Badge>
                      )}
                      {isFutureIso(selectedConv.free_entry_window_until) ? (
                        <Badge variant="emerald">
                          <Clock className="w-3 h-3 mr-1 inline" /> 72h gratis
                        </Badge>
                      ) : isFutureIso(selectedConv.service_window_until) ? (
                        <Badge variant="slate">Ventana 24h abierta</Badge>
                      ) : (
                        <Badge variant="amber">Fuera de 24h (usar plantilla)</Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      +{selectedConv.wa_id}
                      {selectedConv.referral_headline ? ` · ${selectedConv.referral_headline}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedConv.lead_id && (
                    <Link href="/leads">
                      <Button variant="ghost" size="sm" rightIcon={<ExternalLink className="w-3 h-3" />}>
                        Ver Lead
                      </Button>
                    </Link>
                  )}

                  {selectedConv.ctwa_clid && (
                    <div className="relative">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowCapiMenu((v) => !v)}
                        leftIcon={<Zap className="w-3.5 h-3.5 text-amber-400" />}
                      >
                        Señal Meta CAPI
                      </Button>
                      {showCapiMenu && (
                        <div className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-3 z-30 space-y-2 text-xs">
                          <p className="font-bold text-white">Retroalimentar a Meta (ctwa_clid)</p>
                          <p className="text-[11px] text-slate-400">
                            Avisa a Meta qué calidad tiene este lead para optimizar tus anuncios.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSendCapi('QualifiedLead')}
                            className="w-full text-left px-3 py-2 rounded-lg bg-slate-950 hover:bg-indigo-500/20 border border-slate-800 text-slate-200 font-semibold"
                          >
                            1. Lead Calificado (QualifiedLead)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendCapi('Schedule')}
                            className="w-full text-left px-3 py-2 rounded-lg bg-slate-950 hover:bg-indigo-500/20 border border-slate-800 text-slate-200 font-semibold"
                          >
                            2. Diagnóstico / Demo Agendada
                          </button>
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="number"
                              value={capiValue}
                              onChange={(e) => setCapiValue(e.target.value)}
                              className="w-20 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                              placeholder="175"
                            />
                            <button
                              type="button"
                              onClick={() => handleSendCapi('Purchase')}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                            >
                              3. Venta ($ USD)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const next = selectedConv.status === 'resuelta' ? 'abierta' : 'resuelta';
                      startTransition(async () => {
                        await updateConversationStatusAction(selectedConv.id, next);
                        await refreshConversations();
                      });
                    }}
                  >
                    {selectedConv.status === 'resuelta' ? 'Reabrir' : 'Resolver'}
                  </Button>
                </div>
              </div>

              {/* Historial de mensajes */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
                {loadingMsgs ? (
                  <div className="text-center text-xs text-slate-500 py-8">Cargando mensajes...</div>
                ) : messages.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-8">
                    Sin mensajes en este hilo todavía.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isIn = msg.direction === 'inbound';
                    const isEcho = msg.direction === 'outbound_echo';
                    return (
                      <div key={msg.id} className={`flex ${isIn ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 border ${
                            isIn
                              ? 'bg-slate-900 border-slate-800 text-slate-100 rounded-tl-sm'
                              : isEcho
                                ? 'bg-emerald-950/70 border-emerald-500/30 text-emerald-50 rounded-tr-sm'
                                : 'bg-indigo-600/25 border-indigo-500/40 text-white rounded-tr-sm'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {msg.body_text || `[${msg.message_type}]`}
                          </p>
                          <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400">
                            {isEcho && (
                              <span className="inline-flex items-center gap-0.5 text-emerald-300">
                                <Smartphone className="w-2.5 h-2.5" /> Celular
                              </span>
                            )}
                            {!isIn && !isEcho && (
                              <span className="inline-flex items-center gap-0.5 text-indigo-300">
                                <Monitor className="w-2.5 h-2.5" /> CRM
                              </span>
                            )}
                            <span>{formatShortTime(msg.wa_timestamp)}</span>
                            {!isIn && msg.status === 'sent' && <Check className="w-3 h-3" />}
                            {!isIn && msg.status === 'delivered' && <CheckCheck className="w-3 h-3" />}
                            {!isIn && msg.status === 'read' && (
                              <CheckCheck className="w-3 h-3 text-sky-400" />
                            )}
                            {msg.status === 'failed' && (
                              <span className="text-rose-400 font-bold">Error</span>
                            )}
                          </div>
                          {msg.error_message && (
                            <p className="text-[10px] text-rose-300">{msg.error_message}</p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Respuestas rápidas EXP-04 */}
              {showQuickReplies && (
                <div className="px-3 py-2 border-t border-slate-800 bg-slate-900/95 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {WHATSAPP_QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => {
                        setDraft(qr.text);
                        setShowQuickReplies(false);
                      }}
                      className="text-left p-2 rounded-lg bg-slate-950 hover:bg-indigo-500/15 border border-slate-800 text-[11px]"
                    >
                      <span className="font-bold text-indigo-300 block">{qr.label}</span>
                      <span className="text-slate-400 line-clamp-1">{qr.text}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Composer */}
              <div className="p-3 border-t border-slate-800 bg-slate-900 flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickReplies((v) => !v)}
                  className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                    showQuickReplies
                      ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                  title="Respuestas rápidas EXP-04"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendReply();
                    }
                  }}
                  placeholder="Escribe un mensaje (Enter para enviar)..."
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 resize-none max-h-32"
                />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isPending || !draft.trim()}
                  onClick={handleSendReply}
                  leftIcon={<Send className="w-3.5 h-3.5" />}
                >
                  Enviar
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal: Enviar plantilla / prueba */}
      {showNewTestModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">Enviar Plantilla / Prueba</h3>
              <button type="button" onClick={() => setShowNewTestModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-slate-400">
              En modo prueba, recuerda agregar primero tu número de celular en el campo{' '}
              <strong>&ldquo;Para&rdquo;</strong> de Meta for Developers (Paso 1) para recibir{' '}
              <code>hello_world</code>.
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Número destino (con código de país)
                </label>
                <input
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="593999340807"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Plantilla</label>
                  <input
                    value={testTemplate}
                    onChange={(e) => setTestTemplate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Idioma</label>
                  <input
                    value={testLang}
                    onChange={(e) => setTestLang(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setShowNewTestModal(false)}>
                Cancelar
              </Button>
              <Button variant="primary" size="sm" disabled={isPending} onClick={handleSendTestTemplate}>
                {isPending ? 'Enviando...' : 'Enviar Plantilla'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Configurar cuenta / Coexistencia */}
      {showConfigModal && isAdmin && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">Configurar WhatsApp & Coexistencia</h3>
              <button type="button" onClick={() => setShowConfigModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">WABA ID</label>
                  <input
                    value={cfgWaba}
                    onChange={(e) => setCfgWaba(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Phone Number ID</label>
                  <input
                    value={cfgPhoneId}
                    onChange={(e) => setCfgPhoneId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Número visible</label>
                  <input
                    value={cfgDisplay}
                    onChange={(e) => setCfgDisplay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Modo</label>
                  <select
                    value={cfgMode}
                    onChange={(e) => setCfgMode(e.target.value as WhatsAppAccountMode)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="test_sandbox">Prueba (Sandbox)</option>
                    <option value="coexistence">Coexistencia (App + CRM)</option>
                    <option value="cloud_api">Cloud API Producción</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Dataset CAPI Mensajes
                  </label>
                  <input
                    value={cfgDataset}
                    onChange={(e) => setCfgDataset(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Embedded Signup Config ID (Coexistencia)
                  </label>
                  <input
                    value={cfgEmbedded}
                    onChange={(e) => setCfgEmbedded(e.target.value)}
                    placeholder="Opcional (tras aprobar Tech Provider)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Token específico (opcional — dejar vacío para usar System User Token)
                </label>
                <input
                  type="password"
                  value={cfgToken}
                  onChange={(e) => setCfgToken(e.target.value)}
                  placeholder={activeAccount?.has_custom_token ? '••••••• (guardado cifrado)' : 'Pegar solo si es número de prueba'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="font-bold text-white">Suscripción Webhook WABA</p>
                <p className="text-[11px] text-slate-400">
                  URL: <code>https://crm-rsd.vercel.app/api/webhooks/meta</code>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isPending || !activeAccount}
                onClick={handleSubscribeWebhook}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                {activeAccount?.webhook_subscribed ? 'Re-suscribir WABA' : 'Suscribir WABA'}
              </Button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setShowConfigModal(false)}>
                Cancelar
              </Button>
              <Button variant="primary" size="sm" disabled={isPending} onClick={handleSaveConfig}>
                {isPending ? 'Guardando...' : 'Guardar Configuración'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
