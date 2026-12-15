import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/shell/app-shell';

export const metadata: Metadata = {
  title: 'RSD Solutions | CRM B2B & Prospección Inteligente',
  description: 'Sistema integral de gestión comercial, prospección de leads, diagnósticos y producción técnica para RSD Solutions',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#020617',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased flex flex-col">
        <AppShell>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
