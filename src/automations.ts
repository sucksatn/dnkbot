import { ChannelType, PermissionsBitField, type Guild, type GuildMember, type Message, type PartialGuildMember } from 'discord.js';
import { getEnabledAutomations, type AutomationRecord, type AutomationTriggerType } from './database.js';

const AUTOMATION_COOLDOWN_MS = 30_000;
const recentAutomationRuns = new Map<string, number>();

function renderResponse(template: string, values: {
  userId: string;
  username: string;
  serverName: string;
  memberCount: number;
  channelId?: string;
}): string {
  return template
    .replaceAll('{user}', `<@${values.userId}>`)
    .replaceAll('{username}', values.username)
    .replaceAll('{server}', values.serverName)
    .replaceAll('{count}', String(values.memberCount))
    .replaceAll('{channel}', values.channelId ? `<#${values.channelId}>` : '');
}

async function sendAutomationMessage(
  automation: AutomationRecord,
  guild: Guild,
  values: { userId: string; username: string; memberCount: number; channelId?: string }
): Promise<boolean> {
  const destination = await guild.channels.fetch(automation.target_channel_id).catch(() => null);
  if (!destination || destination.type !== ChannelType.GuildText) {
    console.warn(`[automation:${automation.id}] Target channel is missing or is not a regular text channel.`);
    return false;
  }

  const botMember = await guild.members.fetchMe();
  const permissions = destination.permissionsFor(botMember);
  if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages])) {
    console.warn(`[automation:${automation.id}] Bot cannot send messages in #${destination.name}.`);
    return false;
  }

  const content = renderResponse(automation.response, {
    ...values,
    serverName: guild.name
  }).slice(0, 1900);

  await destination.send({
    content,
    // Automation responses are not allowed to ping @everyone, roles, or arbitrary users.
    allowedMentions: { parse: [] }
  });
  return true;
}

function reserveCooldown(automationId: number, userId: string): boolean {
  const now = Date.now();
  const key = `${automationId}:${userId}`;
  const lastRun = recentAutomationRuns.get(key) ?? 0;
  if (now - lastRun < AUTOMATION_COOLDOWN_MS) return false;
  recentAutomationRuns.set(key, now);

  if (recentAutomationRuns.size > 10_000) {
    for (const [entryKey, timestamp] of recentAutomationRuns) {
      if (now - timestamp > AUTOMATION_COOLDOWN_MS * 2) recentAutomationRuns.delete(entryKey);
    }
  }
  return true;
}

export async function runKeywordAutomations(message: Message): Promise<void> {
  if (!message.guild || message.author.bot || message.webhookId || !message.content.trim()) return;

  const automations = getEnabledAutomations(message.guild.id, 'keyword');
  if (!automations.length) return;

  const normalizedMessage = message.content.toLocaleLowerCase();
  let member: GuildMember | null = message.member;
  let sentCount = 0;

  for (const automation of automations) {
    if (!automation.keyword) continue;
    if (automation.trigger_channel_id && automation.trigger_channel_id !== message.channelId) continue;
    if (!normalizedMessage.includes(automation.keyword.toLocaleLowerCase())) continue;

    if (automation.required_role_id) {
      member ??= await message.guild.members.fetch(message.author.id).catch(() => null);
      if (!member?.roles.cache.has(automation.required_role_id)) continue;
    }

    if (!reserveCooldown(automation.id, message.author.id)) continue;

    const sent = await sendAutomationMessage(automation, message.guild, {
      userId: message.author.id,
      username: message.author.username,
      memberCount: message.guild.memberCount,
      channelId: message.channelId
    }).catch(error => {
      console.error(`[automation:${automation.id}]`, error);
      return false;
    });

    if (sent) sentCount++;
    // Prevent one message from firing a long chain of automations.
    if (sentCount >= 3) break;
  }
}

async function runMemberEventAutomations(
  member: GuildMember | PartialGuildMember,
  triggerType: Extract<AutomationTriggerType, 'member_join' | 'member_leave'>
): Promise<void> {
  const automations = getEnabledAutomations(member.guild.id, triggerType);
  for (const automation of automations.slice(0, 10)) {
    await sendAutomationMessage(automation, member.guild, {
      userId: member.id,
      username: member.user.username,
      memberCount: member.guild.memberCount
    }).catch(error => console.error(`[automation:${automation.id}]`, error));
  }
}

export async function runMemberJoinAutomations(member: GuildMember): Promise<void> {
  await runMemberEventAutomations(member, 'member_join');
}

export async function runMemberLeaveAutomations(member: GuildMember | PartialGuildMember): Promise<void> {
  await runMemberEventAutomations(member, 'member_leave');
}
