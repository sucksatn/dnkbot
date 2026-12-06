import {
  AuditLogEvent,
  ChannelType,
  PermissionsBitField,
  type Guild,
  type GuildAuditLogsEntry,
  type GuildChannel,
  type GuildMember,
  type TextChannel
} from 'discord.js';
import {
  createSecurityCase,
  deleteLockdownBackup,
  getLockdownBackups,
  getSecuritySettings,
  isTrustedSecurityUser,
  saveLockdownBackup,
  updateSecuritySettings,
  type SecurityCaseRecord
} from './database.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import { logToGuild } from './moderation.js';

const LOCKDOWN_PERMISSION_NAMES = [
  'SendMessages',
  'AddReactions',
  'CreatePublicThreads',
  'CreatePrivateThreads',
  'SendMessagesInThreads'
] as const;


const DANGEROUS_ROLE_PERMISSIONS = [
  PermissionsBitField.Flags.Administrator,
  PermissionsBitField.Flags.ManageGuild,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageWebhooks,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.KickMembers
];

const recentJoins = new Map<string, Array<{ at: number; member: GuildMember }>>();
const destructiveActions = new Map<string, number[]>();
const nukeCooldowns = new Map<string, number>();

type SecurityChannel = {
  guild: Guild;
  id: string;
  name: string;
  type: ChannelType;
};

type ChannelWithOverwrites = SecurityChannel & { permissionOverwrites: unknown };

function isEligibleTextChannel(channel: SecurityChannel): boolean {
  return channel.type === ChannelType.GuildText ||
    channel.type === ChannelType.GuildAnnouncement ||
    channel.type === ChannelType.GuildForum ||
    channel.type === ChannelType.GuildMedia;
}

function hasOverwriteManager(channel: SecurityChannel): channel is ChannelWithOverwrites {
  // Threads and directory channels do not expose independent permission overwrites.
  return 'permissionOverwrites' in channel;
}

function readPermissionState(overwrite: any, permissionName: typeof LOCKDOWN_PERMISSION_NAMES[number]): number {
  if (!overwrite) return 0;
  const flag = PermissionsBitField.Flags[permissionName];
  if (overwrite.allow.has(flag)) return 1;
  if (overwrite.deny.has(flag)) return -1;
  return 0;
}

async function lockTextChannel(guild: Guild, channel: SecurityChannel, reason: string): Promise<void> {
  if (!isEligibleTextChannel(channel) || !hasOverwriteManager(channel)) return;
  const overwriteManager = channel.permissionOverwrites as any;
  const everyoneOverwrite = overwriteManager.cache.get(guild.id) ?? null;
  const states: Record<string, number> = {};
  for (const permissionName of LOCKDOWN_PERMISSION_NAMES) {
    states[permissionName] = readPermissionState(everyoneOverwrite, permissionName);
  }
  saveLockdownBackup(guild.id, channel.id, states);
  await overwriteManager.edit(guild.id, {
    SendMessages: false,
    AddReactions: false,
    CreatePublicThreads: false,
    CreatePrivateThreads: false,
    SendMessagesInThreads: false
  }, { reason: reason.slice(0, 480) });
}

export async function enableGuildLockdown(guild: Guild, actorId: string, reason: string): Promise<number> {
  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Боту нужно право Manage Channels для аварийной блокировки. / The bot needs Manage Channels to enable lockdown.');
  }
  const channels = await guild.channels.fetch();
  let locked = 0;
  const failures: string[] = [];
  const securitySettings = getSecuritySettings(guild.id);
  for (const channel of channels.values()) {
    if (!channel || !isEligibleTextChannel(channel) || channel.id === securitySettings.quarantine_channel_id) continue;
    try {
      await lockTextChannel(guild, channel, `Community Bot lockdown: ${reason}`);
      locked++;
    } catch (error) {
      failures.push(`${channel.name}: ${String(error).slice(0, 140)}`);
    }
  }
  if (locked === 0) {
    throw new Error(`Не удалось закрыть ни одного текстового канала. / No text channels were locked.${failures.length ? ` ${failures.slice(0, 3).join('; ')}` : ''}`);
  }
  updateSecuritySettings(guild.id, {
    lockdown_active: 1,
    lockdown_started_at: Date.now(),
    lockdown_started_by: actorId
  });
  createSecurityCase({
    guildId: guild.id,
    targetId: null,
    actorId,
    action: 'lockdown_enabled',
    reason,
    details: { lockedChannels: locked, failures: failures.length }
  });
  await logToGuild(guild, bilingualTitle('Emergency lockdown enabled', 'Включена аварийная блокировка'),
    `${bilingual('Started by', 'Запустил')}: <@${actorId}>\n${bilingual('Reason', 'Причина')}: ${reason}\n${bilingual('Channels locked', 'Закрыто каналов')}: ${locked}\n${bilingual('Failed channels', 'Ошибки каналов')}: ${failures.length}`, COLORS.danger);
  return locked;
}

export async function disableGuildLockdown(guild: Guild, actorId: string, reason: string): Promise<{ restored: number; failed: number }> {
  const backups = getLockdownBackups(guild.id);
  let restored = 0;
  let failed = 0;
  for (const backup of backups) {
    const channel = await guild.channels.fetch(backup.channel_id).catch(() => null);
    if (!channel || !hasOverwriteManager(channel)) {
      deleteLockdownBackup(guild.id, backup.channel_id);
      continue;
    }
    try {
      const states = JSON.parse(backup.states_json) as Record<string, number>;
      const patch: Record<string, boolean | null> = {};
      for (const permissionName of LOCKDOWN_PERMISSION_NAMES) {
        const state = states[permissionName] ?? 0;
        patch[permissionName] = state === 1 ? true : state === -1 ? false : null;
      }
      await (channel as any).permissionOverwrites.edit(guild.id, patch, { reason: `Community Bot lockdown restored: ${reason}` });
      deleteLockdownBackup(guild.id, backup.channel_id);
      restored++;
    } catch (error) {
      failed++;
      console.error(`[lockdown-restore:${guild.id}:${backup.channel_id}]`, error);
    }
  }
  if (failed === 0) {
    updateSecuritySettings(guild.id, { lockdown_active: 0, lockdown_started_at: null, lockdown_started_by: null });
    createSecurityCase({ guildId: guild.id, actorId, action: 'lockdown_disabled', reason, details: { restoredChannels: restored } });
  }
  await logToGuild(guild, bilingualTitle('Emergency lockdown update', 'Изменение аварийной блокировки'),
    `${bilingual('Action requested by', 'Действие запросил')}: <@${actorId}>\n${bilingual('Restored channels', 'Восстановлено каналов')}: ${restored}\n${bilingual('Channels still requiring restore', 'Каналов требуют повторного восстановления')}: ${failed}\n${bilingual('Reason', 'Причина')}: ${reason}`, failed ? COLORS.warning : COLORS.success);
  return { restored, failed };
}

export async function reapplyActiveLockdown(guild: Guild): Promise<void> {
  const settings = getSecuritySettings(guild.id);
  if (!settings.lockdown_active) return;
  const channels = await guild.channels.fetch();
  for (const channel of channels.values()) {
    if (!channel || !isEligibleTextChannel(channel) || channel.id === settings.quarantine_channel_id) continue;
    try {
      await lockTextChannel(guild, channel, 'Reapplying active Community Bot lockdown after restart');
    } catch (error) {
      console.error(`[lockdown-reapply:${guild.id}:${channel.id}]`, error);
    }
  }
}

export async function reapplyQuarantineProtection(guild: Guild): Promise<void> {
  const settings = getSecuritySettings(guild.id);
  if (!settings.quarantine_role_id) return;
  const role = await guild.roles.fetch(settings.quarantine_role_id).catch(() => null);
  if (!role) return;
  const channels = await guild.channels.fetch();
  for (const channel of channels.values()) {
    if (!channel || channel.id === settings.quarantine_channel_id || !hasOverwriteManager(channel)) continue;
    try {
      const existing = (channel as any).permissionOverwrites.cache.get(role.id);
      if (existing?.deny.has(PermissionsBitField.Flags.ViewChannel)) continue;
      await (channel as any).permissionOverwrites.edit(role.id, { ViewChannel: false }, { reason: 'Community Bot quarantine access protection' });
    } catch (error) {
      console.error(`[quarantine-reapply:${guild.id}:${channel.id}]`, error);
    }
  }
}

export async function handleSecurityChannelCreate(channel: GuildChannel): Promise<void> {
  const settings = getSecuritySettings(channel.guild.id);
  if (channel.id === settings.quarantine_channel_id) return;

  // Quarantined members must not gain access to channels created after setup.
  if (settings.quarantine_role_id && hasOverwriteManager(channel)) {
    try {
      await (channel as any).permissionOverwrites.edit(settings.quarantine_role_id, { ViewChannel: false }, { reason: 'Protect new channel from quarantined members' });
    } catch (error) {
      console.error(`[quarantine-new-channel:${channel.guild.id}:${channel.id}]`, error);
    }
  }

  if (!settings.lockdown_active || !isEligibleTextChannel(channel)) return;
  try {
    await lockTextChannel(channel.guild, channel, 'New text channel created during active lockdown');
  } catch (error) {
    console.error(`[lockdown-new-channel:${channel.guild.id}:${channel.id}]`, error);
  }
}

export async function setupQuarantine(guild: Guild, selectedRoleId?: string | null, selectedStaffRoleId?: string | null): Promise<{ roleId: string; channelId: string; staffRoleId: string | null; createdRole: boolean; createdChannel: boolean; protectedChannels: number }> {
  const botMember = await guild.members.fetchMe();
  const settings = getSecuritySettings(guild.id);
  if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles) || !botMember.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    throw new Error('Боту нужны Manage Roles и Manage Channels. / The bot needs Manage Roles and Manage Channels.');
  }
  let role = selectedRoleId ? await guild.roles.fetch(selectedRoleId).catch(() => null) : null;
  let createdRole = false;
  if (role) {
    if (role.id === guild.id || role.managed || role.permissions.bitfield !== 0n || role.position >= botMember.roles.highest.position) {
      throw new Error('Роль карантина должна быть обычной ролью без разрешений и ниже роли бота. / The quarantine role must have no permissions and be below the bot role.');
    }
  } else {
    role = guild.roles.cache.find(candidate => candidate.name.toLocaleLowerCase() === 'quarantined' || candidate.name.toLocaleLowerCase() === 'карантин') ?? null;
    if (role && (role.managed || role.permissions.bitfield !== 0n || role.position >= botMember.roles.highest.position)) {
      role = null;
    }
    if (!role) {
      role = await guild.roles.create({ name: 'Quarantined / Карантин', permissions: [], reason: 'Community Bot quarantine role' });
      createdRole = true;
    }
  }

  const staffRoleId = selectedStaffRoleId ?? settings.quarantine_staff_role_id;
  const staffRole = staffRoleId ? await guild.roles.fetch(staffRoleId).catch(() => null) : null;
  if (selectedStaffRoleId && !staffRole) throw new Error('Выбранная роль персонала не найдена. / The selected staff role was not found.');
  if (staffRole && (staffRole.id === guild.id || staffRole.id === role.id || staffRole.managed)) {
    throw new Error('Выбери обычную роль персонала, отличную от роли карантина. / Choose a regular staff role different from the quarantine role.');
  }
  let quarantineChannel: TextChannel | null = null;
  if (settings.quarantine_channel_id) {
    const savedChannel = await guild.channels.fetch(settings.quarantine_channel_id).catch(() => null);
    if (savedChannel?.type === ChannelType.GuildText) quarantineChannel = savedChannel;
  }
  let createdChannel = false;
  if (!quarantineChannel) {
    quarantineChannel = guild.channels.cache.find(
      (channel): channel is TextChannel => channel.type === ChannelType.GuildText && channel.name === 'quarantine'
    ) ?? null;
  }
  if (!quarantineChannel) {
    quarantineChannel = await guild.channels.create({
      name: 'quarantine',
      type: ChannelType.GuildText,
      topic: '🇺🇸 Temporary review area for quarantined members. / 🇷🇺 Временный канал для участников на проверке.',
      permissionOverwrites: [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: role.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
        ...(staffRole ? [{ id: staffRole.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }] : []),
        { id: botMember.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.EmbedLinks] }
      ],
      reason: 'Community Bot quarantine channel'
    });
    createdChannel = true;
  } else {
    await quarantineChannel.permissionOverwrites.edit(guild.id, { ViewChannel: false }, { reason: 'Restrict quarantine channel' });
    await quarantineChannel.permissionOverwrites.edit(role.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }, { reason: 'Allow quarantined members to contact staff' });
    if (settings.quarantine_staff_role_id && settings.quarantine_staff_role_id !== staffRole?.id) {
      await quarantineChannel.permissionOverwrites.delete(settings.quarantine_staff_role_id, 'Remove previous quarantine staff access').catch(() => null);
    }
    if (staffRole) await quarantineChannel.permissionOverwrites.edit(staffRole.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }, { reason: 'Allow staff to review quarantine members' });
    await quarantineChannel.permissionOverwrites.edit(botMember.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, EmbedLinks: true }, { reason: 'Allow bot to manage quarantine channel' });
  }

  const channels = await guild.channels.fetch();
  let protectedChannels = 0;
  for (const channel of channels.values()) {
    if (!channel || channel.id === quarantineChannel.id || !hasOverwriteManager(channel)) continue;
    try {
      const existing = (channel as any).permissionOverwrites.cache.get(role.id);
      if (existing?.deny.has(PermissionsBitField.Flags.ViewChannel)) {
        protectedChannels++;
        continue;
      }
      await (channel as any).permissionOverwrites.edit(role.id, { ViewChannel: false }, { reason: 'Quarantine role cannot view regular channels' });
      protectedChannels++;
    } catch (error) {
      console.error(`[quarantine-channel:${guild.id}:${channel.id}]`, error);
    }
  }

  updateSecuritySettings(guild.id, { quarantine_role_id: role.id, quarantine_channel_id: quarantineChannel.id, quarantine_staff_role_id: staffRole?.id ?? null });
  await logToGuild(guild, bilingualTitle('Quarantine configured', 'Карантин настроен'),
    `${bilingual('Role', 'Роль')}: <@&${role.id}>\n${bilingual('Channel', 'Канал')}: <#${quarantineChannel.id}>\n${bilingual('Regular channels protected', 'Обычных каналов защищено')}: ${protectedChannels}`, COLORS.information);
  return { roleId: role.id, channelId: quarantineChannel.id, staffRoleId: staffRole?.id ?? null, createdRole, createdChannel, protectedChannels };
}

export async function quarantineMember(member: GuildMember, actorId: string, reason: string, action: 'quarantine' | 'raid_quarantine' = 'quarantine'): Promise<boolean> {
  const settings = getSecuritySettings(member.guild.id);
  if (!settings.quarantine_role_id || member.user.bot || member.id === member.guild.ownerId || isTrustedSecurityUser(member.guild.id, member.id)) return false;
  if (member.permissions.has(PermissionsBitField.Flags.Administrator)) return false;
  const role = await member.guild.roles.fetch(settings.quarantine_role_id).catch(() => null);
  const botMember = await member.guild.members.fetchMe();
  if (!role || role.managed || role.position >= botMember.roles.highest.position) return false;
  if (member.roles.cache.has(role.id)) return true;
  await member.roles.add(role, reason.slice(0, 450));
  createSecurityCase({ guildId: member.guild.id, targetId: member.id, actorId, action, reason });
  await logToGuild(member.guild, bilingualTitle('Member quarantined', 'Участник помещён в карантин'),
    `${bilingual('Member', 'Участник')}: ${member.user.tag} (${member.id})\n${bilingual('By', 'Кем')}: <@${actorId}>\n${bilingual('Reason', 'Причина')}: ${reason}`, COLORS.warning);
  return true;
}

export async function releaseQuarantinedMember(member: GuildMember, actorId: string, reason: string): Promise<boolean> {
  const settings = getSecuritySettings(member.guild.id);
  if (!settings.quarantine_role_id || !member.roles.cache.has(settings.quarantine_role_id)) return false;
  if (member.id === member.guild.ownerId || member.permissions.has(PermissionsBitField.Flags.Administrator)) {
    throw new Error('Нельзя автоматически менять роль владельца или администратора. / The owner or an administrator cannot be changed here.');
  }
  await member.roles.remove(settings.quarantine_role_id, reason.slice(0, 450));
  createSecurityCase({ guildId: member.guild.id, targetId: member.id, actorId, action: 'quarantine_release', reason });
  await logToGuild(member.guild, bilingualTitle('Member released from quarantine', 'Участник выведен из карантина'),
    `${bilingual('Member', 'Участник')}: ${member.user.tag} (${member.id})\n${bilingual('By', 'Кем')}: <@${actorId}>\n${bilingual('Reason', 'Причина')}: ${reason}`, COLORS.success);
  return true;
}

export async function handleSecurityMemberJoin(member: GuildMember): Promise<void> {
  const settings = getSecuritySettings(member.guild.id);
  if (!settings.raid_enabled) return;
  // Ignore trusted staff for threshold calculation, but count bot joins so a
  // bot raid can still trigger the alert and optional lockdown. Bot accounts
  // themselves are never assigned the quarantine role.
  if (!member.user.bot && (member.id === member.guild.ownerId || member.permissions.has(PermissionsBitField.Flags.Administrator) || isTrustedSecurityUser(member.guild.id, member.id))) return;
  const now = Date.now();
  const windowMs = settings.raid_window_seconds * 1000;
  const recent = (recentJoins.get(member.guild.id) ?? []).filter(entry => now - entry.at <= windowMs);
  recent.push({ at: now, member });
  recentJoins.set(member.guild.id, recent.slice(-100));

  if (settings.raid_until && settings.raid_until > now) {
    await quarantineMember(member, member.guild.client.user?.id ?? 'system', 'Automatic quarantine while raid mode is active', 'raid_quarantine').catch(error => console.error('[raid-quarantine]', error));
    return;
  }
  if (recent.length < settings.raid_threshold) return;

  const until = now + settings.raid_cooldown_minutes * 60_000;
  updateSecuritySettings(member.guild.id, { raid_until: until });
  const caseId = createSecurityCase({
    guildId: member.guild.id,
    actorId: member.guild.client.user?.id ?? 'system',
    action: 'raid_detected',
    reason: `${recent.length} members joined within ${settings.raid_window_seconds} seconds.`,
    details: { threshold: settings.raid_threshold, windowSeconds: settings.raid_window_seconds, cooldownMinutes: settings.raid_cooldown_minutes }
  });

  let locked = 0;
  if (settings.raid_auto_lockdown && !getSecuritySettings(member.guild.id).lockdown_active) {
    locked = await enableGuildLockdown(member.guild, member.guild.client.user?.id ?? 'system', `Automatic raid response (case #${caseId})`).catch(error => {
      console.error('[raid-lockdown]', error);
      return 0;
    });
  }

  let quarantined = 0;
  for (const entry of recent) {
    const success = await quarantineMember(entry.member, member.guild.client.user?.id ?? 'system', `Automatic raid response (case #${caseId})`, 'raid_quarantine')
      .catch(error => { console.error('[raid-quarantine]', error); return false; });
    if (success) quarantined++;
  }
  await logToGuild(member.guild, bilingualTitle('Possible raid detected', 'Обнаружена возможная рейд-атака'),
    `${bilingual('Members joined', 'Участников вошло')}: ${recent.length} / ${settings.raid_window_seconds}s\n${bilingual('Quarantined', 'Помещено в карантин')}: ${quarantined}\n${bilingual('Lockdown channels', 'Заблокировано каналов')}: ${locked}\n${bilingual('Raid mode until', 'Режим рейда до')}: <t:${Math.floor(until / 1000)}:F>`, COLORS.danger);
}

function auditActionName(action: AuditLogEvent): string | null {
  const names = new Map<AuditLogEvent, string>([
    [AuditLogEvent.ChannelDelete, 'channel_delete'],
    [AuditLogEvent.ChannelOverwriteCreate, 'channel_overwrite_create'],
    [AuditLogEvent.ChannelOverwriteUpdate, 'channel_overwrite_update'],
    [AuditLogEvent.ChannelOverwriteDelete, 'channel_overwrite_delete'],
    [AuditLogEvent.RoleUpdate, 'role_update'],
    [AuditLogEvent.RoleDelete, 'role_delete'],
    [AuditLogEvent.WebhookCreate, 'webhook_create'],
    [AuditLogEvent.MemberBanAdd, 'member_ban'],
    [AuditLogEvent.EmojiDelete, 'emoji_delete'],
    [AuditLogEvent.StickerDelete, 'sticker_delete']
  ]);
  return names.get(action) ?? null;
}

async function stripDangerousRoles(member: GuildMember): Promise<string[]> {
  const botMember = await member.guild.members.fetchMe();
  const removable = member.roles.cache.filter(role =>
    role.id !== member.guild.id &&
    !role.managed &&
    role.position < botMember.roles.highest.position &&
    DANGEROUS_ROLE_PERMISSIONS.some(permission => role.permissions.has(permission))
  );
  const ids = [...removable.keys()];
  if (ids.length) await member.roles.remove(ids, 'Community Bot Anti-Nuke containment');
  return ids;
}

export async function handleSecurityAuditLogEntry(entry: GuildAuditLogsEntry, guild: Guild): Promise<void> {
  const actionName = auditActionName(entry.action);
  if (!actionName) return;
  const settings = getSecuritySettings(guild.id);
  if (!settings.antinuke_enabled) return;
  const actorId = entry.executorId ?? entry.executor?.id ?? null;
  if (!actorId || actorId === guild.client.user?.id || actorId === guild.ownerId || isTrustedSecurityUser(guild.id, actorId)) return;

  const now = Date.now();
  const key = `${guild.id}:${actorId}`;
  const cutoff = now - settings.antinuke_window_seconds * 1000;
  const actions = (destructiveActions.get(key) ?? []).filter(timestamp => timestamp >= cutoff);
  actions.push(now);
  destructiveActions.set(key, actions);
  if (actions.length < settings.antinuke_threshold) return;
  const lastTrigger = nukeCooldowns.get(key) ?? 0;
  if (now - lastTrigger < 60_000) return;
  nukeCooldowns.set(key, now);
  destructiveActions.set(key, []);

  const details = { auditAction: actionName, actionCount: actions.length, windowSeconds: settings.antinuke_window_seconds };
  const caseId = createSecurityCase({
    guildId: guild.id,
    targetId: actorId,
    actorId: guild.client.user?.id ?? 'system',
    action: 'antinuke_triggered',
    reason: `${actions.length} destructive audit-log actions by ${actorId} within ${settings.antinuke_window_seconds}s.`,
    details
  });

  let strippedRoles: string[] = [];
  if (settings.antinuke_auto_strip_roles) {
    const member = await guild.members.fetch(actorId).catch(() => null);
    // Only attempt containment against a real, non-owner, non-bot actor who
    // is not on the trusted list. The role filter itself removes only roles
    // below the bot's highest role; it never touches @everyone or managed roles.
    if (member && !member.user.bot && member.id !== guild.ownerId && !isTrustedSecurityUser(guild.id, actorId)) {
      strippedRoles = await stripDangerousRoles(member).catch(error => {
        console.error('[antinuke-strip-roles]', error);
        return [];
      });
    }
  }

  let locked = 0;
  if (settings.antinuke_auto_lockdown && !getSecuritySettings(guild.id).lockdown_active) {
    locked = await enableGuildLockdown(guild, guild.client.user?.id ?? 'system', `Anti-Nuke containment (case #${caseId})`).catch(error => {
      console.error('[antinuke-lockdown]', error);
      return 0;
    });
  }

  await logToGuild(guild, bilingualTitle('Anti-Nuke activity threshold reached', 'Достигнут порог Anti-Nuke'),
    `${bilingual('Actor', 'Инициатор')}: <@${actorId}>\n${bilingual('Recent destructive actions', 'Подозрительных действий')}: ${actions.length} / ${settings.antinuke_window_seconds}s\n${bilingual('Action that crossed threshold', 'Действие, достигшее порога')}: ${actionName}\n${bilingual('Dangerous roles removed', 'Снято опасных ролей')}: ${strippedRoles.length}\n${bilingual('Channels locked', 'Заблокировано каналов')}: ${locked}\nCase #${caseId}`, COLORS.danger);
}

export function getSecurityCaseSummary(row: SecurityCaseRecord): string {
  const target = row.target_id ? `<@${row.target_id}>` : bilingual('Server event', 'Событие сервера');
  return `#${row.id} · ${row.action} · ${target} · ${row.status}\n${row.reason.slice(0, 240)}`;
}
