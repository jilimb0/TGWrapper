import { describe, expect, it } from 'vitest';
import { TelegramBotEmulator } from './index.js';

describe('TelegramBotEmulator', () => {
  it('handles sendMessage, editMessageText, and getSentMessages assertions', () => {
    const emu = new TelegramBotEmulator();
    const sent = emu.handleRequest('sendMessage', { chat_id: 42, text: 'Hello!' });
    expect(sent.ok).toBe(true);
    expect(emu.getSentMessages(42)).toHaveLength(1);

    const edited = emu.handleRequest('editMessageText', {
      chat_id: 42,
      message_id: 1,
      text: 'Updated!',
    });
    expect(edited.ok).toBe(true);
    expect(emu.getSentMessages(42)[0]?.text).toBe('Updated!');

    const missing = emu.handleRequest('editMessageText', {
      chat_id: 42,
      message_id: 999,
      text: 'Nope',
    });
    expect(missing.ok).toBe(false);
    expect(missing.error_code).toBe(400);
  });

  it('queues and drains updates and records callback answers', () => {
    const emu = new TelegramBotEmulator();
    const id = emu.pushUpdate({ message: { text: '/start' } });
    const updates = emu.handleRequest('getUpdates');
    expect(updates.ok).toBe(true);
    expect(updates.result).toEqual([{ update_id: id, message: { text: '/start' } }]);
    expect((emu.handleRequest('getUpdates').result as unknown[]).length).toBe(0);

    const cb = emu.handleRequest('answerCallbackQuery', {
      callback_query_id: 'cb-1',
      text: 'Done',
      show_alert: true,
    });
    expect(cb.ok).toBe(true);
    expect(emu.getAnsweredCallbacks()).toHaveLength(1);
  });

  it('exposes a fetch-compatible adapter for Bot API URLs', async () => {
    const emu = new TelegramBotEmulator({ id: 7, username: 'test_bot', first_name: 'Test' });
    const fakeFetch = emu.createFetch();

    const meRes = await fakeFetch('https://api.telegram.org/bot123:ABC/getMe');
    const meJson = (await meRes.json()) as { ok: boolean; result: { username: string } };
    expect(meJson.ok).toBe(true);
    expect(meJson.result.username).toBe('test_bot');

    const msgRes = await fakeFetch('https://api.telegram.org/bot123:ABC/sendMessage', {
      method: 'POST',
      body: JSON.stringify({ chat_id: 100, text: 'Via fetch' }),
    });
    expect(msgRes.status).toBe(200);
    expect(emu.getSentMessages(100)[0]?.text).toBe('Via fetch');
  });
});
