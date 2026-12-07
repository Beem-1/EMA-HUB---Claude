#!/usr/bin/env node
/**
 * Local in-memory mock Supabase server for EMA Hub (Universal Self-Serve Edition).
 * Listens on http://127.0.0.1:54321.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import { db, RESEARCHER_USER_ID } from './mock-seed.mjs';

const PORT = Number(process.env.MOCK_SUPABASE_PORT || 54321);
const HOST = process.env.MOCK_SUPABASE_HOST || '127.0.0.1';
// Like PostgREST's default max-rows: reading more than this needs paging.
const MAX_ROWS = 1000;
const MOCK_FAULT_RATE = Number(process.env.MOCK_FAULT_RATE || 0);

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const hoursFromNow = (h) => new Date(Date.now() + h * 3600_000).toISOString();


const users = new Map([
  [
    RESEARCHER_USER_ID,
    {
      id: RESEARCHER_USER_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'researcher@example.com',
      is_anonymous: false,
      created_at: hoursAgo(240),
      updated_at: hoursAgo(240),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
    },
  ],
]);

function base64url(obj) {
  return Buffer.from(JSON.stringify(obj))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

// Researchers sign in with two steps (aal2) on the real project. The mock
// keeps it: a password session is aal1 until a TOTP code is "verified"
// (any 6 digits are accepted here).
function makeSession(user, aal = 'aal1') {
  const now = Math.floor(Date.now() / 1000);
  const expires_in = 86400 * 30;
  const expires_at = now + expires_in;
  const access_token = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({
    sub: user.id,
    email: user.email || '',
    role: 'authenticated',
    aud: 'authenticated',
    is_anonymous: Boolean(user.is_anonymous),
    aal,
    amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: now }],
    iat: now,
    exp: expires_at,
  })}.demo-signature`;

  return {
    access_token,
    token_type: 'bearer',
    expires_in,
    expires_at,
    refresh_token: `demo-refresh-${aal}-${user.id}`,
    user,
  };
}

function getUserFromAuthHeader(req) {
  const auth = req.headers.authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  const parts = token.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload.sub && users.has(payload.sub)) return users.get(payload.sub);
      if (payload.sub) {
        return {
          id: payload.sub,
          aud: 'authenticated',
          role: 'authenticated',
          email: payload.email || '',
          is_anonymous: Boolean(payload.is_anonymous),
          app_metadata: {},
          user_metadata: {},
          created_at: nowIso(),
        };
      }
    } catch {
      // fall through
    }
  }
  return users.get(RESEARCHER_USER_ID);
}

const RELATIONS = {
  schedules: {
    surveys: { fk: 'survey_id', target: 'surveys', pk: 'id' },
    participants: { fk: 'participant_id', target: 'participants', pk: 'id' },
  },
  responses: {
    surveys: { fk: 'survey_id', target: 'surveys', pk: 'id' },
    questions: { fk: 'question_id', target: 'questions', pk: 'id' },
    participants: { fk: 'participant_id', target: 'participants', pk: 'id' },
  },
  study_protocols: {
    surveys: { fk: 'survey_id', target: 'surveys', pk: 'id' },
    studies: { fk: 'study_id', target: 'studies', pk: 'id' },
  },
  participants: {
    studies: { fk: 'study_id', target: 'studies', pk: 'id' },
  },
  surveys: {
    studies: { fk: 'study_id', target: 'studies', pk: 'id' },
  },
  chat_messages: {
    participants: { fk: 'participant_id', target: 'participants', pk: 'id' },
  },
  safety_alerts: {
    participants: { fk: 'participant_id', target: 'participants', pk: 'id' },
    surveys: { fk: 'survey_id', target: 'surveys', pk: 'id' },
    questions: { fk: 'question_id', target: 'questions', pk: 'id' },
  },
};

const REVERSE_RELATIONS = {
  surveys: {
    questions: { target: 'questions', fk: 'survey_id', pk: 'id' },
    responses: { target: 'responses', fk: 'survey_id', pk: 'id' },
    schedules: { target: 'schedules', fk: 'survey_id', pk: 'id' },
  },
  studies: {
    surveys: { target: 'surveys', fk: 'study_id', pk: 'id' },
    participants: { target: 'participants', fk: 'study_id', pk: 'id' },
  },
};

function matchesFilter(val, expr) {
  if (expr.startsWith('eq.')) {
    const target = expr.slice(3);
    if (typeof val === 'boolean') return String(val) === target;
    return String(val ?? '') === target;
  }
  if (expr.startsWith('neq.')) return String(val ?? '') !== expr.slice(4);
  if (expr.startsWith('gt.')) {
    if (val == null) return false;
    const target = expr.slice(3);
    if (typeof val === 'number' && !Number.isNaN(Number(target))) return val > Number(target);
    return String(val) > target;
  }
  if (expr.startsWith('gte.')) {
    if (val == null) return false;
    const target = expr.slice(4);
    if (typeof val === 'number' && !Number.isNaN(Number(target))) return val >= Number(target);
    return String(val) >= target;
  }
  if (expr.startsWith('lt.')) {
    if (val == null) return false;
    const target = expr.slice(3);
    if (typeof val === 'number' && !Number.isNaN(Number(target))) return val < Number(target);
    return String(val) < target;
  }
  if (expr.startsWith('lte.')) {
    if (val == null) return false;
    const target = expr.slice(4);
    if (typeof val === 'number' && !Number.isNaN(Number(target))) return val <= Number(target);
    return String(val) <= target;
  }
  if (expr.startsWith('is.')) {
    const target = expr.slice(3).toLowerCase();
    if (target === 'null') return val === null || val === undefined;
    if (target === 'true') return val === true;
    if (target === 'false') return val === false;
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const list = expr
      .slice(4, -1)
      .split(',')
      .map((s) => s.replace(/^"(.*)"$/, '$1').trim())
      .filter(Boolean);
    return list.includes(String(val ?? ''));
  }
  if (expr.startsWith('ilike.')) {
    const pattern = expr.slice(6).replace(/\*/g, '%');
    const regex = new RegExp(
      '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$',
      'i'
    );
    return regex.test(String(val ?? ''));
  }
  return true;
}

// "participants.study_id=eq.x" filters on a column of the related row.
function filterValue(table, row, key) {
  const [relName, column] = key.split('.');
  const rel = column ? RELATIONS[table]?.[relName] : null;
  if (!rel) return row[key];
  return db[rel.target].find((r) => r[rel.pk] === row[rel.fk])?.[column];
}

function applyFilters(table, rows, searchParams) {
  let result = [...rows];
  for (const [key, value] of searchParams.entries()) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
    result = result.filter((row) => matchesFilter(filterValue(table, row, key), value));
  }
  return result;
}

function applyOrder(rows, orderParam) {
  if (!orderParam) return rows;
  const specs = orderParam.split(',').map((part) => {
    const [col, dir] = part.trim().split('.');
    return { col, desc: dir === 'desc' };
  });
  return [...rows].sort((a, b) => {
    for (const { col, desc } of specs) {
      const av = a[col];
      const bv = b[col];
      if (av === bv) continue;
      if (av == null) return desc ? -1 : 1;
      if (bv == null) return desc ? 1 : -1;
      const cmp = av < bv ? -1 : 1;
      return desc ? -cmp : cmp;
    }
    return 0;
  });
}

function projectRow(table, row, selectParam) {
  const out = { ...row };
  if (!selectParam) return out;

  const relRegex = /(?:([a-zA-Z0-9_]+):)?([a-zA-Z0-9_]+)\(([^)]*)\)/g;
  let match;
  const tableRels = RELATIONS[table] || {};
  const reverseRels = REVERSE_RELATIONS[table] || {};
  while ((match = relRegex.exec(selectParam)) !== null) {
    const alias = match[1] || match[2];
    const relName = match[2];
    const inner = match[3].trim();
    const relConfig = tableRels[relName];
    if (relConfig && db[relConfig.target]) {
      const found = db[relConfig.target].find((r) => r[relConfig.pk] === row[relConfig.fk]) || null;
      out[alias] = found ? { ...found } : null;
      continue;
    }
    const revConfig = reverseRels[relName];
    if (revConfig && db[revConfig.target]) {
      const matched = db[revConfig.target].filter((r) => r[revConfig.fk] === row[revConfig.pk]);
      if (inner === 'count') {
        out[alias] = [{ count: matched.length }];
      } else {
        out[alias] = matched.map((r) => ({ ...r }));
      }
    }
  }
  return out;
}

function queueStudySchedulesForParticipant(participantId, phase) {
  const p = db.participants.find((x) => x.id === participantId);
  if (!p) return;
  // Like the database function: rebuilding the enrollment schedule drops everything still waiting.
  if (phase === 'enrollment') {
    db.schedules = db.schedules.filter((x) => x.participant_id !== p.id || x.status !== 'pending');
  }
  const rules = db.study_protocols.filter((r) => r.study_id === p.study_id && r.phase === phase);
  for (const r of rules) {
    const expiryMins = r.expiry_minutes || 90;
    const count = Math.max(1, Math.min(8, Number(r.prompts_per_day) || 1));
    const gapHrs = (Number(r.min_gap_minutes) || 90) / 60;
    for (let i = 0; i < count; i++) {
      const triggerIso = i === 0 ? hoursAgo(0.15) : hoursFromNow(i * gapHrs);
      const expiresIso = hoursFromNow((i === 0 ? 0 : i * gapHrs) + expiryMins / 60);
      db.schedules.push({
        id: uuid(),
        participant_id: p.id,
        survey_id: r.survey_id,
        trigger_time: triggerIso,
        status: 'pending',
        recurrence: r.recurrence || 'none',
        expiry_minutes: expiryMins,
        expires_at: expiresIso,
        created_at: nowIso(),
      });
    }
  }
}

function handleRpc(name, body, user) {
  switch (name) {
    case 'study_join_info': {
      const code = String(body.p_code || '').trim().toUpperCase();
      const found = db.studies.filter((s) => s.clinic_code.toUpperCase() === code);
      return found.map((s) => ({
        id: s.id,
        name: s.name,
        institution_name: s.institution_name || null,
        clinic_code: s.clinic_code,
        schedule_mode: s.schedule_mode || 'enrollment',
        anchor_label: s.anchor_label || null,
        consent_version: s.consent_version || 'v1.0',
        theme: s.theme || {},
        safety_config: s.safety_config || { mode: 'anonymous_popup' },
        participant_texts: s.participant_texts || {},
      }));
    }

    case 'link_anonymous_participant': {
      const code = String(body.p_access_code || '').trim().toUpperCase();
      const p = db.participants.find(
        (x) => x.access_code.toUpperCase() === code && x.status === 'active'
      );
      if (!p) return null;
      p.auth_id = body.p_auth_id || user?.id || uuid();
      return { participant_id: p.id, language: p.language || 'en' };
    }

    case 'register_anonymous_participant': {
      const clinicCode = String(body.clinic_code || '').trim().toUpperCase();
      const study = db.studies.find((s) => s.clinic_code.toUpperCase() === clinicCode);
      if (!study) {
        const err = new Error('Invalid clinic code');
        err.statusCode = 400;
        throw err;
      }
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const access_code = `DEMO-${suffix}`;
      const participant = {
        id: uuid(),
        study_id: study.id,
        access_code,
        status: 'active',
        auth_id: body.p_auth_id || user?.id || uuid(),
        language: body.p_language || 'en',
        timezone: body.p_timezone || 'Europe/Helsinki',
        consent_version: study.consent_version || 'v1.0',
        consented_at: nowIso(),
        is_test: true,
        estimated_session_date: null,
        actual_session_date: null,
        push_token: null,
        web_push_subscription: null,
        created_at: nowIso(),
      };
      db.participants.unshift(participant);
      db.chat_messages.push({
        id: uuid(),
        participant_id: participant.id,
        sender_type: 'researcher',
        text: `Welcome to ${study.name}! Feel free to message us anytime.`,
        is_read: false,
        created_at: nowIso(),
      });
      return {
        participant_id: participant.id,
        participant_code: access_code,
        study_id: study.id,
        schedule_mode: study.schedule_mode || 'enrollment',
      };
    }

    case 'schedule_from_enrollment': {
      queueStudySchedulesForParticipant(body.p_participant_id, 'enrollment');
      return { ok: true };
    }

    case 'schedule_pre_intervention': {
      const p = db.participants.find((x) => x.id === body.p_participant_id);
      if (p) {
        p.estimated_session_date = body.p_estimated_date;
        queueStudySchedulesForParticipant(p.id, 'pre_intervention');
      }
      return { ok: true };
    }

    case 'schedule_post_intervention': {
      const p = db.participants.find((x) => x.id === body.p_participant_id);
      if (p) {
        p.actual_session_date = nowIso().slice(0, 10);
        queueStudySchedulesForParticipant(p.id, 'post_intervention');
      }
      return { ok: true };
    }

    case 'set_web_push_subscription':
      return { ok: true };

    case 'create_study': {
      const study = {
        id: uuid(),
        name: body.p_name || 'New Study',
        clinic_code: String(body.p_clinic_code || 'STUDY-2027').trim().toUpperCase(),
        schedule_mode: body.p_schedule_mode || 'enrollment',
        anchor_label: body.p_anchor_label || null,
        participant_texts: {},
        created_at: nowIso(),
      };
      db.studies.unshift(study);
      db.study_researchers.push({
        study_id: study.id,
        user_id: user?.id || RESEARCHER_USER_ID,
        email: user?.email || 'researcher@example.com',
        role: 'owner',
        created_at: nowIso(),
      });
      return [study];
    }

    case 'study_team': {
      const studyId = body.p_study_id;
      return db.study_researchers
        .filter((m) => m.study_id === studyId)
        .map((m) => ({
          user_id: m.user_id,
          email: m.email,
          role: m.role,
          added_at: m.added_at || m.created_at,
        }));
    }

    case 'add_study_member': {
      db.study_researchers.push({
        study_id: body.p_study_id,
        user_id: uuid(),
        email: body.p_email || 'colleague@example.com',
        role: body.p_role || 'researcher',
        created_at: nowIso(),
      });
      return { ok: true };
    }

    case 'log_audit_event': {
      db.audit_log.unshift({
        id: uuid(),
        study_id: body.p_study_id,
        actor_email: user?.email || 'researcher@example.com',
        action: body.p_action || 'event',
        detail: body.p_detail || null,
        created_at: nowIso(),
      });
      return { ok: true };
    }

    default:
      return { ok: true };
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
  });
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Range',
};

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = data === undefined ? '' : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json', ...CORS, ...extraHeaders });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (pathname === '/health') {
    return sendJson(res, 200, { ok: true, uptime: process.uptime() });
  }

  const simFault = req.headers['x-sim-fault'];
  if (
    simFault === '503' ||
    (MOCK_FAULT_RATE > 0 &&
      pathname.startsWith('/rest/v1/') &&
      Math.random() < MOCK_FAULT_RATE)
  ) {
    return sendJson(res, 503, {
      code: 'SIM_TRANSIENT_ERROR',
      message: 'Simulated transient network/database failure',
    });
  }

  const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};

  if (pathname === '/auth/v1/token') {
    const grantType = url.searchParams.get('grant_type');
    if (grantType === 'password') {
      const email = (body.email || 'researcher@example.com').trim().toLowerCase();
      let user = Array.from(users.values()).find((u) => u.email === email);
      if (!user) {
        user = {
          id: RESEARCHER_USER_ID,
          aud: 'authenticated',
          role: 'authenticated',
          email,
          is_anonymous: false,
          created_at: nowIso(),
          updated_at: nowIso(),
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
        };
        users.set(user.id, user);
      }
      return sendJson(res, 200, makeSession(user));
    }
    if (grantType === 'refresh_token') {
      const match = /^demo-refresh-(aal[12])-(.+)$/.exec(body.refresh_token || '');
      const user = (match && users.get(match[2])) || users.get(RESEARCHER_USER_ID);
      return sendJson(res, 200, makeSession(user, match ? match[1] : 'aal1'));
    }
    const anonUser = {
      id: uuid(),
      aud: 'authenticated',
      role: 'authenticated',
      email: '',
      is_anonymous: true,
      created_at: nowIso(),
      updated_at: nowIso(),
      app_metadata: { provider: 'anonymous', providers: ['anonymous'] },
      user_metadata: {},
    };
    users.set(anonUser.id, anonUser);
    return sendJson(res, 200, makeSession(anonUser));
  }

  if (pathname === '/auth/v1/signup') {
    const isAnonymous = !body.email;
    const id = isAnonymous ? uuid() : RESEARCHER_USER_ID;
    const user = {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      email: isAnonymous ? '' : body.email.trim().toLowerCase(),
      is_anonymous: isAnonymous,
      created_at: nowIso(),
      updated_at: nowIso(),
      app_metadata: isAnonymous
        ? { provider: 'anonymous', providers: ['anonymous'] }
        : { provider: 'email', providers: ['email'] },
      user_metadata: body.data || {},
    };
    users.set(user.id, user);
    return sendJson(res, 200, makeSession(user));
  }

  if (pathname === '/auth/v1/user') {
    return sendJson(res, 200, getUserFromAuthHeader(req));
  }

  // Two-step sign-in (TOTP), local imitation only.
  if (pathname === '/auth/v1/factors' && req.method === 'POST') {
    const user = getUserFromAuthHeader(req);
    const factor = {
      id: uuid(),
      friendly_name: body.friendly_name || 'Mock authenticator',
      factor_type: 'totp',
      status: 'unverified',
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    user.factors = [...(user.factors || []), factor];
    users.set(user.id, user);
    const svg = encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="white"/><text x="1" y="6" font-size="2">MOCK QR</text></svg>'
    );
    return sendJson(res, 200, {
      id: factor.id,
      type: 'totp',
      friendly_name: factor.friendly_name,
      // Like the real server: raw SVG; supabase-js adds the data: prefix.
      totp: { qr_code: svg, secret: 'MOCKSECRETMOCKSECRET', uri: 'otpauth://totp/mock' },
    });
  }
  const factorMatch = /^\/auth\/v1\/factors\/([^/]+)(\/challenge|\/verify)?$/.exec(pathname);
  if (factorMatch) {
    const user = getUserFromAuthHeader(req);
    const [, factorId, action] = factorMatch;
    const factor = (user.factors || []).find((f) => f.id === factorId);
    if (!factor) return sendJson(res, 404, { code: 'mfa_factor_not_found', message: 'Factor not found' });
    if (req.method === 'DELETE') {
      user.factors = user.factors.filter((f) => f.id !== factorId);
      return sendJson(res, 200, { id: factorId });
    }
    if (action === '/challenge') {
      return sendJson(res, 200, { id: uuid(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    }
    if (action === '/verify') {
      if (!/^\d{6}$/.test(String(body.code || ''))) {
        return sendJson(res, 422, { code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' });
      }
      factor.status = 'verified';
      return sendJson(res, 200, makeSession(user, 'aal2'));
    }
  }

  if (pathname === '/auth/v1/logout') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    return res.end();
  }

  if (pathname.startsWith('/functions/v1/')) {
    return sendJson(res, 200, { ok: true, sent: 0, demo: true });
  }

  if (pathname.startsWith('/rest/v1/rpc/')) {
    const rpcName = pathname.slice('/rest/v1/rpc/'.length);
    const user = getUserFromAuthHeader(req);
    const result = handleRpc(rpcName, body, user);
    return sendJson(res, 200, result);
  }

  if (pathname.startsWith('/rest/v1/')) {
    const table = pathname.slice('/rest/v1/'.length);
    if (!db[table]) {
      return sendJson(res, 404, { message: `Table '${table}' not found in mock server` });
    }

    const accept = req.headers.accept || '';
    const wantsSingle = accept.includes('application/vnd.pgrst.object+json');
    const selectParam = url.searchParams.get('select') || '*';

    if (req.method === 'GET' || req.method === 'HEAD') {
      let rows = applyFilters(table, db[table], url.searchParams);
      rows = applyOrder(rows, url.searchParams.get('order'));
      const total = rows.length;

      const rangeHeader = req.headers.range;
      let rangeStart = 0;
      if (rangeHeader) {
        const [startStr, endStr] = rangeHeader.split('-');
        const start = Number(startStr) || 0;
        const end = endStr ? Number(endStr) : total - 1;
        rangeStart = start;
        rows = rows.slice(start, Math.min(end, start + MAX_ROWS - 1) + 1);
      } else {
        const offset = Number(url.searchParams.get('offset') || 0);
        const limit = url.searchParams.get('limit')
          ? Number(url.searchParams.get('limit'))
          : undefined;
        rangeStart = offset;
        rows = rows.slice(offset, offset + Math.min(limit ?? MAX_ROWS, MAX_ROWS));
      }

      const contentRange =
        total === 0
          ? '*/0'
          : `${rangeStart}-${Math.max(rangeStart, rangeStart + rows.length - 1)}/${total}`;

      if (req.method === 'HEAD') {
        res.writeHead(200, { ...CORS, 'Content-Range': contentRange });
        return res.end();
      }

      const projected = rows.map((r) => projectRow(table, r, selectParam));

      if (wantsSingle) {
        if (projected.length === 0) {
          return sendJson(res, 406, { code: 'PGRST116', message: 'The result contains 0 rows' });
        }
        return sendJson(res, 200, projected[0], { 'Content-Range': contentRange });
      }

      return sendJson(res, 200, projected, { 'Content-Range': contentRange });
    }

    if (req.method === 'POST') {
      const items = Array.isArray(body) ? body : [body];
      const prefer = String(req.headers.prefer || '');
      const onConflictParam = url.searchParams.get('on_conflict') || '';
      const conflictCols = onConflictParam
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const isUpsert =
        prefer.includes('resolution=merge-duplicates') ||
        prefer.includes('resolution=ignore-duplicates');
      const ignoreDuplicates = prefer.includes('resolution=ignore-duplicates');

      const inserted = items.map((item) => {
        if (isUpsert && conflictCols.length > 0) {
          const allColsPresent = conflictCols.every(
            (col) => item[col] !== null && item[col] !== undefined
          );
          if (allColsPresent) {
            const existing = db[table].find((row) =>
              conflictCols.every((col) => row[col] === item[col])
            );
            if (existing) {
              if (!ignoreDuplicates) {
                Object.assign(existing, item, { id: existing.id });
              }
              return projectRow(table, existing, selectParam);
            }
          }
        }

        const row = {
          id: item.id || uuid(),
          created_at: item.created_at || nowIso(),
          ...item,
        };
        if (table === 'surveys' && row.is_active === undefined) row.is_active = true;
        if (table === 'schedules') {
          if (row.status === undefined) row.status = 'pending';
          if (row.expiry_minutes && !row.expires_at && row.trigger_time) {
            row.expires_at = new Date(
              new Date(row.trigger_time).getTime() + Number(row.expiry_minutes) * 60_000
            ).toISOString();
          }
        }
        if (table === 'participants' && row.status === undefined) row.status = 'active';
        if (table === 'chat_messages' && row.is_read === undefined) row.is_read = false;
        db[table].push(row);
        return projectRow(table, row, selectParam);
      });
      return sendJson(res, 201, wantsSingle ? inserted[0] : inserted);
    }

    if (req.method === 'PATCH') {
      const matched = applyFilters(table, db[table], url.searchParams);
      const updated = matched.map((row) => {
        Object.assign(row, body);
        return projectRow(table, row, selectParam);
      });
      return sendJson(res, 200, wantsSingle ? updated[0] || null : updated);
    }

    if (req.method === 'DELETE') {
      const matched = applyFilters(table, db[table], url.searchParams);
      const matchedSet = new Set(matched);
      db[table] = db[table].filter((r) => !matchedSet.has(r));
      const deleted = matched.map((r) => projectRow(table, r, selectParam));
      return sendJson(res, 200, wantsSingle ? deleted[0] || null : deleted);
    }
  }

  return sendJson(res, 404, {
    message: `Unhandled mock Supabase route: ${req.method} ${pathname}`,
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Mock Supabase server listening on http://${HOST}:${PORT}`);
});
