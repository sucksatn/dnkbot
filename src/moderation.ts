import {
  EmbedBuilder,
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildMember,
  type GuildTextBasedChannel,
  type Message
} from 'discord.js';
import { addWarning, addXp, addCoins, getActiveWarnings, getBlockedWords, getSettings, getXp, getVoiceXp, recordMessageActivity, recordLevelAchievements, createSecurityCase } from './database.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import { grantLevelRoleRewards, getLevelProgress } from './levels.js';

const recentMessages = new Map<string, Array<{ content: string; at: number }>>();
const xpCooldowns = new Map<string, number>();

function isTextChannel(channel: unknown): channel is GuildTextBasedChannel {
  return Boolean(channel && typeof channel === 'object' && 'send' in channel && typeof (channel as { send?: unknown }).send === 'function');
}

export async function logToGuild(guild: Guild, title: string, description: string, color: number = COLORS.downloads): Promise<void> {
  try {
    const settings = getSettings(guild.id);
    if (!settings.log_channel_id) return;
    const channel = await guild.channels.fetch(settings.log_channel_id).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) return;
    const embed = new EmbedBuilder().setColor(color).setTitle(title).setDescription(description.slice(0, 4000)).setTimestamp();
    await channel.send({ embeds: [embed] });
  } catch (error) {
    console.error('[audit-log]', error);
  }
}

export async function applyWarningPunishment(
  member: GuildMember,
  reason: string,
  client: Client
): Promise<{ count: number; action: { en: string; ru: string } | null }> {
  const warnings = getActiveWarnings(member.guild.id, member.id);
  const count = warnings.length;
  const me = await member.guild.members.fetchMe();
  if (member.id === client.user?.id || member.permissions.has(PermissionsBitField.Flags.Administrator) || member.roles.highest.position >= me.roles.highest.position) {
    return { count, action: null };
  }

  try {
    if (count === 3) {
      await member.timeout(10 * 60_000, `Автоматическое наказание: ${reason}`);
      return { count, action: { en: '10-minute timeout', ru: 'тайм-аут 10 минут' } };
    }
    if (count === 5) {
      await member.kick(`Автоматическое наказание: ${reason}`);
      return { count, action: { en: 'kick', ru: 'кик' } };
    }
    if (count === 7) {
      await member.ban({ reason: `Автоматическое наказание: ${reason}` });
      return { count, action: { en: 'ban', ru: 'бан' } };
    }
  } catch (error) {
    console.error('[auto-punishment]', error);
    await logToGuild(member.guild, bilingualTitle('Automatic punishment failed', 'Не удалось применить автонаказание'), `${bilingual('Member', 'Участник')}: <@${member.id}>\n${bilingual('Active warnings', 'Активных предупреждений')}: ${count}\n${bilingual('Error', 'Ошибка')}: ${String(error).slice(0, 800)}`, COLORS.danger);
  }
  return { count, action: null };
}

function findViolation(message: Message, blockLinks: boolean, blockedWords: string[]): string | null {
  const raw = message.content;
  const normalized = raw.toLocaleLowerCase();
  const inviteRegex = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i;

  if (inviteRegex.test(raw)) return bilingual('Invitations to other Discord servers are not allowed.', 'Приглашения на другие Discord-серверы запрещены.');
  if (blockLinks && /https?:\/\/|www\./i.test(raw)) return bilingual('Posting links is not allowed.', 'Публикация ссылок запрещена.');
  for (const word of blockedWords) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'iu').test(normalized)) {
      return bilingual(`The message contains a blocked word: ${word}`, `Сообщение содержит запрещённое слово: ${word}`);
    }
  }

  const letters = [...raw].filter(character => /\p{L}/u.test(character));
  if (letters.length >= 12) {
    const upper = letters.filter(character => character === character.toLocaleUpperCase() && character !== character.toLocaleLowerCase()).length;
    if (upper / letters.length >= 0.8) return bilingual('Too many capital letters.', 'Слишком много заглавных букв.');
  }

  if (message.mentions.everyone || message.mentions.users.size + message.mentions.roles.size >= 5) {
    return bilingual('Mass mentions are not allowed.', 'Массовые упоминания запрещены.');
  }

  const key = `${message.guildId}:${message.author.id}`;
  const now = Date.now();
  const history = (recentMessages.get(key) ?? []).filter(entry => now - entry.at < 10_000);
  if (raw.trim().length >= 5 && history.some(entry => entry.content === normalized && now - entry.at < 10_000)) {
    recentMessages.set(key, [...history, { content: normalized, at: now }]);
    return bilingual('Repeated text / spam is not allowed.', 'Повторяющийся текст / флуд.');
  }
  if (history.length >= 6) {
    recentMessages.set(key, [...history, { content: normalized, at: now }].slice(-10));
    return bilingual('You are sending messages too quickly.', 'Слишком много сообщений за короткое время.');
  }
  recentMessages.set(key, [...history, { content: normalized, at: now }].slice(-10));
  return null;
}

export async function handleMessage(message: Message, client: Client): Promise<boolean> {
  if (!message.guild || message.author.bot || message.webhookId || !isTextChannel(message.channel)) return false;
  const settings = getSettings(message.guild.id);
  const member = message.member ?? await message.guild.members.fetch(message.author.id).catch(() => null);
  const isModerator = Boolean(member?.permissions.has(PermissionsBitField.Flags.Administrator) || member?.permissions.has(PermissionsBitField.Flags.ManageMessages) || member?.permissions.has(PermissionsBitField.Flags.ModerateMembers));

  if (settings.moderation_enabled && member && !isModerator) {
    const violation = findViolation(message, Boolean(settings.block_links), getBlockedWords(message.guild.id));
    if (violation) {
      await message.delete().catch(() => null);
      const caseId = createSecurityCase({ guildId: message.guild.id, targetId: message.author.id, actorId: client.user?.id ?? 'system', action: 'warn', reason: violation, details: { channelId: message.channelId, source: 'automod' } });
      addWarning(message.guild.id, message.author.id, client.user?.id ?? 'system', violation, caseId);
      const punishment = await applyWarningPunishment(member, violation, client);
      await logToGuild(message.guild, bilingualTitle('Auto-moderation', 'Автомодерация'), `${bilingual('Member', 'Участник')}: ${message.author}\n${bilingual('Channel', 'Канал')}: ${message.channel}\n${bilingual('Reason', 'Причина')}: ${violation}\n${bilingual('Active warnings', 'Активных предупреждений')}: ${punishment.count}${punishment.action ? `\n${bilingual('Action', 'Наказание')}: ${punishment.action}` : ''}`, COLORS.warning);
      if (punishment.action === null && punishment.count > 0) {
        // Публичный ответ намеренно не отправляется, чтобы не превращать фильтр в дополнительный флуд.
      }
      return false;
    }
  }

  if (!member || isModerator || message.content.trim().length < 3) return true;
  const legacyCommand = message.content.trim().toLowerCase();
  if (legacyCommand === '!rank') {
    const xp = getXp(message.guild.id, message.author.id);
    const voiceXp = getVoiceXp(message.guild.id, message.author.id);
    const chatXp = Math.max(0, xp - voiceXp);
    const { level, current: progress, required: needed } = getLevelProgress(xp);
    const filled = Math.min(10, Math.floor((progress / needed) * 10));
    const embed = new EmbedBuilder().setColor(COLORS.warning).setTitle(bilingualTitle(`Rank — ${message.author.username}`, `Ранг — ${message.author.username}`))
      .setThumbnail(message.author.displayAvatarURL())
      .setDescription(bilingual(`**Level:** ${level}\n**Total XP:** ${xp}\n**Text XP:** ${chatXp} • **Voice XP:** ${voiceXp}\n${'🟧'.repeat(filled)}${'⬛'.repeat(10 - filled)}\n${progress} / ${needed} XP to the next level`, `**Уровень:** ${level}\n**Всего опыта:** ${xp}\n**За сообщения:** ${chatXp} • **За голос:** ${voiceXp}\n${'🟧'.repeat(filled)}${'⬛'.repeat(10 - filled)}\n${progress} / ${needed} XP до следующего уровня`));
    await message.reply({ embeds: [embed] }).catch(() => null);
    return false;
  }
  if (legacyCommand === '!help') {
    await message.reply(bilingual('Commands: `/rank`, `/leaderboard`, `/poll`, `/achievements`; economy: `/balance`, `/daily`, `/work`, `/pay`, `/shop`, `/buy`; moderation: `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`.', 'Команды: `/rank`, `/leaderboard`, `/poll`, `/achievements`; экономика: `/balance`, `/daily`, `/work`, `/pay`, `/shop`, `/buy`; модерация: `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`.')).catch(() => null);
    return false;
  }

  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  if (now - (xpCooldowns.get(key) ?? 0) < 60_000) return true;
  xpCooldowns.set(key, now);

  // Для XP, монет и счётчика достижений используется общий cooldown,
  // поэтому серия коротких сообщений не позволяет быстро фармить награды.
  const activityUnlocks = recordMessageActivity(message.guild.id, message.author.id);
  const before = getXp(message.guild.id, message.author.id);
  const gained = 15 + Math.floor(Math.random() * 11);
  const total = addXp(message.guild.id, message.author.id, gained);
  const coinReward = 5 + Math.floor(Math.random() * 6);
  addCoins(message.guild.id, message.author.id, coinReward);
  const oldLevel = Math.floor(Math.sqrt(before / 100));
  const newLevel = Math.floor(Math.sqrt(total / 100));
  const levelUnlocks = recordLevelAchievements(message.guild.id, message.author.id, newLevel);
  const levelRoles = newLevel > oldLevel ? await grantLevelRoleRewards(member, newLevel) : [];

  for (const achievement of [...activityUnlocks, ...levelUnlocks]) {
    await message.channel.send({
      content: bilingual(`🏆 ${message.author}, achievement **${achievement.nameEn}** unlocked! Reward: **${achievement.reward} coins**.`, `🏆 ${message.author}, достижение **${achievement.nameRu}** разблокировано! Награда: **${achievement.reward} монет**.`),
      allowedMentions: { users: [message.author.id] }
    }).catch(() => null);
  }

  if (newLevel > oldLevel) {
    const rewardsEn = levelRoles.length ? ` New role(s): ${levelRoles.join(', ')}.` : '';
    const rewardsRu = levelRoles.length ? ` Новые роли: ${levelRoles.join(', ')}.` : '';
    await message.channel.send({
      content: bilingual(`🎉 ${message.author}, you reached **level ${newLevel}**!${rewardsEn}`, `🎉 ${message.author}, ты достиг **${newLevel} уровня**!${rewardsRu}`),
      allowedMentions: { users: [message.author.id] }
    }).catch(() => null);
  }
  return true;
}

export function formatMemberMessage(template: string, member: Pick<GuildMember, 'id' | 'guild'>): string {
  return template
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{count}', String(member.guild.memberCount));
}
