import {
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
  type Guild,
  type GuildChannel,
  type GuildMember,
  type Message,
  type MessageReaction,
  type PartialMessageReaction,
  type Role,
  type TextChannel,
  type User,
  type PartialUser
} from 'discord.js';
import { getSettings, setSetting } from './database.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import { logToGuild } from './moderation.js';

export const VERIFICATION_EMOJI = '✅';
const VIEW_CHANNEL = PermissionsBitField.Flags.ViewChannel;
const ADMINISTRATOR = PermissionsBitField.Flags.Administrator;
const DANGEROUS_ROLE_PERMISSIONS = [
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.ManageWebhooks,
  PermissionsBitField.Flags.ManageMessages
];

function findRoleByName(guild: Guild, name: string): Role | undefined {
  return guild.roles.cache.find(role => role.name.toLocaleLowerCase() === name.toLocaleLowerCase());
}

const DEFAULT_VERIFICATION_TITLE_EN = 'Verify your account';
const DEFAULT_VERIFICATION_TITLE_RU = 'Подтверди свой аккаунт';
const DEFAULT_VERIFICATION_DESCRIPTION_EN =
  'To confirm that you are not an automated account, react with ✅ below this message.\n\nAfter verification, the **unverified** role will be replaced with **verified**, giving you access to the regular server channels.';
const DEFAULT_VERIFICATION_DESCRIPTION_RU =
  'Чтобы подтвердить, что ты не бот, поставь реакцию ✅ под этим сообщением.\n\nПосле проверки роль **unverified** будет заменена на **verified**, и тебе откроются обычные каналы сервера.';

export function buildVerificationEmbed(settings: ReturnType<typeof getSettings>): EmbedBuilder {
  const titleEn = settings.verification_title_en?.trim() || DEFAULT_VERIFICATION_TITLE_EN;
  const titleRu = settings.verification_title_ru?.trim() || DEFAULT_VERIFICATION_TITLE_RU;
  const descriptionEn = settings.verification_description_en?.trim() || DEFAULT_VERIFICATION_DESCRIPTION_EN;
  const descriptionRu = settings.verification_description_ru?.trim() || DEFAULT_VERIFICATION_DESCRIPTION_RU;
  return new EmbedBuilder()
    .setColor(COLORS.welcome)
    .setTitle(bilingualTitle(titleEn, titleRu))
    .setDescription(bilingual(descriptionEn, descriptionRu))
    .setFooter({ text: bilingual('By reacting, you confirm that you have read the server rules.', 'Нажимая реакцию, ты подтверждаешь ознакомление с правилами сервера.') });
}

export async function updateVerificationPanel(
  guild: Guild,
  copy: { titleEn: string; titleRu: string; descriptionEn: string; descriptionRu: string }
): Promise<string> {
  const settings = getSettings(guild.id);
  if (!settings.verification_channel_id || !settings.verification_message_id) {
    throw new Error('Сначала настрой верификацию командой /setup verification. / Configure verification with /setup verification first.');
  }
  const channel = await guild.channels.fetch(settings.verification_channel_id).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) {
    throw new Error('Канал верификации не найден или недоступен. / Verification channel was not found or is unavailable.');
  }
  const textChannel = channel as TextChannel;
  const message = await textChannel.messages.fetch(settings.verification_message_id).catch(() => null);
  if (!message) {
    throw new Error('Сообщение верификации не найдено. Повтори /setup verification. / Verification message not found. Run /setup verification again.');
  }
  const draft = {
    ...settings,
    verification_title_en: copy.titleEn,
    verification_title_ru: copy.titleRu,
    verification_description_en: copy.descriptionEn,
    verification_description_ru: copy.descriptionRu
  };
  await message.edit({ embeds: [buildVerificationEmbed(draft)] });
  setSetting(guild.id, 'verification_title_en', copy.titleEn);
  setSetting(guild.id, 'verification_title_ru', copy.titleRu);
  setSetting(guild.id, 'verification_description_en', copy.descriptionEn);
  setSetting(guild.id, 'verification_description_ru', copy.descriptionRu);
  return message.url;
}

async function getOrCreateRole(guild: Guild, name: 'unverified' | 'verified', color: number): Promise<Role> {
  const existing = findRoleByName(guild, name);
  if (existing) return existing;
  return guild.roles.create({
    name,
    colors: { primaryColor: color },
    permissions: [],
    mentionable: false,
    hoist: false,
    reason: 'Автоматическое создание роли системой верификации'
  });
}

function assertAssignableRole(role: Role, botMember: GuildMember): void {
  if (role.id === role.guild.id || role.managed) {
    throw new Error(`Role ${role.name} cannot be used for verification. / Роль ${role.name} нельзя использовать для верификации.`);
  }
  if (role.permissions.has(ADMINISTRATOR) || role.permissions.any(DANGEROUS_ROLE_PERMISSIONS)) {
    throw new Error(`Role ${role.name} has administrative permissions. Verification roles must be ordinary roles without moderation or server-management permissions. / У роли ${role.name} есть административные права. Роли верификации должны быть обычными ролями без прав модерации и управления сервером.`);
  }
  if (role.position >= botMember.roles.highest.position) {
    throw new Error(`Move the bot role above ${role.name} in Discord role settings. / Подними роль бота выше роли ${role.name} в настройках ролей Discord.`);
  }
}

async function lockChannelForVerification(
  channel: GuildChannel,
  guild: Guild,
  unverifiedRole: Role,
  verifiedRole: Role,
  botUserId: string,
  wasPublic: boolean
): Promise<void> {
  if (!wasPublic) {
    // В закрытых каналах ничего не меняем, если только там уже не было
    // явного разрешения для unverified. Это сохраняет настройки админских зон.
    const existingOverwrite = channel.permissionOverwrites.cache.get(unverifiedRole.id);
    if (existingOverwrite?.allow.has(VIEW_CHANNEL)) {
      await channel.permissionOverwrites.edit(unverifiedRole.id, { ViewChannel: false }, {
        reason: 'Удаление ранее выданного доступа unverified к закрытому каналу'
      });
    }
    return;
  }

  await channel.permissionOverwrites.edit(botUserId, { ViewChannel: true }, { reason: 'Сохранение доступа бота к каналам' });
  await channel.permissionOverwrites.edit(verifiedRole.id, { ViewChannel: true }, { reason: 'Доступ к публичным каналам для verified' });
  await channel.permissionOverwrites.edit(unverifiedRole.id, { ViewChannel: false }, { reason: 'Запрет доступа до прохождения верификации' });
  await channel.permissionOverwrites.edit(guild.id, { ViewChannel: false }, { reason: 'Закрытие публичного канала для неверифицированных участников' });
}

async function configureChannelAccess(
  guild: Guild,
  verificationChannel: TextChannel,
  unverifiedRole: Role,
  verifiedRole: Role,
  botMember: GuildMember
): Promise<{ updated: number; skippedSynced: number }> {
  const fetched = await guild.channels.fetch();
  const channels = [...fetched.values()].filter(Boolean) as GuildChannel[];
  const everyone = guild.roles.everyone;
  const wasPublic = new Map<string, boolean>(
    channels.map(channel => [channel.id, channel.permissionsFor(everyone)?.has(VIEW_CHANNEL) ?? false] as const)
  );
  const botUserId = botMember.id;

  // Канал верификации получает отдельные права. Остальные каналы закрываются
  // для unverified; бывшие публичные каналы открываются роли verified.
  await verificationChannel.permissionOverwrites.edit(botUserId, {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: true,
    EmbedLinks: true,
    AddReactions: true,
    ManageMessages: true
  }, { reason: 'Доступ бота к каналу верификации' });
  await verificationChannel.permissionOverwrites.edit(guild.id, { ViewChannel: false }, { reason: 'Только участники с ролью unverified и персонал сервера видят канал проверки' });
  await verificationChannel.permissionOverwrites.edit(unverifiedRole.id, {
    ViewChannel: true,
    ReadMessageHistory: true,
    AddReactions: true,
    SendMessages: false,
    SendMessagesInThreads: false
  }, { reason: 'Доступ к каналу верификации' });
  await verificationChannel.permissionOverwrites.edit(verifiedRole.id, {
    ViewChannel: true,
    ReadMessageHistory: true
  }, { reason: 'Доступ verified к каналу верификации' });

  let updated = 1;
  let skippedSynced = 0;
  for (const channel of channels) {
    if (channel.id === verificationChannel.id) continue;

    // Синхронизированные каналы наследуют уже обработанные права категории.
    if (channel.parentId && channel.permissionsLocked === true) {
      skippedSynced++;
      continue;
    }

    await lockChannelForVerification(
      channel,
      guild,
      unverifiedRole,
      verifiedRole,
      botUserId,
      wasPublic.get(channel.id) ?? false
    );
    updated++;
  }

  return { updated, skippedSynced };
}

async function grantVerifiedToCurrentMembers(guild: Guild, unverifiedRole: Role, verifiedRole: Role): Promise<number> {
  // Текущие участники сохраняют доступ. Уже помеченных unverified не трогаем.
  const members = await guild.members.fetch();
  const needsRole = [...members.values()].filter(member =>
    member.id !== guild.ownerId &&
    member.id !== guild.client.user?.id &&
    !member.permissions.has(ADMINISTRATOR) &&
    !member.roles.cache.has(unverifiedRole.id) &&
    !member.roles.cache.has(verifiedRole.id)
  );

  let granted = 0;
  const batchSize = 5;
  for (let index = 0; index < needsRole.length; index += batchSize) {
    const batch = needsRole.slice(index, index + batchSize);
    const results = await Promise.allSettled(batch.map(member =>
      member.roles.add(verifiedRole, 'Сохранение доступа действующего участника при включении верификации')
    ));
    const failed = results.filter(result => result.status === 'rejected');
    granted += results.length - failed.length;
    if (failed.length > 0) {
      throw new Error(`Could not assign verified to ${failed.length} of ${needsRole.length} existing members. Verification setup is incomplete; check role hierarchy and Manage Roles, then run the command again. / Не удалось выдать verified ${failed.length} из ${needsRole.length} существующих участников. Верификация не была включена полностью; проверь иерархию ролей и права Manage Roles, затем повтори команду.`);
    }
  }
  return granted;
}

export async function setupVerification(guild: Guild, channel: TextChannel): Promise<{
  unverifiedRole: Role;
  verifiedRole: Role;
  existingMembers: number;
  channelsUpdated: number;
  syncedChannels: number;
  messageUrl: string;
}> {
  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
    throw new Error('The bot needs the Manage Roles permission. / Боту нужно право Manage Roles.');
  }
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('The bot needs the Manage Channels permission. / Боту нужно право Manage Channels.');
  }

  await guild.roles.fetch();
  const unverifiedRole = await getOrCreateRole(guild, 'unverified', 0xe67e22);
  const verifiedRole = await getOrCreateRole(guild, 'verified', 0x2ecc71);
  assertAssignableRole(unverifiedRole, botMember);
  assertAssignableRole(verifiedRole, botMember);

  // При первом включении сохраняем доступ действующим участникам. При повторном
  // запуске не выдаём verified тем, кто мог присоединиться во время простоя бота.
  const previousSettings = getSettings(guild.id);
  const existingMembers = previousSettings.verification_channel_id
    ? 0
    : await grantVerifiedToCurrentMembers(guild, unverifiedRole, verifiedRole);

  const settings = getSettings(guild.id);
  const embed = buildVerificationEmbed(settings);
  let panelMessage: Message | null = null;
  if (settings.verification_channel_id === channel.id && settings.verification_message_id) {
    const oldChannel = await guild.channels.fetch(settings.verification_channel_id).catch(() => null);
    if (oldChannel?.isTextBased()) {
      panelMessage = await oldChannel.messages.fetch(settings.verification_message_id).catch(() => null);
    }
  }
  if (panelMessage) {
    panelMessage = await panelMessage.edit({ embeds: [embed] });
  } else {
    panelMessage = await channel.send({ embeds: [embed] });
  }
  await panelMessage.react(VERIFICATION_EMOJI);

  const access = await configureChannelAccess(guild, channel, unverifiedRole, verifiedRole, botMember);

  setSetting(guild.id, 'verification_channel_id', channel.id);
  setSetting(guild.id, 'verification_message_id', panelMessage.id);
  setSetting(guild.id, 'unverified_role_id', unverifiedRole.id);
  setSetting(guild.id, 'verified_role_id', verifiedRole.id);

  return {
    unverifiedRole,
    verifiedRole,
    existingMembers,
    channelsUpdated: access.updated,
    syncedChannels: access.skippedSynced,
    messageUrl: panelMessage.url
  };
}

export async function assignUnverifiedOnJoin(member: GuildMember): Promise<boolean> {
  const settings = getSettings(member.guild.id);
  if (!settings.unverified_role_id || !settings.verified_role_id || !settings.verification_channel_id) return false;

  if (member.user.bot) {
    const botRole = await member.guild.roles.fetch(settings.verified_role_id).catch(() => null);
    if (botRole) await member.roles.add(botRole, 'Бот добавлен на сервер; выдача verified для штатного доступа');
    return false;
  }

  const role = await member.guild.roles.fetch(settings.unverified_role_id).catch(() => null);
  if (!role) throw new Error('The configured unverified role was not found. Run /setup verification again. / Роль unverified из настроек не найдена. Повтори /setup verification.');
  const botMember = await member.guild.members.fetchMe();
  if (role.position >= botMember.roles.highest.position) {
    throw new Error('The bot role must be above the unverified role. / Роль бота должна находиться выше роли unverified.');
  }

  await member.roles.add(role, 'Новый участник ожидает прохождения верификации');
  return true;
}

export async function onVerificationReaction(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser): Promise<void> {
  if (user.bot) return;
  const fullReaction = reaction.partial ? await reaction.fetch().catch(() => null) : reaction;
  if (!fullReaction?.message.guild) return;

  const guild = fullReaction.message.guild;
  const settings = getSettings(guild.id);
  if (!settings.verification_message_id || fullReaction.message.id !== settings.verification_message_id) return;
  if (fullReaction.emoji.name !== VERIFICATION_EMOJI) return;
  if (!settings.unverified_role_id || !settings.verified_role_id) return;

  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;
  const unverifiedRole = await guild.roles.fetch(settings.unverified_role_id).catch(() => null);
  const verifiedRole = await guild.roles.fetch(settings.verified_role_id).catch(() => null);
  if (!unverifiedRole || !verifiedRole) {
    await logToGuild(guild, bilingualTitle('Verification error', 'Ошибка верификации'), bilingual('One of the unverified/verified roles could not be found. Run `/setup verification` again.', 'Не найдена одна из ролей unverified/verified. Повтори `/setup verification`.'), COLORS.danger);
    return;
  }

  if (member.roles.cache.has(verifiedRole.id)) {
    if (member.roles.cache.has(unverifiedRole.id)) {
      await member.roles.remove(unverifiedRole, 'Участник уже verified; удаление старой роли unverified');
    }
    return;
  }
  if (!member.roles.cache.has(unverifiedRole.id)) return;

  // Сначала снимаем unverified. Если выдача verified завершится ошибкой,
  // возвращаем unverified, чтобы участник не остался без доступа к каналу проверки.
  await member.roles.remove(unverifiedRole, 'Участник прошёл проверку реакцией');
  try {
    await member.roles.add(verifiedRole, 'Участник прошёл проверку реакцией');
  } catch (error) {
    await member.roles.add(unverifiedRole, 'Возврат роли после ошибки выдачи verified').catch(() => null);
    throw error;
  }

  const starterRole = settings.starter_role_id
    ? await guild.roles.fetch(settings.starter_role_id).catch(() => null)
    : null;
  if (starterRole && starterRole.id !== verifiedRole.id && starterRole.id !== unverifiedRole.id) {
    await member.roles.add(starterRole, 'Выдача стартовой роли после прохождения верификации').catch(error => {
      console.error('[verification-starter-role]', error);
    });
  }

  await member.send(bilingual(`You are verified on **${guild.name}**! You now have the **${verifiedRole.name}** role and access to the server channels.`, `Верификация на сервере **${guild.name}** пройдена! Тебе выдана роль **${verifiedRole.name}**, теперь доступны каналы сервера.`)).catch(() => null);
  await logToGuild(guild, bilingualTitle('Member verified', 'Участник прошёл верификацию'), `${member.user.tag} (${member.id}) ${bilingual('received the role', 'получил роль')} ${verifiedRole}.`, COLORS.success);
}

export async function secureNewChannelForVerification(channel: GuildChannel): Promise<void> {
  const settings = getSettings(channel.guild.id);
  if (!settings.unverified_role_id || !settings.verified_role_id) return;
  if (channel.id === settings.verification_channel_id) return;

  const unverifiedRole = await channel.guild.roles.fetch(settings.unverified_role_id).catch(() => null);
  const verifiedRole = await channel.guild.roles.fetch(settings.verified_role_id).catch(() => null);
  if (!unverifiedRole || !verifiedRole) return;
  if (channel.parentId && channel.permissionsLocked === true) return;

  const botMember = await channel.guild.members.fetchMe();
  const botUserId = botMember.id;
  const everyone = channel.guild.roles.everyone;
  const wasPublic = channel.permissionsFor(everyone)?.has(VIEW_CHANNEL) ?? false;

  if (!wasPublic) {
    const existingOverwrite = channel.permissionOverwrites.cache.get(unverifiedRole.id);
    if (existingOverwrite?.allow.has(VIEW_CHANNEL)) {
      await channel.permissionOverwrites.edit(unverifiedRole.id, { ViewChannel: false }, {
        reason: 'Удаление явного доступа unverified к новому закрытому каналу'
      });
    }
    return;
  }

  await channel.permissionOverwrites.edit(botUserId, { ViewChannel: true }, { reason: 'Сохранение доступа бота к новому каналу' });
  await channel.permissionOverwrites.edit(verifiedRole.id, { ViewChannel: true }, { reason: 'Доступ verified к новому публичному каналу' });
  await channel.permissionOverwrites.edit(unverifiedRole.id, { ViewChannel: false }, { reason: 'Ограничение доступа unverified к новому публичному каналу' });
  await channel.permissionOverwrites.edit(channel.guild.id, { ViewChannel: false }, { reason: 'Новый публичный канал закрыт для неверифицированных участников' });
}


export async function reconcileVerificationMembers(guild: Guild): Promise<number> {
  const settings = getSettings(guild.id);
  if (!settings.unverified_role_id || !settings.verified_role_id || !settings.verification_channel_id) return 0;

  const unverifiedRole = await guild.roles.fetch(settings.unverified_role_id).catch(() => null);
  const verifiedRole = await guild.roles.fetch(settings.verified_role_id).catch(() => null);
  if (!unverifiedRole || !verifiedRole) return 0;

  const botMember = await guild.members.fetchMe();
  assertAssignableRole(unverifiedRole, botMember);
  assertAssignableRole(verifiedRole, botMember);

  const members = await guild.members.fetch();
  const missing = [...members.values()].filter(member =>
    member.id !== guild.ownerId &&
    member.id !== guild.client.user?.id &&
    !member.permissions.has(ADMINISTRATOR) &&
    !member.roles.cache.has(unverifiedRole.id) &&
    !member.roles.cache.has(verifiedRole.id)
  );

  let updated = 0;
  for (let index = 0; index < missing.length; index += 5) {
    const batch = missing.slice(index, index + 5);
    const results = await Promise.allSettled(batch.map(member => member.user.bot
      ? member.roles.add(verifiedRole, 'Восстановление роли бота после запуска системы верификации')
      : member.roles.add(unverifiedRole, 'Восстановление роли unverified после перезапуска бота')
    ));
    const failed = results.filter(result => result.status === 'rejected');
    updated += results.length - failed.length;
    if (failed.length) {
      console.error(`[verification-reconcile] Не удалось обновить роли ${failed.length} участникам сервера ${guild.id}.`);
    }
  }
  if (updated > 0) {
    await logToGuild(guild, bilingualTitle('Verification role reconciliation', 'Проверка ролей после запуска бота'), bilingual(`Members automatically updated without a verification role: ${updated}.`, `Автоматически обработано участников без роли верификации: ${updated}.`), COLORS.blue);
  }
  return updated;
}
