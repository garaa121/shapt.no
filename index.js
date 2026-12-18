// Sites supplies authenticated identity headers after its own sign-in flow.
// The public project has no static file serving. Only the paths below are served.
const encoder = new TextEncoder();
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  json: 'application/json',
  txt: 'text/plain',
};
const publicFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/app.js', 'app.js'],
  ['/style.css', 'style.css'],
  ['/icon.svg', 'icon.svg'],
]);
const adminPaths = new Set(['/admin', '/admin/', '/admin.html', '/admin/index.html']);
const windowMs = 15 * 60 * 1000;
const signIn = '/signin-with-chatgpt?return_to=%2Fadmin';
const signOut = '/signout-with-chatgpt?return_to=%2Fadmin';

function reply(body, type = 'txt', status = 200, isPublic = false) {
  const headers = {
    'Content-Type': types[type] + '; charset=utf-8',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Cache-Control': isPublic ? 'no-cache' : 'private, no-store',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (!isPublic) headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive';
  return new Response(body, { status, headers });
}

function gate(title, description, controls, status = 200, passwordForm = false) {
  return reply(
    `<!doctype html>
<html lang="nb"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | SHAPT</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css">
  ${passwordForm ? '<script type="module" src="/admin.js"></script>' : ''}
</head><body class="gate">
  <main class="gate-panel">
    <a class="logo" href="/"><img src="/icon.svg" width="38" height="38" alt="">SHAPT</a>
    <h1>${title}</h1><p>${description}</p>
    ${controls}
    <a class="back" href="/">Til forsiden</a>
  </main>
</body></html>`,
    'html',
    status,
  );
}

function passwordPage(setup) {
  return gate(
    setup ? 'Lag adminpassord' : 'Logg inn som administrator',
    setup
      ? 'Velg et unikt passord på minst 15 tegn. Lagre det i en passordbehandler. Du trenger det på alle enhetene dine.'
      : 'Skriv inn adminpassordet for å åpne oppdragsoversikten.',
    `<form id="auth" method="post" data-action="${setup ? 'create' : 'unlock'}">
      <label>${setup ? 'Nytt passord' : 'Adminpassord'}
        <input id="password" type="password" required minlength="15" maxlength="256" autocomplete="${setup ? 'new' : 'current'}-password">
      </label>
      ${setup ? '<label>Gjenta passordet<input id="repeat" type="password" required minlength="15" maxlength="256" autocomplete="new-password"></label>' : ''}
      <button class="btn" disabled>${setup ? 'Lagre og logg inn' : 'Logg inn'}</button>
      <p id="notice" role="alert"></p>
    </form>
    <noscript>Slå på JavaScript for å logge inn.</noscript>
    <a class="back" href="${signOut}" target="_top">Logg ut av kontoen</a>`,
    200,
    true,
  );
}

function ownerIdentity(request, env) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!id || !email || !env.SHAPT_OWNER_EMAIL || email !== env.SHAPT_OWNER_EMAIL.trim().toLowerCase())
    return null;
  return id;
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  return Uint8Array.from(hex.match(/../g), (value) => parseInt(value, 16));
}

async function passwordInput(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  // Workers supports up to 100,000 PBKDF2 iterations. The database verifier
  // also requires a separate server secret and a verified Sites identity.
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: fromHex(salt),
      iterations: 100000,
    },
    key,
    256,
  );
  return encoder.encode('shapt/password/v1/' + toHex(bits));
}

async function readLogin(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !request.body)
    return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(4096);
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.length > buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, total);
      total += value.length;
    }
    const data = JSON.parse(new TextDecoder().decode(buffer.subarray(0, total)));
    const p = data?.password;
    if (typeof p !== 'string' || p.length > 256 || [...p.trim()].length < 15) return null;
    return data;
  } catch {
    return null;
  }
}

async function authenticate(request, env, owner, account) {
  const data = await readLogin(request);
  if (!data) return reply('Ugyldig innlogging', 'txt', 400);
  if (data.action !== (account ? 'unlock' : 'create')) return reply('Last inn siden på nytt', 'txt', 409);
  const secret = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.SHAPT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  if (!account) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const input = await passwordInput(data.password, salt);
    const verifier = toHex(await crypto.subtle.sign('HMAC', secret, input));
    // A concurrent setup request cannot replace the winning password.
    const created = await env.DB.prepare(
      'INSERT INTO shapt_admin (id, owner_id, salt, verifier) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id',
    )
      .bind(owner, salt, verifier)
      .first();
    if (!created) return reply('Passordet er allerede valgt', 'txt', 409);
  } else {
    // Reserve each attempt atomically, including concurrent requests.
    const now = Date.now();
    const cutoff = now - windowMs;
    const allowed = await env.DB.prepare(
      `UPDATE shapt_admin SET
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END,
      window_start = CASE WHEN window_start <= ? THEN ? ELSE window_start END
      WHERE id = 1 AND owner_id = ? AND (attempts < 5 OR window_start <= ?)
      RETURNING attempts`,
    )
      .bind(cutoff, cutoff, now, owner, cutoff)
      .first();
    if (!allowed) return reply('For mange forsøk', 'txt', 429);
    const input = await passwordInput(data.password, account.salt);
    if (!(await crypto.subtle.verify('HMAC', secret, fromHex(account.verifier), input))) {
      return reply('Feil passord', 'txt', 401);
    }
    await env.DB.prepare(
      'UPDATE shapt_admin SET attempts = 0, window_start = 0 WHERE id = 1 AND owner_id = ?',
    )
      .bind(owner)
      .run();
  }
  // User-bound encryption key is delivered only after both checks and kept
  // in memory by the open tab. No password cookies or bearer sessions.
  const key = await crypto.subtle.sign('HMAC', secret, encoder.encode('shapt/jobs/v1/' + owner));
  return reply(JSON.stringify({ view: assets['admin.html'], key: toHex(key) }), 'json');
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const get = request.method === 'GET' || request.method === 'HEAD';
  const file = publicFiles.get(path);
  if (file && get) return reply(assets[file], file.split('.').pop(), 200, true);
  const page = adminPaths.has(path);
  const api = path === '/admin/unlock';
  if (!page && !api && path !== '/admin.js') return reply('Ikke funnet', 'txt', 404);
  if (api ? request.method !== 'POST' : !get) return reply('Ugyldig metode', 'txt', 405);
  if (
    api &&
    (request.headers.get('origin') !== url.origin ||
      !['same-origin', null].includes(request.headers.get('sec-fetch-site')))
  ) {
    return reply('Ingen tilgang', 'txt', 403);
  }
  const owner = ownerIdentity(request, env);
  if (!owner) {
    if (!page) return reply('Ingen tilgang', 'txt', 403);
    if (request.headers.has('oai-authenticated-user-id')) {
      return gate(
        'Ingen tilgang',
        'Bare eierkontoen til SHAPT har tilgang til administrasjon.',
        `<a class="btn" href="${signOut}" target="_top">Logg ut og bytt konto</a>`,
        403,
      );
    }
    return gate(
      'Administrasjon',
      'Logg inn med ChatGPT-kontoen som eier SHAPT. Deretter trenger du et eget adminpassord.',
      `<a class="btn" href="${signIn}" target="_top">Fortsett med ChatGPT</a>`,
    );
  }
  if (!env.DB || !env.SHAPT_SECRET || env.SHAPT_SECRET.length < 32)
    return reply('Administrasjon er utilgjengelig', 'txt', 503);
  const account = await env.DB.prepare(
    'SELECT owner_id, salt, verifier FROM shapt_admin WHERE id = 1',
  ).first();
  if (account && account.owner_id !== owner) return reply('Ingen tilgang', 'txt', 403);
  if (api) return authenticate(request, env, owner, account);
  if (page) return passwordPage(!account);
  return reply(assets['admin.js'], 'js');
}

export default {
  async fetch(request, env) {
    try {
      const response = await handle(request, env);
      return request.method === 'HEAD' ? new Response(null, response) : response;
    } catch {
      // Do not expose or log credentials, database details or request content.
      return reply('Kunne ikke åpne siden. Prøv igjen senere.', 'txt', 503);
    }
  },
};
