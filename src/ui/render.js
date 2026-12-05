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
} from '../content.js';

export const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ext = (href) => /^https?:/.test(href);
const linkAttrs = (href) => (ext(href) ? ' target="_blank" rel="noopener"' : '');
const arrow = '<svg class="ar" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2h5v5M8 2 2.5 7.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Accent colour per landmark, matching each landmark's accent.
export const ACCENT = {
  waterloo: '#e2b23a',
  jenna: '#6a4cb8',
  shopify: '#7fae3e',
  prime: 'var(--prime-accent)',
  stripe: '#635bff',
  robinhood: '#b5e000',
};
// Text colour on each bar (white unless listed), chosen for at least 4.5:1 contrast.

export function renderLinks(cls = 'links') {
  return `<nav class="${cls}" aria-label="Links">${profile.links
    .map((l) => `<a href="${esc(l.href)}"${linkAttrs(l.href)} data-link="${l.id}">${esc(l.label)}${ext(l.href) ? arrow : ''}</a>`)
    .join('')}</nav>`;
}

export function renderTopbar() {
  return `<header id="topbar">
  <h1 class="sr">${esc(profile.name)}</h1>
  ${renderLinks('topnav')}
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
  return `<article class="detail" data-id="${it.id}">
    <p class="d-kicker">${esc(kicker)}</p>
    <h2 class="d-title" tabindex="-1">${esc(title)}</h2>
    <p class="d-sub">${esc(sub)}</p>
    ${it.summary ? `<p class="d-sum">${esc(it.summary)}</p>` : ''}
    ${points}${extra}${stack}${btns}
  </article>`;
}

/** The start card over the city: one big Play, and the controls. */
export function renderPlayGame() {
  return `<div id="start-card">
  <button id="play-game" type="button" aria-label="Play"><span class="pg-ico" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 3.2v9.6L13 8z" fill="currentColor"/></svg></span><span class="pg-main">Play</span></button>
  <p class="sc-keys sc-desk" aria-hidden="true"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move <span>·</span> <kbd>Shift</kbd> surge <span>·</span> <kbd>Space</kbd> jump <span>·</span> <kbd>E</kbd> interact</p>
  <p class="sc-keys sc-touch" aria-hidden="true">Left thumb moves · right thumb looks</p>
</div>`;
}

/** The whole interactive shell (top bar, start card, panel). */
export function renderApp() {
  return renderTopbar() + renderPlayGame() + renderPanel();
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
  <footer><p><a class="s-back" href="#">Back to the 3D city</a></p><p class="s-meta">This page is also a 3D open-world city you can explore as a game. It needs JavaScript and WebGL.</p></footer>
</div>`;
}
