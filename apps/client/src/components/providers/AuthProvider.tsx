'use client';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { restoreSession } from '@/lib/api';
import { CommandPalette } from '@/components/CommandPalette';

const PUBLIC_PATHS = ['/login', '/terms', '/privacy'];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
    if (isPublic) {
      setReady(true);
      return;
    }
    let cancelled = false;
    // The access token lives in memory, so after a reload ask the server for a new one.
    restoreSession().then((ok) => {
      if (cancelled) return;
      if (ok) setReady(true);
      else router.replace('/login');
    });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  if (isPublic) return <>{children}</>;

  if (!ready) {
    return (
      <div className="flex items-center justify-center h-screen w-screen bg-surface">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <CommandPalette />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">{children}</div>
    </>
  );
}
