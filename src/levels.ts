import {
  PermissionsBitField,
  type Client,
  type GuildMember,
  type VoiceBasedChannel
} from 'discord.js';
import {
  claimVoiceXpAward,
  getLevelRoleRewards,
  getSettings,
  getXp,
  resetVoiceXpSession,
  recordLevelAchievements
} from './database.js';
import { bilingual } from './ui.js';

const VOICE_XP_AMOUNT = 10;
const VOICE_XP_COOLDOWN_MS = 5 * 60_000;
const VOICE_SCAN_INTERVAL_MS = 60_000;
const LEVEL_UP_ANNOUNCEMENT_COOLDOWN_MS = 15_000;

let lastVoiceScanAt = 0;
const recentLevelAnnouncements = new Map<string, number>();

export async function grantLevelRoleRewards(member: GuildMember, level: number): Promise<string[]> {
  const rewards = getLevelRoleRewards(member.guild.id).filter(reward => reward.level <= level);
  if (!rewards.length) return [];

  const botMember = await member.guild.members.fetchMe().catch(error => {
    console.error(`[level-role:${member.guild.id}] Could not fetch bot member:`, error);
    return null;
  });
  if (!botMember) return [];
  const assigned: string[] = [];
  const settings = getSettings(member.guild.id);
  const unsafePermissions = [
    PermissionsBitField.Flags.Administrator,
    PermissionsBitField.Flags.ManageGuild,
    PermissionsBitField.Flags.ManageRoles,
    PermissionsBitField.Flags.ManageChannels,
    PermissionsBitField.Flags.ManageMessages,
    PermissionsBitField.Flags.ModerateMembers,
    PermissionsBitField.Flags.KickMembers,
    PermissionsBitField.Flags.BanMembers,
    PermissionsBitField.Flags.ManageWebhooks
  ];

  for (const reward of rewards) {
    if (member.roles.cache.has(reward.role_id)) continue;
    const role = await member.guild.roles.fetch(reward.role_id).catch(() => null);
    if (!role || role.managed || role.id === member.guild.id ||
      role.id === settings.verified_role_id || role.id === settings.unverified_role_id ||
      role.permissions.any(unsafePermissions) || role.position >= botMember.roles.highest.position) {
      console.warn(`[level-role:${member.guild.id}:${member.id}] Skipped unsafe, missing, or unassignable reward role ${reward.role_id}.`);
      continue;
    }
    try {
      await member.roles.add(role, `Community Bot level reward: level ${reward.level}`);
      assigned.push(role.name);
    } catch (error) {
      console.error(`[level-role:${member.guild.id}:${member.id}:${reward.level}]`, error);
      console.warn(`[level-role:${member.guild.id}:${member.id}] Check Manage Roles and the role hierarchy for role ${reward.role_id}.`);
    }
  }
  return assigned;
}

function getEligibleVoiceMembers(channel: VoiceBasedChannel): GuildMember[] {
  return [...channel.members.values()].filter(member =>
    !member.user.bot &&
    !member.voice.selfDeaf &&
    !member.voice.serverDeaf &&
    member.voice.channelId === channel.id
  );
}

async function announceVoiceLevelUp(member: GuildMember, level: number, voiceChannel: VoiceBasedChannel, rewards: string[]): Promise<void> {
  const key = `${member.guild.id}:${member.id}`;
  const now = Date.now();
  if (now - (recentLevelAnnouncements.get(key) ?? 0) < LEVEL_UP_ANNOUNCEMENT_COOLDOWN_MS) return;
  recentLevelAnnouncements.set(key, now);

  const message = bilingual(
    `🎉 <@${member.id}> reached **level ${level}** through voice activity!${rewards.length ? ` New role(s): ${rewards.join(', ')}.` : ''}`,
    `🎉 <@${member.id}> достиг **${level} уровня** за голосовую активность!${rewards.length ? ` Новые роли: ${rewards.join(', ')}.` : ''}`
  );
  const destination = member.guild.systemChannel;
  if (destination?.isTextBased() && 'send' in destination) {
    await destination.send({ content: message, allowedMentions: { users: [member.id] } }).catch(() => null);
  } else {
    console.info(`[voice-level-up] ${member.user.tag} reached level ${level} in voice channel ${voiceChannel.id}`);
  }
  if (recentLevelAnnouncements.size > 5000) {
    for (const [entry, timestamp] of recentLevelAnnouncements) {
      if (now - timestamp > 60 * 60_000) recentLevelAnnouncements.delete(entry);
    }
  }
}

/**
 * Awards 10 XP every 5 minutes while a human member is in a non-AFK voice channel
 * with at least one other non-deaf human. Bots, AFK channel users, and deafened
 * members do not qualify. The DB cooldown survives bot restarts.
 */
export async function processVoiceXp(client: Client): Promise<void> {
  const now = Date.now();
  if (now - lastVoiceScanAt < VOICE_SCAN_INTERVAL_MS) return;
  lastVoiceScanAt = now;

  for (const guild of client.guilds.cache.values()) {
    for (const channel of guild.channels.cache.values()) {
      if (!channel.isVoiceBased() || channel.id === guild.afkChannelId) continue;
      const humanMembers = [...channel.members.values()].filter(member => !member.user.bot);
      const eligibleMembers = getEligibleVoiceMembers(channel);
      const eligibleIds = new Set(eligibleMembers.map(member => member.id));
      for (const member of humanMembers) {
        if (!eligibleIds.has(member.id)) resetVoiceXpSession(guild.id, member.id);
      }
      if (eligibleMembers.length < 2) {
        for (const member of eligibleMembers) resetVoiceXpSession(guild.id, member.id);
        continue;
      }

      for (const member of eligibleMembers) {
        const beforeXp = getXp(guild.id, member.id);
        const awarded = claimVoiceXpAward(guild.id, member.id, VOICE_XP_AMOUNT, VOICE_XP_COOLDOWN_MS, now);
        if (!awarded) continue;

        const totalXp = beforeXp + VOICE_XP_AMOUNT;
        const oldLevel = Math.floor(Math.sqrt(beforeXp / 100));
        const newLevel = Math.floor(Math.sqrt(totalXp / 100));
        if (newLevel <= oldLevel) continue;

        const achievements = recordLevelAchievements(guild.id, member.id, newLevel);
        const roleNames = await grantLevelRoleRewards(member, newLevel);
        await announceVoiceLevelUp(member, newLevel, channel, roleNames);

        if (achievements.length) {
          console.info(`[voice-xp] ${member.user.tag} unlocked ${achievements.map(item => item.key).join(', ')}`);
        }
        if (roleNames.length) {
          console.info(`[voice-xp] ${member.user.tag} received level roles: ${roleNames.join(', ')}`);
        }
      }
    }
  }
}

export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100));
}

export function getLevelProgress(xp: number): { level: number; current: number; required: number; progress: number } {
  const level = levelFromXp(xp);
  const floor = level ** 2 * 100;
  const next = (level + 1) ** 2 * 100;
  return { level, current: xp - floor, required: next - floor, progress: Math.max(0, xp - floor) };
}
