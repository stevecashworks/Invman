import { NextResponse } from 'next/server';
import { getBillingConfig } from '@/lib/platformStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const config = getBillingConfig();
  return NextResponse.json({ config });
}
