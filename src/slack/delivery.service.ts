import type { KnownBlock } from '@slack/types';
import { db } from '../database/prisma.js';
import type { Logger } from '../shared/logger.js';

export interface SlackPostMessageClient {
  chat: {
    postMessage: (args: {
      channel: string;
      text: string;
      blocks?: KnownBlock[];
    }) => Promise<{ ts?: string | undefined }>;
  };
}

export type DeliveryOutcome =
  | { status: 'SENT'; slackMessageTs: string | null }
  | { status: 'SKIPPED'; reason: string }
  | { status: 'RETRYABLE_FAILURE'; errorCode: string; retryAfterMs?: number }
  | { status: 'UNKNOWN'; errorCode: string };

const SAFE_RETRY_SLACK_ERRORS = new Set([
  'ratelimited',
  'internal_error',
  'service_unavailable',
  'fatal_error',
]);

function extractSlackErrorCode(err: unknown): { code: string; retryAfterMs?: number } {
  if (err && typeof err === 'object') {
    const e = err as { data?: { error?: string }; code?: string; headers?: Record<string, string> };
    const code = e.data?.error ?? e.code ?? (err instanceof Error ? err.name : 'UNKNOWN_ERROR');
    const retryAfter = e.headers?.['retry-after'];
    if (retryAfter) {
      const sec = Number(retryAfter);
      if (Number.isFinite(sec) && sec > 0) {
        return { code, retryAfterMs: sec * 1000 };
      }
    }
    return { code };
  }
  return { code: 'UNKNOWN_ERROR' };
}

/**
 * Claims a unique delivery key before calling Slack and records the final state.
 * Ambiguous network/timeout failures are marked UNKNOWN and NEVER blindly resent.
 */
export async function deliverSlackMessageOnce(params: {
  userId: string;
  deliveryKey: string;
  channelId: string;
  text: string;
  blocks?: KnownBlock[];
  slackClient: SlackPostMessageClient;
  logger: Logger;
}): Promise<DeliveryOutcome> {
  const existing = await db.orm.public.NotificationDelivery.where({
    deliveryKey: params.deliveryKey,
  }).first();

  if (
    existing &&
    (existing.status === 'SENT' || existing.status === 'SENDING' || existing.status === 'UNKNOWN')
  ) {
    params.logger.info('Skipping duplicate or uncertain Slack delivery', {
      deliveryKey: params.deliveryKey,
      status: existing.status,
    });
    return { status: 'SKIPPED', reason: `ALREADY_${existing.status}` };
  }

  if (!existing) {
    try {
      await db.orm.public.NotificationDelivery.create({
        userId: params.userId,
        deliveryKey: params.deliveryKey,
        status: 'SENDING',
        attempts: 1,
      });
    } catch {
      params.logger.info('Delivery key already claimed concurrently', {
        deliveryKey: params.deliveryKey,
      });
      return { status: 'SKIPPED', reason: 'CONCURRENT_CLAIM' };
    }
  } else {
    await db.orm.public.NotificationDelivery.where({ deliveryKey: params.deliveryKey }).updateFirst({
      status: 'SENDING',
      attempts: existing.attempts + 1,
    });
  }

  try {
    const result = await params.slackClient.chat.postMessage({
      channel: params.channelId,
      text: params.text,
      ...(params.blocks ? { blocks: params.blocks } : {}),
    });

    const ts = result.ts ?? null;
    await db.orm.public.NotificationDelivery.where({ deliveryKey: params.deliveryKey }).updateFirst({
      status: 'SENT',
      slackMessageTs: ts,
      lastErrorCode: null,
    });

    return { status: 'SENT', slackMessageTs: ts };
  } catch (err) {
    const { code, retryAfterMs } = extractSlackErrorCode(err);
    params.logger.error('Slack delivery failed', {
      deliveryKey: params.deliveryKey,
      errorCode: code,
      err,
    });

    if (SAFE_RETRY_SLACK_ERRORS.has(code)) {
      await db.orm.public.NotificationDelivery.where({
        deliveryKey: params.deliveryKey,
      }).updateFirst({
        status: 'FAILED',
        lastErrorCode: code,
      });
      return {
        status: 'RETRYABLE_FAILURE',
        errorCode: code,
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    }

    // Uncertain delivery outcome (e.g. lost response/timeout): never blindly resend.
    await db.orm.public.NotificationDelivery.where({
      deliveryKey: params.deliveryKey,
    }).updateFirst({
      status: 'UNKNOWN',
      lastErrorCode: code,
    });
    return { status: 'UNKNOWN', errorCode: code };
  }
}
