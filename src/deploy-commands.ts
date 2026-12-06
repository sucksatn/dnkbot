import { REST, Routes } from 'discord.js';
import { env } from './config.js';
import { commandData } from './commands.js';

const rest = new REST({ version: '10' }).setToken(env.token);
const body = commandData.map(command => command.toJSON());

try {
  if (env.guildId) {
    await rest.put(Routes.applicationGuildCommands(env.clientId, env.guildId), { body });
    console.log(`Зарегистрировано ${body.length} команд на сервере ${env.guildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(env.clientId), { body });
    console.log(`Зарегистрировано ${body.length} глобальных команд. Обновление может распространяться не мгновенно.`);
  }
} catch (error) {
  console.error('Не удалось зарегистрировать slash-команды:', error);
  process.exitCode = 1;
}
