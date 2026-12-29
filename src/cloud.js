// Only the server holds the secret for our isolated Supabase endpoint.
export function cloudStore(url, secret) {
  const origin = new URL(url).origin;
  const pending = new Map();
  let saving;
  async function call(action, payload, file) {
    const res = await fetch(url + '?action=' + action, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'x-sky-secret': secret,
        ...(file ? { 'x-sky-file': file } : { 'Content-Type': 'application/json' }),
      },
      body: file ? payload : JSON.stringify(payload || {}),
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) throw new Error('Supabase ' + action + ' ' + res.status);
    return res.json();
  }
  async function flush() {
    if (saving) await saving;
    if (!pending.size) return;
    if (saving) return flush();
    const entries = [...pending];
    const settings = [],
      products = [];
    for (const [key, value] of entries) {
      if (key.startsWith('post:')) products.push({ post: Number(key.slice(5)), items: JSON.parse(value) });
      else settings.push({ key, value });
    }
    saving = call('batch', { settings, products })
      .then(() => {
        for (const [key, value] of entries) if (pending.get(key) === value) pending.delete(key);
      })
      .finally(() => {
        saving = null;
      });
    await saving;
    if (pending.size) await flush();
  }
  return {
    call,
    flush,
    track(key, value) {
      if (key !== 'previewChecked') pending.set(key, String(value));
    },
    urlFor(name) {
      return origin + '/storage/v1/object/public/sky-shop-media/' + name;
    },
    async upload(name, data) {
      await call('upload', data, name);
    },
    async restore(db) {
      const state = await call('load');
      for (const { key, value } of state.settings) db.restoreSetting(key, value);
      for (const { post, items } of state.products) db.restoreSetting('post:' + post, JSON.stringify(items));
      for (const row of state.orders) db.restoreOrder(row);
    },
  };
}
