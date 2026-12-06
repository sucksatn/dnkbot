import { EmbedBuilder } from 'discord.js';

/** Shared visual palette inspired by the bilingual server guide supplied by the owner. */
export const COLORS = {
  welcome: 0x2ecc71,
  information: 0xf1c40f,
  downloads: 0x5865f2,
  community: 0x9b59b6,
  success: 0x2ecc71,
  warning: 0xe67e22,
  danger: 0xe74c3c,
  neutral: 0x95a5a6,
  blue: 0x3498db,
  birthday: 0xeb459e
} as const;

/** Public-facing system copy is always English first, then Russian. */
export function bilingual(english: string, russian: string): string {
  return `🇺🇸 ${english}\n🇷🇺 ${russian}`;
}

export function bilingualTitle(english: string, russian: string): string {
  return `${english} • ${russian}`;
}

export interface ServerGuideChannels {
  rules?: string | null;
  downloads?: string | null;
  globalChat?: string | null;
  usChat?: string | null;
  ruChat?: string | null;
}

export function createServerGuideEmbeds(serverName: string, channels: ServerGuideChannels): EmbedBuilder[] {
  const safeName = serverName.trim().slice(0, 70) || 'our server';
  const linkOrLabel = (id: string | null | undefined, label: string) => id ? `<#${id}>` : label;

  const welcome = new EmbedBuilder()
    .setColor(COLORS.welcome)
    .setTitle(`👋 WELCOME TO ${safeName.toUpperCase()}! • ДОБРО ПОЖАЛОВАТЬ В ${safeName.toUpperCase()}!`)
    .setDescription(
      '🇺🇸 Welcome! We\'re glad to have you here. Check out the channels below to explore the server, access available resources, and interact with the community.\n\n' +
      '🇷🇺 Добро пожаловать! Мы рады видеть вас здесь. Ознакомьтесь с каналами ниже, чтобы узнать о сервере, получить доступ к ресурсам и общаться с сообществом.'
    );

  const information = new EmbedBuilder()
    .setColor(COLORS.information)
    .setTitle(bilingualTitle('INFORMATION', 'ИНФОРМАЦИЯ'))
    .setDescription(
      '📜 Rules · Правила\n' +
      '🇺🇸 Read the server rules and guidelines.\n' +
      '🇷🇺 Ознакомьтесь с правилами и рекомендациями сервера.\n' +
      `📚 ${linkOrLabel(channels.rules, '#guidelines / #rules / #правила')}`
    );

  const downloads = new EmbedBuilder()
    .setColor(COLORS.downloads)
    .setTitle(bilingualTitle('Downloads', 'Загрузки'))
    .setDescription(
      '📥 Downloads · Загрузки\n' +
      '🇺🇸 Find and download the available files and resources.\n' +
      '🇷🇺 Находите и скачивайте доступные файлы и ресурсы.\n' +
      `📦 ${linkOrLabel(channels.downloads, '#download / #downloads / #загрузки')}`
    );

  const communityLines = [
    '🇺🇸 Chat, share experiences, and interact with other members!',
    '🇷🇺 Общайтесь, делитесь опытом и взаимодействуйте с другими участниками!',
    `🌐 ${linkOrLabel(channels.globalChat, '#global-chat')} — Global chat / Общий чат`,
    `🇺🇸 ${linkOrLabel(channels.usChat, '#us-chat')} — English chat / Английский чат`,
    `🇷🇺 ${linkOrLabel(channels.ruChat, '#ru-chat')} — Russian chat / Русский чат`
  ];
  const community = new EmbedBuilder()
    .setColor(COLORS.community)
    .setTitle(bilingualTitle('COMMUNITY', 'СООБЩЕСТВО'))
    .setDescription(communityLines.join('\n'));

  return [welcome, information, downloads, community];
}

export const DEFAULT_WELCOME_MESSAGE =
  '🇺🇸 Welcome {user} to **{server}**! You are member #{count}. Explore the channels below and say hello.\n\n' +
  '🇷🇺 Добро пожаловать, {user}, на сервер **{server}**! Ты участник №{count}. Загляни в каналы ниже и поздоровайся с сообществом.';

export const DEFAULT_GOODBYE_MESSAGE =
  '🇺🇸 {user} has left **{server}**. We are now {count} members.\n\n' +
  '🇷🇺 {user} покинул сервер **{server}**. Теперь нас {count}.';
