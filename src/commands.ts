import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type GuildTextBasedChannel,
  type OverwriteResolvable,
  type TextChannel,
  type CategoryChannel,
  type VoiceChannel,
  type Role
} from 'discord.js';
import {
  addWarning,
  clearWarnings,
  getActiveWarnings,
  getLeaderboard,
  getSettings,
  getTicket,
  getXp,
  getVoiceXp,
  getServerCounters,
  getLevelRoleRewards,
  upsertLevelRoleReward,
  removeLevelRoleReward,
  ACHIEVEMENTS,
  claimDaily,
  claimWork,
  getBalance,
  addCoins,
  setBalance,
  removeCoins,
  transferCoins,
  getEconomyLeaderboard,
  getShopItems,
  upsertShopItem,
  removeShopItem,
  debitCoins,
  refundCoins,
  recordFirstPurchaseAchievement,
  getUserAchievements,
  getMessageCount,
  saveBirthday,
  deleteBirthday,
  getBirthdayList,
  createGiveaway,
  setGiveawayMessage,
  cancelGiveaway,
  getGiveaway,
  getActiveGiveaways,
  getGiveawayEntries,
  createReminder,
  getUserReminders,
  cancelReminder,
  enterGiveaway,
  isReactionRoleAllowed,
  saveReactionRole,
  setSetting,
  addBlockedWord,
  getBlockedWords,
  removeBlockedWord,
  createTicket,
  findOpenTicket,
  closeTicket,
  createAutomation,
  getAutomations,
  removeAutomation,
  setAutomationEnabled,
  getSecuritySettings,
  updateSecuritySettings,
  addTrustedSecurityUser,
  removeTrustedSecurityUser,
  listTrustedSecurityUsers,
  createSecurityCase,
  getSecurityCase,
  listSecurityCases,
  closeSecurityCase,
  createSecurityAppeal,
  listSecurityAppeals,
  getSecurityAppeal,
  reviewSecurityAppeal,
  deleteWarningForCase,
  setSuggestionsChannel,
  getSuggestionsChannel,
  createCommunitySuggestion,
  setCommunitySuggestionMessage,
  deleteCommunitySuggestion,
  getCommunitySuggestion,
  countOpenCommunitySuggestions,
  listCommunitySuggestions,
  castCommunitySuggestionVote,
  reviewCommunitySuggestion,
  getCommunitySuggestionCounts,
  createCommunityEvent,
  setCommunityEventMessage,
  deleteCommunityEventDraft,
  getCommunityEvent,
  listCommunityEvents,
  getCommunityEventCounts,
  getCommunityEventParticipants,
  joinCommunityEvent,
  leaveCommunityEvent,
  cancelCommunityEvent
} from './database.js';
import { applyWarningPunishment, logToGuild } from './moderation.js';
import { setupVerification } from './verification.js';
import { configureServerCounter, getCounterLabel, removeServerCounter } from './server-stats.js';
import { getLevelProgress } from './levels.js';
import { disableGuildLockdown, enableGuildLockdown, quarantineMember, releaseQuarantinedMember, setupQuarantine } from './security.js';
import type { ServerCounterType } from './database.js';
import { endGiveawayManually } from './scheduler.js';
import { buildEventComponents, buildEventEmbed, buildSuggestionComponents, buildSuggestionEmbed } from './community.js';
import { bilingual, bilingualTitle, COLORS, DEFAULT_GOODBYE_MESSAGE, DEFAULT_WELCOME_MESSAGE, createServerGuideEmbeds } from './ui.js';

const MOD = PermissionsBitField.Flags.ModerateMembers;
const ADMIN = PermissionsBitField.Flags.ManageGuild;
const MANAGE_CHANNELS = PermissionsBitField.Flags.ManageChannels;
const MANAGE_ROLES = PermissionsBitField.Flags.ManageRoles;
const MANAGE_MESSAGES = PermissionsBitField.Flags.ManageMessages;
const CHANNEL_BOT_PERMISSIONS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.ReadMessageHistory,
  PermissionsBitField.Flags.EmbedLinks,
  PermissionsBitField.Flags.AttachFiles
];
const activePurchases = new Set<string>();

const MODERATOR_ROLE_PERMISSIONS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.ViewAuditLog
];

export const commandData = [
  new SlashCommandBuilder().setName('ping').setDescription('Проверить, отвечает ли бот'),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Показать основные команды бота'),

  new SlashCommandBuilder()
    .setName('warn').setDescription('Выдать предупреждение участнику')
    .setDefaultMemberPermissions(MOD)
    .addUserOption(o => o.setName('user').setDescription('Кому выдать предупреждение').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(true)),

  new SlashCommandBuilder()
    .setName('warnings').setDescription('Посмотреть активные предупреждения участника')
    .setDefaultMemberPermissions(MOD)
    .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true)),

  new SlashCommandBuilder()
    .setName('clear-warnings').setDescription('Снять все предупреждения участника')
    .setDefaultMemberPermissions(MOD)
    .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true)),

  new SlashCommandBuilder()
    .setName('timeout').setDescription('Выдать тайм-аут участнику')
    .setDefaultMemberPermissions(MOD)
    .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
    .addIntegerOption(o => o.setName('minutes').setDescription('Длительность в минутах (1–40320)').setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(false)),

  new SlashCommandBuilder()
    .setName('kick').setDescription('Исключить участника с сервера')
    .setDefaultMemberPermissions(PermissionsBitField.Flags.KickMembers)
    .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(false)),

  new SlashCommandBuilder()
    .setName('ban').setDescription('Заблокировать участника на сервере')
    .setDefaultMemberPermissions(PermissionsBitField.Flags.BanMembers)
    .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(false)),

  new SlashCommandBuilder()
    .setName('purge').setDescription('Удалить несколько последних сообщений')
    .setDefaultMemberPermissions(MANAGE_MESSAGES)
    .addIntegerOption(o => o.setName('amount').setDescription('Количество (1–100)').setMinValue(1).setMaxValue(100).setRequired(true)),

  new SlashCommandBuilder()
    .setName('filter-word').setDescription('Управление списком запрещённых слов')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('add').setDescription('Добавить слово').addStringOption(o => o.setName('word').setDescription('Слово или фраза').setMaxLength(60).setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Удалить слово').addStringOption(o => o.setName('word').setDescription('Слово или фраза').setMaxLength(60).setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Показать список запрещённых слов')),

  new SlashCommandBuilder()
    .setName('setup').setDescription('Настроить модули бота')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('logs').setDescription('Канал журнала действий').addChannelOption(o => o.setName('channel').setDescription('Существующий канал; не указывай, чтобы бот создал его сам').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('guide').setDescription('Опубликовать двуязычную панель сервера RU / EN')
      .addChannelOption(o => o.setName('channel').setDescription('Канал для панели; пропусти, чтобы создать #server-guide').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('welcome').setDescription('Канал и текст приветствия')
      .addChannelOption(o => o.setName('channel').setDescription('Существующий канал; пропусти, чтобы создать автоматически').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addStringOption(o => o.setName('message').setDescription('Текст; переменные: {user}, {server}, {count}').setMaxLength(1800).setRequired(false)))
    .addSubcommand(s => s.setName('goodbye').setDescription('Канал и текст прощания')
      .addChannelOption(o => o.setName('channel').setDescription('Существующий канал; пропусти, чтобы создать автоматически').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addStringOption(o => o.setName('message').setDescription('Текст; переменные: {user}, {server}, {count}').setMaxLength(1800).setRequired(false)))
    .addSubcommand(s => s.setName('birthdays').setDescription('Канал поздравлений и часовой пояс')
      .addChannelOption(o => o.setName('channel').setDescription('Канал; пропусти, чтобы создать #birthdays').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addStringOption(o => o.setName('timezone').setDescription('Часовой пояс IANA, например Europe/Bucharest или Europe/Moscow').setMaxLength(80).setRequired(false))
      .addRoleOption(o => o.setName('role').setDescription('Косметическая роль; пропусти для автосоздания').setRequired(false)))
    .addSubcommand(s => s.setName('starter-role').setDescription('Роль, выдаваемая новичкам')
      .addRoleOption(o => o.setName('role').setDescription('Стартовая роль').setRequired(true)))
    .addSubcommand(s => s.setName('verification').setDescription('Настроить проверку участников через реакцию')
      .addChannelOption(o => o.setName('channel').setDescription('Канал проверки; пропусти, чтобы создать #verification').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('moderation').setDescription('Включить фильтры и блокировку ссылок')
      .addBooleanOption(o => o.setName('enabled').setDescription('Включить модерацию').setRequired(true))
      .addBooleanOption(o => o.setName('block-links').setDescription('Удалять обычные ссылки').setRequired(true)))
    .addSubcommand(s => s.setName('invite-log').setDescription('Канал отслеживания приглашений')
      .addChannelOption(o => o.setName('channel').setDescription('Существующий канал; пропусти, чтобы создать #invite-log').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('starboard').setDescription('Настроить доску лучших сообщений')
      .addIntegerOption(o => o.setName('threshold').setDescription('Минимум ⭐ (1–50)').setMinValue(1).setMaxValue(50).setRequired(true))
      .addChannelOption(o => o.setName('channel').setDescription('Существующий канал; пропусти, чтобы создать #starboard').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('tickets').setDescription('Настроить категорию и роль поддержки')
      .addChannelOption(o => o.setName('category').setDescription('Категория тикетов; пропусти, чтобы создать её').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
      .addChannelOption(o => o.setName('log-channel').setDescription('Канал логов; пропусти, чтобы создать приватный #ticket-logs').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addRoleOption(o => o.setName('staff-role').setDescription('Роль поддержки (необязательно)').setRequired(false)))
    .addSubcommand(s => s.setName('temp-voice').setDescription('Настроить лобби временных голосовых каналов')
      .addChannelOption(o => o.setName('lobby').setDescription('Голосовое лобби; пропусти, чтобы создать его').addChannelTypes(ChannelType.GuildVoice).setRequired(false))
      .addChannelOption(o => o.setName('category').setDescription('Категория; пропусти, чтобы создать её').addChannelTypes(ChannelType.GuildCategory).setRequired(false))),

  new SlashCommandBuilder()
    .setName('ticket-panel').setDescription('Создать сообщение для открытия тикетов')
    .setDefaultMemberPermissions(MANAGE_CHANNELS)
    .addChannelOption(o => o.setName('channel').setDescription('Существующий канал; пропусти, чтобы создать #support').addChannelTypes(ChannelType.GuildText).setRequired(false)),

  new SlashCommandBuilder()
    .setName('role-button').setDescription('Создать кнопку самостоятельного получения роли')
    .setDefaultMemberPermissions(MANAGE_ROLES)
    .addRoleOption(o => o.setName('role').setDescription('Выдаваемая роль').setRequired(true))
    .addStringOption(o => o.setName('label').setDescription('Название кнопки').setMaxLength(80).setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('Эмодзи (необязательно)').setMaxLength(32).setRequired(false)),

  new SlashCommandBuilder()
    .setName('rank').setDescription('Посмотреть уровень и опыт')
    .addUserOption(o => o.setName('user').setDescription('Участник (по умолчанию ты)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('leaderboard').setDescription('Топ участников по опыту'),

  new SlashCommandBuilder()
    .setName('stats').setDescription('Статистика сервера и счётчики каналов')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('setup').setDescription('Создать или настроить счётчик сервера')
      .addStringOption(o => o.setName('type').setDescription('Что отображать в счётчике').setRequired(true).addChoices(
        { name: 'Members • Участники', value: 'members' },
        { name: 'Boosts • Бусты', value: 'boosts' },
        { name: 'Voice users • В голосовых', value: 'voice' }
      ))
      .addChannelOption(o => o.setName('channel').setDescription('Существующий голосовой канал; пропусти для автосоздания').addChannelTypes(ChannelType.GuildVoice).setRequired(false)))
    .addSubcommand(s => s.setName('remove').setDescription('Удалить счётчик сервера')
      .addStringOption(o => o.setName('type').setDescription('Какой счётчик удалить').setRequired(true).addChoices(
        { name: 'Members • Участники', value: 'members' },
        { name: 'Boosts • Бусты', value: 'boosts' },
        { name: 'Voice users • В голосовых', value: 'voice' }
      )))
    .addSubcommand(s => s.setName('list').setDescription('Показать настроенные счётчики')) ,

  new SlashCommandBuilder()
    .setName('levels').setDescription('Расширенные настройки системы уровней')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('reward-add').setDescription('Установить роль за достижение уровня')
      .addIntegerOption(o => o.setName('level').setDescription('Уровень для выдачи роли (1–1000)').setMinValue(1).setMaxValue(1000).setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Роль, которую получит участник').setRequired(true)))
    .addSubcommand(s => s.setName('reward-remove').setDescription('Удалить роль за достижение уровня')
      .addIntegerOption(o => o.setName('level').setDescription('Уровень, правило которого удалить').setMinValue(1).setMaxValue(1000).setRequired(true)))
    .addSubcommand(s => s.setName('rewards').setDescription('Показать роли за уровни')) ,

  new SlashCommandBuilder()
    .setName('balance').setDescription('Посмотреть баланс монет')
    .addUserOption(o => o.setName('user').setDescription('Участник (по умолчанию ты)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('daily').setDescription('Получить ежедневный бонус монет'),

  new SlashCommandBuilder()
    .setName('work').setDescription('Заработать монеты (перезарядка 1 час)'),

  new SlashCommandBuilder()
    .setName('pay').setDescription('Перевести монеты другому участнику')
    .addUserOption(o => o.setName('user').setDescription('Получатель').setRequired(true))
    .addIntegerOption(o => o.setName('amount').setDescription('Количество монет').setMinValue(1).setMaxValue(1000000000).setRequired(true)),

  new SlashCommandBuilder()
    .setName('economy-top').setDescription('Топ участников по количеству монет'),

  new SlashCommandBuilder()
    .setName('shop').setDescription('Посмотреть магазин ролей'),

  new SlashCommandBuilder()
    .setName('shop-add').setDescription('Добавить роль в магазин')
    .setDefaultMemberPermissions(ADMIN)
    .addRoleOption(o => o.setName('role').setDescription('Роль для продажи').setRequired(true))
    .addIntegerOption(o => o.setName('price').setDescription('Цена в монетах').setMinValue(1).setMaxValue(1000000000).setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('Описание товара').setMaxLength(300).setRequired(false)),

  new SlashCommandBuilder()
    .setName('shop-remove').setDescription('Удалить роль из магазина')
    .setDefaultMemberPermissions(ADMIN)
    .addRoleOption(o => o.setName('role').setDescription('Роль').setRequired(true)),

  new SlashCommandBuilder()
    .setName('economy-admin').setDescription('Управление балансами участников')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('give').setDescription('Начислить монеты')
      .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Количество монет').setMinValue(1).setMaxValue(1000000000).setRequired(true)))
    .addSubcommand(s => s.setName('take').setDescription('Списать монеты')
      .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Количество монет').setMinValue(1).setMaxValue(1000000000).setRequired(true)))
    .addSubcommand(s => s.setName('set').setDescription('Установить точный баланс')
      .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Новый баланс').setMinValue(0).setMaxValue(1000000000000).setRequired(true))),

  new SlashCommandBuilder()
    .setName('buy').setDescription('Купить роль из магазина')
    .addRoleOption(o => o.setName('role').setDescription('Роль, которую хочешь купить').setRequired(true)),

  new SlashCommandBuilder()
    .setName('achievements').setDescription('Посмотреть достижения')
    .addUserOption(o => o.setName('user').setDescription('Участник (по умолчанию ты)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('embed').setDescription('Создать и отправить Embed-сообщение')
    .setDefaultMemberPermissions(MANAGE_MESSAGES)
    .addSubcommand(s => s.setName('send').setDescription('Собрать и опубликовать Embed-карточку')
      .addStringOption(o => o.setName('title-en').setDescription('Заголовок на английском').setMaxLength(120).setRequired(true))
      .addStringOption(o => o.setName('title-ru').setDescription('Заголовок на русском').setMaxLength(120).setRequired(true))
      .addStringOption(o => o.setName('description-en').setDescription('Описание на английском; поддерживается Markdown').setMaxLength(1800).setRequired(true))
      .addStringOption(o => o.setName('description-ru').setDescription('Описание на русском; поддерживается Markdown').setMaxLength(1800).setRequired(true))
      .addChannelOption(o => o.setName('channel').setDescription('Канал публикации; по умолчанию текущий').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addStringOption(o => o.setName('color').setDescription('Цвет боковой полосы').addChoices(
        { name: 'Green • Зелёный', value: 'green' },
        { name: 'Yellow • Жёлтый', value: 'yellow' },
        { name: 'Blue • Синий', value: 'blue' },
        { name: 'Purple • Фиолетовый', value: 'purple' },
        { name: 'Orange • Оранжевый', value: 'orange' },
        { name: 'Red • Красный', value: 'red' },
        { name: 'Gray • Серый', value: 'gray' }
      ).setRequired(false))
      .addStringOption(o => o.setName('footer-en').setDescription('Подпись на английском (необязательно)').setMaxLength(900).setRequired(false))
      .addStringOption(o => o.setName('footer-ru').setDescription('Подпись на русском (необязательно)').setMaxLength(900).setRequired(false))
      .addStringOption(o => o.setName('image-url').setDescription('HTTPS-ссылка на большое изображение').setMaxLength(500).setRequired(false))
      .addStringOption(o => o.setName('thumbnail-url').setDescription('HTTPS-ссылка на маленькое изображение справа').setMaxLength(500).setRequired(false))),

  new SlashCommandBuilder()
    .setName('automation').setDescription('Конструктор автоматизаций сервера')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('keyword-add').setDescription('Ответить на ключевую фразу при совпадении условий')
      .addStringOption(o => o.setName('keyword').setDescription('Фраза, которую ищет бот в сообщении').setMinLength(2).setMaxLength(80).setRequired(true))
      .addChannelOption(o => o.setName('target-channel').setDescription('Куда отправить ответ').addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName('response-en').setDescription('Ответ на английском; доступны переменные').setMaxLength(850).setRequired(true))
      .addStringOption(o => o.setName('response-ru').setDescription('Ответ на русском; доступны переменные').setMaxLength(850).setRequired(true))
      .addChannelOption(o => o.setName('trigger-channel').setDescription('Условие: искать фразу только в этом канале').addChannelTypes(ChannelType.GuildText).setRequired(false))
      .addRoleOption(o => o.setName('required-role').setDescription('Условие: роль, которая должна быть у автора').setRequired(false)))
    .addSubcommand(s => s.setName('join-add').setDescription('Отправить сообщение при входе нового участника')
      .addChannelOption(o => o.setName('target-channel').setDescription('Куда отправить сообщение').addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName('response-en').setDescription('Сообщение на английском; доступны переменные').setMaxLength(850).setRequired(true))
      .addStringOption(o => o.setName('response-ru').setDescription('Сообщение на русском; доступны переменные').setMaxLength(850).setRequired(true)))
    .addSubcommand(s => s.setName('leave-add').setDescription('Отправить сообщение при выходе участника')
      .addChannelOption(o => o.setName('target-channel').setDescription('Куда отправить сообщение').addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName('response-en').setDescription('Сообщение на английском; доступны переменные').setMaxLength(850).setRequired(true))
      .addStringOption(o => o.setName('response-ru').setDescription('Сообщение на русском; доступны переменные').setMaxLength(850).setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Показать автоматизации сервера'))
    .addSubcommand(s => s.setName('remove').setDescription('Удалить автоматизацию')
      .addIntegerOption(o => o.setName('id').setDescription('Номер автоматизации').setMinValue(1).setRequired(true)))
    .addSubcommand(s => s.setName('toggle').setDescription('Включить или выключить автоматизацию')
      .addIntegerOption(o => o.setName('id').setDescription('Номер автоматизации').setMinValue(1).setRequired(true))
      .addBooleanOption(o => o.setName('enabled').setDescription('Включить автоматизацию').setRequired(true))),

  new SlashCommandBuilder()
    .setName('poll').setDescription('Создать опрос с реакциями')
    .addStringOption(o => o.setName('question').setDescription('Вопрос').setMaxLength(250).setRequired(true))
    .addStringOption(o => o.setName('option-1').setDescription('Вариант 1').setMaxLength(100).setRequired(true))
    .addStringOption(o => o.setName('option-2').setDescription('Вариант 2').setMaxLength(100).setRequired(true))
    .addStringOption(o => o.setName('option-3').setDescription('Вариант 3 (необязательно)').setMaxLength(100).setRequired(false))
    .addStringOption(o => o.setName('option-4').setDescription('Вариант 4 (необязательно)').setMaxLength(100).setRequired(false))
    .addStringOption(o => o.setName('option-5').setDescription('Вариант 5 (необязательно)').setMaxLength(100).setRequired(false)),

  new SlashCommandBuilder()
    .setName('suggestion').setDescription('Предложения участников и голосование')
    .addSubcommand(s => s.setName('setup').setDescription('Настроить канал предложений')
      .addChannelOption(o => o.setName('channel').setDescription('Канал; пропусти, чтобы использовать #suggestions').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('submit').setDescription('Отправить предложение на русском и английском')
      .addStringOption(o => o.setName('title-en').setDescription('Название на английском').setMaxLength(100).setRequired(true))
      .addStringOption(o => o.setName('title-ru').setDescription('Заголовок на русском').setMaxLength(100).setRequired(true))
      .addStringOption(o => o.setName('description-en').setDescription('Описание на английском').setMaxLength(1500).setRequired(true))
      .addStringOption(o => o.setName('description-ru').setDescription('Описание на русском').setMaxLength(1500).setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Посмотреть последние предложения')
      .addStringOption(o => o.setName('status').setDescription('Фильтр по статусу').setRequired(false).addChoices(
        { name: 'Pending / Ожидают', value: 'pending' },
        { name: 'Reviewing / Рассматриваются', value: 'reviewing' },
        { name: 'Accepted / Приняты', value: 'accepted' },
        { name: 'Rejected / Отклонены', value: 'rejected' },
        { name: 'Duplicate / Дубликаты', value: 'duplicate' }
      )))
    .addSubcommand(s => s.setName('review').setDescription('Изменить статус предложения')
      .addIntegerOption(o => o.setName('id').setDescription('Номер предложения').setMinValue(1).setRequired(true))
      .addStringOption(o => o.setName('status').setDescription('Решение администрации').setRequired(true).addChoices(
        { name: 'Reviewing / На рассмотрении', value: 'reviewing' },
        { name: 'Accepted / Принято', value: 'accepted' },
        { name: 'Rejected / Отклонено', value: 'rejected' },
        { name: 'Duplicate / Дубликат', value: 'duplicate' }
      ))
      .addStringOption(o => o.setName('note').setDescription('Комментарий администрации').setMaxLength(800).setRequired(false))),

  new SlashCommandBuilder()
    .setName('event').setDescription('Мероприятия и регистрация участников')
    .addSubcommand(s => s.setName('create').setDescription('Создать мероприятие с регистрацией и листом ожидания')
      .addStringOption(o => o.setName('title-en').setDescription('Название на английском').setMaxLength(100).setRequired(true))
      .addStringOption(o => o.setName('title-ru').setDescription('Название мероприятия на русском').setMaxLength(100).setRequired(true))
      .addStringOption(o => o.setName('description-en').setDescription('Описание на английском').setMaxLength(1500).setRequired(true))
      .addStringOption(o => o.setName('description-ru').setDescription('Описание на русском').setMaxLength(1500).setRequired(true))
      .addIntegerOption(o => o.setName('start-in-minutes').setDescription('Начало через минут (1–43200)').setMinValue(1).setMaxValue(43200).setRequired(true))
      .addIntegerOption(o => o.setName('duration-minutes').setDescription('Продолжительность в минутах (5–1440)').setMinValue(5).setMaxValue(1440).setRequired(true))
      .addIntegerOption(o => o.setName('capacity').setDescription('Максимум участников; 0 — без ограничения').setMinValue(0).setMaxValue(5000).setRequired(false))
      .addChannelOption(o => o.setName('channel').setDescription('Канал публикации; по умолчанию текущий').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('list').setDescription('Показать предстоящие мероприятия'))
    .addSubcommand(s => s.setName('view').setDescription('Посмотреть мероприятие и список участников')
      .addIntegerOption(o => o.setName('id').setDescription('Номер мероприятия').setMinValue(1).setRequired(true)))
    .addSubcommand(s => s.setName('cancel').setDescription('Отменить мероприятие')
      .addIntegerOption(o => o.setName('id').setDescription('Номер мероприятия').setMinValue(1).setRequired(true))),

  new SlashCommandBuilder()
    .setName('birthday').setDescription('Управление датой рождения')
    .addSubcommand(s => s.setName('set').setDescription('Сохранить день и месяц рождения')
      .addIntegerOption(o => o.setName('day').setDescription('День месяца').setMinValue(1).setMaxValue(31).setRequired(true))
      .addIntegerOption(o => o.setName('month').setDescription('Месяц (1–12)').setMinValue(1).setMaxValue(12).setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Удалить свою дату рождения'))
    .addSubcommand(s => s.setName('list').setDescription('Показать зарегистрированные дни рождения')),

  new SlashCommandBuilder()
    .setName('reminder').setDescription('Личные напоминания')
    .addSubcommand(s => s.setName('create').setDescription('Создать напоминание')
      .addIntegerOption(o => o.setName('minutes').setDescription('Через сколько минут напомнить (1–525600)').setMinValue(1).setMaxValue(525600).setRequired(true))
      .addStringOption(o => o.setName('message').setDescription('Текст напоминания').setMaxLength(1500).setRequired(true))
      .addChannelOption(o => o.setName('channel').setDescription('Канал для напоминания; пропусти для личного сообщения').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('list').setDescription('Показать свои активные напоминания'))
    .addSubcommand(s => s.setName('cancel').setDescription('Отменить напоминание')
      .addIntegerOption(o => o.setName('id').setDescription('Номер напоминания').setMinValue(1).setRequired(true))),

  new SlashCommandBuilder()
    .setName('giveaway').setDescription('Управление розыгрышами')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('create').setDescription('Создать розыгрыш с кнопкой участия')
      .addIntegerOption(o => o.setName('duration-minutes').setDescription('Длительность в минутах (1–43200)').setMinValue(1).setMaxValue(43200).setRequired(true))
      .addStringOption(o => o.setName('prize').setDescription('Что разыгрываем').setMaxLength(150).setRequired(true))
      .addIntegerOption(o => o.setName('winners').setDescription('Количество победителей (1–10)').setMinValue(1).setMaxValue(10).setRequired(true))
      .addRoleOption(o => o.setName('required-role').setDescription('Обязательная роль для участия').setRequired(false))
      .addIntegerOption(o => o.setName('minimum-level').setDescription('Минимальный уровень участника').setMinValue(0).setMaxValue(1000).setRequired(false))
      .addChannelOption(o => o.setName('channel').setDescription('Канал; пропусти для #giveaways или ранее настроенного канала').addChannelTypes(ChannelType.GuildText).setRequired(false)))
    .addSubcommand(s => s.setName('end').setDescription('Завершить розыгрыш досрочно')
      .addIntegerOption(o => o.setName('id').setDescription('Номер розыгрыша').setMinValue(1).setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Показать активные розыгрыши')),

  new SlashCommandBuilder()
    .setName('security').setDescription('Управление защитой сервера')
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand(s => s.setName('status').setDescription('Показать состояние системы безопасности'))
    .addSubcommand(s => s.setName('raid').setDescription('Настроить защиту от массовых вступлений')
      .addBooleanOption(o => o.setName('enabled').setDescription('Включить обнаружение рейдов').setRequired(true))
      .addIntegerOption(o => o.setName('threshold').setDescription('Число вступлений для срабатывания (3–50)').setMinValue(3).setMaxValue(50).setRequired(false))
      .addIntegerOption(o => o.setName('window-seconds').setDescription('Окно обнаружения в секундах (5–60)').setMinValue(5).setMaxValue(60).setRequired(false))
      .addIntegerOption(o => o.setName('cooldown-minutes').setDescription('Длительность режима рейда в минутах (1–120)').setMinValue(1).setMaxValue(120).setRequired(false))
      .addBooleanOption(o => o.setName('auto-lockdown').setDescription('Автоматически блокировать отправку сообщений при срабатывании').setRequired(false)))
    .addSubcommand(s => s.setName('antinuke').setDescription('Настроить защиту от разрушительных действий')
      .addBooleanOption(o => o.setName('enabled').setDescription('Включить мониторинг журнала аудита').setRequired(true))
      .addIntegerOption(o => o.setName('threshold').setDescription('Порог действий (3–20)').setMinValue(3).setMaxValue(20).setRequired(false))
      .addIntegerOption(o => o.setName('window-seconds').setDescription('Окно обнаружения в секундах (5–60)').setMinValue(5).setMaxValue(60).setRequired(false))
      .addBooleanOption(o => o.setName('auto-lockdown').setDescription('Автоматически включать аварийную блокировку').setRequired(false))
      .addBooleanOption(o => o.setName('strip-roles').setDescription('Снимать управленческие роли с подозреваемого (опасное действие)').setRequired(false)))
    .addSubcommand(s => s.setName('quarantine-setup').setDescription('Создать роль и канал карантина')
      .addRoleOption(o => o.setName('role').setDescription('Существующая роль без разрешений (необязательно)').setRequired(false))
      .addRoleOption(o => o.setName('staff-role').setDescription('Роль модераторов, которой будет доступен канал карантина').setRequired(false)))
    .addSubcommand(s => s.setName('quarantine-add').setDescription('Поместить участника в карантин')
      .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
      .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(false)))
    .addSubcommand(s => s.setName('quarantine-remove').setDescription('Снять карантин с участника')
      .addUserOption(o => o.setName('user').setDescription('Участник').setRequired(true))
      .addStringOption(o => o.setName('reason').setDescription('Причина').setMaxLength(400).setRequired(false)))
    .addSubcommand(s => s.setName('trust-add').setDescription('Добавить пользователя в список доверенных')
      .addUserOption(o => o.setName('user').setDescription('Доверенный пользователь').setRequired(true)))
    .addSubcommand(s => s.setName('trust-remove').setDescription('Удалить пользователя из списка доверенных')
      .addUserOption(o => o.setName('user').setDescription('Пользователь').setRequired(true)))
    .addSubcommand(s => s.setName('trust-list').setDescription('Показать список доверенных пользователей'))
    .addSubcommand(s => s.setName('lockdown-on').setDescription('Вручную включить аварийную блокировку')
      .addStringOption(o => o.setName('reason').setDescription('Причина блокировки').setMaxLength(400).setRequired(false)))
    .addSubcommand(s => s.setName('lockdown-off').setDescription('Восстановить права после аварийной блокировки')
      .addStringOption(o => o.setName('reason').setDescription('Причина восстановления').setMaxLength(400).setRequired(false)))
    .addSubcommand(s => s.setName('lockdown-status').setDescription('Показать состояние аварийной блокировки'))
    .addSubcommand(s => s.setName('appeals-channel').setDescription('Настроить канал уведомлений об апелляциях')
      .addChannelOption(o => o.setName('channel').setDescription('Текстовый канал; пропусти, чтобы отключить').addChannelTypes(ChannelType.GuildText).setRequired(false))),

  new SlashCommandBuilder()
    .setName('case').setDescription('История модераторских случаев')
    .addSubcommand(s => s.setName('list').setDescription('Показать последние случаи сервера')
      .addUserOption(o => o.setName('user').setDescription('Фильтр по участнику').setRequired(false)))
    .addSubcommand(s => s.setName('view').setDescription('Посмотреть подробности случая')
      .addIntegerOption(o => o.setName('id').setDescription('Номер случая').setMinValue(1).setRequired(true)))
    .addSubcommand(s => s.setName('close').setDescription('Закрыть случай')
      .addIntegerOption(o => o.setName('id').setDescription('Номер случая').setMinValue(1).setRequired(true))
      .addStringOption(o => o.setName('note').setDescription('Комментарий к закрытию').setMaxLength(500).setRequired(false))),

  new SlashCommandBuilder()
    .setName('appeal').setDescription('Апелляции по предупреждениям, тайм-аутам и карантину')
    .addSubcommand(s => s.setName('submit').setDescription('Подать апелляцию по своему случаю')
      .addIntegerOption(o => o.setName('case-id').setDescription('Номер случая').setMinValue(1).setRequired(true))
      .addStringOption(o => o.setName('message').setDescription('Объясни, почему решение нужно пересмотреть').setMinLength(10).setMaxLength(1500).setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Посмотреть ожидающие апелляции'))
    .addSubcommand(s => s.setName('review').setDescription('Принять решение по апелляции')
      .addIntegerOption(o => o.setName('id').setDescription('Номер апелляции').setMinValue(1).setRequired(true))
      .addStringOption(o => o.setName('decision').setDescription('Решение').setRequired(true).addChoices({ name: 'Accept / Принять', value: 'accepted' }, { name: 'Reject / Отклонить', value: 'rejected' }))
      .addStringOption(o => o.setName('note').setDescription('Комментарий администрации').setMaxLength(500).setRequired(false)))
 ] as const;

// Localize every slash-command, subcommand and option description.
// Replies are still sent in both languages; this only changes the command menu labels.
const englishDescriptionByRussian: Record<string, string> = {
  'Проверить, отвечает ли бот': 'Check whether the bot is responding',
  'Показать основные команды бота': 'Show the main bot commands',
  'Выдать предупреждение участнику': 'Issue a warning to a member',
  'Кому выдать предупреждение': 'Member to warn',
  'Причина': 'Reason',
  'Посмотреть активные предупреждения участника': 'View a member’s active warnings',
  'Участник': 'Member',
  'Снять все предупреждения участника': 'Clear all warnings from a member',
  'Выдать тайм-аут участнику': 'Time out a member',
  'Длительность в минутах (1–40320)': 'Duration in minutes (1–40320)',
  'Исключить участника с сервера': 'Kick a member from the server',
  'Заблокировать участника на сервере': 'Ban a member from the server',
  'Удалить несколько последних сообщений': 'Delete recent messages from this channel',
  'Количество (1–100)': 'Number of messages (1–100)',
  'Управление списком запрещённых слов': 'Manage the blocked words list',
  'Добавить слово': 'Add a word or phrase',
  'Слово или фраза': 'Word or phrase',
  'Удалить слово': 'Remove a word or phrase',
  'Показать список запрещённых слов': 'Show blocked words',
  'Настроить модули бота': 'Configure bot modules',
  'Канал журнала действий': 'Audit log channel',
  'Существующий канал; не указывай, чтобы бот создал его сам': 'Select an existing channel, or leave empty to create one',
  'Опубликовать двуязычную панель сервера RU / EN': 'Publish the bilingual server guide (RU / EN)',
  'Канал для панели; пропусти, чтобы создать #server-guide': 'Guide channel; leave empty to create #server-guide',
  'Канал и текст приветствия': 'Configure the welcome channel and message',
  'Существующий канал; пропусти, чтобы создать автоматически': 'Select an existing channel, or leave empty for automatic creation',
  'Текст; переменные: {user}, {server}, {count}': 'Message template. Variables: {user}, {server}, {count}',
  'Канал и текст прощания': 'Configure the goodbye channel and message',
  'Канал поздравлений и часовой пояс': 'Birthday announcement channel and time zone',
  'Канал; пропусти, чтобы создать #birthdays': 'Birthday channel; leave empty to create #birthdays',
  'Часовой пояс IANA, например Europe/Bucharest или Europe/Moscow': 'IANA time zone, for example Europe/Bucharest or Europe/Moscow',
  'Косметическая роль; пропусти для автосоздания': 'Cosmetic role; leave empty to create one automatically',
  'Роль, выдаваемая новичкам': 'Role assigned to new members',
  'Стартовая роль': 'Starter role',
  'Настроить проверку участников через реакцию': 'Configure reaction-based member verification',
  'Канал проверки; пропусти, чтобы создать #verification': 'Verification channel; leave empty to create #verification',
  'Включить фильтры и блокировку ссылок': 'Configure filters and link blocking',
  'Включить модерацию': 'Enable automoderation',
  'Удалять обычные ссылки': 'Delete regular links',
  'Канал отслеживания приглашений': 'Invite tracking log channel',
  'Существующий канал; пропусти, чтобы создать #invite-log': 'Select a channel, or leave empty to create #invite-log',
  'Настроить доску лучших сообщений': 'Configure the starboard',
  'Минимум ⭐ (1–50)': 'Minimum star reactions (1–50)',
  'Существующий канал; пропусти, чтобы создать #starboard': 'Select a channel, or leave empty to create #starboard',
  'Настроить категорию и роль поддержки': 'Configure the ticket category and support role',
  'Категория тикетов; пропусти, чтобы создать её': 'Ticket category; leave empty to create one',
  'Канал логов; пропусти, чтобы создать приватный #ticket-logs': 'Log channel; leave empty to create a private #ticket-logs channel',
  'Роль поддержки (необязательно)': 'Support team role (optional)',
  'Настроить лобби временных голосовых каналов': 'Configure the temporary voice-channel lobby',
  'Голосовое лобби; пропусти, чтобы создать его': 'Voice lobby; leave empty to create one',
  'Категория; пропусти, чтобы создать её': 'Category; leave empty to create one',
  'Создать сообщение для открытия тикетов': 'Publish the support ticket panel',
  'Существующий канал; пропусти, чтобы создать #support': 'Select a channel, or leave empty to create #support',
  'Создать кнопку самостоятельного получения роли': 'Create a self-service role button',
  'Выдаваемая роль': 'Role to assign',
  'Название кнопки': 'Button label',
  'Эмодзи (необязательно)': 'Emoji (optional)',
  'Посмотреть уровень и опыт': 'View a member’s level and experience',
  'Участник (по умолчанию ты)': 'Member (defaults to you)',
  'Топ участников по опыту': 'Experience leaderboard',
  'Посмотреть баланс монет': 'View a member’s coin balance',
  'Получить ежедневный бонус монет': 'Claim the daily coin bonus',
  'Заработать монеты (перезарядка 1 час)': 'Earn coins (one-hour cooldown)',
  'Перевести монеты другому участнику': 'Transfer coins to another member',
  'Получатель': 'Recipient',
  'Количество монет': 'Number of coins',
  'Топ участников по количеству монет': 'Coin leaderboard',
  'Посмотреть магазин ролей': 'View the role shop',
  'Добавить роль в магазин': 'Add a role to the shop',
  'Роль для продажи': 'Role to sell',
  'Цена в монетах': 'Price in coins',
  'Описание товара': 'Item description',
  'Удалить роль из магазина': 'Remove a role from the shop',
  'Роль': 'Role',
  'Управление балансами участников': 'Manage member coin balances',
  'Начислить монеты': 'Add coins to a member’s balance',
  'Списать монеты': 'Remove coins from a member’s balance',
  'Установить точный баланс': 'Set an exact coin balance',
  'Новый баланс': 'New balance',
  'Купить роль из магазина': 'Purchase a role from the shop',
  'Роль, которую хочешь купить': 'Role you want to purchase',
  'Посмотреть достижения': 'View member achievements',
  'Создать опрос с реакциями': 'Create a reaction-based poll',
  'Вопрос': 'Poll question',
  'Вариант 1': 'Option 1',
  'Вариант 2': 'Option 2',
  'Вариант 3 (необязательно)': 'Option 3 (optional)',
  'Вариант 4 (необязательно)': 'Option 4 (optional)',
  'Вариант 5 (необязательно)': 'Option 5 (optional)',
  'Управление датой рождения': 'Manage your birthday date',
  'Сохранить день и месяц рождения': 'Save your birthday (day and month)',
  'День месяца': 'Day of the month',
  'Месяц (1–12)': 'Month (1–12)',
  'Удалить свою дату рождения': 'Remove your birthday date',
  'Показать зарегистрированные дни рождения': 'Show registered birthdays',
  'Личные напоминания': 'Personal reminders',
  'Создать напоминание': 'Create a reminder',
  'Через сколько минут напомнить (1–525600)': 'Minutes until reminder (1–525600)',
  'Текст напоминания': 'Reminder message',
  'Канал для напоминания; пропусти для личного сообщения': 'Reminder channel; leave empty to receive a direct message',
  'Показать свои активные напоминания': 'Show your active reminders',
  'Отменить напоминание': 'Cancel a reminder',
  'Номер напоминания': 'Reminder ID',
  'Управление розыгрышами': 'Manage giveaways',
  'Создать розыгрыш с кнопкой участия': 'Create a giveaway with an entry button',
  'Длительность в минутах (1–43200)': 'Duration in minutes (1–43200)',
  'Что разыгрываем': 'Giveaway prize',
  'Количество победителей (1–10)': 'Number of winners (1–10)',
  'Обязательная роль для участия': 'Required role to enter',
  'Минимальный уровень участника': 'Minimum member level',
  'Канал; пропусти для #giveaways или ранее настроенного канала': 'Channel; leave empty to use the saved channel or create #giveaways',
  'Завершить розыгрыш досрочно': 'End a giveaway early',
  'Номер розыгрыша': 'Giveaway ID',
  'Показать активные розыгрыши': 'Show active giveaways',
  'Создать и отправить Embed-сообщение': 'Create and send an embed message',
  'Собрать и опубликовать Embed-карточку': 'Build and publish an embed card',
  'Заголовок на английском': 'English title',
  'Заголовок на русском': 'Russian title',
  'Описание на английском; поддерживается Markdown': 'English description; Markdown is supported',
  'Описание на русском; поддерживается Markdown': 'Russian description; Markdown is supported',
  'Канал публикации; по умолчанию текущий': 'Destination channel; defaults to the current channel',
  'Цвет боковой полосы': 'Embed accent color',
  'Подпись на английском (необязательно)': 'English footer (optional)',
  'Подпись на русском (необязательно)': 'Russian footer (optional)',
  'HTTPS-ссылка на большое изображение': 'HTTPS URL for the main image',
  'HTTPS-ссылка на маленькое изображение справа': 'HTTPS URL for the thumbnail image',
  'Конструктор автоматизаций сервера': 'Server automation builder',
  'Ответить на ключевую фразу при совпадении условий': 'Respond to a keyword when its conditions match',
  'Фраза, которую ищет бот в сообщении': 'Phrase the bot should look for in a message',
  'Куда отправить ответ': 'Channel where the response will be sent',
  'Ответ на английском; доступны переменные': 'English response; variables are supported',
  'Ответ на русском; доступны переменные': 'Russian response; variables are supported',
  'Условие: искать фразу только в этом канале': 'Condition: only match messages in this channel',
  'Условие: роль, которая должна быть у автора': 'Condition: role the message author must have',
  'Отправить сообщение при входе нового участника': 'Send a message when a new member joins',
  'Куда отправить сообщение': 'Channel where the message will be sent',
  'Сообщение на английском; доступны переменные': 'English message; variables are supported',
  'Сообщение на русском; доступны переменные': 'Russian message; variables are supported',
  'Отправить сообщение при выходе участника': 'Send a message when a member leaves',
  'Показать автоматизации сервера': 'List server automations',
  'Удалить автоматизацию': 'Delete an automation',
  'Номер автоматизации': 'Automation ID',
  'Включить или выключить автоматизацию': 'Enable or disable an automation',
  'Включить автоматизацию': 'Enable automation',
  'Статистика сервера и счётчики каналов': 'Server statistics and channel counters',
  'Создать или настроить счётчик сервера': 'Create or configure a server counter',
  'Что отображать в счётчике': 'What the counter should display',
  'Существующий голосовой канал; пропусти для автосоздания': 'Existing voice channel; leave empty to create one automatically',
  'Удалить счётчик сервера': 'Remove a server counter',
  'Какой счётчик удалить': 'Choose the counter to remove',
  'Показать настроенные счётчики': 'List configured counters',
  'Расширенные настройки системы уровней': 'Advanced level system settings',
  'Установить роль за достижение уровня': 'Set a role reward for reaching a level',
  'Уровень для выдачи роли (1–1000)': 'Level required to receive the role (1–1000)',
  'Роль, которую получит участник': 'Role members will receive',
  'Удалить роль за достижение уровня': 'Remove a level role reward',
  'Уровень, правило которого удалить': 'Level reward rule to remove',
  'Показать роли за уровни': 'List level role rewards',
  'Управление защитой сервера': 'Manage server security',
  'Показать состояние системы безопасности': 'Show the security system status',
  'Настроить защиту от массовых вступлений': 'Configure protection against join raids',
  'Включить обнаружение рейдов': 'Enable raid detection',
  'Число вступлений для срабатывания (3–50)': 'Join threshold (3–50)',
  'Окно обнаружения в секундах (5–60)': 'Detection window in seconds (5–60)',
  'Длительность режима рейда в минутах (1–120)': 'Raid mode duration in minutes (1–120)',
  'Автоматически блокировать отправку сообщений при срабатывании': 'Automatically lock text channels when triggered',
  'Настроить защиту от разрушительных действий': 'Configure protection against destructive actions',
  'Включить мониторинг журнала аудита': 'Enable audit-log monitoring',
  'Порог действий (3–20)': 'Action threshold (3–20)',
  'Автоматически включать аварийную блокировку': 'Automatically enable emergency lockdown',
  'Снимать управленческие роли с подозреваемого (опасное действие)': 'Remove management roles from the suspected actor (dangerous action)',
  'Создать роль и канал карантина': 'Create the quarantine role and channel',
  'Существующая роль без разрешений (необязательно)': 'Existing role with no permissions (optional)',
  'Роль модераторов, которой будет доступен канал карантина': 'Moderator role that can access the quarantine channel',
  'Поместить участника в карантин': 'Place a member in quarantine',
  'Снять карантин с участника': 'Release a member from quarantine',
  'Добавить пользователя в список доверенных': 'Add a user to the trusted list',
  'Доверенный пользователь': 'Trusted user',
  'Удалить пользователя из списка доверенных': 'Remove a user from the trusted list',
  'Показать список доверенных пользователей': 'Show trusted users',
  'Вручную включить аварийную блокировку': 'Manually enable emergency lockdown',
  'Восстановить права после аварийной блокировки': 'Restore permissions after emergency lockdown',
  'Показать состояние аварийной блокировки': 'Show the emergency lockdown status',
  'Пользователь': 'User',
  'Причина блокировки': 'Lockdown reason',
  'Причина восстановления': 'Unlock reason',
  'Настроить канал уведомлений об апелляциях': 'Configure the appeal notification channel',
  'Текстовый канал; пропусти, чтобы отключить': 'Text channel; leave empty to disable',
  'История модераторских случаев': 'Moderation case history',
  'Показать последние случаи сервера': 'Show recent server cases',
  'Фильтр по участнику': 'Filter by member',
  'Посмотреть подробности случая': 'View case details',
  'Номер случая': 'Case ID',
  'Закрыть случай': 'Close a case',
  'Комментарий к закрытию': 'Closure note',
  'Апелляции по предупреждениям, тайм-аутам и карантину': 'Appeals for warnings, timeouts and quarantine',
  'Подать апелляцию по своему случаю': 'Submit an appeal for your case',
  'Объясни, почему решение нужно пересмотреть': 'Explain why the action should be reviewed',
  'Посмотреть ожидающие апелляции': 'List pending appeals',
  'Принять решение по апелляции': 'Review an appeal',
  'Номер апелляции': 'Appeal ID',
  'Решение': 'Decision',
  'Предложения участников и голосование': 'Member suggestions and voting',
  'Настроить канал предложений': 'Configure the suggestions channel',
  'Канал; пропусти, чтобы использовать #suggestions': 'Channel; leave empty to use or create #suggestions',
  'Отправить предложение на русском и английском': 'Submit a suggestion in English and Russian',
  'Title in English': 'Title in English',
  'Description in English': 'Description in English',
  'Описание на русском': 'Description in Russian',
  'Посмотреть последние предложения': 'View recent suggestions',
  'Фильтр по статусу': 'Filter by status',
  'Изменить статус предложения': 'Change a suggestion status',
  'Номер предложения': 'Suggestion ID',
  'Решение администрации': 'Staff decision',
  'Комментарий администрации': 'Staff note',
  'Название на английском': 'Title in English',
  'Описание на английском': 'Description in English',
  'Мероприятия и регистрация участников': 'Community events and RSVP',
  'Создать мероприятие с регистрацией и листом ожидания': 'Create an event with RSVP and a waitlist',
  'Название мероприятия на русском': 'Event title in Russian',
  'Начало через минут (1–43200)': 'Starts in minutes (1–43200)',
  'Продолжительность в минутах (5–1440)': 'Duration in minutes (5–1440)',
  'Максимум участников; 0 — без ограничения': 'Maximum attendees; 0 means unlimited',
  'Показать предстоящие мероприятия': 'List upcoming events',
  'Посмотреть мероприятие и список участников': 'View an event and its attendee list',
  'Номер мероприятия': 'Event ID',
  'Отменить мероприятие': 'Cancel an event'
};

function localizeCommandBuilder(builder: {
  name: string;
  description: string;
  options?: unknown[];
  setDescriptionLocalization: (locale: 'en-US' | 'ru', value: string) => unknown;
} & Record<string, unknown>): void {
  const englishDescription = englishDescriptionByRussian[builder.description];
  if (englishDescription) {
    builder.setDescriptionLocalization('en-US', englishDescription);
    builder.setDescriptionLocalization('ru', builder.description);
  }

  const options = (builder.options ?? []) as Array<{
    name: string;
    description: string;
    options?: unknown[];
    setDescriptionLocalization: (locale: 'en-US' | 'ru', value: string) => unknown;
  } & Record<string, unknown>>;
  for (const option of options) localizeCommandBuilder(option);
}

for (const command of commandData) {
  localizeCommandBuilder(command as unknown as Parameters<typeof localizeCommandBuilder>[0]);
}

const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

function isTextChannel(channel: unknown): channel is GuildTextBasedChannel {
  return Boolean(channel && typeof channel === 'object' && 'send' in channel && typeof (channel as { send?: unknown }).send === 'function');
}

/** Resolve the selected channel through the guild manager so handlers always receive full discord.js channel objects. */
async function getGuildChannelOption(guild: Guild, interaction: ChatInputCommandInteraction, name: string): Promise<GuildBasedChannel | null> {
  const selected = interaction.options.getChannel(name) as unknown as { id: string } | null;
  if (!selected) return null;
  const channel = await guild.channels.fetch(selected.id).catch(() => null);
  if (!channel) throw new Error('Не удалось получить выбранный канал. Проверь, что он существует и доступен боту.');
  return channel;
}

async function fetchSelectedRole(guild: Guild, selected: { id: string } | null): Promise<Role | null> {
  if (!selected) return null;
  return guild.roles.fetch(selected.id).catch(() => null);
}

function isGuildTextChannel(channel: GuildBasedChannel | null): channel is TextChannel {
  return channel?.type === ChannelType.GuildText;
}

function isCategoryChannel(channel: GuildBasedChannel | null): channel is CategoryChannel {
  return channel?.type === ChannelType.GuildCategory;
}

function isVoiceChannel(channel: GuildBasedChannel | null): channel is VoiceChannel {
  return channel?.type === ChannelType.GuildVoice;
}

async function getSavedChannel<T extends GuildBasedChannel>(
  guild: Guild,
  channelId: string | null,
  predicate: (channel: GuildBasedChannel | null) => channel is T
): Promise<T | null> {
  if (!channelId) return null;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  return predicate(channel as GuildBasedChannel | null) ? channel as T : null;
}

async function getPrivateChannelOverwrites(guild: Guild, staffRoleId?: string | null): Promise<OverwriteResolvable[]> {
  const botMember = await guild.members.fetchMe();
  await guild.roles.fetch();
  const overwrites: OverwriteResolvable[] = [
    { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: botMember.id, allow: CHANNEL_BOT_PERMISSIONS }
  ];
  const roleIds = new Set<string>();
  if (staffRoleId) roleIds.add(staffRoleId);
  for (const role of guild.roles.cache.values()) {
    if (role.id !== guild.id && !role.managed && role.permissions.any(MODERATOR_ROLE_PERMISSIONS)) {
      roleIds.add(role.id);
    }
  }
  for (const roleId of roleIds) {
    if (guild.roles.cache.has(roleId)) {
      overwrites.push({
        id: roleId,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.AttachFiles
        ]
      });
    }
  }
  return overwrites;
}

async function ensureManageChannels(guild: Guild): Promise<void> {
  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Для автоматического создания каналов дай боту право Manage Channels.');
  }
}

async function resolveTextChannel(
  guild: Guild,
  selected: GuildBasedChannel | null,
  savedId: string | null,
  defaultName: string,
  visibility: 'public' | 'private' = 'public',
  staffRoleId?: string | null
): Promise<{ channel: TextChannel; created: boolean }> {
  if (selected) {
    if (!isGuildTextChannel(selected)) throw new Error('Выбран неподходящий тип канала. Нужен обычный текстовый канал.');
    return { channel: selected, created: false };
  }
  const saved = await getSavedChannel(guild, savedId, isGuildTextChannel);
  if (saved) return { channel: saved, created: false };

  await ensureManageChannels(guild);
  const options = visibility === 'private'
    ? { permissionOverwrites: await getPrivateChannelOverwrites(guild, staffRoleId) }
    : {};
  const channel = await guild.channels.create({
    name: defaultName,
    type: ChannelType.GuildText,
    ...options,
    reason: `Автоматическое создание канала для модуля Community Bot: ${defaultName}`
  });
  return { channel, created: true };
}

async function resolveCategoryChannel(
  guild: Guild,
  selected: GuildBasedChannel | null,
  savedId: string | null,
  defaultName: string,
  visibility: 'public' | 'private' = 'public',
  staffRoleId?: string | null
): Promise<{ channel: CategoryChannel; created: boolean }> {
  if (selected) {
    if (!isCategoryChannel(selected)) throw new Error('Выбрана неподходящая категория.');
    return { channel: selected, created: false };
  }
  const saved = await getSavedChannel(guild, savedId, isCategoryChannel);
  if (saved) return { channel: saved, created: false };

  await ensureManageChannels(guild);
  const options = visibility === 'private'
    ? { permissionOverwrites: await getPrivateChannelOverwrites(guild, staffRoleId) }
    : {};
  const channel = await guild.channels.create({
    name: defaultName,
    type: ChannelType.GuildCategory,
    ...options,
    reason: `Автоматическое создание категории Community Bot: ${defaultName}`
  });
  return { channel, created: true };
}

async function resolveVoiceChannel(
  guild: Guild,
  selected: GuildBasedChannel | null,
  savedId: string | null,
  defaultName: string,
  parentId: string | null
): Promise<{ channel: VoiceChannel; created: boolean }> {
  if (selected) {
    if (!isVoiceChannel(selected)) throw new Error('Выбрано неподходящее голосовое лобби.');
    return { channel: selected, created: false };
  }
  const saved = await getSavedChannel(guild, savedId, isVoiceChannel);
  if (saved) return { channel: saved, created: false };

  await ensureManageChannels(guild);
  const channel = await guild.channels.create({
    name: defaultName,
    type: ChannelType.GuildVoice,
    parent: parentId ?? undefined,
    reason: `Автоматическое создание голосового лобби Community Bot: ${defaultName}`
  });
  return { channel, created: true };
}

export async function handleCommand(interaction: ChatInputCommandInteraction, client: Client): Promise<void> {
  if (!interaction.guild) {
    await interaction.reply({ content: bilingual('This command can only be used in a server.', 'Эта команда работает только на сервере.'), flags: MessageFlags.Ephemeral });
    return;
  }
  const guild = interaction.guild;
  switch (interaction.commandName) {
    case 'security': {
      if (!interaction.memberPermissions?.has(ADMIN) && interaction.user.id !== guild.ownerId) {
        await interaction.reply({ content: bilingual('Administrator permission is required for security settings.', 'Для настройки безопасности нужны права администратора.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const sub = interaction.options.getSubcommand();
      const settings = getSecuritySettings(guild.id);

      if (sub === 'status' || sub === 'lockdown-status') {
        const current = getSecuritySettings(guild.id);
        const raidUntil = current.raid_until && current.raid_until > Date.now() ? `<t:${Math.floor(current.raid_until / 1000)}:R>` : bilingual('inactive', 'не активен');
        const embed = new EmbedBuilder()
          .setColor(current.lockdown_active ? COLORS.danger : COLORS.community)
          .setTitle(bilingualTitle('Server security status', 'Состояние безопасности сервера'))
          .addFields(
            { name: bilingualTitle('Raid guard', 'Защита от рейдов'), value: `${current.raid_enabled ? '✅' : '⛔'} ${current.raid_enabled ? bilingual('Enabled', 'Включена') : bilingual('Disabled', 'Выключена')}\n${bilingual('Threshold', 'Порог')}: ${current.raid_threshold} / ${current.raid_window_seconds}s\n${bilingual('Raid mode', 'Режим рейда')}: ${raidUntil}`, inline: true },
            { name: bilingualTitle('Anti-Nuke', 'Anti-Nuke'), value: `${current.antinuke_enabled ? '✅' : '⛔'} ${current.antinuke_enabled ? bilingual('Enabled', 'Включена') : bilingual('Disabled', 'Выключена')}\n${bilingual('Threshold', 'Порог')}: ${current.antinuke_threshold} / ${current.antinuke_window_seconds}s\n${bilingual('Auto-lockdown', 'Автоблокировка')}: ${current.antinuke_auto_lockdown ? 'ON' : 'OFF'}`, inline: true },
            { name: bilingualTitle('Quarantine', 'Карантин'), value: current.quarantine_role_id ? `<@&${current.quarantine_role_id}>\n<#${current.quarantine_channel_id ?? ''}>` : bilingual('Not configured', 'Не настроен'), inline: true },
            { name: bilingualTitle('Emergency lockdown', 'Аварийная блокировка'), value: current.lockdown_active ? `🔒 ${bilingual('ACTIVE', 'АКТИВНА')}` : `🔓 ${bilingual('Inactive', 'Не активна')}`, inline: true }
          )
          .setTimestamp();
        await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'raid') {
        const enabled = interaction.options.getBoolean('enabled', true);
        if (enabled && (!settings.quarantine_role_id || !settings.quarantine_channel_id)) {
          throw new Error('Сначала настрой карантин командой /security quarantine-setup. / Configure quarantine first with /security quarantine-setup.');
        }
        const threshold = interaction.options.getInteger('threshold');
        const windowSeconds = interaction.options.getInteger('window-seconds');
        const cooldownMinutes = interaction.options.getInteger('cooldown-minutes');
        const autoLockdown = interaction.options.getBoolean('auto-lockdown');
        const patch: Parameters<typeof updateSecuritySettings>[1] = { raid_enabled: enabled ? 1 : 0 };
        if (!enabled) patch.raid_until = null;
        if (threshold !== null) patch.raid_threshold = threshold;
        if (windowSeconds !== null) patch.raid_window_seconds = windowSeconds;
        if (cooldownMinutes !== null) patch.raid_cooldown_minutes = cooldownMinutes;
        if (autoLockdown !== null) patch.raid_auto_lockdown = autoLockdown ? 1 : 0;
        updateSecuritySettings(guild.id, patch);
        await interaction.reply({ content: bilingual(`Raid protection ${enabled ? 'enabled' : 'disabled'}. Threshold: ${threshold ?? settings.raid_threshold} joins in ${windowSeconds ?? settings.raid_window_seconds} seconds.`, `Защита от рейдов ${enabled ? 'включена' : 'выключена'}. Порог: ${threshold ?? settings.raid_threshold} входов за ${windowSeconds ?? settings.raid_window_seconds} секунд.`), flags: MessageFlags.Ephemeral });
        await logToGuild(guild, bilingualTitle('Raid guard settings changed', 'Изменены настройки защиты от рейдов'), `${interaction.user} · ${JSON.stringify(patch)}`, COLORS.information);
        return;
      }

      if (sub === 'antinuke') {
        const enabled = interaction.options.getBoolean('enabled', true);
        if (enabled) {
          const botMember = await guild.members.fetchMe();
          if (!botMember.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) {
            throw new Error('Боту нужно право View Audit Log для Anti-Nuke. / The bot needs View Audit Log for Anti-Nuke.');
          }
        }
        const threshold = interaction.options.getInteger('threshold');
        const windowSeconds = interaction.options.getInteger('window-seconds');
        const autoLockdown = interaction.options.getBoolean('auto-lockdown');
        const stripRoles = interaction.options.getBoolean('strip-roles');
        const patch: Parameters<typeof updateSecuritySettings>[1] = { antinuke_enabled: enabled ? 1 : 0 };
        if (threshold !== null) patch.antinuke_threshold = threshold;
        if (windowSeconds !== null) patch.antinuke_window_seconds = windowSeconds;
        if (autoLockdown !== null) patch.antinuke_auto_lockdown = autoLockdown ? 1 : 0;
        if (stripRoles !== null) patch.antinuke_auto_strip_roles = stripRoles ? 1 : 0;
        updateSecuritySettings(guild.id, patch);
        await interaction.reply({ content: bilingual(`Anti-Nuke ${enabled ? 'enabled' : 'disabled'}. Threshold: ${threshold ?? settings.antinuke_threshold} actions in ${windowSeconds ?? settings.antinuke_window_seconds} seconds.`, `Anti-Nuke ${enabled ? 'включён' : 'выключен'}. Порог: ${threshold ?? settings.antinuke_threshold} действий за ${windowSeconds ?? settings.antinuke_window_seconds} секунд.`), flags: MessageFlags.Ephemeral });
        await logToGuild(guild, bilingualTitle('Anti-Nuke settings changed', 'Изменены настройки Anti-Nuke'), `${interaction.user} · ${JSON.stringify(patch)}`, COLORS.information);
        return;
      }

      if (sub === 'quarantine-setup') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const selectedRole = interaction.options.getRole('role');
        const selectedStaffRole = interaction.options.getRole('staff-role');
        const result = await setupQuarantine(guild, selectedRole?.id ?? null, selectedStaffRole?.id ?? null);
        await interaction.editReply({ content: bilingual(`Quarantine configured. Role: <@&${result.roleId}>. Channel: <#${result.channelId}>. Staff access: ${result.staffRoleId ? `<@&${result.staffRoleId}>` : 'Administrators only'}. Protected channels: ${result.protectedChannels}.`, `Карантин настроен. Роль: <@&${result.roleId}>. Канал: <#${result.channelId}>. Доступ персонала: ${result.staffRoleId ? `<@&${result.staffRoleId}>` : 'только администраторы'}. Защищено каналов: ${result.protectedChannels}.`) });
        return;
      }

      if (sub === 'quarantine-add' || sub === 'quarantine-remove') {
        const user = interaction.options.getUser('user', true);
        const reason = interaction.options.getString('reason') ?? (sub === 'quarantine-add' ? 'Manual staff quarantine' : 'Manual quarantine release');
        const member = await guild.members.fetch(user.id).catch(() => null);
        if (!member) throw new Error('Участник не найден на сервере. / Member is not on this server.');
        if (sub === 'quarantine-add') {
          const changed = await quarantineMember(member, interaction.user.id, reason);
          if (!changed) throw new Error('Карантин не применён. Проверь настройку роли, иерархию и статус участника. / Quarantine was not applied. Check the role setup, hierarchy and member status.');
        } else {
          const changed = await releaseQuarantinedMember(member, interaction.user.id, reason);
          if (!changed) throw new Error('У участника нет роли карантина. / This member is not quarantined.');
        }
        await interaction.reply({ content: sub === 'quarantine-add'
          ? bilingual(`${user} was placed in quarantine.`, `${user} помещён в карантин.`)
          : bilingual(`${user} was released from quarantine.`, `${user} выведен из карантина.`), flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'trust-add' || sub === 'trust-remove') {
        const user = interaction.options.getUser('user', true);
        if (user.bot || user.id === guild.ownerId || user.id === client.user?.id) throw new Error('Нельзя добавлять ботов или владельца в список доверенных через эту команду. / Bots, the owner and the bot itself cannot be added here.');
        if (sub === 'trust-add' && !await guild.members.fetch(user.id).catch(() => null)) {
          throw new Error('Доверенный пользователь должен состоять на сервере. / A trusted user must be a current server member.');
        }
        const changed = sub === 'trust-add'
          ? addTrustedSecurityUser(guild.id, user.id, interaction.user.id)
          : removeTrustedSecurityUser(guild.id, user.id);
        await interaction.reply({ content: changed
          ? (sub === 'trust-add' ? bilingual(`${user} added to the trusted list.`, `${user} добавлен в список доверенных.`) : bilingual(`${user} removed from the trusted list.`, `${user} удалён из списка доверенных.`))
          : bilingual('The trusted list was not changed.', 'Список доверенных не изменился.'), flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'trust-list') {
        const users = listTrustedSecurityUsers(guild.id);
        const text = users.length ? users.slice(0, 40).map(row => `• <@${row.user_id}> — <t:${Math.floor(row.added_at / 1000)}:R>`).join('\n') : bilingual('The trusted list is empty.', 'Список доверенных пуст.');
        await interaction.reply({ content: `${bilingualTitle('Trusted users', 'Доверенные пользователи')}\n${text}`.slice(0, 1900), flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'lockdown-on') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const reason = interaction.options.getString('reason') ?? 'Manual emergency lockdown';
        const count = await enableGuildLockdown(guild, interaction.user.id, reason);
        await interaction.editReply({ content: bilingual(`Emergency lockdown enabled. ${count} text channel(s) locked. Use /security lockdown-off to restore the previous channel permissions.`, `Аварийная блокировка включена. Закрыто текстовых каналов: ${count}. Используй /security lockdown-off для восстановления прежних прав каналов.`) });
        return;
      }

      if (sub === 'lockdown-off') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const reason = interaction.options.getString('reason') ?? 'Manual lockdown recovery';
        const result = await disableGuildLockdown(guild, interaction.user.id, reason);
        await interaction.editReply({ content: bilingual(`Restored ${result.restored} channel(s). Remaining failures: ${result.failed}.`, `Восстановлено каналов: ${result.restored}. Осталось ошибок: ${result.failed}.`) });
        return;
      }

      if (sub === 'appeals-channel') {
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        if (selected && !isTextChannel(selected)) throw new Error('Нужен обычный текстовый канал. / A regular text channel is required.');
        updateSecuritySettings(guild.id, { appeals_channel_id: selected?.id ?? null });
        await interaction.reply({ content: selected ? bilingual(`Appeal notifications will be posted in ${selected}.`, `Уведомления об апелляциях будут публиковаться в ${selected}.`) : bilingual('Appeal channel notifications disabled.', 'Уведомления об апелляциях отключены.'), flags: MessageFlags.Ephemeral });
        return;
      }
      return;
    }

    case 'case': {
      const sub = interaction.options.getSubcommand();
      const isStaff = Boolean(interaction.memberPermissions?.has(MOD) || interaction.memberPermissions?.has(ADMIN) || interaction.user.id === guild.ownerId);
      if (sub === 'list') {
        const requestedUser = interaction.options.getUser('user');
        if (!isStaff && requestedUser?.id !== interaction.user.id) {
          await interaction.reply({ content: bilingual('You can only view your own cases.', 'Ты можешь просматривать только собственные случаи.'), flags: MessageFlags.Ephemeral });
          return;
        }
        const cases = listSecurityCases(guild.id, requestedUser?.id ?? (isStaff ? null : interaction.user.id), 15);
        const content = cases.length ? cases.map(row => `**#${row.id} · ${row.action} · ${row.status}** · ${row.target_id ? `<@${row.target_id}>` : bilingual('server event', 'событие сервера')}\n${row.reason.slice(0, 220)}`).join('\n\n') : bilingual('No cases found.', 'Случаев не найдено.');
        await interaction.reply({ content: `${bilingualTitle('Moderation cases', 'Модераторские случаи')}\n${content}`.slice(0, 1950), flags: MessageFlags.Ephemeral });
        return;
      }
      const id = interaction.options.getInteger('id', true);
      const record = getSecurityCase(guild.id, id);
      if (!record) throw new Error('Случай не найден. / Case not found.');
      if (!isStaff && record.target_id !== interaction.user.id) {
        await interaction.reply({ content: bilingual('You can only view your own case.', 'Ты можешь просматривать только собственный случай.'), flags: MessageFlags.Ephemeral });
        return;
      }
      if (sub === 'view') {
        const details = record.details_json ? `\n${bilingual('Details', 'Подробности')}: ${record.details_json.slice(0, 600)}` : '';
        await interaction.reply({ content: `**Case #${record.id} · ${record.action} · ${record.status}**\n${bilingual('Target', 'Участник')}: ${record.target_id ? `<@${record.target_id}>` : '—'}\n${bilingual('Actor', 'Инициатор')}: <@${record.actor_id}>\n${bilingual('Reason', 'Причина')}: ${record.reason}\n${bilingual('Created', 'Создан')}: <t:${Math.floor(record.created_at / 1000)}:F>${details}`, flags: MessageFlags.Ephemeral });
      } else if (sub === 'close') {
        if (!isStaff) throw new Error('Закрывать случаи могут только модераторы. / Only moderators can close cases.');
        const note = interaction.options.getString('note') ?? 'Closed by staff';
        const changed = closeSecurityCase(guild.id, id, interaction.user.id, note);
        if (!changed) throw new Error('Случай уже закрыт или не найден. / Case is already closed or not found.');
        await interaction.reply({ content: bilingual(`Case #${id} closed.`, `Случай #${id} закрыт.`), flags: MessageFlags.Ephemeral });
      }
      return;
    }

    case 'appeal': {
      const sub = interaction.options.getSubcommand();
      const isStaff = Boolean(interaction.memberPermissions?.has(MOD) || interaction.memberPermissions?.has(ADMIN) || interaction.user.id === guild.ownerId);
      if (sub === 'submit') {
        const caseId = interaction.options.getInteger('case-id', true);
        const message = interaction.options.getString('message', true).trim();
        const moderationCase = getSecurityCase(guild.id, caseId);
        if (!moderationCase || moderationCase.target_id !== interaction.user.id || moderationCase.status !== 'open') {
          throw new Error('Можно обжаловать только собственный открытый случай. / You can only appeal your own open case.');
        }
        if (!['warn', 'timeout', 'quarantine', 'raid_quarantine'].includes(moderationCase.action)) {
          throw new Error('Для этой категории пока нельзя подать апелляцию через Discord. / Appeals are not available for this case type through Discord yet.');
        }
        const appealId = createSecurityAppeal(guild.id, caseId, interaction.user.id, message);
        if (!appealId) throw new Error('Апелляция по этому случаю уже отправлена. / An appeal for this case has already been submitted.');
        const appealChannelId = getSecuritySettings(guild.id).appeals_channel_id;
        if (appealChannelId) {
          const channel = await guild.channels.fetch(appealChannelId).catch(() => null);
          if (channel?.isTextBased() && 'send' in channel) {
            await channel.send({ content: `📨 ${bilingualTitle(`Appeal #${appealId}`, `Апелляция #${appealId}`)} · Case #${caseId}\n${bilingual('Member', 'Участник')}: <@${interaction.user.id}>\n${bilingual('Reason', 'Обращение')}: ${message.slice(0, 1200)}`, allowedMentions: { users: [], roles: [] } }).catch(() => null);
          }
        }
        await logToGuild(guild, bilingualTitle('Appeal submitted', 'Подана апелляция'), `Appeal #${appealId} · Case #${caseId}\n${bilingual('Member', 'Участник')}: <@${interaction.user.id}>\n${message}`, COLORS.information);
        await interaction.reply({ content: bilingual(`Appeal #${appealId} has been submitted for review.`, `Апелляция #${appealId} отправлена на рассмотрение.`), flags: MessageFlags.Ephemeral });
        return;
      }
      if (!isStaff) {
        await interaction.reply({ content: bilingual('This action is available to moderators only.', 'Это действие доступно только модераторам.'), flags: MessageFlags.Ephemeral });
        return;
      }
      if (sub === 'list') {
        const appeals = listSecurityAppeals(guild.id, 'pending', 20);
        const content = appeals.length ? appeals.map(row => `**#${row.id} · Case #${row.case_id}** · <@${row.user_id}>\n${row.message.slice(0, 220)}`).join('\n\n') : bilingual('No pending appeals.', 'Ожидающих апелляций нет.');
        await interaction.reply({ content: `${bilingualTitle('Pending appeals', 'Апелляции на рассмотрении')}\n${content}`.slice(0, 1900), flags: MessageFlags.Ephemeral });
        return;
      }
      if (sub === 'review') {
        const id = interaction.options.getInteger('id', true);
        const decision = interaction.options.getString('decision', true) as 'accepted' | 'rejected';
        const note = interaction.options.getString('note') ?? '';
        const appeal = getSecurityAppeal(guild.id, id);
        if (!appeal || appeal.status !== 'pending') throw new Error('Апелляция не найдена или уже рассмотрена. / Appeal not found or already reviewed.');
        const moderationCase = getSecurityCase(guild.id, appeal.case_id);
        if (!moderationCase) throw new Error('Связанный случай не найден. / Linked case not found.');
        if (decision === 'accepted') {
          if (moderationCase.action === 'timeout') {
            const member = await guild.members.fetch(moderationCase.target_id ?? appeal.user_id).catch(() => null);
            if (member?.communicationDisabledUntilTimestamp) await member.timeout(null, `Appeal #${id} accepted by ${interaction.user.tag}`);
          } else if (moderationCase.action === 'quarantine' || moderationCase.action === 'raid_quarantine') {
            const member = await guild.members.fetch(moderationCase.target_id ?? appeal.user_id).catch(() => null);
            if (member) await releaseQuarantinedMember(member, interaction.user.id, `Appeal #${id} accepted`);
          }
        }
        const reviewed = reviewSecurityAppeal(guild.id, id, interaction.user.id, decision, note);
        if (!reviewed) throw new Error('Не удалось сохранить решение по апелляции. / Could not save the appeal decision.');
        await logToGuild(guild, bilingualTitle('Appeal reviewed', 'Апелляция рассмотрена'), `Appeal #${id} · Case #${appeal.case_id}\n${bilingual('Decision', 'Решение')}: ${decision}\n${bilingual('Reviewer', 'Рассмотрел')}: <@${interaction.user.id}>\n${note}`, decision === 'accepted' ? COLORS.success : COLORS.warning);
        await interaction.reply({ content: bilingual(`Appeal #${id} marked as ${decision}.`, `Апелляция #${id}: ${decision === 'accepted' ? 'принята' : 'отклонена'}.`), flags: MessageFlags.Ephemeral });
      }
      return;
    }

    case 'suggestion': {
      const sub = interaction.options.getSubcommand();
      const isAdmin = Boolean(interaction.memberPermissions?.has(ADMIN) || interaction.user.id === guild.ownerId);

      if (sub === 'setup') {
        if (!isAdmin) throw new Error('Настроить канал предложений может только администрация. / Only administrators can configure suggestions.');
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        let channel: TextChannel | null = null;
        if (selected) {
          if (!isGuildTextChannel(selected)) throw new Error('Нужен обычный текстовый канал. / A regular text channel is required.');
          channel = selected;
        } else {
          const existingChannels = await guild.channels.fetch();
          channel = [...existingChannels.values()].find((item): item is TextChannel => Boolean(item && item.type === ChannelType.GuildText && item.name === 'suggestions')) ?? null;
          if (!channel) {
            const botMember = await guild.members.fetchMe();
            if (!botMember.permissions.has(MANAGE_CHANNELS)) throw new Error('Боту нужно право Manage Channels для создания #suggestions. / The bot needs Manage Channels to create #suggestions.');
            channel = await guild.channels.create({ name: 'suggestions', type: ChannelType.GuildText, reason: 'Настройка предложений Community Bot / Configure Community Bot suggestions' });
          }
        }
        if (!channel) throw new Error('Не удалось выбрать или создать канал предложений. / Could not select or create the suggestions channel.');
        const botMember = await guild.members.fetchMe();
        const botPermissions = channel.permissionsFor(botMember);
        if (!botPermissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks])) {
          throw new Error('У бота нет прав View Channel, Send Messages, Read Message History и Embed Links в канале предложений. / The bot needs View Channel, Send Messages, Read Message History and Embed Links in the suggestions channel.');
        }
        if (!channel.permissionsFor(guild.roles.everyone)?.has(PermissionsBitField.Flags.ViewChannel)) {
          throw new Error('Канал предложений должен быть виден роли @everyone. / The suggestions channel must be visible to @everyone.');
        }
        setSuggestionsChannel(guild.id, channel.id);
        await interaction.reply({ content: bilingual(`Suggestions are now published in ${channel}.`, `Предложения теперь публикуются в ${channel}.`), flags: MessageFlags.Ephemeral });
        await logToGuild(guild, bilingualTitle('Suggestions configured', 'Канал предложений настроен'), `${interaction.user} → ${channel}`, COLORS.information);
        return;
      }

      if (sub === 'submit') {
        if (countOpenCommunitySuggestions(guild.id, interaction.user.id) >= 3) {
          throw new Error('Можно иметь не более трёх предложений на рассмотрении одновременно. / You can have at most three suggestions under review at a time.');
        }
        const channelId = getSuggestionsChannel(guild.id);
        if (!channelId) throw new Error('Канал предложений ещё не настроен. Администратор должен выполнить `/suggestion setup`. / Suggestions are not configured. An administrator must run `/suggestion setup`.');
        const channel = await guild.channels.fetch(channelId).catch(() => null);
        if (channel?.type !== ChannelType.GuildText) throw new Error('Канал предложений недоступен. Попроси администратора выполнить `/suggestion setup` снова. / Suggestions channel is unavailable. Ask an administrator to run `/suggestion setup` again.');
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const id = createCommunitySuggestion({
          guildId: guild.id,
          channelId: channel.id,
          authorId: interaction.user.id,
          titleEn: interaction.options.getString('title-en', true),
          titleRu: interaction.options.getString('title-ru', true),
          descriptionEn: interaction.options.getString('description-en', true),
          descriptionRu: interaction.options.getString('description-ru', true)
        });
        const record = getCommunitySuggestion(guild.id, id);
        if (!record) throw new Error('Не удалось загрузить созданное предложение. / Could not load the created suggestion.');
        const posted = await channel.send({
          embeds: [buildSuggestionEmbed(record)],
          components: buildSuggestionComponents(id, true),
          allowedMentions: { parse: [] }
        }).catch(error => {
          deleteCommunitySuggestion(guild.id, id);
          throw error;
        });
        setCommunitySuggestionMessage(guild.id, id, posted.id);
        await interaction.editReply({ content: bilingual(`Your suggestion #${id} has been published: ${posted.url}`, `Твоё предложение #${id} опубликовано: ${posted.url}`) });
        return;
      }

      if (sub === 'list') {
        const rawStatus = interaction.options.getString('status');
        const status = rawStatus ? rawStatus as 'pending' | 'reviewing' | 'accepted' | 'rejected' | 'duplicate' : undefined;
        const rows = listCommunitySuggestions(guild.id, status, 15);
        const content = rows.length ? rows.map(row => {
          const counts = getCommunitySuggestionCounts(row.id);
          const statusEn: Record<typeof row.status, string> = { pending: 'Pending', reviewing: 'Reviewing', accepted: 'Accepted', rejected: 'Rejected', duplicate: 'Duplicate' };
          const statusRu: Record<typeof row.status, string> = { pending: 'Ожидает', reviewing: 'На рассмотрении', accepted: 'Принято', rejected: 'Отклонено', duplicate: 'Дубликат' };
          return `**#${row.id} · ${row.title_en} / ${row.title_ru}**\n${bilingual(`Status: ${statusEn[row.status]}; 👍 ${counts.upvotes}; 👎 ${counts.downvotes}`, `Статус: ${statusRu[row.status]}; 👍 ${counts.upvotes}; 👎 ${counts.downvotes}`)} · <#${row.channel_id}>`;
        }).join('\n\n') : bilingual('No suggestions found.', 'Предложения не найдены.');
        await interaction.reply({ content: `${bilingualTitle('Recent suggestions', 'Последние предложения')}\n${content}`.slice(0, 1950), flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'review') {
        if (!isAdmin) throw new Error('Рассматривать предложения может только администрация. / Only administrators can review suggestions.');
        const id = interaction.options.getInteger('id', true);
        const status = interaction.options.getString('status', true) as 'reviewing' | 'accepted' | 'rejected' | 'duplicate';
        const note = interaction.options.getString('note') ?? '';
        const existing = getCommunitySuggestion(guild.id, id);
        if (!existing) throw new Error('Предложение не найдено. / Suggestion not found.');
        if (!reviewCommunitySuggestion(guild.id, id, interaction.user.id, status, note)) throw new Error('Предложение уже закрыто или не может быть обновлено. / Suggestion is already closed or cannot be updated.');
        const updated = getCommunitySuggestion(guild.id, id);
        if (updated && updated.message_id) {
          const channel = await guild.channels.fetch(updated.channel_id).catch(() => null);
          if (channel?.type === ChannelType.GuildText) {
            const message = await channel.messages.fetch(updated.message_id).catch(() => null);
            if (message) await message.edit({ embeds: [buildSuggestionEmbed(updated)], components: buildSuggestionComponents(id, status === 'reviewing') }).catch(error => {
              console.error(`[suggestion:${id}] Не удалось обновить карточку после рассмотрения:`, error);
            });
          }
        }
        await logToGuild(guild, bilingualTitle('Suggestion reviewed', 'Предложение рассмотрено'), `Suggestion #${id}\n${bilingual('Status', 'Статус')}: ${status}\n${bilingual('Reviewer', 'Рассмотрел')}: ${interaction.user}\n${note}`, status === 'accepted' ? COLORS.success : status === 'rejected' || status === 'duplicate' ? COLORS.warning : COLORS.information);
        if (updated) {
          const author = await client.users.fetch(updated.author_id).catch(() => null);
          if (author) await author.send(bilingual(
            `Your suggestion #${id} (“${updated.title_en}”) status changed to **${status}**.${note ? `\nStaff note: ${note}` : ''}`,
            `Статус твоего предложения #${id} («${updated.title_ru}») изменён на **${status}**.${note ? `\nКомментарий администрации: ${note}` : ''}`
          )).catch(() => null);
        }
        await interaction.reply({ content: bilingual(`Suggestion #${id} updated: ${status}.`, `Предложение #${id} обновлено: ${status}.`), flags: MessageFlags.Ephemeral });
        return;
      }
      return;
    }

    case 'event': {
      const sub = interaction.options.getSubcommand();
      const canManageEvents = Boolean(interaction.memberPermissions?.has(ADMIN) || interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageEvents) || interaction.user.id === guild.ownerId);

      if (sub === 'create') {
        if (!canManageEvents) throw new Error('Для создания мероприятий нужно Manage Events или Manage Server. / Manage Events or Manage Server is required to create events.');
        const startInMinutes = interaction.options.getInteger('start-in-minutes', true);
        const durationMinutes = interaction.options.getInteger('duration-minutes', true);
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        let channel: TextChannel | null = null;
        if (selected) {
          if (!isGuildTextChannel(selected)) throw new Error('Нужен обычный текстовый канал. / A regular text channel is required.');
          channel = selected;
        } else if (interaction.channel?.type === ChannelType.GuildText) {
          channel = interaction.channel as TextChannel;
        }
        if (!channel) throw new Error('Выбери текстовый канал публикации или вызови команду в текстовом канале. / Select a text announcement channel or run the command in one.');
        const botMember = await guild.members.fetchMe();
        const permissions = channel.permissionsFor(botMember);
        if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks])) {
          throw new Error('У бота нет прав View Channel, Send Messages, Read Message History и Embed Links в выбранном канале. / The bot needs View Channel, Send Messages, Read Message History and Embed Links in the selected channel.');
        }
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const startsAt = Date.now() + startInMinutes * 60_000;
        const endsAt = startsAt + durationMinutes * 60_000;
        const id = createCommunityEvent({
          guildId: guild.id,
          channelId: channel.id,
          hostId: interaction.user.id,
          titleEn: interaction.options.getString('title-en', true),
          titleRu: interaction.options.getString('title-ru', true),
          descriptionEn: interaction.options.getString('description-en', true),
          descriptionRu: interaction.options.getString('description-ru', true),
          startsAt,
          endsAt,
          capacity: interaction.options.getInteger('capacity') ?? 0
        });
        const event = getCommunityEvent(guild.id, id);
        if (!event) throw new Error('Не удалось загрузить созданное мероприятие. / Could not load the created event.');
        const posted = await channel.send({ embeds: [buildEventEmbed(event)], components: buildEventComponents(id, true), allowedMentions: { parse: [] } }).catch(error => {
          deleteCommunityEventDraft(guild.id, id);
          throw error;
        });
        setCommunityEventMessage(guild.id, id, posted.id);
        await interaction.editReply({ content: bilingual(`Event #${id} published: ${posted.url}`, `Мероприятие #${id} опубликовано: ${posted.url}`) });
        return;
      }

      if (sub === 'list') {
        const rows = listCommunityEvents(guild.id, false, 15);
        const content = rows.length ? rows.map(row => {
          const counts = getCommunityEventCounts(row.id);
          const statusEn: Record<typeof row.status, string> = { scheduled: 'Scheduled', live: 'Live', completed: 'Completed', cancelled: 'Cancelled' };
          const statusRu: Record<typeof row.status, string> = { scheduled: 'Запланировано', live: 'Идёт', completed: 'Завершено', cancelled: 'Отменено' };
          return `**#${row.id} · ${row.title_en} / ${row.title_ru}**\n<t:${Math.floor(row.starts_at / 1000)}:F> · ${bilingual(statusEn[row.status], statusRu[row.status])} · ${bilingual('Attending', 'Участников')}: ${counts.going}${row.capacity > 0 ? `/${row.capacity}` : ''} · <#${row.channel_id}>`;
        }).join('\n\n') : bilingual('No upcoming events.', 'Предстоящих мероприятий нет.');
        await interaction.reply({ content: `${bilingualTitle('Upcoming events', 'Предстоящие мероприятия')}\n${content}`.slice(0, 1950), flags: MessageFlags.Ephemeral });
        return;
      }

      if (sub === 'view') {
        const id = interaction.options.getInteger('id', true);
        const event = getCommunityEvent(guild.id, id);
        if (!event) throw new Error('Мероприятие не найдено. / Event not found.');
        const going = getCommunityEventParticipants(id, 'going');
        const waitlist = getCommunityEventParticipants(id, 'waitlist');
        const visibleGoing = going.slice(0, 25).map(userId => `<@${userId}>`).join(', ') || '—';
        const visibleWaitlist = waitlist.slice(0, 15).map(userId => `<@${userId}>`).join(', ') || '—';
        await interaction.reply({ embeds: [buildEventEmbed(event).addFields(
          { name: bilingualTitle(`Attendees (${going.length})`, `Участники (${going.length})`), value: visibleGoing },
          { name: bilingualTitle(`Waitlist (${waitlist.length})`, `Лист ожидания (${waitlist.length})`), value: visibleWaitlist }
        )], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      }

      if (sub === 'cancel') {
        if (!canManageEvents) throw new Error('Отменять мероприятия могут организаторы с Manage Events или администраторы. / Manage Events or administrators can cancel events.');
        const id = interaction.options.getInteger('id', true);
        const event = getCommunityEvent(guild.id, id);
        if (!event) throw new Error('Мероприятие не найдено. / Event not found.');
        if (!cancelCommunityEvent(guild.id, id)) throw new Error('Мероприятие уже завершено или отменено. / Event is already completed or cancelled.');
        const updated = getCommunityEvent(guild.id, id);
        if (updated?.message_id) {
          const channel = await guild.channels.fetch(updated.channel_id).catch(() => null);
          if (channel?.type === ChannelType.GuildText) {
            const message = await channel.messages.fetch(updated.message_id).catch(() => null);
            if (message && updated) await message.edit({ embeds: [buildEventEmbed(updated)], components: buildEventComponents(id, false) }).catch(error => {
              console.error(`[event:${id}] Не удалось обновить карточку отменённого мероприятия:`, error);
            });
          }
        }
        await logToGuild(guild, bilingualTitle('Event cancelled', 'Мероприятие отменено'), `#${id} · ${event.title_en} / ${event.title_ru} · ${interaction.user}`, COLORS.warning);
        await interaction.reply({ content: bilingual(`Event #${id} cancelled.`, `Мероприятие #${id} отменено.`), flags: MessageFlags.Ephemeral });
        return;
      }
      return;
    }

    case 'ping':
      await interaction.reply({ content: bilingual(`Pong! WebSocket latency: ${client.ws.ping} ms`, `Pong! Задержка WebSocket: ${client.ws.ping} мс`), flags: MessageFlags.Ephemeral });
      return;

    case 'help': {
      const embed = new EmbedBuilder()
        .setColor(COLORS.community)
        .setTitle(bilingualTitle('Bot commands', 'Команды бота'))
        .setDescription(bilingual([
          '**Moderation:** `/warn`, `/warnings`, `/clear-warnings`, `/timeout`, `/kick`, `/ban`, `/purge`, `/filter-word`',
          '**Setup:** `/setup`, `/ticket-panel`, `/role-button`',
          '**Verification:** `/setup verification` — configure `unverified` / `verified` roles and the verification channel.',
          '**Server guide:** `/setup guide` — publish four bilingual information cards with different colors.',
          '**Embeds:** `/embed send` — create a colored embed with title, text, footer, and images.',
          '**Automations:** `/automation` — keyword triggers with channel/role conditions, and member join/leave actions.',
          '**Auto-created channels:** leave a channel option empty and the bot will create the channel automatically.',
          '**Activity:** `/rank`, `/leaderboard`, `/poll`, `/achievements`; voice XP: 10 XP every 5 minutes in an active voice channel with another human member.',
          '**Server statistics:** `/stats setup`, `/stats list`, `/stats remove` — member, boost, and voice counters.',
          '**Level rewards:** `/levels reward-add`, `/levels reward-remove`, `/levels rewards` — assign roles for reaching levels.',
          '**Giveaways:** `/giveaway create`, `/giveaway list`, `/giveaway end`',
          '**Community:** `/suggestion setup`, `/suggestion submit`, `/suggestion list`, `/suggestion review`; `/event create`, `/event list`, `/event view`, `/event cancel`.',
          '**Birthdays:** `/setup birthdays`, `/birthday set`, `/birthday remove`, `/birthday list`',
          '**Reminders:** `/reminder create`, `/reminder list`, `/reminder cancel`',
          '**Economy:** `/balance`, `/daily`, `/work`, `/pay`, `/economy-top`, `/shop`, `/buy`',
          '**Admin shop:** `/shop-add`, `/shop-remove`, `/economy-admin`',
          '**Quick checks:** `/ping`; rank shortcut: `!rank`'
        ].join('\n'), [
          '**Модерация:** `/warn`, `/warnings`, `/clear-warnings`, `/timeout`, `/kick`, `/ban`, `/purge`, `/filter-word`',
          '**Настройка:** `/setup`, `/ticket-panel`, `/role-button`',
          '**Верификация:** `/setup verification` — настройка ролей `unverified` / `verified` и канала проверки.',
          '**Информационная панель:** `/setup guide` — публикация четырёх двуязычных карточек разных цветов.',
          '**Embed-конструктор:** `/embed send` — цветные сообщения с заголовком, текстом, подписью и изображениями.',
          '**Автоматизации:** `/automation` — ключевые фразы с условиями по каналу/роли, а также события входа и выхода участников.',
          '**Автосоздание каналов:** оставь поле канала пустым, и бот создаст его самостоятельно.',
          '**Активность:** `/rank`, `/leaderboard`, `/poll`, `/achievements`; голосовой опыт: 10 XP каждые 5 минут в активном голосовом канале минимум с ещё одним человеком.',
          '**Статистика сервера:** `/stats setup`, `/stats list`, `/stats remove` — счётчики участников, бустов и голосовых каналов.',
          '**Награды за уровни:** `/levels reward-add`, `/levels reward-remove`, `/levels rewards` — выдача ролей за достижение уровня.',
          '**Розыгрыши:** `/giveaway create`, `/giveaway list`, `/giveaway end`',
          '**Сообщество:** `/suggestion setup`, `/suggestion submit`, `/suggestion list`, `/suggestion review`; `/event create`, `/event list`, `/event view`, `/event cancel`.',
          '**Дни рождения:** `/setup birthdays`, `/birthday set`, `/birthday remove`, `/birthday list`',
          '**Напоминания:** `/reminder create`, `/reminder list`, `/reminder cancel`',
          '**Экономика:** `/balance`, `/daily`, `/work`, `/pay`, `/economy-top`, `/shop`, `/buy`',
          '**Магазин администратора:** `/shop-add`, `/shop-remove`, `/economy-admin`',
          '**Проверка:** `/ping`; короткая команда ранга: `!rank`'
        ].join('\n')))
        .setFooter({ text: bilingual('Some commands are restricted to moderators and administrators.', 'Часть команд доступна только модераторам и администраторам.') });
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'warn': {
      const user = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason', true);
      if (user.id === interaction.user.id || user.id === client.user?.id) {
        await interaction.reply({ content: bilingual('You cannot warn yourself or the bot.', 'Нельзя выдать предупреждение самому себе или боту.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const target = await guild.members.fetch(user.id).catch(() => null);
      if (!target) {
        await interaction.reply({ content: bilingual('The member was not found on this server.', 'Участник не найден на сервере.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const invoker = await guild.members.fetch(interaction.user.id);
      if (target.permissions.has(PermissionsBitField.Flags.Administrator) || target.roles.highest.position >= (await guild.members.fetchMe()).roles.highest.position || (interaction.user.id !== guild.ownerId && target.roles.highest.position >= invoker.roles.highest.position)) {
        await interaction.reply({ content: bilingual('The bot does not have enough permissions to punish this member.', 'У бота недостаточно полномочий для наказания этого участника.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const caseId = createSecurityCase({ guildId: guild.id, targetId: user.id, actorId: interaction.user.id, action: 'warn', reason });
      addWarning(guild.id, user.id, interaction.user.id, reason, caseId);
      const result = await applyWarningPunishment(target, reason, client);
      await interaction.reply({ content: bilingual(`A warning was issued to ${user}. Active warnings: **${result.count}**.${result.action ? ` Automatic action: **${result.action.en}**.` : ''}`, `Предупреждение выдано ${user}. Активных предупреждений: **${result.count}**.${result.action ? ` Автоматическое наказание: **${result.action.ru}**.` : ''}`), flags: MessageFlags.Ephemeral });
      await logToGuild(guild, bilingualTitle('Warning issued', 'Предупреждение выдано'), `${interaction.user} ${bilingual('warned', 'выдал предупреждение')} ${user}\n${bilingual('Reason', 'Причина')}: ${reason}\n${bilingual('Active warnings', 'Активных предупреждений')}: ${result.count}`, COLORS.information);
      return;
    }

    case 'warnings': {
      const user = interaction.options.getUser('user', true);
      const warnings = getActiveWarnings(guild.id, user.id);
      const warningRows = warnings.slice(0, 10).map((w, i) => `**${i + 1}.** ${w.reason} — <@${w.moderator_id}> — <t:${Math.floor(w.created_at / 1000)}:R>`).join('\n');
      const descriptionEn = warnings.length ? warningRows : 'No active warnings.';
      const descriptionRu = warnings.length ? warningRows : 'Активных предупреждений нет.';
      await interaction.reply({ content: bilingual(`Warnings for ${user} (up to 10 most recent):\n${descriptionEn}`, `Предупреждения ${user} (до 10 последних):\n${descriptionRu}`).slice(0, 1900), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'clear-warnings': {
      const user = interaction.options.getUser('user', true);
      const removed = clearWarnings(guild.id, user.id);
      await interaction.reply({ content: bilingual(`Removed **${removed}** warning(s) from ${user}.`, `Снято предупреждений: **${removed}** у ${user}.`), flags: MessageFlags.Ephemeral });
      await logToGuild(guild, bilingualTitle('Warnings cleared', 'Предупреждения очищены'), `${interaction.user} ${bilingual('cleared warnings for', 'очистил предупреждения')} ${user}. ${bilingual('Removed', 'Удалено')}: ${removed}.`, COLORS.success);
      return;
    }

    case 'timeout': {
      const user = interaction.options.getUser('user', true);
      const minutes = interaction.options.getInteger('minutes', true);
      const reason = interaction.options.getString('reason') ?? `Тайм-аут от ${interaction.user.tag}`;
      const target = await guild.members.fetch(user.id).catch(() => null);
      if (!target) throw new Error('Участник не найден.');
      const me = await guild.members.fetchMe();
      const invoker = await guild.members.fetch(interaction.user.id);
      if (user.id === interaction.user.id || target.permissions.has(PermissionsBitField.Flags.Administrator) || target.roles.highest.position >= me.roles.highest.position || (interaction.user.id !== guild.ownerId && target.roles.highest.position >= invoker.roles.highest.position)) {
        await interaction.reply({ content: bilingual('Cannot time out this member. Check role permissions and role hierarchy.', 'Нельзя применить тайм-аут к этому участнику: проверь роль и иерархию ролей.'), flags: MessageFlags.Ephemeral });
        return;
      }
      await target.timeout(minutes * 60_000, reason);
      createSecurityCase({ guildId: guild.id, targetId: user.id, actorId: interaction.user.id, action: 'timeout', reason, details: { minutes } });
      await interaction.reply({ content: bilingual(`${user} was timed out for ${minutes} minutes. Reason: ${reason}`, `${user} получил тайм-аут на ${minutes} мин. Причина: ${reason}`), flags: MessageFlags.Ephemeral });
      await logToGuild(guild, bilingualTitle('Timeout', 'Тайм-аут'), `${interaction.user} ${bilingual('timed out', 'ограничил')} ${user} ${bilingual('for', 'на')} ${minutes} ${bilingual('minutes', 'минут')}\n${bilingual('Reason', 'Причина')}: ${reason}`, COLORS.warning);
      return;
    }

    case 'kick':
    case 'ban': {
      const user = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason') ?? `Действие модератора ${interaction.user.tag}`;
      const target = await guild.members.fetch(user.id).catch(() => null);
      if (!target) {
        await interaction.reply({ content: bilingual('The member was not found on this server or has already left.', 'Участник не найден на сервере или уже вышел.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const me = await guild.members.fetchMe();
      const invoker = await guild.members.fetch(interaction.user.id);
      if (user.id === interaction.user.id || target.permissions.has(PermissionsBitField.Flags.Administrator) || target.roles.highest.position >= me.roles.highest.position || (interaction.user.id !== guild.ownerId && target.roles.highest.position >= invoker.roles.highest.position)) {
        await interaction.reply({ content: bilingual('This action cannot be applied to the selected member.', 'Нельзя применить это наказание к выбранному участнику.'), flags: MessageFlags.Ephemeral });
        return;
      }
      if (interaction.commandName === 'kick') await target.kick(reason);
      else await target.ban({ reason });
      createSecurityCase({ guildId: guild.id, targetId: user.id, actorId: interaction.user.id, action: interaction.commandName, reason });
      await interaction.reply({ content: bilingual(`${user} ${interaction.commandName === 'kick' ? 'was kicked from the server' : 'was banned'}. Reason: ${reason}`, `${user} ${interaction.commandName === 'kick' ? 'исключён с сервера' : 'заблокирован'}. Причина: ${reason}`), flags: MessageFlags.Ephemeral });
      await logToGuild(guild, interaction.commandName === 'kick' ? bilingualTitle('Member kicked', 'Участник исключён') : bilingualTitle('Member banned', 'Участник заблокирован'), `${interaction.user} ${interaction.commandName === 'kick' ? bilingual('kicked', 'исключил') : bilingual('banned', 'заблокировал')} ${user}.\n${bilingual('Reason', 'Причина')}: ${reason}`, COLORS.danger);
      return;
    }

    case 'purge': {
      if (!interaction.channel || !('bulkDelete' in interaction.channel)) {
        await interaction.reply({ content: bilingual('This command can only be used in a text channel.', 'Эта команда доступна только в текстовом канале.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const amount = interaction.options.getInteger('amount', true);
      const deleted = await interaction.channel.bulkDelete(amount, true);
      await interaction.reply({ content: bilingual(`Deleted messages: **${deleted.size}**. Discord does not allow bulk deletion of messages older than 14 days.`, `Удалено сообщений: **${deleted.size}**. Сообщения старше 14 дней Discord не позволяет удалить массово.`), flags: MessageFlags.Ephemeral });
      await logToGuild(guild, bilingualTitle('Chat cleaned', 'Очистка чата'), `${interaction.user} ${bilingual('deleted', 'удалил')} ${deleted.size} ${bilingual('messages in', 'сообщений в')} <#${interaction.channelId}>.`, COLORS.neutral);
      return;
    }

    case 'filter-word': {
      const sub = interaction.options.getSubcommand();
      if (sub === 'add') {
        const word = interaction.options.getString('word', true).trim().toLocaleLowerCase();
        if (word.length < 2) {
          await interaction.reply({ content: bilingual('The word or phrase is too short.', 'Слишком короткое слово.'), flags: MessageFlags.Ephemeral });
          return;
        }
        addBlockedWord(guild.id, word);
        await interaction.reply({ content: bilingual(`Added to the blocked-word filter: **${word}**`, `Добавлено в фильтр: **${word}**`), flags: MessageFlags.Ephemeral });
      } else if (sub === 'remove') {
        const word = interaction.options.getString('word', true).trim().toLocaleLowerCase();
        const removed = removeBlockedWord(guild.id, word);
        await interaction.reply({ content: removed ? bilingual(`Removed from the blocked-word filter: **${word}**`, `Удалено из фильтра: **${word}**`) : bilingual('That word is not in the list.', 'Такого слова нет в списке.'), flags: MessageFlags.Ephemeral });
      } else {
        const words = getBlockedWords(guild.id);
        await interaction.reply({ content: words.length ? bilingual(`Blocked words:\n${words.map(w => `• ${w}`).join('\n')}`, `Запрещённые слова:\n${words.map(w => `• ${w}`).join('\n')}`) : bilingual('The list is empty. Add a word with `/filter-word add`.', 'Список пока пуст. Добавь слово командой `/filter-word add`.'), flags: MessageFlags.Ephemeral });
      }
      return;
    }

    case 'setup': {
      const sub = interaction.options.getSubcommand();
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (sub === 'logs') {
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        const { channel, created } = await resolveTextChannel(guild, selected, getSettings(guild.id).log_channel_id, 'server-logs', 'private');
        setSetting(guild.id, 'log_channel_id', channel.id);
        await interaction.editReply({ content: bilingual(`The audit log is configured: ${channel}.${created ? ' The channel was created automatically and is hidden from regular members.' : ''}`, `Журнал действий настроен: ${channel}.${created ? ' Канал создан автоматически и скрыт от обычных участников.' : ''}`) });
      } else if (sub === 'guide') {
        await guild.channels.fetch();
        const { channel, created } = await resolveTextChannel(
          guild,
          await getGuildChannelOption(guild, interaction, 'channel'),
          getSettings(guild.id).guide_channel_id,
          'server-guide'
        );
        const findChannelId = (names: string[]) => guild.channels.cache.find(candidate =>
          candidate.type === ChannelType.GuildText && names.includes(candidate.name.toLocaleLowerCase())
        )?.id ?? null;
        const embeds = createServerGuideEmbeds(guild.name, {
          rules: findChannelId(['rules', 'guidelines', 'правила', 'правила-сервера']),
          downloads: findChannelId(['downloads', 'download', 'загрузки']),
          globalChat: findChannelId(['global-chat', 'global_chat', 'общий-чат']),
          usChat: findChannelId(['us-chat', 'us_chat', 'english-chat', 'en-chat']),
          ruChat: findChannelId(['ru-chat', 'ru_chat', 'russian-chat', 'русский-чат'])
        });
        await channel.send({ embeds });
        setSetting(guild.id, 'guide_channel_id', channel.id);
        await interaction.editReply({ content: bilingual(`The bilingual server guide has been published in ${channel}.${created ? ' The #server-guide channel was created automatically.' : ''}`, `Двуязычная панель сервера опубликована в ${channel}.${created ? ' Канал #server-guide создан автоматически.' : ''}`) });
      } else if (sub === 'welcome' || sub === 'goodbye') {
        const settings = getSettings(guild.id);
        const savedId = sub === 'welcome' ? settings.welcome_channel_id : settings.goodbye_channel_id;
        const defaultName = sub === 'welcome' ? 'welcome' : 'goodbye';
        const { channel, created } = await resolveTextChannel(guild, await getGuildChannelOption(guild, interaction, 'channel'), savedId, defaultName);
        const message = interaction.options.getString('message') ?? (sub === 'welcome' ? DEFAULT_WELCOME_MESSAGE : DEFAULT_GOODBYE_MESSAGE);
        if (sub === 'welcome') {
          setSetting(guild.id, 'welcome_channel_id', channel.id);
          setSetting(guild.id, 'welcome_message', message);
        } else {
          setSetting(guild.id, 'goodbye_channel_id', channel.id);
          setSetting(guild.id, 'goodbye_message', message);
        }
        await interaction.editReply({ content: sub === 'welcome'
          ? bilingual(`Welcome messages are configured in ${channel}.${created ? ' The channel was created automatically.' : ''}`, `Приветствия настроены: ${channel}.${created ? ' Канал создан автоматически.' : ''}`)
          : bilingual(`Goodbye messages are configured in ${channel}.${created ? ' The channel was created automatically.' : ''}`, `Прощания настроены: ${channel}.${created ? ' Канал создан автоматически.' : ''}`) });
      } else if (sub === 'birthdays') {
        const settings = getSettings(guild.id);
        const { channel, created } = await resolveTextChannel(
          guild,
          await getGuildChannelOption(guild, interaction, 'channel'),
          settings.birthday_channel_id,
          'birthdays'
        );
        const timezone = interaction.options.getString('timezone') ?? settings.birthday_timezone ?? 'UTC';
        try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); }
        catch { throw new Error('Некорректный часовой пояс. Используй формат IANA, например Europe/Bucharest или Europe/Moscow.'); }

        const selectedRoleOption = interaction.options.getRole('role');
        const selectedRole = await fetchSelectedRole(guild, selectedRoleOption);
        const botMember = await guild.members.fetchMe();
        if (!botMember.permissions.has(MANAGE_ROLES)) throw new Error('Для выдачи и автоматического снятия роли дня рождения боту необходимо Manage Roles.');
        let birthdayRole = selectedRole ?? (settings.birthday_role_id ? await guild.roles.fetch(settings.birthday_role_id).catch(() => null) : null);
        if (birthdayRole) {
          if (birthdayRole.id === guild.id || birthdayRole.managed || birthdayRole.permissions.bitfield !== 0n || birthdayRole.position >= botMember.roles.highest.position) {
            throw new Error('Роль для дней рождения должна быть обычной косметической ролью без разрешений и находиться ниже роли бота.');
          }
        } else {
          birthdayRole = await guild.roles.create({ name: '🎂 Birthday', colors: { primaryColor: COLORS.birthday }, permissions: [], reason: 'Community Bot birthday role' });
        }
        setSetting(guild.id, 'birthday_channel_id', channel.id);
        setSetting(guild.id, 'birthday_timezone', timezone);
        setSetting(guild.id, 'birthday_role_id', birthdayRole.id);
        await interaction.editReply({ content: bilingual(`🎂 Birthdays are configured. Channel: ${channel}${created ? ' (created automatically)' : ''}. Temporary role: ${birthdayRole}. Time zone: \`${timezone}\`. The role is removed 24 hours after assignment.`, `🎂 Дни рождения настроены. Канал: ${channel}${created ? ' (создан автоматически)' : ''}. Временная роль: ${birthdayRole}. Часовой пояс: \`${timezone}\`. Роль снимается через 24 часа после выдачи.`) });
      } else if (sub === 'verification') {
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        const { channel, created } = await resolveTextChannel(guild, selected, getSettings(guild.id).verification_channel_id, 'verification');
        const result = await setupVerification(guild, channel);
        await interaction.editReply({
          content: [
            '✅ **Verification system configured / Система верификации настроена.**',
            `Verification channel / Канал проверки: <#${channel.id}>${created ? ' (created automatically / создан автоматически)' : ''}`,
            `Roles / Роли: ${result.unverifiedRole} → ${result.verifiedRole}`,
            `Existing members granted verified / Действующим участникам выдана роль verified: **${result.existingMembers}**.`,
            `Channels/categories updated / Обработано каналов и категорий: **${result.channelsUpdated}**; synced channels / синхронизировано: **${result.syncedChannels}**.`,
            `Verification message / Сообщение для проверки: ${result.messageUrl}`,
            '',
            'New members receive `unverified` and must react with ✅ to get access. / Новые участники получают `unverified` и должны нажать ✅ для доступа.'
          ].join('\n')
        });
      } else if (sub === 'starter-role') {
        const roleOption = interaction.options.getRole('role', true);
        const role = await fetchSelectedRole(guild, roleOption);
        if (!role) throw new Error('Не удалось получить выбранную роль с сервера.');
        const botMember = await guild.members.fetchMe();
        const dangerous = [
          PermissionsBitField.Flags.Administrator, PermissionsBitField.Flags.ManageGuild,
          PermissionsBitField.Flags.ManageRoles, PermissionsBitField.Flags.ManageChannels,
          PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.BanMembers,
          PermissionsBitField.Flags.ModerateMembers
        ];
        if (role.id === guild.id || role.managed || role.permissions.any(dangerous) || role.position >= botMember.roles.highest.position) {
          await interaction.editReply({ content: bilingual('This role cannot be assigned as the starter role. Check its permissions and position in the role hierarchy.', 'Эту роль нельзя назначить стартовой: проверь права и иерархию ролей.') });
          return;
        }
        setSetting(guild.id, 'starter_role_id', role.id);
        await interaction.editReply({ content: bilingual(`Starter role set to ${role}. The bot role must be above it.`, `Стартовая роль: ${role}. У бота должна быть роль выше неё.`) });
      } else if (sub === 'moderation') {
        const enabled = interaction.options.getBoolean('enabled', true);
        const blockLinks = interaction.options.getBoolean('block-links', true);
        setSetting(guild.id, 'moderation_enabled', enabled ? 1 : 0);
        setSetting(guild.id, 'block_links', blockLinks ? 1 : 0);
        await interaction.editReply({ content: bilingual(`Auto-moderation: **${enabled ? 'enabled' : 'disabled'}**. Blocking regular links: **${blockLinks ? 'enabled' : 'disabled'}**.`, `Автомодерация: **${enabled ? 'включена' : 'выключена'}**. Блокировка обычных ссылок: **${blockLinks ? 'включена' : 'выключена'}**.`) });
      } else if (sub === 'invite-log') {
        const { channel, created } = await resolveTextChannel(guild, await getGuildChannelOption(guild, interaction, 'channel'), getSettings(guild.id).invite_log_channel_id, 'invite-log', 'private');
        setSetting(guild.id, 'invite_log_channel_id', channel.id);
        await interaction.editReply({ content: bilingual(`Invite tracking log configured: ${channel}.${created ? ' The channel was created automatically and is hidden from regular members.' : ''}`, `Журнал приглашений настроен: ${channel}.${created ? ' Канал создан автоматически и скрыт от обычных участников.' : ''}`) });
      } else if (sub === 'starboard') {
        const { channel, created } = await resolveTextChannel(guild, await getGuildChannelOption(guild, interaction, 'channel'), getSettings(guild.id).starboard_channel_id, 'starboard');
        const threshold = interaction.options.getInteger('threshold', true);
        setSetting(guild.id, 'starboard_channel_id', channel.id);
        setSetting(guild.id, 'starboard_threshold', threshold);
        await interaction.editReply({ content: bilingual(`Starboard configured: ${channel}; threshold: ${threshold} ⭐.${created ? ' The channel was created automatically.' : ''}`, `Starboard настроен: ${channel}, порог — ${threshold} ⭐.${created ? ' Канал создан автоматически.' : ''}`) });
      } else if (sub === 'tickets') {
        const settings = getSettings(guild.id);
        const staffRole = interaction.options.getRole('staff-role');
        const categoryResult = await resolveCategoryChannel(
          guild,
          await getGuildChannelOption(guild, interaction, 'category'),
          settings.ticket_category_id,
          'tickets',
          'private',
          staffRole?.id ?? settings.ticket_staff_role_id
        );
        const logResult = await resolveTextChannel(
          guild,
          await getGuildChannelOption(guild, interaction, 'log-channel'),
          settings.ticket_log_channel_id,
          'ticket-logs',
          'private',
          staffRole?.id ?? settings.ticket_staff_role_id
        );
        setSetting(guild.id, 'ticket_category_id', categoryResult.channel.id);
        setSetting(guild.id, 'ticket_staff_role_id', staffRole?.id ?? settings.ticket_staff_role_id ?? null);
        setSetting(guild.id, 'ticket_log_channel_id', logResult.channel.id);
        await interaction.editReply({
          content: bilingual(`Tickets configured. Category: ${categoryResult.channel}${categoryResult.created ? ' (created)' : ''}. Log channel: ${logResult.channel}${logResult.created ? ' (created automatically, private)' : ''}. Support role: ${staffRole ?? (settings.ticket_staff_role_id ? `<@&${settings.ticket_staff_role_id}>` : 'not set')}.`, `Тикеты настроены. Категория: ${categoryResult.channel}${categoryResult.created ? ' (создана)' : ''}. Канал логов: ${logResult.channel}${logResult.created ? ' (создан автоматически, приватный)' : ''}. Роль поддержки: ${staffRole ?? (settings.ticket_staff_role_id ? `<@&${settings.ticket_staff_role_id}>` : 'не задана')}.`),
        });
      } else if (sub === 'temp-voice') {
        const settings = getSettings(guild.id);
        const selectedLobby = await getGuildChannelOption(guild, interaction, 'lobby');
        const selectedCategory = await getGuildChannelOption(guild, interaction, 'category');
        const savedLobby = await getSavedChannel(guild, settings.temp_voice_lobby_id, isVoiceChannel);
        const savedCategory = await getSavedChannel(guild, settings.temp_voice_category_id, isCategoryChannel);
        const lobbyParentId = selectedLobby?.parentId ?? savedLobby?.parentId ?? null;
        const categoryResult = await resolveCategoryChannel(
          guild,
          selectedCategory,
          savedCategory?.id ?? lobbyParentId,
          'temporary-voice',
          'public'
        );
        const lobbyResult = await resolveVoiceChannel(
          guild,
          selectedLobby,
          settings.temp_voice_lobby_id,
          '➕・create-room',
          selectedCategory?.id ?? savedCategory?.id ?? categoryResult.channel.id
        );
        setSetting(guild.id, 'temp_voice_lobby_id', lobbyResult.channel.id);
        setSetting(guild.id, 'temp_voice_category_id', selectedCategory?.id ?? savedCategory?.id ?? categoryResult.channel.id);
        await interaction.editReply({
          content: bilingual(`Temporary voice channels configured. Lobby: ${lobbyResult.channel}${lobbyResult.created ? ' (created)' : ''}. Category: ${categoryResult.channel}${categoryResult.created ? ' (created)' : ''}.`, `Временные голосовые комнаты настроены. Лобби: ${lobbyResult.channel}${lobbyResult.created ? ' (создано)' : ''}. Категория: ${categoryResult.channel}${categoryResult.created ? ' (создана)' : ''}.`),
        });
      }
      return;
    }

    case 'ticket-panel': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { channel, created } = await resolveTextChannel(
        guild,
        await getGuildChannelOption(guild, interaction, 'channel'),
        getSettings(guild.id).ticket_panel_channel_id,
        'support'
      );
      setSetting(guild.id, 'ticket_panel_channel_id', channel.id);
      const embed = new EmbedBuilder()
        .setColor(COLORS.community)
        .setTitle(bilingualTitle('Contact the staff team', 'Связь с администрацией'))
        .setDescription(bilingual('Click the button below to open a private support channel. Only you and the support team will be able to see it.', 'Нажми кнопку ниже, чтобы создать приватный канал обращения. Его увидишь ты и команда поддержки.'));
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId('ticket:create').setLabel('Open ticket / Тикет').setStyle(ButtonStyle.Primary).setEmoji('🎫')
      );
      const sent = await channel.send({ embeds: [embed], components: [row] });
      await interaction.editReply({ content: bilingual(`The ticket panel was published: ${sent.url}${created ? ' The #support channel was created automatically.' : ''}`, `Панель тикетов создана: ${sent.url}${created ? ' Канал #support создан автоматически.' : ''}`) });
      return;
    }

    case 'role-button': {
      if (!isTextChannel(interaction.channel)) {
        await interaction.reply({ content: bilingual('Use this command in a text channel.', 'Команду нужно использовать в текстовом канале.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const roleOption = interaction.options.getRole('role', true);
      const role = await fetchSelectedRole(guild, roleOption);
      if (!role) throw new Error('Не удалось получить выбранную роль с сервера.');
      const label = interaction.options.getString('label', true);
      const emoji = interaction.options.getString('emoji');
      const botMember = await guild.members.fetchMe();
      const dangerous = [
        PermissionsBitField.Flags.Administrator, PermissionsBitField.Flags.ManageGuild,
        PermissionsBitField.Flags.ManageRoles, PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.BanMembers,
        PermissionsBitField.Flags.ModerateMembers
      ];
      if (role.id === guild.id || role.managed || role.permissions.any(dangerous) || role.position >= botMember.roles.highest.position) {
        await interaction.reply({ content: bilingual('This role cannot be assigned with a button: it is above the bot role, managed by an integration, or has administrator permissions.', 'Эту роль нельзя выдавать кнопкой: она выше роли бота, управляется интеграцией или имеет права администратора.'), flags: MessageFlags.Ephemeral });
        return;
      }
      const button = new ButtonBuilder().setCustomId(`rr:${role.id}`).setLabel(label).setStyle(ButtonStyle.Secondary);
      if (emoji) button.setEmoji(emoji);
      const embed = new EmbedBuilder().setColor(COLORS.community).setDescription(bilingual(`Click the button to get or remove the ${role} role.`, `Нажми кнопку, чтобы получить или снять роль ${role}.`));
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(button);
      const sent = await interaction.channel.send({ embeds: [embed], components: [row] });
      saveReactionRole(guild.id, sent.id, role.id);
      await interaction.reply({ content: bilingual(`A role button for ${role} was created: ${sent.url}`, `Кнопка для роли ${role} создана: ${sent.url}`), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'balance': {
      const user = interaction.options.getUser('user') ?? interaction.user;
      const balance = getBalance(guild.id, user.id);
      const embed = new EmbedBuilder().setColor(COLORS.information).setTitle(bilingualTitle(`Balance — ${user.username}`, `Баланс — ${user.username}`))
        .setThumbnail(user.displayAvatarURL())
        .setDescription(bilingual(`💰 **${balance.toLocaleString('en-US')} coins**`, `💰 **${balance.toLocaleString('ru-RU')} монет**`));
      await interaction.reply({ embeds: [embed] });
      return;
    }

    case 'daily': {
      const result = claimDaily(guild.id, interaction.user.id);
      if (!result.claimed) {
        await interaction.reply({ content: bilingual(`You have already claimed your daily bonus. The next one is available <t:${Math.floor(result.nextAt / 1000)}:R>. Balance: **${result.balance.toLocaleString('en-US')} coins**.`, `Ты уже забирал ежедневный бонус. Следующий будет доступен <t:${Math.floor(result.nextAt / 1000)}:R>. Баланс: **${result.balance.toLocaleString('ru-RU')} монет**.`), flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({ content: bilingual(`🎁 Daily bonus: **+${result.reward} coins**. Current balance: **${result.balance.toLocaleString('en-US')} coins**. Next bonus <t:${Math.floor(result.nextAt / 1000)}:R>.`, `🎁 Ежедневный бонус: **+${result.reward} монет**. Текущий баланс: **${result.balance.toLocaleString('ru-RU')} монет**. Следующий бонус <t:${Math.floor(result.nextAt / 1000)}:R>.`) });
      return;
    }

    case 'work': {
      const result = claimWork(guild.id, interaction.user.id);
      if (!result.claimed) {
        await interaction.reply({ content: bilingual(`You have worked recently. Your next shift is available <t:${Math.floor(result.nextAt / 1000)}:R>. Balance: **${result.balance.toLocaleString('en-US')} coins**.`, `Ты уже работал недавно. Следующая смена доступна <t:${Math.floor(result.nextAt / 1000)}:R>. Баланс: **${result.balance.toLocaleString('ru-RU')} монет**.`), flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({ content: bilingual(`🛠️ Work completed! You earned **${result.reward} coins**. Balance: **${result.balance.toLocaleString('en-US')} coins**.`, `🛠️ Работа выполнена! Заработано **${result.reward} монет**. Баланс: **${result.balance.toLocaleString('ru-RU')} монет**.`) });
      return;
    }

    case 'pay': {
      const recipient = interaction.options.getUser('user', true);
      const amount = interaction.options.getInteger('amount', true);
      if (recipient.bot) throw new Error('Нельзя переводить монеты ботам.');
      if (recipient.id === interaction.user.id) throw new Error('Нельзя переводить монеты самому себе.');
      const recipientMember = await guild.members.fetch(recipient.id).catch(() => null);
      if (!recipientMember) throw new Error('Получатель должен состоять на этом сервере.');
      const result = transferCoins(guild.id, interaction.user.id, recipient.id, amount);
      if (!result.sent) {
        await interaction.reply({ content: bilingual(`Not enough coins. Your balance: **${result.senderBalance.toLocaleString('en-US')}**.`, `Недостаточно монет. Твой баланс: **${result.senderBalance.toLocaleString('ru-RU')}**.`), flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.reply({ content: bilingual(`💸 ${interaction.user} sent ${recipient} **${amount.toLocaleString('en-US')} coins**. Remaining balance: **${result.senderBalance.toLocaleString('en-US')}**.`, `💸 ${interaction.user} перевёл ${recipient} **${amount.toLocaleString('ru-RU')} монет**. Твой остаток: **${result.senderBalance.toLocaleString('ru-RU')}**.`) });
      return;
    }

    case 'economy-top': {
      const rows = getEconomyLeaderboard(guild.id, 10);
      const lines = await Promise.all(rows.map(async (row, index) => {
        const user = await client.users.fetch(row.user_id).catch(() => null);
        return `**${index + 1}.** ${user?.username ?? `Member / Участник ${row.user_id}`} — **${row.coins.toLocaleString('en-US')} coins / ${row.coins.toLocaleString('ru-RU')} монет**`;
      }));
      const embed = new EmbedBuilder().setColor(COLORS.information).setTitle(bilingualTitle('💰 Wealth leaderboard', '💰 Богачи сервера'))
        .setDescription(lines.join('\n') || bilingual('No one has earned coins yet. Claim a bonus with `/daily`.', 'Пока никто не заработал монеты. Получи бонус командой `/daily`.')); 
      await interaction.reply({ embeds: [embed] });
      return;
    }

    case 'shop': {
      const items = getShopItems(guild.id).slice(0, 25);
      const lines = await Promise.all(items.map(async item => {
        const role = await guild.roles.fetch(item.role_id).catch(() => null);
        if (!role) return `~~Removed role (${item.role_id}) / Удалённая роль (${item.role_id})~~ — item unavailable / товар недоступен`;
        return `**${role.name}** — ${item.price.toLocaleString('en-US')} coins / ${item.price.toLocaleString('ru-RU')} монет${item.description ? `\n${item.description}` : ''}`;
      }));
      const embed = new EmbedBuilder().setColor(COLORS.community).setTitle(bilingualTitle('🛒 Role shop', '🛒 Магазин ролей'))
        .setDescription((lines.join('\n\n') || bilingual('The shop is empty. An administrator can add roles with `/shop-add`.', 'Магазин пока пуст. Администратор может добавить роли командой `/shop-add`.')).slice(0, 3900))
        .setFooter({ text: bilingual('Purchase: /buy role. Balance: /balance.', 'Покупка: /buy role. Баланс: /balance.') });
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'shop-add': {
      const roleOption = interaction.options.getRole('role', true);
      const role = await fetchSelectedRole(guild, roleOption);
      if (!role) throw new Error('Не удалось получить выбранную роль с сервера.');
      const price = interaction.options.getInteger('price', true);
      const description = interaction.options.getString('description') ?? '';
      const settings = getSettings(guild.id);
      const botMember = await guild.members.fetchMe();
      const unsafePermissions = [
        PermissionsBitField.Flags.Administrator,
        PermissionsBitField.Flags.ManageGuild,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageRoles,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ModerateMembers,
        PermissionsBitField.Flags.KickMembers,
        PermissionsBitField.Flags.BanMembers,
        PermissionsBitField.Flags.ManageWebhooks,
        PermissionsBitField.Flags.ViewAuditLog
      ];
      if (role.id === guild.id || role.managed || role.permissions.any(unsafePermissions) || role.position >= botMember.roles.highest.position) {
        throw new Error('Эту роль нельзя продавать: проверь права, тип роли и её положение ниже роли бота.');
      }
      if (role.id === settings.verified_role_id || role.id === settings.unverified_role_id) {
        throw new Error('Роли verified и unverified нельзя добавлять в магазин.');
      }
      upsertShopItem(guild.id, role.id, price, description);
      await interaction.reply({ content: bilingual(`✅ Role **${role.name}** added to the shop for **${price.toLocaleString('en-US')} coins**.`, `✅ Роль **${role.name}** добавлена в магазин за **${price.toLocaleString('ru-RU')} монет**.`), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'shop-remove': {
      const role = interaction.options.getRole('role', true);
      const removed = removeShopItem(guild.id, role.id);
      await interaction.reply({ content: removed ? bilingual(`Role **${role.name}** was removed from the shop.`, `Роль **${role.name}** удалена из магазина.`) : bilingual('This role is not in the shop.', 'Этой роли нет в магазине.'), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'economy-admin': {
      const subcommand = interaction.options.getSubcommand();
      const user = interaction.options.getUser('user', true);
      if (user.bot) throw new Error('Нельзя управлять кошельком бота.');
      const target = await guild.members.fetch(user.id).catch(() => null);
      if (!target) throw new Error('Участник должен состоять на этом сервере.');
      const amount = interaction.options.getInteger('amount', true);
      if (subcommand === 'give') {
        const balance = addCoins(guild.id, user.id, amount);
        await interaction.reply({ content: bilingual(`Added **${amount.toLocaleString('en-US')} coins** to ${user}. New balance: **${balance.toLocaleString('en-US')}**.`, `Начислено **${amount.toLocaleString('ru-RU')} монет** участнику ${user}. Новый баланс: **${balance.toLocaleString('ru-RU')}**.`), flags: MessageFlags.Ephemeral });
      } else if (subcommand === 'take') {
        if (!removeCoins(guild.id, user.id, amount)) {
          await interaction.reply({ content: bilingual(`Could not deduct ${amount.toLocaleString('en-US')} coins: the member's balance is too low.`, `Не удалось списать ${amount.toLocaleString('ru-RU')} монет: баланс участника меньше этой суммы.`), flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({ content: bilingual(`Deducted **${amount.toLocaleString('en-US')} coins** from ${user}. New balance: **${getBalance(guild.id, user.id).toLocaleString('en-US')}**.`, `Списано **${amount.toLocaleString('ru-RU')} монет** у ${user}. Новый баланс: **${getBalance(guild.id, user.id).toLocaleString('ru-RU')}**.`), flags: MessageFlags.Ephemeral });
      } else {
        const balance = setBalance(guild.id, user.id, amount);
        await interaction.reply({ content: bilingual(`The balance of ${user} is now **${balance.toLocaleString('en-US')} coins**.`, `Баланс ${user} установлен на **${balance.toLocaleString('ru-RU')} монет**.`), flags: MessageFlags.Ephemeral });
      }
      await logToGuild(guild, bilingualTitle('Economy updated', 'Изменение экономики'), `${interaction.user} ${bilingual('used', 'использовал')} /economy-admin ${subcommand} ${bilingual('for', 'для')} ${user}. ${bilingual('Amount', 'Сумма')}: ${amount}.`, COLORS.information);
      return;
    }

    case 'buy': {
      const roleOption = interaction.options.getRole('role', true);
      const role = await fetchSelectedRole(guild, roleOption);
      if (!role) throw new Error('Эта роль больше не существует на сервере.');
      const item = getShopItems(guild.id).find(entry => entry.role_id === role.id);
      if (!item) throw new Error('Этой роли нет в магазине. Посмотри доступные товары через `/shop`.');
      const member = await guild.members.fetch(interaction.user.id);
      if (member.roles.cache.has(role.id)) throw new Error('У тебя уже есть эта роль.');
      const settings = getSettings(guild.id);
      const botMember = await guild.members.fetchMe();
      const unsafePermissions = [
        PermissionsBitField.Flags.Administrator,
        PermissionsBitField.Flags.ManageGuild,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageRoles,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ModerateMembers,
        PermissionsBitField.Flags.KickMembers,
        PermissionsBitField.Flags.BanMembers,
        PermissionsBitField.Flags.ManageWebhooks,
        PermissionsBitField.Flags.ViewAuditLog
      ];
      if (role.managed || role.permissions.any(unsafePermissions) || role.position >= botMember.roles.highest.position || role.id === settings.verified_role_id || role.id === settings.unverified_role_id) {
        throw new Error('Эта роль сейчас недоступна для покупки. Обратись к администрации.');
      }
      const purchaseKey = `${guild.id}:${interaction.user.id}:${role.id}`;
      if (activePurchases.has(purchaseKey)) throw new Error('Покупка этой роли уже обрабатывается. Подожди немного.');
      activePurchases.add(purchaseKey);
      try {
        if (!debitCoins(guild.id, interaction.user.id, item.price)) {
          await interaction.reply({ content: bilingual(`Not enough coins. Price: **${item.price.toLocaleString('en-US')}**; balance: **${getBalance(guild.id, interaction.user.id).toLocaleString('en-US')}**.`, `Недостаточно монет. Цена: **${item.price.toLocaleString('ru-RU')}**, баланс: **${getBalance(guild.id, interaction.user.id).toLocaleString('ru-RU')}**.`), flags: MessageFlags.Ephemeral });
          return;
        }
        try {
          await member.roles.add(role, `Покупка роли за ${item.price} монет в Community Bot`);
        } catch (error) {
          refundCoins(guild.id, interaction.user.id, item.price);
          console.error('[shop-purchase-role]', error);
          throw new Error('Не удалось выдать роль. Монеты возвращены на твой баланс.');
        }
        const achievement = recordFirstPurchaseAchievement(guild.id, interaction.user.id);
        const balance = getBalance(guild.id, interaction.user.id);
        await interaction.reply({ content: bilingual(`🛍️ Purchased role ${role}. **${item.price.toLocaleString('en-US')} coins** deducted. Remaining balance: **${balance.toLocaleString('en-US')}**.${achievement ? `\n🏆 Achievement unlocked: **${achievement.nameEn}** (+${achievement.reward} coins).` : ''}`, `🛍️ Куплена роль ${role}. Списано **${item.price.toLocaleString('ru-RU')} монет**. Остаток: **${balance.toLocaleString('ru-RU')}**.${achievement ? `\n🏆 Получено достижение **${achievement.nameRu}** (+${achievement.reward} монет).` : ''}`) });
      } finally {
        activePurchases.delete(purchaseKey);
      }
      return;
    }

    case 'achievements': {
      const user = interaction.options.getUser('user') ?? interaction.user;
      const unlocked = new Set(getUserAchievements(guild.id, user.id));
      const messageCount = getMessageCount(guild.id, user.id);
      const xp = getXp(guild.id, user.id);
      const level = Math.floor(Math.sqrt(xp / 100));
      const rowsEn = ACHIEVEMENTS.map(item => `${unlocked.has(item.key) ? '🏆' : '🔒'} **${item.nameEn}** — ${item.descriptionEn}${unlocked.has(item.key) ? ` (+${item.reward} coins)` : ''}`);
      const rowsRu = ACHIEVEMENTS.map(item => `${unlocked.has(item.key) ? '🏆' : '🔒'} **${item.nameRu}** — ${item.descriptionRu}${unlocked.has(item.key) ? ` (+${item.reward} монет)` : ''}`);
      const embed = new EmbedBuilder().setColor(COLORS.community).setTitle(bilingualTitle(`Achievements — ${user.username}`, `Достижения — ${user.username}`))
        .setDescription(bilingual(rowsEn.join('\n'), rowsRu.join('\n')))
        .setFooter({ text: bilingual(`Messages: ${messageCount.toLocaleString('en-US')} • Level: ${level} • Unlocked: ${unlocked.size}/${ACHIEVEMENTS.length}`, `Сообщений: ${messageCount.toLocaleString('ru-RU')} • Уровень: ${level} • Открыто: ${unlocked.size}/${ACHIEVEMENTS.length}`) });
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    case 'rank': {
      const user = interaction.options.getUser('user') ?? interaction.user;
      const xp = getXp(guild.id, user.id);
      const voiceXp = getVoiceXp(guild.id, user.id);
      const chatXp = Math.max(0, xp - voiceXp);
      const { level, current: progress, required } = getLevelProgress(xp);
      const filled = Math.min(10, Math.floor((progress / required) * 10));
      const bar = '🟧'.repeat(filled) + '⬛'.repeat(10 - filled);
      const embed = new EmbedBuilder().setColor(COLORS.warning).setTitle(bilingualTitle(`Rank — ${user.username}`, `Ранг — ${user.username}`))
        .setThumbnail(user.displayAvatarURL())
        .setDescription(bilingual(`**Level:** ${level}\n**Total XP:** ${xp}\n**Text XP:** ${chatXp} • **Voice XP:** ${voiceXp}\n${bar}\n${progress} / ${required} XP to the next level`, `**Уровень:** ${level}\n**Всего опыта:** ${xp}\n**За сообщения:** ${chatXp} • **За голос:** ${voiceXp}\n${bar}\n${progress} / ${required} XP до следующего уровня`));
      await interaction.reply({ embeds: [embed] });
      return;
    }

    case 'leaderboard': {
      const rows = getLeaderboard(guild.id, 10);
      const lines = await Promise.all(rows.map(async (row, index) => {
        const user = await client.users.fetch(row.user_id).catch(() => null);
        const level = Math.floor(Math.sqrt(row.xp / 100));
        return `**${index + 1}.** ${user?.username ?? `Member / Участник ${row.user_id}`} — level / уровень ${level}, ${row.xp} XP`;
      }));
      const embed = new EmbedBuilder().setColor(COLORS.information).setTitle(bilingualTitle('Leaderboard', 'Таблица лидеров')).setDescription(lines.join('\n') || bilingual('No members have earned XP yet.', 'Пока нет участников с опытом.'));
      await interaction.reply({ embeds: [embed] });
      return;
    }

    case 'stats': {
      if (!interaction.memberPermissions?.has(ADMIN)) throw new Error('Для управления статистикой нужно право Manage Server. / Manage Server permission is required.');
      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'setup') {
        const type = interaction.options.getString('type', true) as ServerCounterType;
        const selected = await getGuildChannelOption(guild, interaction, 'channel');
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const counter = await configureServerCounter(guild, type, selected);
        const label = getCounterLabel(type);
        const channel = await guild.channels.fetch(counter.channel_id).catch(() => null);
        const value = counter.last_value;
        await interaction.editReply({ content: bilingual(
          `✅ ${label.en} counter is configured in ${channel ?? `channel ${counter.channel_id}`}. Current value: **${value}**. It refreshes automatically about every 5 minutes.`,
          `✅ Счётчик «${label.ru}» настроен в ${channel ?? `канале ${counter.channel_id}`}. Текущее значение: **${value}**. Автоматическое обновление примерно раз в 5 минут.`
        ) });
        return;
      }
      if (subcommand === 'remove') {
        const type = interaction.options.getString('type', true) as ServerCounterType;
        const label = getCounterLabel(type);
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const result = await removeServerCounter(guild, type);
        await interaction.editReply({ content: result.removed
          ? bilingual(`✅ ${label.en} counter removed.${result.channelDeleted ? ' The bot-created channel was deleted.' : ' The existing channel was restored to its original name.'}${result.categoryDeleted ? ' The empty category was also deleted.' : ''}`, `✅ Счётчик «${label.ru}» удалён.${result.channelDeleted ? ' Созданный ботом канал удалён.' : ' Исходное название существующего канала восстановлено.'}${result.categoryDeleted ? ' Пустая категория тоже удалена.' : ''}`)
          : bilingual('This counter is not configured.', 'Этот счётчик ещё не настроен.') });
        return;
      }
      const counters = getServerCounters(guild.id);
      const linesEn = counters.map(item => `• **${getCounterLabel(item.counter_type).en}** — <#${item.channel_id}> (last value: ${item.last_value})`);
      const linesRu = counters.map(item => `• **${getCounterLabel(item.counter_type).ru}** — <#${item.channel_id}> (последнее значение: ${item.last_value})`);
      await interaction.reply({ content: counters.length
        ? bilingual(`**Configured counters:**\n${linesEn.join('\n')}`, `**Настроенные счётчики:**\n${linesRu.join('\n')}`)
        : bilingual('No counters configured. Use `/stats setup` to create one.', 'Счётчики не настроены. Используй `/stats setup`, чтобы создать первый.'), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'levels': {
      if (!interaction.memberPermissions?.has(ADMIN)) throw new Error('Для управления уровнями нужно право Manage Server. / Manage Server permission is required.');
      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'reward-add') {
        const level = interaction.options.getInteger('level', true);
        const selectedRole = interaction.options.getRole('role');
        const role = await fetchSelectedRole(guild, selectedRole);
        if (!role) throw new Error('Не удалось получить выбранную роль.');
        const protectedPermissions = [
          PermissionsBitField.Flags.Administrator, PermissionsBitField.Flags.ManageGuild,
          PermissionsBitField.Flags.ManageRoles, PermissionsBitField.Flags.ManageChannels,
          PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.ModerateMembers,
          PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.BanMembers,
          PermissionsBitField.Flags.ManageWebhooks
        ];
        const settings = getSettings(guild.id);
        if (role.id === guild.id || role.managed || role.id === settings.verified_role_id || role.id === settings.unverified_role_id || role.permissions.any(protectedPermissions)) {
          throw new Error('Эту роль нельзя использовать как награду за уровень: выбери обычную безопасную роль без административных разрешений.');
        }
        const botMember = await guild.members.fetchMe();
        if (role.position >= botMember.roles.highest.position) {
          throw new Error('Роль бота должна находиться выше роли-награды. / Move the bot role above the reward role.');
        }
        upsertLevelRoleReward(guild.id, level, role.id);
        await interaction.reply({ content: bilingual(
          `✅ Role ${role} is now configured as a reward for reaching level **${level}**. It will be assigned on a future level-up.`,
          `✅ Роль ${role} назначена наградой за достижение **${level} уровня**. Она будет выдана при следующем повышении уровня.`
        ), flags: MessageFlags.Ephemeral });
        return;
      }
      if (subcommand === 'reward-remove') {
        const level = interaction.options.getInteger('level', true);
        const removed = removeLevelRoleReward(guild.id, level);
        await interaction.reply({ content: removed
          ? bilingual(`Level ${level} role reward removed. Already assigned member roles are not removed.`, `Награда за ${level} уровень удалена из настроек. Уже выданные участникам роли не снимаются.`)
          : bilingual(`No role reward is configured for level ${level}.`, `Для ${level} уровня роль-награда не настроена.`), flags: MessageFlags.Ephemeral });
        return;
      }
      const rewards = getLevelRoleRewards(guild.id);
      const linesEn = await Promise.all(rewards.map(async item => {
        const role = await guild.roles.fetch(item.role_id).catch(() => null);
        return `• Level **${item.level}** → ${role ?? `deleted role (${item.role_id})`}`;
      }));
      const linesRu = await Promise.all(rewards.map(async item => {
        const role = await guild.roles.fetch(item.role_id).catch(() => null);
        return `• Уровень **${item.level}** → ${role ?? `удалённая роль (${item.role_id})`}`;
      }));
      await interaction.reply({ content: rewards.length
        ? bilingual(`**Level role rewards:**\n${linesEn.join('\n')}`, `**Роли за уровни:**\n${linesRu.join('\n')}`)
        : bilingual('No level role rewards configured yet.', 'Роли за уровни пока не настроены.'), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'birthday': {
      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'set') {
        const day = interaction.options.getInteger('day', true);
        const month = interaction.options.getInteger('month', true);
        const daysInMonth = new Date(Date.UTC(2000, month, 0)).getUTCDate();
        if (day > daysInMonth) throw new Error(`The selected month has only ${daysInMonth} days. / В выбранном месяце максимум ${daysInMonth} дней.`);
        saveBirthday(guild.id, interaction.user.id, day, month);
        await interaction.reply({ content: bilingual(`🎂 Birthday saved: **${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}**. Your birth year is not stored.`, `🎂 Дата сохранена: **${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}**. Год рождения не сохраняется.`), flags: MessageFlags.Ephemeral });
      } else if (subcommand === 'remove') {
        const removed = deleteBirthday(guild.id, interaction.user.id);
        await interaction.reply({ content: removed ? bilingual('Your birthday has been removed.', 'Твоя дата рождения удалена.') : bilingual('You have not saved a birthday yet.', 'У тебя пока не сохранена дата рождения.'), flags: MessageFlags.Ephemeral });
      } else {
        const birthdays = getBirthdayList(guild.id, 30);
        const lines = birthdays.map(entry => `**${String(entry.day).padStart(2, '0')}.${String(entry.month).padStart(2, '0')}** — <@${entry.user_id}>`);
        await interaction.reply({ content: lines.length ? bilingual(`**Member birthdays:**\n${lines.join('\n')}`, `**Дни рождения участников:**\n${lines.join('\n')}`) : bilingual('No one has added a birthday yet. Use `/birthday set`.', 'Пока никто не указал день рождения. Используй `/birthday set`.'), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      }
      return;
    }

    case 'reminder': {
      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'create') {
        const minutes = interaction.options.getInteger('minutes', true);
        const message = interaction.options.getString('message', true).trim();
        const selectedChannel = await getGuildChannelOption(guild, interaction, 'channel');
        if (!message) throw new Error('Reminder text cannot be empty. / Текст напоминания не может быть пустым.');
        let channelId: string | null = null;
        if (selectedChannel) {
          if (!isGuildTextChannel(selectedChannel)) throw new Error('A regular text channel is required for a reminder. / Для напоминания нужен обычный текстовый канал.');
          const botMember = await guild.members.fetchMe();
          const permissions = selectedChannel.permissionsFor(botMember);
          if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages])) {
            throw new Error('The bot cannot view or send messages in this channel. / У бота нет прав просматривать этот канал и отправлять туда сообщения.');
          }
          channelId = selectedChannel.id;
        }
        const dueAt = Date.now() + minutes * 60_000;
        const id = createReminder(guild.id, interaction.user.id, channelId, message, dueAt);
        await interaction.reply({ content: bilingual(`⏰ Reminder **#${id}** created. Delivery: ${channelId ? `<#${channelId}>` : 'Discord DM'}. Due: <t:${Math.floor(dueAt / 1000)}:F> (<t:${Math.floor(dueAt / 1000)}:R>).`, `⏰ Напоминание **#${id}** создано. Доставка: ${channelId ? `<#${channelId}>` : 'личное сообщение в Discord'}. Срок: <t:${Math.floor(dueAt / 1000)}:F> (<t:${Math.floor(dueAt / 1000)}:R>).`), flags: MessageFlags.Ephemeral });
      } else if (subcommand === 'list') {
        const reminders = getUserReminders(guild.id, interaction.user.id, 10);
        const linesEn = reminders.map(item => `**#${item.id}** — <t:${Math.floor(item.due_at / 1000)}:R>; ${item.channel_id ? `<#${item.channel_id}>` : 'DM'}; ${item.status === 'failed' ? '⚠️ delivery failed' : 'pending'}\n> ${item.message.slice(0, 100)}`);
        const linesRu = reminders.map(item => `**#${item.id}** — <t:${Math.floor(item.due_at / 1000)}:R>; ${item.channel_id ? `<#${item.channel_id}>` : 'ЛС'}; ${item.status === 'failed' ? '⚠️ ошибка доставки' : 'ожидает'}\n> ${item.message.slice(0, 100)}`);
        await interaction.reply({ content: reminders.length ? bilingual(`**Your reminders:**\n${linesEn.join('\n')}`, `**Твои напоминания:**\n${linesRu.join('\n')}`) : bilingual('You have no active reminders.', 'Активных напоминаний нет.'), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      } else {
        const id = interaction.options.getInteger('id', true);
        const member = await guild.members.fetch(interaction.user.id);
        const isAdmin = member.permissions.has(ADMIN);
        const cancelled = cancelReminder(id, guild.id, interaction.user.id, isAdmin);
        await interaction.reply({ content: cancelled ? bilingual(`Reminder **#${id}** cancelled.`, `Напоминание **#${id}** отменено.`) : bilingual('Reminder not found, already sent, or owned by another member.', 'Напоминание не найдено, уже отправлено или принадлежит другому участнику.'), flags: MessageFlags.Ephemeral });
      }
      return;
    }

    case 'giveaway': {
      const subcommand = interaction.options.getSubcommand();
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (subcommand === 'create') {
        const durationMinutes = interaction.options.getInteger('duration-minutes', true);
        const prize = interaction.options.getString('prize', true).trim();
        if (!prize) throw new Error('The prize name cannot be empty. / Название приза не может быть пустым.');
        const winnerCount = interaction.options.getInteger('winners', true);
        const requiredRole = interaction.options.getRole('required-role');
        const minLevel = interaction.options.getInteger('minimum-level') ?? 0;
        const settings = getSettings(guild.id);
        const { channel, created } = await resolveTextChannel(
          guild,
          await getGuildChannelOption(guild, interaction, 'channel'),
          settings.giveaways_channel_id,
          'giveaways'
        );
        setSetting(guild.id, 'giveaways_channel_id', channel.id);
        const endsAt = Date.now() + durationMinutes * 60_000;
        const giveawayId = createGiveaway({
          guildId: guild.id,
          channelId: channel.id,
          hostId: interaction.user.id,
          prize,
          winnerCount,
          endsAt,
          requiredRoleId: requiredRole?.id ?? null,
          minLevel
        });
        const embed = new EmbedBuilder()
          .setColor(COLORS.information)
          .setTitle(bilingualTitle('🎉 GIVEAWAY', '🎉 РОЗЫГРЫШ'))
          .setDescription(bilingual(
            `**Prize:** ${prize}\n**Winners:** ${winnerCount}\n**Ends:** <t:${Math.floor(endsAt / 1000)}:F> (<t:${Math.floor(endsAt / 1000)}:R>)\n**Requirement:** ${requiredRole ? `role ${requiredRole}` : 'no required role'}${minLevel > 0 ? `; minimum level **${minLevel}**` : ''}\n**Hosted by:** <@${interaction.user.id}>\n\nClick the button below to enter.`,
            `**Приз:** ${prize}\n**Победителей:** ${winnerCount}\n**Завершение:** <t:${Math.floor(endsAt / 1000)}:F> (<t:${Math.floor(endsAt / 1000)}:R>)\n**Условие:** ${requiredRole ? `роль ${requiredRole}` : 'без обязательной роли'}${minLevel > 0 ? `; уровень не ниже **${minLevel}**` : ''}\n**Организатор:** <@${interaction.user.id}>\n\nНажми кнопку ниже, чтобы участвовать.`
          ))
          .setFooter({ text: `Giveaway / Розыгрыш #${giveawayId}` })
          .setTimestamp();
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`giveaway:join:${giveawayId}`).setLabel('Enter / Участвовать').setStyle(ButtonStyle.Success).setEmoji('🎟️')
        );
        try {
          const posted = await channel.send({ embeds: [embed], components: [row] });
          setGiveawayMessage(giveawayId, posted.id);
          await interaction.editReply({ content: bilingual(`✅ Giveaway **#${giveawayId}** published: ${posted.url}${created ? ' The #giveaways channel was created automatically.' : ''}`, `✅ Розыгрыш **#${giveawayId}** опубликован: ${posted.url}${created ? ' Канал #giveaways создан автоматически.' : ''}`) });
        } catch (error) {
          cancelGiveaway(giveawayId);
          throw error;
        }
      } else if (subcommand === 'end') {
        const id = interaction.options.getInteger('id', true);
        const ended = await endGiveawayManually(client, guild.id, id);
        await interaction.editReply({ content: ended ? bilingual(`Giveaway **#${id}** ended.`, `Розыгрыш **#${id}** завершён.`) : bilingual('No active giveaway with that ID was found on this server.', 'Активный розыгрыш с таким номером не найден на этом сервере.') });
      } else {
        const active = getActiveGiveaways(guild.id, 10);
        const linesEn = active.map(item => `**#${item.id}** — ${item.prize.slice(0, 75)}; ends <t:${Math.floor(item.ends_at / 1000)}:R>; participants: ${getGiveawayEntries(item.id).length}`);
        const linesRu = active.map(item => `**#${item.id}** — ${item.prize.slice(0, 75)}; завершение <t:${Math.floor(item.ends_at / 1000)}:R>; участников: ${getGiveawayEntries(item.id).length}`);
        await interaction.editReply({ content: active.length ? bilingual(`**Active giveaways:**\n${linesEn.join('\n')}`, `**Активные розыгрыши:**\n${linesRu.join('\n')}`) : bilingual('There are no active giveaways right now.', 'Активных розыгрышей сейчас нет.') });
      }
      return;
    }

    case 'embed': {
      const subcommand = interaction.options.getSubcommand();
      if (subcommand !== 'send') throw new Error('Unsupported embed action. / Неизвестное действие Embed-конструктора.');
      const titleEn = interaction.options.getString('title-en', true).trim();
      const titleRu = interaction.options.getString('title-ru', true).trim();
      const descriptionEn = interaction.options.getString('description-en', true).trim();
      const descriptionRu = interaction.options.getString('description-ru', true).trim();
      if (!titleEn || !titleRu || !descriptionEn || !descriptionRu) throw new Error('Заполни заголовок и описание на обоих языках. / Provide both English and Russian titles and descriptions.');

      const selectedChannel = await getGuildChannelOption(guild, interaction, 'channel');
      const targetChannel = selectedChannel ?? await guild.channels.fetch(interaction.channelId).catch(() => null);
      if (!isGuildTextChannel(targetChannel)) throw new Error('Выбери обычный текстовый канал. / Select a regular text channel.');

      const botMember = await guild.members.fetchMe();
      const permissions = targetChannel.permissionsFor(botMember);
      if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
        throw new Error('У бота нет прав View Channel, Send Messages и Embed Links в выбранном канале.');
      }

      const colorName = interaction.options.getString('color') ?? 'blue';
      const embedColors: Record<string, number> = {
        green: COLORS.success,
        yellow: COLORS.information,
        blue: COLORS.blue,
        purple: COLORS.community,
        orange: COLORS.warning,
        red: COLORS.danger,
        gray: COLORS.neutral
      };
      const footerEn = interaction.options.getString('footer-en');
      const footerRu = interaction.options.getString('footer-ru');
      const imageUrl = interaction.options.getString('image-url');
      const thumbnailUrl = interaction.options.getString('thumbnail-url');
      const validateHttpsUrl = (value: string | null, label: string): string | null => {
        if (!value) return null;
        let parsed: URL;
        try { parsed = new URL(value); } catch { throw new Error(`${label}: некорректная ссылка.`); }
        if (parsed.protocol !== 'https:') throw new Error(`${label}: разрешены только HTTPS-ссылки.`);
        return parsed.toString();
      };
      const safeImageUrl = validateHttpsUrl(imageUrl, 'Image URL / Ссылка изображения');
      const safeThumbnailUrl = validateHttpsUrl(thumbnailUrl, 'Thumbnail URL / Ссылка миниатюры');

      const embed = new EmbedBuilder()
        .setColor(embedColors[colorName] ?? COLORS.blue)
        .setTitle(`${titleEn} • ${titleRu}`.slice(0, 256))
        .setDescription(`🇺🇸 ${descriptionEn}\n\n🇷🇺 ${descriptionRu}`)
        .setTimestamp();
      if (footerEn || footerRu) embed.setFooter({ text: `🇺🇸 ${footerEn ?? ''} · 🇷🇺 ${footerRu ?? ''}`.slice(0, 2048) });
      if (safeImageUrl) embed.setImage(safeImageUrl);
      if (safeThumbnailUrl) embed.setThumbnail(safeThumbnailUrl);

      const posted = await targetChannel.send({ embeds: [embed], allowedMentions: { parse: [] } });
      await interaction.reply({ content: bilingual(`Embed published in <#${targetChannel.id}>: ${posted.url}`, `Embed-сообщение опубликовано в <#${targetChannel.id}>: ${posted.url}`), flags: MessageFlags.Ephemeral });
      return;
    }

    case 'automation': {
      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'keyword-add' || subcommand === 'join-add' || subcommand === 'leave-add') {
        const target = await getGuildChannelOption(guild, interaction, 'target-channel');
        if (!isGuildTextChannel(target)) throw new Error('Канал действия должен быть обычным текстовым каналом.');
        const responseEn = interaction.options.getString('response-en', true).trim();
        const responseRu = interaction.options.getString('response-ru', true).trim();
        if (!responseEn || !responseRu) throw new Error('Заполни текст на обоих языках. / Provide the response in both languages.');
        const response = `🇺🇸 ${responseEn}\n🇷🇺 ${responseRu}`;
        if (response.length > 1800) throw new Error('Общий двуязычный текст не должен превышать 1800 символов.');

        const botMember = await guild.members.fetchMe();
        const permissions = target.permissionsFor(botMember);
        if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages])) {
          throw new Error('У бота нет прав просматривать канал действия и отправлять туда сообщения.');
        }

        let triggerType: 'keyword' | 'member_join' | 'member_leave';
        let keyword: string | null = null;
        let triggerChannelId: string | null = null;
        let requiredRoleId: string | null = null;

        if (subcommand === 'keyword-add') {
          triggerType = 'keyword';
          keyword = interaction.options.getString('keyword', true).trim();
          if (keyword.length < 2 || keyword.length > 80) throw new Error('Ключевая фраза должна содержать от 2 до 80 символов.');
          const triggerChannel = await getGuildChannelOption(guild, interaction, 'trigger-channel');
          if (triggerChannel && !isGuildTextChannel(triggerChannel)) throw new Error('Канал условия должен быть текстовым.');
          triggerChannelId = triggerChannel?.id ?? null;
          const selectedRole = interaction.options.getRole('required-role');
          if (selectedRole) {
            const role = await fetchSelectedRole(guild, selectedRole);
            if (!role) throw new Error('Не удалось получить выбранную роль.');
            requiredRoleId = role.id;
          }
        } else {
          triggerType = subcommand === 'join-add' ? 'member_join' : 'member_leave';
        }

        const id = createAutomation({
          guildId: guild.id,
          triggerType,
          keyword,
          triggerChannelId,
          requiredRoleId,
          targetChannelId: target.id,
          response,
          createdBy: interaction.user.id
        });
        const triggerEn = triggerType === 'keyword'
          ? `keyword “${keyword}”${triggerChannelId ? ` in <#${triggerChannelId}>` : ''}`
          : triggerType === 'member_join' ? 'member joins' : 'member leaves';
        const triggerRu = triggerType === 'keyword'
          ? `ключевая фраза «${keyword}»${triggerChannelId ? ` в <#${triggerChannelId}>` : ''}`
          : triggerType === 'member_join' ? 'вход участника' : 'выход участника';
        await interaction.reply({ content: bilingual(`✅ Automation **#${id}** created. Trigger: ${triggerEn}. Action channel: <#${target.id}>.`, `✅ Автоматизация **#${id}** создана. Триггер: ${triggerRu}. Канал действия: <#${target.id}>.`), flags: MessageFlags.Ephemeral });
        return;
      }

      if (subcommand === 'list') {
        const automations = getAutomations(guild.id, 25);
        const linesEn = automations.map(item => `**#${item.id}** · ${item.enabled ? 'ON' : 'OFF'} · ${item.trigger_type === 'keyword' ? `keyword “${item.keyword}”${item.trigger_channel_id ? ` in <#${item.trigger_channel_id}>` : ''}${item.required_role_id ? ` · role <@&${item.required_role_id}>` : ''}` : item.trigger_type === 'member_join' ? 'member joins' : 'member leaves'} → <#${item.target_channel_id}>`);
        const linesRu = automations.map(item => `**#${item.id}** · ${item.enabled ? 'ВКЛ' : 'ВЫКЛ'} · ${item.trigger_type === 'keyword' ? `фраза «${item.keyword}»${item.trigger_channel_id ? ` в <#${item.trigger_channel_id}>` : ''}${item.required_role_id ? ` · роль <@&${item.required_role_id}>` : ''}` : item.trigger_type === 'member_join' ? 'вход участника' : 'выход участника'} → <#${item.target_channel_id}>`);
        await interaction.reply({ content: automations.length ? bilingual(`**Server automations:**\n${linesEn.join('\n')}`, `**Автоматизации сервера:**\n${linesRu.join('\n')}`) : bilingual('No automations have been created yet.', 'Автоматизации ещё не созданы.'), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      }

      const id = interaction.options.getInteger('id', true);
      if (subcommand === 'remove') {
        const removed = removeAutomation(guild.id, id);
        await interaction.reply({ content: removed ? bilingual(`Automation **#${id}** deleted.`, `Автоматизация **#${id}** удалена.`) : bilingual('Automation not found.', 'Автоматизация не найдена.'), flags: MessageFlags.Ephemeral });
        return;
      }
      if (subcommand === 'toggle') {
        const enabled = interaction.options.getBoolean('enabled', true);
        const updated = setAutomationEnabled(guild.id, id, enabled);
        await interaction.reply({ content: updated ? bilingual(`Automation **#${id}** ${enabled ? 'enabled' : 'disabled'}.`, `Автоматизация **#${id}** ${enabled ? 'включена' : 'выключена'}.`) : bilingual('Automation not found.', 'Автоматизация не найдена.'), flags: MessageFlags.Ephemeral });
        return;
      }
      throw new Error('Unknown automation subcommand. / Неизвестная подкоманда автоматизации.');
    }

    case 'poll': {
      if (!isTextChannel(interaction.channel)) throw new Error('Опрос можно создать только в текстовом канале.');
      const question = interaction.options.getString('question', true);
      const options = [1, 2, 3, 4, 5]
        .map(n => interaction.options.getString(`option-${n}`))
        .filter((value): value is string => Boolean(value));
      const description = options.map((option, i) => `${numberEmojis[i]}  ${option}`).join('\n\n');
      const embed = new EmbedBuilder().setColor(COLORS.downloads).setTitle(`📊 ${question}`).setDescription(description).setFooter({ text: bilingual(`Poll created by ${interaction.user.username}`, `Опрос создан ${interaction.user.username}`) });
      const pollMessage = await interaction.channel.send({ embeds: [embed] });
      for (let i = 0; i < options.length; i++) await pollMessage.react(numberEmojis[i]!);
      await interaction.reply({ content: bilingual(`The poll was published: ${pollMessage.url}`, `Опрос опубликован: ${pollMessage.url}`), flags: MessageFlags.Ephemeral });
      return;
    }
  }
}

export async function handleButton(interaction: import('discord.js').ButtonInteraction, client: Client): Promise<void> {
  if (!interaction.guild) {
    await interaction.reply({ content: bilingual('This button is only available in a server.', 'Кнопка доступна только на сервере.'), flags: MessageFlags.Ephemeral });
    return;
  }
  const guild = interaction.guild;

  if (interaction.customId.startsWith('suggestion:vote:')) {
    const [, , idText, direction] = interaction.customId.split(':');
    const id = Number(idText);
    if (!Number.isSafeInteger(id) || id <= 0 || (direction !== 'up' && direction !== 'down')) {
      await interaction.reply({ content: bilingual('Invalid suggestion button.', 'Некорректная кнопка предложения.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const suggestion = getCommunitySuggestion(guild.id, id);
    if (!suggestion || suggestion.channel_id !== interaction.channelId || suggestion.message_id !== interaction.message.id) {
      await interaction.reply({ content: bilingual('Suggestion not found or the button is invalid.', 'Предложение не найдено или кнопка недействительна.'), flags: MessageFlags.Ephemeral });
      return;
    }
    if (suggestion.author_id === interaction.user.id) {
      await interaction.reply({ content: bilingual('You cannot vote on your own suggestion.', 'Нельзя голосовать за собственное предложение.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const result = castCommunitySuggestionVote(guild.id, id, interaction.user.id, direction === 'up' ? 1 : -1);
    const messages = {
      voted: bilingual('Your vote has been recorded.', 'Твой голос учтён.'),
      changed: bilingual('Your vote has been changed.', 'Твой голос изменён.'),
      unchanged: bilingual('You have already selected this vote.', 'Ты уже выбрал этот вариант.'),
      closed: bilingual('Voting for this suggestion is closed.', 'Голосование по предложению закрыто.'),
      missing: bilingual('Suggestion not found.', 'Предложение не найдено.')
    } as const;
    await interaction.deferUpdate();
    const updated = getCommunitySuggestion(guild.id, id);
    if (updated) await interaction.message.edit({ embeds: [buildSuggestionEmbed(updated)], components: buildSuggestionComponents(id, updated.status === 'pending' || updated.status === 'reviewing') });
    await interaction.followUp({ content: messages[result], flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.customId.startsWith('event:join:') || interaction.customId.startsWith('event:leave:')) {
    const isJoin = interaction.customId.startsWith('event:join:');
    const id = Number(interaction.customId.split(':')[2]);
    if (!Number.isSafeInteger(id) || id <= 0) {
      await interaction.reply({ content: bilingual('Invalid event ID.', 'Некорректный номер мероприятия.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const event = getCommunityEvent(guild.id, id);
    if (!event || event.channel_id !== interaction.channelId || event.message_id !== interaction.message.id) {
      await interaction.reply({ content: bilingual('Event not found or the button is invalid.', 'Мероприятие не найдено или кнопка недействительна.'), flags: MessageFlags.Ephemeral });
      return;
    }
    if (isJoin) {
      const result = joinCommunityEvent(guild.id, id, interaction.user.id);
      const responses = {
        going: bilingual('You are registered for this event.', 'Ты записан на мероприятие.'),
        waitlist: bilingual('The event is full. You have been added to the waitlist.', 'Мест нет. Ты добавлен в лист ожидания.'),
        'already-going': bilingual('You are already registered.', 'Ты уже записан.'),
        'already-waitlist': bilingual('You are already on the waitlist.', 'Ты уже находишься в листе ожидания.'),
        closed: bilingual('Registration is closed.', 'Регистрация закрыта.'),
        missing: bilingual('Event not found.', 'Мероприятие не найдено.')
      } as const;
      await interaction.deferUpdate();
      const updated = getCommunityEvent(guild.id, id);
      if (updated) await interaction.message.edit({ embeds: [buildEventEmbed(updated)], components: buildEventComponents(id, updated.status === 'scheduled' || updated.status === 'live') });
      await interaction.followUp({ content: responses[result], flags: MessageFlags.Ephemeral });
    } else {
      const result = leaveCommunityEvent(guild.id, id, interaction.user.id);
      await interaction.deferUpdate();
      const updated = getCommunityEvent(guild.id, id);
      if (updated) await interaction.message.edit({ embeds: [buildEventEmbed(updated)], components: buildEventComponents(id, updated.status === 'scheduled' || updated.status === 'live') });
      const responses = {
        left: bilingual('You have left the event.', 'Ты отменил участие в мероприятии.'),
        'not-joined': bilingual('You are not registered for this event.', 'Ты не записан на это мероприятие.'),
        closed: bilingual('Registration is closed.', 'Регистрация закрыта.'),
        missing: bilingual('Event not found.', 'Мероприятие не найдено.')
      } as const;
      await interaction.followUp({ content: responses[result.result], flags: MessageFlags.Ephemeral });
      if (result.promotedUserId) {
        const promoted = await client.users.fetch(result.promotedUserId).catch(() => null);
        if (promoted) await promoted.send(bilingual(`A place opened up and you have been moved from the waitlist to the attendee list for **${event.title_en}**.`, `Освободилось место, и ты переведён из листа ожидания в список участников мероприятия **${event.title_ru}**.`)).catch(() => null);
      }
    }
    return;
  }

  if (interaction.customId.startsWith('giveaway:join:')) {
    const id = Number(interaction.customId.slice('giveaway:join:'.length));
    if (!Number.isSafeInteger(id) || id <= 0) {
      await interaction.reply({ content: bilingual('Invalid giveaway ID.', 'Некорректный номер розыгрыша.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const giveaway = getGiveaway(id);
    if (!giveaway || giveaway.guild_id !== guild.id || giveaway.channel_id !== interaction.channelId || giveaway.message_id !== interaction.message.id) {
      await interaction.reply({ content: bilingual('This giveaway was not found or the button is invalid.', 'Этот розыгрыш не найден или кнопка недействительна.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const member = await guild.members.fetch(interaction.user.id);
    if (giveaway.required_role_id && !member.roles.cache.has(giveaway.required_role_id)) {
      await interaction.reply({ content: bilingual(`You need the <@&${giveaway.required_role_id}> role to enter.`, `Для участия нужна роль <@&${giveaway.required_role_id}>.`), flags: MessageFlags.Ephemeral });
      return;
    }
    if (giveaway.min_level > 0) {
      const level = Math.floor(Math.sqrt(getXp(guild.id, interaction.user.id) / 100));
      if (level < giveaway.min_level) {
        await interaction.reply({ content: bilingual(`You need to be at least level ${giveaway.min_level} to enter. Your level: ${level}.`, `Для участия нужен минимум ${giveaway.min_level} уровень. Твой уровень: ${level}.`), flags: MessageFlags.Ephemeral });
        return;
      }
    }
    const result = enterGiveaway(id, guild.id, interaction.user.id);
    const responses = {
      entered: '🎟️ Ты участвуешь в розыгрыше! Удачи!',
      duplicate: 'Ты уже участвуешь в этом розыгрыше.',
      closed: 'Регистрация в розыгрыше уже завершена.',
      missing: 'Розыгрыш не найден.'
    } as const;
    const responsesEn = {
      entered: '🎟️ You are in! Good luck!',
      duplicate: 'You are already entered in this giveaway.',
      closed: 'Entries for this giveaway are closed.',
      missing: 'The giveaway was not found.'
    } as const;
    await interaction.reply({ content: bilingual(responsesEn[result], responses[result]), flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.customId === 'ticket:create') {
    const settings = getSettings(guild.id);
    if (!settings.ticket_category_id) {
      await interaction.reply({ content: bilingual('Tickets are not configured yet. An administrator must run `/setup tickets`.', 'Тикеты ещё не настроены. Администратор должен выполнить `/setup tickets`.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const existing = findOpenTicket(guild.id, interaction.user.id);
    if (existing) {
      await interaction.reply({ content: bilingual(`You already have an open ticket: <#${existing}>`, `У тебя уже есть открытый тикет: <#${existing}>`), flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 18) || 'user';
    const overwrites: OverwriteResolvable[] = [
      { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.AttachFiles] },
      { id: client.user!.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.AttachFiles] }
    ];
    const visibleStaffRoleIds = new Set<string>();
    if (settings.ticket_staff_role_id) {
      visibleStaffRoleIds.add(settings.ticket_staff_role_id);
      overwrites.push({ id: settings.ticket_staff_role_id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] });
    }
    await guild.roles.fetch();
    for (const role of guild.roles.cache.values()) {
      if (role.id !== guild.id && !role.managed && role.permissions.any(MODERATOR_ROLE_PERMISSIONS) && !visibleStaffRoleIds.has(role.id)) {
        visibleStaffRoleIds.add(role.id);
        overwrites.push({ id: role.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] });
      }
    }
    const channel = await guild.channels.create({
      name: `ticket-${safeName}`,
      type: ChannelType.GuildText,
      parent: settings.ticket_category_id,
      permissionOverwrites: overwrites,
      topic: bilingual(`Support ticket opened by user ${interaction.user.id}`, `Обращение пользователя ${interaction.user.id}`)
    });
    createTicket(guild.id, channel.id, interaction.user.id);
    const embed = new EmbedBuilder().setColor(COLORS.success).setTitle(bilingualTitle('Ticket opened', 'Тикет открыт'))
      .setDescription(bilingual(`Hello, ${interaction.user}! Please describe the issue in detail. The support team will reply here.`, `Привет, ${interaction.user}! Опиши проблему подробно. Команда поддержки ответит здесь.`));
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId('ticket:close').setLabel('Close / Закрыть').setStyle(ButtonStyle.Danger).setEmoji('🔒')
    );
    await channel.send({ content: settings.ticket_staff_role_id ? `<@&${settings.ticket_staff_role_id}>` : undefined, embeds: [embed], components: [row] });
    await interaction.editReply({ content: bilingual(`Your ticket has been created: ${channel}`, `Тикет создан: ${channel}`) });
    return;
  }

  if (interaction.customId === 'ticket:close') {
    const ticket = getTicket(interaction.channelId);
    if (!ticket || !interaction.channel || !interaction.channel.isTextBased() || !('messages' in interaction.channel)) {
      await interaction.reply({ content: bilingual('This ticket is already closed or the channel could not be identified.', 'Этот тикет уже закрыт или канал не распознан.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const member = await guild.members.fetch(interaction.user.id);
    const settings = getSettings(guild.id);
    const isStaff = member.permissions.has(PermissionsBitField.Flags.ManageChannels) || (settings.ticket_staff_role_id ? member.roles.cache.has(settings.ticket_staff_role_id) : false);
    if (interaction.user.id !== ticket.owner_id && !isStaff) {
      await interaction.reply({ content: bilingual('Only the ticket creator or the support team can close this ticket.', 'Закрыть тикет может его автор или команда поддержки.'), flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const messages = await interaction.channel.messages.fetch({ limit: 100 });
    const transcript = [...messages.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp)
      .map(m => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content}${m.attachments.size ? ` [Attachments / Вложения: ${[...m.attachments.values()].map(a => a.url).join(', ')}]` : ''}`)
      .join('\n');
    const logChannel = settings.ticket_log_channel_id ? await guild.channels.fetch(settings.ticket_log_channel_id).catch(() => null) : null;
    if (isTextChannel(logChannel)) {
      const attachment = new AttachmentBuilder(Buffer.from(transcript || 'No messages / Нет сообщений.', 'utf8'), { name: `ticket-${ticket.owner_id}.txt` });
      await logChannel.send({ content: bilingual(`Ticket <#${interaction.channelId}> closed by ${interaction.user}. Owner: <@${ticket.owner_id}>.`, `Тикет <#${interaction.channelId}> закрыт ${interaction.user}. Автор: <@${ticket.owner_id}>.`), files: [attachment] });
    }
    closeTicket(interaction.channelId);
    await interaction.editReply({ content: bilingual('The ticket is closed. This channel will be deleted.', 'Тикет закрыт. Канал будет удалён.') });
    await interaction.channel.delete(`Тикет закрыт пользователем ${interaction.user.tag}`);
    return;
  }

  if (interaction.customId.startsWith('rr:')) {
    const roleId = interaction.customId.slice(3);
    if (!isReactionRoleAllowed(guild.id, interaction.message.id, roleId)) {
      await interaction.reply({ content: bilingual('This button is no longer registered.', 'Эта кнопка больше не зарегистрирована.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const role = await guild.roles.fetch(roleId).catch(() => null);
    if (!role || role.managed || role.permissions.has(PermissionsBitField.Flags.Administrator)) {
      await interaction.reply({ content: bilingual('This role cannot be assigned through a button.', 'Эту роль нельзя выдавать через кнопку.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const botMember = await guild.members.fetchMe();
    if (role.position >= botMember.roles.highest.position) {
      await interaction.reply({ content: bilingual('The bot cannot manage this role. An administrator must move the bot role above it.', 'У бота нет доступа к этой роли. Администратор должен поднять роль бота выше.'), flags: MessageFlags.Ephemeral });
      return;
    }
    const member = await guild.members.fetch(interaction.user.id);
    if (member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, 'Самостоятельное снятие роли через кнопку');
      await interaction.reply({ content: bilingual(`The ${role} role has been removed.`, `Роль ${role} снята.`), flags: MessageFlags.Ephemeral });
    } else {
      await member.roles.add(roleId, 'Самостоятельное получение роли через кнопку');
      await interaction.reply({ content: bilingual(`The ${role} role has been assigned.`, `Роль ${role} выдана.`), flags: MessageFlags.Ephemeral });
    }
    return;
  }
}
