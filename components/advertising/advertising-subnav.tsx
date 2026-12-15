'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserRole } from '@/types/database.types';
import {
  BarChart3,
  Megaphone,
  Layers,
  Image as ImageIcon,
  Users2,
  GitBranch,
  Send,
  Plug,
  Settings,
  Lightbulb,
  Compass,
  Upload,
  Sparkles,
} from 'lucide-react';

interface SubnavItem {
  label: string;
  href: string;
  icon: typeof BarChart3;
  adminOnly?: boolean;
}

const PAID_ADS_ITEMS: SubnavItem[] = [
  { label: 'Resumen', href: '/advertising', icon: BarChart3, adminOnly: true },
  { label: 'Campañas', href: '/advertising/campanas', icon: Megaphone, adminOnly: true },
  { label: 'Conjuntos', href: '/advertising/conjuntos', icon: Layers, adminOnly: true },
  { label: 'Anuncios', href: '/advertising/anuncios', icon: ImageIcon, adminOnly: true },
  { label: 'Creativos', href: '/advertising/creativos', icon: Upload },
  { label: 'Leads Ads', href: '/advertising/leads', icon: Users2 },
  { label: 'Atribución', href: '/advertising/atribucion', icon: GitBranch, adminOnly: true },
  { label: 'Conversiones CAPI', href: '/advertising/conversiones', icon: Send, adminOnly: true },
];

const STRATEGY_ITEMS: SubnavItem[] = [
  { label: 'Centro de Marketing IA', href: '/advertising/marketing', icon: Compass },
  { label: 'Estrategias & Sugerencias', href: '/advertising/estrategias', icon: Lightbulb, adminOnly: true },
  { label: 'Ir a Contenido Orgánico', href: '/organic', icon: Sparkles },
];

const SYSTEM_ITEMS: SubnavItem[] = [
  { label: 'Integraciones Meta', href: '/advertising/integraciones', icon: Plug, adminOnly: true },
  { label: 'Configuración & Guardrails', href: '/advertising/configuracion', icon: Settings, adminOnly: true },
];

export function AdvertisingSubnav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const scrollerRef = useRef<HTMLDivElement>(null);

  const section =
    pathname.startsWith('/advertising/marketing') || pathname.startsWith('/advertising/estrategias')
      ? 'strategy'
      : pathname.startsWith('/advertising/integraciones') ||
          pathname.startsWith('/advertising/configuracion')
        ? 'system'
        : 'paid';

  const rawItems =
    section === 'strategy' ? STRATEGY_ITEMS : section === 'system' ? SYSTEM_ITEMS : PAID_ADS_ITEMS;

  const visibleItems = rawItems.filter((item) => !item.adminOnly || role === 'admin');

  const sectionMeta =
    section === 'strategy'
      ? {
          label: 'Estrategia & IA',
          badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
          activeClass: 'bg-amber-500/15 text-white border-amber-500/40',
          iconActiveClass: 'text-amber-400',
        }
      : section === 'system'
        ? {
            label: 'Sistema Meta',
            badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
            activeClass: 'bg-slate-800 text-white border-slate-600',
            iconActiveClass: 'text-slate-200',
          }
        : {
            label: 'Meta Ads · Pauta',
            badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
            activeClass: 'bg-indigo-500/15 text-white border-indigo-500/40',
            iconActiveClass: 'text-indigo-400',
          };

  const isItemActive = (href: string) => {
    if (href === '/advertising' || href === '/organic') return pathname === href;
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
          <span
            className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border shrink-0 mr-1.5 ${sectionMeta.badgeClass}`}
          >
            {sectionMeta.label}
          </span>
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : 'false'}
                className={`snap-start shrink-0 inline-flex items-center gap-2 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  active
                    ? `${sectionMeta.activeClass} shadow-sm`
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border-transparent'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${active ? sectionMeta.iconActiveClass : 'text-slate-500'}`}
                />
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
