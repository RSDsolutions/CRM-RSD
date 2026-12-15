import { redirect } from 'next/navigation';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { OrganicSubnav } from '@/components/organic/organic-subnav';

export const revalidate = 0;

export default async function OrganicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getVerifiedAuthContext();

  if (!auth) {
    redirect('/login');
  }

  if (auth.role !== 'admin' && auth.role !== 'comercial') {
    redirect('/');
  }

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <OrganicSubnav />
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {children}
      </div>
    </div>
  );
}
