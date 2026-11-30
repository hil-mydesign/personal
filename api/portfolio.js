// Vercel serverless function: reads the "Portfolio CMS" page in Notion and returns JSON for index.html.
// CommonJS on purpose: works on Vercel without any package.json setting.
// Env vars: NOTION_TOKEN (connection token), NOTION_CMS_PAGE_ID (the "Portfolio CMS" page id).
// The page holds five databases: Profile, Experience, Work, Recognition, Illustrations.
const API = 'https://api.notion.com/v1/';
const HEAD = { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' };

async function call(path, init) {
  const r = await fetch(API + path, { headers: HEAD, ...init });
  if (!r.ok) throw new Error(`Notion ${r.status} on ${path.split('?')[0]}`);
  return r.json();
}
async function kids(id) {
  const out = [];
  let cursor;
  do {
    const j = await call(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    out.push(...j.results);
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  return out;
}
async function rows(dbId) {
  const out = [];
  let cursor;
  do {
    const j = await call(`databases/${dbId}/query`, { method: 'POST', body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }) });
    out.push(...j.results);
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  return out.filter((p) => p.properties.Show?.checkbox !== false); // untick "Show" to hide a row
}

// ---- property helpers
const plain = (arr = []) => arr.map((t) => t.plain_text).join('').trim();
const text = (b) => plain(b[b.type]?.rich_text);
function prop(pg, name) {
  const p = pg.properties[name];
  if (!p) return '';
  switch (p.type) {
    case 'title': return plain(p.title);
    case 'rich_text': return plain(p.rich_text);
    case 'select': return p.select?.name || '';
    case 'multi_select': return p.multi_select.map((o) => o.name);
    case 'files': return p.files.map((f) => f.file?.url || f.external?.url).filter(Boolean);
    case 'date': return p.date || null;
    default: return p[p.type] ?? '';
  }
}
const num = (pg) => (typeof prop(pg, 'Order') === 'number' ? prop(pg, 'Order') : 999);
const byOrder = (a, b) => num(a) - num(b);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

// ---- page body helpers
async function bullets(id) {
  const list = (await kids(id)).filter((b) => b.type === 'bulleted_list_item');
  return Promise.all(list.map(async (b) => {
    const sub = b.has_children ? (await kids(b.id)).map(text).filter(Boolean) : [];
    return sub.length ? [text(b), ...sub] : text(b);
  }));
}
// case study body. Lines starting with // are private notes; headings with nothing under them are dropped
async function caseBody(id) {
  const out = [];
  for (const b of await kids(id)) {
    const x = text(b);
    if (x.startsWith('//')) continue;
    let item = null;
    if (/^heading_/.test(b.type)) item = x && { t: 'h', x };
    else if (b.type === 'paragraph') item = x && { t: 'p', x };
    else if (b.type === 'bulleted_list_item' || b.type === 'numbered_list_item') item = x && { t: 'li', x };
    else if (b.type === 'quote' || b.type === 'callout') item = x && { t: 'q', x };
    else if (b.type === 'image') item = { t: 'img', src: b.image.file?.url || b.image.external?.url, cap: plain(b.image.caption) };
    if (item) out.push(item);
  }
  return out.filter((b, i) => b.t !== 'h' || (out[i + 1] && out[i + 1].t !== 'h'));
}

module.exports = async function handler(req, res) {
  const out = {};
  const errors = [];
  const safe = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`${name}: ${e.message}`); } };
  try {
    const db = {};
    for (const b of await kids(process.env.NOTION_CMS_PAGE_ID)) {
      if (b.type === 'child_database') db[b.child_database.title.trim().toLowerCase()] = b.id;
    }

    await safe('profile', async () => {
      if (!db.profile) return;
      const [pg] = await rows(db.profile);
      if (!pg) return;
      const set = (k, v) => { if (v && v.length) out[k] = v; };
      set('intro', prop(pg, 'Intro'));
      set('illustration', prop(pg, 'Illustration intro'));
      set('behance', prop(pg, 'Behance'));
      set('skills', prop(pg, 'Skills'));
      set('tools', prop(pg, 'Tools'));
      const school = prop(pg, 'School');
      if (school) out.education = [school, ...prop(pg, 'Education details').split('\n').map((s) => s.trim()).filter(Boolean)];
      if (prop(pg, 'Email')) out.contact = { email: prop(pg, 'Email'), instagram: prop(pg, 'Instagram').replace(/^@/, '') };
    });

    await safe('experience', async () => {
      if (!db.experience) return;
      const list = (await rows(db.experience)).sort(byOrder);
      if (!list.length) return;
      out.experience = await Promise.all(list.map(async (pg) => {
        const d = prop(pg, 'Period');
        const period = d ? `${month(d.start)} - ${d.end ? month(d.end) : 'Now'}` : '';
        return [prop(pg, 'Company'), prop(pg, 'Role'), period, await bullets(pg.id), '', prop(pg, 'Domain')];
      }));
    });

    await safe('work', async () => {
      if (!db.work) return;
      const list = (await rows(db.work)).sort(byOrder);
      if (!list.length) return;
      out.projects = await Promise.all(list.map(async (pg) => ({
        title: prop(pg, 'Name'), slug: prop(pg, 'Slug') || undefined, desc: prop(pg, 'Summary'), url: prop(pg, 'Link'),
        cover: prop(pg, 'Cover')[0] || pg.cover?.file?.url || pg.cover?.external?.url || '',
        company: prop(pg, 'Company'), role: prop(pg, 'Role'), year: prop(pg, 'Year'), platform: prop(pg, 'Platform'),
        tools: prop(pg, 'Tools'), body: await caseBody(pg.id),
      })));
    });

    await safe('recognition', async () => {
      if (!db.recognition) return;
      const list = await rows(db.recognition);
      if (!list.length) return;
      list.sort((a, b) => (prop(b, 'Date')?.start || '').localeCompare(prop(a, 'Date')?.start || ''));
      out.achievements = list.map((pg) => [prop(pg, 'Title'), prop(pg, 'Issuer'), prop(pg, 'Date') ? month(prop(pg, 'Date').start) : '']);
    });

    await safe('illustrations', async () => {
      if (!db.illustrations) return;
      const list = (await rows(db.illustrations)).sort(byOrder);
      const urls = list.flatMap((pg) => prop(pg, 'Image'));
      if (urls.length) out.illustrations = urls;
    });
  } catch (e) {
    errors.push(e.message);
  }
  if (errors.length) out.errors = errors;
  // Notion file links expire after about an hour, so keep the cache short
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=300');
  res.status(errors.length && !Object.keys(out).filter((k) => k !== 'errors').length ? 500 : 200).json(out);
}
