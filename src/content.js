// Everything the site says lives here: the 3D city, the panels, the timeline and the static
// (no-JS / search engine) version are all generated from this file.
//
// Dates are 'YYYY-MM' strings. `model` names a file in src/world/models/.
// To add a job or project: add an entry below and (optionally) a model; the road, timeline and
// index pick it up automatically. Update `asOf` when you update the content.

export const asOf = '2026-12';

export const profile = {
  name: 'Ruben Rekhi',
  headline: 'I build agents, the harnesses they run in, and the environments that train them.',
  now: 'ML Research Resident at Prime Intellect. Computer Science at Waterloo (Dec 2027). Interning at Stripe and Robinhood in 2027.',
  interests: 'Interested in agent infra and RL.',
  links: [
    { id: 'blog', label: 'Blog', href: '/blog/' },
    { id: 'x', label: 'X', href: 'https://x.com/RubenRekhi' },
    { id: 'github', label: 'GitHub', href: 'https://github.com/rubenrekhi' },
    { id: 'hf', label: 'Hugging Face', href: 'https://huggingface.co/rubenrekhi' },
    { id: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/rubenrekhi' },
    { id: 'email', label: 'Email', href: 'mailto:r2rekhi@uwaterloo.ca' },
    { id: 'resume', label: 'Résumé', href: 'https://www.overleaf.com/read/zdrntybwcbkn#497aa8' },
  ],
};

const gh = (repo) => ({ label: 'GitHub', href: `https://github.com/rubenrekhi/${repo}` });

/** Jobs and school. */
export const experience = [
  {
    id: 'robinhood',
    model: 'robinhood',
    org: 'Robinhood',
    role: 'Incoming Intern',
    start: '2027-01',
    end: '2027-12',
    fuzzy: true, // exact term not public: drawn as "sometime in 2027"
    place: '2027',
    summary: 'Joining Robinhood for an internship in 2027. The crane is already on site.',
    points: [],
  },
  {
    id: 'stripe',
    model: 'stripe',
    org: 'Stripe',
    role: 'Incoming Intern',
    start: '2027-01',
    end: '2027-12',
    fuzzy: true,
    place: '2027',
    summary: 'Joining Stripe for an internship in 2027. Foundations poured, blueprints drawn.',
    points: [],
  },
  {
    id: 'prime',
    model: 'prime',
    org: 'Prime Intellect',
    role: 'ML Research Resident',
    start: '2026-09',
    end: null,
    place: 'San Francisco (remote)',
    summary: 'Building RL environments for 3D scene generation, focused on turning physical coherence into a computable reward signal.',
    points: [
      'Part of the RL Research Residency: learning what it takes to evaluate and improve models.',
      'First environment: Studio3D, where models write Blender code to build entire 3D scenes and an agentic judge walks through them.',
    ],
    links: [{ label: 'Read the write-up', href: '/blog/studio3d-bench/' }],
  },
  {
    id: 'shopify',
    model: 'shopify',
    org: 'Shopify',
    role: 'Applied ML Engineer Intern',
    start: '2026-05',
    end: '2026-08',
    place: 'Toronto',
    summary: 'Applied ML on Shopify’s storefront agent.',
    points: [
      'Cut the prompt-change regression rate by 61% (18% → 7%) with a deterministic, live-call LLM testing harness.',
      'Built a persona optimisation pipeline that turns merchant preferences into training data and evolves the persona prompt with GEPA: 90% agreement with merchant preferences, 58% fewer manual persona edits.',
      'Dropped buyer frustration signals 73% by adding human handoff, so buyers can reach a rep from inside the agent chat.',
      'Designed a data pipeline that brings first-party and web-sourced ratings and reviews to the storefront agent.',
    ],
  },
  {
    id: 'jenna',
    model: 'jenna',
    org: 'Jenna AI',
    role: 'Founding Engineer',
    start: '2025-06',
    end: '2026-04',
    place: 'Toronto',
    summary: 'AI personal finance: an AI financial advisor and the real-time backend under it.',
    points: [
      'Launched an AI financial advisor serving insights to 1,100+ monthly users, lifting average weekly sessions 150%.',
      'Cut event-to-screen latency from 2.4 s to 180 ms and backend load 30% by replacing polling with WebSockets over Redis pub/sub.',
      'Trimmed p95 latency 60% by moving LLM calls off Django/WSGI onto async FastAPI workers and indexing hot query paths.',
      'Captured 99% of transaction data with cursor-based Plaid sync on verified webhooks, access tokens encrypted at rest.',
      'Built authentication on Auth0, mapping JWT claims into PostgreSQL row-level security to isolate each user’s data.',
    ],
  },
  {
    id: 'squirll',
    model: 'squirll',
    org: 'Squirll Digital',
    role: 'Software Engineer Intern',
    start: '2025-01',
    end: '2025-06',
    place: 'Toronto',
    summary: 'A receipt-management app, end to end.',
    points: [
      'Built the app on a Django REST API, a React Native front end and PostgreSQL.',
      'Deployed it to 100+ beta users on Azure App Service, shipping 15+ production deploys a week through GitHub Actions and Azure DevOps.',
      'Built a receipt parsing pipeline (an LLM for e-receipts, Azure Document Intelligence for photos) at 98% field-level accuracy.',
    ],
    links: [{ label: 'Related: AI expense management', href: 'https://github.com/rubenrekhi/ai-expense-management' }],
  },
  {
    id: 'enova',
    model: 'enova',
    org: 'Enova Power',
    role: 'Software Engineer Intern',
    start: '2024-01',
    end: '2024-04',
    place: 'Waterloo',
    summary: 'Internal tools at an electric utility.',
    points: [
      'Saved 45 minutes a day of manual triage with an OCI Function that standardises incoming support tickets using GPT-3.',
      'Delivered a React and Flask app for exploring Oracle batch processes: job hierarchies and per-run telemetry.',
      'Built Power BI dashboards over Oracle data, replacing recurring ad-hoc SQL requests with self-serve reporting.',
    ],
  },
  {
    id: 'sterimax',
    model: 'sterimax',
    org: 'Sterimax',
    role: 'Software Engineer Intern',
    start: '2023-05',
    end: '2023-08',
    place: 'Oakville',
    summary: 'First internship, at a pharmaceutical company.',
    points: [
      'Brought IT support in-house with a Next.js and MySQL help desk on Azure that absorbed 1,500+ tickets.',
      'Cut time to approval 50% with an internal app that routes multi-stage pharma approvals to owners, with automated reminders.',
      'Drove an 8× throughput gain in lead qualification by automating deduplication and filtering of raw trade data with pandas.',
    ],
  },
];

export const education = {
  id: 'waterloo',
  model: 'waterloo',
  org: 'University of Waterloo',
  role: 'Bachelor of Computer Science (Honours)',
  start: '2022-09',
  end: '2027-12',
  place: 'Waterloo',
  summary: 'Honours Computer Science. Graduating December 2027.',
  points: [],
};

/** Projects, newest first. */
export const projects = [
  {
    id: 'studio3d',
    model: 'studio3d',
    name: 'Studio3D Bench',
    tagline: 'An RL environment for building whole 3D scenes',
    date: '2026-11',
    stack: ['RL', 'Blender', 'Agentic judge', 'Prime sandboxes'],
    summary: 'Models write Blender code to build an entire scene — a living room, a city block, a race track — and get rewarded when the place actually makes sense.',
    points: [
      'Reward = geometric plausibility (support, overlap, mesh hygiene) × an agentic judge that walks through the scene as a 1.8 m person.',
      'Benchmarked 7 models on 30 tasks. Frontier models are near-perfect on rooms but slip on districts; whether you can walk through the scene is their weakest grade.',
      'Every scene is public: walk through them in the viewer, or download the rollouts.',
    ],
    links: [
      { label: 'Write-up', href: '/blog/studio3d-bench/' },
      { label: 'Scene viewer', href: 'https://huggingface.co/spaces/rubenrekhi/studio3d-viewer' },
      { label: 'Dataset', href: 'https://huggingface.co/datasets/rubenrekhi/studio3d-bench' },
    ],
  },
  {
    id: 'funnel',
    model: 'funnel',
    name: 'Requirement Funnel',
    tagline: 'Procurement files in, a cited requirement register out',
    date: '2026-09',
    stack: ['Python', 'Claude', 'Classifiers', 'uv'],
    summary: 'Turns a folder of mixed procurement documents into one deduplicated checklist of what the customer is asking for — every entry cites the document, the line or cell, and the exact words.',
    points: [
      'Eight filters: intake, convert, layout, triage, extract, tag, merge, register. Nothing is dropped silently; every drop lands in a ledger.',
      'Code owns everything that must be identical on every run, a calibrated classifier answers the closed-set questions, and the LLM only reads and writes text — its quotes are verified by code.',
    ],
    links: [gh('procutrement')],
  },
  {
    id: 'swedata',
    model: 'swedata',
    name: 'swedata',
    tagline: 'Interview screenshots → a searchable guide',
    date: '2026-09',
    stack: ['Python', 'Vision models', 'OpenRouter'],
    summary: 'Turns hundreds of SWE interview-process screenshots into a searchable guide organised by company.',
    points: [
      'A vision model transcribes each slide and extracts company, level, stages, questions, outcome and compensation; multi-slide write-ups are stitched into one record.',
      'Outputs a self-contained search page, a Google-Docs-ready guide, CSV and JSON.',
    ],
    links: [gh('swedata')],
  },
  {
    id: 'studio',
    model: 'studio',
    name: 'AI 3D Design Studio',
    tagline: 'Cursor for 3D',
    date: '2026-08',
    stack: ['Multi-agent', 'bpy', 'Vercel Sandbox', 'Three.js', 'SSE'],
    summary: 'A person and an agent build 3D assets and environments together. You describe a change; the agent writes Python, runs Blender and looks at its own renders, and the scene updates live.',
    points: [
      'The agent writes bpy, runs Blender in a Vercel microVM, and streams a playable GLB back over SSE.',
      'Custom agent harness: role-scoped subagents, image stubbing, and a build guard against committing broken scenes. Versions live in a SHA-256 blob store.',
      'Building it is how I found the failure mode that became Studio3D: the objects were fine, the places didn’t make sense.',
    ],
    links: [gh('ai-3d-design-studio')],
  },
  {
    id: 'zeus',
    model: 'zeus',
    name: 'Zeus',
    tagline: 'An open-source agent harness',
    date: '2026-08',
    stack: ['Python', 'Agents'],
    summary: 'A task-agnostic, extensible agent harness for building real products.',
    points: [],
    links: [gh('zeus')],
  },
  {
    id: 'sevino',
    model: 'sevino',
    name: 'Sevino',
    tagline: 'An AI-native stock brokerage · CTO',
    date: '2026-07',
    stack: ['FastAPI', 'Claude', 'Redis + ARQ', 'Langfuse', 'SwiftUI', 'Alpaca', 'Plaid'],
    summary: 'Research and trade US equities in plain English, get AI analysis of your trades and portfolio, all from a mobile-first app.',
    points: [
      'Live brokerage rails through Alpaca, bank links through Plaid, a FastAPI backend and a SwiftUI iOS app.',
      'Custom agent harness with a streaming tool-call loop, parallel dispatch and volatility-ordered prompt caching.',
      'A human-in-the-loop gate: the model can’t move money without an explicit tap from the user.',
    ],
    links: [{ label: 'sevino.ai', href: 'https://sevino.ai' }, gh('AI-native-brokerage')],
  },
  {
    id: 'emos',
    model: 'emos',
    name: 'AI OS for Engineering Managers',
    tagline: 'What shipped, what’s blocked, what’s at risk',
    date: '2026-07',
    stack: ['Next.js', 'TypeScript', 'MCP', 'GitHub · Linear · Slack'],
    summary: 'Aggregates signals from GitHub, Linear and Slack so engineering leaders can see what shipped, what’s blocked and where risk is forming.',
    points: ['A real-time delivery dashboard, AI chat across your engineering tools, automated blocker detection and reports.'],
    links: [gh('AI-OS-For-Engineering-Managers')],
  },
  {
    id: 'hris',
    model: 'hris',
    name: 'HRIS',
    tagline: 'A lightweight HR information system',
    date: '2025-11',
    stack: ['Python'],
    summary: 'Core employee management: org chart visualisation, employee data editing and exports.',
    points: [],
    links: [gh('hris-system')],
  },
  {
    id: 'cvlution',
    name: 'CVlution',
    tagline: 'Résumé bullets in the XYZ format',
    date: '2024-02',
    stack: ['JavaScript', 'LLMs'],
    summary: 'An AI assistant that turns what you did into well-structured résumé bullets using the XYZ method.',
    points: [],
    links: [gh('CVlution-io')],
  },
  {
    id: 'jobbot',
    model: 'jobbot',
    name: 'Job Application Bot',
    tagline: 'Applies so you don’t have to',
    date: '2024-02',
    stack: ['Python', 'Automation'],
    summary: 'A bot that walked through my suggested job applications on Simplify and applied to them automatically.',
    points: [],
    links: [gh('Job-Application-Bot')],
  },
  {
    id: 'chess',
    model: 'chess',
    name: 'Chess',
    tagline: 'C++, command line and GUI',
    date: '2024-01',
    stack: ['C++'],
    summary: 'A chess game in C++ with both a command-line and a graphical front end.',
    points: [],
    links: [gh('ChessGame')],
  },
  {
    id: 'hashtable',
    model: 'hashtable',
    name: 'Generic Hashtable',
    tagline: 'Any type, in C',
    date: '2023-09',
    stack: ['C'],
    summary: 'A hashtable module in C that stores any type of data, with client-supplied connector functions for the generic operations.',
    points: [],
    links: [gh('Generic-Hashtable-Module')],
  },
  {
    id: 'poems',
    model: 'poems',
    name: 'AI Poem Generation',
    tagline: 'My first AI project',
    date: '2023-09',
    stack: ['Python'],
    summary: 'Trains a small model to your spec, then writes Shakespeare-style poems at the length and temperature you ask for.',
    points: [],
    links: [gh('AI-Poem-Generation')],
  },
];

export const writing = [
  {
    id: 'post-studio3d',
    title: 'Studio3D Bench',
    date: '2026-12-02',
    href: '/blog/studio3d-bench/',
    description: 'Models write code to build entire 3D scenes. I benchmarked 7 models, and you can walk through every scene yourself.',
  },
];

/** The blog kiosk and the contact tower are places in the city too. */
export const places = [
  {
    id: 'blog',
    model: 'blog',
    name: 'Blog',
    tagline: 'Writing on agent infra and RL',
    date: '2026-12',
    summary: 'Notes from building agents and RL environments.',
    links: [{ label: 'Read the blog', href: '/blog/' }],
  },
  {
    id: 'contact',
    model: 'contact',
    name: 'Get in touch',
    tagline: 'The fastest way to reach me',
    date: null,
    summary: 'Message me on X or send an email.',
    links: profile.links.filter((l) => l.id !== 'blog'),
  },
  {
    id: 'graduation',
    model: 'graduation',
    name: 'Graduation',
    tagline: 'University of Waterloo · expected Dec 2027',
    date: '2027-12',
    summary: 'Bachelor of Computer Science (Honours), expected December 2027.',
    links: [],
  },
];

/** Caption track shown while the timeline plays: what was happening at each point. */
export const captions = [
  { at: '2023-01', text: 'Studying computer science at the University of Waterloo.' },
  { at: '2023-05', text: 'First internship: Sterimax, a pharmaceutical company in Oakville. An in-house help desk that absorbed 1,500+ tickets.' },
  { at: '2023-09', text: 'First AI project: a model that writes Shakespeare-style poems. Also a generic hashtable in C.' },
  { at: '2024-01', text: 'Enova Power, an electric utility in Waterloo. GPT-3 ticket triage that saved 45 minutes a day. Chess in C++ on the side.' },
  { at: '2024-02', text: 'A bot that applies to jobs for me, and CVlution, which writes the résumé bullets.' },
  { at: '2025-01', text: 'Squirll Digital, Toronto. A receipt app on Azure with a parsing pipeline at 98% field accuracy.' },
  { at: '2025-06', text: 'Founding engineer at Jenna AI. An AI financial advisor for 1,100+ monthly users; event-to-screen latency from 2.4 s to 180 ms.' },
  { at: '2025-11', text: 'An HRIS with org-chart visualisation, on the side.' },
  { at: '2026-05', text: 'Shopify, applied ML on the storefront agent. A deterministic LLM test harness cut prompt-change regressions by 61%.' },
  { at: '2026-07', text: 'Sevino, an AI-native brokerage where you trade in plain English (I’m CTO). And an AI OS for engineering managers.' },
  { at: '2026-08', text: 'Zeus, an open-source agent harness. And a Cursor for 3D: an agent that writes Blender code and streams back a playable scene.' },
  { at: '2026-09', text: 'ML Research Resident at Prime Intellect, building RL environments for 3D scene generation. A requirement funnel and swedata on the side.' },
  { at: '2026-11', text: 'Studio3D Bench: 7 models, 30 tasks. Every scene is public, and you can walk through it yourself.' },
  { at: '2026-12', text: 'Started a blog. You are here: RL research at Prime Intellect, final year at Waterloo.' },
  { at: '2027-01', text: 'Next: internships at Stripe and Robinhood. Construction has started.' },
  { at: '2027-10', text: 'Graduating from Waterloo, December 2027.' },
];

// ---------------------------------------------------------------------------------------------

/** 'YYYY-MM' (or 'YYYY-MM-DD') → decimal year at the start of that month/day. */
export function toYear(s) {
  if (!s) return null;
  const [y, m = '1', d = '1'] = s.split('-');
  return Number(y) + (Number(m) - 1) / 12 + (Number(d) - 1) / 365;
}

export const NOW = toYear(asOf) + 3 / 365; // early December 2026
export const T0 = 2023.0;
export const T1 = 2028.0;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtMonth(s) {
  if (!s) return 'Now';
  const [y, m] = s.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}
export function fmtRange(start, end, fuzzy) {
  if (fuzzy) return start.slice(0, 4);
  return `${fmtMonth(start)} – ${end ? fmtMonth(end) : 'Now'}`;
}
export function yearToLabel(t) {
  const y = Math.floor(t + 1e-6);
  const m = Math.min(11, Math.floor((t - y) * 12 + 1e-6));
  return `${MONTHS[m]} ${y}`;
}

/**
 * Everything that becomes a landmark in the city, in one list with its date range.
 * kind: 'work' | 'edu' | 'project' | 'place'
 */
export function landmarks() {
  const out = [];
  out.push({ ...education, kind: 'edu', title: education.org, subtitle: education.role, from: toYear(education.start), to: toYear(education.end), appear: T0 });
  for (const e of experience) {
    const from = toYear(e.start);
    out.push({
      ...e,
      kind: 'work',
      title: e.org,
      subtitle: e.role,
      from,
      to: e.end ? toYear(e.end) + 1 / 12 : NOW,
      future: from > NOW,
      appear: from > NOW ? NOW - 0.02 : from,
    });
  }
  for (const p of projects) {
    if (!p.model) continue;
    out.push({ ...p, kind: 'project', title: p.name, subtitle: p.tagline, from: toYear(p.date), to: toYear(p.date), appear: toYear(p.date) });
  }
  for (const p of places) {
    const from = p.date ? toYear(p.date) : NOW - 0.02;
    out.push({
      ...p,
      kind: 'place',
      title: p.name,
      subtitle: p.tagline,
      from,
      to: from,
      future: from > NOW,
      appear: p.id === 'contact' ? T0 : from > NOW ? NOW - 0.02 : from,
    });
  }
  return out;
}
