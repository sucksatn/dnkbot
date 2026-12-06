import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { env } from './config.js';

export interface GuildSettings {
  guild_id: string;
  log_channel_id: string | null;
  welcome_channel_id: string | null;
  welcome_message: string;
  goodbye_channel_id: string | null;
  goodbye_message: string;
  starter_role_id: string | null;
  invite_log_channel_id: string | null;
  ticket_category_id: string | null;
  ticket_staff_role_id: string | null;
  ticket_log_channel_id: string | null;
  ticket_panel_channel_id: string | null;
  starboard_channel_id: string | null;
  starboard_threshold: number;
  temp_voice_lobby_id: string | null;
  temp_voice_category_id: string | null;
  moderation_enabled: number;
  block_links: number;
  verification_channel_id: string | null;
  verification_message_id: string | null;
  verification_title_en: string | null;
  verification_title_ru: string | null;
  verification_description_en: string | null;
  verification_description_ru: string | null;
  unverified_role_id: string | null;
  verified_role_id: string | null;
  birthday_channel_id: string | null;
  birthday_timezone: string;
  birthday_role_id: string | null;
  giveaways_channel_id: string | null;
  guide_channel_id: string | null;
}

const dbPath = isAbsolute(env.databasePath) ? env.databasePath : resolve(process.cwd(), env.databasePath);
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    log_channel_id TEXT,
    welcome_channel_id TEXT,
    welcome_message TEXT NOT NULL DEFAULT '🇺🇸 Welcome {user} to **{server}**! You are member #{count}. Explore the channels below and say hello.\n\n🇷🇺 Добро пожаловать, {user}, на сервер **{server}**! Ты участник №{count}. Загляни в каналы ниже и поздоровайся с сообществом.',
    goodbye_channel_id TEXT,
    goodbye_message TEXT NOT NULL DEFAULT '🇺🇸 {user} has left **{server}**. We are now {count} members.\n\n🇷🇺 {user} покинул сервер **{server}**. Теперь нас {count}.',
    starter_role_id TEXT,
    invite_log_channel_id TEXT,
    ticket_category_id TEXT,
    ticket_staff_role_id TEXT,
    ticket_log_channel_id TEXT,
    ticket_panel_channel_id TEXT,
    starboard_channel_id TEXT,
    starboard_threshold INTEGER NOT NULL DEFAULT 3,
    temp_voice_lobby_id TEXT,
    temp_voice_category_id TEXT,
    moderation_enabled INTEGER NOT NULL DEFAULT 1,
    block_links INTEGER NOT NULL DEFAULT 0,
    verification_channel_id TEXT,
    verification_message_id TEXT,
    verification_title_en TEXT,
    verification_title_ru TEXT,
    verification_description_en TEXT,
    verification_description_ru TEXT,
    unverified_role_id TEXT,
    verified_role_id TEXT,
    birthday_channel_id TEXT,
    birthday_timezone TEXT NOT NULL DEFAULT 'UTC',
    birthday_role_id TEXT,
    giveaways_channel_id TEXT,
    guide_channel_id TEXT
  );

  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    case_id INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_warnings_user ON warnings(guild_id, user_id, expires_at);

  CREATE TABLE IF NOT EXISTS blocked_words (
    guild_id TEXT NOT NULL,
    word TEXT NOT NULL,
    PRIMARY KEY (guild_id, word)
  );

  CREATE TABLE IF NOT EXISTS user_xp (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS reaction_roles (
    guild_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, message_id, role_id)
  );

  CREATE TABLE IF NOT EXISTS tickets (
    guild_id TEXT NOT NULL,
    channel_id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    closed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_tickets_owner ON tickets(guild_id, owner_id, closed_at);

  CREATE TABLE IF NOT EXISTS invite_snapshot (
    guild_id TEXT NOT NULL,
    invite_code TEXT NOT NULL,
    uses INTEGER NOT NULL,
    inviter_id TEXT,
    PRIMARY KEY (guild_id, invite_code)
  );

  CREATE TABLE IF NOT EXISTS starboard_posts (
    guild_id TEXT NOT NULL,
    source_message_id TEXT NOT NULL,
    starboard_message_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, source_message_id)
  );

  CREATE TABLE IF NOT EXISTS temp_voice_channels (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    owner_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS economy_wallets (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
    daily_claim_at INTEGER,
    work_claim_at INTEGER,
    messages_total INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS economy_shop (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    description TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    UNIQUE (guild_id, role_id)
  );
  CREATE INDEX IF NOT EXISTS idx_economy_shop_guild ON economy_shop(guild_id);

  CREATE TABLE IF NOT EXISTS user_achievements (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    achievement_key TEXT NOT NULL,
    unlocked_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id, achievement_key)
  );

  CREATE TABLE IF NOT EXISTS birthdays (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_birthdays_date ON birthdays(guild_id, month, day);

  CREATE TABLE IF NOT EXISTS birthday_announcements (
    guild_id TEXT NOT NULL,
    local_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, local_date)
  );

  CREATE TABLE IF NOT EXISTS birthday_role_assignments (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    remove_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_birthday_role_remove ON birthday_role_assignments(remove_at);

  CREATE TABLE IF NOT EXISTS giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    host_id TEXT NOT NULL,
    prize TEXT NOT NULL,
    winner_count INTEGER NOT NULL CHECK (winner_count BETWEEN 1 AND 10),
    ends_at INTEGER NOT NULL,
    required_role_id TEXT,
    min_level INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ending', 'ended', 'cancelled')),
    winner_ids TEXT,
    created_at INTEGER NOT NULL,
    ended_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_giveaways_due ON giveaways(status, ends_at);

  CREATE TABLE IF NOT EXISTS giveaway_entries (
    giveaway_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    entered_at INTEGER NOT NULL,
    PRIMARY KEY (giveaway_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_giveaway_entries_giveaway ON giveaway_entries(giveaway_id);

  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_id TEXT,
    message TEXT NOT NULL,
    due_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'cancelled')),
    created_at INTEGER NOT NULL,
    claimed_at INTEGER,
    sent_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(status, due_at);
  CREATE INDEX IF NOT EXISTS idx_reminders_user ON reminders(guild_id, user_id, status);

  CREATE TABLE IF NOT EXISTS automations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('keyword', 'member_join', 'member_leave')),
    keyword TEXT,
    trigger_channel_id TEXT,
    required_role_id TEXT,
    target_channel_id TEXT NOT NULL,
    response TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_automations_guild_enabled ON automations(guild_id, enabled, trigger_type);

  CREATE TABLE IF NOT EXISTS server_counters (
    guild_id TEXT NOT NULL,
    counter_type TEXT NOT NULL CHECK (counter_type IN ('members', 'boosts', 'voice')),
    channel_id TEXT NOT NULL,
    category_id TEXT,
    last_value INTEGER NOT NULL DEFAULT -1,
    original_name TEXT,
    managed_channel INTEGER NOT NULL DEFAULT 1 CHECK (managed_channel IN (0, 1)),
    managed_category INTEGER NOT NULL DEFAULT 0 CHECK (managed_category IN (0, 1)),
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, counter_type),
    UNIQUE (channel_id)
  );

  CREATE TABLE IF NOT EXISTS level_role_rewards (
    guild_id TEXT NOT NULL,
    level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 1000),
    role_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, level),
    UNIQUE (guild_id, role_id)
  );

  CREATE TABLE IF NOT EXISTS voice_xp_awards (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    last_award_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`);

// Security Update v1.0: persistent protection settings, moderation cases, appeals and lockdown backups.
db.exec(`
  CREATE TABLE IF NOT EXISTS security_settings (
    guild_id TEXT PRIMARY KEY,
    raid_enabled INTEGER NOT NULL DEFAULT 0 CHECK (raid_enabled IN (0, 1)),
    raid_threshold INTEGER NOT NULL DEFAULT 8 CHECK (raid_threshold BETWEEN 3 AND 50),
    raid_window_seconds INTEGER NOT NULL DEFAULT 15 CHECK (raid_window_seconds BETWEEN 5 AND 60),
    raid_cooldown_minutes INTEGER NOT NULL DEFAULT 10 CHECK (raid_cooldown_minutes BETWEEN 1 AND 120),
    raid_auto_lockdown INTEGER NOT NULL DEFAULT 0 CHECK (raid_auto_lockdown IN (0, 1)),
    antinuke_enabled INTEGER NOT NULL DEFAULT 0 CHECK (antinuke_enabled IN (0, 1)),
    antinuke_threshold INTEGER NOT NULL DEFAULT 4 CHECK (antinuke_threshold BETWEEN 3 AND 20),
    antinuke_window_seconds INTEGER NOT NULL DEFAULT 15 CHECK (antinuke_window_seconds BETWEEN 5 AND 60),
    antinuke_auto_lockdown INTEGER NOT NULL DEFAULT 0 CHECK (antinuke_auto_lockdown IN (0, 1)),
    antinuke_auto_strip_roles INTEGER NOT NULL DEFAULT 0 CHECK (antinuke_auto_strip_roles IN (0, 1)),
    quarantine_role_id TEXT,
    quarantine_channel_id TEXT,
    quarantine_staff_role_id TEXT,
    appeals_channel_id TEXT,
    lockdown_active INTEGER NOT NULL DEFAULT 0 CHECK (lockdown_active IN (0, 1)),
    lockdown_started_at INTEGER,
    lockdown_started_by TEXT,
    raid_until INTEGER,
    antinuke_last_trigger_at INTEGER,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS security_trusted_users (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    added_by TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS security_moderation_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    target_id TEXT,
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    details_json TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'overturned')),
    created_at INTEGER NOT NULL,
    closed_at INTEGER,
    closed_by TEXT,
    closure_note TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_security_cases_guild_created ON security_moderation_cases(guild_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_security_cases_target ON security_moderation_cases(guild_id, target_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS security_appeals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    case_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    reviewed_by TEXT,
    reviewed_at INTEGER,
    review_note TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (guild_id, case_id, user_id),
    FOREIGN KEY (case_id) REFERENCES security_moderation_cases(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_security_appeals_pending ON security_appeals(guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS security_lockdown_backups (
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    states_json TEXT NOT NULL,
    backed_up_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, channel_id)
  );
`);


// Community Engagement v1.1: suggestions, voting, events and participant waitlists.
db.exec(`
  CREATE TABLE IF NOT EXISTS community_settings (
    guild_id TEXT PRIMARY KEY,
    suggestions_channel_id TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS community_suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    author_id TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_ru TEXT NOT NULL,
    description_en TEXT NOT NULL,
    description_ru TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'accepted', 'rejected', 'duplicate')),
    review_note TEXT,
    reviewed_by TEXT,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_community_suggestions_guild_status ON community_suggestions(guild_id, status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_community_suggestions_author ON community_suggestions(guild_id, author_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS community_suggestion_votes (
    suggestion_id INTEGER NOT NULL,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (suggestion_id, user_id),
    FOREIGN KEY (suggestion_id) REFERENCES community_suggestions(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_community_suggestion_votes_guild ON community_suggestion_votes(guild_id, suggestion_id);

  CREATE TABLE IF NOT EXISTS community_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    host_id TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_ru TEXT NOT NULL,
    description_en TEXT NOT NULL,
    description_ru TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 0 CHECK (capacity BETWEEN 0 AND 5000),
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'completed', 'cancelled')),
    reminder_sent INTEGER NOT NULL DEFAULT 0 CHECK (reminder_sent IN (0, 1)),
    start_notice_sent INTEGER NOT NULL DEFAULT 0 CHECK (start_notice_sent IN (0, 1)),
    completion_notice_sent INTEGER NOT NULL DEFAULT 0 CHECK (completion_notice_sent IN (0, 1)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_community_events_schedule ON community_events(status, starts_at, ends_at);
  CREATE INDEX IF NOT EXISTS idx_community_events_guild ON community_events(guild_id, status, starts_at);

  CREATE TABLE IF NOT EXISTS community_event_participants (
    event_id INTEGER NOT NULL,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('going', 'waitlist')),
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES community_events(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_community_event_participants_order ON community_event_participants(event_id, status, joined_at);
`);

const existingCommunityEventColumns = new Set(
  (db.pragma('table_info(community_events)') as Array<{ name: string }>).map(column => column.name)
);
if (!existingCommunityEventColumns.has('start_notice_sent')) {
  db.exec('ALTER TABLE community_events ADD COLUMN start_notice_sent INTEGER NOT NULL DEFAULT 0');
}
if (!existingCommunityEventColumns.has('completion_notice_sent')) {
  db.exec('ALTER TABLE community_events ADD COLUMN completion_notice_sent INTEGER NOT NULL DEFAULT 0');
}

const existingSecurityColumns = new Set(
  (db.pragma('table_info(security_settings)') as Array<{ name: string }>).map(column => column.name)
);
if (!existingSecurityColumns.has('quarantine_staff_role_id')) {
  db.exec('ALTER TABLE security_settings ADD COLUMN quarantine_staff_role_id TEXT');
}

const existingWarningColumns = new Set(
  (db.pragma('table_info(warnings)') as Array<{ name: string }>).map(column => column.name)
);
if (!existingWarningColumns.has('case_id')) {
  db.exec('ALTER TABLE warnings ADD COLUMN case_id INTEGER');
}

// Миграция уже существующей базы с ранней версии бота.
const existingSettingsColumns = new Set(
  (db.pragma('table_info(guild_settings)') as Array<{ name: string }>).map(column => column.name)
);
const existingXpColumns = new Set(
  (db.pragma('table_info(user_xp)') as Array<{ name: string }>).map(column => column.name)
);
if (!existingXpColumns.has('voice_xp')) {
  db.exec('ALTER TABLE user_xp ADD COLUMN voice_xp INTEGER NOT NULL DEFAULT 0');
}

for (const [column, sqlType] of [
  ['verification_channel_id', 'TEXT'],
  ['ticket_panel_channel_id', 'TEXT'],
  ['verification_message_id', 'TEXT'],
  ['verification_title_en', 'TEXT'],
  ['verification_title_ru', 'TEXT'],
  ['verification_description_en', 'TEXT'],
  ['verification_description_ru', 'TEXT'],
  ['unverified_role_id', 'TEXT'],
  ['verified_role_id', 'TEXT'],
  ['birthday_channel_id', 'TEXT'],
  ['birthday_timezone', "TEXT NOT NULL DEFAULT 'UTC'"],
  ['birthday_role_id', 'TEXT'],
  ['giveaways_channel_id', 'TEXT'],
  ['guide_channel_id', 'TEXT']
] as const) {
  if (!existingSettingsColumns.has(column)) {
    db.exec(`ALTER TABLE guild_settings ADD COLUMN ${column} ${sqlType}`);
  }
}

// Upgrade the untouched v0.4.0 default welcome/goodbye copy to bilingual templates.
// Custom administrator-written messages are intentionally left unchanged.
db.prepare(`
  UPDATE guild_settings
  SET welcome_message = ?
  WHERE welcome_message = ?
`).run(
  '🇺🇸 Welcome {user} to **{server}**! You are member #{count}. Explore the channels below and say hello.\n\n🇷🇺 Добро пожаловать, {user}, на сервер **{server}**! Ты участник №{count}. Загляни в каналы ниже и поздоровайся с сообществом.',
  'Добро пожаловать, {user}, на сервер {server}! Нас уже {count}.'
);
db.prepare(`
  UPDATE guild_settings
  SET goodbye_message = ?
  WHERE goodbye_message = ?
`).run(
  '🇺🇸 {user} has left **{server}**. We are now {count} members.\n\n🇷🇺 {user} покинул сервер **{server}**. Теперь нас {count}.',
  '{user} покинул сервер. Теперь нас {count}.'
);

const settingColumns: Record<Exclude<keyof GuildSettings, 'guild_id'>, string> = {
  log_channel_id: 'log_channel_id',
  welcome_channel_id: 'welcome_channel_id',
  welcome_message: 'welcome_message',
  goodbye_channel_id: 'goodbye_channel_id',
  goodbye_message: 'goodbye_message',
  starter_role_id: 'starter_role_id',
  invite_log_channel_id: 'invite_log_channel_id',
  ticket_category_id: 'ticket_category_id',
  ticket_staff_role_id: 'ticket_staff_role_id',
  ticket_log_channel_id: 'ticket_log_channel_id',
  ticket_panel_channel_id: 'ticket_panel_channel_id',
  starboard_channel_id: 'starboard_channel_id',
  starboard_threshold: 'starboard_threshold',
  temp_voice_lobby_id: 'temp_voice_lobby_id',
  temp_voice_category_id: 'temp_voice_category_id',
  moderation_enabled: 'moderation_enabled',
  block_links: 'block_links',
  verification_channel_id: 'verification_channel_id',
  verification_message_id: 'verification_message_id',
  verification_title_en: 'verification_title_en',
  verification_title_ru: 'verification_title_ru',
  verification_description_en: 'verification_description_en',
  verification_description_ru: 'verification_description_ru',
  unverified_role_id: 'unverified_role_id',
  verified_role_id: 'verified_role_id',
  birthday_channel_id: 'birthday_channel_id',
  birthday_timezone: 'birthday_timezone',
  birthday_role_id: 'birthday_role_id',
  giveaways_channel_id: 'giveaways_channel_id',
  guide_channel_id: 'guide_channel_id'
};


export interface BirthdayRecord {
  guild_id: string;
  user_id: string;
  day: number;
  month: number;
  created_at: number;
}

export interface GiveawayRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  host_id: string;
  prize: string;
  winner_count: number;
  ends_at: number;
  required_role_id: string | null;
  min_level: number;
  status: 'active' | 'ending' | 'ended' | 'cancelled';
  winner_ids: string | null;
  created_at: number;
  ended_at: number | null;
}

export interface ReminderRecord {
  id: number;
  guild_id: string;
  user_id: string;
  channel_id: string | null;
  message: string;
  due_at: number;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled';
  created_at: number;
  claimed_at: number | null;
  sent_at: number | null;
}

export function getSettings(guildId: string): GuildSettings {
  db.prepare('INSERT OR IGNORE INTO guild_settings (guild_id) VALUES (?)').run(guildId);
  return db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId) as GuildSettings;
}

export function setSetting<K extends Exclude<keyof GuildSettings, 'guild_id'>>(
  guildId: string,
  key: K,
  value: GuildSettings[K]
): void {
  const column = settingColumns[key];
  db.prepare(`
    INSERT INTO guild_settings (guild_id, ${column}) VALUES (?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET ${column} = excluded.${column}
  `).run(guildId, value);
}


export interface DashboardSummary {
  activeWarnings: number;
  openTickets: number;
  registeredBirthdays: number;
  activeGiveaways: number;
  pendingReminders: number;
  automationTotal: number;
  automationEnabled: number;
  economyUsers: number;
  xpUsers: number;
  shopItems: number;
  serverCounters: number;
  levelRewards: number;
}

export function getDashboardSummary(guildId: string): DashboardSummary {
  const now = Date.now();
  const count = (sql: string, ...params: Array<string | number>): number => {
    const row = db.prepare(sql).get(...params) as { count: number } | undefined;
    return row?.count ?? 0;
  };

  return {
    activeWarnings: count('SELECT COUNT(*) AS count FROM warnings WHERE guild_id = ? AND expires_at > ?', guildId, now),
    openTickets: count('SELECT COUNT(*) AS count FROM tickets WHERE guild_id = ? AND closed_at IS NULL', guildId),
    registeredBirthdays: count('SELECT COUNT(*) AS count FROM birthdays WHERE guild_id = ?', guildId),
    activeGiveaways: count("SELECT COUNT(*) AS count FROM giveaways WHERE guild_id = ? AND status = 'active'", guildId),
    pendingReminders: count("SELECT COUNT(*) AS count FROM reminders WHERE guild_id = ? AND status = 'pending'", guildId),
    automationTotal: count('SELECT COUNT(*) AS count FROM automations WHERE guild_id = ?', guildId),
    automationEnabled: count('SELECT COUNT(*) AS count FROM automations WHERE guild_id = ? AND enabled = 1', guildId),
    economyUsers: count('SELECT COUNT(*) AS count FROM economy_wallets WHERE guild_id = ?', guildId),
    xpUsers: count('SELECT COUNT(*) AS count FROM user_xp WHERE guild_id = ?', guildId),
    shopItems: count('SELECT COUNT(*) AS count FROM economy_shop WHERE guild_id = ?', guildId),
    serverCounters: count('SELECT COUNT(*) AS count FROM server_counters WHERE guild_id = ?', guildId),
    levelRewards: count('SELECT COUNT(*) AS count FROM level_role_rewards WHERE guild_id = ?', guildId)
  };
}

export interface AchievementDefinition {
  key: string;
  nameEn: string;
  nameRu: string;
  descriptionEn: string;
  descriptionRu: string;
  reward: number;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { key: 'first_message', nameEn: 'First message', nameRu: 'Первое сообщение', descriptionEn: 'Send your first message on the server', descriptionRu: 'Написать первое сообщение на сервере', reward: 25 },
  { key: 'messages_100', nameEn: 'Social', nameRu: 'Общительный', descriptionEn: 'Send 100 messages', descriptionRu: 'Написать 100 сообщений', reward: 100 },
  { key: 'messages_1000', nameEn: 'Chat regular', nameRu: 'Душа чата', descriptionEn: 'Send 1,000 messages', descriptionRu: 'Написать 1 000 сообщений', reward: 500 },
  { key: 'level_5', nameEn: 'Getting started', nameRu: 'Осваиваюсь', descriptionEn: 'Reach level 5', descriptionRu: 'Достичь 5 уровня', reward: 150 },
  { key: 'level_10', nameEn: 'Regular member', nameRu: 'Постоянный участник', descriptionEn: 'Reach level 10', descriptionRu: 'Достичь 10 уровня', reward: 400 },
  { key: 'level_25', nameEn: 'Community legend', nameRu: 'Легенда сообщества', descriptionEn: 'Reach level 25', descriptionRu: 'Достичь 25 уровня', reward: 1500 },
  { key: 'first_purchase', nameEn: 'First purchase', nameRu: 'Первая покупка', descriptionEn: 'Buy your first shop role', descriptionRu: 'Купить первую роль в магазине', reward: 50 }
];

export interface AchievementUnlock extends AchievementDefinition {
  unlockedAt: number;
}

function ensureWallet(guildId: string, userId: string): void {
  db.prepare('INSERT OR IGNORE INTO economy_wallets (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
}

export function getBalance(guildId: string, userId: string): number {
  ensureWallet(guildId, userId);
  return (db.prepare('SELECT coins FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { coins: number }).coins;
}

export function addCoins(guildId: string, userId: string, amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Количество монет должно быть целым неотрицательным числом.');
  ensureWallet(guildId, userId);
  db.prepare('UPDATE economy_wallets SET coins = coins + ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, userId);
  return getBalance(guildId, userId);
}

export function setBalance(guildId: string, userId: string, amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000_000) throw new Error('Баланс должен быть от 0 до 1 000 000 000 000 монет.');
  ensureWallet(guildId, userId);
  db.prepare('UPDATE economy_wallets SET coins = ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, userId);
  return amount;
}

export function removeCoins(guildId: string, userId: string, amount: number): boolean {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  ensureWallet(guildId, userId);
  return db.prepare('UPDATE economy_wallets SET coins = coins - ? WHERE guild_id = ? AND user_id = ? AND coins >= ?').run(amount, guildId, userId, amount).changes > 0;
}

export type ClaimResult =
  | { claimed: true; reward: number; balance: number; nextAt: number }
  | { claimed: false; balance: number; nextAt: number };

export function claimDaily(guildId: string, userId: string, now = Date.now()): ClaimResult {
  const reward = 150 + Math.floor(Math.random() * 101);
  return db.transaction((): ClaimResult => {
    ensureWallet(guildId, userId);
    const wallet = db.prepare('SELECT coins, daily_claim_at FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { coins: number; daily_claim_at: number | null };
    const availableAt = (wallet.daily_claim_at ?? 0) + 24 * 60 * 60 * 1000;
    if (wallet.daily_claim_at !== null && now < availableAt) {
      return { claimed: false, balance: wallet.coins, nextAt: availableAt };
    }
    db.prepare('UPDATE economy_wallets SET coins = coins + ?, daily_claim_at = ? WHERE guild_id = ? AND user_id = ?').run(reward, now, guildId, userId);
    return { claimed: true, reward, balance: wallet.coins + reward, nextAt: now + 24 * 60 * 60 * 1000 };
  })();
}

export function claimWork(guildId: string, userId: string, now = Date.now()): ClaimResult {
  const reward = 30 + Math.floor(Math.random() * 71);
  const cooldown = 60 * 60 * 1000;
  return db.transaction((): ClaimResult => {
    ensureWallet(guildId, userId);
    const wallet = db.prepare('SELECT coins, work_claim_at FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { coins: number; work_claim_at: number | null };
    const availableAt = (wallet.work_claim_at ?? 0) + cooldown;
    if (wallet.work_claim_at !== null && now < availableAt) {
      return { claimed: false, balance: wallet.coins, nextAt: availableAt };
    }
    db.prepare('UPDATE economy_wallets SET coins = coins + ?, work_claim_at = ? WHERE guild_id = ? AND user_id = ?').run(reward, now, guildId, userId);
    return { claimed: true, reward, balance: wallet.coins + reward, nextAt: now + cooldown };
  })();
}

export type TransferResult = { sent: true; senderBalance: number; recipientBalance: number } | { sent: false; senderBalance: number };

export function transferCoins(guildId: string, senderId: string, recipientId: string, amount: number): TransferResult {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Сумма перевода должна быть положительным целым числом.');
  if (senderId === recipientId) throw new Error('Нельзя переводить монеты самому себе.');
  return db.transaction((): TransferResult => {
    ensureWallet(guildId, senderId);
    ensureWallet(guildId, recipientId);
    const sender = db.prepare('SELECT coins FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, senderId) as { coins: number };
    if (sender.coins < amount) return { sent: false, senderBalance: sender.coins };
    db.prepare('UPDATE economy_wallets SET coins = coins - ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, senderId);
    db.prepare('UPDATE economy_wallets SET coins = coins + ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, recipientId);
    const recipient = db.prepare('SELECT coins FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, recipientId) as { coins: number };
    return { sent: true, senderBalance: sender.coins - amount, recipientBalance: recipient.coins };
  })();
}

export interface ShopItem {
  id: number;
  guild_id: string;
  role_id: string;
  price: number;
  description: string;
  created_at: number;
}

export function upsertShopItem(guildId: string, roleId: string, price: number, description = ''): void {
  if (!Number.isSafeInteger(price) || price <= 0 || price > 1_000_000_000) throw new Error('Цена должна быть от 1 до 1 000 000 000 монет.');
  db.prepare(`
    INSERT INTO economy_shop (guild_id, role_id, price, description, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, role_id) DO UPDATE SET price = excluded.price, description = excluded.description
  `).run(guildId, roleId, price, description.slice(0, 300), Date.now());
}

export function removeShopItem(guildId: string, roleId: string): boolean {
  return db.prepare('DELETE FROM economy_shop WHERE guild_id = ? AND role_id = ?').run(guildId, roleId).changes > 0;
}

export function getShopItems(guildId: string): ShopItem[] {
  return db.prepare('SELECT * FROM economy_shop WHERE guild_id = ? ORDER BY price ASC, id ASC').all(guildId) as ShopItem[];
}

export function debitCoins(guildId: string, userId: string, amount: number): boolean {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  ensureWallet(guildId, userId);
  return db.prepare('UPDATE economy_wallets SET coins = coins - ? WHERE guild_id = ? AND user_id = ? AND coins >= ?').run(amount, guildId, userId, amount).changes > 0;
}

export function getEconomyLeaderboard(guildId: string, limit = 10): Array<{ user_id: string; coins: number }> {
  return db.prepare('SELECT user_id, coins FROM economy_wallets WHERE guild_id = ? ORDER BY coins DESC, user_id ASC LIMIT ?').all(guildId, limit) as Array<{ user_id: string; coins: number }>;
}

function unlockAchievement(guildId: string, userId: string, key: string): AchievementUnlock | null {
  const definition = ACHIEVEMENTS.find(item => item.key === key);
  if (!definition) return null;
  const now = Date.now();
  const created = db.transaction(() => {
    ensureWallet(guildId, userId);
    const result = db.prepare('INSERT OR IGNORE INTO user_achievements (guild_id, user_id, achievement_key, unlocked_at) VALUES (?, ?, ?, ?)').run(guildId, userId, key, now);
    if (result.changes === 0) return false;
    db.prepare('UPDATE economy_wallets SET coins = coins + ? WHERE guild_id = ? AND user_id = ?').run(definition.reward, guildId, userId);
    return true;
  })();
  return created ? { ...definition, unlockedAt: now } : null;
}

export function recordMessageActivity(guildId: string, userId: string): AchievementUnlock[] {
  ensureWallet(guildId, userId);
  db.prepare('UPDATE economy_wallets SET messages_total = messages_total + 1 WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  const total = (db.prepare('SELECT messages_total FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { messages_total: number }).messages_total;
  const unlocked: AchievementUnlock[] = [];
  if (total >= 1) {
    const result = unlockAchievement(guildId, userId, 'first_message');
    if (result) unlocked.push(result);
  }
  if (total >= 100) {
    const result = unlockAchievement(guildId, userId, 'messages_100');
    if (result) unlocked.push(result);
  }
  if (total >= 1000) {
    const result = unlockAchievement(guildId, userId, 'messages_1000');
    if (result) unlocked.push(result);
  }
  return unlocked;
}

export function recordLevelAchievements(guildId: string, userId: string, level: number): AchievementUnlock[] {
  const unlocked: AchievementUnlock[] = [];
  for (const [threshold, key] of [[5, 'level_5'], [10, 'level_10'], [25, 'level_25']] as const) {
    if (level >= threshold) {
      const result = unlockAchievement(guildId, userId, key);
      if (result) unlocked.push(result);
    }
  }
  return unlocked;
}

export function recordFirstPurchaseAchievement(guildId: string, userId: string): AchievementUnlock | null {
  return unlockAchievement(guildId, userId, 'first_purchase');
}

export function getMessageCount(guildId: string, userId: string): number {
  return (db.prepare('SELECT messages_total FROM economy_wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { messages_total: number } | undefined)?.messages_total ?? 0;
}

export function getUserAchievements(guildId: string, userId: string): string[] {
  return (db.prepare('SELECT achievement_key FROM user_achievements WHERE guild_id = ? AND user_id = ? ORDER BY unlocked_at').all(guildId, userId) as Array<{ achievement_key: string }>).map(row => row.achievement_key);
}

export function refundCoins(guildId: string, userId: string, amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Некорректная сумма возврата.');
  addCoins(guildId, userId, amount);
}

export interface WarningRecord {
  id: number;
  guild_id: string;
  user_id: string;
  moderator_id: string;
  reason: string;
  created_at: number;
  expires_at: number;
  case_id: number | null;
}

export function addWarning(guildId: string, userId: string, moderatorId: string, reason: string, caseId: number | null = null): number {
  const now = Date.now();
  const result = db.prepare(`
    INSERT INTO warnings (guild_id, user_id, moderator_id, reason, created_at, expires_at, case_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(guildId, userId, moderatorId, reason, now, now + 30 * 24 * 60 * 60 * 1000, caseId);
  return Number(result.lastInsertRowid);
}

export function getActiveWarnings(guildId: string, userId: string): WarningRecord[] {
  return db.prepare(`
    SELECT * FROM warnings
    WHERE guild_id = ? AND user_id = ? AND expires_at > ?
    ORDER BY created_at DESC
  `).all(guildId, userId, Date.now()) as WarningRecord[];
}

export function clearWarnings(guildId: string, userId: string): number {
  return db.prepare('DELETE FROM warnings WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes;
}

export function deleteWarningForCase(guildId: string, caseId: number): boolean {
  return db.prepare('DELETE FROM warnings WHERE guild_id = ? AND case_id = ?').run(guildId, caseId).changes > 0;
}

export function addBlockedWord(guildId: string, word: string): void {
  db.prepare('INSERT OR IGNORE INTO blocked_words (guild_id, word) VALUES (?, ?)').run(guildId, word.toLocaleLowerCase());
}

export function removeBlockedWord(guildId: string, word: string): boolean {
  return db.prepare('DELETE FROM blocked_words WHERE guild_id = ? AND word = ?').run(guildId, word.toLocaleLowerCase()).changes > 0;
}

export function getBlockedWords(guildId: string): string[] {
  return (db.prepare('SELECT word FROM blocked_words WHERE guild_id = ? ORDER BY word').all(guildId) as Array<{ word: string }>).map(row => row.word);
}

export function addXp(guildId: string, userId: string, amount: number): number {
  db.prepare(`
    INSERT INTO user_xp (guild_id, user_id, xp) VALUES (?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET xp = xp + excluded.xp
  `).run(guildId, userId, amount);
  return getXp(guildId, userId);
}

export function getXp(guildId: string, userId: string): number {
  return (db.prepare('SELECT xp FROM user_xp WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { xp: number } | undefined)?.xp ?? 0;
}

export function getLeaderboard(guildId: string, limit = 10): Array<{ user_id: string; xp: number }> {
  return db.prepare('SELECT user_id, xp FROM user_xp WHERE guild_id = ? ORDER BY xp DESC LIMIT ?').all(guildId, limit) as Array<{ user_id: string; xp: number }>;
}

export function getVoiceXp(guildId: string, userId: string): number {
  return (db.prepare('SELECT voice_xp FROM user_xp WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { voice_xp: number } | undefined)?.voice_xp ?? 0;
}

/** Awards voice XP at most once per cooldown. The timestamp and XP increment are atomic. */
export function claimVoiceXpAward(
  guildId: string,
  userId: string,
  amount = 10,
  cooldownMs = 5 * 60_000,
  now = Date.now()
): boolean {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(cooldownMs) || cooldownMs <= 0) return false;
  return db.transaction(() => {
    const current = db.prepare('SELECT last_award_at FROM voice_xp_awards WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId) as { last_award_at: number } | undefined;
    if (!current) {
      // Start the first observed active voice interval; do not reward immediately on join/startup.
      db.prepare('INSERT INTO voice_xp_awards (guild_id, user_id, last_award_at) VALUES (?, ?, ?)').run(guildId, userId, now);
      return false;
    }
    if (now - current.last_award_at < cooldownMs) return false;
    db.prepare('UPDATE voice_xp_awards SET last_award_at = ? WHERE guild_id = ? AND user_id = ?').run(now, guildId, userId);
    db.prepare('INSERT OR IGNORE INTO user_xp (guild_id, user_id, xp, voice_xp) VALUES (?, ?, 0, 0)').run(guildId, userId);
    db.prepare('UPDATE user_xp SET xp = xp + ?, voice_xp = voice_xp + ? WHERE guild_id = ? AND user_id = ?')
      .run(amount, amount, guildId, userId);
    return true;
  })();
}

export function resetVoiceXpSession(guildId: string, userId: string): void {
  db.prepare('DELETE FROM voice_xp_awards WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

export interface LevelRoleRewardRecord {
  guild_id: string;
  level: number;
  role_id: string;
  created_at: number;
}

export function getLevelRoleRewards(guildId: string): LevelRoleRewardRecord[] {
  return db.prepare('SELECT * FROM level_role_rewards WHERE guild_id = ? ORDER BY level ASC').all(guildId) as LevelRoleRewardRecord[];
}

export function upsertLevelRoleReward(guildId: string, level: number, roleId: string): void {
  if (!Number.isSafeInteger(level) || level < 1 || level > 1000) throw new Error('Уровень должен быть от 1 до 1000.');
  const roleUsedAtAnotherLevel = db.prepare('SELECT level FROM level_role_rewards WHERE guild_id = ? AND role_id = ? AND level <> ?')
    .get(guildId, roleId, level) as { level: number } | undefined;
  if (roleUsedAtAnotherLevel) throw new Error(`Эта роль уже назначена наградой за ${roleUsedAtAnotherLevel.level} уровень.`);
  db.prepare(`
    INSERT INTO level_role_rewards (guild_id, level, role_id, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id, level) DO UPDATE SET role_id = excluded.role_id, created_at = excluded.created_at
  `).run(guildId, level, roleId, Date.now());
}

export function removeLevelRoleReward(guildId: string, level: number): boolean {
  return db.prepare('DELETE FROM level_role_rewards WHERE guild_id = ? AND level = ?').run(guildId, level).changes > 0;
}

export type ServerCounterType = 'members' | 'boosts' | 'voice';

export interface ServerCounterRecord {
  guild_id: string;
  counter_type: ServerCounterType;
  channel_id: string;
  category_id: string | null;
  last_value: number;
  original_name: string | null;
  managed_channel: number;
  managed_category: number;
  updated_at: number;
}

export function getServerCounter(guildId: string, type: ServerCounterType): ServerCounterRecord | undefined {
  return db.prepare('SELECT * FROM server_counters WHERE guild_id = ? AND counter_type = ?').get(guildId, type) as ServerCounterRecord | undefined;
}

export function getServerCounters(guildId?: string): ServerCounterRecord[] {
  if (guildId) return db.prepare('SELECT * FROM server_counters WHERE guild_id = ? ORDER BY counter_type').all(guildId) as ServerCounterRecord[];
  return db.prepare('SELECT * FROM server_counters ORDER BY guild_id, counter_type').all() as ServerCounterRecord[];
}

export function saveServerCounter(input: Omit<ServerCounterRecord, 'last_value' | 'updated_at'> & { last_value?: number }): void {
  db.prepare(`
    INSERT INTO server_counters (guild_id, counter_type, channel_id, category_id, last_value, original_name, managed_channel, managed_category, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, counter_type) DO UPDATE SET
      channel_id = excluded.channel_id, category_id = excluded.category_id, last_value = excluded.last_value,
      original_name = excluded.original_name, managed_channel = excluded.managed_channel,
      managed_category = excluded.managed_category, updated_at = excluded.updated_at
  `).run(
    input.guild_id, input.counter_type, input.channel_id, input.category_id, input.last_value ?? -1,
    input.original_name, input.managed_channel, input.managed_category, Date.now()
  );
}

export function deleteServerCounter(guildId: string, type: ServerCounterType): ServerCounterRecord | undefined {
  return db.transaction(() => {
    const current = getServerCounter(guildId, type);
    if (!current) return undefined;
    db.prepare('DELETE FROM server_counters WHERE guild_id = ? AND counter_type = ?').run(guildId, type);
    return current;
  })();
}

export function hasServerCountersInCategory(guildId: string, categoryId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM server_counters WHERE guild_id = ? AND category_id = ? LIMIT 1').get(guildId, categoryId));
}

export function saveReactionRole(guildId: string, messageId: string, roleId: string): void {
  db.prepare('INSERT OR IGNORE INTO reaction_roles (guild_id, message_id, role_id) VALUES (?, ?, ?)').run(guildId, messageId, roleId);
}

export function isReactionRoleAllowed(guildId: string, messageId: string, roleId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM reaction_roles WHERE guild_id = ? AND message_id = ? AND role_id = ?').get(guildId, messageId, roleId));
}

export function findOpenTicket(guildId: string, ownerId: string): string | undefined {
  return (db.prepare('SELECT channel_id FROM tickets WHERE guild_id = ? AND owner_id = ? AND closed_at IS NULL').get(guildId, ownerId) as { channel_id: string } | undefined)?.channel_id;
}

export function createTicket(guildId: string, channelId: string, ownerId: string): void {
  db.prepare('INSERT INTO tickets (guild_id, channel_id, owner_id, created_at) VALUES (?, ?, ?, ?)').run(guildId, channelId, ownerId, Date.now());
}

export function closeTicket(channelId: string): void {
  db.prepare('UPDATE tickets SET closed_at = ? WHERE channel_id = ? AND closed_at IS NULL').run(Date.now(), channelId);
}

export function getTicket(channelId: string): { guild_id: string; channel_id: string; owner_id: string } | undefined {
  return db.prepare('SELECT guild_id, channel_id, owner_id FROM tickets WHERE channel_id = ? AND closed_at IS NULL').get(channelId) as { guild_id: string; channel_id: string; owner_id: string } | undefined;
}

export function getInviteUses(guildId: string, code: string): number {
  return (db.prepare('SELECT uses FROM invite_snapshot WHERE guild_id = ? AND invite_code = ?').get(guildId, code) as { uses: number } | undefined)?.uses ?? 0;
}

export function saveInviteSnapshot(guildId: string, code: string, uses: number, inviterId: string | null): void {
  db.prepare(`
    INSERT INTO invite_snapshot (guild_id, invite_code, uses, inviter_id) VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id, invite_code) DO UPDATE SET uses = excluded.uses, inviter_id = excluded.inviter_id
  `).run(guildId, code, uses, inviterId);
}

export function saveStarboardPost(guildId: string, sourceId: string, boardId: string): void {
  db.prepare('INSERT OR IGNORE INTO starboard_posts (guild_id, source_message_id, starboard_message_id) VALUES (?, ?, ?)').run(guildId, sourceId, boardId);
}

export function hasStarboardPost(guildId: string, sourceId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM starboard_posts WHERE guild_id = ? AND source_message_id = ?').get(guildId, sourceId));
}

export function addTempVoice(channelId: string, guildId: string, ownerId: string): void {
  db.prepare('INSERT OR REPLACE INTO temp_voice_channels (channel_id, guild_id, owner_id) VALUES (?, ?, ?)').run(channelId, guildId, ownerId);
}

export function getTempVoice(channelId: string): { guild_id: string; owner_id: string } | undefined {
  return db.prepare('SELECT guild_id, owner_id FROM temp_voice_channels WHERE channel_id = ?').get(channelId) as { guild_id: string; owner_id: string } | undefined;
}

export function removeTempVoice(channelId: string): void {
  db.prepare('DELETE FROM temp_voice_channels WHERE channel_id = ?').run(channelId);
}


// --- Дни рождения: сохраняем только день и месяц, без года рождения. ---
export function saveBirthday(guildId: string, userId: string, day: number, month: number): void {
  db.prepare(`
    INSERT INTO birthdays (guild_id, user_id, day, month, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET day = excluded.day, month = excluded.month, created_at = excluded.created_at
  `).run(guildId, userId, day, month, Date.now());
}

export function deleteBirthday(guildId: string, userId: string): boolean {
  return db.prepare('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes > 0;
}

export function getBirthday(guildId: string, userId: string): BirthdayRecord | undefined {
  return db.prepare('SELECT * FROM birthdays WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as BirthdayRecord | undefined;
}

export function getBirthdayList(guildId: string, limit = 100): BirthdayRecord[] {
  return db.prepare('SELECT * FROM birthdays WHERE guild_id = ? ORDER BY month ASC, day ASC, user_id ASC LIMIT ?').all(guildId, limit) as BirthdayRecord[];
}

export function getBirthdaysForDate(guildId: string, day: number, month: number): BirthdayRecord[] {
  return db.prepare('SELECT * FROM birthdays WHERE guild_id = ? AND day = ? AND month = ? ORDER BY user_id').all(guildId, day, month) as BirthdayRecord[];
}

export function getBirthdayGuildSettings(): GuildSettings[] {
  return db.prepare('SELECT * FROM guild_settings WHERE birthday_channel_id IS NOT NULL').all() as GuildSettings[];
}

export function reserveBirthdayAnnouncement(guildId: string, localDate: string): boolean {
  return db.prepare('INSERT OR IGNORE INTO birthday_announcements (guild_id, local_date, created_at) VALUES (?, ?, ?)').run(guildId, localDate, Date.now()).changes > 0;
}

export function releaseBirthdayAnnouncement(guildId: string, localDate: string): void {
  db.prepare('DELETE FROM birthday_announcements WHERE guild_id = ? AND local_date = ?').run(guildId, localDate);
}

export function addBirthdayRoleAssignment(guildId: string, userId: string, roleId: string, removeAt: number): void {
  db.prepare(`
    INSERT INTO birthday_role_assignments (guild_id, user_id, role_id, remove_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET role_id = excluded.role_id, remove_at = excluded.remove_at
  `).run(guildId, userId, roleId, removeAt);
}

export function getDueBirthdayRoleAssignments(now = Date.now()): Array<{ guild_id: string; user_id: string; role_id: string }> {
  return db.prepare('SELECT guild_id, user_id, role_id FROM birthday_role_assignments WHERE remove_at <= ?').all(now) as Array<{ guild_id: string; user_id: string; role_id: string }>;
}

export function removeBirthdayRoleAssignment(guildId: string, userId: string): void {
  db.prepare('DELETE FROM birthday_role_assignments WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

// --- Розыгрыши ---
export function createGiveaway(input: {
  guildId: string; channelId: string; hostId: string; prize: string; winnerCount: number;
  endsAt: number; requiredRoleId: string | null; minLevel: number;
}): number {
  const result = db.prepare(`
    INSERT INTO giveaways (guild_id, channel_id, host_id, prize, winner_count, ends_at, required_role_id, min_level, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(input.guildId, input.channelId, input.hostId, input.prize.slice(0, 200), input.winnerCount, input.endsAt, input.requiredRoleId, input.minLevel, Date.now());
  return Number(result.lastInsertRowid);
}

export function setGiveawayMessage(id: number, messageId: string): void {
  db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(messageId, id);
}

export function cancelGiveaway(id: number): void {
  db.prepare("UPDATE giveaways SET status = 'cancelled' WHERE id = ? AND status = 'active'").run(id);
}

export function getGiveaway(id: number): GiveawayRecord | undefined {
  return db.prepare('SELECT * FROM giveaways WHERE id = ?').get(id) as GiveawayRecord | undefined;
}

export function getActiveGiveaways(guildId: string, limit = 20): GiveawayRecord[] {
  return db.prepare("SELECT * FROM giveaways WHERE guild_id = ? AND status = 'active' ORDER BY ends_at ASC LIMIT ?").all(guildId, limit) as GiveawayRecord[];
}

export function getDueGiveaways(now = Date.now()): GiveawayRecord[] {
  return db.prepare("SELECT * FROM giveaways WHERE status = 'active' AND ends_at <= ? ORDER BY ends_at ASC LIMIT 25").all(now) as GiveawayRecord[];
}

export function getEndingGiveaways(): GiveawayRecord[] {
  return db.prepare("SELECT * FROM giveaways WHERE status = 'ending' ORDER BY ends_at ASC LIMIT 25").all() as GiveawayRecord[];
}

export function enterGiveaway(id: number, guildId: string, userId: string): 'entered' | 'duplicate' | 'closed' | 'missing' {
  return db.transaction((): 'entered' | 'duplicate' | 'closed' | 'missing' => {
    const giveaway = db.prepare('SELECT status, ends_at FROM giveaways WHERE id = ? AND guild_id = ?').get(id, guildId) as { status: string; ends_at: number } | undefined;
    if (!giveaway) return 'missing';
    if (giveaway.status !== 'active' || giveaway.ends_at <= Date.now()) return 'closed';
    const result = db.prepare('INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id, entered_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return result.changes > 0 ? 'entered' : 'duplicate';
  })();
}

export function getGiveawayEntries(id: number): string[] {
  return (db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ? ORDER BY entered_at ASC').all(id) as Array<{ user_id: string }>).map(row => row.user_id);
}

export function prepareGiveawayEnd(id: number, winnerIds: string[]): boolean {
  return db.transaction(() => {
    const current = db.prepare("SELECT status FROM giveaways WHERE id = ?").get(id) as { status: string } | undefined;
    if (!current) return false;
    if (current.status === 'ending') return true;
    if (current.status !== 'active') return false;
    return db.prepare("UPDATE giveaways SET status = 'ending', winner_ids = ?, ended_at = ? WHERE id = ? AND status = 'active'")
      .run(JSON.stringify(winnerIds), Date.now(), id).changes > 0;
  })();
}

export function completeGiveaway(id: number): void {
  db.prepare("UPDATE giveaways SET status = 'ended' WHERE id = ? AND status = 'ending'").run(id);
}

// --- Напоминания ---
export function createReminder(guildId: string, userId: string, channelId: string | null, message: string, dueAt: number): number {
  const result = db.prepare(`
    INSERT INTO reminders (guild_id, user_id, channel_id, message, due_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(guildId, userId, channelId, message.slice(0, 1500), dueAt, Date.now());
  return Number(result.lastInsertRowid);
}

export function getUserReminders(guildId: string, userId: string, limit = 10): ReminderRecord[] {
  return db.prepare(`
    SELECT * FROM reminders WHERE guild_id = ? AND user_id = ? AND status IN ('pending', 'sending', 'failed')
    ORDER BY due_at ASC LIMIT ?
  `).all(guildId, userId, limit) as ReminderRecord[];
}

export function cancelReminder(id: number, guildId: string, userId: string, isAdmin: boolean): boolean {
  const result = isAdmin
    ? db.prepare("UPDATE reminders SET status = 'cancelled' WHERE id = ? AND guild_id = ? AND status IN ('pending', 'failed')").run(id, guildId)
    : db.prepare("UPDATE reminders SET status = 'cancelled' WHERE id = ? AND guild_id = ? AND user_id = ? AND status IN ('pending', 'failed')").run(id, guildId, userId);
  return result.changes > 0;
}

export function getDueReminders(now = Date.now(), limit = 25): ReminderRecord[] {
  // Освобождаем записи, которые могли остаться в sending при аварийном завершении процесса.
  db.prepare("UPDATE reminders SET status = 'pending', claimed_at = NULL WHERE status = 'sending' AND claimed_at < ?").run(now - 5 * 60_000);
  return db.prepare("SELECT * FROM reminders WHERE status = 'pending' AND due_at <= ? ORDER BY due_at ASC LIMIT ?").all(now, limit) as ReminderRecord[];
}

export function claimReminder(id: number, now = Date.now()): boolean {
  return db.prepare("UPDATE reminders SET status = 'sending', claimed_at = ? WHERE id = ? AND status = 'pending'").run(now, id).changes > 0;
}

export function finishReminder(id: number, success: boolean, now = Date.now()): void {
  db.prepare("UPDATE reminders SET status = ?, sent_at = ?, claimed_at = NULL WHERE id = ? AND status = 'sending'")
    .run(success ? 'sent' : 'failed', success ? now : null, id);
}

// --- Автоматизации: безопасные сценарии без исполняемого кода. ---
export type AutomationTriggerType = 'keyword' | 'member_join' | 'member_leave';

export interface AutomationRecord {
  id: number;
  guild_id: string;
  trigger_type: AutomationTriggerType;
  keyword: string | null;
  trigger_channel_id: string | null;
  required_role_id: string | null;
  target_channel_id: string;
  response: string;
  enabled: number;
  created_by: string;
  created_at: number;
}

export function createAutomation(input: {
  guildId: string;
  triggerType: AutomationTriggerType;
  keyword?: string | null;
  triggerChannelId?: string | null;
  requiredRoleId?: string | null;
  targetChannelId: string;
  response: string;
  createdBy: string;
}): number {
  const response = input.response.trim();
  if (!response || response.length > 1800) throw new Error('Текст действия должен содержать от 1 до 1800 символов.');
  const keyword = input.triggerType === 'keyword' ? (input.keyword ?? '').trim() : null;
  if (input.triggerType === 'keyword' && (keyword!.length < 2 || keyword!.length > 80)) {
    throw new Error('Ключевая фраза должна содержать от 2 до 80 символов.');
  }
  const existingCount = (db.prepare('SELECT COUNT(*) AS count FROM automations WHERE guild_id = ?').get(input.guildId) as { count: number }).count;
  if (existingCount >= 25) throw new Error('На сервере уже создано максимальное количество автоматизаций (25).');

  if (input.triggerType === 'keyword') {
    const existingKeywords = db.prepare(`
      SELECT keyword, trigger_channel_id FROM automations
      WHERE guild_id = ? AND trigger_type = 'keyword' AND enabled = 1
    `).all(input.guildId) as Array<{ keyword: string | null; trigger_channel_id: string | null }>;
    const duplicate = existingKeywords.some(row =>
      row.trigger_channel_id === (input.triggerChannelId ?? null) &&
      (row.keyword ?? '').toLocaleLowerCase() === keyword!.toLocaleLowerCase()
    );
    if (duplicate) throw new Error('Такая активная ключевая фраза уже настроена для этого канала.');
  }

  const result = db.prepare(`
    INSERT INTO automations (
      guild_id, trigger_type, keyword, trigger_channel_id, required_role_id,
      target_channel_id, response, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.guildId,
    input.triggerType,
    keyword,
    input.triggerChannelId ?? null,
    input.requiredRoleId ?? null,
    input.targetChannelId,
    response,
    input.createdBy,
    Date.now()
  );
  return Number(result.lastInsertRowid);
}

export function getAutomations(guildId: string, limit = 25): AutomationRecord[] {
  return db.prepare('SELECT * FROM automations WHERE guild_id = ? ORDER BY id ASC LIMIT ?').all(guildId, limit) as AutomationRecord[];
}

export function getEnabledAutomations(guildId: string, triggerType: AutomationTriggerType): AutomationRecord[] {
  return db.prepare('SELECT * FROM automations WHERE guild_id = ? AND trigger_type = ? AND enabled = 1 ORDER BY id ASC LIMIT 25')
    .all(guildId, triggerType) as AutomationRecord[];
}

export function removeAutomation(guildId: string, id: number): boolean {
  return db.prepare('DELETE FROM automations WHERE guild_id = ? AND id = ?').run(guildId, id).changes > 0;
}

export function setAutomationEnabled(guildId: string, id: number, enabled: boolean): boolean {
  return db.prepare('UPDATE automations SET enabled = ? WHERE guild_id = ? AND id = ?')
    .run(enabled ? 1 : 0, guildId, id).changes > 0;
}



// --- Security Update v1.0 ---
export interface SecuritySettings {
  guild_id: string;
  raid_enabled: number;
  raid_threshold: number;
  raid_window_seconds: number;
  raid_cooldown_minutes: number;
  raid_auto_lockdown: number;
  antinuke_enabled: number;
  antinuke_threshold: number;
  antinuke_window_seconds: number;
  antinuke_auto_lockdown: number;
  antinuke_auto_strip_roles: number;
  quarantine_role_id: string | null;
  quarantine_channel_id: string | null;
  quarantine_staff_role_id: string | null;
  appeals_channel_id: string | null;
  lockdown_active: number;
  lockdown_started_at: number | null;
  lockdown_started_by: string | null;
  raid_until: number | null;
  antinuke_last_trigger_at: number | null;
  updated_at: number;
}

export type SecuritySettingsPatch = Partial<Omit<SecuritySettings, 'guild_id' | 'updated_at'>>;

export interface SecurityCaseRecord {
  id: number;
  guild_id: string;
  target_id: string | null;
  actor_id: string;
  action: string;
  reason: string;
  details_json: string | null;
  status: 'open' | 'closed' | 'overturned';
  created_at: number;
  closed_at: number | null;
  closed_by: string | null;
  closure_note: string | null;
}

export interface SecurityAppealRecord {
  id: number;
  guild_id: string;
  case_id: number;
  user_id: string;
  message: string;
  status: 'pending' | 'accepted' | 'rejected';
  reviewed_by: string | null;
  reviewed_at: number | null;
  review_note: string | null;
  created_at: number;
}

export interface LockdownBackupRecord {
  guild_id: string;
  channel_id: string;
  states_json: string;
  backed_up_at: number;
}

const SECURITY_SETTING_COLUMNS: Record<keyof SecuritySettingsPatch, string> = {
  raid_enabled: 'raid_enabled',
  raid_threshold: 'raid_threshold',
  raid_window_seconds: 'raid_window_seconds',
  raid_cooldown_minutes: 'raid_cooldown_minutes',
  raid_auto_lockdown: 'raid_auto_lockdown',
  antinuke_enabled: 'antinuke_enabled',
  antinuke_threshold: 'antinuke_threshold',
  antinuke_window_seconds: 'antinuke_window_seconds',
  antinuke_auto_lockdown: 'antinuke_auto_lockdown',
  antinuke_auto_strip_roles: 'antinuke_auto_strip_roles',
  quarantine_role_id: 'quarantine_role_id',
  quarantine_channel_id: 'quarantine_channel_id',
  quarantine_staff_role_id: 'quarantine_staff_role_id',
  appeals_channel_id: 'appeals_channel_id',
  lockdown_active: 'lockdown_active',
  lockdown_started_at: 'lockdown_started_at',
  lockdown_started_by: 'lockdown_started_by',
  raid_until: 'raid_until',
  antinuke_last_trigger_at: 'antinuke_last_trigger_at'
};

export function getSecuritySettings(guildId: string): SecuritySettings {
  db.prepare('INSERT OR IGNORE INTO security_settings (guild_id) VALUES (?)').run(guildId);
  return db.prepare('SELECT * FROM security_settings WHERE guild_id = ?').get(guildId) as SecuritySettings;
}

export function updateSecuritySettings(guildId: string, patch: SecuritySettingsPatch): SecuritySettings {
  const entries = Object.entries(patch) as Array<[keyof SecuritySettingsPatch, SecuritySettingsPatch[keyof SecuritySettingsPatch]]>;
  if (entries.length === 0) return getSecuritySettings(guildId);
  const assignments = entries.map(([key]) => `${SECURITY_SETTING_COLUMNS[key]} = ?`).join(', ');
  const values = entries.map(([, value]) => value ?? null);
  db.prepare(`INSERT OR IGNORE INTO security_settings (guild_id) VALUES (?)`).run(guildId);
  db.prepare(`UPDATE security_settings SET ${assignments}, updated_at = ? WHERE guild_id = ?`)
    .run(...values, Date.now(), guildId);
  return getSecuritySettings(guildId);
}

export function addTrustedSecurityUser(guildId: string, userId: string, addedBy: string): boolean {
  return db.prepare(`INSERT OR IGNORE INTO security_trusted_users (guild_id, user_id, added_by, added_at) VALUES (?, ?, ?, ?)`)
    .run(guildId, userId, addedBy, Date.now()).changes > 0;
}

export function removeTrustedSecurityUser(guildId: string, userId: string): boolean {
  return db.prepare('DELETE FROM security_trusted_users WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes > 0;
}

export function isTrustedSecurityUser(guildId: string, userId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM security_trusted_users WHERE guild_id = ? AND user_id = ?').get(guildId, userId));
}

export function listTrustedSecurityUsers(guildId: string): Array<{ user_id: string; added_by: string; added_at: number }> {
  return db.prepare('SELECT user_id, added_by, added_at FROM security_trusted_users WHERE guild_id = ? ORDER BY added_at DESC')
    .all(guildId) as Array<{ user_id: string; added_by: string; added_at: number }>;
}

export function createSecurityCase(input: {
  guildId: string;
  targetId?: string | null;
  actorId: string;
  action: string;
  reason: string;
  details?: Record<string, unknown> | null;
}): number {
  const result = db.prepare(`
    INSERT INTO security_moderation_cases (guild_id, target_id, actor_id, action, reason, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(input.guildId, input.targetId ?? null, input.actorId, input.action.slice(0, 40), input.reason.slice(0, 1200), input.details ? JSON.stringify(input.details).slice(0, 8000) : null, Date.now());
  return Number(result.lastInsertRowid);
}

export function getSecurityCase(guildId: string, id: number): SecurityCaseRecord | undefined {
  return db.prepare('SELECT * FROM security_moderation_cases WHERE guild_id = ? AND id = ?').get(guildId, id) as SecurityCaseRecord | undefined;
}

export function listSecurityCases(guildId: string, targetId?: string | null, limit = 20): SecurityCaseRecord[] {
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  if (targetId) {
    return db.prepare('SELECT * FROM security_moderation_cases WHERE guild_id = ? AND target_id = ? ORDER BY id DESC LIMIT ?')
      .all(guildId, targetId, boundedLimit) as SecurityCaseRecord[];
  }
  return db.prepare('SELECT * FROM security_moderation_cases WHERE guild_id = ? ORDER BY id DESC LIMIT ?')
    .all(guildId, boundedLimit) as SecurityCaseRecord[];
}

export function closeSecurityCase(guildId: string, id: number, actorId: string, note: string, status: 'closed' | 'overturned' = 'closed'): boolean {
  return db.prepare(`UPDATE security_moderation_cases SET status = ?, closed_at = ?, closed_by = ?, closure_note = ? WHERE guild_id = ? AND id = ? AND status = 'open'`)
    .run(status, Date.now(), actorId, note.slice(0, 800), guildId, id).changes > 0;
}

export function saveLockdownBackup(guildId: string, channelId: string, states: Record<string, number>): void {
  db.prepare(`INSERT OR IGNORE INTO security_lockdown_backups (guild_id, channel_id, states_json, backed_up_at) VALUES (?, ?, ?, ?)`)
    .run(guildId, channelId, JSON.stringify(states), Date.now());
}

export function getLockdownBackups(guildId: string): LockdownBackupRecord[] {
  return db.prepare('SELECT * FROM security_lockdown_backups WHERE guild_id = ? ORDER BY backed_up_at')
    .all(guildId) as LockdownBackupRecord[];
}

export function deleteLockdownBackup(guildId: string, channelId: string): void {
  db.prepare('DELETE FROM security_lockdown_backups WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
}

export function clearLockdownBackups(guildId: string): void {
  db.prepare('DELETE FROM security_lockdown_backups WHERE guild_id = ?').run(guildId);
}

export function createSecurityAppeal(guildId: string, caseId: number, userId: string, message: string): number | null {
  const result = db.prepare(`
    INSERT OR IGNORE INTO security_appeals (guild_id, case_id, user_id, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(guildId, caseId, userId, message.trim().slice(0, 1500), Date.now());
  return result.changes ? Number(result.lastInsertRowid) : null;
}

export function getSecurityAppeal(guildId: string, id: number): SecurityAppealRecord | undefined {
  return db.prepare('SELECT * FROM security_appeals WHERE guild_id = ? AND id = ?').get(guildId, id) as SecurityAppealRecord | undefined;
}

export function listSecurityAppeals(guildId: string, status?: 'pending' | 'accepted' | 'rejected', limit = 25): SecurityAppealRecord[] {
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  if (status) return db.prepare('SELECT * FROM security_appeals WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT ?').all(guildId, status, boundedLimit) as SecurityAppealRecord[];
  return db.prepare('SELECT * FROM security_appeals WHERE guild_id = ? ORDER BY id DESC LIMIT ?').all(guildId, boundedLimit) as SecurityAppealRecord[];
}

export function reviewSecurityAppeal(guildId: string, id: number, reviewerId: string, decision: 'accepted' | 'rejected', note: string): SecurityAppealRecord | undefined {
  return db.transaction(() => {
    const appeal = db.prepare('SELECT * FROM security_appeals WHERE guild_id = ? AND id = ?').get(guildId, id) as SecurityAppealRecord | undefined;
    if (!appeal || appeal.status !== 'pending') return undefined;
    db.prepare(`UPDATE security_appeals SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE guild_id = ? AND id = ?`)
      .run(decision, reviewerId, Date.now(), note.slice(0, 800), guildId, id);
    if (decision === 'accepted') {
      db.prepare(`UPDATE security_moderation_cases SET status = 'overturned', closed_at = ?, closed_by = ?, closure_note = ? WHERE guild_id = ? AND id = ? AND status = 'open'`)
        .run(Date.now(), reviewerId, `Appeal #${id} accepted. ${note}`.slice(0, 800), guildId, appeal.case_id);
      db.prepare('DELETE FROM warnings WHERE guild_id = ? AND case_id = ?').run(guildId, appeal.case_id);
    }
    return db.prepare('SELECT * FROM security_appeals WHERE guild_id = ? AND id = ?').get(guildId, id) as SecurityAppealRecord | undefined;
  })();
}


export type CommunitySuggestionStatus = 'pending' | 'reviewing' | 'accepted' | 'rejected' | 'duplicate';
export interface CommunitySuggestionRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  author_id: string;
  title_en: string;
  title_ru: string;
  description_en: string;
  description_ru: string;
  status: CommunitySuggestionStatus;
  review_note: string | null;
  reviewed_by: string | null;
  created_at: number;
  reviewed_at: number | null;
}
export interface CommunitySuggestionCounts { upvotes: number; downvotes: number; }
export type CommunityVoteResult = 'voted' | 'changed' | 'unchanged' | 'closed' | 'missing';

export function setSuggestionsChannel(guildId: string, channelId: string | null): void {
  db.prepare(`INSERT INTO community_settings (guild_id, suggestions_channel_id, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET suggestions_channel_id = excluded.suggestions_channel_id, updated_at = excluded.updated_at`)
    .run(guildId, channelId, Date.now());
}

export function getSuggestionsChannel(guildId: string): string | null {
  const row = db.prepare('SELECT suggestions_channel_id FROM community_settings WHERE guild_id = ?').get(guildId) as { suggestions_channel_id: string | null } | undefined;
  return row?.suggestions_channel_id ?? null;
}

export function createCommunitySuggestion(input: {
  guildId: string; channelId: string; authorId: string;
  titleEn: string; titleRu: string; descriptionEn: string; descriptionRu: string;
}): number {
  const result = db.prepare(`INSERT INTO community_suggestions
    (guild_id, channel_id, author_id, title_en, title_ru, description_en, description_ru, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(input.guildId, input.channelId, input.authorId, input.titleEn.trim().slice(0, 100), input.titleRu.trim().slice(0, 100),
      input.descriptionEn.trim().slice(0, 1500), input.descriptionRu.trim().slice(0, 1500), Date.now());
  return Number(result.lastInsertRowid);
}

export function setCommunitySuggestionMessage(guildId: string, id: number, messageId: string): void {
  db.prepare('UPDATE community_suggestions SET message_id = ? WHERE guild_id = ? AND id = ?').run(messageId, guildId, id);
}

export function deleteCommunitySuggestion(guildId: string, id: number): void {
  db.prepare('DELETE FROM community_suggestions WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function getCommunitySuggestion(guildId: string, id: number): CommunitySuggestionRecord | undefined {
  return db.prepare('SELECT * FROM community_suggestions WHERE guild_id = ? AND id = ?').get(guildId, id) as CommunitySuggestionRecord | undefined;
}

export function countOpenCommunitySuggestions(guildId: string, authorId: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM community_suggestions
    WHERE guild_id = ? AND author_id = ? AND status IN ('pending', 'reviewing')`).get(guildId, authorId) as { count: number };
  return row.count;
}

export function listCommunitySuggestions(guildId: string, status?: CommunitySuggestionStatus, limit = 20): CommunitySuggestionRecord[] {
  const boundedLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  if (status) return db.prepare('SELECT * FROM community_suggestions WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT ?').all(guildId, status, boundedLimit) as CommunitySuggestionRecord[];
  return db.prepare('SELECT * FROM community_suggestions WHERE guild_id = ? ORDER BY id DESC LIMIT ?').all(guildId, boundedLimit) as CommunitySuggestionRecord[];
}

export function getCommunitySuggestionCounts(id: number): CommunitySuggestionCounts {
  const row = db.prepare(`SELECT
    SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END) AS upvotes,
    SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END) AS downvotes
    FROM community_suggestion_votes WHERE suggestion_id = ?`).get(id) as { upvotes: number | null; downvotes: number | null };
  return { upvotes: row.upvotes ?? 0, downvotes: row.downvotes ?? 0 };
}

export function castCommunitySuggestionVote(guildId: string, suggestionId: number, userId: string, vote: 1 | -1): CommunityVoteResult {
  return db.transaction(() => {
    const suggestion = db.prepare('SELECT status FROM community_suggestions WHERE guild_id = ? AND id = ?').get(guildId, suggestionId) as { status: CommunitySuggestionStatus } | undefined;
    if (!suggestion) return 'missing';
    if (suggestion.status === 'accepted' || suggestion.status === 'rejected' || suggestion.status === 'duplicate') return 'closed';
    const previous = db.prepare('SELECT vote FROM community_suggestion_votes WHERE suggestion_id = ? AND user_id = ?').get(suggestionId, userId) as { vote: number } | undefined;
    if (previous?.vote === vote) return 'unchanged';
    const now = Date.now();
    db.prepare(`INSERT INTO community_suggestion_votes (suggestion_id, guild_id, user_id, vote, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(suggestion_id, user_id) DO UPDATE SET vote = excluded.vote, updated_at = excluded.updated_at`)
      .run(suggestionId, guildId, userId, vote, now, now);
    return previous ? 'changed' : 'voted';
  })();
}

export function reviewCommunitySuggestion(guildId: string, id: number, reviewerId: string, status: Exclude<CommunitySuggestionStatus, 'pending'>, note: string): boolean {
  return db.prepare(`UPDATE community_suggestions SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
    WHERE guild_id = ? AND id = ? AND status IN ('pending', 'reviewing')`)
    .run(status, note.trim().slice(0, 800) || null, reviewerId, Date.now(), guildId, id).changes > 0;
}

export type CommunityEventStatus = 'scheduled' | 'live' | 'completed' | 'cancelled';
export interface CommunityEventRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  host_id: string;
  title_en: string;
  title_ru: string;
  description_en: string;
  description_ru: string;
  starts_at: number;
  ends_at: number;
  capacity: number;
  status: CommunityEventStatus;
  reminder_sent: number;
  start_notice_sent: number;
  completion_notice_sent: number;
  created_at: number;
  updated_at: number;
}
export interface CommunityEventCounts { going: number; waitlist: number; }
export type CommunityEventJoinResult = 'going' | 'waitlist' | 'already-going' | 'already-waitlist' | 'closed' | 'missing';
export interface CommunityEventLeaveResult { result: 'left' | 'not-joined' | 'closed' | 'missing'; promotedUserId: string | null; }

export function createCommunityEvent(input: {
  guildId: string; channelId: string; hostId: string; titleEn: string; titleRu: string;
  descriptionEn: string; descriptionRu: string; startsAt: number; endsAt: number; capacity: number;
}): number {
  const result = db.prepare(`INSERT INTO community_events
    (guild_id, channel_id, host_id, title_en, title_ru, description_en, description_ru, starts_at, ends_at, capacity, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(input.guildId, input.channelId, input.hostId, input.titleEn.trim().slice(0, 100), input.titleRu.trim().slice(0, 100),
      input.descriptionEn.trim().slice(0, 1500), input.descriptionRu.trim().slice(0, 1500), input.startsAt, input.endsAt,
      Math.max(0, Math.min(5000, Math.trunc(input.capacity))), Date.now(), Date.now());
  return Number(result.lastInsertRowid);
}

export function setCommunityEventMessage(guildId: string, id: number, messageId: string): void {
  db.prepare('UPDATE community_events SET message_id = ?, updated_at = ? WHERE guild_id = ? AND id = ?').run(messageId, Date.now(), guildId, id);
}

export function deleteCommunityEventDraft(guildId: string, id: number): void {
  db.prepare(`DELETE FROM community_events WHERE guild_id = ? AND id = ? AND message_id IS NULL`).run(guildId, id);
}

export function getCommunityEvent(guildId: string, id: number): CommunityEventRecord | undefined {
  return db.prepare('SELECT * FROM community_events WHERE guild_id = ? AND id = ?').get(guildId, id) as CommunityEventRecord | undefined;
}

export function listCommunityEvents(guildId: string, includePast = false, limit = 20): CommunityEventRecord[] {
  const boundedLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  if (includePast) return db.prepare('SELECT * FROM community_events WHERE guild_id = ? ORDER BY starts_at DESC LIMIT ?').all(guildId, boundedLimit) as CommunityEventRecord[];
  return db.prepare(`SELECT * FROM community_events WHERE guild_id = ? AND status IN ('scheduled', 'live') ORDER BY starts_at ASC LIMIT ?`).all(guildId, boundedLimit) as CommunityEventRecord[];
}

export function getCommunityEventCounts(id: number): CommunityEventCounts {
  const rows = db.prepare(`SELECT status, COUNT(*) AS count FROM community_event_participants WHERE event_id = ? GROUP BY status`).all(id) as Array<{ status: 'going' | 'waitlist'; count: number }>;
  return { going: rows.find(row => row.status === 'going')?.count ?? 0, waitlist: rows.find(row => row.status === 'waitlist')?.count ?? 0 };
}

export function getCommunityEventParticipants(id: number, status: 'going' | 'waitlist' = 'going'): string[] {
  return (db.prepare('SELECT user_id FROM community_event_participants WHERE event_id = ? AND status = ? ORDER BY joined_at ASC').all(id, status) as Array<{ user_id: string }>).map(row => row.user_id);
}

export function joinCommunityEvent(guildId: string, id: number, userId: string): CommunityEventJoinResult {
  return db.transaction(() => {
    const event = db.prepare('SELECT status, capacity FROM community_events WHERE guild_id = ? AND id = ?').get(guildId, id) as { status: CommunityEventStatus; capacity: number } | undefined;
    if (!event) return 'missing';
    if (event.status !== 'scheduled' && event.status !== 'live') return 'closed';
    const existing = db.prepare('SELECT status FROM community_event_participants WHERE event_id = ? AND user_id = ?').get(id, userId) as { status: 'going' | 'waitlist' } | undefined;
    if (existing?.status === 'going') return 'already-going';
    if (existing?.status === 'waitlist') return 'already-waitlist';
    const count = (db.prepare(`SELECT COUNT(*) AS count FROM community_event_participants WHERE event_id = ? AND status = 'going'`).get(id) as { count: number }).count;
    const status = event.capacity > 0 && count >= event.capacity ? 'waitlist' : 'going';
    db.prepare(`INSERT INTO community_event_participants (event_id, guild_id, user_id, status, joined_at) VALUES (?, ?, ?, ?, ?)`)
      .run(id, guildId, userId, status, Date.now());
    return status;
  })();
}

export function leaveCommunityEvent(guildId: string, id: number, userId: string): CommunityEventLeaveResult {
  return db.transaction((): CommunityEventLeaveResult => {
    const event = db.prepare('SELECT status, capacity FROM community_events WHERE guild_id = ? AND id = ?').get(guildId, id) as { status: CommunityEventStatus; capacity: number } | undefined;
    if (!event) return { result: 'missing', promotedUserId: null };
    if (event.status !== 'scheduled' && event.status !== 'live') return { result: 'closed', promotedUserId: null };
    const participant = db.prepare('SELECT status FROM community_event_participants WHERE event_id = ? AND user_id = ?').get(id, userId) as { status: 'going' | 'waitlist' } | undefined;
    if (!participant) return { result: 'not-joined', promotedUserId: null };
    db.prepare('DELETE FROM community_event_participants WHERE event_id = ? AND user_id = ?').run(id, userId);
    let promotedUserId: string | null = null;
    if (participant.status === 'going' && event.capacity > 0) {
      const next = db.prepare(`SELECT user_id FROM community_event_participants WHERE event_id = ? AND status = 'waitlist' ORDER BY joined_at ASC LIMIT 1`).get(id) as { user_id: string } | undefined;
      if (next) {
        db.prepare(`UPDATE community_event_participants SET status = 'going', joined_at = ? WHERE event_id = ? AND user_id = ?`).run(Date.now(), id, next.user_id);
        promotedUserId = next.user_id;
      }
    }
    return { result: 'left', promotedUserId };
  })();
}

export function cancelCommunityEvent(guildId: string, id: number): boolean {
  return db.prepare(`UPDATE community_events SET status = 'cancelled', updated_at = ? WHERE guild_id = ? AND id = ? AND status IN ('scheduled', 'live')`)
    .run(Date.now(), guildId, id).changes > 0;
}

export function getCommunityEventsDueForReminder(now = Date.now()): CommunityEventRecord[] {
  return db.prepare(`SELECT * FROM community_events WHERE status = 'scheduled' AND reminder_sent = 0 AND starts_at > ? AND starts_at <= ? ORDER BY starts_at ASC LIMIT 50`)
    .all(now, now + 15 * 60_000) as CommunityEventRecord[];
}

export function markCommunityEventReminderSent(guildId: string, id: number): void {
  db.prepare('UPDATE community_events SET reminder_sent = 1, updated_at = ? WHERE guild_id = ? AND id = ? AND reminder_sent = 0')
    .run(Date.now(), guildId, id);
}

export function getCommunityEventsToStart(now = Date.now()): CommunityEventRecord[] {
  return db.prepare(`SELECT * FROM community_events
    WHERE status IN ('scheduled', 'live') AND start_notice_sent = 0 AND starts_at <= ? AND ends_at > ?
    ORDER BY starts_at ASC LIMIT 50`).all(now, now) as CommunityEventRecord[];
}

export function markCommunityEventStartNoticeSent(guildId: string, id: number): void {
  db.prepare('UPDATE community_events SET start_notice_sent = 1, updated_at = ? WHERE guild_id = ? AND id = ? AND start_notice_sent = 0')
    .run(Date.now(), guildId, id);
}

export function markCommunityEventLive(guildId: string, id: number): boolean {
  return db.prepare(`UPDATE community_events SET status = 'live', updated_at = ? WHERE guild_id = ? AND id = ? AND status = 'scheduled'`)
    .run(Date.now(), guildId, id).changes > 0;
}

export function getCommunityEventsToComplete(now = Date.now()): CommunityEventRecord[] {
  return db.prepare(`SELECT * FROM community_events
    WHERE (status IN ('scheduled', 'live') AND ends_at <= ?) OR (status = 'completed' AND completion_notice_sent = 0)
    ORDER BY ends_at ASC LIMIT 50`).all(now) as CommunityEventRecord[];
}

export function markCommunityEventCompletionNoticeSent(guildId: string, id: number): void {
  db.prepare('UPDATE community_events SET completion_notice_sent = 1, updated_at = ? WHERE guild_id = ? AND id = ? AND completion_notice_sent = 0')
    .run(Date.now(), guildId, id);
}

export function markCommunityEventCompleted(guildId: string, id: number): boolean {
  return db.prepare(`UPDATE community_events SET status = 'completed', updated_at = ? WHERE guild_id = ? AND id = ? AND status IN ('scheduled', 'live')`)
    .run(Date.now(), guildId, id).changes > 0;
}
