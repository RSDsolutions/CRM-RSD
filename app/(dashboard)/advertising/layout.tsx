import { redirect } from 'next/navigation';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { AdvertisingSubnav } from '@/components/advertising/advertising-subnav';

export const revalidate = 0;

export default async function AdvertisingLayout({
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
      <AdvertisingSubnav role={auth.role} />
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {children}
      </div>
    </div>
  );
}
