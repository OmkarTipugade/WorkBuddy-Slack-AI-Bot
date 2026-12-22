import { db } from '../../database/prisma.js';

export type DbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function ensureWorkspace(slackTeamId: string, client: DbClient = db) {
  const existing = await client.orm.public.Workspace.where({ slackTeamId }).first();
  if (existing) return existing;

  try {
    return await client.orm.public.Workspace.create({ slackTeamId });
  } catch {
    // Handle concurrent insert safely.
    const raced = await client.orm.public.Workspace.where({ slackTeamId }).first();
    if (raced) return raced;
    throw new Error(`Failed to upsert workspace for team ${slackTeamId}`);
  }
}

export async function upsertUser(
  params: {
    workspaceId: string;
    slackUserId: string;
    dmChannelId?: string | undefined;
    preferredName?: string | undefined;
  },
  client: DbClient = db,
) {
  const existing = await client.orm.public.User.where({
    workspaceId: params.workspaceId,
    slackUserId: params.slackUserId,
  }).first();

  if (existing) {
    const patch: { dmChannelId?: string; preferredName?: string } = {};
    if (params.dmChannelId && params.dmChannelId !== existing.dmChannelId) {
      patch.dmChannelId = params.dmChannelId;
    }
    if (params.preferredName !== undefined && params.preferredName !== existing.preferredName) {
      patch.preferredName = params.preferredName;
    }
    if (Object.keys(patch).length > 0) {
      const updated = await client.orm.public.User.where({ id: existing.id }).updateFirst(patch);
      return updated ?? existing;
    }
    return existing;
  }

  try {
    return await client.orm.public.User.create({
      workspaceId: params.workspaceId,
      slackUserId: params.slackUserId,
      dmChannelId: params.dmChannelId ?? null,
      preferredName: params.preferredName ?? null,
    });
  } catch {
    const raced = await client.orm.public.User.where({
      workspaceId: params.workspaceId,
      slackUserId: params.slackUserId,
    }).first();
    if (raced) return raced;
    throw new Error(`Failed to upsert user ${params.slackUserId}`);
  }
}

export async function getUserWithWorkspace(slackTeamId: string, slackUserId: string) {
  const workspace = await ensureWorkspace(slackTeamId);
  const user = await upsertUser({ workspaceId: workspace.id, slackUserId });
  return { workspace, user };
}
