import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  type Client,
  type Guild,
} from 'discord.js';
import {
  getCommunityEvent,
  getCommunityEventCounts,
  getCommunityEventParticipants,
  getCommunityEventsDueForReminder,
  getCommunityEventsToComplete,
  getCommunityEventsToStart,
  getCommunitySuggestion,
  getCommunitySuggestionCounts,
  markCommunityEventCompleted,
  markCommunityEventCompletionNoticeSent,
  markCommunityEventLive,
  markCommunityEventReminderSent,
  markCommunityEventStartNoticeSent,
  type CommunityEventRecord,
  type CommunitySuggestionRecord
} from './database.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';

const eventRetryAfter = new Map<string, number>();

function suggestionStatus(status: CommunitySuggestionRecord['status']): string {
  const labels: Record<CommunitySuggestionRecord['status'], string> = {
    pending: bilingual('Pending review', 'Ожидает рассмотрения'),
    reviewing: bilingual('Under review', 'На рассмотрении'),
    accepted: bilingual('Accepted', 'Принято'),
    rejected: bilingual('Rejected', 'Отклонено'),
    duplicate: bilingual('Duplicate', 'Дубликат')
  };
  return labels[status];
}

export function buildSuggestionEmbed(record: CommunitySuggestionRecord): EmbedBuilder {
  const counts = getCommunitySuggestionCounts(record.id);
  const embed = new EmbedBuilder()
    .setColor(record.status === 'accepted' ? COLORS.success : record.status === 'rejected' || record.status === 'duplicate' ? COLORS.danger : COLORS.community)
    .setTitle(bilingualTitle(`💡 ${record.title_en}`, `💡 ${record.title_ru}`))
    .setDescription(bilingual(record.description_en, record.description_ru))
    .addFields(
      { name: bilingualTitle('Status', 'Статус'), value: suggestionStatus(record.status), inline: true },
      { name: bilingualTitle('Votes', 'Голоса'), value: `👍 ${counts.upvotes} · 👎 ${counts.downvotes}`, inline: true },
      { name: bilingualTitle('Author', 'Автор'), value: `<@${record.author_id}>`, inline: true }
    )
    .setFooter({ text: `Suggestion / Предложение #${record.id}` })
    .setTimestamp(record.created_at);
  if (record.review_note) embed.addFields({ name: bilingualTitle('Staff note', 'Комментарий администрации'), value: record.review_note.slice(0, 900) });
  return embed;
}

export function buildSuggestionComponents(id: number, enabled: boolean): ActionRowBuilder<ButtonBuilder>[] {
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`suggestion:vote:${id}:up`).setLabel('👍 Support / Поддержать').setStyle(ButtonStyle.Success).setDisabled(!enabled),
    new ButtonBuilder().setCustomId(`suggestion:vote:${id}:down`).setLabel('👎 Oppose / Против').setStyle(ButtonStyle.Danger).setDisabled(!enabled)
  )];
}

export function buildEventEmbed(event: CommunityEventRecord): EmbedBuilder {
  const counts = getCommunityEventCounts(event.id);
  const statusText = event.status === 'scheduled'
    ? bilingual('Scheduled', 'Запланировано')
    : event.status === 'live'
      ? bilingual('🔴 Live now', '🔴 Уже идёт')
      : event.status === 'completed'
        ? bilingual('Completed', 'Завершено')
        : bilingual('Cancelled', 'Отменено');
  const capacityText = event.capacity > 0 ? `${counts.going}/${event.capacity}` : `${counts.going}`;
  return new EmbedBuilder()
    .setColor(event.status === 'live' ? COLORS.success : event.status === 'cancelled' ? COLORS.danger : event.status === 'completed' ? COLORS.neutral : COLORS.downloads)
    .setTitle(bilingualTitle(`📅 ${event.title_en}`, `📅 ${event.title_ru}`))
    .setDescription(bilingual(event.description_en, event.description_ru))
    .addFields(
      { name: bilingualTitle('Starts', 'Начало'), value: `<t:${Math.floor(event.starts_at / 1000)}:F>\n<t:${Math.floor(event.starts_at / 1000)}:R>`, inline: true },
      { name: bilingualTitle('Duration', 'Продолжительность'), value: `${Math.round((event.ends_at - event.starts_at) / 60_000)} ${bilingual('min', 'мин')}`, inline: true },
      { name: bilingualTitle('Status', 'Статус'), value: statusText, inline: true },
      { name: bilingualTitle('Going', 'Участвуют'), value: capacityText, inline: true },
      { name: bilingualTitle('Waitlist', 'Ожидание'), value: `${counts.waitlist}`, inline: true },
      { name: bilingualTitle('Host', 'Организатор'), value: `<@${event.host_id}>`, inline: true }
    )
    .setFooter({ text: `Event / Мероприятие #${event.id} · ${bilingual('0 = unlimited capacity', '0 = без ограничения мест')}` })
    .setTimestamp(event.created_at);
}

export function buildEventComponents(id: number, enabled: boolean): ActionRowBuilder<ButtonBuilder>[] {
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`event:join:${id}`).setLabel('✅ Attend / Участвовать').setStyle(ButtonStyle.Success).setDisabled(!enabled),
    new ButtonBuilder().setCustomId(`event:leave:${id}`).setLabel('↩ Leave / Отказаться').setStyle(ButtonStyle.Secondary).setDisabled(!enabled)
  )];
}

export async function refreshSuggestionMessage(guild: Guild, record: CommunitySuggestionRecord): Promise<boolean> {
  if (!record.message_id) return false;
  const channel = await guild.channels.fetch(record.channel_id).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) return false;
  const message = await channel.messages.fetch(record.message_id).catch(() => null);
  if (!message) return false;
  const enabled = record.status === 'pending' || record.status === 'reviewing';
  await message.edit({ embeds: [buildSuggestionEmbed(record)], components: buildSuggestionComponents(record.id, enabled) });
  return true;
}

export async function refreshCommunityEventMessage(guild: Guild, event: CommunityEventRecord): Promise<boolean> {
  if (!event.message_id) return false;
  const channel = await guild.channels.fetch(event.channel_id).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) return false;
  const message = await channel.messages.fetch(event.message_id).catch(() => null);
  if (!message) return false;
  const enabled = event.status === 'scheduled' || event.status === 'live';
  await message.edit({ embeds: [buildEventEmbed(event)], components: buildEventComponents(event.id, enabled) });
  return true;
}

async function getEventGuild(client: Client, guildId: string): Promise<Guild | null> {
  return client.guilds.cache.get(guildId) ?? await client.guilds.fetch(guildId).catch(() => null);
}

export async function processCommunityEvents(client: Client): Promise<void> {
  const now = Date.now();

  // 15-minute reminders. The database flag makes a successfully sent reminder persistent across restarts.
  for (const event of getCommunityEventsDueForReminder(now)) {
    const retryKey = `${event.guild_id}:${event.id}:reminder`;
    if ((eventRetryAfter.get(retryKey) ?? 0) > now) continue;
    const guild = await getEventGuild(client, event.guild_id);
    const channel = guild ? await guild.channels.fetch(event.channel_id).catch(() => null) : null;
    if (!guild || !channel || channel.type !== ChannelType.GuildText) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      continue;
    }
    try {
      const attendees = getCommunityEventParticipants(event.id, 'going');
      const mentions = attendees.slice(0, 50).map(id => `<@${id}>`);
      const minutesLeft = Math.max(1, Math.ceil((event.starts_at - now) / 60_000));
      const extra = attendees.length > mentions.length
        ? bilingual(`\nAnd ${attendees.length - mentions.length} more participants.`, `\nИ ещё ${attendees.length - mentions.length} участников.`)
        : '';
      await channel.send({
        content: `${bilingual(`⏰ Reminder: **${event.title_en}** starts in about ${minutesLeft} min.`, `⏰ Напоминание: мероприятие **${event.title_ru}** начнётся примерно через ${minutesLeft} мин.`)}${mentions.length ? `\n${mentions.join(' ')}` : ''}${extra}`,
        allowedMentions: { parse: [], users: attendees.slice(0, 50) }
      });
      markCommunityEventReminderSent(event.guild_id, event.id);
      eventRetryAfter.delete(retryKey);
    } catch (error) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      console.error(`[community-event:${event.id}] Не удалось отправить напоминание:`, error);
    }
  }

  // Start announcements are retried until the message is delivered. A separate DB flag prevents
  // normal duplicate announcements after the scheduler or bot process restarts.
  for (const event of getCommunityEventsToStart(now)) {
    const retryKey = `${event.guild_id}:${event.id}:start`;
    if ((eventRetryAfter.get(retryKey) ?? 0) > now) continue;
    const guild = await getEventGuild(client, event.guild_id);
    const channel = guild ? await guild.channels.fetch(event.channel_id).catch(() => null) : null;
    if (!guild || !channel || channel.type !== ChannelType.GuildText) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      continue;
    }
    try {
      // It may already be live if a previous attempt changed the status but failed to send the notice.
      if (event.status === 'scheduled') markCommunityEventLive(event.guild_id, event.id);
      const updated = getCommunityEvent(event.guild_id, event.id);
      if (!updated || updated.status !== 'live' || updated.start_notice_sent) {
        eventRetryAfter.delete(retryKey);
        continue;
      }
      await refreshCommunityEventMessage(guild, updated).catch(error => {
        console.error(`[community-event:${event.id}] Не удалось обновить карточку начала:`, error);
      });
      await channel.send({
        content: bilingual(`🔴 **${event.title_en}** is starting now!`, `🔴 Мероприятие **${event.title_ru}** начинается!`),
        allowedMentions: { parse: [] }
      });
      markCommunityEventStartNoticeSent(event.guild_id, event.id);
      eventRetryAfter.delete(retryKey);
    } catch (error) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      console.error(`[community-event:${event.id}] Не удалось отправить сообщение о начале:`, error);
    }
  }

  // If the bot was offline for the whole event, it publishes only the completion notice (not a stale start notice).
  // Completion notices are also retried until delivery succeeds.
  for (const event of getCommunityEventsToComplete(now)) {
    const retryKey = `${event.guild_id}:${event.id}:complete`;
    if ((eventRetryAfter.get(retryKey) ?? 0) > now) continue;
    const guild = await getEventGuild(client, event.guild_id);
    const channel = guild ? await guild.channels.fetch(event.channel_id).catch(() => null) : null;
    if (!guild || !channel || channel.type !== ChannelType.GuildText) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      continue;
    }
    try {
      if (event.status !== 'completed') markCommunityEventCompleted(event.guild_id, event.id);
      const updated = getCommunityEvent(event.guild_id, event.id);
      if (!updated || updated.status !== 'completed' || updated.completion_notice_sent) {
        eventRetryAfter.delete(retryKey);
        continue;
      }
      await refreshCommunityEventMessage(guild, updated).catch(error => {
        console.error(`[community-event:${event.id}] Не удалось обновить карточку завершения:`, error);
      });
      await channel.send({
        content: bilingual(`✅ **${event.title_en}** has ended. Thanks for participating!`, `✅ Мероприятие **${event.title_ru}** завершено. Спасибо за участие!`),
        allowedMentions: { parse: [] }
      });
      markCommunityEventCompletionNoticeSent(event.guild_id, event.id);
      eventRetryAfter.delete(retryKey);
    } catch (error) {
      eventRetryAfter.set(retryKey, now + 5 * 60_000);
      console.error(`[community-event:${event.id}] Не удалось отправить сообщение о завершении:`, error);
    }
  }
}
