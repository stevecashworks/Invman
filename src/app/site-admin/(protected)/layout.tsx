import React from 'react';
import { redirect } from 'next/navigation';
import { getSiteAdminSession } from '@/lib/siteAdminAuth';
import { SiteAdminShell } from '@/components/site-admin/SiteAdminShell';

export const dynamic = 'force-dynamic';

export default async function ProtectedSiteAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSiteAdminSession();
  if (!session) {
    redirect('/site-admin');
  }
  return <SiteAdminShell adminEmail={session.email}>{children}</SiteAdminShell>;
}
