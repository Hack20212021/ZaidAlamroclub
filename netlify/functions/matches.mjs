// يجلب مباريات اليوم/أمس/غدًا من API-Sports (كرة القدم + كرة السلة) ويخزّنها مؤقتًا
// حتى لا يتجاوز الموقع الحد المجاني (100 طلب يوميًا لكل رياضة).
// المفتاح يوضع في Netlify: Site configuration → Environment variables → API_SPORTS_KEY

const TZ = 'Asia/Qatar';
const FOOT = 'https://v3.football.api-sports.io';
const BASK = 'https://v1.basketball.api-sports.io';

// الدوريات الأوروبية (معرّفات API-Football)
const EU = new Set([2, 3, 848, 531, 39, 40, 45, 48, 140, 143, 135, 137, 78, 81, 61, 66, 88, 94, 144, 179, 203]);
const ARAB = {
  'Qatar': 'قطر', 'Saudi-Arabia': 'السعودية', 'Jordan': 'الأردن', 'Egypt': 'مصر', 'Morocco': 'المغرب',
  'Algeria': 'الجزائر', 'Tunisia': 'تونس', 'United-Arab-Emirates': 'الإمارات', 'UAE': 'الإمارات',
  'Kuwait': 'الكويت', 'Bahrain': 'البحرين', 'Oman': 'عُمان', 'Iraq': 'العراق', 'Lebanon': 'لبنان',
  'Syria': 'سوريا', 'Palestine': 'فلسطين', 'Libya': 'ليبيا', 'Sudan': 'السودان', 'Yemen': 'اليمن'
};
const AR_NAMES = {
  1: 'كأس العالم', 2: 'دوري أبطال أوروبا', 3: 'الدوري الأوروبي', 848: 'دوري المؤتمر الأوروبي', 531: 'السوبر الأوروبي',
  39: 'الدوري الإنجليزي الممتاز', 45: 'كأس الاتحاد الإنجليزي', 48: 'كأس الرابطة الإنجليزية', 140: 'الدوري الإسباني',
  143: 'كأس ملك إسبانيا', 135: 'الدوري الإيطالي', 137: 'كأس إيطاليا', 78: 'الدوري الألماني', 81: 'كأس ألمانيا',
  61: 'الدوري الفرنسي', 66: 'كأس فرنسا', 88: 'الدوري الهولندي', 94: 'الدوري البرتغالي', 203: 'الدوري التركي',
  10: 'مباريات ودية دولية', 307: 'دوري روشن السعودي', 305: 'دوري نجوم قطر', 233: 'الدوري المصري',
  200: 'الدوري المغربي', 202: 'الدوري التونسي', 186: 'الدوري الجزائري'
};
const LIVE_F = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
const FT_F = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO']);
const OFF_F = new Set(['PST', 'CANC', 'ABD']);

const qDate = off => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
  .format(new Date(Date.now() + off * 864e5));

function fbCat(l) {
  const n = l.name || '';
  if (/world cup/i.test(n) && /u-?\s?(17|20)|youth/i.test(n)) return 'wcy';
  if (/world cup/i.test(n)) return 'wc';
  if (EU.has(l.id)) return 'eu';
  if (ARAB[l.country] || /arab|gulf/i.test(n)) return 'ar';
  if (l.country === 'World') return 'fb';
  return null; // باقي دوريات العالم لا تُعرض حتى يبقى الجدول مرتبًا
}
function channel(cat, country, leagueId) {
  if (cat === 'wcy') return 'fifa';
  if (cat === 'bb') return leagueId === 12 ? 'nba' : 'alkass';
  if (cat === 'ar') return country === 'Qatar' ? 'alkass' : country === 'Saudi-Arabia' ? 'shahid' : 'bein';
  return 'bein';
}
function leagueName(l) {
  if (AR_NAMES[l.id]) return AR_NAMES[l.id];
  const c = ARAB[l.country];
  return c ? `${l.name} — ${c}` : l.name;
}

async function api(base, path, key) {
  const r = await fetch(base + path, { headers: { 'x-apisports-key': key } });
  const j = await r.json();
  const err = j.errors && (Array.isArray(j.errors) ? j.errors.length : Object.keys(j.errors).length);
  if (!r.ok || err) throw new Error(JSON.stringify(j.errors || r.status));
  const rem = parseInt(r.headers.get('x-ratelimit-requests-remaining'), 10);
  return { rows: j.response || [], remaining: Number.isFinite(rem) ? rem : null };
}

async function football(date, key) {
  const { rows, remaining } = await api(FOOT, `/fixtures?date=${date}&timezone=${encodeURIComponent(TZ)}`, key);
  const list = rows.map(f => {
    const cat = fbCat(f.league);
    if (!cat) return null;
    const s = f.fixture.status.short;
    const status = LIVE_F.has(s) ? 'live' : FT_F.has(s) ? 'ft' : OFF_F.has(s) ? 'off' : 'soon';
    const label = status === 'live' ? (s === 'HT' ? 'استراحة' : `مباشر ${f.fixture.status.elapsed ?? ''}'`) : s === 'PEN' ? 'انتهت بالترجيح' : '';
    const g = f.goals;
    return {
      comp: cat, league: leagueName(f.league), time: String(f.fixture.date).slice(11, 16),
      home: { name: f.teams.home.name, logo: f.teams.home.logo },
      away: { name: f.teams.away.name, logo: f.teams.away.logo },
      status, label, score: g.home == null ? '' : `${g.home} - ${g.away}`,
      short: s, elapsed: f.fixture.status.elapsed ?? null,
      ch: channel(cat, f.league.country)
    };
  }).filter(Boolean);
  return { list, remaining };
}

async function basketball(date, key) {
  const { rows, remaining } = await api(BASK, `/games?date=${date}&timezone=${encodeURIComponent(TZ)}`, key);
  const list = rows.map(g => {
    const l = g.league || {}, country = (g.country || {}).name;
    const keep = l.id === 12 || l.id === 120 || ARAB[country] || /arab|fiba world cup/i.test(l.name || '');
    if (!keep) return null;
    const s = (g.status || {}).short;
    const status = ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'BT', 'HT'].includes(s) ? 'live' : ['FT', 'AOT'].includes(s) ? 'ft' : ['POST', 'CANC', 'ABD'].includes(s) ? 'off' : 'soon';
    const sc = g.scores || {};
    const name = l.id === 12 ? 'دوري كرة السلة الأمريكي NBA' : l.id === 120 ? 'اليوروليغ لكرة السلة' : (ARAB[country] ? `${l.name} — ${ARAB[country]}` : l.name);
    return {
      comp: 'bb', league: name, time: g.time || String(g.date).slice(11, 16),
      home: { name: g.teams.home.name, logo: g.teams.home.logo },
      away: { name: g.teams.away.name, logo: g.teams.away.logo },
      status, label: status === 'live' ? `مباشر ${s}` : '',
      score: sc.home && sc.home.total != null ? `${sc.home.total} - ${sc.away.total}` : '',
      ch: channel('bb', country, l.id)
    };
  }).filter(Boolean);
  return { list, remaining };
}

export default async (req) => {
  const key = process.env.API_SPORTS_KEY;
  const date = new URL(req.url).searchParams.get('date') || qDate(0);
  const allowed = [qDate(-1), qDate(0), qDate(1)];
  const json = (body, status, cdn) => new Response(JSON.stringify(body), {
    status, headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': cdn,
      'netlify-vary': 'query=date'
    }
  });
  if (!key) return json({ error: 'API_SPORTS_KEY غير مضبوط' }, 500, 'no-store');
  if (!allowed.includes(date)) return json({ error: 'تاريخ غير مسموح' }, 400, 'public, durable, s-maxage=3600');

  const [fb, bb] = await Promise.allSettled([football(date, key), basketball(date, key)]);
  const matches = [...((fb.value || {}).list || []), ...((bb.value || {}).list || [])];
  const errors = [fb, bb].filter(x => x.status === 'rejected').map(x => String(x.reason && x.reason.message));
  if (!matches.length && errors.length === 2) return json({ error: errors }, 502, 'public, durable, s-maxage=120');

  // أمس وغدًا: كل 6 ساعات.
  // اليوم: أثناء وجود مباريات مباشرة يوزّع الطلبات المتبقية من الحصة اليومية بالتساوي حتى منتصف الليل (UTC)
  // بحيث لا تنفد الحصة أبدًا، وبحد أدنى 3 دقائق. بدون مباريات مباشرة: كل 30 دقيقة.
  let ttl = 21600;
  if (date === allowed[1]) {
    const rems = [fb, bb].map(x => x.value && x.value.remaining).filter(n => Number.isFinite(n));
    const remaining = rems.length ? Math.min(...rems) : 10;
    const now = new Date();
    const toMidnight = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now) / 1000;
    const spread = Math.ceil(toMidnight / Math.max(remaining - 10, 1)); // نترك 10 طلبات احتياطًا
    const live = matches.some(m => m.status === 'live');
    ttl = live ? Math.max(180, spread) : Math.max(1800, spread);
  }
  return json({ date, updated: new Date().toISOString(), matches, errors }, 200,
    `public, durable, s-maxage=${ttl}, stale-while-revalidate=60`);
};

export const config = { path: '/api/matches' };
