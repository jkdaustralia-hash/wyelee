// ============================================================
//  Wyelee — correo automático de seguimiento «FREE package removal».
//  Módulo puro (sin BD ni red): configuración por defecto + validación, variables del lead,
//  fecha límite de la oferta por zona horaria, render del correo y páginas públicas de confirmación/baja.
//
//  Diseño: la plantilla aprobada por el cliente (_emails/followup-package-removal/email-template.html,
//  ese directorio no se despliega). Aquí se reproduce tal cual (cabecera navy con logo, barra verde, bloque
//  de oferta, resumen de la reserva, botón «bulletproof» con su versión VML para Outlook, 3 pasos, firma,
//  letra pequeña, pie navy, baja). Lo editable desde el panel son los TEXTOS: texto plano (nunca HTML),
//  siempre escapado, con las variables {first_name} {deadline} {service} {suburb} {phone}.
//  Todo lo que ve el cliente final va en inglés.
// ============================================================

export const FOLLOWUP_KIND = 'package_removal';
export const WAIT_OPTIONS = [0, 2, 24, 48];
export const PLACEHOLDERS = ['first_name', 'deadline', 'service', 'suburb', 'phone'];
export const SUBJECT_MAX = 120;
export const TEXT_MAX = 400;
export const SITE_URL = 'https://wyeleeassembly.com.au/';
export const LOGO_PATH = '/img/email/wyelee-logo-white-600.png';

// Textos por defecto = copy del cliente, literal
export const DEFAULT_TEXTS = Object.freeze({
  subject: 'Free package removal on your Wyelee booking',
  preheader: "Confirm your quote by {deadline} and we'll take all the boxes away for free.",
  kicker: 'A little bonus for you',
  headline: "We'll build it. We'll clear the boxes too.",
  intro: "Thanks again for asking Wyelee to quote your furniture assembly. We know the build is only half the job — once everything's standing, you're often left with a mountain of cardboard, plastic and foam to deal with.",
  intro2: "So here's something to make it even easier:",
  offer_label: 'On us',
  offer_title: 'FREE package removal',
  offer_body: "Confirm your booking by {deadline} and our team will take away all the cardboard and packaging once the job's done. No extra charge, no trip to the tip.",
  button: 'Confirm my booking',
  tweak: 'Need to tweak something first? Just reply to this email or call us on {phone}.',
  next_title: 'What happens next',
  step1_title: 'Confirm',
  step1_text: 'Tap the button or reply to this email.',
  step2_title: 'Lock in a time',
  step2_text: "We'll organise a day that suits you.",
  step3_title: 'Build & clear',
  step3_text: 'We assemble, tidy up and take the boxes.',
  signoff: 'Looking forward to getting it all sorted for you.',
  fine_print: 'Offer applies to the quote we recently sent you when the booking is confirmed by {deadline}. Covers the removal of packaging from the items included in your quote, collected on the day of assembly. Not redeemable for cash.',
  footer_tagline: 'IKEA & flat-pack assembly specialists',
  footer_cities: 'Sydney · Brisbane · Perth · Adelaide',
});
export const TEXT_KEYS = Object.keys(DEFAULT_TEXTS);
// Campos que admiten saltos de línea (se pintan con <br>); el resto es una sola línea
const MULTILINE = new Set(['intro', 'intro2', 'offer_body', 'tweak', 'signoff', 'fine_print']);

// enabled:false por defecto → en producción no sale nada hasta que un administrador lo active
export const FOLLOWUP_DEFAULTS = Object.freeze({
  enabled: false,
  wait_hours: 24,
  deadline_days: 2,
  deadline_hour: 17,
  from_name: 'Ken Leong · Wyelee',
  reply_to: 'hello@wyeleeassembly.com.au',
  phone: '0432 470 313',          // el del sitio (el borrador del cliente traía 0424 456 392; se cambia en el panel)
  sender_name: 'Ken Leong',
  sender_title: 'Wyelee Furniture Assembly',
  texts: DEFAULT_TEXTS,
});
export const cloneDefaults = () => JSON.parse(JSON.stringify(FOLLOWUP_DEFAULTS));

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const ESC = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// En nodos de texto: sin escapar el apóstrofo (como la plantilla aprobada; los atributos siempre van entre comillas dobles)
const ESC_T = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const toBool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
const CTRL = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u2028\\u2029\\uFEFF]', 'g');   // control e invisibles

// Texto plano normalizado: sin caracteres de control; una línea (o varias, con \n) sin espacios repetidos
function normText(v, multiline) {
  let s = String(v).replace(/\r\n?/g, '\n').replace(CTRL, ' ');
  if (multiline) s = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  else s = s.replace(/\s+/g, ' ');
  return s.trim();
}
// Nombre corto de una línea (remitente, firma): sin comillas, < > ni barras invertidas (van en la cabecera From)
const normName = (v, n = 80) => String(v == null ? '' : v).replace(CTRL, ' ').replace(/["<>\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim();
const HTML_TAG_RE = /<\/?[a-z!][^>]*>/i;
const BRACE_RE = /\{[^{}]*\}/g;

/**
 * Valida/normaliza una configuración (parcial) sobre `base` (completa).
 * strict=true (guardar / prueba): cualquier campo inválido → { ok:false, errors:[{ field, code, vars }] } sin aplicar nada.
 * strict=false (vista previa / lectura de la BD): nunca falla; lo inválido conserva el valor de `base`, los textos se
 *   recortan y se aceptan tal cual (las variables desconocidas se ven literales); errors = avisos.
 * Texto vacío → el texto por defecto del cliente.
 */
export function normalizeFollowupConfig(input, base, { strict = true } = {}) {
  const out = JSON.parse(JSON.stringify(base && typeof base === 'object' ? base : FOLLOWUP_DEFAULTS));
  if (!out.texts || typeof out.texts !== 'object') out.texts = { ...DEFAULT_TEXTS };
  const errors = [];
  const err = (field, code, vars) => errors.push({ field, code, vars: vars || null });
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    if (strict) return { ok: false, errors: [{ field: null, code: 'followup_invalid', vars: null }] };
    return { ok: true, config: completeConfig(out), errors };
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  if (has('enabled')) out.enabled = toBool(input.enabled);
  if (has('wait_hours')) {
    const n = Number(input.wait_hours);
    if (String(input.wait_hours).trim() !== '' && WAIT_OPTIONS.includes(n)) out.wait_hours = n; else err('wait_hours', 'followup_wait_invalid');
  }
  if (has('deadline_days')) {
    const n = Number(input.deadline_days);
    if (Number.isInteger(n) && n >= 1 && n <= 7) out.deadline_days = n; else err('deadline_days', 'followup_days_invalid');
  }
  if (has('deadline_hour')) {
    const n = Number(input.deadline_hour);
    if (Number.isInteger(n) && n >= 9 && n <= 20) out.deadline_hour = n; else err('deadline_hour', 'followup_hour_invalid');
  }
  for (const k of ['from_name', 'sender_name', 'sender_title']) {
    if (!has(k)) continue;
    if (input[k] != null && typeof input[k] === 'object') { err(k, 'followup_invalid'); continue; }
    const v = normName(String(input[k] == null ? '' : input[k]).slice(0, 2000), 2000);
    if (v.length > 80) { err(k, 'followup_text_too_long', { max: 80 }); if (strict) continue; }
    out[k] = v.slice(0, 80).trim() || FOLLOWUP_DEFAULTS[k];
  }
  if (has('reply_to')) {
    const v = String(input.reply_to == null ? '' : input.reply_to).trim();
    if (!v) out.reply_to = FOLLOWUP_DEFAULTS.reply_to;
    else if (v.length <= 160 && EMAIL_RE.test(v) && !/[<>"(),;:\\[\]]/.test(v)) out.reply_to = v;
    else err('reply_to', 'followup_reply_to_invalid');
  }
  if (has('phone')) {
    const v = String(input.phone == null ? '' : input.phone).replace(/\s+/g, ' ').trim();
    const digits = v.replace(/\D/g, '');
    if (!v) out.phone = FOLLOWUP_DEFAULTS.phone;
    else if (v.length <= 30 && /^[\d\s+().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15) out.phone = v;
    else err('phone', 'followup_phone_invalid');
  }
  if (has('texts')) {
    const tx = input.texts;
    if (tx == null || typeof tx !== 'object' || Array.isArray(tx)) err('texts', 'followup_invalid');
    else {
      for (const k of TEXT_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(tx, k)) continue;
        const raw = tx[k];
        if (raw != null && typeof raw === 'object') { err(k, 'followup_invalid'); continue; }
        let v = normText(raw == null ? '' : raw, MULTILINE.has(k));
        if (!v) { out.texts[k] = DEFAULT_TEXTS[k]; continue; }
        const max = k === 'subject' ? SUBJECT_MAX : TEXT_MAX;
        let bad = false;
        if (v.length > max) { err(k, 'followup_text_too_long', { max }); bad = true; v = v.slice(0, max).trim(); }
        if (HTML_TAG_RE.test(v)) { err(k, 'followup_text_html'); bad = true; }
        const unknown = (v.match(BRACE_RE) || []).find((m) => !PLACEHOLDERS.includes(m.slice(1, -1)));
        if (unknown) { err(k, 'followup_placeholder_invalid', { ph: unknown.slice(0, 40) }); bad = true; }
        if (bad && strict) continue;
        out.texts[k] = v;
      }
    }
  }
  if (strict && errors.length) return { ok: false, errors };
  return { ok: true, config: completeConfig(out), errors };
}
// Garantiza todas las claves (una config guardada por una versión anterior puede no tener textos nuevos)
function completeConfig(c) {
  const d = cloneDefaults();
  const o = { ...d, ...c, texts: { ...d.texts } };
  for (const k of TEXT_KEYS) if (c.texts && typeof c.texts[k] === 'string' && c.texts[k].trim()) o.texts[k] = c.texts[k];
  for (const k of Object.keys(o)) if (!(k in d)) delete o[k];
  o.enabled = !!o.enabled;
  if (!WAIT_OPTIONS.includes(Number(o.wait_hours))) o.wait_hours = d.wait_hours; else o.wait_hours = Number(o.wait_hours);
  o.deadline_days = Number.isInteger(Number(o.deadline_days)) && o.deadline_days >= 1 && o.deadline_days <= 7 ? Number(o.deadline_days) : d.deadline_days;
  o.deadline_hour = Number.isInteger(Number(o.deadline_hour)) && o.deadline_hour >= 9 && o.deadline_hour <= 20 ? Number(o.deadline_hour) : d.deadline_hour;
  for (const k of ['from_name', 'reply_to', 'phone', 'sender_name', 'sender_title']) if (typeof o[k] !== 'string' || !o[k].trim()) o[k] = d[k];
  return o;
}
// Config guardada (JSON de settings.followup_config) → config completa y válida. Nunca lanza.
export function parseStoredConfig(raw) {
  let obj = null;
  try { obj = raw ? JSON.parse(raw) : null; } catch (e) { obj = null; }
  return normalizeFollowupConfig(obj && typeof obj === 'object' ? obj : {}, cloneDefaults(), { strict: false }).config;
}

// ---------------- Ciudad → zona horaria / estado ----------------
const CITIES = [
  ['adelaide', 'Australia/Adelaide', 'SA'],
  ['sydney', 'Australia/Sydney', 'NSW'],
  ['brisbane', 'Australia/Brisbane', 'QLD'],
  ['perth', 'Australia/Perth', 'WA'],
  ['auckland', 'Pacific/Auckland', 'Auckland'],   // /service-areas/auckland/: deadline in Auckland time, suburb reads «Ponsonby, Auckland»
];
const cityOf = (city) => { const k = String(city || '').toLowerCase(); return CITIES.find(([n]) => k.includes(n)) || null; };
export const tzForCity = (city) => (cityOf(city) || [null, 'Australia/Adelaide'])[1];
export const stateForCity = (city) => (cityOf(city) || [null, null, null])[2];

// ---------------- Fecha límite de la oferta ----------------
function tzParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const o = {};
  for (const p of f.formatToParts(date)) if (p.type !== 'literal') o[p.type] = Number(p.value);
  if (o.hour === 24) o.hour = 0;
  return o;
}
function tzOffsetMs(date, tz) {
  const p = tzParts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}
// Hora local (y, m, d, h:00 en tz) → instante UTC
function zonedToUtc(y, m, d, h, tz) {
  const guess = Date.UTC(y, m - 1, d, h, 0, 0);
  const off = tzOffsetMs(new Date(guess), tz);
  let utc = guess - off;
  const off2 = tzOffsetMs(new Date(utc), tz);
  if (off2 !== off) utc = guess - off2;
  return new Date(utc);
}
// 'Wed 25 Nov, 5pm' (en-AU: día corto, día, mes corto; 12 h sin ':00' en horas exactas)
export function deadlineLabel(date, tz) {
  const d = date instanceof Date ? date : new Date(date);
  const clean = (s) => String(s).replace(/\.$/, '');
  const wk = clean(d.toLocaleDateString('en-AU', { weekday: 'short', timeZone: tz }));
  const day = d.toLocaleDateString('en-AU', { day: 'numeric', timeZone: tz });
  const mon = clean(d.toLocaleDateString('en-AU', { month: 'short', timeZone: tz }));
  const p = tzParts(d, tz);
  const h12 = p.hour % 12 || 12;
  const ap = p.hour < 12 ? 'am' : 'pm';
  return `${wk} ${day} ${mon}, ${p.minute ? `${h12}:${String(p.minute).padStart(2, '0')}` : h12}${ap}`;
}
// Envío (instante) + deadline_days días de calendario en la zona del cliente, a las deadline_hour:00 locales
export function computeDeadline(sendAt, tz, days, hour) {
  const s = sendAt instanceof Date ? sendAt : new Date(sendAt);
  const p = tzParts(s, tz);
  const day = new Date(Date.UTC(p.year, p.month - 1, p.day + Number(days)));
  const dl = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Number(hour), tz);
  return { at: dl.toISOString(), label: deadlineLabel(dl, tz) };
}

// ---------------- Variables del lead ----------------
const SAMPLE = { first_name: 'William', service: 'IKEA PAX wardrobe ×2', suburb: 'Mansfield Park, SA', tz: 'Australia/Adelaide' };
export const sampleVars = () => ({ ...SAMPLE });
// Datos del cliente: sin caracteres de control y sin llaves (nunca pueden parecer una variable de la plantilla)
const oneLine = (v) => String(v == null ? '' : v).replace(CTRL, ' ').replace(/[{}]/g, '');
// lead: { name, items, brand, serviceLabel, suburb, city } → { first_name, service, suburb, tz }
export function followupVars(lead) {
  const l = lead || {};
  // Nombre: primera palabra, solo caracteres de nombre (letras, números, ' ’ . -); si viene toda en minúsculas, con mayúscula inicial
  let first = oneLine(l.name).trim().split(/\s+/)[0] || '';
  first = first.replace(/[^\p{L}\p{M}\p{N}'’.-]/gu, '').slice(0, 40);
  if (first && first === first.toLowerCase()) first = first.charAt(0).toUpperCase() + first.slice(1);
  // Servicio: los artículos si son una línea corta ('x 2' / '× 2' → '×2'); si no, marca + servicio; si no, 'your furniture'
  let service = '';
  const items = String(l.items == null ? '' : l.items).trim();
  if (items && !/[\r\n]/.test(items)) {
    const s = oneLine(items).replace(/\s+/g, ' ').trim().replace(/(^|\s)[x×]\s*(\d+)\b/gi, '$1×$2');
    if (s && s.length <= 60) service = s;
  }
  if (!service && l.serviceLabel) {
    let label = String(l.serviceLabel).trim();
    if (/^[A-Z][a-z]/.test(label)) label = label.charAt(0).toLowerCase() + label.slice(1);   // 'Wardrobe assembly' → 'wardrobe assembly' ('IKEA kitchen' queda)
    let brand = String(l.brand || '').split(',')[0].trim().replace(/^other\s*:\s*/i, '').trim();
    if (/^(not sure|other)$/i.test(brand)) brand = '';
    brand = oneLine(brand).replace(/\s+/g, ' ').slice(0, 30).trim();
    // 'IKEA' + 'wardrobe assembly' → 'IKEA wardrobe assembly'; 'IKEA' + 'IKEA kitchen' → 'IKEA kitchen'; sin marca → 'wardrobe assembly'.
    // Si la etiqueta ya empieza por una marca ('IKEA kitchen'), no se antepone otra ('Kmart IKEA kitchen')
    service = brand && !label.toLowerCase().startsWith(brand.toLowerCase()) && !/^[A-Z]{2,}\b/.test(label) ? `${brand} ${label}` : label;
  }
  if (!service) service = 'your furniture';
  const sub = oneLine(l.suburb).replace(/\s+/g, ' ').trim().slice(0, 60);
  const city = oneLine(l.city).replace(/\s+/g, ' ').trim().slice(0, 60);
  const st = stateForCity(city);
  const suburb = sub ? (st ? `${sub}, ${st}` : sub) : city;
  return { first_name: first || 'there', service, suburb, tz: tzForCity(city) };
}

// ---------------- Render ----------------
// tel: para el enlace: '0432 470 313' → '+61432470313'
export function phoneHref(phone) {
  const s = String(phone || '').replace(/[^\d+]/g, '');
  if (!s) return '';
  if (s.startsWith('+')) return '+' + s.slice(1).replace(/\+/g, '');
  if (s.startsWith('0')) return '+61' + s.slice(1);
  return s;
}
const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// Texto del panel → HTML: escapa todo y sustituye las variables (también escapadas) en una sola pasada
function fillHtml(text, V, o = {}) {
  const s = String(text == null ? '' : text);
  const seg = (x) => {
    let e = ESC_T(x).replace(/—/g, '&mdash;');
    if (o.multiline) e = e.replace(/\n/g, '<br>');
    if (o.dots) e = e.replace(/ · /g, ' &nbsp;&middot;&nbsp; ');
    return e;
  };
  const ph = (k) => {
    const v = ESC_T(V[k] == null ? '' : V[k]);
    if (k === 'deadline' && o.strongDeadline) return `<strong>${v}</strong>`;
    if (k === 'phone' && o.phoneLink) return `<a href="tel:${ESC(o.phoneLink)}" style="${o.phoneStyle}">${v}</a>`;
    return v;
  };
  let out = '', last = 0;
  for (const m of s.matchAll(/\{(first_name|deadline|service|suburb|phone)\}/g)) {
    out += seg(s.slice(last, m.index)) + ph(m[1]);
    last = m.index + m[0].length;
  }
  return out + seg(s.slice(last));
}
// Para el asunto (cabecera de texto, no HTML)
function fillPlain(text, V, max = 200) {
  return String(text == null ? '' : text)
    .replace(/\{(first_name|deadline|service|suburb|phone)\}/g, (m, k) => String(V[k] == null ? '' : V[k]))
    .replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * cfg = config completa; vars = { first_name, deadline, service, suburb } (deadline = etiqueta 'Wed 25 Nov, 5pm');
 * links = { confirm, unsubscribe, logo } (en vistas previas y en la copia guardada, confirm/unsubscribe = '#').
 * → { subject, preheader, html }
 */
export function renderFollowupEmail(cfg, vars, links = {}) {
  const c = cfg || cloneDefaults();
  const tx = { ...DEFAULT_TEXTS, ...(c.texts || {}) };
  const V = { first_name: vars.first_name || 'there', deadline: vars.deadline || '', service: vars.service || 'your furniture', suburb: vars.suburb || '', phone: c.phone || FOLLOWUP_DEFAULTS.phone };
  const H = (k, o) => fillHtml(tx[k], V, { multiline: MULTILINE.has(k), ...(o || {}) });
  const tel = phoneHref(V.phone);
  const confirm = ESC(links.confirm || '#');
  const unsub = ESC(links.unsubscribe || '#');
  const logo = ESC(links.logo || LOGO_PATH);
  const subject = fillPlain(tx.subject, V, 200);
  const preheaderText = fillPlain(tx.preheader, V, 300);
  const preheader = H('preheader');
  const site = ESC(SITE_URL);
  const phoneTxt = ESC_T(V.phone);
  const telH = ESC(tel);
  const suburbRow = V.suburb
    ? `\n                <tr><td style="padding:4px 0;color:#5B566F;">Suburb</td><td align="right" style="padding:4px 0;font-weight:700;">${ESC_T(V.suburb)}</td></tr>`
    : '';
  const html = `<!DOCTYPE html>
<html lang="en-AU" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${ESC_T(subject)}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table,td,div,h1,h2,p,a{font-family:Arial,sans-serif !important;}</style>
<![endif]-->
<!--[if !mso]><!-->
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@700;800&family=Nunito+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<!--<![endif]-->
<style>
  body{margin:0;padding:0;width:100%!important;background:#F2F4F1;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
  table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0;}
  img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;display:block;}
  a{color:#2C933A;}
  .btn a:hover{background:#25802F!important;border-color:#25802F!important;}
  @media screen and (max-width:620px){
    .container{width:100%!important;}
    .px{padding-left:24px!important;padding-right:24px!important;}
    .h1{font-size:28px!important;line-height:34px!important;}
    .offer-title{font-size:26px!important;line-height:32px!important;}
    .stack{display:block!important;width:100%!important;}
    .step{padding:0 0 16px 0!important;}
    .logo{width:240px!important;height:auto!important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background:#F2F4F1;">

<!-- PREHEADER (shown in the inbox preview, hidden in the email) -->
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#F2F4F1;opacity:0;">
  ${preheader}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F4F1;">
<tr><td align="center" style="padding:24px 12px;">

  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden;">

    <!-- HEADER · navy with dark-background logo -->
    <tr>
      <td align="center" bgcolor="#1D153E" style="background:#1D153E;padding:32px 24px;">
        <a href="${site}" target="_blank" style="text-decoration:none;">
          <img class="logo" src="${logo}" width="300" height="76" alt="wyelee · Furniture Assembly" style="width:300px;height:76px;color:#FFFFFF;font-family:'Nunito',Arial,sans-serif;font-size:24px;font-weight:800;">
        </a>
      </td>
    </tr>

    <!-- GREEN ACCENT BAR (the 'finishing piece') -->
    <tr><td height="6" bgcolor="#2C933A" style="background:#2C933A;font-size:0;line-height:0;">&nbsp;</td></tr>

    <!-- INTRO -->
    <tr>
      <td class="px" style="padding:40px 48px 8px 48px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;">
        <p style="margin:0 0 12px 0;font-family:'Nunito',Arial,sans-serif;font-weight:700;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#2C933A;">${H('kicker')}</p>
        <h1 class="h1" style="margin:0 0 20px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:32px;line-height:38px;color:#1D153E;">${H('headline')}</h1>
        <p style="margin:0 0 16px 0;font-size:16px;line-height:26px;">Hi ${ESC_T(V.first_name)},</p>
        <p style="margin:0 0 16px 0;font-size:16px;line-height:26px;">${H('intro')}</p>
        <p style="margin:0;font-size:16px;line-height:26px;">${H('intro2')}</p>
      </td>
    </tr>

    <!-- OFFER BLOCK -->
    <tr>
      <td class="px" style="padding:24px 48px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#2C933A;border-radius:12px;">
          <tr>
            <td align="center" style="padding:32px 28px;font-family:'Nunito Sans',Arial,sans-serif;color:#FFFFFF;">
              <p style="margin:0 0 8px 0;font-family:'Nunito',Arial,sans-serif;font-weight:700;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#FFFFFF;">${H('offer_label')}</p>
              <p class="offer-title" style="margin:0 0 12px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:30px;line-height:36px;color:#FFFFFF;">${H('offer_title')}</p>
              <p style="margin:0 0 20px 0;font-size:16px;line-height:24px;color:#FFFFFF;">${H('offer_body', { strongDeadline: true })}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr><td bgcolor="#1D153E" style="background:#1D153E;border-radius:999px;padding:8px 18px;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:13px;letter-spacing:1px;color:#FFFFFF;">&#9201;&nbsp; OFFER ENDS ${ESC_T(V.deadline)}</td></tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- QUOTE SUMMARY -->
    <tr>
      <td class="px" style="padding:8px 48px 8px 48px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F4F1;border-radius:12px;border-left:6px solid #1D153E;">
          <tr>
            <td style="padding:20px 24px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;font-size:15px;line-height:22px;">
              <p style="margin:0 0 12px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:16px;">Your booking</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr><td style="padding:4px 0;color:#5B566F;">Service</td><td align="right" style="padding:4px 0;font-weight:700;">${ESC_T(capFirst(V.service))}</td></tr>${suburbRow}
                <tr><td style="padding:4px 0;color:#5B566F;">Package removal</td><td align="right" style="padding:4px 0;font-weight:700;color:#2C933A;">FREE</td></tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- CTA BUTTON (bulletproof, works in Outlook) -->
    <tr>
      <td align="center" class="px" style="padding:32px 48px 12px 48px;">
        <!--[if mso]>
        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${confirm}" style="height:54px;v-text-anchor:middle;width:300px;" arcsize="50%" stroke="f" fillcolor="#2C933A">
          <w:anchorlock/>
          <center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">${H('button')}</center>
        </v:roundrect>
        <![endif]-->
        <!--[if !mso]><!-->
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn">
          <tr><td align="center" style="border-radius:999px;background:#2C933A;">
            <a href="${confirm}" target="_blank" style="display:inline-block;padding:16px 44px;border:2px solid #2C933A;border-radius:999px;background:#2C933A;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:17px;line-height:20px;color:#FFFFFF;text-decoration:none;">${H('button')} &rarr;</a>
          </td></tr>
        </table>
        <!--<![endif]-->
        <p style="margin:16px 0 0 0;font-family:'Nunito Sans',Arial,sans-serif;font-size:14px;line-height:22px;color:#5B566F;">${H('tweak', { phoneLink: tel, phoneStyle: 'color:#2C933A;font-weight:700;text-decoration:none;white-space:nowrap;' })}</p>
      </td>
    </tr>

    <!-- HOW IT WORKS -->
    <tr>
      <td class="px" style="padding:32px 48px 8px 48px;">
        <p style="margin:0 0 20px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:20px;color:#1D153E;text-align:center;">${H('next_title')}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td class="stack step" width="33%" valign="top" align="center" style="padding:0 8px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="#2C933A" style="width:40px;height:40px;background:#2C933A;border-radius:50%;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:18px;color:#FFFFFF;">1</td></tr></table>
              <p style="margin:10px 0 4px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:15px;">${H('step1_title')}</p>
              <p style="margin:0;font-size:14px;line-height:20px;color:#5B566F;">${H('step1_text')}</p>
            </td>
            <td class="stack step" width="33%" valign="top" align="center" style="padding:0 8px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="#2C933A" style="width:40px;height:40px;background:#2C933A;border-radius:50%;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:18px;color:#FFFFFF;">2</td></tr></table>
              <p style="margin:10px 0 4px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:15px;">${H('step2_title')}</p>
              <p style="margin:0;font-size:14px;line-height:20px;color:#5B566F;">${H('step2_text')}</p>
            </td>
            <td class="stack step" width="33%" valign="top" align="center" style="padding:0 8px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="#1D153E" style="width:40px;height:40px;background:#1D153E;border-radius:50%;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:18px;color:#FFFFFF;">3</td></tr></table>
              <p style="margin:10px 0 4px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:15px;">${H('step3_title')}</p>
              <p style="margin:0;font-size:14px;line-height:20px;color:#5B566F;">${H('step3_text')}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- SIGN-OFF -->
    <tr>
      <td class="px" style="padding:32px 48px 36px 48px;font-family:'Nunito Sans',Arial,sans-serif;color:#1D153E;font-size:16px;line-height:26px;">
        <p style="margin:0 0 16px 0;">${H('signoff')}</p>
        <p style="margin:0;">Cheers,</p>
        <p style="margin:4px 0 0 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:17px;color:#1D153E;">${ESC_T(c.sender_name)}</p>
        <p style="margin:0;font-family:'Nunito',Arial,sans-serif;font-weight:700;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#2C933A;">${ESC_T(c.sender_title)}</p>
      </td>
    </tr>

    <!-- FINE PRINT -->
    <tr>
      <td class="px" style="padding:0 48px 32px 48px;font-family:'Nunito Sans',Arial,sans-serif;font-size:12px;line-height:18px;color:#8A869A;">
        ${H('fine_print')}
      </td>
    </tr>

    <!-- FOOTER · navy -->
    <tr>
      <td align="center" bgcolor="#1D153E" style="background:#1D153E;padding:28px 24px;font-family:'Nunito Sans',Arial,sans-serif;color:#FFFFFF;">
        <p style="margin:0 0 6px 0;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:15px;color:#FFFFFF;">${H('footer_tagline')}</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:20px;color:#C9C6D6;">${H('footer_cities', { dots: true })}</p>
        <p style="margin:0 0 14px 0;font-size:13px;line-height:20px;">
          <a href="${site}" target="_blank" style="color:#FFFFFF;font-weight:700;text-decoration:none;">wyeleeassembly.com.au</a>
          &nbsp;&middot;&nbsp;
          <a href="tel:${telH}" style="color:#FFFFFF;font-weight:700;text-decoration:none;white-space:nowrap;">${phoneTxt}</a>
        </p>
        <p style="margin:0;font-size:11px;line-height:17px;color:#9D98B3;">You're receiving this because you requested a quote from Wyelee Furniture Assembly.<br>
          <a href="${unsub}" style="color:#9D98B3;text-decoration:underline;">Unsubscribe</a></p>
      </td>
    </tr>

  </table>

</td></tr>
</table>
</body>
</html>
`;
  return { subject, preheader: preheaderText, html };
}

// ---------------- Páginas públicas (confirmar / darse de baja) ----------------
// HTML autocontenido en inglés, mismo look navy/verde. Todo lo variable llega ya escapado por quien llama
// (title/kicker/heading/paragraphs son texto plano y se escapan aquí; `extraHtml` es HTML construido por app.js).
export function publicPage({ title, kicker, heading, paragraphs = [], highlight = null, extraHtml = '', logoUrl, phone, footnote = '' }) {
  const tel = phoneHref(phone);
  const ps = paragraphs.filter(Boolean).map((p) => `<p>${ESC_T(p)}</p>`).join('\n      ');
  const hl = highlight ? `<div class="offer"><p class="lbl">${ESC_T(highlight.label)}</p><p class="ttl">${ESC_T(highlight.title)}</p>${highlight.text ? `<p>${ESC_T(highlight.text)}</p>` : ''}</div>` : '';
  const phoneLine = phone ? `<p class="call">Questions? Call us on <a href="tel:${ESC(tel)}">${ESC_T(phone)}</a> or just reply to our email.</p>` : '';
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${ESC_T(title)} · Wyelee</title>
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@700;800&family=Nunito+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#F2F4F1;color:#1D153E;font-family:'Nunito Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6}
  .wrap{max-width:600px;margin:0 auto;padding:24px 16px 40px}
  .card{background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(29,21,62,.06)}
  .head{background:#1D153E;padding:28px 24px;text-align:center}
  .head img{width:240px;max-width:70%;height:auto;display:inline-block}
  .bar{height:6px;background:#2C933A}
  .body{padding:36px 40px 32px}
  .kicker{margin:0 0 10px;font-family:'Nunito',Arial,sans-serif;font-weight:700;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#23752E}
  h1{margin:0 0 16px;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:30px;line-height:1.2}
  p{margin:0 0 14px}
  .offer{background:#2C933A;color:#fff;border-radius:12px;padding:22px 24px;margin:20px 0;text-align:center}
  .offer p{margin:0 0 6px;color:#fff}
  .offer .lbl{font-family:'Nunito',Arial,sans-serif;font-weight:700;font-size:12px;letter-spacing:2px;text-transform:uppercase}
  .offer .ttl{font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:24px;line-height:1.25}
  .call{color:#5B566F;font-size:15px}
  a{color:#23752E;font-weight:700;text-decoration:none}
  form{margin:22px 0 8px}
  button{appearance:none;border:2px solid #2C933A;background:#2C933A;color:#fff;font-family:'Nunito',Arial,sans-serif;font-weight:800;font-size:17px;padding:14px 40px;border-radius:999px;cursor:pointer}
  button:hover{background:#25802F;border-color:#25802F}
  button:focus-visible{outline:3px solid #1D153E;outline-offset:3px}
  .foot{background:#1D153E;color:#C9C6D6;text-align:center;padding:22px 24px;font-size:13px}
  .foot a{color:#fff}
  .note{color:#8A869A;font-size:13px}
  @media (max-width:520px){.body{padding:28px 22px 24px}h1{font-size:25px}}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="head"><a href="${ESC(SITE_URL)}" rel="noreferrer"><img src="${ESC(logoUrl || LOGO_PATH)}" width="300" height="76" alt="wyelee · Furniture Assembly"></a></div>
    <div class="bar"></div>
    <div class="body">
      ${kicker ? `<p class="kicker">${ESC_T(kicker)}</p>` : ''}
      <h1>${ESC_T(heading)}</h1>
      ${hl}
      ${ps}
      ${extraHtml}
      ${phoneLine}
      ${footnote ? `<p class="note">${ESC_T(footnote)}</p>` : ''}
    </div>
    <div class="foot">IKEA &amp; flat-pack assembly specialists<br><a href="${ESC(SITE_URL)}" rel="noreferrer">wyeleeassembly.com.au</a></div>
  </div>
</div>
</body>
</html>`;
}
