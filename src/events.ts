import {
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
  type Client,
  type GuildMember,
  type PartialGuildMember,
  type PartialMessageReaction,
  type PartialUser,
  type Message,
  type PartialMessage,
  type VoiceState
} from 'discord.js';
import {
  addTempVoice,
  getInviteUses,
  getSettings,
  getTempVoice,
  hasStarboardPost,
  removeTempVoice,
  resetVoiceXpSession,
  saveInviteSnapshot,
  saveStarboardPost
} from './database.js';
import { formatMemberMessage, handleMessage, logToGuild } from './moderation.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import { assignUnverifiedOnJoin, reconcileVerificationMembers, secureNewChannelForVerification } from './verification.js';
import { runKeywordAutomations, runMemberJoinAutomations, runMemberLeaveAutomations } from './automations.js';
import { handleSecurityChannelCreate, handleSecurityMemberJoin, reapplyActiveLockdown, reapplyQuarantineProtection } from './security.js';
import { getSecuritySettings, updateSecuritySettings } from './database.js';

async function snapshotInvites(guildId: string, client: Client): Promise<void> {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return;
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return;
  for (const invite of invites.values()) saveInviteSnapshot(guild.id, invite.code, invite.uses ?? 0, invite.inviter?.id ?? null);
}

export async function onReady(client: Client<true>): Promise<void> {
  console.log(`[ready] Вошёл как ${client.user.tag}`);
  for (const guild of client.guilds.cache.values()) {
    for (const channel of guild.channels.cache.values()) {
      if (!channel.isVoiceBased()) continue;
      for (const member of channel.members.values()) {
        if (!member.user.bot) resetVoiceXpSession(guild.id, member.id);
      }
    }
    await snapshotInvites(guild.id, client);
    await reconcileVerificationMembers(guild).catch(error => console.error(`[verification-reconcile:${guild.id}]`, error));
    const security = getSecuritySettings(guild.id);
    if (security.raid_until && security.raid_until <= Date.now()) updateSecuritySettings(guild.id, { raid_until: null });
    await reapplyQuarantineProtection(guild).catch(error => console.error(`[quarantine-recovery:${guild.id}]`, error));
    await reapplyActiveLockdown(guild).catch(error => console.error(`[lockdown-recovery:${guild.id}]`, error));
  }
}

export async function onMemberAdd(member: GuildMember, client: Client): Promise<void> {
  const settings = getSettings(member.guild.id);
  const verificationEnabled = Boolean(settings.unverified_role_id && settings.verified_role_id && settings.verification_channel_id);
  let isWaitingForVerification = false;
  try {
    isWaitingForVerification = await assignUnverifiedOnJoin(member);
  } catch (error) {
    console.error('[verification-join]', error);
    await logToGuild(member.guild, bilingualTitle('Failed to assign unverified role', 'Не удалось выдать роль unverified'), `${member.user.tag} (${member.id})
${bilingual('The member may not have received access to the verification channel.', 'Участник мог не получить доступ к каналу проверки.')}
Error / Ошибка: ${String(error)}`, COLORS.danger);
    await member.send(`${bilingual(`There was a problem assigning your verification role on **${member.guild.name}**. Please contact the moderators to get access.`, `На сервере **${member.guild.name}** возникла ошибка при выдаче роли для верификации. Напиши администрации, чтобы получить доступ.`)}`).catch(() => null);
  }

  // Стартовую роль выдаём сразу только если система верификации не включена.
  // При включённой проверке она будет выдана после успешной реакции.
  await handleSecurityMemberJoin(member).catch(error => console.error('[security-member-join]', error));

  if (!verificationEnabled && !isWaitingForVerification && settings.starter_role_id) {
    const role = await member.guild.roles.fetch(settings.starter_role_id).catch(() => null);
    const me = await member.guild.members.fetchMe();
    if (role && role.position < me.roles.highest.position) await member.roles.add(role).catch(error => console.error('[starter-role]', error));
  }

  if (settings.welcome_channel_id) {
    const channel = await member.guild.channels.fetch(settings.welcome_channel_id).catch(() => null);
    if (channel?.isTextBased() && 'send' in channel) {
      const embed = new EmbedBuilder()
        .setColor(COLORS.welcome)
        .setTitle(bilingualTitle(`WELCOME TO ${member.guild.name.toUpperCase()}!`, `ДОБРО ПОЖАЛОВАТЬ В ${member.guild.name.toUpperCase()}!`).slice(0, 256))
        .setDescription(formatMemberMessage(settings.welcome_message, member))
        .setThumbnail(member.user.displayAvatarURL())
        .setTimestamp();
      await channel.send({ embeds: [embed] }).catch(error => console.error('[welcome]', error));
    }
  }

  const inviteLog = settings.invite_log_channel_id ? await member.guild.channels.fetch(settings.invite_log_channel_id).catch(() => null) : null;
  const invites = await member.guild.invites.fetch().catch(() => null);
  let usedBy: string | null = null;
  if (invites) {
    for (const invite of invites.values()) {
      const previous = getInviteUses(member.guild.id, invite.code);
      const current = invite.uses ?? 0;
      if (current > previous) usedBy = invite.inviter?.id ?? null;
      saveInviteSnapshot(member.guild.id, invite.code, current, invite.inviter?.id ?? null);
    }
  }
  if (inviteLog?.isTextBased() && 'send' in inviteLog) {
    await inviteLog.send({ content: usedBy
      ? `${bilingual(`📨 ${member} joined the server. Invited by:`, `📨 ${member} присоединился. Пригласил:`)} <@${usedBy}>.`
      : bilingual(`📨 ${member} joined the server. The invite could not be identified (possibly a vanity URL or a one-use invite).`, `📨 ${member} присоединился. Не удалось определить использованное приглашение (возможно, vanity URL или одноразовая ссылка).`) }).catch(() => null);
  }

  await runMemberJoinAutomations(member);
}

export async function onMemberRemove(member: GuildMember | PartialGuildMember): Promise<void> {
  const settings = getSettings(member.guild.id);
  if (settings.goodbye_channel_id) {
    const channel = await member.guild.channels.fetch(settings.goodbye_channel_id).catch(() => null);
    if (channel?.isTextBased() && 'send' in channel) {
      const embed = new EmbedBuilder()
        .setColor(COLORS.danger)
        .setTitle(bilingualTitle('GOODBYE', 'ДО СВИДАНИЯ'))
        .setDescription(formatMemberMessage(settings.goodbye_message, member))
        .setThumbnail(member.user.displayAvatarURL())
        .setTimestamp();
      await channel.send({ embeds: [embed] }).catch(error => console.error('[goodbye]', error));
    }
  }
  await logToGuild(member.guild, bilingualTitle('Member left the server', 'Участник покинул сервер'), `${member.user.tag} (${member.id})`, COLORS.neutral);
  await runMemberLeaveAutomations(member);
}

export async function onMessageCreate(message: Message, client: Client): Promise<void> {
  const accepted = await handleMessage(message, client);
  if (accepted) await runKeywordAutomations(message);
}

export async function onMessageDelete(message: Message | PartialMessage): Promise<void> {
  if (!message.guild || message.author?.bot) return;
  const content = message.content?.trim() || '[Message content unavailable / Текст сообщения недоступен]';
  await logToGuild(message.guild, bilingualTitle('Message deleted', 'Сообщение удалено'), `${bilingual('Author', 'Автор')}: ${message.author ? `${message.author.tag} (${message.author.id})` : 'unknown / неизвестен'}\n${bilingual('Channel', 'Канал')}: <#${message.channelId}>\n${bilingual('Content', 'Содержимое')}: ${content.slice(0, 1500)}`, COLORS.warning);
}

export async function onMessageUpdate(oldMessage: Message | PartialMessage, newMessage: Message | PartialMessage): Promise<void> {
  if (!newMessage.guild || newMessage.author?.bot) return;
  if (oldMessage.content === newMessage.content) return;
  await logToGuild(newMessage.guild, bilingualTitle('Message edited', 'Сообщение изменено'), `${bilingual('Author', 'Автор')}: ${newMessage.author ? `${newMessage.author.tag} (${newMessage.author.id})` : 'unknown / неизвестен'}\n${bilingual('Channel', 'Канал')}: <#${newMessage.channelId}>\n${bilingual('Before', 'До')}: ${(oldMessage.content || '[unavailable / недоступно]').slice(0, 900)}\n${bilingual('After', 'После')}: ${(newMessage.content || '[empty / пусто]').slice(0, 900)}`, COLORS.blue);
}

export async function onStarReaction(reaction: import('discord.js').MessageReaction | PartialMessageReaction, user: import('discord.js').User | PartialUser): Promise<void> {
  if (user.bot) return;
  const fullReaction = reaction.partial ? await reaction.fetch().catch(() => null) : reaction;
  if (!fullReaction) return;
  const message = fullReaction.message.partial ? await fullReaction.message.fetch().catch(() => null) : fullReaction.message;
  if (!message?.guild || message.author?.bot) return;
  if (fullReaction.emoji.name !== '⭐') return;
  const settings = getSettings(message.guild.id);
  if (!settings.starboard_channel_id || hasStarboardPost(message.guild.id, message.id)) return;
  const stars = fullReaction.count ?? 0;
  if (stars < settings.starboard_threshold) return;
  const destination = await message.guild.channels.fetch(settings.starboard_channel_id).catch(() => null);
  if (!destination?.isTextBased() || !('send' in destination)) return;
  const embed = new EmbedBuilder().setColor(COLORS.information).setAuthor({ name: message.author?.tag ?? 'Member / Участник', iconURL: message.author?.displayAvatarURL() })
    .setTitle(bilingualTitle('Starboard', 'Доска почёта'))
    .setDescription(message.content || '[No text / Сообщение без текста]')
    .addFields({ name: bilingualTitle('Channel', 'Канал'), value: `<#${message.channelId}>`, inline: true }, { name: bilingualTitle('Reactions', 'Реакции'), value: `⭐ ${stars}`, inline: true })
    .setTimestamp(message.createdAt)
    .setURL(message.url);
  if (message.attachments.first()) embed.setImage(message.attachments.first()!.url);
  const posted = await destination.send({ embeds: [embed] });
  saveStarboardPost(message.guild.id, message.id, posted.id);
}

export async function onVoiceStateUpdate(oldState: VoiceState, newState: VoiceState, client: Client): Promise<void> {
  const guild = newState.guild;
  const settings = getSettings(guild.id);
  const voiceEligibilityChanged = oldState.channelId !== newState.channelId || newState.selfDeaf || newState.serverDeaf;
  if (voiceEligibilityChanged) {
    resetVoiceXpSession(guild.id, newState.id);
    if (oldState.channelId && (oldState.channelId !== newState.channelId || newState.selfDeaf || newState.serverDeaf)) {
      const remainingEligible = [...(oldState.channel?.members.values() ?? [])].filter(member =>
        member.id !== newState.id &&
        !member.user.bot &&
        !member.voice.selfDeaf &&
        !member.voice.serverDeaf &&
        member.voice.channelId === oldState.channelId
      );
      if (remainingEligible.length < 2) {
        for (const member of remainingEligible) resetVoiceXpSession(guild.id, member.id);
      }
    }
  }
  if (newState.channelId && newState.channelId === settings.temp_voice_lobby_id && newState.member) {
    const botMember = await guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) return;
    const name = `🔊 ${newState.member.displayName}`.slice(0, 90);
    const channel = await guild.channels.create({
      name,
      type: ChannelType.GuildVoice,
      parent: settings.temp_voice_category_id ?? undefined,
      permissionOverwrites: [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect] },
        { id: client.user!.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.ManageChannels] },
        { id: newState.member.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.MoveMembers, PermissionsBitField.Flags.MuteMembers, PermissionsBitField.Flags.DeafenMembers] }
      ]
    }).catch(error => {
      console.error('[temp-voice-create]', error);
      return null;
    });
    if (channel && channel.isVoiceBased()) {
      addTempVoice(channel.id, guild.id, newState.member.id);
      await newState.member.voice.setChannel(channel).catch(() => null);
    }
  }

  if (oldState.channelId && oldState.channelId !== newState.channelId) {
    const temp = getTempVoice(oldState.channelId);
    if (temp) {
      const oldChannel = await guild.channels.fetch(oldState.channelId).catch(() => null);
      if (oldChannel?.isVoiceBased() && oldChannel.members.size === 0) {
        removeTempVoice(oldChannel.id);
        await oldChannel.delete('Временный голосовой канал пуст').catch(() => null);
      }
    }
  }
}

export async function refreshInviteSnapshot(guildId: string, client: Client): Promise<void> {
  await snapshotInvites(guildId, client);
}

export async function onChannelCreate(channel: import('discord.js').GuildChannel): Promise<void> {
  await secureNewChannelForVerification(channel);
  await handleSecurityChannelCreate(channel).catch(error => console.error('[security-channel-create]', error));
}
