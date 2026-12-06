import { randomInt } from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  type Client
} from 'discord.js';
import {
  addBirthdayRoleAssignment,
  completeGiveaway,
  finishReminder,
  getBirthdayGuildSettings,
  getBirthdaysForDate,
  getDueBirthdayRoleAssignments,
  getDueGiveaways,
  getDueReminders,
  getEndingGiveaways,
  getGiveaway,
  getGiveawayEntries,
  getXp,
  prepareGiveawayEnd,
  releaseBirthdayAnnouncement,
  removeBirthdayRoleAssignment,
  reserveBirthdayAnnouncement,
  claimReminder
} from './database.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import { processVoiceXp } from './levels.js';
import { refreshServerCounters } from './server-stats.js';
import { processCommunityEvents } from './community.js';

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerBusy = false;
let lastCounterRefreshAt = 0;
const birthdayRetryAfter = new Map<string, number>();
const birthdayRoleRetryAfter = new Map<string, number>();

function getDatePartsInTimeZone(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day)
  };
}

function chooseRandomWinners(userIds: string[], count: number): string[] {
  const pool = [...userIds];
  const winners: string[] = [];
  while (pool.length > 0 && winners.length < count) {
    const index = randomInt(pool.length);
    winners.push(pool.splice(index, 1)[0]!);
  }
  return winners;
}

async function getEligibleGiveawayEntries(
  client: Client,
  giveaway: NonNullable<ReturnType<typeof getGiveaway>>
): Promise<string[]> {
  const guild = client.guilds.cache.get(giveaway.guild_id)
    ?? await client.guilds.fetch(giveaway.guild_id).catch(() => null);
  if (!guild) return [];

  const entries = getGiveawayEntries(giveaway.id);
  const eligible: string[] = [];
  for (const userId of entries) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) continue;
    if (giveaway.required_role_id && !member.roles.cache.has(giveaway.required_role_id)) continue;
    if (giveaway.min_level > 0) {
      const level = Math.floor(Math.sqrt(getXp(giveaway.guild_id, userId) / 100));
      if (level < giveaway.min_level) continue;
    }
    eligible.push(userId);
  }
  return eligible;
}

async function finalizeGiveaway(client: Client, giveaway: NonNullable<ReturnType<typeof getGiveaway>>): Promise<void> {
  if (giveaway.status !== 'ending') return;
  const guild = client.guilds.cache.get(giveaway.guild_id)
    ?? await client.guilds.fetch(giveaway.guild_id).catch(() => null);
  const channel = guild ? await guild.channels.fetch(giveaway.channel_id).catch(() => null) : null;
  const winnerIds = giveaway.winner_ids ? (JSON.parse(giveaway.winner_ids) as string[]) : [];
  const winnerMentions = winnerIds.map(id => `<@${id}>`).join(', ');
  const winnerTextEn = winnerIds.length > 0 ? winnerMentions : 'No eligible participants.';
  const winnerTextRu = winnerIds.length > 0 ? winnerMentions : 'Подходящих участников не оказалось.';
  const embed = new EmbedBuilder()
    .setColor(COLORS.success)
    .setTitle(bilingualTitle('🎉 Giveaway ended', '🎉 Розыгрыш завершён'))
    .setDescription(bilingual(
      `**Prize:** ${giveaway.prize}\n**Winners:** ${winnerTextEn}\n**Participants:** ${getGiveawayEntries(giveaway.id).length}`,
      `**Приз:** ${giveaway.prize}\n**Победители:** ${winnerTextRu}\n**Участников:** ${getGiveawayEntries(giveaway.id).length}`
    ))
    .setFooter({ text: `Giveaway / Розыгрыш #${giveaway.id}` })
    .setTimestamp();
  const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`giveaway:join:${giveaway.id}`)
      .setLabel('Ended / Завершён')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true)
  );

  if (channel?.type === ChannelType.GuildText) {
    const message = giveaway.message_id
      ? await channel.messages.fetch(giveaway.message_id).catch(() => null)
      : null;
    const winnerMentions = winnerIds.map(id => `<@${id}>`).join(', ');
    const resultContent = winnerIds.length > 0
      ? bilingual(`🏆 Winners: ${winnerMentions}`, `🏆 Победители: ${winnerMentions}`)
      : bilingual('The giveaway has ended. There are no winners.', 'Розыгрыш завершён. Победителей нет.');
    if (message) {
      await message.edit({
        content: resultContent,
        embeds: [embed],
        components: [disabledRow],
        allowedMentions: { parse: [], users: winnerIds }
      }).catch(async () => {
        await channel.send({ content: resultContent, embeds: [embed], allowedMentions: { parse: [], users: winnerIds } }).catch(() => null);
      });
    } else {
      await channel.send({ content: resultContent, embeds: [embed], allowedMentions: { parse: [], users: winnerIds } }).catch(() => null);
    }
  }
  completeGiveaway(giveaway.id);
}

async function processGiveaways(client: Client): Promise<void> {
  for (const due of getDueGiveaways()) {
    try {
      const eligible = await getEligibleGiveawayEntries(client, due);
      const winners = chooseRandomWinners(eligible, due.winner_count);
      if (prepareGiveawayEnd(due.id, winners)) {
        const current = getGiveaway(due.id);
        if (current) await finalizeGiveaway(client, current);
      }
    } catch (error) {
      console.error(`[giveaway:${due.id}] Не удалось завершить розыгрыш:`, error);
    }
  }

  for (const ending of getEndingGiveaways()) {
    try {
      await finalizeGiveaway(client, ending);
    } catch (error) {
      console.error(`[giveaway:${ending.id}] Не удалось опубликовать результат розыгрыша:`, error);
    }
  }
}

async function processBirthdays(client: Client): Promise<void> {
  const now = new Date();
  for (const settings of getBirthdayGuildSettings()) {
    const guild = client.guilds.cache.get(settings.guild_id)
      ?? await client.guilds.fetch(settings.guild_id).catch(() => null);
    if (!guild || !settings.birthday_channel_id) continue;

    const channel = await guild.channels.fetch(settings.birthday_channel_id).catch(() => null);
    if (channel?.type !== ChannelType.GuildText) continue;

    const timeZone = settings.birthday_timezone || 'UTC';
    let dateParts: { year: number; month: number; day: number };
    try {
      dateParts = getDatePartsInTimeZone(now, timeZone);
    } catch {
      dateParts = getDatePartsInTimeZone(now, 'UTC');
      console.error(`[birthdays:${guild.id}] Некорректный часовой пояс ${timeZone}; использую UTC.`);
    }

    const localDate = `${dateParts.year}-${String(dateParts.month).padStart(2, '0')}-${String(dateParts.day).padStart(2, '0')}`;
    const retryKey = `${guild.id}:${localDate}`;
    if ((birthdayRetryAfter.get(retryKey) ?? 0) > Date.now()) continue;
    const birthdays = getBirthdaysForDate(guild.id, dateParts.day, dateParts.month);
    if (birthdays.length === 0 || !reserveBirthdayAnnouncement(guild.id, localDate)) continue;

    const activeMembers: string[] = [];
    const role = settings.birthday_role_id
      ? await guild.roles.fetch(settings.birthday_role_id).catch(() => null)
      : null;
    for (const birthday of birthdays) {
      const member = await guild.members.fetch(birthday.user_id).catch(() => null);
      if (!member) continue;
      activeMembers.push(member.id);
      if (role && !member.roles.cache.has(role.id)) {
        try {
          await member.roles.add(role, 'Ежегодная временная роль ко дню рождения');
          addBirthdayRoleAssignment(guild.id, member.id, role.id, Date.now() + 24 * 60 * 60 * 1000);
        } catch (error) {
          console.error(`[birthday-role:${guild.id}:${member.id}]`, error);
        }
      }
    }

    if (activeMembers.length === 0) {
      releaseBirthdayAnnouncement(guild.id, localDate);
      birthdayRetryAfter.set(retryKey, Date.now() + 60 * 60 * 1000);
      continue;
    }

    try {
      const mentions = activeMembers.map(id => `<@${id}>`);
      for (let index = 0; index < mentions.length; index += 30) {
        const chunk = mentions.slice(index, index + 30);
        await channel.send({
          content: bilingual(
            `🎂 Happy birthday to: ${chunk.join(', ')}! We wish you a wonderful day and many great moments!`,
            `🎂 Сегодня поздравляем с днём рождения: ${chunk.join(', ')}! Желаем отличного дня и побольше приятных событий!`
          ),
          allowedMentions: { parse: [], users: chunk.map(mention => mention.slice(2, -1)) }
        });
      }
      birthdayRetryAfter.delete(retryKey);
    } catch (error) {
      releaseBirthdayAnnouncement(guild.id, localDate);
      birthdayRetryAfter.set(retryKey, Date.now() + 10 * 60 * 1000);
      console.error(`[birthdays:${guild.id}] Не удалось отправить поздравление; повторная попытка примерно через 10 минут:`, error);
    }
  }
}

async function expireBirthdayRoles(client: Client): Promise<void> {
  for (const assignment of getDueBirthdayRoleAssignments()) {
    const retryKey = `${assignment.guild_id}:${assignment.user_id}`;
    if ((birthdayRoleRetryAfter.get(retryKey) ?? 0) > Date.now()) continue;
    let completed = false;
    try {
      const guild = client.guilds.cache.get(assignment.guild_id)
        ?? await client.guilds.fetch(assignment.guild_id).catch(() => null);
      const member = guild ? await guild.members.fetch(assignment.user_id).catch(() => null) : null;
      if (!member || !member.roles.cache.has(assignment.role_id)) {
        completed = true;
      } else {
        await member.roles.remove(assignment.role_id, 'Временная роль ко дню рождения завершена');
        completed = true;
      }
    } catch (error) {
      birthdayRoleRetryAfter.set(retryKey, Date.now() + 5 * 60 * 1000);
      console.error(`[birthday-role-expire:${assignment.guild_id}:${assignment.user_id}] Следующая попытка через 5 минут:`, error);
    }
    // При временной ошибке Discord запись остаётся в БД, чтобы повторить снятие роли.
    if (completed) {
      birthdayRoleRetryAfter.delete(retryKey);
      removeBirthdayRoleAssignment(assignment.guild_id, assignment.user_id);
    }
  }
}

async function processReminders(client: Client): Promise<void> {
  for (const reminder of getDueReminders()) {
    if (!claimReminder(reminder.id)) continue;
    let success = false;
    try {
      const guild = client.guilds.cache.get(reminder.guild_id)
        ?? await client.guilds.fetch(reminder.guild_id).catch(() => null);
      if (!guild) throw new Error('Сервер больше недоступен боту.');

      const dueTime = `<t:${Math.floor(reminder.due_at / 1000)}:F>`;
      const content = bilingual(`⏰ <@${reminder.user_id}>, here is your reminder:\n${reminder.message}\n\n${dueTime}`, `⏰ <@${reminder.user_id}>, напоминание:\n${reminder.message}\n\n${dueTime}`);
      if (reminder.channel_id) {
        const channel = await guild.channels.fetch(reminder.channel_id).catch(() => null);
        if (channel?.type !== ChannelType.GuildText) throw new Error('Канал напоминания недоступен или не является обычным текстовым каналом.');
        await channel.send({ content, allowedMentions: { parse: [], users: [reminder.user_id] } });
      } else {
        const user = await client.users.fetch(reminder.user_id);
        await user.send({ content: bilingual(`Reminder from **${guild.name}**:\n${reminder.message}\n\n${dueTime}`, `Напоминание с сервера **${guild.name}**:\n${reminder.message}\n\n${dueTime}`) });
      }
      success = true;
    } catch (error) {
      console.error(`[reminder:${reminder.id}] Не удалось доставить напоминание:`, error);
    } finally {
      finishReminder(reminder.id, success);
    }
  }
}

async function runScheduler(client: Client): Promise<void> {
  if (schedulerBusy) return;
  schedulerBusy = true;
  try {
    await processGiveaways(client);
    await processBirthdays(client);
    await expireBirthdayRoles(client);
    await processReminders(client);
    await processCommunityEvents(client);
    await processVoiceXp(client);
    if (Date.now() - lastCounterRefreshAt >= 5 * 60_000) {
      lastCounterRefreshAt = Date.now();
      await refreshServerCounters(client);
    }
  } finally {
    schedulerBusy = false;
  }
}


export async function endGiveawayManually(client: Client, guildId: string, giveawayId: number): Promise<boolean> {
  const giveaway = getGiveaway(giveawayId);
  if (!giveaway || giveaway.guild_id !== guildId || giveaway.status !== 'active') return false;
  const eligible = await getEligibleGiveawayEntries(client, giveaway);
  const winners = chooseRandomWinners(eligible, giveaway.winner_count);
  if (!prepareGiveawayEnd(giveaway.id, winners)) return false;
  const ending = getGiveaway(giveaway.id);
  if (!ending) return false;
  await finalizeGiveaway(client, ending);
  return true;
}

export function startSchedulers(client: Client): void {
  if (schedulerTimer) return;
  console.log('[scheduler] Планировщик розыгрышей, дней рождения, напоминаний, мероприятий сообщества, voice XP и статистических счётчиков запущен.');
  void runScheduler(client).catch(error => console.error('[scheduler]', error));
  schedulerTimer = setInterval(() => {
    void runScheduler(client).catch(error => console.error('[scheduler]', error));
  }, 15_000);
  schedulerTimer.unref();
}
