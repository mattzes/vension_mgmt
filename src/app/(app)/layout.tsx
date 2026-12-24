'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { DataProvider, useData } from '@/components/DataProvider';
import { AppShell } from '@/components/AppShell';
import { Onboarding } from '@/components/Onboarding';
import { Splash } from '@/components/Splash';

function Guarded({ children }: { children: React.ReactNode }) {
  const { ready, households } = useData();
  if (!ready) return <Splash />;
  if (households.length === 0) return <Onboarding />;
  return <AppShell>{children}</AppShell>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'signedOut') router.replace(`/login?returnTo=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  if (status !== 'signedIn') return <Splash />;
  return (
    <DataProvider>
      <Guarded>{children}</Guarded>
    </DataProvider>
  );
}
