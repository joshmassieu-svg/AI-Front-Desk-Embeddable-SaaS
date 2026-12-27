import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { escapeCsvCell, requireWebsiteAccess } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get('websiteId');

  const auth = await requireWebsiteAccess(req, websiteId);
  if (!auth.authorized) return auth.response;

  const leads = await db.getLeadsAsync(auth.website.id);

  const header = 'ID,Name,Email,Phone,Company,Source URL,Created At\n';
  const rows = leads
    .map((l) =>
      [
        escapeCsvCell(l.id),
        escapeCsvCell(l.name),
        escapeCsvCell(l.email),
        escapeCsvCell(l.phone || ''),
        escapeCsvCell(l.company || ''),
        escapeCsvCell(l.sourceUrl || ''),
        escapeCsvCell(l.createdAt),
      ].join(',')
    )
    .join('\n');

  const csvContent = header + rows;

  return new NextResponse(csvContent, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="leads-export-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
