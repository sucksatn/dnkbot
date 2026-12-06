import {
  ChannelType,
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type VoiceChannel
} from 'discord.js';
import {
  deleteServerCounter,
  getServerCounter,
  getServerCounters,
  hasServerCountersInCategory,
  getSettings,
  saveServerCounter,
  type ServerCounterRecord,
  type ServerCounterType
} from './database.js';

const COUNTER_META: Record<ServerCounterType, { prefix: string; labelEn: string; labelRu: string }> = {
  members: { prefix: '👥・members', labelEn: 'Members', labelRu: 'Участники' },
  boosts: { prefix: '🚀・boosts', labelEn: 'Boosts', labelRu: 'Бусты' },
  voice: { prefix: '🔊・in-voice', labelEn: 'In voice', labelRu: 'В голосовых' }
};

function counterValue(guild: Guild, type: ServerCounterType): number {
  if (type === 'members') return guild.memberCount;
  if (type === 'boosts') return guild.premiumSubscriptionCount ?? 0;
  let total = 0;
  for (const channel of guild.channels.cache.values()) {
    if (!channel.isVoiceBased() || channel.id === guild.afkChannelId) continue;
    for (const member of channel.members.values()) {
      if (!member.user.bot) total++;
    }
  }
  return total;
}

function counterName(type: ServerCounterType, value: number): string {
  return `${COUNTER_META[type].prefix}-${value}`.slice(0, 100);
}

function isVoiceChannel(channel: GuildBasedChannel | null): channel is VoiceChannel {
  return channel?.type === ChannelType.GuildVoice;
}

async function ensureStatsCategory(guild: Guild, preferredId: string | null): Promise<{ id: string; created: boolean }> {
  if (preferredId) {
    const saved = await guild.channels.fetch(preferredId).catch(() => null);
    if (saved?.type === ChannelType.GuildCategory) return { id: saved.id, created: false };
  }

  const existing = guild.channels.cache.find(channel =>
    channel.type === ChannelType.GuildCategory && channel.name === '📊・server-stats'
  );
  if (existing?.type === ChannelType.GuildCategory) return { id: existing.id, created: false };

  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Для создания статистических каналов боту нужно право Manage Channels.');
  }

  const settings = getSettings(guild.id);
  const verifiedEnabled = Boolean(settings.verified_role_id && settings.unverified_role_id);
  const overwrites = [
    {
      id: guild.id,
      allow: verifiedEnabled ? [] : [PermissionsBitField.Flags.ViewChannel],
      deny: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.SendMessages,
        ...(verifiedEnabled ? [PermissionsBitField.Flags.ViewChannel] : [])]
    },
    {
      id: botMember.id,
      allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ManageChannels]
    }
  ] as import('discord.js').OverwriteResolvable[];
  if (verifiedEnabled && settings.verified_role_id && settings.unverified_role_id) {
    overwrites.push(
      { id: settings.verified_role_id, allow: [PermissionsBitField.Flags.ViewChannel], deny: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.SendMessages] },
      { id: settings.unverified_role_id, allow: [], deny: [PermissionsBitField.Flags.ViewChannel] }
    );
  }

  const category = await guild.channels.create({
    name: '📊・server-stats',
    type: ChannelType.GuildCategory,
    permissionOverwrites: overwrites,
    reason: 'Create Community Bot server statistics category'
  });
  return { id: category.id, created: true };
}

export async function configureServerCounter(
  guild: Guild,
  type: ServerCounterType,
  selectedChannel: GuildBasedChannel | null
): Promise<ServerCounterRecord> {
  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Для настройки счётчика боту нужно право Manage Channels.');
  }

  const previous = getServerCounter(guild.id, type);
  let channel: VoiceChannel | null = null;
  let categoryId: string | null = null;
  let categoryManaged = false;
  let channelManaged = true;
  let originalName: string | null = null;

  if (selectedChannel) {
    if (!isVoiceChannel(selectedChannel)) throw new Error('Счётчик можно разместить только в обычном голосовом канале.');
    const conflictingCounter = getServerCounters(guild.id).find(item =>
      item.counter_type !== type && item.channel_id === selectedChannel.id
    );
    if (conflictingCounter) {
      throw new Error(`Этот канал уже используется счётчиком «${COUNTER_META[conflictingCounter.counter_type].labelRu}». Для каждого счётчика нужен отдельный канал.`);
    }
    channel = selectedChannel;
    categoryId = channel.parentId;
    const sameSavedChannel = previous?.channel_id === channel.id;
    channelManaged = sameSavedChannel ? Boolean(previous?.managed_channel) : false;
    categoryManaged = sameSavedChannel ? Boolean(previous?.managed_category) : false;
    originalName = sameSavedChannel ? previous?.original_name ?? null : channel.name;
  } else if (previous) {
    const saved = await guild.channels.fetch(previous.channel_id).catch(() => null);
    if (isVoiceChannel(saved)) {
      channel = saved;
      categoryId = previous.category_id;
      categoryManaged = Boolean(previous.managed_category);
      channelManaged = Boolean(previous.managed_channel);
      originalName = previous.original_name;
    }
  }

  if (!channel) {
    const categoryPreference = previous?.category_id ?? null;
    const category = await ensureStatsCategory(guild, categoryPreference);
    categoryId = category.id;
    categoryManaged = previous?.category_id === category.id ? Boolean(previous.managed_category) : category.created;
    const name = counterName(type, counterValue(guild, type));
    const settings = getSettings(guild.id);
    const counterOverwrites: import('discord.js').OverwriteResolvable[] = [
      {
        id: guild.id,
        deny: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.RequestToSpeak]
      },
      {
        id: botMember.id,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ManageChannels]
      }
    ];
    if (settings.verified_role_id && settings.unverified_role_id) {
      counterOverwrites.push(
        { id: settings.verified_role_id, allow: [PermissionsBitField.Flags.ViewChannel], deny: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak] },
        { id: settings.unverified_role_id, deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect] }
      );
    }
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: counterOverwrites,
      reason: `Create Community Bot ${type} counter`
    });
    channelManaged = true;
    originalName = null;
  }

  const value = counterValue(guild, type);
  const desiredName = counterName(type, value);
  if (channel.name !== desiredName) await channel.setName(desiredName, `Update Community Bot ${type} counter`);

  const record: ServerCounterRecord = {
    guild_id: guild.id,
    counter_type: type,
    channel_id: channel.id,
    category_id: categoryId,
    last_value: value,
    original_name: originalName,
    managed_channel: channelManaged ? 1 : 0,
    managed_category: categoryManaged ? 1 : 0,
    updated_at: Date.now()
  };
  saveServerCounter(record);

  if (previous && previous.channel_id !== channel.id && previous.managed_channel) {
    const oldChannel = await guild.channels.fetch(previous.channel_id).catch(() => null);
    if (oldChannel?.type === ChannelType.GuildVoice) {
      await oldChannel.delete('Replace old Community Bot counter channel').catch(error => {
        console.warn(`[server-counter:${guild.id}:${type}] Could not remove previous managed channel:`, error);
      });
    }
  }
  return record;
}

export async function refreshServerCounters(client: Client): Promise<void> {
  for (const record of getServerCounters()) {
    const guild = client.guilds.cache.get(record.guild_id)
      ?? await client.guilds.fetch(record.guild_id).catch(() => null);
    if (!guild) continue;

    const channel = await guild.channels.fetch(record.channel_id).catch(() => null);
    if (!isVoiceChannel(channel)) continue;

    const value = counterValue(guild, record.counter_type);
    const desiredName = counterName(record.counter_type, value);
    if (channel.name !== desiredName) {
      await channel.setName(desiredName, `Refresh Community Bot ${record.counter_type} counter`).catch(error => {
        console.warn(`[server-counter:${record.guild_id}:${record.counter_type}] Could not update channel name:`, error);
      });
    }
    if (value !== record.last_value) {
      saveServerCounter({ ...record, last_value: value });
    }
  }
}

export async function removeServerCounter(guild: Guild, type: ServerCounterType): Promise<{ removed: boolean; channelDeleted: boolean; categoryDeleted: boolean }> {
  const existing = getServerCounter(guild.id, type);
  if (!existing) return { removed: false, channelDeleted: false, categoryDeleted: false };

  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Для удаления счётчика боту нужно право Manage Channels.');
  }

  let channelDeleted = false;
  const channel = await guild.channels.fetch(existing.channel_id).catch(() => null);
  if (channel?.type === ChannelType.GuildVoice) {
    if (existing.managed_channel) {
      await channel.delete('Remove Community Bot server counter');
      channelDeleted = true;
    } else if (existing.original_name && channel.name !== existing.original_name) {
      await channel.setName(existing.original_name, 'Restore channel name after removing Community Bot counter');
    }
  }

  // Delete DB record only after the Discord action succeeds, so a failed deletion can be retried.
  deleteServerCounter(guild.id, type);

  let categoryDeleted = false;
  if (existing.category_id && existing.managed_category && !hasServerCountersInCategory(guild.id, existing.category_id)) {
    const category = await guild.channels.fetch(existing.category_id).catch(() => null);
    if (category?.type === ChannelType.GuildCategory && category.children.cache.size === 0) {
      try {
        await category.delete('Remove empty Community Bot server stats category');
        categoryDeleted = true;
      } catch (error) {
        console.warn(`[server-counter:${guild.id}:${type}] Could not remove empty stats category:`, error);
      }
    }
  }
  return { removed: true, channelDeleted, categoryDeleted };
}

export function getCounterLabel(type: ServerCounterType): { en: string; ru: string } {
  return { en: COUNTER_META[type].labelEn, ru: COUNTER_META[type].labelRu };
}
