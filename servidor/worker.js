// MiRob · servidor para conectar Strava (Cloudflare Worker).
//
// Este servidor solo guarda la clave secreta de la app de Strava, que no puede
// ir en una página pública. No guarda datos de nadie: los permisos de cada
// persona quedan en su propio teléfono, y las calorías se piden a Strava al
// momento y se devuelven solo a esa persona.
//
// Variables que se configuran en Cloudflare (Settings › Variables and Secrets):
//   STRAVA_CLIENT_ID      Client ID de tu app de Strava (texto)
//   STRAVA_CLIENT_SECRET  Client Secret de tu app de Strava (tipo Secret)
//   APP_URL               Dirección de MiRob, por ejemplo https://pabloivanp.github.io/MiRob/
//   WEBHOOK_TOKEN         Una palabra secreta inventada por ti (tipo Secret)

const STRAVA = 'https://www.strava.com';
const API = 'https://www.strava.com/api/v3';
const MAX_ACTIVIDADES = 30;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ruta = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (request.method === 'OPTIONS') return cors(env, new Response(null, { status: 204 }));
      if (ruta === '/' && request.method === 'GET') return texto('MiRob · servidor de Strava funcionando.');
      if (ruta === '/auth/start' && request.method === 'GET') return inicioConexion(url, env);
      if (ruta === '/auth/callback' && request.method === 'GET') return vueltaDeStrava(request, url, env);
      if (ruta === '/token/refresh' && request.method === 'POST') return cors(env, await renovar(request, env));
      if (ruta === '/calorias' && request.method === 'POST') return cors(env, await calorias(request, env));
      if (ruta === '/auth/revoke' && request.method === 'POST') return cors(env, await desconectar(request));
      if (ruta === '/webhook' && request.method === 'GET') return validarWebhook(url, env);
      if (ruta === '/webhook' && request.method === 'POST') return json({ ok: true });
      if (ruta === '/webhook/registrar' && request.method === 'GET') return registrarWebhook(url, env);
      return json({ error: 'no_encontrado' }, 404);
    } catch (e) {
      return cors(env, json({ error: 'error_interno' }, 500));
    }
  }
};

// ---------- Conexión (OAuth) ----------

function inicioConexion(url, env) {
  faltaConfig(env);
  const estado = aleatorio();
  const destino = new URL(STRAVA + '/oauth/authorize');
  destino.searchParams.set('client_id', env.STRAVA_CLIENT_ID);
  destino.searchParams.set('redirect_uri', url.origin + '/auth/callback');
  destino.searchParams.set('response_type', 'code');
  destino.searchParams.set('approval_prompt', 'auto');
  destino.searchParams.set('scope', 'activity:read_all');
  destino.searchParams.set('state', estado);
  return new Response(null, {
    status: 302,
    headers: {
      Location: destino.toString(),
      'Set-Cookie': `mirob_estado=${estado}; Max-Age=600; Path=/auth; HttpOnly; Secure; SameSite=Lax`,
      'Cache-Control': 'no-store'
    }
  });
}

async function vueltaDeStrava(request, url, env) {
  faltaConfig(env);
  const app = new URL(env.APP_URL);
  const volver = (datos) => {
    app.hash = 'strava=' + base64url(JSON.stringify(datos));
    return new Response(null, {
      status: 302,
      headers: {
        Location: app.toString(),
        'Set-Cookie': 'mirob_estado=; Max-Age=0; Path=/auth; HttpOnly; Secure; SameSite=Lax',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer'
      }
    });
  };
  const cookie = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mirob_estado=([A-Za-z0-9_-]+)/);
  if (!cookie || cookie[1] !== url.searchParams.get('state')) return volver({ error: 'estado' });
  if (url.searchParams.get('error')) return volver({ error: 'rechazado' });
  const permisos = (url.searchParams.get('scope') || '').split(',');
  if (!permisos.includes('activity:read_all') && !permisos.includes('activity:read')) return volver({ error: 'permisos' });
  const code = url.searchParams.get('code');
  if (!code) return volver({ error: 'sin_codigo' });

  const r = await fetch(STRAVA + '/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, code, grant_type: 'authorization_code' })
  });
  if (!r.ok) return volver({ error: 'canje' });
  const t = await r.json();
  return volver({
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: t.expires_at,
    nombre: (t.athlete && t.athlete.firstname) || ''
  });
}

async function renovar(request, env) {
  faltaConfig(env);
  const cuerpo = await leerJSON(request);
  if (!cuerpo || typeof cuerpo.refresh_token !== 'string') return json({ error: 'falta_refresh_token' }, 400);
  const r = await fetch(STRAVA + '/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, refresh_token: cuerpo.refresh_token, grant_type: 'refresh_token' })
  });
  if (r.status === 400 || r.status === 401) return json({ error: 'desconectado' }, 401);
  if (!r.ok) return json({ error: 'strava', status: r.status }, 502);
  const t = await r.json();
  return json({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at });
}

async function desconectar(request) {
  const cuerpo = await leerJSON(request);
  if (!cuerpo || typeof cuerpo.access_token !== 'string') return json({ error: 'falta_access_token' }, 400);
  await fetch(STRAVA + '/oauth/deauthorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'access_token=' + encodeURIComponent(cuerpo.access_token)
  });
  return json({ ok: true });
}

// ---------- Calorías ----------

// Recibe { access_token, after } y devuelve las actividades desde "after"
// (segundos Unix) con su fecha local y sus calorías.
async function calorias(request, env) {
  const cuerpo = await leerJSON(request);
  if (!cuerpo || typeof cuerpo.access_token !== 'string') return json({ error: 'falta_access_token' }, 400);
  const after = Math.max(0, Math.floor(Number(cuerpo.after) || 0));
  const auth = { Authorization: 'Bearer ' + cuerpo.access_token };

  const lista = await fetch(API + '/athlete/activities?per_page=' + MAX_ACTIVIDADES + '&after=' + after, { headers: auth });
  if (lista.status === 401) return json({ error: 'desconectado' }, 401);
  if (lista.status === 429) return json({ error: 'limite_strava' }, 429);
  if (!lista.ok) return json({ error: 'strava', status: lista.status }, 502);
  const resumenes = await lista.json();

  // Las calorías solo vienen en el detalle de cada actividad.
  const actividades = [];
  for (const a of (Array.isArray(resumenes) ? resumenes : []).slice(0, MAX_ACTIVIDADES)) {
    let kcal = null;
    const d = await fetch(API + '/activities/' + encodeURIComponent(a.id), { headers: auth });
    if (d.status === 429) break;
    if (d.ok) {
      const det = await d.json();
      if (typeof det.calories === 'number' && det.calories > 0) kcal = det.calories;
    }
    let estimado = false;
    if (kcal == null && typeof a.kilojoules === 'number' && a.kilojoules > 0) { kcal = a.kilojoules; estimado = true; }
    actividades.push({
      id: String(a.id),
      nombre: String(a.name || a.sport_type || a.type || 'Actividad').slice(0, 60),
      fecha: String(a.start_date_local || '').slice(0, 10),
      kcal: kcal == null ? null : Math.round(kcal),
      estimado
    });
  }
  return json({ actividades });
}

// ---------- Aviso de desconexión (exigido por Strava) ----------

function validarWebhook(url, env) {
  if (url.searchParams.get('hub.mode') === 'subscribe' && env.WEBHOOK_TOKEN && url.searchParams.get('hub.verify_token') === env.WEBHOOK_TOKEN) {
    return json({ 'hub.challenge': url.searchParams.get('hub.challenge') });
  }
  return json({ error: 'no_autorizado' }, 403);
}

// Abre una sola vez: https://TU-SERVIDOR/webhook/registrar?token=TU_WEBHOOK_TOKEN
async function registrarWebhook(url, env) {
  faltaConfig(env);
  if (!env.WEBHOOK_TOKEN || url.searchParams.get('token') !== env.WEBHOOK_TOKEN) return json({ error: 'no_autorizado' }, 403);
  const cuerpo = new URLSearchParams({
    client_id: env.STRAVA_CLIENT_ID,
    client_secret: env.STRAVA_CLIENT_SECRET,
    callback_url: url.origin + '/webhook',
    verify_token: env.WEBHOOK_TOKEN
  });
  const r = await fetch(API + '/push_subscriptions', { method: 'POST', body: cuerpo });
  const datos = await r.json().catch(() => ({}));
  return json({ ok: r.ok, status: r.status, respuesta_de_strava: datos });
}

// ---------- Utilidades ----------

function faltaConfig(env) {
  if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET || !env.APP_URL) throw new Error('config');
}

function cors(env, res) {
  let origen = '*';
  try { origen = new URL(env.APP_URL).origin; } catch (e) { /* sin APP_URL */ }
  const h = new Headers(res.headers);
  h.set('Access-Control-Allow-Origin', origen);
  h.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', 'Content-Type');
  h.set('Access-Control-Max-Age', '86400');
  h.set('Vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function texto(t) {
  return new Response(t, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

async function leerJSON(request) {
  try { return await request.json(); } catch (e) { return null; }
}

function aleatorio() {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return base64url(String.fromCharCode(...b), true);
}

function base64url(s, binario) {
  const bytes = binario ? s : String.fromCharCode(...new TextEncoder().encode(s));
  return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
