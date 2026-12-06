import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  ChannelType,
  EmbedBuilder,
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildMember,
  type Role
} from 'discord.js';
import {
  createAutomation,
  getAutomations,
  getDashboardSummary,
  getLevelRoleRewards,
  getServerCounters,
  getSettings,
  getShopItems,
  getBalance,
  getXp,
  getVoiceXp,
  getMessageCount,
  getActiveWarnings,
  upsertShopItem,
  removeShopItem,
  removeAutomation,
  setAutomationEnabled,
  setSetting,
  getSecuritySettings,
  updateSecuritySettings,
  listTrustedSecurityUsers,
  addTrustedSecurityUser,
  removeTrustedSecurityUser,
  listSecurityCases,
  listSecurityAppeals,
  getLockdownBackups,
  getSecurityAppeal,
  getSecurityCase,
  reviewSecurityAppeal,
  type SecuritySettingsPatch,
  type AutomationTriggerType
} from './database.js';
import { env } from './config.js';
import { updateVerificationPanel } from './verification.js';
import { disableGuildLockdown, enableGuildLockdown, releaseQuarantinedMember } from './security.js';
import { logToGuild } from './moderation.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 64 * 1024;
const STATIC_DIR = resolve(process.cwd(), 'dashboard');
const sessions = new Map<string, { csrf: string; expiresAt: number }>();
const loginFailures = new Map<string, { count: number; resetAt: number }>();

class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  });
  res.end(JSON.stringify(data));
}

function getCookie(req: IncomingMessage, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [key, ...valueParts] = part.trim().split('=');
    if (key === name) return decodeURIComponent(valueParts.join('='));
  }
  return null;
}

function getSession(req: IncomingMessage): { id: string; csrf: string } | null {
  const id = getCookie(req, 'community_session');
  if (!id) return null;
  const session = sessions.get(id);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return null;
  }
  return { id, csrf: session.csrf };
}

function assertSameOrigin(req: IncomingMessage): void {
  const origin = req.headers.origin;
  if (!origin) return;
  const host = req.headers.host;
  if (!host || origin !== `http://${host}`) {
    throw new HttpError(403, 'Запрос отклонён: неверный источник. / Request origin rejected.');
  }
}

function assertCsrf(req: IncomingMessage, session: { id: string; csrf: string }): void {
  assertSameOrigin(req);
  const token = req.headers['x-csrf-token'];
  if (typeof token !== 'string' || token !== session.csrf) {
    throw new HttpError(403, 'Сессия устарела. Обнови страницу и попробуй снова. / Invalid CSRF token. Refresh the page.');
  }
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > MAX_BODY_BYTES) throw new HttpError(413, 'Слишком большой запрос. / Request body too large.');
    chunks.push(buffer);
  }
  if (length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Некорректный JSON. / Invalid JSON body.');
  }
}

function getGuild(client: Client, guildId: string): Guild {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) throw new HttpError(404, 'Сервер не найден среди серверов бота. / Guild is not available to the bot.');
  return guild;
}

function assertTextChannel(guild: Guild, channelId: unknown, optional = false): string | null {
  if (channelId === null || channelId === '' || channelId === undefined) {
    if (optional) return null;
    throw new HttpError(400, 'Нужно выбрать текстовый канал. / Select a text channel.');
  }
  if (typeof channelId !== 'string') throw new HttpError(400, 'Некорректный ID канала. / Invalid channel ID.');
  const channel = guild.channels.cache.get(channelId);
  if (!channel || channel.type !== ChannelType.GuildText) {
    throw new HttpError(400, 'Выбери обычный текстовый канал этого сервера. / Select a regular text channel from this server.');
  }
  return channel.id;
}

function assertOptionalRole(guild: Guild, roleId: unknown): string | null {
  if (roleId === null || roleId === '' || roleId === undefined) return null;
  if (typeof roleId !== 'string') throw new HttpError(400, 'Некорректный ID роли. / Invalid role ID.');
  const role = guild.roles.cache.get(roleId);
  if (!role || role.managed || role.id === guild.id) {
    throw new HttpError(400, 'Выбери обычную роль этого сервера. / Select a regular role from this server.');
  }
  return role.id;
}

const UNSAFE_ROLE_PERMISSIONS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.ManageWebhooks,
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ViewAuditLog,
  PermissionsBitField.Flags.ManageNicknames,
  PermissionsBitField.Flags.MuteMembers,
  PermissionsBitField.Flags.DeafenMembers,
  PermissionsBitField.Flags.MoveMembers,
  PermissionsBitField.Flags.MentionEveryone,
  PermissionsBitField.Flags.ManageGuildExpressions,
  PermissionsBitField.Flags.ManageEvents,
  PermissionsBitField.Flags.ManageThreads,
  PermissionsBitField.Flags.CreateEvents,
  PermissionsBitField.Flags.CreateGuildExpressions,
  PermissionsBitField.Flags.PinMessages,
  PermissionsBitField.Flags.BypassSlowmode,
  PermissionsBitField.Flags.CreateInstantInvite
];

function assertSafeAssignableRole(guild: Guild, roleId: unknown, botMember: GuildMember): Role {
  if (typeof roleId !== 'string') throw new HttpError(400, 'Выбери роль. / Select a role.');
  const role = guild.roles.cache.get(roleId);
  if (!role || role.id === guild.id || role.managed) {
    throw new HttpError(400, 'Эту роль нельзя назначить. / This role cannot be assigned.');
  }
  if (role.id === getSettings(guild.id).verified_role_id || role.id === getSettings(guild.id).unverified_role_id) {
    throw new HttpError(400, 'Служебные роли верификации нельзя менять здесь. / Verification roles cannot be changed here.');
  }
  if (UNSAFE_ROLE_PERMISSIONS.some(permission => role.permissions.has(permission))) {
    throw new HttpError(400, 'Роли с правами управления или модерации нельзя выдавать через панель. / Roles with management or moderation permissions cannot be assigned here.');
  }
  if (role.position >= botMember.roles.highest.position) {
    throw new HttpError(400, 'Подними роль бота выше выбранной роли. / Move the bot role above the selected role.');
  }
  return role;
}

function memberDto(member: GuildMember): Record<string, unknown> {
  const xp = getXp(member.guild.id, member.id);
  const voiceXp = getVoiceXp(member.guild.id, member.id);
  return {
    id: member.id,
    username: member.user.username,
    displayName: member.displayName,
    avatar: member.displayAvatarURL({ size: 64 }),
    isBot: member.user.bot,
    joinedAt: member.joinedTimestamp,
    roleCount: member.roles.cache.filter(role => role.id !== member.guild.id).size,
    roles: member.roles.cache.filter(role => role.id !== member.guild.id).map(role => ({ id: role.id, name: role.name, color: role.hexColor, position: role.position })),
    xp,
    voiceXp,
    messages: getMessageCount(member.guild.id, member.id),
    coins: getBalance(member.guild.id, member.id),
    activeWarnings: getActiveWarnings(member.guild.id, member.id).length
  };
}

function isHttpsUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 2000) throw new HttpError(400, 'Некорректная ссылка на изображение. / Invalid image URL.');
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Invalid URL');
    return parsed.toString();
  } catch {
    throw new HttpError(400, 'Ссылка на изображение должна быть HTTPS URL. / Image URL must use HTTPS.');
  }
}

function getMimeType(path: string): string {
  if (path.endsWith('.css')) return 'text/css; charset=utf-8';
  if (path.endsWith('.js')) return 'text/javascript; charset=utf-8';
  return 'text/html; charset=utf-8';
}

function serveStatic(res: ServerResponse, fileName: string): void {
  const allowed = new Set(['index.html', 'app.js', 'styles.css']);
  if (!allowed.has(fileName)) throw new HttpError(404, 'Not found.');
  const file = readFileSync(resolve(STATIC_DIR, fileName));
  res.writeHead(200, {
    'Content-Type': getMimeType(fileName),
    'Cache-Control': fileName === 'index.html' ? 'no-store' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com https:; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
  });
  res.end(file);
}

function applySettingsPatch(guildId: string, guild: Guild, body: Record<string, unknown>): string[] {
  const changed: string[] = [];
  const updates: Array<() => void> = [];
  const textChannelKeys = [
    'log_channel_id', 'welcome_channel_id', 'goodbye_channel_id', 'invite_log_channel_id',
    'starboard_channel_id', 'birthday_channel_id', 'guide_channel_id', 'giveaways_channel_id'
  ] as const;

  for (const key of textChannelKeys) {
    if (!(key in body)) continue;
    const value = assertTextChannel(guild, body[key], true);
    updates.push(() => setSetting(guildId, key, value));
    changed.push(key);
  }

  for (const key of ['welcome_message', 'goodbye_message'] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (typeof value !== 'string' || value.trim().length < 1 || value.length > 1800) {
      throw new HttpError(400, `${key}: текст должен содержать от 1 до 1800 символов. / Text must be 1–1800 characters.`);
    }
    const normalized = value.trim();
    updates.push(() => setSetting(guildId, key, normalized));
    changed.push(key);
  }

  if ('starboard_threshold' in body) {
    const value = body.starboard_threshold;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 50) {
      throw new HttpError(400, 'Порог starboard должен быть от 1 до 50. / Starboard threshold must be 1–50.');
    }
    updates.push(() => setSetting(guildId, 'starboard_threshold', value));
    changed.push('starboard_threshold');
  }

  for (const key of ['moderation_enabled', 'block_links'] as const) {
    if (!(key in body)) continue;
    if (typeof body[key] !== 'boolean') throw new HttpError(400, `${key} должен быть true или false. / Expected a boolean for ${key}.`);
    const normalized = body[key] ? 1 : 0;
    updates.push(() => setSetting(guildId, key, normalized));
    changed.push(key);
  }

  if ('birthday_timezone' in body) {
    const value = body.birthday_timezone;
    if (typeof value !== 'string' || value.length > 80) throw new HttpError(400, 'Некорректный часовой пояс. / Invalid timezone.');
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
    } catch {
      throw new HttpError(400, 'Укажи часовой пояс IANA, например Europe/Bucharest. / Use a valid IANA timezone.');
    }
    updates.push(() => setSetting(guildId, 'birthday_timezone', value));
    changed.push('birthday_timezone');
  }

  // Validate the full patch before the first write, avoiding partial updates on invalid input.
  for (const update of updates) update();
  return changed;
}

async function handleApi(client: Client, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const pathname = url.pathname;
  const method = req.method ?? 'GET';

  if (pathname === '/api/login' && method === 'POST') {
    const ip = req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();
    const failures = loginFailures.get(ip);
    if (failures && failures.resetAt > now && failures.count >= 5) {
      throw new HttpError(429, 'Слишком много попыток входа. Подожди 15 минут. / Too many login attempts. Try again in 15 minutes.');
    }
    const body = await readJson(req);
    const attempt = typeof body.password === 'string' ? body.password : '';
    if (attempt.length > 512 || attempt.length === 0) throw new HttpError(401, 'Неверный пароль. / Invalid password.');

    const salt = passwordSalt;
    const attemptedHash = scryptSync(attempt, salt, 64);
    if (!timingSafeEqual(attemptedHash, passwordHash)) {
      const current = failures && failures.resetAt > now ? failures : { count: 0, resetAt: now + 15 * 60 * 1000 };
      current.count++;
      loginFailures.set(ip, current);
      throw new HttpError(401, 'Неверный пароль. / Invalid password.');
    }

    loginFailures.delete(ip);
    for (const [sessionId, activeSession] of sessions) {
      if (activeSession.expiresAt <= now) sessions.delete(sessionId);
    }
    const id = randomBytes(32).toString('base64url');
    const csrf = randomBytes(24).toString('base64url');
    sessions.set(id, { csrf, expiresAt: now + SESSION_TTL_MS });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': `community_session=${encodeURIComponent(id)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    });
    res.end(JSON.stringify({ ok: true, csrf }));
    return;
  }

  const session = getSession(req);
  if (!session) throw new HttpError(401, 'Нужно войти в панель. / Login required.');

  if (pathname === '/api/me' && method === 'GET') {
    sendJson(res, 200, { ok: true, csrf: session.csrf, sessionExpiresAt: sessions.get(session.id)?.expiresAt });
    return;
  }

  if (pathname === '/api/logout' && method === 'POST') {
    assertCsrf(req, session);
    sessions.delete(session.id);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': 'community_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const readOnly = method === 'GET';
  if (!readOnly) assertCsrf(req, session);

  if (pathname === '/api/guilds' && method === 'GET') {
    const guilds = [...client.guilds.cache.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(guild => ({ id: guild.id, name: guild.name, memberCount: guild.memberCount, icon: guild.iconURL({ size: 64 }) }));
    sendJson(res, 200, { guilds });
    return;
  }

  const overviewMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/overview$/);
  if (overviewMatch && method === 'GET') {
    const guild = getGuild(client, overviewMatch[1]!);
    const channels = await guild.channels.fetch();
    const roles = await guild.roles.fetch();
    const settings = getSettings(guild.id);
    const channelOptions: Array<{ id: string; name: string; type: 'text' | 'voice' | 'category' }> = [];
    for (const channel of channels?.values() ?? []) {
      // GuildChannelManager.fetch() may contain null entries for channels
      // that could not be resolved. Ignore them before reading channel fields.
      if (!channel) continue;

      if (channel.type === ChannelType.GuildText) {
        channelOptions.push({ id: channel.id, name: channel.name, type: 'text' });
      } else if (channel.type === ChannelType.GuildVoice) {
        channelOptions.push({ id: channel.id, name: channel.name, type: 'voice' });
      } else if (channel.type === ChannelType.GuildCategory) {
        channelOptions.push({ id: channel.id, name: channel.name, type: 'category' });
      }
    }
    channelOptions.sort((a, b) => a.name.localeCompare(b.name));
    const roleOptions = [...roles.values()]
      .filter(role => role.id !== guild.id && !role.managed)
      .map(role => ({ id: role.id, name: role.name, color: role.hexColor, position: role.position }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const botMember = await guild.members.fetchMe();
    const safeShopRoles = [...roles.values()]
      .filter(role => role.id !== guild.id && !role.managed && role.position < botMember.roles.highest.position)
      .filter(role => role.id !== settings.verified_role_id && role.id !== settings.unverified_role_id)
      .filter(role => !UNSAFE_ROLE_PERMISSIONS.some(permission => role.permissions.has(permission)))
      .map(role => ({ id: role.id, name: role.name, color: role.hexColor, position: role.position }))
      .sort((a, b) => a.position - b.position);
    const shopItems = getShopItems(guild.id).map(item => ({
      ...item,
      role_name: roles.get(item.role_id)?.name ?? 'Deleted role',
      role_color: roles.get(item.role_id)?.hexColor ?? '#808080'
    }));
    sendJson(res, 200, {
      guild: { id: guild.id, name: guild.name, memberCount: guild.memberCount, boostCount: guild.premiumSubscriptionCount ?? 0, channelCount: channels?.size ?? guild.channels.cache.size, roleCount: roles.size, icon: guild.iconURL({ size: 128 }) },
      summary: getDashboardSummary(guild.id),
      settings,
      channels: channelOptions,
      roles: roleOptions,
      safeShopRoles,
      shopItems,
      automations: getAutomations(guild.id),
      counters: getServerCounters(guild.id),
      levelRewards: getLevelRoleRewards(guild.id),
      ping: Math.round(client.ws.ping)
    });
    return;
  }

  const securityMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/security$/);
  if (securityMatch && method === 'GET') {
    const guild = getGuild(client, securityMatch[1]!);
    const settings = getSecuritySettings(guild.id);
    const quarantineRole = settings.quarantine_role_id ? await guild.roles.fetch(settings.quarantine_role_id).catch(() => null) : null;
    const quarantineStaffRole = settings.quarantine_staff_role_id ? await guild.roles.fetch(settings.quarantine_staff_role_id).catch(() => null) : null;
    const quarantineChannel = settings.quarantine_channel_id ? await guild.channels.fetch(settings.quarantine_channel_id).catch(() => null) : null;
    const appealsChannel = settings.appeals_channel_id ? await guild.channels.fetch(settings.appeals_channel_id).catch(() => null) : null;
    const trustedUsers = listTrustedSecurityUsers(guild.id);
    const cases = listSecurityCases(guild.id, null, 20).map(row => ({
      id: row.id,
      target_id: row.target_id,
      actor_id: row.actor_id,
      action: row.action,
      reason: row.reason,
      status: row.status,
      created_at: row.created_at,
      closed_at: row.closed_at,
      closure_note: row.closure_note
    }));
    const appeals = listSecurityAppeals(guild.id, 'pending', 15).map(row => ({
      id: row.id,
      case_id: row.case_id,
      user_id: row.user_id,
      message: row.message,
      created_at: row.created_at
    }));
    sendJson(res, 200, {
      settings,
      trustedUsers,
      cases,
      appeals,
      quarantine: {
        role: quarantineRole ? { id: quarantineRole.id, name: quarantineRole.name } : null,
        staffRole: quarantineStaffRole ? { id: quarantineStaffRole.id, name: quarantineStaffRole.name } : null,
        channel: quarantineChannel ? { id: quarantineChannel.id, name: quarantineChannel.name } : null
      },
      appealsChannel: appealsChannel ? { id: appealsChannel.id, name: 'name' in appealsChannel ? appealsChannel.name : 'channel' } : null,
      lockdownBackupCount: getLockdownBackups(guild.id).length
    });
    return;
  }

  if (securityMatch && method === 'PATCH') {
    const guild = getGuild(client, securityMatch[1]!);
    const body = await readJson(req);
    const patch: SecuritySettingsPatch = {};
    const booleanKeys = [
      'raid_enabled', 'raid_auto_lockdown', 'antinuke_enabled',
      'antinuke_auto_lockdown', 'antinuke_auto_strip_roles'
    ] as const;
    for (const key of booleanKeys) {
      if (!(key in body)) continue;
      if (typeof body[key] !== 'boolean') throw new HttpError(400, `${key} must be a boolean.`);
      patch[key] = body[key] ? 1 : 0;
    }
    const numberLimits = [
      ['raid_threshold', 3, 50],
      ['raid_window_seconds', 5, 60],
      ['raid_cooldown_minutes', 1, 120],
      ['antinuke_threshold', 3, 20],
      ['antinuke_window_seconds', 5, 60]
    ] as const;
    for (const [key, min, max] of numberLimits) {
      if (!(key in body)) continue;
      const value = body[key];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        throw new HttpError(400, `${key} must be an integer from ${min} to ${max}.`);
      }
      patch[key] = value;
    }
    if (Object.keys(patch).length === 0) throw new HttpError(400, 'No valid security settings were provided.');
    if (patch.raid_enabled === 1) {
      const current = getSecuritySettings(guild.id);
      if (!current.quarantine_role_id || !current.quarantine_channel_id) {
        throw new HttpError(400, 'Configure quarantine first with /security quarantine-setup. / Сначала настрой карантин командой /security quarantine-setup.');
      }
    }
    if (patch.raid_enabled === 0) patch.raid_until = null;
    if (patch.antinuke_enabled === 1) {
      const botMember = await guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) {
        throw new HttpError(400, 'The bot needs View Audit Log to monitor destructive actions. / Боту нужно право View Audit Log для мониторинга разрушительных действий.');
      }
    }
    const saved = updateSecuritySettings(guild.id, patch);
    await logToGuild(guild, bilingualTitle('Security settings updated', 'Настройки безопасности обновлены'),
      `${bilingual('Changed settings', 'Изменённые параметры')}: ${Object.keys(patch).join(', ')}\n${bilingual('Updated from the local dashboard', 'Изменено через локальную панель')}.`, COLORS.blue);
    sendJson(res, 200, { ok: true, settings: saved });
    return;
  }

  const securityLockdownMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/security\/lockdown$/);
  if (securityLockdownMatch && method === 'POST') {
    const guild = getGuild(client, securityLockdownMatch[1]!);
    const body = await readJson(req);
    if (typeof body.active !== 'boolean') throw new HttpError(400, 'active must be a boolean.');
    if (body.acknowledged !== true) throw new HttpError(400, 'Explicit confirmation is required for lockdown changes.');
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 500) throw new HttpError(400, 'A reason from 1 to 500 characters is required.');
    if (body.active) {
      const count = await enableGuildLockdown(guild, client.user?.id ?? 'dashboard', reason);
      sendJson(res, 200, { ok: true, active: true, locked: count, lockdownBackupCount: getLockdownBackups(guild.id).length });
    } else {
      const result = await disableGuildLockdown(guild, client.user?.id ?? 'dashboard', reason);
      sendJson(res, 200, { ok: true, active: result.failed > 0, ...result, lockdownBackupCount: getLockdownBackups(guild.id).length });
    }
    return;
  }

  const trustedSecurityMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/security\/trusted$/);
  if (trustedSecurityMatch && method === 'POST') {
    const guild = getGuild(client, trustedSecurityMatch[1]!);
    const body = await readJson(req);
    const userId = typeof body.user_id === 'string' ? body.user_id.trim() : '';
    if (!/^\d{17,20}$/.test(userId)) throw new HttpError(400, 'Enter a valid Discord user ID.');
    if (body.action !== 'add' && body.action !== 'remove') throw new HttpError(400, 'action must be add or remove.');
    if (body.action === 'add') {
      const member = await guild.members.fetch(userId).catch(() => null);
      if (!member) throw new HttpError(404, 'That user is not a member of this server.');
      if (member.user.bot || member.id === guild.ownerId) throw new HttpError(400, 'Bots and the server owner do not need to be added to the trusted list.');
      const added = addTrustedSecurityUser(guild.id, userId, client.user?.id ?? 'dashboard');
      if (!added) throw new HttpError(409, 'This user is already trusted.');
      await logToGuild(guild, bilingualTitle('Trusted user added', 'Пользователь добавлен в доверенные'), `${bilingual('User', 'Пользователь')}: <@${userId}> (${userId})`, COLORS.success);
    } else {
      const removed = removeTrustedSecurityUser(guild.id, userId);
      if (!removed) throw new HttpError(404, 'Trusted user was not found.');
      await logToGuild(guild, bilingualTitle('Trusted user removed', 'Пользователь удалён из доверенных'), `${bilingual('User', 'Пользователь')}: ${userId}`, COLORS.warning);
    }
    sendJson(res, 200, { ok: true, trustedUsers: listTrustedSecurityUsers(guild.id) });
    return;
  }

  const securityAppealMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/security\/appeals\/([0-9]+)$/);
  if (securityAppealMatch && method === 'POST') {
    const guild = getGuild(client, securityAppealMatch[1]!);
    const appealId = Number(securityAppealMatch[2]);
    const body = await readJson(req);
    const decision = body.decision;
    if (decision !== 'accepted' && decision !== 'rejected') throw new HttpError(400, 'decision must be accepted or rejected.');
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 800) throw new HttpError(400, 'Review note must be 800 characters or fewer.');
    const appeal = getSecurityAppeal(guild.id, appealId);
    if (!appeal || appeal.status !== 'pending') throw new HttpError(404, 'Appeal not found or already reviewed.');
    const moderationCase = getSecurityCase(guild.id, appeal.case_id);
    if (!moderationCase) throw new HttpError(404, 'Linked moderation case was not found.');

    if (decision === 'accepted') {
      const targetId = moderationCase.target_id ?? appeal.user_id;
      const member = await guild.members.fetch(targetId).catch(() => null);
      if (member && moderationCase.action === 'timeout' && member.communicationDisabledUntilTimestamp) {
        await member.timeout(null, `Appeal #${appealId} accepted from local dashboard`);
      } else if (member && (moderationCase.action === 'quarantine' || moderationCase.action === 'raid_quarantine')) {
        await releaseQuarantinedMember(member, client.user?.id ?? 'dashboard', `Appeal #${appealId} accepted from local dashboard`);
      }
    }

    const reviewed = reviewSecurityAppeal(guild.id, appealId, client.user?.id ?? 'dashboard', decision, note);
    if (!reviewed) throw new HttpError(409, 'Appeal could not be updated. Refresh and try again.');
    await logToGuild(guild, bilingualTitle('Appeal reviewed from Dashboard', 'Апелляция рассмотрена через Dashboard'),
      `Appeal #${appealId} · Case #${appeal.case_id}\n${bilingual('Decision', 'Решение')}: ${decision}\n${bilingual('Member', 'Участник')}: <@${appeal.user_id}>\n${bilingual('Review note', 'Комментарий')}: ${note || '—'}`, decision === 'accepted' ? COLORS.success : COLORS.warning);
    sendJson(res, 200, { ok: true, appeal: reviewed });
    return;
  }

  const verificationMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/verification$/);
  if (verificationMatch && method === 'GET') {
    const guild = getGuild(client, verificationMatch[1]!);
    const settings = getSettings(guild.id);
    const channel = settings.verification_channel_id ? guild.channels.cache.get(settings.verification_channel_id) : null;
    const verifiedRole = settings.verified_role_id ? guild.roles.cache.get(settings.verified_role_id) : null;
    const unverifiedRole = settings.unverified_role_id ? guild.roles.cache.get(settings.unverified_role_id) : null;
    sendJson(res, 200, {
      configured: Boolean(settings.verification_channel_id && settings.verification_message_id && verifiedRole && unverifiedRole),
      channel: channel ? { id: channel.id, name: channel.name } : null,
      verifiedRole: verifiedRole ? { id: verifiedRole.id, name: verifiedRole.name, color: verifiedRole.hexColor } : null,
      unverifiedRole: unverifiedRole ? { id: unverifiedRole.id, name: unverifiedRole.name, color: unverifiedRole.hexColor } : null,
      messageUrl: settings.verification_channel_id && settings.verification_message_id
        ? `https://discord.com/channels/${guild.id}/${settings.verification_channel_id}/${settings.verification_message_id}`
        : null,
      copy: {
        titleEn: settings.verification_title_en ?? 'Verify your account',
        titleRu: settings.verification_title_ru ?? 'Подтверди свой аккаунт',
        descriptionEn: settings.verification_description_en ?? 'To confirm that you are not an automated account, react with ✅ below this message.\n\nAfter verification, the **unverified** role will be replaced with **verified**, giving you access to the regular server channels.',
        descriptionRu: settings.verification_description_ru ?? 'Чтобы подтвердить, что ты не бот, поставь реакцию ✅ под этим сообщением.\n\nПосле проверки роль **unverified** будет заменена на **verified**, и тебе откроются обычные каналы сервера.'
      }
    });
    return;
  }

  if (verificationMatch && method === 'PATCH') {
    const guild = getGuild(client, verificationMatch[1]!);
    const body = await readJson(req);
    const titleEn = typeof body.title_en === 'string' ? body.title_en.trim() : '';
    const titleRu = typeof body.title_ru === 'string' ? body.title_ru.trim() : '';
    const descriptionEn = typeof body.description_en === 'string' ? body.description_en.trim() : '';
    const descriptionRu = typeof body.description_ru === 'string' ? body.description_ru.trim() : '';
    if (!titleEn || !titleRu || titleEn.length > 110 || titleRu.length > 110) {
      throw new HttpError(400, 'Заголовки на обоих языках обязательны (до 110 символов). / Both titles are required (up to 110 characters).');
    }
    if (!descriptionEn || !descriptionRu || descriptionEn.length > 1700 || descriptionRu.length > 1700) {
      throw new HttpError(400, 'Описания на обоих языках обязательны (до 1700 символов каждое). / Both descriptions are required (up to 1700 characters each).');
    }
    const messageUrl = await updateVerificationPanel(guild, { titleEn, titleRu, descriptionEn, descriptionRu });
    await logToGuild(guild, bilingualTitle('Verification panel updated', 'Панель верификации обновлена'), bilingual('The verification message text was changed from the local dashboard. Permissions and roles were not changed.', 'Текст сообщения верификации изменён через локальную панель. Права каналов и роли не менялись.'), COLORS.blue);
    sendJson(res, 200, { ok: true, messageUrl });
    return;
  }

  const shopCollectionMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/shop$/);
  if (shopCollectionMatch && method === 'POST') {
    const guild = getGuild(client, shopCollectionMatch[1]!);
    const body = await readJson(req);
    const price = body.price;
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (typeof price !== 'number' || !Number.isSafeInteger(price) || price < 1 || price > 1_000_000_000) {
      throw new HttpError(400, 'Цена должна быть целым числом от 1 до 1 000 000 000. / Price must be an integer from 1 to 1,000,000,000.');
    }
    if (description.length > 300) throw new HttpError(400, 'Описание не должно превышать 300 символов. / Description must be 300 characters or fewer.');
    const botMember = await guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
      throw new HttpError(400, 'Боту нужно право Manage Roles. / The bot needs Manage Roles.');
    }
    const role = assertSafeAssignableRole(guild, body.role_id, botMember);
    upsertShopItem(guild.id, role.id, price, description);
    await logToGuild(guild, bilingualTitle('Shop item saved', 'Товар магазина сохранён'), `${bilingual('Role', 'Роль')}: ${role.name} (${role.id})\n${bilingual('Price', 'Цена')}: ${price} ${bilingual('coins', 'монет')}`, COLORS.information);
    const shopItems = getShopItems(guild.id).map(item => ({ ...item, role_name: guild.roles.cache.get(item.role_id)?.name ?? 'Deleted role' }));
    sendJson(res, 200, { ok: true, shopItems });
    return;
  }

  const shopItemMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/shop\/([0-9]+)$/);
  if (shopItemMatch && method === 'DELETE') {
    const guild = getGuild(client, shopItemMatch[1]!);
    const roleId = shopItemMatch[2]!;
    const removed = removeShopItem(guild.id, roleId);
    if (!removed) throw new HttpError(404, 'Товар не найден. / Shop item not found.');
    const roleName = guild.roles.cache.get(roleId)?.name ?? roleId;
    await logToGuild(guild, bilingualTitle('Shop item removed', 'Товар магазина удалён'), `${bilingual('Role', 'Роль')}: ${roleName} (${roleId})`, COLORS.neutral);
    sendJson(res, 200, { ok: true });
    return;
  }

  const membersMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/members$/);
  if (membersMatch && method === 'GET') {
    const guild = getGuild(client, membersMatch[1]!);
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
    const after = url.searchParams.get('after') ?? undefined;
    const limit = 50;
    let members: GuildMember[];
    let nextAfter: string | null = null;
    if (query) {
      if (/^\d{17,20}$/.test(query)) {
        const member = await guild.members.fetch(query).catch(() => null);
        members = member ? [member] : [];
      } else {
        const found = await guild.members.search({ query, limit: 25 }).catch(() => null);
        members = found ? [...found.values()] : [];
      }
    } else {
      const page = await guild.members.list({ limit, ...(after ? { after } : {}) });
      members = [...page.values()];
      if (members.length === limit) nextAfter = members[members.length - 1]?.id ?? null;
    }
    members = members.filter(member => member.id !== client.user?.id);
    sendJson(res, 200, { members: members.map(memberDto), nextAfter, query });
    return;
  }

  const memberItemMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/members\/([0-9]+)$/);
  if (memberItemMatch && method === 'GET') {
    const guild = getGuild(client, memberItemMatch[1]!);
    const member = await guild.members.fetch(memberItemMatch[2]!).catch(() => null);
    if (!member) throw new HttpError(404, 'Участник не найден. / Member not found.');
    const botMember = await guild.members.fetchMe();
    const assignableRoles = [...guild.roles.cache.values()]
      .filter(role => role.id !== guild.id && !role.managed && role.position < botMember.roles.highest.position)
      .filter(role => role.id !== getSettings(guild.id).verified_role_id && role.id !== getSettings(guild.id).unverified_role_id)
      .filter(role => !UNSAFE_ROLE_PERMISSIONS.some(permission => role.permissions.has(permission)))
      .map(role => ({ id: role.id, name: role.name, color: role.hexColor, position: role.position }))
      .sort((a, b) => a.position - b.position);
    sendJson(res, 200, { member: memberDto(member), assignableRoles });
    return;
  }

  const memberRolesMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/members\/([0-9]+)\/roles$/);
  if (memberRolesMatch && method === 'POST') {
    const guild = getGuild(client, memberRolesMatch[1]!);
    const member = await guild.members.fetch(memberRolesMatch[2]!).catch(() => null);
    if (!member) throw new HttpError(404, 'Участник не найден. / Member not found.');
    if (member.user.bot || member.id === guild.ownerId || UNSAFE_ROLE_PERMISSIONS.some(permission => member.permissions.has(permission))) {
      throw new HttpError(400, 'Нельзя менять роли владельца или администратора через эту страницу. / Bots, the owner and members with moderation or management permissions cannot be role-managed here.');
    }
    const botMember = await guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) throw new HttpError(400, 'Боту нужно право Manage Roles. / The bot needs Manage Roles.');
    if (member.roles.highest.position >= botMember.roles.highest.position) throw new HttpError(400, 'Участник находится выше бота в иерархии ролей. / The member is above the bot in the role hierarchy.');
    const body = await readJson(req);
    const role = assertSafeAssignableRole(guild, body.role_id, botMember);
    if (body.action === 'add') {
      await member.roles.add(role, 'Role assigned from the local Community Bot dashboard');
    } else if (body.action === 'remove') {
      await member.roles.remove(role, 'Role removed from the local Community Bot dashboard');
    } else {
      throw new HttpError(400, 'Действие должно быть add или remove. / Action must be add or remove.');
    }
    const actionText = body.action === 'add' ? bilingual('Role assigned', 'Роль выдана') : bilingual('Role removed', 'Роль снята');
    await logToGuild(guild, bilingualTitle('Dashboard role update', 'Изменение роли через панель'), `${bilingual('Member', 'Участник')}: ${member.user.tag} (${member.id})\n${bilingual('Action', 'Действие')}: ${actionText}\n${bilingual('Role', 'Роль')}: ${role.name} (${role.id})`, COLORS.blue);
    sendJson(res, 200, { ok: true, member: memberDto(await guild.members.fetch(member.id)) });
    return;
  }

  const embedCollectionMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/embeds$/);
  if (embedCollectionMatch && method === 'POST') {
    const guild = getGuild(client, embedCollectionMatch[1]!);
    const body = await readJson(req);
    const channelId = assertTextChannel(guild, body.channel_id, false)!;
    const titleEn = typeof body.title_en === 'string' ? body.title_en.trim() : '';
    const titleRu = typeof body.title_ru === 'string' ? body.title_ru.trim() : '';
    const descriptionEn = typeof body.description_en === 'string' ? body.description_en.trim() : '';
    const descriptionRu = typeof body.description_ru === 'string' ? body.description_ru.trim() : '';
    const footerEn = typeof body.footer_en === 'string' ? body.footer_en.trim() : '';
    const footerRu = typeof body.footer_ru === 'string' ? body.footer_ru.trim() : '';
    const color = typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : '#5865F2';
    if (titleEn.length > 100 || titleRu.length > 100 || (!titleEn && !titleRu)) throw new HttpError(400, 'Заголовок должен содержать до 100 символов на каждом языке. / Title is required and must be 100 characters or fewer per language.');
    if (descriptionEn.length > 1700 || descriptionRu.length > 1700 || (!descriptionEn && !descriptionRu)) throw new HttpError(400, 'Описание обязательно и не должно превышать 1700 символов на язык. / Description is required and must be 1700 characters or fewer per language.');
    if (footerEn.length > 250 || footerRu.length > 250) throw new HttpError(400, 'Подпись не должна превышать 250 символов на язык. / Footer must be 250 characters or fewer per language.');
    const imageUrl = isHttpsUrl(body.image_url);
    const thumbnailUrl = isHttpsUrl(body.thumbnail_url);
    const channel = guild.channels.cache.get(channelId);
    if (!channel || channel.type !== ChannelType.GuildText) throw new HttpError(400, 'Выбери обычный текстовый канал. / Select a regular text channel.');
    const botMember = await guild.members.fetchMe();
    const permissions = channel.permissionsFor(botMember);
    if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
      throw new HttpError(400, 'У бота нет прав View Channel, Send Messages и Embed Links в этом канале. / The bot lacks View Channel, Send Messages or Embed Links in this channel.');
    }
    const title = [titleEn ? `🇺🇸 ${titleEn}` : '', titleRu ? `🇷🇺 ${titleRu}` : ''].filter(Boolean).join(' · ');
    const description = [descriptionEn ? `🇺🇸 **English**\n${descriptionEn}` : '', descriptionRu ? `🇷🇺 **Русский**\n${descriptionRu}` : ''].filter(Boolean).join('\n\n');
    const footer = [footerEn ? `🇺🇸 ${footerEn}` : '', footerRu ? `🇷🇺 ${footerRu}` : ''].filter(Boolean).join(' · ');
    const embed = new EmbedBuilder().setColor(Number.parseInt(color.slice(1), 16)).setTitle(title).setDescription(description);
    if (footer) embed.setFooter({ text: footer });
    if (imageUrl) embed.setImage(imageUrl);
    if (thumbnailUrl) embed.setThumbnail(thumbnailUrl);
    const sent = await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    await logToGuild(guild, bilingualTitle('Embed published', 'Embed опубликован'), `${bilingual('Channel', 'Канал')}: <#${channel.id}>\n${bilingual('Message', 'Сообщение')}: ${sent.url}`, COLORS.blue);
    sendJson(res, 201, { ok: true, messageUrl: sent.url, messageId: sent.id });
    return;
  }

  const settingsMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/settings$/);
  if (settingsMatch && method === 'PATCH') {
    const guild = getGuild(client, settingsMatch[1]!);
    const body = await readJson(req);
    const changed = applySettingsPatch(guild.id, guild, body);
    sendJson(res, 200, { ok: true, changed, settings: getSettings(guild.id) });
    return;
  }

  const automationCollectionMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/automations$/);
  if (automationCollectionMatch && method === 'POST') {
    const guild = getGuild(client, automationCollectionMatch[1]!);
    const body = await readJson(req);
    const triggerType = body.trigger_type;
    if (triggerType !== 'keyword' && triggerType !== 'member_join' && triggerType !== 'member_leave') {
      throw new HttpError(400, 'Неизвестный триггер. / Unknown trigger type.');
    }
    const targetChannelId = assertTextChannel(guild, body.target_channel_id, false)!;
    const triggerChannelId = triggerType === 'keyword' && body.trigger_channel_id ? assertTextChannel(guild, body.trigger_channel_id, true) : null;
    const requiredRoleId = triggerType === 'keyword' ? assertOptionalRole(guild, body.required_role_id) : null;
    const response = typeof body.response === 'string' ? body.response.trim() : '';
    if (!response || response.length > 1800) throw new HttpError(400, 'Ответ должен содержать от 1 до 1800 символов. / Response must be 1–1800 characters.');
    if (triggerType === 'keyword' && typeof body.keyword !== 'string') throw new HttpError(400, 'Укажи ключевую фразу. / Keyword is required.');

    const destination = guild.channels.cache.get(targetChannelId);
    if (!destination || destination.type !== ChannelType.GuildText) throw new HttpError(400, 'Канал назначения недоступен. / Destination channel is unavailable.');
    const botMember = await guild.members.fetchMe();
    const permissions = destination.permissionsFor(botMember);
    if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages])) {
      throw new HttpError(400, 'У бота нет доступа к выбранному каналу. / Bot cannot send messages in the selected channel.');
    }

    let id: number;
    try {
      id = createAutomation({
        guildId: guild.id,
        triggerType: triggerType as AutomationTriggerType,
        keyword: typeof body.keyword === 'string' ? body.keyword : null,
        triggerChannelId,
        requiredRoleId,
        targetChannelId,
        response,
        createdBy: 'local-dashboard'
      });
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : 'Не удалось создать автоматизацию. / Could not create automation.');
    }
    sendJson(res, 201, { ok: true, id, automations: getAutomations(guild.id) });
    return;
  }

  const automationItemMatch = pathname.match(/^\/api\/guilds\/([0-9]+)\/automations\/([0-9]+)$/);
  if (automationItemMatch && method === 'PATCH') {
    const guildId = automationItemMatch[1]!;
    getGuild(client, guildId);
    const automationId = Number(automationItemMatch[2]);
    const body = await readJson(req);
    if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'Поле enabled должно быть логическим. / enabled must be boolean.');
    const changed = setAutomationEnabled(guildId, automationId, body.enabled);
    if (!changed) throw new HttpError(404, 'Автоматизация не найдена. / Automation not found.');
    sendJson(res, 200, { ok: true, automations: getAutomations(guildId) });
    return;
  }

  if (automationItemMatch && method === 'DELETE') {
    const guildId = automationItemMatch[1]!;
    getGuild(client, guildId);
    const changed = removeAutomation(guildId, Number(automationItemMatch[2]));
    if (!changed) throw new HttpError(404, 'Автоматизация не найдена. / Automation not found.');
    sendJson(res, 200, { ok: true, automations: getAutomations(guildId) });
    return;
  }

  throw new HttpError(404, 'API endpoint not found.');
}

const configuredPassword = env.dashboardPassword;
const generatedPassword = configuredPassword ? null : randomBytes(18).toString('base64url');
const activePassword = configuredPassword ?? generatedPassword!;
const passwordSalt = randomBytes(16);
const passwordHash = scryptSync(activePassword, passwordSalt, 64);

export function startDashboard(client: Client): void {
  const port = env.dashboardPort;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('[dashboard] DASHBOARD_PORT должен быть числом от 1024 до 65535. / Invalid dashboard port.');
    return;
  }
  if (configuredPassword && configuredPassword.length < 12) {
    console.error('[dashboard] DASHBOARD_PASSWORD должен содержать минимум 12 символов. Панель не запущена. / Dashboard password must be at least 12 characters.');
    return;
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
      if (req.method === 'GET' && url.pathname === '/') {
        serveStatic(res, 'index.html');
        return;
      }
      if (req.method === 'GET' && url.pathname === '/app.js') {
        serveStatic(res, 'app.js');
        return;
      }
      if (req.method === 'GET' && url.pathname === '/styles.css') {
        serveStatic(res, 'styles.css');
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        await handleApi(client, req, res, url);
        return;
      }
      throw new HttpError(404, 'Not found.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'Внутренняя ошибка панели. Проверь консоль бота. / Internal dashboard error.';
      if (status === 500) console.error('[dashboard]', error);
      if (!res.headersSent) sendJson(res, status, { error: message });
      else res.end();
    }
  });

  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.maxHeadersCount = 50;

  server.on('error', error => {
    console.error('[dashboard] Не удалось запустить веб-панель:', error);
    if ('code' in error && error.code === 'EADDRINUSE') {
      console.error(`[dashboard] Порт ${port} уже занят. Измени DASHBOARD_PORT в .env.`);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`[dashboard] Локальная панель: http://127.0.0.1:${port}`);
    if (generatedPassword) {
      console.log(`[dashboard] Временный пароль: ${generatedPassword}`);
      console.log('[dashboard] Чтобы сохранить пароль после перезапуска, добавь DASHBOARD_PASSWORD=... в .env. Не публикуй этот пароль.');
    } else {
      console.log('[dashboard] Пароль панели загружен из .env. Доступ только с этого компьютера.');
    }
  });
}
