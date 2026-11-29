import { Hono } from 'hono';

type D1PreparedStatement = {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
};
type D1Database = {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
};

type Env = {
  DB: D1Database;
  ADMIN_TOKEN?: string;
};

const app = new Hono<{ Bindings: Env }>();
const CODE_RE = /^[a-zA-Z0-9_-]{3,32}$/;

async function ensureSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS links (
      code TEXT PRIMARY KEY,
      target_url TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      country TEXT NOT NULL,
      city TEXT NOT NULL,
      clicked_at INTEGER NOT NULL
    )`),
  ]);
}

function randomCode(len = 6) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, b => chars[b % chars.length]).join('');
}

app.get('/health', c => c.json({ ok: true, service: 'mello-shortlink' }));

app.post('/links', async c => {
  await ensureSchema(c.env.DB);
  const body = await c.req.json<{ url?: string; code?: string; ttlDays?: number }>().catch(() => ({} as { url?: string; code?: string; ttlDays?: number }));
  let parsed: URL;
  try {
    parsed = new URL(body.url || '');
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
  } catch {
    return c.json({ error: 'Provide a valid http or https URL.' }, 400);
  }

  const code = body.code ? body.code.trim() : randomCode();
  if (!CODE_RE.test(code) || ['health', 'links', 'stats'].includes(code.toLowerCase())) {
    return c.json({ error: 'Code must be 3-32 letters, numbers, _ or -.' }, 400);
  }

  const expiresAt = typeof body.ttlDays === 'number' && body.ttlDays > 0
    ? Date.now() + Math.min(body.ttlDays, 3650) * 86_400_000
    : null;

  try {
    await c.env.DB.prepare('INSERT INTO links (code, target_url, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(code, parsed.toString(), Date.now(), expiresAt)
      .run();
  } catch {
    return c.json({ error: 'That short code is already taken.' }, 409);
  }

  const origin = new URL(c.req.url).origin;
  return c.json({ code, url: parsed.toString(), shortUrl: `${origin}/${code}`, expiresAt }, 201);
});

app.get('/stats/:code', async c => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code');
  const link = await c.env.DB.prepare('SELECT code, target_url, created_at, expires_at FROM links WHERE code = ?').bind(code).first();
  if (!link) return c.json({ error: 'Short link not found.' }, 404);

  const total = await c.env.DB.prepare('SELECT COUNT(*) AS count FROM clicks WHERE code = ?').bind(code).first<{ count: number }>();
  const byCountry = await c.env.DB.prepare(
    'SELECT country, COUNT(*) AS count FROM clicks WHERE code = ? GROUP BY country ORDER BY count DESC LIMIT 10'
  ).bind(code).all<{ country: string; count: number }>();

  return c.json({
    ...link,
    totalClicks: Number(total?.count || 0),
    topCountries: byCountry.results,
  });
});

app.get('/:code', async c => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code');
  const link = await c.env.DB.prepare('SELECT target_url, expires_at FROM links WHERE code = ?')
    .bind(code)
    .first<{ target_url: string; expires_at: number | null }>();

  if (!link) return c.json({ error: 'Short link not found.' }, 404);
  if (link.expires_at && link.expires_at < Date.now()) {
    return c.json({ error: 'This short link has expired.' }, 410);
  }

  const country = decodeURIComponent(c.req.header('x-mello-country') || 'XX');
  const city = decodeURIComponent(c.req.header('x-mello-city') || 'Unknown');
  c.executionCtx.waitUntil(
    c.env.DB.prepare('INSERT INTO clicks (code, country, city, clicked_at) VALUES (?, ?, ?, ?)')
      .bind(code, country, city, Date.now())
      .run()
  );

  return c.redirect(link.target_url, 302);
});

export default app;
