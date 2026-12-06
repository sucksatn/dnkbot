import {
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  MessageFlags
} from 'discord.js';
import { env } from './config.js';
import { handleButton, handleCommand } from './commands.js';
import { logToGuild } from './moderation.js';
import { bilingual, bilingualTitle, COLORS } from './ui.js';
import {
  onChannelCreate,
  onMemberAdd,
  onMemberRemove,
  onMessageCreate,
  onMessageDelete,
  onMessageUpdate,
  onReady,
  onStarReaction,
  onVoiceStateUpdate,
  refreshInviteSnapshot
} from './events.js';
import { onVerificationReaction } from './verification.js';
import { startSchedulers } from './scheduler.js';
import { startDashboard } from './dashboard.js';
import { handleSecurityAuditLogEntry } from './security.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.GuildMember]
});

client.once(Events.ClientReady, async readyClient => {
  await onReady(readyClient);
  startSchedulers(readyClient);
  if (env.dashboardEnabled) startDashboard(readyClient);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) await handleCommand(interaction, client);
    else if (interaction.isButton()) await handleButton(interaction, client);
  } catch (error) {
    console.error(`[interaction:${interaction.id}]`, error);
    const content = bilingual('An error occurred while running the command. Check the bot permissions, role hierarchy, and channel settings.', 'Произошла ошибка при выполнении команды. Проверь права бота, иерархию ролей и настройки каналов.');
    if (interaction.isRepliable()) {
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => null);
      else if (interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => null);
    }
  }
});

client.on(Events.MessageCreate, message => {
  void onMessageCreate(message, client).catch(error => console.error('[messageCreate]', error));
});

client.on(Events.GuildMemberAdd, member => {
  void onMemberAdd(member, client).catch(error => console.error('[guildMemberAdd]', error));
});

client.on(Events.GuildMemberRemove, member => {
  void onMemberRemove(member).catch(error => console.error('[guildMemberRemove]', error));
});

client.on(Events.MessageDelete, message => {
  void onMessageDelete(message).catch(error => console.error('[messageDelete]', error));
});

client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
  void onMessageUpdate(oldMessage, newMessage).catch(error => console.error('[messageUpdate]', error));
});

client.on(Events.MessageReactionAdd, (reaction, user) => {
  void onVerificationReaction(reaction, user).catch(error => console.error('[verification-reaction]', error));
  void onStarReaction(reaction, user).catch(error => console.error('[starboard]', error));
});

client.on(Events.ChannelCreate, channel => {
  void onChannelCreate(channel).catch(error => console.error('[verification-channel-create]', error));
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  void onVoiceStateUpdate(oldState, newState, client).catch(error => console.error('[voiceStateUpdate]', error));
});

client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
  void handleSecurityAuditLogEntry(entry, guild).catch(error => console.error('[security-audit-log]', error));
});

client.on(Events.GuildBanAdd, ban => {
  void logToGuild(ban.guild, bilingualTitle('Member banned', 'Участник заблокирован'), `${bilingual('User', 'Пользователь')}: ${ban.user.tag} (${ban.user.id})`, COLORS.danger)
    .catch(error => console.error('[guildBanAdd]', error));
});

client.on(Events.InviteCreate, invite => {
  const guildId = invite.guild?.id;
  if (guildId) void refreshInviteSnapshot(guildId, client).catch(error => console.error('[inviteCreate]', error));
});

client.on(Events.GuildCreate, guild => {
  void refreshInviteSnapshot(guild.id, client).catch(error => console.error('[guildCreate]', error));
});

client.on(Events.Error, error => console.error('[discord-client]', error));

process.on('unhandledRejection', error => console.error('[unhandled-rejection]', error));
process.on('uncaughtException', error => {
  console.error('[uncaught-exception]', error);
  process.exitCode = 1;
});

await client.login(env.token);
