'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { OrganicContentPillar, OrganicPost } from '@/types/database.types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sparkles, Copy, Check, ArrowRight, MessageSquare, Target, Repeat } from 'lucide-react';

function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          // ignore
        }
      }}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-fuchsia-500/20 border border-slate-700 text-[11px] text-slate-300 hover:text-white transition-colors"
    >
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      {copied ? 'Copiado' : label}
    </button>
  );
}

const WEEKLY_CADENCE = [
  {
    day: 'Lunes',
    format: 'Reel / Video Corto (25–35s)',
    pillar: 'Demo Real en Pantalla',
    goal: 'Alcance frío en Reels + demostrar que el software existe y funciona hoy',
  },
  {
    day: 'Miércoles',
    format: 'Carrusel Educativo (4–5 láminas)',
    pillar: 'Dolor Operativo (WhatsApp/Excel/Citas/Merma)',
    goal: 'Guardados y compartidos entre dueños de negocios en Ecuador',
  },
  {
    day: 'Viernes',
    format: 'Estático 4:5 o Caso por Rubro',
    pillar: 'Conversión Directa por Vertical',
    goal: 'Mensajes directos con palabra clave ("CITAS", "CRM" o "DEMO")',
  },
  {
    day: 'Sábado (opcional)',
    format: 'Reel / Historia de Autoridad',
    pillar: 'Modelo Cero Riesgo (48h Demo · Contraentrega)',
    goal: 'Derribar la objeción de anticipos y generar confianza para la semana siguiente',
  },
];

const FUNNEL_BRIDGE = [
  {
    step: '1. Descubrimiento Orgánico',
    detail:
      'Reel o Carrusel atacando un dolor real (citas perdidas, caos en WhatsApp/Excel, merma diaria) con pantalla real del software RSD.',
  },
  {
    step: '2. Micro-Compromiso (DM o Comentario)',
    detail:
      'CTA suave sin venta agresiva: "Comenta DEMO o escríbenos por mensaje y te mostramos cómo quedaría para tu negocio".',
  },
  {
    step: '3. Paso a WhatsApp (Guion EXP-04)',
    detail:
      'Apertura corta de 2 líneas preguntando rubro y mayor cuello de botella. Cero muros de texto ni llamadas forzadas.',
  },
  {
    step: '4. Demo en 48h → Entrega 72h → Contraentrega',
    detail:
      'Registro del lead en el Pipeline Comercial con origen "Orgánico FB/IG", demo en 48h ($0 anticipo) y cierre desde $175 contraentrega.',
  },
];

export function OrganicStrategyView({
  pillars,
  posts,
}: {
  pillars: OrganicContentPillar[];
  posts: Array<Pick<OrganicPost, 'id' | 'pillar_code' | 'format' | 'status' | 'channel'>>;
}) {
  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Badge variant="purple" className="mb-1.5">
            Estrategia Orgánica RSD Solutions · Ecuador
          </Badge>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Pilares de Contenido, Cadencia y Puente a Ventas
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            Sistema editorial diseñado para construir autoridad real en Facebook e Instagram
            (`@rsdsolutions.ec`), reducir el costo de tus anuncios pagados y convertir seguidores en
            demos de 48 horas.
          </p>
        </div>

        <Link href="/organic/publicaciones">
          <Button variant="primary" size="sm" rightIcon={<ArrowRight className="w-4 h-4" />}>
            Ir al Estudio de Posts
          </Button>
        </Link>
      </div>

      {/* 4 Pilares */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {pillars.map((pillar) => {
          const count = posts.filter((p) => p.pillar_code === pillar.code).length;
          const hooks = Array.isArray(pillar.example_hooks) ? pillar.example_hooks : [];
          return (
            <Card key={pillar.id} className="border-slate-800">
              <CardHeader>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="purple">{pillar.target_share_pct}% del calendario</Badge>
                    <Badge variant="slate">{count} posts creados</Badge>
                  </div>
                  <CardTitle className="mt-2 text-base">{pillar.name}</CardTitle>
                  <CardDescription>{pillar.objective}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-slate-300 leading-relaxed">{pillar.description}</p>
                {pillar.tone_guidelines && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-fuchsia-300 block mb-1">
                      Tono y Reglas Visuales
                    </span>
                    <p className="text-slate-300">{pillar.tone_guidelines}</p>
                  </div>
                )}
                {hooks.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Hooks probados listos para copiar
                    </span>
                    {hooks.map((h, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800/80"
                      >
                        <span className="text-slate-200">&ldquo;{h}&rdquo;</span>
                        <CopyButton text={h} />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Cadencia semanal */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Repeat className="w-4 h-4 text-indigo-400" />
              Cadencia Semanal Sostenible (3 a 4 Publicaciones / Semana)
            </CardTitle>
            <CardDescription>
              Diseñada para un equipo técnico ágil: reutiliza grabaciones reales de tus demos y
              creativos de Meta Ads sin duplicar trabajo.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-bold">Día</th>
                  <th className="py-2.5 pr-4 font-bold">Formato</th>
                  <th className="py-2.5 pr-4 font-bold">Pilar Principal</th>
                  <th className="py-2.5 font-bold">Objetivo Comercial</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {WEEKLY_CADENCE.map((row) => (
                  <tr key={row.day}>
                    <td className="py-3 pr-4 font-bold text-white whitespace-nowrap">{row.day}</td>
                    <td className="py-3 pr-4 text-fuchsia-300 font-medium">{row.format}</td>
                    <td className="py-3 pr-4 text-slate-200">{row.pillar}</td>
                    <td className="py-3 text-slate-400">{row.goal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Embudo Orgánico → Ventas */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-400" />
              Puente de Conversión: Contenido Orgánico → Pipeline Comercial
            </CardTitle>
            <CardDescription>
              Cómo convertir visualizaciones y comentarios orgánicos en diagnósticos reales sin
              parecer spam
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FUNNEL_BRIDGE.map((item) => (
            <div
              key={item.step}
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
            >
              <p className="text-xs font-extrabold text-emerald-300">{item.step}</p>
              <p className="text-xs text-slate-300 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Respuesta rápida para comentarios/DM orgánicos */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-amber-400" />
              Guion Rápido para Comentarios y DMs Orgánicos
            </CardTitle>
            <CardDescription>
              Copia y responde en menos de 10 minutos cuando alguien comente &ldquo;DEMO&rdquo;,
              &ldquo;CITAS&rdquo; o pida precio en un post orgánico
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white">Respuesta Pública al Comentario</span>
              <CopyButton text="¡Hola! Ya te escribí por interno para mostrarte cómo quedaría para tu negocio (sin compromiso y con demo gratis en 48h) 🙌" />
            </div>
            <p className="text-slate-300">
              &ldquo;¡Hola! Ya te escribí por interno para mostrarte cómo quedaría para tu negocio
              (sin compromiso y con demo gratis en 48h) 🙌&rdquo;
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white">Mensaje Privado (DM → WhatsApp)</span>
              <CopyButton text="¡Hola! Gracias por comentar 👋 Para mostrarte un ejemplo exacto: ¿de qué rubro es tu negocio y qué te gustaría ordenar primero (citas, clientes/CRM o pedidos)? Si prefieres, podemos seguir directo por WhatsApp y te armamos tu demo gratis en 48h." />
            </div>
            <p className="text-slate-300">
              &ldquo;¡Hola! Gracias por comentar 👋 Para mostrarte un ejemplo exacto: ¿de qué rubro es
              tu negocio y qué te gustaría ordenar primero (citas, clientes/CRM o pedidos)? Si
              prefieres, podemos seguir directo por WhatsApp y te armamos tu demo gratis en
              48h.&rdquo;
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
