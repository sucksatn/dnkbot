import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// Use an isolated temporary database and dummy credentials. Tests never connect
// to Discord and never open or modify the developer's production database.
const tempDir = mkdtempSync(join(tmpdir(), 'dnkbot-tests-'));
process.env.DISCORD_TOKEN = 'test-token-not-a-real-credential';
process.env.DISCORD_CLIENT_ID = '123456789012345678';
process.env.DATABASE_PATH = join(tempDir, 'test.sqlite');
process.env.DASHBOARD_ENABLED = 'false';

const db = await import('../src/database.js');

test('guild settings are created with defaults and isolated by guild', () => {
  const first = db.getSettings('guild-settings-a');
  assert.equal(first.moderation_enabled, 1);
  assert.equal(first.block_links, 0);

  db.setSetting('guild-settings-a', 'block_links', 1);
  assert.equal(db.getSettings('guild-settings-a').block_links, 1);
  assert.equal(db.getSettings('guild-settings-b').block_links, 0);
});

test('warnings are scoped to a user and can be cleared', () => {
  const first = db.addWarning('guild-warnings-a', 'user-1', 'moderator-1', 'First warning');
  const second = db.addWarning('guild-warnings-a', 'user-1', 'moderator-2', 'Second warning');
  db.addWarning('guild-warnings-a', 'user-2', 'moderator-1', 'Other user warning');
  db.addWarning('guild-warnings-b', 'user-1', 'moderator-1', 'Other guild warning');

  assert.ok(first > 0);
  assert.ok(second > first);
  assert.equal(db.getActiveWarnings('guild-warnings-a', 'user-1').length, 2);
  assert.equal(db.clearWarnings('guild-warnings-a', 'user-1'), 2);
  assert.equal(db.getActiveWarnings('guild-warnings-a', 'user-1').length, 0);
  assert.equal(db.getActiveWarnings('guild-warnings-a', 'user-2').length, 1);
  assert.equal(db.getActiveWarnings('guild-warnings-b', 'user-1').length, 1);
});

test('coin transfers are atomic and cannot overdraw a wallet', () => {
  db.setBalance('guild-economy', 'sender', 100);
  db.setBalance('guild-economy', 'recipient', 5);

  const success = db.transferCoins('guild-economy', 'sender', 'recipient', 40);
  assert.deepEqual(success, { sent: true, senderBalance: 60, recipientBalance: 45 });

  const insufficient = db.transferCoins('guild-economy', 'sender', 'recipient', 61);
  assert.deepEqual(insufficient, { sent: false, senderBalance: 60 });
  assert.equal(db.getBalance('guild-economy', 'sender'), 60);
  assert.equal(db.getBalance('guild-economy', 'recipient'), 45);

  assert.throws(() => db.transferCoins('guild-economy', 'sender', 'sender', 1));
  assert.throws(() => db.transferCoins('guild-economy', 'sender', 'recipient', 0));
});

test('daily reward respects its 24-hour cooldown', () => {
  const guildId = 'guild-daily';
  const userId = 'user-daily';
  const now = 1_700_000_000_000;

  const first = db.claimDaily(guildId, userId, now);
  assert.equal(first.claimed, true);
  assert.ok(first.reward >= 150 && first.reward <= 250);

  const tooSoon = db.claimDaily(guildId, userId, now + 1);
  assert.equal(tooSoon.claimed, false);
  assert.equal(tooSoon.balance, first.balance);
  assert.equal(tooSoon.nextAt, now + 24 * 60 * 60 * 1000);

  const afterCooldown = db.claimDaily(guildId, userId, now + 24 * 60 * 60 * 1000);
  assert.equal(afterCooldown.claimed, true);
});

test('voice XP is not awarded immediately and obeys the cooldown', () => {
  const guildId = 'guild-voice-xp';
  const userId = 'user-voice-xp';
  const start = 10_000;

  db.addXp(guildId, userId, 25);
  assert.equal(db.claimVoiceXpAward(guildId, userId, 10, 300_000, start), false);
  assert.equal(db.claimVoiceXpAward(guildId, userId, 10, 300_000, start + 299_999), false);
  assert.equal(db.claimVoiceXpAward(guildId, userId, 10, 300_000, start + 300_000), true);
  assert.equal(db.claimVoiceXpAward(guildId, userId, 10, 300_000, start + 300_001), false);

  assert.equal(db.getVoiceXp(guildId, userId), 10);
  assert.equal(db.getXp(guildId, userId), 35);
});

test('security appeals are unique and accepted appeals overturn the case and warning', () => {
  const guildId = 'guild-appeals';
  const caseId = db.createSecurityCase({
    guildId,
    targetId: 'target-user',
    actorId: 'moderator',
    action: 'warn',
    reason: 'Test warning'
  });
  const warningId = db.addWarning(guildId, 'target-user', 'moderator', 'Test warning', caseId);
  assert.ok(warningId > 0);

  const appealId = db.createSecurityAppeal(guildId, caseId, 'target-user', 'Please review this warning.');
  assert.ok(appealId);
  assert.equal(db.createSecurityAppeal(guildId, caseId, 'target-user', 'Duplicate appeal'), null);

  const reviewed = db.reviewSecurityAppeal(guildId, appealId, 'admin', 'accepted', 'Evidence reviewed.');
  assert.equal(reviewed.status, 'accepted');
  assert.equal(db.getSecurityCase(guildId, caseId).status, 'overturned');
  assert.equal(db.getActiveWarnings(guildId, 'target-user').length, 0);
  assert.equal(db.reviewSecurityAppeal(guildId, appealId, 'admin', 'rejected', 'Second review.'), undefined);
});

test('trusted security users can be added, listed and removed idempotently', () => {
  const guildId = 'guild-trusted';
  assert.equal(db.addTrustedSecurityUser(guildId, 'trusted-user', 'owner'), true);
  assert.equal(db.addTrustedSecurityUser(guildId, 'trusted-user', 'owner'), false);
  assert.equal(db.isTrustedSecurityUser(guildId, 'trusted-user'), true);
  assert.equal(db.listTrustedSecurityUsers(guildId).length, 1);
  assert.equal(db.removeTrustedSecurityUser(guildId, 'trusted-user'), true);
  assert.equal(db.removeTrustedSecurityUser(guildId, 'trusted-user'), false);
  assert.equal(db.isTrustedSecurityUser(guildId, 'trusted-user'), false);
});

test('suggestion voting is idempotent, changeable and closed after review', () => {
  const suggestionId = db.createCommunitySuggestion({
    guildId: 'guild-suggestions',
    channelId: 'suggestions-channel',
    authorId: 'author',
    titleEn: 'Add a game night',
    titleRu: 'Добавить игровой вечер',
    descriptionEn: 'Weekly community game night.',
    descriptionRu: 'Еженедельный игровой вечер.'
  });

  assert.equal(db.castCommunitySuggestionVote('guild-suggestions', suggestionId, 'voter', 1), 'voted');
  assert.equal(db.castCommunitySuggestionVote('guild-suggestions', suggestionId, 'voter', 1), 'unchanged');
  assert.equal(db.castCommunitySuggestionVote('guild-suggestions', suggestionId, 'voter', -1), 'changed');
  assert.deepEqual(db.getCommunitySuggestionCounts(suggestionId), { upvotes: 0, downvotes: 1 });

  assert.equal(db.reviewCommunitySuggestion('guild-suggestions', suggestionId, 'staff', 'accepted', 'Approved.'), true);
  assert.equal(db.castCommunitySuggestionVote('guild-suggestions', suggestionId, 'another-voter', 1), 'closed');
  assert.equal(db.reviewCommunitySuggestion('guild-suggestions', suggestionId, 'staff', 'rejected', 'Duplicate review.'), false);
});

test('event capacity and FIFO waitlist promotion are enforced transactionally', () => {
  const guildId = 'guild-events';
  const eventId = db.createCommunityEvent({
    guildId,
    channelId: 'events-channel',
    hostId: 'host',
    titleEn: 'Community game night',
    titleRu: 'Игровой вечер сообщества',
    descriptionEn: 'Join us for games.',
    descriptionRu: 'Присоединяйтесь к играм.',
    startsAt: Date.now() + 60_000,
    endsAt: Date.now() + 3_600_000,
    capacity: 1
  });

  assert.equal(db.joinCommunityEvent(guildId, eventId, 'first-user'), 'going');
  assert.equal(db.joinCommunityEvent(guildId, eventId, 'second-user'), 'waitlist');
  assert.equal(db.joinCommunityEvent(guildId, eventId, 'second-user'), 'already-waitlist');

  const left = db.leaveCommunityEvent(guildId, eventId, 'first-user');
  assert.deepEqual(left, { result: 'left', promotedUserId: 'second-user' });
  assert.deepEqual(db.getCommunityEventCounts(eventId), { going: 1, waitlist: 0 });
  assert.deepEqual(db.getCommunityEventParticipants(eventId, 'going'), ['second-user']);

  assert.equal(db.cancelCommunityEvent(guildId, eventId), true);
  assert.equal(db.joinCommunityEvent(guildId, eventId, 'third-user'), 'closed');
});

test('giveaway entries are unique and cannot be added once ending starts', () => {
  const giveawayId = db.createGiveaway({
    guildId: 'guild-giveaway',
    channelId: 'giveaway-channel',
    hostId: 'host',
    prize: 'Test prize',
    winnerCount: 1,
    endsAt: Date.now() + 60_000,
    requiredRoleId: null,
    minLevel: 0
  });

  assert.equal(db.enterGiveaway(giveawayId, 'guild-giveaway', 'participant'), 'entered');
  assert.equal(db.enterGiveaway(giveawayId, 'guild-giveaway', 'participant'), 'duplicate');
  assert.deepEqual(db.getGiveawayEntries(giveawayId), ['participant']);
  assert.equal(db.prepareGiveawayEnd(giveawayId, ['participant']), true);
  assert.equal(db.enterGiveaway(giveawayId, 'guild-giveaway', 'late-user'), 'closed');
  db.completeGiveaway(giveawayId);
  assert.equal(db.getGiveaway(giveawayId).status, 'ended');
});

test('reminders can be claimed only once and cancelled by their owner', () => {
  const guildId = 'guild-reminders';
  const userId = 'reminder-owner';
  const reminderId = db.createReminder(guildId, userId, null, 'Test reminder', Date.now() - 1);

  const due = db.getDueReminders(Date.now());
  assert.ok(due.some(reminder => reminder.id === reminderId));
  assert.equal(db.claimReminder(reminderId), true);
  assert.equal(db.claimReminder(reminderId), false);
  db.finishReminder(reminderId, false);

  const listed = db.getUserReminders(guildId, userId);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].status, 'failed');
  assert.equal(db.cancelReminder(reminderId, guildId, userId, false), true);
  assert.equal(db.cancelReminder(reminderId, guildId, userId, false), false);
});

test('blocked words are normalized and isolated by guild', () => {
  db.addBlockedWord('guild-filter-a', 'TeSt');
  db.addBlockedWord('guild-filter-a', 'TEST');
  db.addBlockedWord('guild-filter-b', 'other');

  assert.deepEqual(db.getBlockedWords('guild-filter-a'), ['test']);
  assert.equal(db.removeBlockedWord('guild-filter-a', 'TEST'), true);
  assert.deepEqual(db.getBlockedWords('guild-filter-a'), []);
  assert.deepEqual(db.getBlockedWords('guild-filter-b'), ['other']);
});
