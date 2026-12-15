'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, FilePenLine, Sparkles, TrendingUp } from 'lucide-react';

const ORGANIC_ITEMS = [
  { label: 'Calendario & Resumen', href: '/organic', icon: CalendarDays },
  { label: 'Publicaciones & Copies', href: '/organic/publicaciones', icon: FilePenLine },
  { label: 'Estrategia Orgánica', href: '/organic/estrategia', icon: Sparkles },
  { label: 'Métricas Orgánicas', href: '/organic/metricas', icon: TrendingUp },
];

export function OrganicSubnav() {
  const pathname = usePathname();
  const scrollerRef = useRef<HTMLDivElement>(null);

  const isItemActive = (href: string) => {
    if (href === '/organic') return pathname === '/organic';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const activeEl = scroller.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    const target = activeEl.offsetLeft - scroller.clientWidth / 2 + activeEl.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [pathname]);

  return (
    <div className="border-b border-slate-800/80 bg-slate-950/75 backdrop-blur-sm sticky top-16 z-10">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 relative">
        <div
          ref={scrollerRef}
          className="flex items-center gap-1.5 overflow-x-auto py-2.5 no-scrollbar scroll-smooth snap-x"
        >
          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border shrink-0 mr-1.5 bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30">
            Orgánico · FB + IG
          </span>
          {ORGANIC_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : 'false'}
                className={`snap-start shrink-0 inline-flex items-center gap-2 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  active
                    ? 'bg-fuchsia-500/15 text-white border-fuchsia-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-fuchsia-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
        <div className="pointer-events-none absolute right-0 top-0 h-full w-8 bg-gradient-to-l from-slate-950 to-transparent md:hidden" />
      </div>
    </div>
  );
}
