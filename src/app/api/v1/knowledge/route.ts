import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { firebaseDb } from '@/lib/firebase-admin';
import { chunkText } from '@/lib/chunking';
import { embedBatch } from '@/lib/embeddings';
import { requireWebsiteAccess } from '@/lib/security';
import { getWebsitePlanLimitsAsync } from '@/lib/plans';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get('websiteId');

  const auth = await requireWebsiteAccess(req, websiteId);
  if (!auth.authorized) return auth.response;

  const items = await db.getKnowledgeItemsAsync(auth.website.id);
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { websiteId, type = 'text', title, content, fileName, sourceUrl } = body;

    if (!title || !content) {
      return NextResponse.json({ error: 'Title and content required' }, { status: 400 });
    }

    const auth = await requireWebsiteAccess(req, websiteId);
    if (!auth.authorized) return auth.response;

    // Enforce plan knowledge source limit
    const [planLimits, existingItems] = await Promise.all([
      getWebsitePlanLimitsAsync(auth.website),
      db.getKnowledgeItemsAsync(auth.website.id),
    ]);

    if (existingItems.length >= planLimits.maxKnowledgeSources) {
      return NextResponse.json(
        {
          error: `Your ${planLimits.name} plan allows up to ${planLimits.maxKnowledgeSources} knowledge sources. Delete an older item or upgrade your plan in Billing.`,
          code: 'PLAN_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const item = await db.addKnowledgeItemAsync({
      websiteId: auth.website.id,
      type,
      title,
      content,
      fileName,
      sourceUrl,
      chunksCount: 0,
      status: 'processing',
    });

    const chunks = chunkText(content, title);
    const embedded = await embedBatch(
      chunks.map((c) => c.text),
      'RETRIEVAL_DOCUMENT'
    );
    const successful = embedded
      .map((e, i) => ({ e, chunk: chunks[i] }))
      .filter(({ e }) => e.embedding !== null);

    await db.addKnowledgeChunksAsync(
      successful.map(({ e, chunk }) => ({
        knowledgeItemId: item.id,
        websiteId: auth.website.id,
        content: e.text,
        sourceUrl,
        chunkIndex: chunk.index,
        embedding: e.embedding as number[],
      }))
    );

    await db.updateKnowledgeItemStatusAsync(
      item.id,
      successful.length > 0 ? 'indexed' : 'error',
      successful.length
    );

    return NextResponse.json({
      success: true,
      item: {
        ...item,
        status: successful.length > 0 ? 'indexed' : 'error',
        chunksCount: successful.length,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error adding item' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  let websiteId = searchParams.get('websiteId');

  if (!id) {
    return NextResponse.json({ error: 'ID required' }, { status: 400 });
  }

  // Resolve owning websiteId directly from the stored item so callers cannot forge it
  try {
    if (firebaseDb) {
      const snap = await firebaseDb.collection('knowledgeItems').doc(id).get();
      if (snap.exists) {
        websiteId = (snap.data() as any)?.websiteId || websiteId;
      }
    } else {
      const { doc, getDoc } = await import('firebase/firestore');
      const { db: clientFirestore } = await import('@/lib/firebase');
      const snap = await getDoc(doc(clientFirestore, 'knowledgeItems', id));
      if (snap.exists()) {
        websiteId = (snap.data() as any)?.websiteId || websiteId;
      }
    }
  } catch (err) {
    console.warn('[knowledge DELETE] could not look up item owner:', err);
  }

  const auth = await requireWebsiteAccess(req, websiteId);
  if (!auth.authorized) return auth.response;

  const success = await db.deleteKnowledgeItemAsync(id);
  return NextResponse.json({ success });
}
