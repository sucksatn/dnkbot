import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Не задана переменная окружения ${name}. Создай .env по образцу .env.example`);
  return value;
}

export const env = {
  token: required('DISCORD_TOKEN'),
  clientId: required('DISCORD_CLIENT_ID'),
  guildId: process.env.DISCORD_GUILD_ID?.trim() || undefined,
  databasePath: process.env.DATABASE_PATH?.trim() || './data/bot.sqlite',
  dashboardPort: Number.parseInt(process.env.DASHBOARD_PORT?.trim() || '3010', 10),
  dashboardPassword: process.env.DASHBOARD_PASSWORD?.trim() || undefined,
  dashboardEnabled: process.env.DASHBOARD_ENABLED?.trim().toLowerCase() !== 'false'
};
