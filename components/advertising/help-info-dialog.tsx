'use client';

import { useEffect, useState } from 'react';
import { HelpCircle, X, BookOpen, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

export interface HelpOptionSpec {
  id: string;
  title: string;
  category?: string;
  whatIs: string;
  howToUse: string;
  recommended?: string;
  caution?: string;
}

export function HelpInfoButton({
  spec,
  compact = false,
}: {
  spec: HelpOptionSpec;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        title={`¿Qué es "${spec.title}"? Clic para ver explicación`}
        aria-label={`Explicación de ${spec.title}`}
        className={`inline-flex items-center justify-center rounded-full border border-slate-700/80 bg-slate-900/90 text-slate-400 hover:text-indigo-300 hover:border-indigo-500/50 hover:bg-indigo-500/15 transition-colors flex-shrink-0 ${
          compact ? 'w-4 h-4' : 'w-5 h-5'
        }`}
      >
        <HelpCircle className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`help-title-${spec.id}`}
        >
          <div
            className="w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700/90 shadow-2xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/70 flex items-start justify-between gap-3">
              <div className="space-y-1">
                {spec.category && (
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 rounded-md">
                    {spec.category}
                  </span>
                )}
                <h3
                  id={`help-title-${spec.id}`}
                  className="text-base font-black text-white leading-snug"
                >
                  {spec.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                aria-label="Cerrar explicación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs leading-relaxed">
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 space-y-1">
                <p className="text-[11px] font-bold text-indigo-300 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" /> ¿Qué es y para qué sirve?
                </p>
                <p className="text-slate-200">{spec.whatIs}</p>
              </div>

              <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 p-3.5 space-y-1">
                <p className="text-[11px] font-bold text-slate-300">
                  ¿Cómo funciona en RSD Solutions?
                </p>
                <p className="text-slate-300">{spec.howToUse}</p>
              </div>

              {spec.recommended && (
                <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 p-3.5 space-y-1">
                  <p className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Valor o uso recomendado
                  </p>
                  <p className="text-emerald-100">{spec.recommended}</p>
                </div>
              )}

              {spec.caution && (
                <div className="rounded-xl bg-amber-500/[0.08] border border-amber-500/25 p-3.5 space-y-1">
                  <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Precaución importante
                  </p>
                  <p className="text-amber-100">{spec.caution}</p>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/40 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function HelpGuideDialogButton({
  guideTitle,
  guideSubtitle,
  items,
}: {
  guideTitle: string;
  guideSubtitle: string;
  items: HelpOptionSpec[];
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-200 text-xs font-semibold transition-colors"
      >
        <BookOpen className="w-3.5 h-3.5 text-indigo-300" />
        <span>Guía de esta vista</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/70 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-400" />
                  {guideTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{guideSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Cerrar guía"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    {item.category && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2 py-0.5 rounded-md">
                        {item.category}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300 leading-relaxed">{item.whatIs}</p>
                  <p className="text-slate-400 leading-relaxed">
                    <strong className="text-slate-200">Uso en RSD:</strong> {item.howToUse}
                  </p>
                  {item.recommended && (
                    <p className="text-emerald-300 text-[11px]">
                      <strong>Recomendado:</strong> {item.recommended}
                    </p>
                  )}
                  {item.caution && (
                    <p className="text-amber-300 text-[11px]">
                      <strong>Precaución:</strong> {item.caution}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                También puedes tocar el ícono <strong className="text-indigo-300">(?)</strong> al lado de cada opción puntual.
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                Cerrar guía
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
