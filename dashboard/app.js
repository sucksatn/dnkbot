(() => {
  const state = { csrf: '', guilds: [], guildId: '', overview: null, view: 'overview', language: 'ru', verification: null, security: null, members: [], membersCursor: null, membersQuery: '', selectedMemberId: '', memberDetail: null, membersLoaded: false, membersLoading: false, memberLoadToken: 0, memberDetailToken: 0 };
  const $ = selector => document.querySelector(selector);
  const loginView = $('#login-view');
  const appView = $('#app-view');
  const loginError = $('#login-error');
  const toast = $('#toast');

  const text = {
    ru: {
      loginTitle: 'Панель управления', loginSubtitle: 'Войди, чтобы управлять настройками своего Discord-сервера.', password: 'Пароль панели', loginButton: 'Войти', localOnly: 'Панель доступна только на этом компьютере', yourServer: 'Твой сервер', loading: 'Загрузка...', navOverview: 'Обзор', navSettings: 'Настройки', navAutomations: 'Автоматизации', logout: 'Выйти', localStatus: 'Локальная защищённая сессия', workspace: 'РАБОЧЕЕ ПРОСТРАНСТВО', botOnline: 'Бот онлайн', loadingData: 'Загружаем данные Discord...', footerLocal: 'Локальная панель · данные остаются на твоём ПК', overview: 'Обзор', settings: 'Настройки сервера', automations: 'Автоматизации', noGuilds: 'Бот пока не добавлен ни на один сервер.', chooseGuild: 'Выбери сервер', serverWelcome: 'Всё под контролем', serverSubtitle: 'Краткое состояние модулей и активности выбранного сервера.', members: 'Участники', channels: 'Каналы', activeWarnings: 'Активные предупреждения', openTickets: 'Открытые тикеты', birthdays: 'Дни рождения', giveaways: 'Активные розыгрыши', pendingReminders: 'Напоминания в очереди', automationsCount: 'Автоматизации', xpUsers: 'Участники с XP', economyUsers: 'Участники экономики', botPing: 'Задержка бота', moduleStatus: 'Состояние модулей', moduleStatusSubtitle: 'Настроенные параметры для выбранного сервера.', moderation: 'Модерация', linksFilter: 'Блокировка ссылок', welcome: 'Приветствия', goodbye: 'Прощания', starboard: 'Starboard', birthdaysModule: 'Поздравления', enabled: 'Включено', disabled: 'Выключено', configured: 'Настроено', notConfigured: 'Не настроено', quickActions: 'Быстрые действия', quickActionsSubtitle: 'Часто используемые разделы панели.', editSettings: 'Изменить настройки', manageAutomations: 'Управлять автоматизациями', settingsSubtitle: 'Базовые параметры модерации, приветствий и уведомлений.', channelsText: 'Каналы и сообщения', moderationTitle: 'Модерация и фильтры', welcomeChannel: 'Канал приветствий', goodbyeChannel: 'Канал прощаний', logChannel: 'Канал журнала', inviteChannel: 'Журнал приглашений', starboardChannel: 'Канал Starboard', birthdayChannel: 'Канал дней рождения', guideChannel: 'Панель информации', giveawayChannel: 'Канал розыгрышей по умолчанию', noChannel: 'Не выбран / отключено', welcomeMessage: 'Текст приветствия', goodbyeMessage: 'Текст прощания', messageHint: 'Поддерживаются {user}, {server}, {count}. Введи русский и английский варианты самостоятельно.', starboardThreshold: 'Порог реакций Starboard', timezone: 'Часовой пояс дней рождения', timezoneHint: 'Формат IANA, например Europe/Bucharest или Europe/Moscow.', moderationEnabled: 'Автомодерация включена', moderationHint: 'Фильтры мата, спама, повторов и капса.', blockLinks: 'Блокировать обычные ссылки', blockLinksHint: 'Ссылки на внешние ресурсы будут фильтроваться по правилам бота.', save: 'Сохранить настройки', saving: 'Сохраняем...', saved: 'Настройки сохранены.', settingsNote: 'Панель меняет существующие настройки в базе. Для автоматического создания каналов и настройки прав используй соответствующие команды /setup в Discord.', automationSubtitle: 'Создавай безопасные правила по схеме «триггер → условие → сообщение».', createRule: 'Новое правило', trigger: 'Триггер', keywordTrigger: 'Ключевая фраза', joinTrigger: 'Участник вошёл', leaveTrigger: 'Участник вышел', keyword: 'Ключевая фраза', triggerChannel: 'Канал-триггер (необязательно)', requiredRole: 'Требуемая роль (необязательно)', targetChannel: 'Канал ответа', response: 'Сообщение RU / EN', responseHint: 'Переменные: {user}, {username}, {server}, {count}, {channel}. Упоминания не отправляют уведомления.', create: 'Создать автоматизацию', rules: 'Правила сервера', noRules: 'Автоматизаций пока нет. Создай первое правило слева.', ruleEnabled: 'Активно', ruleDisabled: 'Отключено', disable: 'Отключить', enable: 'Включить', remove: 'Удалить', removeConfirm: 'Удалить эту автоматизацию?', keywordRule: 'Ключевая фраза', joinRule: 'Вход участника', leaveRule: 'Выход участника', destination: 'Ответ в', allChannels: 'В любом канале', anyRole: 'Любая роль', ruleCreated: 'Автоматизация создана.', ruleUpdated: 'Автоматизация обновлена.', ruleRemoved: 'Автоматизация удалена.', saveError: 'Не удалось сохранить.', loadError: 'Не удалось загрузить данные.', passwordError: 'Неверный пароль.', loginRequired: 'Сессия истекла. Войди снова.', selectGuild: 'Выбери сервер в левом меню.', counters: 'Счётчики каналов', levelRewards: 'Награды за уровни', shopItems: 'Товары магазина', loadingAutomations: 'Загружаем правила...', serverStats: 'Статистика сервера',
      navEmbeds: 'Embed-конструктор', navVerification: 'Верификация', navRoles: 'Роли и магазин', navMembers: 'Участники', navSecurity: 'Безопасность', security: 'Безопасность сервера', securitySubtitle: 'Anti-Raid, Anti-Nuke, карантин, доверенные пользователи и аварийная блокировка.', raidGuard: 'Защита от рейдов', antiNuke: 'Anti-Nuke', enabled: 'Включено', disabled: 'Выключено', threshold: 'Порог срабатывания', windowSeconds: 'Окно обнаружения (сек.)', cooldownMinutes: 'Длительность режима рейда (мин.)', autoLockdown: 'Автоматический Lockdown', stripRoles: 'Снимать опасные роли с инициатора', quarantine: 'Карантин', quarantineNotConfigured: 'Карантин не настроен. Выполни /security quarantine-setup в Discord.', lockdown: 'Аварийная блокировка', lockdownActive: 'Блокировка активна', lockdownInactive: 'Блокировка не активна', lockdownWarning: 'Lockdown запрещает отправку сообщений, реакции и создание веток для @everyone. Роли с отдельным разрешением на отправку могут сохранить доступ; администраторы обходят блокировку. Просмотр каналов не изменяется. Предыдущие значения прав @everyone сохраняются для восстановления.', enableLockdown: 'Включить Lockdown', disableLockdown: 'Восстановить права', saveSecurity: 'Сохранить настройки защиты', securitySaved: 'Настройки безопасности сохранены.', trustedUsers: 'Доверенные пользователи', trustedUserId: 'Discord ID пользователя', addTrusted: 'Добавить в доверенные', removeTrusted: 'Удалить', securityCases: 'Последние случаи', noSecurityCases: 'Случаев пока нет.', raidModeUntil: 'Режим рейда до', protectedChannels: 'Канал карантина', appealsChannel: 'Канал апелляций', pendingAppeals: 'Ожидающие апелляции', noPendingAppeals: 'Нет апелляций на рассмотрении.', acceptAppeal: 'Принять', rejectAppeal: 'Отклонить', appealNote: 'Комментарий к решению (необязательно)', reviewAppealConfirm: 'Подтвердить решение по апелляции?', cases: 'Случаи', embeds: 'Конструктор Embed', embedsSubtitle: 'Собери двуязычную карточку и посмотри результат до публикации.', channel: 'Канал публикации', titleEn: 'Заголовок на английском', titleRu: 'Заголовок на русском', descriptionEn: 'Описание на английском', descriptionRu: 'Описание на русском', footerEn: 'Подпись на английском', footerRu: 'Подпись на русском', color: 'Цвет карточки', imageUrl: 'URL большого изображения (HTTPS)', thumbnailUrl: 'URL миниатюры (HTTPS)', preview: 'Предпросмотр Discord', publishEmbed: 'Опубликовать Embed', embedSent: 'Embed опубликован.', verification: 'Настройка верификации', verificationSubtitle: 'Измени текст существующего сообщения, роли и права доступа останутся без изменений.', verificationNotConfigured: 'Верификация ещё не настроена. Сначала выполни /setup verification в Discord.', verificationChannel: 'Канал', verifiedRole: 'Роль verified', unverifiedRole: 'Роль unverified', verificationTitle: 'Заголовки сообщения', verificationDescription: 'Текст сообщения', saveVerification: 'Обновить сообщение в Discord', verificationSaved: 'Сообщение верификации обновлено.', openMessage: 'Открыть сообщение', roles: 'Роли и магазин', rolesSubtitle: 'Безопасные роли сервера и товары, доступные за монеты.', addShopItem: 'Добавить или обновить товар', shopRole: 'Роль для продажи', price: 'Цена в монетах', description: 'Описание', shopList: 'Текущий ассортимент', noShopItems: 'Магазин пока пуст.', saveShopItem: 'Сохранить товар', shopSaved: 'Товар магазина сохранён.', shopRemoved: 'Товар удалён.', removeShopConfirm: 'Убрать эту роль из магазина?', safeRoles: 'Роли, доступные для выдачи', noSafeRoles: 'Нет доступных ролей. Проверь иерархию ролей и права.', membersPage: 'Участники сервера', membersSubtitle: 'Поиск участников, статистика и безопасное управление обычными ролями.', searchMembers: 'Найти по имени или ID', search: 'Найти', allMembers: 'Участники', noMembers: 'Участники не найдены.', nextPage: 'Следующая страница', joinedAt: 'Присоединился', messages: 'Сообщения', voiceXp: 'Voice XP', coins: 'Монеты', warnings: 'Активные предупреждения', rolesOnMember: 'Роли участника', assignRole: 'Выдать роль', removeRole: 'Снять роль', chooseRole: 'Выбери роль', memberUpdated: 'Роли участника обновлены.', roleWarning: 'Роли с правами управления, модерации и роли верификации защищены от изменения через панель.', loadingMembers: 'Загружаем участников...', sending: 'Публикация...', selectChannel: 'Выбери канал', imagePreview: 'Изображение появится в предпросмотре после ввода HTTPS-ссылки.', memberDetail: 'Карточка участника', shopDescriptionHint: 'До 300 символов. Отображается в магазине Discord.', titleLimit: 'До 100 символов для каждого языка.', descriptionLimit: 'До 1700 символов на каждом языке.'
    },
    en: {
      loginTitle: 'Control panel', loginSubtitle: 'Sign in to manage your Discord server settings.', password: 'Panel password', loginButton: 'Sign in', localOnly: 'This panel is available only on this computer', yourServer: 'Your server', loading: 'Loading...', navOverview: 'Overview', navSettings: 'Settings', navAutomations: 'Automations', logout: 'Log out', localStatus: 'Local secure session', workspace: 'WORKSPACE', botOnline: 'Bot online', loadingData: 'Loading Discord data...', footerLocal: 'Local panel · data stays on your PC', overview: 'Overview', settings: 'Server settings', automations: 'Automations', noGuilds: 'The bot has not joined any servers yet.', chooseGuild: 'Choose a server', serverWelcome: 'Everything at a glance', serverSubtitle: 'Module status and activity for the selected server.', members: 'Members', channels: 'Channels', activeWarnings: 'Active warnings', openTickets: 'Open tickets', birthdays: 'Birthdays', giveaways: 'Active giveaways', pendingReminders: 'Pending reminders', automationsCount: 'Automations', xpUsers: 'Members with XP', economyUsers: 'Economy members', botPing: 'Bot latency', moduleStatus: 'Module status', moduleStatusSubtitle: 'Configured settings for the selected server.', moderation: 'Moderation', linksFilter: 'Link blocking', welcome: 'Welcome', goodbye: 'Goodbye', starboard: 'Starboard', birthdaysModule: 'Birthday greetings', enabled: 'Enabled', disabled: 'Disabled', configured: 'Configured', notConfigured: 'Not configured', quickActions: 'Quick actions', quickActionsSubtitle: 'Frequently used panel sections.', editSettings: 'Edit settings', manageAutomations: 'Manage automations', settingsSubtitle: 'Core moderation, welcome and notification settings.', channelsText: 'Channels and messages', moderationTitle: 'Moderation and filters', welcomeChannel: 'Welcome channel', goodbyeChannel: 'Goodbye channel', logChannel: 'Audit log channel', inviteChannel: 'Invite log channel', starboardChannel: 'Starboard channel', birthdayChannel: 'Birthday channel', guideChannel: 'Guide panel channel', giveawayChannel: 'Default giveaway channel', noChannel: 'Not selected / disabled', welcomeMessage: 'Welcome message', goodbyeMessage: 'Goodbye message', messageHint: 'Supports {user}, {server}, {count}. Write both English and Russian versions yourself.', starboardThreshold: 'Starboard reaction threshold', timezone: 'Birthday timezone', timezoneHint: 'IANA format, e.g. Europe/Bucharest or Europe/Moscow.', moderationEnabled: 'Automoderation enabled', moderationHint: 'Filters profanity, spam, repeats and excessive caps.', blockLinks: 'Block regular links', blockLinksHint: 'External links will be filtered according to bot rules.', save: 'Save settings', saving: 'Saving...', saved: 'Settings saved.', settingsNote: 'The panel updates existing database settings. Use the /setup commands in Discord to create channels automatically and configure their permissions.', automationSubtitle: 'Create safe rules using “trigger → condition → message”.', createRule: 'New rule', trigger: 'Trigger', keywordTrigger: 'Keyword phrase', joinTrigger: 'Member joined', leaveTrigger: 'Member left', keyword: 'Keyword phrase', triggerChannel: 'Trigger channel (optional)', requiredRole: 'Required role (optional)', targetChannel: 'Response channel', response: 'Message EN / RU', responseHint: 'Variables: {user}, {username}, {server}, {count}, {channel}. Mentions do not notify users.', create: 'Create automation', rules: 'Server rules', noRules: 'No automations yet. Create your first rule on the left.', ruleEnabled: 'Enabled', ruleDisabled: 'Disabled', disable: 'Disable', enable: 'Enable', remove: 'Delete', removeConfirm: 'Delete this automation?', keywordRule: 'Keyword phrase', joinRule: 'Member joined', leaveRule: 'Member left', destination: 'Responds in', allChannels: 'Any channel', anyRole: 'Any role', ruleCreated: 'Automation created.', ruleUpdated: 'Automation updated.', ruleRemoved: 'Automation removed.', saveError: 'Could not save.', loadError: 'Could not load data.', passwordError: 'Invalid password.', loginRequired: 'Session expired. Please sign in again.', selectGuild: 'Choose a server from the sidebar.', counters: 'Channel counters', levelRewards: 'Level rewards', shopItems: 'Shop items', loadingAutomations: 'Loading rules...', serverStats: 'Server statistics',
      navEmbeds: 'Embed builder', navVerification: 'Verification', navRoles: 'Roles & shop', navMembers: 'Members', navSecurity: 'Security', security: 'Server security', securitySubtitle: 'Anti-Raid, Anti-Nuke, quarantine, trusted users and emergency lockdown.', raidGuard: 'Raid protection', antiNuke: 'Anti-Nuke', enabled: 'Enabled', disabled: 'Disabled', threshold: 'Trigger threshold', windowSeconds: 'Detection window (sec.)', cooldownMinutes: 'Raid mode duration (min.)', autoLockdown: 'Automatic lockdown', stripRoles: 'Remove dangerous roles from actor', quarantine: 'Quarantine', quarantineNotConfigured: 'Quarantine is not configured. Run /security quarantine-setup in Discord.', lockdown: 'Emergency lockdown', lockdownActive: 'Lockdown is active', lockdownInactive: 'Lockdown is inactive', lockdownWarning: 'Lockdown denies sending messages, reactions and thread creation for @everyone. Roles with explicit channel allows may retain access, and administrators bypass channel overwrites. Channel visibility is unchanged. Previous @everyone permission values are saved for restoration.', enableLockdown: 'Enable lockdown', disableLockdown: 'Restore permissions', saveSecurity: 'Save security settings', securitySaved: 'Security settings saved.', trustedUsers: 'Trusted users', trustedUserId: 'User Discord ID', addTrusted: 'Add trusted user', removeTrusted: 'Remove', securityCases: 'Recent cases', noSecurityCases: 'No cases yet.', raidModeUntil: 'Raid mode until', protectedChannels: 'Quarantine channel', appealsChannel: 'Appeals channel', pendingAppeals: 'Pending appeals', noPendingAppeals: 'No appeals are waiting for review.', acceptAppeal: 'Accept', rejectAppeal: 'Reject', appealNote: 'Review note (optional)', reviewAppealConfirm: 'Confirm the appeal decision?', cases: 'Cases', embeds: 'Embed builder', embedsSubtitle: 'Create a bilingual card and preview it before publishing.', channel: 'Publish channel', titleEn: 'English title', titleRu: 'Russian title', descriptionEn: 'English description', descriptionRu: 'Russian description', footerEn: 'English footer', footerRu: 'Russian footer', color: 'Embed color', imageUrl: 'Large image URL (HTTPS)', thumbnailUrl: 'Thumbnail URL (HTTPS)', preview: 'Discord preview', publishEmbed: 'Publish embed', embedSent: 'Embed published.', verification: 'Verification editor', verificationSubtitle: 'Edit the existing message. Verification roles and channel permissions will remain unchanged.', verificationNotConfigured: 'Verification is not configured. Run /setup verification in Discord first.', verificationChannel: 'Channel', verifiedRole: 'verified role', unverifiedRole: 'unverified role', verificationTitle: 'Message titles', verificationDescription: 'Message text', saveVerification: 'Update message in Discord', verificationSaved: 'Verification message updated.', openMessage: 'Open message', roles: 'Roles & shop', rolesSubtitle: 'Safe server roles and items available for coins.', addShopItem: 'Add or update shop item', shopRole: 'Role for sale', price: 'Price in coins', description: 'Description', shopList: 'Current shop items', noShopItems: 'The shop is empty.', saveShopItem: 'Save shop item', shopSaved: 'Shop item saved.', shopRemoved: 'Shop item removed.', removeShopConfirm: 'Remove this role from the shop?', safeRoles: 'Roles available for assignment', noSafeRoles: 'No assignable roles available. Check the role hierarchy and permissions.', membersPage: 'Server members', membersSubtitle: 'Search members, view activity and manage ordinary roles safely.', searchMembers: 'Search by name or ID', search: 'Search', allMembers: 'Members', noMembers: 'No members found.', nextPage: 'Next page', joinedAt: 'Joined', messages: 'Messages', voiceXp: 'Voice XP', coins: 'Coins', warnings: 'Active warnings', rolesOnMember: 'Member roles', assignRole: 'Assign role', removeRole: 'Remove role', chooseRole: 'Choose a role', memberUpdated: 'Member roles updated.', roleWarning: 'Management, moderation and verification roles are protected from changes in this panel.', loadingMembers: 'Loading members...', sending: 'Publishing...', selectChannel: 'Select a channel', imagePreview: 'Image preview appears after you enter an HTTPS URL.', memberDetail: 'Member details', shopDescriptionHint: 'Up to 300 characters. Shown in the Discord shop.', titleLimit: 'Up to 100 characters per language.', descriptionLimit: 'Up to 1700 characters per language.'
    }
  };

  const t = key => text[state.language][key] || key;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const number = value => new Intl.NumberFormat(state.language === 'ru' ? 'ru-RU' : 'en-US').format(Number(value || 0));

  function showToast(message, error = false) {
    toast.textContent = message;
    toast.classList.toggle('error', error);
    toast.classList.remove('hidden');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.add('hidden'), 4200);
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.method && options.method !== 'GET' && state.csrf) headers['X-CSRF-Token'] = state.csrf;
    const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== '/api/login') {
      showLogin();
      throw new Error(t('loginRequired'));
    }
    if (!response.ok) throw new Error(data.error || t('loadError'));
    return data;
  }

  function showLogin() {
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
    state.csrf = '';
  }

  function showApp() {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
  }

  function optionList(channels, type, selected, emptyLabel = '') {
    const list = channels.filter(channel => channel.type === type);
    return `<option value="">${esc(emptyLabel || t('noChannel'))}</option>${list.map(channel => `<option value="${esc(channel.id)}" ${channel.id === selected ? 'selected' : ''}>#${esc(channel.name)}</option>`).join('')}`;
  }

  function renderOverview() {
    const data = state.overview;
    if (!data) return;
    const s = data.summary;
    const settings = data.settings;
    const moduleRows = [
      ['moderation', Boolean(settings.moderation_enabled)],
      ['linksFilter', Boolean(settings.block_links)],
      ['welcome', Boolean(settings.welcome_channel_id)],
      ['goodbye', Boolean(settings.goodbye_channel_id)],
      ['starboard', Boolean(settings.starboard_channel_id)],
      ['birthdaysModule', Boolean(settings.birthday_channel_id)]
    ];
    $('#view-overview').innerHTML = `
      <div class="welcome-banner"><div><p class="eyebrow">${esc(data.guild.name.toUpperCase())}</p><h2>${t('serverWelcome')}</h2><p>${t('serverSubtitle')}</p></div><div class="banner-glyph">◈</div></div>
      <div class="stats-grid">
        ${statCard('♧', t('members'), data.guild.memberCount)}
        ${statCard('▤', t('channels'), data.guild.channelCount)}
        ${statCard('⚑', t('activeWarnings'), s.activeWarnings)}
        ${statCard('▣', t('openTickets'), s.openTickets)}
        ${statCard('🎂', t('birthdays'), s.registeredBirthdays)}
        ${statCard('✦', t('giveaways'), s.activeGiveaways)}
        ${statCard('◷', t('pendingReminders'), s.pendingReminders)}
        ${statCard('⌁', t('automationsCount'), `${s.automationEnabled}/${s.automationTotal}`)}
      </div>
      <div class="content-grid">
        <div class="panel-card"><h3>${t('moduleStatus')}</h3><p class="panel-subtitle">${t('moduleStatusSubtitle')}</p><div class="module-list">${moduleRows.map(([name, enabled]) => `<div class="module-row"><div><div class="module-name">${t(name)}</div></div><span class="pill ${enabled ? '' : 'off'}">${enabled ? t('enabled') : t('disabled')}</span></div>`).join('')}</div></div>
        <div class="panel-card"><h3>${t('serverStats')}</h3><p class="panel-subtitle">${t('serverSubtitle')}</p><div class="module-list">
          ${metricRow(t('botPing'), `${Math.max(0, data.ping)} ms`)}
          ${metricRow(t('xpUsers'), s.xpUsers)}
          ${metricRow(t('economyUsers'), s.economyUsers)}
          ${metricRow(t('counters'), s.serverCounters)}
          ${metricRow(t('levelRewards'), s.levelRewards)}
          ${metricRow(t('shopItems'), s.shopItems)}
          </div>
        </div>
      </div>
      <div class="panel-card spaced-top"><h3>${t('quickActions')}</h3><p class="panel-subtitle">${t('quickActionsSubtitle')}</p><div class="quick-actions"><button class="quick-action" data-go="settings"><span>${t('editSettings')}</span><span>→</span></button><button class="quick-action" data-go="automations"><span>${t('manageAutomations')}</span><span>→</span></button></div></div>`;
  }

  function statCard(icon, label, value) {
    const shown = typeof value === 'string' && !Number.isFinite(Number(value)) ? esc(value) : number(value);
    return `<div class="stat-card"><div class="stat-label"><span class="stat-icon">${icon}</span>${esc(label)}</div><strong class="stat-value">${shown}</strong></div>`;
  }

  function metricRow(label, value) {
    return `<div class="module-row"><span class="module-name">${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }

  function renderSettings() {
    const data = state.overview;
    if (!data) return;
    const s = data.settings;
    const channels = data.channels;
    $('#view-settings').innerHTML = `
      <div class="section-heading"><div><h2>${t('settings')}</h2><p>${t('settingsSubtitle')}</p></div></div>
      <form id="settings-form" class="settings-layout">
        <div class="panel-card form-stack"><div><h3>${t('channelsText')}</h3><p class="panel-subtitle">${t('settingsNote')}</p></div>
          ${selectField('welcome_channel_id', t('welcomeChannel'), optionList(channels, 'text', s.welcome_channel_id))}
          ${textareaField('welcome_message', t('welcomeMessage'), s.welcome_message, t('messageHint'))}
          ${selectField('goodbye_channel_id', t('goodbyeChannel'), optionList(channels, 'text', s.goodbye_channel_id))}
          ${textareaField('goodbye_message', t('goodbyeMessage'), s.goodbye_message, t('messageHint'))}
          <div class="field-grid">
            ${selectField('log_channel_id', t('logChannel'), optionList(channels, 'text', s.log_channel_id))}
            ${selectField('invite_log_channel_id', t('inviteChannel'), optionList(channels, 'text', s.invite_log_channel_id))}
            ${selectField('starboard_channel_id', t('starboardChannel'), optionList(channels, 'text', s.starboard_channel_id))}
            ${selectField('birthday_channel_id', t('birthdayChannel'), optionList(channels, 'text', s.birthday_channel_id))}
            ${selectField('guide_channel_id', t('guideChannel'), optionList(channels, 'text', s.guide_channel_id))}
            ${selectField('giveaways_channel_id', t('giveawayChannel'), optionList(channels, 'text', s.giveaways_channel_id))}
          </div>
        </div>
        <div class="panel-card form-stack"><div><h3>${t('moderationTitle')}</h3><p class="panel-subtitle">${t('settingsSubtitle')}</p></div>
          <label class="checkbox-line"><input type="checkbox" name="moderation_enabled" ${s.moderation_enabled ? 'checked' : ''}><span><strong>${t('moderationEnabled')}</strong><small>${t('moderationHint')}</small></span></label>
          <label class="checkbox-line"><input type="checkbox" name="block_links" ${s.block_links ? 'checked' : ''}><span><strong>${t('blockLinks')}</strong><small>${t('blockLinksHint')}</small></span></label>
          <div class="field"><label for="starboard_threshold">${t('starboardThreshold')}</label><input id="starboard_threshold" name="starboard_threshold" type="number" min="1" max="50" value="${esc(s.starboard_threshold)}"></div>
          <div class="field"><label for="birthday_timezone">${t('timezone')}</label><input id="birthday_timezone" name="birthday_timezone" maxlength="80" value="${esc(s.birthday_timezone)}"><div class="hint">${t('timezoneHint')}</div></div>
          <div class="notice">${t('settingsNote')}</div>
          <div class="form-actions"><button class="primary" type="submit">${t('save')}</button></div>
        </div>
      </form>`;
  }

  function selectField(name, label, options) {
    return `<div class="field"><label for="${name}">${esc(label)}</label><select id="${name}" name="${name}">${options}</select></div>`;
  }

  function textareaField(name, label, value, hint) {
    return `<div class="field"><label for="${name}">${esc(label)}</label><textarea id="${name}" name="${name}" maxlength="1800">${esc(value)}</textarea><div class="hint">${esc(hint)}</div></div>`;
  }

  function renderAutomations() {
    const data = state.overview;
    if (!data) return;
    const channelOptions = optionList(data.channels, 'text', null);
    const roleOptions = `<option value="">${t('anyRole')}</option>${data.roles.map(role => `<option value="${esc(role.id)}">@${esc(role.name)}</option>`).join('')}`;
    $('#view-automations').innerHTML = `
      <div class="section-heading"><div><h2>${t('automations')}</h2><p>${t('automationSubtitle')}</p></div><span class="pill">${data.automations.length}/25</span></div>
      <div class="automation-layout">
        <div class="panel-card form-stack"><div><h3>${t('createRule')}</h3><p class="panel-subtitle">${t('automationSubtitle')}</p></div>
          <form id="automation-form" class="form-stack">
            <div class="field"><label for="trigger_type">${t('trigger')}</label><select id="trigger_type" name="trigger_type"><option value="keyword">${t('keywordTrigger')}</option><option value="member_join">${t('joinTrigger')}</option><option value="member_leave">${t('leaveTrigger')}</option></select></div>
            <div class="field" id="keyword-field"><label for="keyword">${t('keyword')}</label><input id="keyword" name="keyword" maxlength="80" minlength="2" placeholder="help / помощь"><div class="hint">2–80 characters</div></div>
            <div class="field" id="trigger-channel-field"><label for="trigger_channel_id">${t('triggerChannel')}</label><select id="trigger_channel_id" name="trigger_channel_id">${channelOptions}</select></div>
            <div class="field" id="required-role-field"><label for="required_role_id">${t('requiredRole')}</label><select id="required_role_id" name="required_role_id">${roleOptions}</select></div>
            <div class="field"><label for="target_channel_id">${t('targetChannel')}</label><select id="target_channel_id" name="target_channel_id" required>${channelOptions}</select></div>
            <div class="field"><label for="response">${t('response')}</label><textarea id="response" name="response" maxlength="1800" required placeholder="🇺🇸 Welcome {user}!\n🇷🇺 Добро пожаловать, {user}!"></textarea><div class="hint">${t('responseHint')}</div></div>
            <button type="submit" class="primary">${t('create')}</button>
          </form>
        </div>
        <div class="panel-card"><h3>${t('rules')}</h3><p class="panel-subtitle">${t('automationSubtitle')}</p><div id="automation-list" class="automation-list">${renderAutomationList(data.automations, data.channels, data.roles)}</div></div>
      </div>`;
    updateKeywordVisibility();
  }

  function renderAutomationList(automations, channels, roles) {
    if (!automations.length) return `<div class="empty-state">${t('noRules')}</div>`;
    return automations.map(rule => {
      const triggerLabel = rule.trigger_type === 'keyword' ? t('keywordRule') : rule.trigger_type === 'member_join' ? t('joinRule') : t('leaveRule');
      const target = channels.find(channel => channel.id === rule.target_channel_id);
      const triggerChannel = channels.find(channel => channel.id === rule.trigger_channel_id);
      const role = roles.find(item => item.id === rule.required_role_id);
      const details = [rule.keyword ? `“${esc(rule.keyword)}”` : '', triggerChannel ? `#${esc(triggerChannel.name)}` : t('allChannels'), role ? `@${esc(role.name)}` : t('anyRole')].filter(Boolean).join(' · ');
      return `<article class="automation-item"><div class="automation-top"><div><strong>#${rule.id} · ${esc(triggerLabel)}</strong><div class="automation-meta">${esc(details)} · ${t('destination')} #${esc(target?.name || 'unknown')}</div></div><span class="pill ${rule.enabled ? '' : 'off'}">${rule.enabled ? t('ruleEnabled') : t('ruleDisabled')}</span></div><div class="automation-response">${esc(rule.response)}</div><div class="automation-actions"><button class="small-button" data-toggle-rule="${rule.id}" data-enabled="${rule.enabled ? '1' : '0'}">${rule.enabled ? t('disable') : t('enable')}</button><button class="small-button delete" data-delete-rule="${rule.id}">${t('remove')}</button></div></article>`;
    }).join('');
  }

  function updateKeywordVisibility() {
    const select = $('#trigger_type');
    if (!select) return;
    const isKeyword = select.value === 'keyword';
    $('#keyword-field').classList.toggle('hidden', !isKeyword);
    $('#trigger-channel-field').classList.toggle('hidden', !isKeyword);
    $('#required-role-field').classList.toggle('hidden', !isKeyword);
    $('#keyword').required = isKeyword;
  }

  function renderEmbeds() {
    const data = state.overview;
    if (!data) return;
    const channels = optionList(data.channels, 'text', null, t('selectChannel'));
    $('#view-embeds').innerHTML = `
      <div class="section-heading"><div><h2>${t('embeds')}</h2><p>${t('embedsSubtitle')}</p></div></div>
      <div class="builder-layout">
        <form id="embed-form" class="panel-card form-stack">
          <div class="field"><label for="embed-channel">${t('channel')}</label><select id="embed-channel" name="channel_id" required>${channels}</select></div>
          <div class="field-grid">
            <div class="field"><label for="embed-title-en">${t('titleEn')}</label><input id="embed-title-en" name="title_en" maxlength="100" placeholder="Welcome to our community"></div>
            <div class="field"><label for="embed-title-ru">${t('titleRu')}</label><input id="embed-title-ru" name="title_ru" maxlength="100" placeholder="Добро пожаловать в наше сообщество"></div>
          </div>
          <div class="field-grid">
            <div class="field"><label for="embed-description-en">${t('descriptionEn')}</label><textarea id="embed-description-en" name="description_en" maxlength="1700" required placeholder="Write your English message..."></textarea><div class="hint">${t('descriptionLimit')}</div></div>
            <div class="field"><label for="embed-description-ru">${t('descriptionRu')}</label><textarea id="embed-description-ru" name="description_ru" maxlength="1700" required placeholder="Напиши сообщение на русском..."></textarea><div class="hint">${t('descriptionLimit')}</div></div>
          </div>
          <div class="field-grid">
            <div class="field"><label for="embed-footer-en">${t('footerEn')}</label><input id="embed-footer-en" name="footer_en" maxlength="250"></div>
            <div class="field"><label for="embed-footer-ru">${t('footerRu')}</label><input id="embed-footer-ru" name="footer_ru" maxlength="250"></div>
          </div>
          <div class="field-grid">
            <div class="field"><label for="embed-color">${t('color')}</label><input id="embed-color" name="color" type="color" value="#5865F2"></div>
            <div class="field"><label for="embed-image">${t('imageUrl')}</label><input id="embed-image" name="image_url" type="url" maxlength="2000" placeholder="https://example.com/image.png"></div>
          </div>
          <div class="field"><label for="embed-thumbnail">${t('thumbnailUrl')}</label><input id="embed-thumbnail" name="thumbnail_url" type="url" maxlength="2000" placeholder="https://example.com/icon.png"></div>
          <button type="submit" class="primary">${t('publishEmbed')}</button>
        </form>
        <div class="panel-card preview-panel"><h3>${t('preview')}</h3><div id="embed-preview" class="discord-preview"></div></div>
      </div>`;
    updateEmbedPreview();
  }

  function updateEmbedPreview() {
    const preview = $('#embed-preview');
    const form = $('#embed-form');
    if (!preview || !form) return;
    const titleEn = form.elements.title_en.value.trim();
    const titleRu = form.elements.title_ru.value.trim();
    const descriptionEn = form.elements.description_en.value.trim();
    const descriptionRu = form.elements.description_ru.value.trim();
    const footerEn = form.elements.footer_en.value.trim();
    const footerRu = form.elements.footer_ru.value.trim();
    const color = /^#[0-9a-fA-F]{6}$/.test(form.elements.color.value) ? form.elements.color.value : '#5865F2';
    const image = safePreviewUrl(form.elements.image_url.value);
    const thumbnail = safePreviewUrl(form.elements.thumbnail_url.value);
    preview.style.setProperty('--embed-color', color);
    preview.innerHTML = `
      <div class="discord-embed-head"><div class="discord-embed-author"><span class="mini-app-icon">CB</span><strong>Community Bot</strong><span>APP</span></div><div class="discord-embed-body">
      <div class="discord-embed-title">${esc(titleEn ? `🇺🇸 ${titleEn}` : '')}${titleEn && titleRu ? ' · ' : ''}${titleRu ? esc(`🇷🇺 ${titleRu}`) : (!titleEn ? `<span class="preview-placeholder">${esc(t('titleEn'))} / ${esc(t('titleRu'))}</span>` : '')}</div>
      <div class="discord-embed-description">${descriptionEn ? `<p>🇺🇸 <b>English</b><br>${esc(descriptionEn).replace(/\n/g, '<br>')}</p>` : ''}${descriptionRu ? `<p>🇷🇺 <b>Русский</b><br>${esc(descriptionRu).replace(/\n/g, '<br>')}</p>` : ''}${!descriptionEn && !descriptionRu ? `<span class="preview-placeholder">${esc(t('descriptionEn'))} / ${esc(t('descriptionRu'))}</span>` : ''}</div>
      ${thumbnail ? `<img class="embed-thumbnail" src="${esc(thumbnail)}" alt="">` : ''}
      ${image ? `<img class="embed-image" src="${esc(image)}" alt="">` : ''}
      ${footerEn || footerRu ? `<div class="discord-embed-footer">${esc(footerEn ? `🇺🇸 ${footerEn}` : '')}${footerEn && footerRu ? ' · ' : ''}${esc(footerRu ? `🇷🇺 ${footerRu}` : '')}</div>` : ''}
      </div></div>`;
  }

  function safePreviewUrl(value) {
    try { const url = new URL(value); return url.protocol === 'https:' ? url.toString() : ''; } catch { return ''; }
  }

  async function renderVerification() {
    const data = state.overview;
    if (!data) return;
    $('#view-verification').innerHTML = `<div class="loading-inline"><div class="spinner"></div>${t('loadingData')}</div>`;
    try {
      state.verification = await api(`/api/guilds/${state.guildId}/verification`);
      const v = state.verification;
      if (!v.configured) {
        $('#view-verification').innerHTML = `<div class="section-heading"><div><h2>${t('verification')}</h2><p>${t('verificationSubtitle')}</p></div></div><div class="notice">${t('verificationNotConfigured')}</div>`;
        return;
      }
      $('#view-verification').innerHTML = `
        <div class="section-heading"><div><h2>${t('verification')}</h2><p>${t('verificationSubtitle')}</p></div>${v.messageUrl ? `<a class="secondary link-button" href="${esc(v.messageUrl)}" target="_blank" rel="noopener noreferrer">${t('openMessage')} ↗</a>` : ''}</div>
        <div class="panel-card form-stack verification-meta">
          <div class="field-grid">
            <div><small>${t('verificationChannel')}</small><strong>#${esc(v.channel?.name || 'unknown')}</strong></div>
            <div><small>${t('verifiedRole')}</small><strong style="color:${esc(v.verifiedRole?.color || '#2ecc71')}">@${esc(v.verifiedRole?.name || 'verified')}</strong></div>
            <div><small>${t('unverifiedRole')}</small><strong style="color:${esc(v.unverifiedRole?.color || '#e67e22')}">@${esc(v.unverifiedRole?.name || 'unverified')}</strong></div>
            <div><small>Emoji</small><strong>✅</strong></div>
          </div>
          <form id="verification-form" class="form-stack">
            <h3>${t('verificationTitle')}</h3>
            <div class="field-grid"><div class="field"><label for="verify-title-en">${t('titleEn')}</label><input id="verify-title-en" name="title_en" maxlength="110" required value="${esc(v.copy.titleEn)}"></div><div class="field"><label for="verify-title-ru">${t('titleRu')}</label><input id="verify-title-ru" name="title_ru" maxlength="110" required value="${esc(v.copy.titleRu)}"></div></div>
            <h3>${t('verificationDescription')}</h3>
            <div class="field-grid"><div class="field"><label for="verify-description-en">${t('descriptionEn')}</label><textarea id="verify-description-en" name="description_en" maxlength="1700" required>${esc(v.copy.descriptionEn)}</textarea></div><div class="field"><label for="verify-description-ru">${t('descriptionRu')}</label><textarea id="verify-description-ru" name="description_ru" maxlength="1700" required>${esc(v.copy.descriptionRu)}</textarea></div></div>
            <div class="notice">${t('verificationSubtitle')}</div>
            <div class="form-actions"><button class="primary" type="submit">${t('saveVerification')}</button></div>
          </form>
        </div>`;
    } catch (error) {
      $('#view-verification').innerHTML = `<div class="notice">${esc(error.message || t('loadError'))}</div>`;
    }
  }

  function renderRoles() {
    const data = state.overview;
    if (!data) return;
    const roles = data.safeShopRoles || [];
    const roleOptions = `<option value="">${t('chooseRole')}</option>${roles.map(role => `<option value="${esc(role.id)}">${esc(role.name)}</option>`).join('')}`;
    const items = data.shopItems || [];
    $('#view-roles').innerHTML = `
      <div class="section-heading"><div><h2>${t('roles')}</h2><p>${t('rolesSubtitle')}</p></div></div>
      <div class="roles-layout">
        <div class="panel-card form-stack"><h3>${t('addShopItem')}</h3>
          <form id="shop-form" class="form-stack"><div class="field"><label for="shop-role">${t('shopRole')}</label><select id="shop-role" name="role_id" required>${roleOptions}</select></div>
          <div class="field"><label for="shop-price">${t('price')}</label><input id="shop-price" name="price" type="number" min="1" max="1000000000" step="1" required></div>
          <div class="field"><label for="shop-description">${t('description')}</label><textarea id="shop-description" name="description" maxlength="300"></textarea><div class="hint">${t('shopDescriptionHint')}</div></div>
          <div class="notice">${t('roleWarning')}</div><button class="primary" type="submit">${t('saveShopItem')}</button></form>
        </div>
        <div class="panel-card"><h3>${t('shopList')}</h3><div class="shop-list">${items.length ? items.map(item => `<div class="shop-item"><span class="role-swatch" style="background:${esc(item.role_color || '#808080')}"></span><div class="shop-item-main"><strong>${esc(item.role_name)}</strong><small>${number(item.price)} ${t('coins')}${item.description ? ` · ${esc(item.description)}` : ''}</small></div><button class="small-button delete" data-delete-shop="${esc(item.role_id)}">${t('remove')}</button></div>`).join('') : `<div class="empty-state">${t('noShopItems')}</div>`}</div></div>
      </div>
      <div class="panel-card spaced-top"><h3>${t('safeRoles')}</h3><div class="role-grid">${roles.map(role => `<div class="role-chip"><span class="role-swatch" style="background:${esc(role.color)}"></span><span>${esc(role.name)}</span><small>${number(role.position)}</small></div>`).join('') || `<div class="empty-state">${t('noSafeRoles')}</div>`}</div></div>`;
  }

  async function loadMembers(reset = true) {
    if (!state.guildId) return;
    if (reset) { state.members = []; state.membersCursor = null; state.membersLoaded = false; }
    const view = $('#view-members');
    if (!view) return;
    if (state.membersLoading && !reset) return;
    if (reset) state.memberLoadToken += 1;
    const requestToken = state.memberLoadToken;
    state.membersLoading = true;
    if (!state.members.length) view.innerHTML = `<div class="loading-inline"><div class="spinner"></div>${t('loadingMembers')}</div>`;
    try {
      const params = new URLSearchParams();
      if (state.membersQuery) params.set('q', state.membersQuery);
      if (!state.membersQuery && !reset && state.membersCursor) params.set('after', state.membersCursor);
      const result = await api(`/api/guilds/${state.guildId}/members?${params.toString()}`);
      if (requestToken !== state.memberLoadToken) return;
      state.members = reset ? result.members : [...state.members, ...result.members];
      state.membersCursor = result.nextAfter;
      state.membersLoaded = true;
      renderMembers();
    } catch (error) {
      if (requestToken === state.memberLoadToken) {
        state.membersLoaded = true;
        view.innerHTML = `<div class="notice">${esc(error.message || t('loadError'))}</div>`;
      }
    } finally {
      if (requestToken === state.memberLoadToken) state.membersLoading = false;
    }
  }

  async function loadMemberDetail(memberId) {
    state.selectedMemberId = memberId;
    state.memberDetail = null;
    const requestToken = ++state.memberDetailToken;
    const guildId = state.guildId;
    renderMembers();
    try {
      const result = await api(`/api/guilds/${guildId}/members/${memberId}`);
      if (requestToken !== state.memberDetailToken || guildId !== state.guildId) return;
      state.memberDetail = result;
      renderMembers();
    } catch (error) { if (requestToken === state.memberDetailToken) showToast(error.message || t('loadError'), true); }
  }

  function renderMembers() {
    const view = $('#view-members');
    if (!view) return;
    const items = state.members || [];
    const detail = state.memberDetail;
    const m = detail?.member;
    const roles = detail?.assignableRoles || [];
    view.innerHTML = `
      <div class="section-heading"><div><h2>${t('membersPage')}</h2><p>${t('membersSubtitle')}</p></div></div>
      <form id="member-search-form" class="member-search"><input name="query" id="member-query" maxlength="80" value="${esc(state.membersQuery)}" placeholder="${t('searchMembers')}"><button class="secondary" type="submit">${t('search')}</button><button class="small-button" type="button" data-clear-member-search="1">×</button></form>
      <div class="members-layout">
        <div class="panel-card"><h3>${t('allMembers')}</h3><div class="member-list">${items.length ? items.map(member => `<button class="member-row ${member.id === state.selectedMemberId ? 'selected' : ''}" data-member-id="${esc(member.id)}"><img src="${esc(member.avatar)}" alt=""><span><strong>${esc(member.displayName)}</strong><small>@${esc(member.username)} · ${number(member.roleCount)} roles</small></span><b>→</b></button>`).join('') : `<div class="empty-state">${t('noMembers')}</div>`}</div>${state.membersCursor && !state.membersQuery ? `<button class="secondary wide" data-member-next="1">${t('nextPage')}</button>` : ''}</div>
        <div class="panel-card member-detail">${m ? `
          <div class="member-profile"><img src="${esc(m.avatar)}" alt=""><div><h3>${esc(m.displayName)}</h3><small>@${esc(m.username)} · ${esc(m.id)}</small></div></div>
          <div class="member-metrics"><div><small>XP</small><strong>${number(m.xp)}</strong></div><div><small>${t('voiceXp')}</small><strong>${number(m.voiceXp)}</strong></div><div><small>${t('messages')}</small><strong>${number(m.messages)}</strong></div><div><small>${t('coins')}</small><strong>${number(m.coins)}</strong></div><div><small>${t('warnings')}</small><strong>${number(m.activeWarnings)}</strong></div><div><small>${t('joinedAt')}</small><strong>${m.joinedAt ? new Date(m.joinedAt).toLocaleDateString(state.language === 'ru' ? 'ru-RU' : 'en-US') : '—'}</strong></div></div>
          <h4>${t('rolesOnMember')}</h4><div class="member-role-list">${m.roles.length ? m.roles.map(role => `<span class="role-tag"><i style="background:${esc(role.color)}"></i>${esc(role.name)}</span>`).join('') : '—'}</div>
          ${!m.isBot ? `<div class="role-manage"><label for="member-role-select">${t('chooseRole')}</label><select id="member-role-select"><option value="">${t('chooseRole')}</option>${roles.map(role => `<option value="${esc(role.id)}">${esc(role.name)}</option>`).join('')}</select><div class="form-actions"><button class="secondary" data-role-action="add" ${roles.length ? '' : 'disabled'}>${t('assignRole')}</button><button class="small-button delete" data-role-action="remove" ${roles.length ? '' : 'disabled'}>${t('removeRole')}</button></div></div>` : ''}
          <div class="notice spaced-top">${t('roleWarning')}</div>` : `<div class="empty-state">${t('memberDetail')}</div>`}</div>
      </div>`;
  }

  async function loadSecurity() {
    const view = $('#view-security');
    if (!view || !state.guildId) return;
    view.innerHTML = `<div class="loading-inline"><div class="spinner"></div>${t('loadingData')}</div>`;
    try {
      state.security = await api(`/api/guilds/${state.guildId}/security`);
      renderSecurity();
    } catch (error) {
      view.innerHTML = `<div class="notice">${esc(error.message || t('loadError'))}</div>`;
    }
  }

  function renderSecurity() {
    const view = $('#view-security');
    const data = state.security;
    if (!view || !data) return;
    const s = data.settings;
    const quarantine = data.quarantine;
    const raidUntil = s.raid_until && s.raid_until > Date.now() ? new Date(s.raid_until).toLocaleString(state.language === 'ru' ? 'ru-RU' : 'en-US') : t('disabled');
    view.innerHTML = `
      <div class="section-heading"><div><h2>${t('security')}</h2><p>${t('securitySubtitle')}</p></div></div>
      <div class="notice">${t('lockdownWarning')}</div>
      <form id="security-form" class="settings-layout spaced-top">
        <div class="panel-card form-stack">
          <h3>${t('raidGuard')}</h3>
          <label class="checkbox-line"><input type="checkbox" name="raid_enabled" ${s.raid_enabled ? 'checked' : ''}><span><strong>${t('raidGuard')}</strong><small>${state.language === 'ru' ? 'Обнаруживать резкий всплеск новых участников.' : 'Detect a sudden spike in new members.'}</small></span></label>
          ${numberField('raid_threshold', t('threshold'), s.raid_threshold, 3, 50)}
          ${numberField('raid_window_seconds', t('windowSeconds'), s.raid_window_seconds, 5, 60)}
          ${numberField('raid_cooldown_minutes', t('cooldownMinutes'), s.raid_cooldown_minutes, 1, 120)}
          <label class="checkbox-line"><input type="checkbox" name="raid_auto_lockdown" ${s.raid_auto_lockdown ? 'checked' : ''}><span><strong>${t('autoLockdown')}</strong><small>${state.language === 'ru' ? 'Опционально блокировать отправку сообщений при срабатывании.' : 'Optionally lock message sending when triggered.'}</small></span></label>
          <div class="module-row"><span>${t('raidModeUntil')}</span><strong>${esc(raidUntil)}</strong></div>
        </div>
        <div class="panel-card form-stack">
          <h3>${t('antiNuke')}</h3>
          <label class="checkbox-line"><input type="checkbox" name="antinuke_enabled" ${s.antinuke_enabled ? 'checked' : ''}><span><strong>${t('antiNuke')}</strong><small>${state.language === 'ru' ? 'Следить за сериями удаления каналов/ролей, банов и создания вебхуков. Боту нужно право View Audit Log.' : 'Monitor bursts of channel/role deletion, bans and webhook creation. The bot needs View Audit Log.'}</small></span></label>
          ${numberField('antinuke_threshold', t('threshold'), s.antinuke_threshold, 3, 20)}
          ${numberField('antinuke_window_seconds', t('windowSeconds'), s.antinuke_window_seconds, 5, 60)}
          <label class="checkbox-line"><input type="checkbox" name="antinuke_auto_lockdown" ${s.antinuke_auto_lockdown ? 'checked' : ''}><span><strong>${t('autoLockdown')}</strong><small>${state.language === 'ru' ? 'Автоматически заблокировать отправку сообщений при пороге.' : 'Automatically lock message sending when threshold is reached.'}</small></span></label>
          <label class="checkbox-line"><input type="checkbox" name="antinuke_auto_strip_roles" ${s.antinuke_auto_strip_roles ? 'checked' : ''}><span><strong>${t('stripRoles')}</strong><small>${state.language === 'ru' ? 'Опасная мера: снимает управленческие роли с инициатора, если они ниже роли бота.' : 'High-impact action: removes manageable privileged roles from the actor.'}</small></span></label>
        </div>
        <div class="panel-card form-stack">
          <h3>${t('lockdown')}</h3>
          <div class="security-status ${s.lockdown_active ? 'active' : ''}"><span class="status-dot"></span><strong>${s.lockdown_active ? t('lockdownActive') : t('lockdownInactive')}</strong></div>
          <div class="form-actions"><button class="danger-button" type="button" data-security-lockdown="on" ${s.lockdown_active ? 'disabled' : ''}>${t('enableLockdown')}</button><button class="secondary" type="button" data-security-lockdown="off" ${!s.lockdown_active ? 'disabled' : ''}>${t('disableLockdown')}</button></div>
          <p class="panel-subtitle">${state.language === 'ru' ? `Сохранено резервных записей прав: ${data.lockdownBackupCount}.` : `Saved permission backups: ${data.lockdownBackupCount}.`}</p>
        </div>
        <div class="panel-card form-stack">
          <h3>${t('quarantine')}</h3>
          ${quarantine?.role ? `<div class="module-row"><span>Role</span><strong>${esc(quarantine.role.name)}</strong></div><div class="module-row"><span>Channel</span><strong>#${esc(quarantine.channel?.name || 'missing')}</strong></div>${quarantine.staffRole ? `<div class="module-row"><span>Staff</span><strong>${esc(quarantine.staffRole.name)}</strong></div>` : `<div class="module-row"><span>Staff</span><strong>${state.language === 'ru' ? 'Только администраторы' : 'Administrators only'}</strong></div>`}` : `<div class="notice">${t('quarantineNotConfigured')}</div>`}
          <p class="panel-subtitle">${state.language === 'ru' ? 'Настрой карантин командой /security quarantine-setup и укажи staff-role, чтобы модераторы без Administrator видели обращения.' : 'Run /security quarantine-setup and choose staff-role so moderators without Administrator can access quarantine.'}</p>
          <div class="module-row"><span>${t('appealsChannel')}</span><strong>${data.appealsChannel ? `#${esc(data.appealsChannel.name)}` : t('disabled')}</strong></div>
        </div>
        <div class="form-actions"><button class="primary" type="submit">${t('saveSecurity')}</button></div>
      </form>
      <div class="content-grid spaced-top">
        <div class="panel-card"><h3>${t('trustedUsers')}</h3>
          <form id="security-trusted-form" class="form-stack"><input name="user_id" minlength="17" maxlength="20" inputmode="numeric" pattern="[0-9]{17,20}" placeholder="${t('trustedUserId')}" required><button class="secondary" type="submit">${t('addTrusted')}</button></form>
          <div class="module-list spaced-top">${data.trustedUsers.length ? data.trustedUsers.map(user => `<div class="module-row"><span>${esc(user.user_id)}</span><button class="small-button delete" data-trusted-remove="${esc(user.user_id)}">${t('removeTrusted')}</button></div>`).join('') : `<div class="empty-state">${state.language === 'ru' ? 'Список пуст.' : 'List is empty.'}</div>`}</div>
        </div>
        <div class="panel-card"><h3>${t('securityCases')}</h3><div class="module-list">${data.cases.length ? data.cases.map(item => `<div class="case-row"><strong>#${number(item.id)} · ${esc(item.action)}</strong><small>${esc(item.status)} · ${item.target_id ? esc(item.target_id) : '—'}</small><p>${esc(item.reason)}</p></div>`).join('') : `<div class="empty-state">${t('noSecurityCases')}</div>`}</div></div>
        <div class="panel-card"><h3>${t('pendingAppeals')}</h3><div class="module-list">${data.appeals.length ? data.appeals.map(item => `<div class="case-row"><strong>Appeal #${number(item.id)} · Case #${number(item.case_id)}</strong><small>${esc(item.user_id)} · ${new Date(item.created_at).toLocaleString(state.language === 'ru' ? 'ru-RU' : 'en-US')}</small><p>${esc(item.message)}</p><div class="form-actions"><button class="small-button" data-review-appeal="accepted" data-appeal-id="${number(item.id)}">${t('acceptAppeal')}</button><button class="small-button delete" data-review-appeal="rejected" data-appeal-id="${number(item.id)}">${t('rejectAppeal')}</button></div></div>`).join('') : `<div class="empty-state">${t('noPendingAppeals')}</div>`}</div></div>
      </div>`;
  }

  function numberField(name, label, value, min, max) {
    return `<label class="field"><span>${esc(label)}</span><input type="number" name="${esc(name)}" value="${Number(value)}" min="${min}" max="${max}" required></label>`;
  }

  async function loadGuilds() {
    const data = await api('/api/guilds');
    state.guilds = data.guilds;
    const select = $('#guild-select');
    select.innerHTML = state.guilds.length
      ? state.guilds.map(guild => `<option value="${esc(guild.id)}">${esc(guild.name)}</option>`).join('')
      : `<option value="">${t('noGuilds')}</option>`;
    if (!state.guilds.length) {
      $('#loading-state').classList.add('hidden');
      return;
    }
    state.guildId = state.guilds[0].id;
    select.value = state.guildId;
    await loadOverview();
  }

  async function loadOverview() {
    if (!state.guildId) return;
    $('#loading-state').classList.remove('hidden');
    document.querySelectorAll('.page-view').forEach(section => section.classList.add('hidden'));
    try {
      state.overview = await api(`/api/guilds/${encodeURIComponent(state.guildId)}/overview`);
      renderCurrentView();
    } catch (error) {
      showToast(error.message || t('loadError'), true);
    } finally {
      $('#loading-state').classList.add('hidden');
    }
  }

  function renderCurrentView() {
    document.querySelectorAll('.page-view').forEach(section => section.classList.add('hidden'));
    const current = $(`#view-${state.view}`);
    current.classList.remove('hidden');
    if (state.view === 'overview') renderOverview();
    if (state.view === 'settings') renderSettings();
    if (state.view === 'automations') renderAutomations();
    if (state.view === 'embeds') renderEmbeds();
    if (state.view === 'verification') void renderVerification();
    if (state.view === 'roles') renderRoles();
    if (state.view === 'members') { renderMembers(); if (!state.membersLoaded && !state.membersLoading) void loadMembers(true); }
    if (state.view === 'security') void loadSecurity();
    $('#page-title').textContent = t(state.view === 'overview' ? 'overview' : state.view === 'settings' ? 'settings' : state.view === 'automations' ? 'automations' : state.view === 'embeds' ? 'embeds' : state.view === 'verification' ? 'verification' : state.view === 'roles' ? 'roles' : state.view === 'members' ? 'membersPage' : 'security');
    document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === state.view));
  }

  async function initialize() {
    try {
      const me = await api('/api/me');
      state.csrf = me.csrf;
      showApp();
      await loadGuilds();
    } catch {
      showLogin();
    }
  }

  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    loginError.textContent = '';
    const password = $('#login-password').value;
    try {
      const result = await api('/api/login', { method: 'POST', body: JSON.stringify({ password }) });
      state.csrf = result.csrf;
      $('#login-password').value = '';
      showApp();
      await loadGuilds();
    } catch (error) {
      loginError.textContent = error.message || t('passwordError');
    }
  });

  $('#logout-button').addEventListener('click', async () => {
    try { await api('/api/logout', { method: 'POST', body: '{}' }); } catch { /* local logout anyway */ }
    showLogin();
  });

  $('#guild-select').addEventListener('change', async event => {
    state.guildId = event.target.value;
    state.members = []; state.membersCursor = null; state.membersQuery = ''; state.selectedMemberId = ''; state.memberDetail = null;
    state.membersLoaded = false; state.membersLoading = false; state.memberLoadToken += 1; state.memberDetailToken += 1;
    await loadOverview();
  });

  document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => {
    state.view = button.dataset.view;
    renderCurrentView();
  }));

  $('#language-toggle').addEventListener('click', () => {
    state.language = state.language === 'ru' ? 'en' : 'ru';
    document.documentElement.lang = state.language;
    applyStaticTranslations();
    if (state.overview) renderCurrentView();
  });

  function applyStaticTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(element => {
      const key = element.dataset.i18n;
      if (text[state.language][key]) element.textContent = text[state.language][key];
    });
    $('#language-toggle').textContent = state.language === 'ru' ? 'RU / EN' : 'EN / RU';
  }

  document.addEventListener('click', async event => {
    const target = event.target.closest('[data-go], [data-toggle-rule], [data-delete-rule], [data-delete-shop], [data-member-id], [data-member-next], [data-role-action], [data-clear-member-search], [data-security-lockdown], [data-trusted-remove], [data-review-appeal]');
    if (!target) return;
    if (target.dataset.go) {
      state.view = target.dataset.go;
      renderCurrentView();
      return;
    }
    if (target.dataset.securityLockdown) {
      const active = target.dataset.securityLockdown === 'on';
      const promptText = active ? (state.language === 'ru' ? 'Причина включения Lockdown' : 'Reason for enabling lockdown') : (state.language === 'ru' ? 'Причина восстановления прав' : 'Reason for restoring permissions');
      const reason = window.prompt(promptText, active ? 'Suspicious activity / Подозрительная активность' : 'Incident resolved / Инцидент устранён');
      if (reason === null) return;
      if (!window.confirm(active ? (state.language === 'ru' ? 'Включить аварийную блокировку текстовых каналов?' : 'Enable emergency text-channel lockdown?') : (state.language === 'ru' ? 'Восстановить сохранённые права каналов?' : 'Restore saved channel permissions?'))) return;
      try {
        await api(`/api/guilds/${state.guildId}/security/lockdown`, { method: 'POST', body: JSON.stringify({ active, reason, acknowledged: true }) });
        showToast(active ? (state.language === 'ru' ? 'Lockdown включён.' : 'Lockdown enabled.') : (state.language === 'ru' ? 'Восстановление завершено.' : 'Permissions restored.'));
        await loadSecurity();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      return;
    }
    if (target.dataset.trustedRemove) {
      if (!window.confirm(state.language === 'ru' ? 'Удалить пользователя из доверенных?' : 'Remove this user from the trusted list?')) return;
      try {
        await api(`/api/guilds/${state.guildId}/security/trusted`, { method: 'POST', body: JSON.stringify({ user_id: target.dataset.trustedRemove, action: 'remove' }) });
        showToast(state.language === 'ru' ? 'Пользователь удалён из списка.' : 'User removed from trusted list.');
        await loadSecurity();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      return;
    }
    if (target.dataset.reviewAppeal) {
      const appealId = target.dataset.appealId;
      const decision = target.dataset.reviewAppeal;
      const note = window.prompt(t('appealNote'), '') ?? null;
      if (note === null) return;
      if (!window.confirm(t('reviewAppealConfirm'))) return;
      try {
        await api(`/api/guilds/${state.guildId}/security/appeals/${appealId}`, { method: 'POST', body: JSON.stringify({ decision, note }) });
        showToast(state.language === 'ru' ? 'Решение по апелляции сохранено.' : 'Appeal decision saved.');
        await loadSecurity();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      return;
    }
    if (target.dataset.toggleRule) {
      const id = target.dataset.toggleRule;
      const enabled = target.dataset.enabled !== '1';
      try {
        await api(`/api/guilds/${state.guildId}/automations/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
        showToast(t('ruleUpdated'));
        await loadOverview();
        state.view = 'automations';
        renderCurrentView();
      } catch (error) { showToast(error.message, true); }
      return;
    }
    if (target.dataset.deleteRule) {
      if (!window.confirm(t('removeConfirm'))) return;
      try {
        await api(`/api/guilds/${state.guildId}/automations/${target.dataset.deleteRule}`, { method: 'DELETE' });
        showToast(t('ruleRemoved'));
        await loadOverview();
        state.view = 'automations';
        renderCurrentView();
      } catch (error) { showToast(error.message, true); }
      return;
    }
    if (target.dataset.deleteShop) {
      if (!window.confirm(t('removeShopConfirm'))) return;
      try {
        await api(`/api/guilds/${state.guildId}/shop/${target.dataset.deleteShop}`, { method: 'DELETE', body: '{}' });
        showToast(t('shopRemoved'));
        await loadOverview();
        state.view = 'roles';
        renderCurrentView();
      } catch (error) { showToast(error.message, true); }
      return;
    }
    if (target.dataset.memberId) {
      await loadMemberDetail(target.dataset.memberId);
      return;
    }
    if (target.dataset.memberNext) {
      await loadMembers(false);
      return;
    }
    if (target.dataset.clearMemberSearch) {
      state.membersQuery = '';
      state.membersLoaded = false;
      state.selectedMemberId = '';
      state.memberDetail = null;
      await loadMembers(true);
      return;
    }
    if (target.dataset.roleAction) {
      const roleId = $('#member-role-select')?.value;
      if (!roleId || !state.selectedMemberId) { showToast(t('chooseRole'), true); return; }
      try {
        await api(`/api/guilds/${state.guildId}/members/${state.selectedMemberId}/roles`, { method: 'POST', body: JSON.stringify({ role_id: roleId, action: target.dataset.roleAction }) });
        showToast(t('memberUpdated'));
        await loadMemberDetail(state.selectedMemberId);
        await loadMembers(true);
      } catch (error) { showToast(error.message, true); }
    }
  });

  document.addEventListener('input', event => {
    if (event.target.closest('#embed-form')) updateEmbedPreview();
  });

  document.addEventListener('change', event => {
    if (event.target.id === 'trigger_type') updateKeywordVisibility();
  });

  document.addEventListener('submit', async event => {
    if (event.target.id === 'settings-form') {
      event.preventDefault();
      const form = event.target;
      const payload = {};
      for (const key of ['welcome_channel_id', 'goodbye_channel_id', 'log_channel_id', 'invite_log_channel_id', 'starboard_channel_id', 'birthday_channel_id', 'guide_channel_id', 'giveaways_channel_id', 'welcome_message', 'goodbye_message', 'birthday_timezone']) {
        payload[key] = form.elements[key].value;
      }
      payload.starboard_threshold = Number(form.elements.starboard_threshold.value);
      payload.moderation_enabled = form.elements.moderation_enabled.checked;
      payload.block_links = form.elements.block_links.checked;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      button.textContent = t('saving');
      try {
        await api(`/api/guilds/${state.guildId}/settings`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast(t('saved'));
        await loadOverview();
        state.view = 'settings';
        renderCurrentView();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      finally { button.disabled = false; }
    }

    if (event.target.id === 'embed-form') {
      event.preventDefault();
      const form = event.target;
      const payload = Object.fromEntries(new FormData(form).entries());
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      button.textContent = t('sending');
      try {
        const result = await api(`/api/guilds/${state.guildId}/embeds`, { method: 'POST', body: JSON.stringify(payload) });
        showToast(`${t('embedSent')} ${result.messageUrl}`);
      } catch (error) { showToast(error.message || t('saveError'), true); }
      finally { button.disabled = false; button.textContent = t('publishEmbed'); }
      return;
    }

    if (event.target.id === 'verification-form') {
      event.preventDefault();
      const form = event.target;
      const payload = {
        title_en: form.elements.title_en.value,
        title_ru: form.elements.title_ru.value,
        description_en: form.elements.description_en.value,
        description_ru: form.elements.description_ru.value
      };
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const result = await api(`/api/guilds/${state.guildId}/verification`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast(`${t('verificationSaved')} ${result.messageUrl}`);
        await renderVerification();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      finally { button.disabled = false; }
      return;
    }

    if (event.target.id === 'shop-form') {
      event.preventDefault();
      const form = event.target;
      const payload = { role_id: form.elements.role_id.value, price: Number(form.elements.price.value), description: form.elements.description.value };
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await api(`/api/guilds/${state.guildId}/shop`, { method: 'POST', body: JSON.stringify(payload) });
        showToast(t('shopSaved'));
        await loadOverview();
        state.view = 'roles';
        renderCurrentView();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      finally { button.disabled = false; }
      return;
    }

    if (event.target.id === 'security-form') {
      event.preventDefault();
      const form = event.target;
      const payload = {
        raid_enabled: form.elements.raid_enabled.checked,
        raid_threshold: Number(form.elements.raid_threshold.value),
        raid_window_seconds: Number(form.elements.raid_window_seconds.value),
        raid_cooldown_minutes: Number(form.elements.raid_cooldown_minutes.value),
        raid_auto_lockdown: form.elements.raid_auto_lockdown.checked,
        antinuke_enabled: form.elements.antinuke_enabled.checked,
        antinuke_threshold: Number(form.elements.antinuke_threshold.value),
        antinuke_window_seconds: Number(form.elements.antinuke_window_seconds.value),
        antinuke_auto_lockdown: form.elements.antinuke_auto_lockdown.checked,
        antinuke_auto_strip_roles: form.elements.antinuke_auto_strip_roles.checked
      };
      try {
        await api(`/api/guilds/${state.guildId}/security`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast(t('securitySaved'));
        await loadSecurity();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      return;
    }

    if (event.target.id === 'security-trusted-form') {
      event.preventDefault();
      const userId = event.target.elements.user_id.value.trim();
      try {
        await api(`/api/guilds/${state.guildId}/security/trusted`, { method: 'POST', body: JSON.stringify({ user_id: userId, action: 'add' }) });
        event.target.reset();
        showToast(state.language === 'ru' ? 'Пользователь добавлен в доверенные.' : 'User added to trusted list.');
        await loadSecurity();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      return;
    }

    if (event.target.id === 'member-search-form') {
      event.preventDefault();
      state.membersQuery = event.target.elements.query.value.trim();
      state.selectedMemberId = '';
      state.memberDetail = null;
      await loadMembers(true);
      return;
    }

    if (event.target.id === 'automation-form') {
      event.preventDefault();
      const form = event.target;
      const payload = {
        trigger_type: form.elements.trigger_type.value,
        keyword: form.elements.keyword.value,
        trigger_channel_id: form.elements.trigger_channel_id.value || null,
        required_role_id: form.elements.required_role_id.value || null,
        target_channel_id: form.elements.target_channel_id.value,
        response: form.elements.response.value
      };
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await api(`/api/guilds/${state.guildId}/automations`, { method: 'POST', body: JSON.stringify(payload) });
        showToast(t('ruleCreated'));
        await loadOverview();
        state.view = 'automations';
        renderCurrentView();
      } catch (error) { showToast(error.message || t('saveError'), true); }
      finally { button.disabled = false; }
    }
  });

  applyStaticTranslations();
  initialize();
})();
