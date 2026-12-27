import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { crawlSinglePage, crawlSite } from '@/lib/crawler';
import { chunkText } from '@/lib/chunking';
import { embedBatch } from '@/lib/embeddings';
import { normalizeUrl } from '@/lib/url-safety';
import { requireWebsiteAccess } from '@/lib/security';
import { getWebsitePlanLimitsAsync } from '@/lib/plans';

async function ingestPage(
  websiteId: string,
  page: { url: string; title: string; content: string },
  crawlJobId?: string
) {
  const item = await db.addKnowledgeItemAsync({
    websiteId,
    type: 'url',
    title: page.title || page.url,
    sourceUrl: page.url,
    content: page.content,
    chunksCount: 0,
    status: 'processing',
    ...(crawlJobId ? { crawlJobId } : {}),
  });

  const chunks = chunkText(page.content, page.title);
  const embedded = await embedBatch(
    chunks.map((c) => c.text),
    'RETRIEVAL_DOCUMENT'
  );

  const successfulChunks = embedded
    .map((e, i) => ({ e, chunk: chunks[i] }))
    .filter(({ e }) => e.embedding !== null);

  await db.addKnowledgeChunksAsync(
    successfulChunks.map(({ e, chunk }) => ({
      knowledgeItemId: item.id,
      websiteId,
      content: e.text,
      sourceUrl: page.url,
      chunkIndex: chunk.index,
      embedding: e.embedding as number[],
    }))
  );

  const failedCount = embedded.length - successfulChunks.length;
  await db.updateKnowledgeItemStatusAsync(
    item.id,
    successfulChunks.length > 0 ? 'indexed' : 'error',
    successfulChunks.length
  );

  return { item, chunksIndexed: successfulChunks.length, chunksFailed: failedCount };
}

export async function POST(req: NextRequest) {
  try {
    const { websiteId, url, mode } = await req.json();

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    const auth = await requireWebsiteAccess(req, websiteId);
    if (!auth.authorized) return auth.response;

    const [planLimits, existingItems] = await Promise.all([
      getWebsitePlanLimitsAsync(auth.website),
      db.getKnowledgeItemsAsync(auth.website.id),
    ]);

    const remainingSlots = planLimits.maxKnowledgeSources - existingItems.length;
    if (remainingSlots <= 0) {
      return NextResponse.json(
        {
          error: `Your ${planLimits.name} plan allows up to ${planLimits.maxKnowledgeSources} knowledge sources. Delete older pages or upgrade in Billing.`,
          code: 'PLAN_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const targetUrl = normalizeUrl(url);

    if (mode === 'site') {
      let result;
      try {
        result = await crawlSite(targetUrl);
      } catch (err: any) {
        return NextResponse.json({ error: `Site crawl failed: ${err.message}` }, { status: 400 });
      }

      if (result.pages.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'No accessible pages could be crawled. Check if URL is public and valid.',
            failed: result.failed,
            skippedByRobots: result.skippedByRobots,
          },
          { status: 400 }
        );
      }

      const pagesToIngest = result.pages.slice(0, remainingSlots);
      const crawlJobId = `crawljob_${Date.now()}`;
      const ingested = [];
      for (const page of pagesToIngest) {
        try {
          ingested.push(await ingestPage(auth.website.id, page, crawlJobId));
        } catch (err: any) {
          result.failed.push({ url: page.url, reason: `Ingestion failed: ${err.message}` });
        }
      }

      return NextResponse.json({
        success: true,
        crawlJobId,
        pagesIndexed: ingested.length,
        pagesFailed: result.failed.length,
        skippedByPlanLimit: Math.max(0, result.pages.length - pagesToIngest.length),
        skippedByRobots: result.skippedByRobots,
        failed: result.failed,
      });
    }

    // Single-page mode
    let page;
    try {
      page = await crawlSinglePage(targetUrl);
    } catch (err: any) {
      return NextResponse.json({ error: `Crawl failed: ${err.message}` }, { status: 400 });
    }

    const result = await ingestPage(auth.website.id, page);
    return NextResponse.json({ success: true, item: result.item, chunksIndexed: result.chunksIndexed });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Crawl failed' }, { status: 500 });
  }
}
