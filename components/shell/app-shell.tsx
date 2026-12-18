'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { getUserRole, getRoleLabel } from '@/utils/auth/roles';
import { User } from '@supabase/supabase-js';
import { UserRole } from '@/types/database.types';
import { NotificationsBell } from '@/components/notifications/notifications-bell';
import { CommandMenu } from '@/components/shell/command-menu';
import {
  KanbanSquare,
  Calendar,
  CheckSquare,
  Users,
  FolderKanban,
  Monitor,
  FileText,
  Activity,
  PlusCircle,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Search,
  Layers,
  ChevronDown,
  Users2,
  Library,
  Megaphone,
  BarChart3,
  GitBranch,
  Send,
  Plug,
  Settings,
  Lightbulb,
  Compass,
  Upload,
  Sparkles,
  CalendarDays,
  FilePenLine,
  TrendingUp,
  MessageCircle,
} from 'lucide-react';

type WorkspaceKey = 'ventas' | 'organico' | 'ads' | 'estrategia' | 'operacion' | 'sistema';

interface NavItem {
  label: string;
  href: string;
  icon: typeof BarChart3;
  roles?: UserRole[];
}

interface NavWorkspace {
  key: WorkspaceKey;
  title: string;
  tag: string;
  dotClass: string;
  badgeClass: string;
  items: NavItem[];
}

const WORKSPACES: NavWorkspace[] = [
  {
    key: 'ventas',
    title: 'Ventas & CRM',
    tag: 'Comercial',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    items: [
      { label: 'Pipeline (Kanban)', href: '/', icon: KanbanSquare },
      { label: 'WhatsApp Inbox', href: '/whatsapp', icon: MessageCircle, roles: ['admin', 'comercial'] },
      { label: 'Directorio de Leads', href: '/leads', icon: Users2 },
      { label: 'Agenda & Citas', href: '/agenda', icon: Calendar },
      { label: 'Demos & Tokens IA', href: '/comercial/demos', icon: Monitor },
      { label: 'Propuestas', href: '/comercial/propuestas', icon: FileText },
    ],
  },
  {
    key: 'organico',
    title: 'Contenido Orgánico',
    tag: 'FB + IG',
    dotClass: 'bg-fuchsia-400',
    badgeClass: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
    items: [
      { label: 'Calendario & Resumen', href: '/organic', icon: CalendarDays, roles: ['admin', 'comercial'] },
      { label: 'Publicaciones & Copies', href: '/organic/publicaciones', icon: FilePenLine, roles: ['admin', 'comercial'] },
      { label: 'Estrategia Orgánica', href: '/organic/estrategia', icon: Sparkles, roles: ['admin', 'comercial'] },
      { label: 'Métricas Orgánicas', href: '/organic/metricas', icon: TrendingUp, roles: ['admin', 'comercial'] },
    ],
  },
  {
    key: 'ads',
    title: 'Meta Ads (Pauta)',
    tag: 'Pagado',
    dotClass: 'bg-indigo-400',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    items: [
      { label: 'Resumen Ads', href: '/advertising', icon: BarChart3, roles: ['admin'] },
      { label: 'Campañas, Conjuntos y Ads', href: '/advertising/campanas', icon: Megaphone, roles: ['admin'] },
      { label: 'Estudio de Creativos', href: '/advertising/creativos', icon: Upload, roles: ['admin', 'comercial'] },
      { label: 'Leads Publicitarios', href: '/advertising/leads', icon: Users2, roles: ['admin', 'comercial'] },
      { label: 'Atribución & ROI', href: '/advertising/atribucion', icon: GitBranch, roles: ['admin'] },
      { label: 'Conversiones CAPI', href: '/advertising/conversiones', icon: Send, roles: ['admin'] },
    ],
  },
  {
    key: 'estrategia',
    title: 'Estrategia & IA',
    tag: 'Dirección',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    items: [
      { label: 'Centro Marketing IA', href: '/advertising/marketing', icon: Compass, roles: ['admin', 'comercial'] },
      { label: 'Estrategias & Sugerencias', href: '/advertising/estrategias', icon: Lightbulb, roles: ['admin'] },
    ],
  },
  {
    key: 'operacion',
    title: 'Entrega & Operación',
    tag: 'Clientes',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    items: [
      { label: 'Cartera 360', href: '/clientes', icon: Users },
      { label: 'Proyectos de Software', href: '/proyectos', icon: FolderKanban },
      { label: 'Tareas & Seguimiento', href: '/tareas', icon: CheckSquare },
      { label: 'Recursos', href: '/recursos', icon: Library },
      { label: 'Dashboard Ejecutivo', href: '/dashboard', icon: Activity },
    ],
  },
  {
    key: 'sistema',
    title: 'Sistema Meta',
    tag: 'Técnico',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
    items: [
      { label: 'Integraciones Meta', href: '/advertising/integraciones', icon: Plug, roles: ['admin'] },
      { label: 'Configuración & Guardrails', href: '/advertising/configuracion', icon: Settings, roles: ['admin'] },
    ],
  },
];

function detectWorkspace(pathname: string): WorkspaceKey {
  if (pathname.startsWith('/organic')) return 'organico';
  if (
    pathname.startsWith('/advertising/marketing') ||
    pathname.startsWith('/advertising/estrategias')
  ) {
    return 'estrategia';
  }
  if (
    pathname.startsWith('/advertising/integraciones') ||
    pathname.startsWith('/advertising/configuracion')
  ) {
    return 'sistema';
  }
  if (pathname.startsWith('/advertising')) return 'ads';
  if (
    pathname.startsWith('/clientes') ||
    pathname.startsWith('/proyectos') ||
    pathname.startsWith('/tareas') ||
    pathname.startsWith('/recursos') ||
    pathname.startsWith('/dashboard')
  ) {
    return 'operacion';
  }
  return 'ventas';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('comercial');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [isCommandOpen, setIsCommandOpen] = useState<boolean>(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState<boolean>(false);
  const [openGroups, setOpenGroups] = useState<Record<WorkspaceKey, boolean>>({
    ventas: true,
    organico: true,
    ads: true,
    estrategia: true,
    operacion: false,
    sistema: false,
  });
  const userMenuRef = useRef<HTMLDivElement>(null);

  const activeWorkspace = detectWorkspace(pathname);

  // Asegurar que el workspace actual siempre esté desplegado al navegar
  useEffect(() => {
    setOpenGroups((prev) => (prev[activeWorkspace] ? prev : { ...prev, [activeWorkspace]: true }));
  }, [activeWorkspace]);

  // Cargar usuario + rol real verificado desde profiles
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data?.user) {
        setUser(data.user);
        const { data: prof } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .maybeSingle();
        const dbRole = prof?.role as UserRole | undefined;
        setRole(
          dbRole === 'admin' || dbRole === 'comercial' || dbRole === 'tecnico' || dbRole === 'soporte'
            ? dbRole
            : getUserRole(data.user)
        );
      }
    });
  }, [supabase]);

  // Estado colapsado del sidebar en desktop
  useEffect(() => {
    try {
      const saved = localStorage.getItem('rsd_sidebar_collapsed');
      if (saved !== null) setIsCollapsed(saved === 'true');
    } catch {
      // ignore
    }
  }, []);

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rsd_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleGroup = (key: WorkspaceKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Atajo global Ctrl+K / Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cerrar menú de usuario al hacer clic fuera
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  // Rutas públicas sin shell
  if (pathname === '/login' || pathname === '/privacidad') {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const isActive = (href: string) => {
    if (href === '/' || href === '/advertising' || href === '/organic') return pathname === href;
    if (href === '/advertising/campanas') {
      return (
        pathname.startsWith('/advertising/campanas') ||
        pathname.startsWith('/advertising/conjuntos') ||
        pathname.startsWith('/advertising/anuncios')
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const getBreadcrumbs = (): [string, string] => {
    if (pathname === '/') return ['Ventas & CRM', 'Pipeline Kanban'];
    if (pathname.startsWith('/whatsapp')) return ['Ventas & CRM', 'WhatsApp Inbox'];
    if (pathname.startsWith('/leads')) return ['Ventas & CRM', 'Directorio de Leads'];
    if (pathname === '/nuevo-lead') return ['Ventas & CRM', 'Nuevo Lead'];
    if (pathname.startsWith('/agenda')) return ['Ventas & CRM', 'Agenda & Citas'];
    if (pathname.startsWith('/comercial/demos')) return ['Ventas & CRM', 'Demos & Tokens IA'];
    if (pathname.startsWith('/comercial/propuestas')) return ['Ventas & CRM', 'Propuestas'];

    if (pathname === '/organic') return ['Contenido Orgánico', 'Calendario & Resumen'];
    if (pathname.startsWith('/organic/publicaciones')) return ['Contenido Orgánico', 'Publicaciones & Copies'];
    if (pathname.startsWith('/organic/estrategia')) return ['Contenido Orgánico', 'Estrategia Orgánica'];
    if (pathname.startsWith('/organic/metricas')) return ['Contenido Orgánico', 'Métricas Orgánicas'];

    if (pathname === '/advertising') return ['Meta Ads', 'Resumen'];
    if (pathname.startsWith('/advertising/campanas')) return ['Meta Ads', 'Campañas'];
    if (pathname.startsWith('/advertising/conjuntos')) return ['Meta Ads', 'Conjuntos'];
    if (pathname.startsWith('/advertising/anuncios')) return ['Meta Ads', 'Anuncios'];
    if (pathname.startsWith('/advertising/creativos')) return ['Meta Ads', 'Estudio Creativos'];
    if (pathname.startsWith('/advertising/leads')) return ['Meta Ads', 'Leads Publicitarios'];
    if (pathname.startsWith('/advertising/atribucion')) return ['Meta Ads', 'Atribución'];
    if (pathname.startsWith('/advertising/conversiones')) return ['Meta Ads', 'Conversiones CAPI'];

    if (pathname.startsWith('/advertising/marketing')) return ['Estrategia & IA', 'Centro Marketing IA'];
    if (pathname.startsWith('/advertising/estrategias')) return ['Estrategia & IA', 'Estrategias & Sugerencias'];

    if (pathname.startsWith('/advertising/integraciones')) return ['Sistema Meta', 'Integraciones'];
    if (pathname.startsWith('/advertising/configuracion')) return ['Sistema Meta', 'Configuración'];

    if (pathname.startsWith('/clientes')) return ['Operación', 'Cartera 360'];
    if (pathname.startsWith('/proyectos')) return ['Operación', 'Proyectos'];
    if (pathname.startsWith('/tareas')) return ['Operación', 'Tareas'];
    if (pathname.startsWith('/recursos')) return ['Operación', 'Recursos'];
    if (pathname.startsWith('/dashboard')) return ['Operación', 'Dashboard Ejecutivo'];
    return ['RSD Solutions', 'CRM'];
  };

  const visibleWorkspaces = WORKSPACES.map((ws) => ({
    ...ws,
    items: ws.items.filter((item) => !item.roles || item.roles.includes(role)),
  })).filter((ws) => ws.items.length > 0);

  const activeWsObj =
    visibleWorkspaces.find((w) => w.key === activeWorkspace) || visibleWorkspaces[0];
  const breadcrumbs = getBreadcrumbs();

  const canAccessMarketing = role === 'admin' || role === 'comercial';

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col antialiased text-slate-100">
      <CommandMenu isOpen={isCommandOpen} onClose={() => setIsCommandOpen(false)} />

      <div className="flex flex-1 min-h-screen">
        {/* ─── DESKTOP SIDEBAR MODULAR ─── */}
        <aside
          className={`hidden md:flex flex-col border-r border-slate-800/80 bg-slate-950 sticky top-0 h-screen transition-all duration-300 z-30 select-none ${
            isCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          {/* Marca */}
          <div className="h-16 px-4 border-b border-slate-800/80 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 flex-shrink-0 group-hover:scale-105 transition-transform">
                <Layers className="w-5 h-5" />
              </div>
              {!isCollapsed && (
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-sm tracking-tight text-white truncate">
                      RSD Solutions
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      OS
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 truncate">CRM · Orgánico · Ads</span>
                </div>
              )}
            </Link>

            <button
              onClick={toggleCollapsed}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition-colors"
              title={isCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Grupos / Workspaces colapsables */}
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
            {visibleWorkspaces.map((ws) => {
              const isCurrentWs = ws.key === activeWorkspace;
              const isOpen = isCollapsed ? true : openGroups[ws.key];

              return (
                <div
                  key={ws.key}
                  className={`rounded-xl transition-colors ${
                    !isCollapsed && isCurrentWs
                      ? 'bg-slate-900/50 border border-slate-800/90 p-1.5'
                      : 'p-0.5'
                  }`}
                >
                  {!isCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(ws.key)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-900/80 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ws.dotClass}`} />
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                            isCurrentWs ? 'text-white' : 'text-slate-400'
                          }`}
                        >
                          {ws.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                          {ws.tag}
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                            isOpen ? 'rotate-0' : '-rotate-90'
                          }`}
                        />
                      </div>
                    </button>
                  )}

                  {isOpen && (
                    <div className={`${!isCollapsed ? 'mt-1' : ''} space-y-0.5`}>
                      {ws.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.href);

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            title={isCollapsed ? `${ws.title} · ${item.label}` : undefined}
                            className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-all ${
                              active
                                ? 'bg-gradient-to-r from-indigo-500/20 to-violet-500/10 text-white font-semibold border border-indigo-500/35 shadow-sm'
                                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/80 border border-transparent'
                            } ${isCollapsed ? 'justify-center' : ''}`}
                          >
                            <Icon
                              className={`w-4 h-4 flex-shrink-0 transition-colors ${
                                active ? 'text-indigo-400' : 'text-slate-400 group-hover:text-slate-200'
                              }`}
                            />
                            {!isCollapsed && <span className="truncate flex-1">{item.label}</span>}
                            {!isCollapsed && active && (
                              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${ws.dotClass}`} />
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Acción Rápida */}
          <div className="p-3 border-t border-slate-800/80 bg-slate-950/60">
            <Link
              href="/nuevo-lead"
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-lg shadow-indigo-500/20 transition-all ${
                isCollapsed ? 'justify-center p-2.5' : ''
              }`}
              title="Registrar Nuevo Lead"
            >
              <PlusCircle className="w-4 h-4 flex-shrink-0" />
              {!isCollapsed && <span>Nuevo Lead</span>}
            </Link>
          </div>
        </aside>

        {/* ─── MOBILE DRAWER (SLIDE-OVER ORDENADO POR MÓDULOS) ─── */}
        {isMobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
              onClick={() => setIsMobileOpen(false)}
            />
            <div className="relative w-80 max-w-[86vw] bg-slate-950 border-r border-slate-800 h-full flex flex-col z-10 animate-in slide-in-from-left duration-200">
              <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-extrabold text-sm text-white block leading-tight">
                      RSD Solutions
                    </span>
                    <span className="text-[10px] text-slate-400">CRM · Orgánico · Meta Ads</span>
                  </div>
                </div>
                <button
                  onClick={() => setIsMobileOpen(false)}
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {visibleWorkspaces.map((ws) => {
                  const isCurrentWs = ws.key === activeWorkspace;
                  return (
                    <div
                      key={ws.key}
                      className={`rounded-xl p-2 space-y-1 border ${
                        isCurrentWs
                          ? 'bg-slate-900/70 border-slate-700'
                          : 'bg-slate-950 border-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center justify-between px-2 py-1">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${ws.dotClass}`} />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            {ws.title}
                          </span>
                        </div>
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                          {ws.tag}
                        </span>
                      </div>
                      {ws.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setIsMobileOpen(false)}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium ${
                              active
                                ? 'bg-indigo-600/20 text-white font-semibold border border-indigo-500/40'
                                : 'text-slate-300 hover:text-white hover:bg-slate-900'
                            }`}
                          >
                            <Icon className={`w-4 h-4 ${active ? 'text-indigo-400' : 'text-slate-400'}`} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              <div className="p-3 border-t border-slate-800">
                <Link
                  href="/nuevo-lead"
                  onClick={() => setIsMobileOpen(false)}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-semibold text-xs text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Nuevo Lead</span>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* ─── ÁREA PRINCIPAL ─── */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* ─── HEADER GLOBAL CON INDICADOR DE ÁREA ─── */}
          <header className="h-16 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md sticky top-0 z-20 px-3 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={() => setIsMobileOpen(true)}
                className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-900 border border-slate-800 flex-shrink-0"
                title="Abrir menú"
              >
                <Menu className="w-5 h-5" />
              </button>

              {activeWsObj && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border flex-shrink-0 ${activeWsObj.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${activeWsObj.dotClass}`} />
                  {activeWsObj.title}
                </span>
              )}

              <nav className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                <span className="sm:hidden text-slate-400 font-medium truncate">{breadcrumbs[0]}</span>
                <span className="sm:hidden text-slate-600">/</span>
                <span className="text-white font-bold tracking-tight truncate">
                  {breadcrumbs[1]}
                </span>
              </nav>
            </div>

            {/* Accesos rápidos de módulo en desktop + Búsqueda + Notificaciones + Perfil */}
            <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
              {canAccessMarketing && (
                <div className="hidden xl:flex items-center gap-1 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
                  <Link
                    href="/"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      activeWorkspace === 'ventas'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Ventas
                  </Link>
                  <Link
                    href="/organic"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      activeWorkspace === 'organico'
                        ? 'bg-fuchsia-500/20 text-fuchsia-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Orgánico
                  </Link>
                  <Link
                    href={role === 'admin' ? '/advertising' : '/advertising/creativos'}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      activeWorkspace === 'ads'
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Meta Ads
                  </Link>
                  <Link
                    href="/advertising/marketing"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      activeWorkspace === 'estrategia'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Estrategia IA
                  </Link>
                </div>
              )}

              <button
                onClick={() => setIsCommandOpen(true)}
                className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 hover:border-slate-700 text-xs text-slate-400 hover:text-slate-200 transition-all shadow-sm"
              >
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden lg:inline text-slate-400">Buscar o ir a...</span>
                <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 bg-slate-950 border border-slate-800 rounded-md">
                  ⌘K
                </kbd>
              </button>

              <button
                onClick={() => setIsCommandOpen(true)}
                className="sm:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800"
                title="Buscar"
              >
                <Search className="w-4 h-4" />
              </button>

              <NotificationsBell />

              {/* Perfil */}
              <div className="relative" ref={userMenuRef}>
                <button
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-900 transition-colors border border-transparent hover:border-slate-800"
                >
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold shadow-md shadow-indigo-500/20">
                    {user?.email ? user.email.substring(0, 2).toUpperCase() : 'RS'}
                  </div>
                  <div className="hidden lg:flex flex-col text-left">
                    <span className="text-xs font-semibold text-white truncate max-w-[120px]">
                      {user?.email?.split('@')[0] || 'Usuario'}
                    </span>
                    <span
                      className={`text-[10px] font-semibold ${
                        role === 'admin' ? 'text-violet-400' : 'text-indigo-400'
                      }`}
                    >
                      {getRoleLabel(role)}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl shadow-black/80 p-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                    <div className="px-3 py-2 border-b border-slate-800">
                      <p className="text-xs font-bold text-white truncate">{user?.email}</p>
                      <p className="text-[10px] text-indigo-400 font-semibold mt-0.5">
                        {role === 'admin' ? 'Super Admin' : 'Asesor Comercial'}
                      </p>
                    </div>
                    <div className="py-1">
                      <Link
                        href="/dashboard"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800/60 rounded-xl transition-colors"
                      >
                        <Activity className="w-4 h-4 text-indigo-400" />
                        Dashboard Ejecutivo
                      </Link>
                      <Link
                        href="/organic/publicaciones"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800/60 rounded-xl transition-colors"
                      >
                        <Sparkles className="w-4 h-4 text-fuchsia-400" />
                        Contenido Orgánico
                      </Link>
                      <Link
                        href="/nuevo-lead"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800/60 rounded-xl transition-colors"
                      >
                        <PlusCircle className="w-4 h-4 text-emerald-400" />
                        Nuevo Prospecto
                      </Link>
                    </div>
                    <div className="pt-1 border-t border-slate-800">
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        Cerrar Sesión
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* ─── CONTENIDO PRINCIPAL (padding inferior extra en móvil para la barra rápida) ─── */}
          <main className="flex-1 flex flex-col pb-20 md:pb-0">{children}</main>
        </div>
      </div>

      {/* ─── BARRA INFERIOR RÁPIDA EN MÓVIL (5 ACCESOS DIRECTOS POR PILAR) ─── */}
      <nav
        aria-label="Navegación rápida móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-lg px-2 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold ${
              activeWorkspace === 'ventas' ? 'text-emerald-300 bg-emerald-500/10' : 'text-slate-400'
            }`}
          >
            <KanbanSquare className="w-4 h-4 mb-0.5" />
            Ventas
          </Link>
          {canAccessMarketing ? (
            <Link
              href="/organic"
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold ${
                activeWorkspace === 'organico' ? 'text-fuchsia-300 bg-fuchsia-500/10' : 'text-slate-400'
              }`}
            >
              <Sparkles className="w-4 h-4 mb-0.5" />
              Orgánico
            </Link>
          ) : (
            <Link
              href="/agenda"
              className="flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-400"
            >
              <Calendar className="w-4 h-4 mb-0.5" />
              Agenda
            </Link>
          )}
          {canAccessMarketing ? (
            <Link
              href={role === 'admin' ? '/advertising' : '/advertising/creativos'}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold ${
                activeWorkspace === 'ads' ? 'text-indigo-300 bg-indigo-500/10' : 'text-slate-400'
              }`}
            >
              <Megaphone className="w-4 h-4 mb-0.5" />
              Ads
            </Link>
          ) : (
            <Link
              href="/proyectos"
              className="flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-400"
            >
              <FolderKanban className="w-4 h-4 mb-0.5" />
              Proyectos
            </Link>
          )}
          {canAccessMarketing ? (
            <Link
              href="/advertising/marketing"
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold ${
                activeWorkspace === 'estrategia' ? 'text-amber-300 bg-amber-500/10' : 'text-slate-400'
              }`}
            >
              <Compass className="w-4 h-4 mb-0.5" />
              IA
            </Link>
          ) : (
            <Link
              href="/tareas"
              className="flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-400"
            >
              <CheckSquare className="w-4 h-4 mb-0.5" />
              Tareas
            </Link>
          )}
          <button
            type="button"
            onClick={() => setIsMobileOpen(true)}
            className="flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-400 hover:text-white"
          >
            <Menu className="w-4 h-4 mb-0.5" />
            Menú
          </button>
        </div>
      </nav>
    </div>
  );
}
