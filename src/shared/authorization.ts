import { ForbiddenError, UnauthorizedError } from './errors.js';

export interface VerifiedActor {
  workspaceId: string;
  userId: string;
  slackTeamId: string;
  slackUserId: string;
}

export function assertAllowedWorkspace(
  teamId: string | undefined,
  allowedTeamId: string | undefined,
): string {
  if (!teamId) {
    throw new UnauthorizedError('Missing Slack workspace team ID');
  }
  if (allowedTeamId && teamId !== allowedTeamId) {
    throw new ForbiddenError('Workspace is not authorized for this WorkBuddy deployment');
  }
  return teamId;
}

export function assertVerifiedSlackUser(userId: string | undefined): string {
  if (!userId) {
    throw new UnauthorizedError('Missing Slack user ID');
  }
  return userId;
}

export function isBotOrUnsupportedMessage(event: {
  bot_id?: string | undefined;
  subtype?: string | undefined;
  channel_type?: string | undefined;
}): boolean {
  if (event.bot_id) return true;
  if (event.subtype) return true;
  if (event.channel_type && event.channel_type !== 'im') return true;
  return false;
}
