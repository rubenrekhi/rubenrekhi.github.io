// Pure HTML renderers (no DOM access) so the same markup is produced at build time — giving an
// instant first paint and a complete page for crawlers and no-JS readers — and in the browser.
import {
  profile,
  experience,
  education,
  projects,
  writing,
  places,
  fmtMonth,
  fmtRange,
  toYear,
  NOW,
  T0,
  T1,
} from '../content.js';

export const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ext = (href) => /^https?:/.test(href);
const linkAttrs = (href) => (ext(href) ? ' target="_blank" rel="noopener"' : '');
const arrow = '<svg class="ar" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2h5v5M8 2 2.5 7.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Colours used for timeline bars, matching each landmark's accent.
export const ACCENT = {
  waterloo: '#e2b23a',
  sterimax: '#3f9fb0',
  enova: '#e0813a',
  squirll: '#b07a4e',
  jenna: '#7a5bc8',
  shopify: '#7fae3e',
  prime: 'var(--prime-accent)',
  stripe: '#635bff',
  robinhood: '#b5e000',
};
// Text colour on each bar (white unless listed), chosen for at least 4.5:1 contrast.
export const ACCENT_FG = { sterimax: '#1b1c20', enova: '#1b1c20', squirll: '#1b1c20', shopify: '#1b1c20', robinhood: '#1b1c20', prime: 'var(--prime-fg)' };
export const SHORT = { prime: 'Prime Intellect', squirll: 'Squirll', sterimax: 'Sterimax', enova: 'Enova', jenna: 'Jenna AI', shopify: 'Shopify', stripe: 'Stripe', robinhood: 'Robinhood' };

export function renderLinks(cls = 'links') {
  return `<nav class="${cls}" aria-label="Links">${profile.links
    .map((l) => `<a href="${esc(l.href)}"${linkAttrs(l.href)} data-link="${l.id}">${esc(l.label)}${ext(l.href) ? arrow : ''}</a>`)
    .join('')}</nav>`;
}

export function renderIdentity() {
  return `<header id="identity" class="card">
  <div class="id-row">
    <a class="mark" href="/" aria-label="Home"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#2753cf"/><path d="M24.5 46V31.5c0-6.6 4.9-11.5 11.5-11.5h4.5" fill="none" stroke="#fff" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
    <span class="kicker">Portfolio · built as a city</span>
    <button class="id-toggle" type="button" aria-expanded="false" aria-controls="identity-more" title="More">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </div>
  <h1>${esc(profile.name)}</h1>
  <div id="identity-more">
    <p class="headline">${esc(profile.headline)}</p>
    <p class="now">${esc(profile.now)}</p>
    ${renderLinks()}
    <p class="hint"><span class="kbd">drag</span> to orbit · <span class="kbd">scrub</span> the timeline · <span class="kbd">click</span> any building</p>
  </div>
</header>`;
}

function row(id, title, sub, meta, extra = '') {
  return `<li><button class="row" type="button" data-select="${id}">
    <span class="row-t">${esc(title)}</span>
    <span class="row-meta">${esc(meta)}</span>
    <span class="row-s">${esc(sub)}</span>${extra}
  </button></li>`;
}

/** Rows for blog posts (index and the Blog landmark). */
export function renderPostRows(list = writing) {
  return list
    .map(
      (w) => `<li><a class="row" href="${esc(w.href)}"><span class="row-t">${esc(w.title)}</span><span class="row-meta">${esc(fmtMonth(w.date.slice(0, 7)))}</span>${
        w.description ? `<span class="row-s">${esc(w.description)}</span>` : ''
      }</a></li>`,
    )
    .join('');
}

/** A diamond on the timeline for a blog post. */
export function renderPostMarker(w) {
  const t = toYear(w.date);
  return `<a tabindex="-1" class="dot dot-post" href="${esc(w.href)}" style="left:${pct(t)}%" title="${esc(`Blog: ${w.title}`)}"><span class="sr">${esc(w.title)}</span></a>`;
}

export function renderIndex() {
  const work = experience
    .map((e) => row(e.id, e.org, e.role, e.fuzzy ? '2027' : `${fmtMonth(e.start).replace(' 20', ' ’')} – ${e.end ? fmtMonth(e.end).replace(' 20', ' ’') : 'now'}`))
    .join('');
  const proj = projects.map((p) => row(p.id, p.name, p.tagline, p.date.slice(0, 4))).join('');
  const posts = renderPostRows();
  return `<div class="pane pane-index" data-pane="index">
    <section aria-labelledby="h-exp"><h2 id="h-exp" class="sec">Experience</h2><ul class="rows">${work}</ul></section>
    <section aria-labelledby="h-proj"><h2 id="h-proj" class="sec">Projects</h2><ul class="rows">${proj}</ul></section>
    <section aria-labelledby="h-wri"><h2 id="h-wri" class="sec">Writing <a class="sec-link" href="/blog/">All posts${''}</a></h2><ul class="rows" id="post-rows">${posts}</ul></section>
    <section aria-labelledby="h-edu"><h2 id="h-edu" class="sec">Education</h2><ul class="rows">${row(education.id, education.org, education.role, 'Dec ’27')}</ul></section>
    <section aria-labelledby="h-con"><h2 id="h-con" class="sec">Contact</h2>${renderLinks('links links-col')}</section>
  </div>`;
}

export function renderPanel() {
  return `<aside id="panel" class="card" aria-label="Index and details">
  <div class="panel-head">
    <button class="back" type="button" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Index</button>
    <span class="panel-title">Index</span>
    <button class="close" type="button" aria-label="Close panel"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
  </div>
  <div class="panel-body">${renderIndex()}<div class="pane pane-detail" data-pane="detail" hidden></div></div>
</aside>`;
}

/** Find any item by id across all content. */
export function findItem(id) {
  const e = experience.find((x) => x.id === id);
  if (e) return { ...e, kind: 'work' };
  if (education.id === id) return { ...education, kind: 'edu' };
  const p = projects.find((x) => x.id === id);
  if (p) return { ...p, kind: 'project' };
  const pl = places.find((x) => x.id === id);
  if (pl) return { ...pl, kind: 'place' };
  return null;
}

export function renderDetail(id) {
  const it = findItem(id);
  if (!it) return '';
  let kicker = '';
  let title = '';
  let sub = '';
  if (it.kind === 'work' || it.kind === 'edu') {
    title = it.org;
    sub = it.role;
    kicker = [it.kind === 'edu' ? 'Education' : it.fuzzy ? 'Next' : it.end ? 'Experience' : 'Current', fmtRange(it.start, it.end, it.fuzzy), it.fuzzy ? '' : it.place]
      .filter(Boolean)
      .join(' · ');
  } else if (it.kind === 'project') {
    title = it.name;
    sub = it.tagline;
    kicker = `Project · ${fmtMonth(it.date)}`;
  } else {
    title = it.name;
    sub = it.tagline;
    kicker = it.id === 'graduation' ? 'Next · Dec 2027' : it.id === 'blog' ? 'Writing' : 'Contact';
  }
  const points = (it.points || []).length ? `<ul class="pts">${it.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  const stack = (it.stack || []).length ? `<ul class="chips" aria-label="Stack">${it.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
  let links = it.links || [];
  let extra = '';
  if (it.id === 'blog') {
    extra = `<ul class="rows rows-tight">${renderPostRows()}</ul>`;
  }
  const btns = links.length
    ? `<div class="btns">${links.map((l) => `<a class="btn" href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.label)}${ext(l.href) ? arrow : ''}</a>`).join('')}</div>`
    : '';
  const when = it.start || it.date;
  const built = it.kind !== 'project' || !!it.model;
  const travel = when && built && it.id !== 'contact' && it.id !== 'waterloo' ? `<button class="travel" type="button" data-travel="${it.id}"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.6V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>Watch it being built</button>` : '';
  return `<article class="detail" data-id="${it.id}">
    <p class="d-kicker">${esc(kicker)}</p>
    <h2 class="d-title" tabindex="-1">${esc(title)}</h2>
    <p class="d-sub">${esc(sub)}</p>
    ${it.summary ? `<p class="d-sum">${esc(it.summary)}</p>` : ''}
    ${points}${extra}${stack}${btns}${travel}
  </article>`;
}

const pct = (t) => (((t - T0) / (T1 - T0)) * 100).toFixed(3);

export function renderTimeline() {
  const years = [];
  for (let y = 2023; y <= 2027; y++) years.push(`<span class="yr" style="left:${pct(y)}%">${y}</span>`);
  // work bars in two rows, greedily packed
  const rows = [[], []];
  const bars = [...experience]
    .reverse()
    .map((e) => {
      const from = toYear(e.start);
      const to = e.end ? toYear(e.end) + 1 / 12 : NOW;
      let r = 0;
      while (rows[r] && rows[r].some(([a, b]) => from < b - 0.01 && to > a + 0.01)) r++;
      (rows[r] = rows[r] || []).push([from, to]);
      const col = ACCENT[e.id] || '#555';
      return `<button tabindex="-1" class="bar${e.fuzzy ? ' bar-future' : ''}${!e.end ? ' bar-now' : ''}" type="button" data-select="${e.id}" data-travel-to="${from}" style="left:${pct(from)}%;width:${(pct(to) - pct(from)).toFixed(3)}%;--c:${col};--fg:${ACCENT_FG[e.id] || '#fff'};--row:${r}" title="${esc(`${e.org} · ${e.role} · ${fmtRange(e.start, e.end, e.fuzzy)}`)}"><span>${esc(SHORT[e.id] || e.org)}</span></button>`;
    })
    .join('');
  // project ticks, packed into two rows so close dates do not overlap (main.js repacks them by pixels)
  const lanes = [];
  const dots = [...projects]
    .sort((a, b) => toYear(a.date) - toYear(b.date))
    .map((p) => {
      const t = toYear(p.date) + 0.04;
      const x = Number(pct(t));
      let j = 0;
      while (lanes[j] !== undefined && x - lanes[j] < 1.25 && j < 1) j++;
      lanes[j] = x;
      return `<button tabindex="-1" class="dot" type="button" data-select="${p.id}" data-travel-to="${t}" style="left:${pct(t)}%;--j:${j}" title="${esc(`${p.name} · ${fmtMonth(p.date)}`)}"><span class="sr">${esc(p.name)}</span></button>`;
    })
    .join('');
  const post = writing.map(renderPostMarker).join('');
  return `<footer id="timeline" class="card" aria-label="Timeline">
  <button class="play" type="button" aria-label="Play the time-lapse"><svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L13 8z" fill="currentColor"/></svg><svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" fill="currentColor"/></svg></button>
  <div class="track">
    <div class="future" style="left:${pct(NOW)}%"></div>
    <div class="years" aria-hidden="true">${years.join('')}</div>
    <div class="lane lane-school"><span class="school" style="left:${pct(T0)}%;width:${(pct(toYear('2027-12')) - pct(T0)).toFixed(3)}%"></span><span class="cap" style="left:${pct(toYear('2027-12'))}%" title="Graduation · Dec 2027"></span><span class="lane-label">Waterloo</span></div>
    <div class="lane lane-work">${bars}</div>
    <div class="lane lane-proj">${dots}${post}</div>
    <div class="nowmark" style="left:${pct(NOW)}%"><span>now</span></div>
    <div class="head" role="slider" tabindex="0" aria-label="Timeline date" aria-valuemin="${T0}" aria-valuemax="${T1}" aria-valuenow="${NOW}" aria-valuetext="Dec 2026" style="left:${pct(NOW)}%"><span class="bubble" aria-hidden="true">Dec 2026</span></div>
  </div>
  <div class="tools">
    <div class="seg" role="group" aria-label="Time of day">
      <button type="button" data-tod="day" title="Day" aria-label="Day"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="currentColor"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button>
      <button type="button" data-tod="dusk" title="Golden hour" aria-label="Golden hour"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 10.5a4.5 4.5 0 0 1 9 0z" fill="currentColor"/><path d="M1.5 12.5h13M8 2.5v2M3.2 5.2l1.2 1.2M12.8 5.2l-1.2 1.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button>
      <button type="button" data-tod="night" title="Night" aria-label="Night"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.8 10.2A5.6 5.6 0 0 1 5.8 3.2a5.6 5.6 0 1 0 7 7z" fill="currentColor"/></svg></button>
    </div>
    <button class="tool" type="button" data-act="overview" title="Overview" aria-label="Show the whole city"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <button class="tool" type="button" data-act="labels" aria-pressed="true" title="Labels" aria-label="Toggle labels"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h7l3.5 3.5-3.5 3.5h-7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg></button>
    <button class="tool tool-index" type="button" data-act="index" title="Index" aria-label="Open the index" aria-controls="panel" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M3 8h10M3 12h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
  </div>
</footer>`;
}

export function renderCaption() {
  return `<div id="caption"><span class="cap-date" aria-hidden="true">Dec 2026</span><span class="cap-text"></span><button class="skip-intro" type="button" hidden>Skip to now</button></div>
<div id="cap-live" class="sr" role="status"></div>
<div id="osd" aria-hidden="true"></div>`;
}

/** The whole interactive shell (identity, panel, caption, timeline). */
export function renderApp() {
  return renderIdentity() + renderPanel() + renderCaption() + renderTimeline();
}

/** A complete, readable text version of the site (no JS / no WebGL / crawlers). */
export function renderStatic() {
  const exp = experience
    .map(
      (e) => `<article><h3>${esc(e.org)} <span>— ${esc(e.role)}</span></h3><p class="s-meta">${esc(fmtRange(e.start, e.end, e.fuzzy))}${e.fuzzy ? '' : ` · ${esc(e.place)}`}</p><p>${esc(e.summary)}</p>${
        (e.points || []).length ? `<ul>${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''
      }</article>`,
    )
    .join('');
  const proj = projects
    .map(
      (p) => `<article><h3>${esc(p.name)} <span>— ${esc(p.tagline)}</span></h3><p class="s-meta">${esc(fmtMonth(p.date))}${(p.stack || []).length ? ` · ${esc(p.stack.join(', '))}` : ''}</p><p>${esc(p.summary)}</p>${
        (p.points || []).length ? `<ul>${p.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''
      }${(p.links || []).length ? `<p class="s-links">${p.links.map((l) => `<a href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.label)}</a>`).join(' · ')}</p>` : ''}</article>`,
    )
    .join('');
  const posts = writing.map((w) => `<li><a href="${esc(w.href)}">${esc(w.title)}</a> <span class="s-meta">${esc(fmtMonth(w.date.slice(0, 7)))}</span> — ${esc(w.description)}</li>`).join('');
  return `<div class="s-wrap">
  <header><h1>${esc(profile.name)}</h1><p class="s-lead">${esc(profile.headline)}</p><p>${esc(profile.now)} ${esc(profile.interests)}</p>${renderLinks('s-nav')}</header>
  <section><h2>Experience</h2>${exp}</section>
  <section><h2>Education</h2><article><h3>${esc(education.org)} <span>— ${esc(education.role)}</span></h3><p class="s-meta">Expected December 2027 · Waterloo</p></article></section>
  <section><h2>Projects</h2>${proj}</section>
  <section><h2>Writing</h2><ul>${posts}</ul><p><a href="/blog/">All posts</a></p></section>
  <footer><p><a class="s-back" href="#">Back to the 3D city</a></p><p class="s-meta">This page is also a 3D city that grows as you scrub through the timeline. It needs JavaScript and WebGL.</p></footer>
</div>`;
}
