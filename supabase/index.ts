import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
const expected = 'REPLACE_WITH_SHA256_OF_SKY_API_SECRET';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const uploads = admin.storage.from('sky-shop-media');
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
async function checked(input: any) {
  const { data, error } = await input;
  if (error) throw new Error(String(error.code || error.statusCode || 'request_failed'));
  return data;
}
async function readAll(table: string) {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const batch = await checked(
      admin
        .from(table)
        .select('*')
        .order(table === 'sky_shop_products' ? 'post' : 'key')
        .range(start, start + 499),
    );
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
Deno.serve(async (req) => {
  const value = req.headers.get('x-sky-secret') || '';
  if (req.method !== 'POST' || value.length !== 64) return json({ error: 'denied' }, 403);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const actual = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) return json({ error: 'denied' }, 403);
  try {
    const cmd = new URL(req.url).searchParams.get('action');
    if (cmd === 'setup') {
      const buckets = await checked(admin.storage.listBuckets());
      if (!buckets.some((b: any) => b.id === 'sky-shop-media'))
        await checked(
          admin.storage.createBucket('sky-shop-media', {
            public: true,
            allowedMimeTypes: ['image/jpeg', 'image/webp'],
            fileSizeLimit: 8000000,
          }),
        );
      return json({ ok: true });
    }
    if (cmd === 'upload') {
      const name = req.headers.get('x-sky-file') || '';
      if (!/^(tg-\d+-[a-zA-Z0-9_-]+\.jpg|catalog-\d+\.webp)$/.test(name)) return json({ error: 'file' }, 400);
      const data = await req.arrayBuffer();
      if (!data.byteLength || data.byteLength > 8000000) return json({ error: 'size' }, 400);
      await checked(
        uploads.upload(name, data, {
          contentType: name.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
          upsert: true,
          cacheControl: '86400',
        }),
      );
      return json({ ok: true });
    }
    if (cmd === 'load') {
      const [settings, products, orders] = await Promise.all([
        readAll('sky_shop_settings'),
        readAll('sky_shop_products'),
        checked(admin.from('sky_shop_orders').select('*').is('sent', null).order('created').limit(1000)),
      ]);
      return json({ settings, products, orders });
    }
    const data = await req.json();
    if (cmd === 'batch') {
      if (data.settings?.length) await checked(admin.from('sky_shop_settings').upsert(data.settings));
      if (data.products?.length)
        await checked(
          admin
            .from('sky_shop_products')
            .upsert(data.products.map((p: any) => ({ ...p, updated_at: new Date().toISOString() }))),
        );
      return json({ ok: true });
    }
    if (cmd === 'save') {
      const rows = await checked(
        admin
          .from('sky_shop_orders')
          .upsert(data, { onConflict: 'request_id', ignoreDuplicates: true })
          .select(),
      );
      if (rows.length) return json(rows[0]);
      return json(
        await checked(admin.from('sky_shop_orders').select('*').eq('request_id', data.request_id).single()),
      );
    }
    if (cmd === 'sent') {
      await checked(
        admin
          .from('sky_shop_orders')
          .update({ sent: Date.now(), message_id: data.message_id })
          .eq('id', data.id)
          .select('id')
          .single(),
      );
      return json({ ok: true });
    }
    return json({ error: 'invalid' }, 400);
  } catch (e) {
    console.error('Sky API', e instanceof Error ? e.message.slice(0, 40) : 'error');
    return json({ error: 'database' }, 502);
  }
});
