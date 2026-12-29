import { mkdirSync, existsSync, renameSync, writeFileSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { CHANNEL_ID, parsePost, sold, changedPrice } from './catalog.js';

function decode(text) {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}
// The public preview is only a backup for new albums. Never follow links in captions.
export function previewAlbums(html) {
  const output = [];
  for (const block of html.split('data-post="sky_shop15/').slice(1)) {
    const id = Number(block.split('"', 1)[0]);
    if (!Number.isSafeInteger(id)) continue;
    const caption = decode(
      block.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] || '',
    );
    const photos = [];
    for (const [tag] of block.matchAll(/<a class="tgme_widget_message_photo_wrap[^>]+>/g)) {
      const url = tag.match(/background-image:url\('([^']+)'\)/)?.[1];
      const mid = Number(tag.match(/href="https:\/\/t\.me\/sky_shop15\/(\d+)/)?.[1] || id);
      if (url && Number.isSafeInteger(mid)) photos.push({ mid, url });
    }
    output.push({ id, caption, photos });
  }
  return output;
}
export async function getPhoto(url) {
  const target = new URL(url);
  if (
    target.protocol !== 'https:' ||
    target.port ||
    !(
      target.hostname === 'api.telegram.org' ||
      target.hostname.endsWith('.telegram-cdn.org') ||
      target.hostname.endsWith('.telesco.pe')
    )
  )
    throw new Error('Invalid photo host');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(13000) });
  if (!res.ok) throw new Error('Photo unavailable');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > 8000000) throw new Error('Image too large');
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  if (data[0] !== 255 || data[1] !== 216 || data[2] !== 255) throw new Error('Not JPEG');
  return data;
}

export function createSync({ db, dir, token, api, catalog, cloud, download = getPhoto, backup = true }) {
  const media = join(dir, 'media');
  mkdirSync(media, { recursive: true });
  const initial = catalog.products.slice();
  const patches = new Map(db.entries('post:').map(([key, json]) => [Number(key.slice(5)), JSON.parse(json)]));
  const current = (post) => patches.get(post) ?? initial.filter((p) => p.post === post);
  let stopped = false,
    timer,
    check,
    working,
    checking;
  function refresh() {
    const merged = [...Array.from(patches.values()).flat(), ...initial.filter((p) => !patches.has(p.post))];
    merged.sort((a, b) => (b.post || 0) - (a.post || 0));
    catalog.replace(merged);
  }
  if (patches.size) refresh();
  function publish(id, items) {
    db.set('post:' + id, JSON.stringify(items));
    patches.set(id, items);
    refresh();
  }
  function reply(id, text) {
    const post = catalog.products.find((p) => p.post === id || p.aliases?.includes(id))?.post;
    if (!post) return;
    if (sold(text)) publish(post, []);
    else {
      const price = changedPrice(text);
      if (price > 0 && price <= 10000000 && current(post).length === 1) {
        const [p] = current(post);
        if (!p.inquiry) publish(post, [{ ...p, price, oldPrice: price < p.price ? p.price : undefined }]);
      }
    }
  }
  // Save the album before acknowledging Telegram, even when individual images arrive out of order.
  function accept(msg) {
    if (msg?.chat?.type !== 'channel' || msg.chat.id !== CHANNEL_ID || !Number.isSafeInteger(msg.message_id))
      return;
    const mid = msg.message_id;
    const caption = msg.caption || msg.text || '';
    const photo = msg.photo?.at(-1);
    if (!photo) {
      if (msg.reply_to_message) reply(msg.reply_to_message.message_id, caption);
      return;
    }
    const key = 'album:' + String(msg.media_group_id || 'post-' + mid);
    const a = JSON.parse(db.get(key) || '{"photos":[]}');
    a.id = a.id ? Math.min(a.id, mid) : mid;
    a.photos = a.photos.filter((p) => p.mid !== mid);
    a.photos.push({ mid, file: photo.file_id, unique: photo.file_unique_id });
    a.photos.sort((a, b) => a.mid - b.mid);
    if (caption || a.captionId === mid) {
      a.caption = caption;
      a.captionId = mid;
    }
    a.date = new Date((msg.date || Date.now() / 1000) * 1000).toISOString().slice(0, 10);
    a.due = Date.now() + (msg.media_group_id ? 2200 : 0);
    a.retries = 0;
    db.set(key, JSON.stringify(a));
    db.set('channelSeen', Date.now());
  }
  async function processAlbum(a, key, raw) {
    const post = a.id;
    if (
      sold(a.caption || '') ||
      /(?:^|\n)\s*(?:продано|немає в наявності|sold out)\s*[❌🚫]*\s*$/iu.test(a.caption || '')
    ) {
      publish(post, []);
      return;
    }
    const previous = current(post)[0] || initial.find((p) => p.post === post);
    if (!parsePost(a.caption || '', post, ['pending']).length) return;
    const images = previous ? [...(previous.images || [previous.image])] : [];
    for (const p of a.photos) {
      const idx = a.photos.length > 1 ? a.photos.indexOf(p) : p.mid - post;
      if (idx < 0 || idx > 9) continue;
      const suffix = String(p.unique || 'preview')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 60);
      const name = 'tg-' + p.mid + '-' + suffix + '.jpg';
      const file = join(media, name);
      if (!existsSync(file)) {
        const disk = statfsSync(media);
        if (disk.bavail * disk.bsize < 32000000) throw new Error('Disk full');
        let url = p.url;
        if (p.file) {
          const meta = await api('getFile', { file_id: p.file });
          if (!/^photos\/[a-zA-Z0-9_.-]+$/.test(meta.file_path)) throw new Error('Invalid file');
          url = 'https://api.telegram.org/file/bot' + token + '/' + meta.file_path;
        }
        const bytes = await download(url);
        if (stopped) return;
        if (cloud) await cloud.upload(name, bytes);
        writeFileSync(file + '.part', bytes, { mode: 0o600 });
        renameSync(file + '.part', file);
      }
      images[idx] = '/media/' + name;
    }
    if (stopped || (key && db.get(key) !== raw) || (!key && patches.has(post))) return;
    const items = parsePost(a.caption, post, images.filter(Boolean));
    if (items.length) {
      publish(
        post,
        items.map((p) => ({ ...p, date: a.date || new Date().toISOString().slice(0, 10), new: true })),
      );
      console.log('SKY SHOP: оновлено допис №' + post);
    }
  }
  async function runDue(force = false) {
    for (const [key, raw] of db.entries('album:')) {
      const a = JSON.parse(raw);
      if (stopped || !a.due || (!force && a.due > Date.now())) continue;
      try {
        await processAlbum(a, key, raw);
        a.due = 0;
      } catch {
        a.due = Date.now() + Math.min(300000, 5000 * 2 ** Math.min(6, a.retries++));
        console.warn('Не вдалося завантажити альбом №' + a.id + '. Повтор заплановано.');
      }
      if (!stopped && db.get(key) === raw) db.set(key, JSON.stringify(a));
    }
  }
  async function reconcile() {
    const cutoff = Number(db.get('previewCursor') || 7980);
    let before = 0;
    const fresh = [];
    for (let i = 0; i < 10 && !stopped; i++) {
      const r = await fetch('https://t.me/s/sky_shop15' + (before ? '?before=' + before : ''), {
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error('Preview unavailable');
      const list = previewAlbums(await r.text());
      if (!list.length) throw new Error('Preview unavailable');
      fresh.push(...list.filter((a) => a.id > cutoff));
      const oldest = Math.min(...list.map((a) => a.id));
      if (oldest <= cutoff || oldest === before) break;
      before = oldest;
    }
    for (const a of fresh.sort((a, b) => a.id - b.id)) {
      if (stopped) return;
      if (!patches.has(a.id) && a.photos.length) await processAlbum(a);
      if (!stopped) db.set('previewCursor', a.id);
    }
    if (!stopped) db.set('previewChecked', Date.now());
  }
  function poll() {
    if (checking || stopped) return;
    checking = reconcile()
      .catch(() => console.warn('Публічний перегляд каналу недоступний.'))
      .finally(() => {
        checking = null;
      });
  }
  return {
    accept,
    runDue,
    reconcile,
    media,
    start() {
      timer = setInterval(() => {
        if (!working)
          working = runDue()
            .then(() => db.persist())
            .catch(() => console.warn('Помилка синхронізації'))
            .finally(() => {
              working = null;
            });
      }, 900);
      if (backup) {
        poll();
        check = setInterval(poll, 90000);
      }
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      clearInterval(check);
      await Promise.allSettled([working, checking]);
    },
  };
}
