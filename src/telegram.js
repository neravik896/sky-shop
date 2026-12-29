import { setTimeout as sleep } from 'node:timers/promises';

export const shop = {
  card: process.env.SHOP_CARD || '',
  manager: 'skyshop_manager',
  channel: 'sky_shop15',
  bot: 'skyshop_order_bot',
};
const title = 'SKY SHOP | ЗАМОВЛЕННЯ';
const escape = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const money = (n) => new Intl.NumberFormat('uk-UA').format(n) + ' ₴';

export function telegramAPI(token) {
  return async (method, params = {}, signal) => {
    const timeout = AbortSignal.timeout(((params.timeout ?? 0) + 10) * 1000);
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      const error = new Error('Telegram API ' + response.status);
      error.code = result.error_code ?? response.status;
      error.retry = result.parameters?.retry_after;
      throw error;
    }
    return result.result;
  };
}

export function orderMessage(row) {
  const { data: o } = row;
  const lines = o.items.map(
    (p, i) =>
      i +
      1 +
      '. <b>' +
      (p.post
        ? '<a href="https://t.me/' + shop.channel + '/' + p.post + '">' + escape(p.name) + '</a>'
        : escape(p.name)) +
      '</b> · ' +
      escape(p.size) +
      (p.shade ? ' · ' + escape(p.shade) : '') +
      '\n    ' +
      p.qty +
      ' × ' +
      money(p.price) +
      ' = ' +
      money(p.qty * p.price),
  );
  const time = new Date(row.created).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' });
  return [
    '🛍 <b>SKY SHOP | ЗАМОВЛЕННЯ</b>',
    '<code>' + row.id + '</code> · ' + time,
    '',
    ...lines,
    '',
    '<b>Разом: ' + money(o.total) + '</b>',
    o.payment === 'card'
      ? 'Повна передоплата на картку'
      : 'Післяплата · аванс ' + money(o.prepay) + ' · при отриманні ' + money(o.total - o.prepay),
    'Оплату ще не підтверджено.',
    '',
    '📦 <b>Нова пошта</b>',
    escape(o.city) + ' · Відділення ' + escape(o.branch),
    '',
    '👤 <b>Отримувач</b>',
    escape(o.name),
    escape(o.phone),
    '@' + escape(o.telegram),
  ].join('\n');
}

export function createBot({ api, db, site, deposit, managerId, sync, webhook, interval = 1100 }) {
  const stop = new AbortController();
  let polling,
    clock,
    sending,
    nextSend = 0,
    online = false;
  const call = (method, data) => api(method, data, stop.signal);
  const send = (chat_id, text, keyboard) =>
    call('sendMessage', {
      chat_id,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
    });
  const pause = (ms) => sleep(ms, undefined, { signal: stop.signal }).catch(() => {});
  async function drain() {
    while (!stop.signal.aborted) {
      const manager = db.get('manager');
      if (!manager || (managerId && manager !== managerId)) return;
      if (nextSend > Date.now()) return;
      const row = db.next();
      if (!row) return;
      try {
        const result = await send(Number(manager), orderMessage(row), [
          [{ text: 'Написати клієнту', url: 'https://t.me/' + row.data.telegram }],
        ]);
        await db.delivered(row.id, result.message_id);
        nextSend = Date.now() + interval;
        console.log('Telegram: замовлення ' + row.id + ' доставлено.');
      } catch (e) {
        if (stop.signal.aborted) return;
        const seconds = e.retry || Math.min(300, 5 * 2 ** Math.min(row.attempts, 6));
        db.retry(row.id, seconds * 1000);
        nextSend = Date.now() + seconds * 1000;
        console.warn('Telegram: повтор через ' + seconds + ' с. Код ' + (e.code || 'network'));
        return;
      }
    }
  }
  function flush() {
    if (!sending)
      sending = drain().finally(() => {
        sending = null;
      });
    return sending;
  }

  async function onMessage(message) {
    if (
      message?.chat?.type !== 'private' ||
      message.from?.is_bot ||
      !message.from?.id ||
      message.from.id !== message.chat.id ||
      typeof message.text !== 'string'
    )
      return;
    const id = message.chat.id;
    const cmd = message.text.trim().split(/[\s@]/)[0].toLowerCase();
    const isManager = message.from.username?.toLowerCase() === shop.manager;
    const bound = db.get('manager') || managerId;
    const authorized =
      isManager && (!bound || bound === String(id)) && (!managerId || managerId === String(id));
    if (cmd === '/setadmin' && !authorized) {
      return send(id, 'Ця команда доступна лише менеджеру магазину.');
    }
    if (!['/setadmin', '/start', '/menu', '/pay'].includes(cmd)) return;
    let greeting = '<b>' + title + '</b>\n\n';
    if (authorized && (cmd === '/start' || cmd === '/setadmin')) {
      db.set('manager', id);
      db.wake();
      greeting += '✅ Чат менеджера підключено. Замовлень у черзі: ' + db.count() + '.\n\n';
      console.log('Telegram: чат менеджера підключено.');
    }
    const buttons = [
      [
        { text: 'Наш канал', url: 'https://t.me/' + shop.channel },
        { text: 'Менеджер', url: 'https://t.me/' + shop.manager },
      ],
      [{ text: 'Скопіювати номер картки', copy_text: { text: shop.card } }],
    ];
    if (site) buttons.unshift([{ text: '🛍 Відкрити магазин', url: site }]);
    greeting +=
      'Оберіть речі на сайті та дочекайтеся підтвердження від менеджера перед оплатою.\n\n' +
      '💳 <b>Картка для передоплати</b>\n<code>' +
      shop.card +
      '</code>\n' +
      'Повна оплата або післяплата з авансом ' +
      money(deposit) +
      '.';
    if (!site) greeting += '\n\nСайт ще не опубліковано. Для замовлення напишіть менеджеру.';
    await send(id, greeting, buttons);
    if (authorized) await flush();
  }

  async function run() {
    let initialized = false,
      backoff = 1;
    while (!stop.signal.aborted) {
      try {
        if (!initialized) {
          const me = await call('getMe');
          const hook = await call('getWebhookInfo');
          if (hook.url) {
            console.error('Telegram: активний webhook. Зупиніть стару інтеграцію перед запуском polling.');
            await pause(60000);
            continue;
          }
          shop.bot = me.username;
          if (me.first_name !== title) await call('setMyName', { name: title });
          await call('setMyCommands', {
            commands: [
              { command: 'start', description: 'Магазин і контакти' },
              { command: 'pay', description: 'Реквізити для передоплати' },
            ],
          });
          initialized = online = true;
          console.log(
            'Telegram: @' +
              me.username +
              ' активний. Менеджер: ' +
              (db.get('manager') ? 'підключено' : 'очікуємо /start'),
          );
        }
        const results = await call('getUpdates', {
          offset: Number(db.get('offset') || 0),
          timeout: 25,
          allowed_updates: ['message', 'channel_post', 'edited_channel_post'],
        });
        online = true;
        backoff = 1;
        for (const update of results) {
          try {
            const post = update.channel_post || update.edited_channel_post;
            if (post) sync?.accept(post);
            else await onMessage(update.message);
          } catch (e) {
            if (e.code !== 403 && e.code !== 400) throw e;
            console.warn('Telegram: відповідь на команду відхилено, код ' + e.code);
          }
          db.set('offset', update.update_id + 1);
        }
      } catch (e) {
        if (stop.signal.aborted) break;
        online = false;
        const delay = e.retry || (e.code === 409 ? 30 : backoff);
        console.warn(
          'Telegram: з’єднання призупинено, код ' + (e.code || 'network') + '. Повтор за ' + delay + ' с.',
        );
        await pause(delay * 1000);
        backoff = Math.min(60, backoff * 2);
      }
    }
  }
  let serial = Promise.resolve();
  function receive(update) {
    const task = serial.then(async () => {
      if (!Number.isSafeInteger(update.update_id)) return;
      if (db.get('webhookUpdate') === String(update.update_id)) return db.persist();
      const post = update.channel_post || update.edited_channel_post;
      if (post) sync?.accept(post);
      else {
        try {
          await onMessage(update.message);
        } catch (e) {
          if (e.code !== 400 && e.code !== 403) throw e;
        }
      }
      db.set('webhookUpdate', update.update_id);
      await db.persist();
    });
    serial = task.catch(() => {});
    return task;
  }
  return {
    receive,
    onMessage,
    flush,
    get online() {
      return online;
    },
    start() {
      if (polling) return;
      if (webhook) {
        polling = (async () => {
          while (!stop.signal.aborted) {
            try {
              const me = await call('getMe');
              shop.bot = me.username;
              const info = await call('getWebhookInfo');
              if (info.url !== site + '/api/telegram') {
                await call('setWebhook', {
                  url: site + '/api/telegram',
                  secret_token: webhook,
                  max_connections: 1,
                  allowed_updates: ['message', 'channel_post', 'edited_channel_post'],
                });
              }
              online = true;
              console.log('Telegram webhook active');
              return;
            } catch (e) {
              if (!stop.signal.aborted) {
                console.warn('Telegram webhook retry', e.code || 'network');
                await pause(5000);
              }
            }
          }
        })();
      } else polling = run();
      clock = setInterval(() => {
        flush().catch(() => console.error('Помилка черги замовлень'));
      }, 1000);
    },
    async stop() {
      clearInterval(clock);
      stop.abort();
      await Promise.allSettled([polling, sending, serial]);
    },
  };
}
