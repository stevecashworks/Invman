import { redirect } from 'next/navigation';
import { getSiteAdminSession, isSiteAdminConfigured } from '@/lib/siteAdminAuth';
import { SiteAdminLoginClient } from '@/components/site-admin/SiteAdminLoginClient';

export const dynamic = 'force-dynamic';

export default async function SiteAdminLoginPage() {
  const session = await getSiteAdminSession();
  if (session) {
    redirect('/site-admin/dashboard');
  }
  return <SiteAdminLoginClient configured={isSiteAdminConfigured()} />;
}
