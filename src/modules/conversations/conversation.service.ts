import { db } from '../../database/prisma.js';

const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export async function recordConversationMessage(params: {
  userId: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  body: string;
  slackMessageTs?: string | null;
}) {
  const expiresAt = new Date(Date.now() + DEFAULT_RETENTION_MS);
  return db.orm.public.ConversationMessage.create({
    userId: params.userId,
    role: params.role,
    body: params.body.slice(0, 4000),
    slackMessageTs: params.slackMessageTs ?? null,
    expiresAt,
  });
}

export async function loadRecentConversationContext(userId: string, limit = 10) {
  const now = new Date();
  const rows = await db.orm.public.ConversationMessage.where({ userId })
    .where((m) => m.expiresAt.gt(now))
    .orderBy((m) => m.createdAt.desc())
    .limit(limit)
    .all();

  return rows.reverse().map((m) => ({
    role: m.role === 'ASSISTANT' ? ('assistant' as const) : ('user' as const),
    content: m.body,
  }));
}
