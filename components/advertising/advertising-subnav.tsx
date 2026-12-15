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
} from 'lucide-react';

interface SubnavItem {
  label: string;
  href: string;
  icon: typeof BarChart3;
  adminOnly?: boolean;
}

const SUBNAV_ITEMS: SubnavItem[] = [
  { label: 'Resumen', href: '/advertising', icon: BarChart3, adminOnly: true },
  { label: 'Campañas', href: '/advertising/campanas', icon: Megaphone, adminOnly: true },
  { label: 'Conjuntos', href: '/advertising/conjuntos', icon: Layers, adminOnly: true },
  { label: 'Anuncios', href: '/advertising/anuncios', icon: ImageIcon, adminOnly: true },
  { label: 'Creativos', href: '/advertising/creativos', icon: Upload },
  { label: 'Marketing IA', href: '/advertising/marketing', icon: Compass },
  { label: 'Estrategias', href: '/advertising/estrategias', icon: Lightbulb, adminOnly: true },
  { label: 'Leads publicitarios', href: '/advertising/leads', icon: Users2 },
  { label: 'Atribución', href: '/advertising/atribucion', icon: GitBranch, adminOnly: true },
  { label: 'Conversiones', href: '/advertising/conversiones', icon: Send, adminOnly: true },
  { label: 'Integraciones', href: '/advertising/integraciones', icon: Plug, adminOnly: true },
  { label: 'Configuración', href: '/advertising/configuracion', icon: Settings, adminOnly: true },
];

export function AdvertisingSubnav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const visibleItems = SUBNAV_ITEMS.filter((item) => !item.adminOnly || role === 'admin');

  const isItemActive = (href: string) => {
    if (href === '/advertising') return pathname === '/advertising';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // En móvil la barra es desplazable: centra automáticamente la pestaña activa para que siempre sea visible
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const activeEl = scroller.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    const target = activeEl.offsetLeft - scroller.clientWidth / 2 + activeEl.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [pathname]);

  return (
    <div className="border-b border-slate-800/80 bg-slate-950/60 backdrop-blur-sm sticky top-16 z-10">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 relative">
        <div
          ref={scrollerRef}
          className="flex items-center gap-1.5 overflow-x-auto py-2.5 no-scrollbar scroll-smooth snap-x"
        >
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
                    ? 'bg-indigo-500/15 text-white border-indigo-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
        {/* Indicador visual de que hay más pestañas a la derecha (solo móvil) */}
        <div className="pointer-events-none absolute right-0 top-0 h-full w-8 bg-gradient-to-l from-slate-950 to-transparent md:hidden" />
      </div>
    </div>
  );
}
