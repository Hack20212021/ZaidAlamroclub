// يجلب عناوين الأخبار الرياضية العربية من Google News (RSS مجاني بلا مفتاح)
// ويصنّفها: عالمية / عربية / محلية، ثم لاعبين / منتخبات / أندية / انتقالات / إصابات.
// يمكنك تعديل كلمات البحث في FEEDS بحرية.

const FEEDS = [
  { scope: 'عالمية', q: 'الدوري الإنجليزي OR الدوري الإسباني OR دوري أبطال أوروبا OR كأس العالم OR NBA' },
  { scope: 'عربية', q: 'الدوري السعودي OR الدوري المصري OR الدوري الأردني OR الدوري المغربي OR المنتخب السعودي OR المنتخب المغربي' },
  { scope: 'محلية', q: 'دوري نجوم قطر OR العنابي OR نادي السد OR الدحيل OR الريان OR الغرافة' }
];

const decode = s => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/<[^>]+>/g, '').trim();
const pick = (xml, tag) => { const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return m ? decode(m[1]) : ''; };

function category(t) {
  if (/انتقال|صفق|تعاقد|يوقع|توقيع|عقد|سوق الانتقالات|إعارة/.test(t)) return 'انتقالات';
  if (/إصاب|مصاب|يغيب|غياب|جراحة|الرباط|عضل/.test(t)) return 'إصابات';
  if (/منتخب|العنابي|النشامى|الفراعنة|الأخضر|أسود الأطلس|المنتخبات/.test(t)) return 'منتخبات';
  if (/لاعب|نجم|هداف|هدف|رونالدو|ميسي|صلاح|مبابي/.test(t)) return 'لاعبين';
  return 'أندية';
}

async function feed({ scope, q }) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:2d')}&hl=ar&gl=QA&ceid=QA:ar`;
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (zaid-alamro-club news reader)' } });
  if (!r.ok) throw new Error('feed ' + r.status);
  const xml = await r.text();
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 14).map(it => {
    const source = pick(it, 'source');
    let title = pick(it, 'title');
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    return { scope, cat: category(title), title, desc: '', time: pick(it, 'pubDate'), link: pick(it, 'link'), source };
  });
}

export default async () => {
  const res = await Promise.allSettled(FEEDS.map(feed));
  const seen = new Set();
  const items = res.flatMap(r => r.value || [])
    .filter(n => n.title && n.link.startsWith('https://') && !seen.has(n.title) && seen.add(n.title))
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  return new Response(JSON.stringify({ updated: new Date().toISOString(), items }), {
    status: items.length ? 200 : 502,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': items.length ? 'public, durable, s-maxage=1800, stale-while-revalidate=600' : 'public, s-maxage=60'
    }
  });
};

export const config = { path: '/api/news' };
