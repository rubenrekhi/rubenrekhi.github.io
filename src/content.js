// Everything the site says lives here: the 3D city, the game's missions, the panels and the
// static (no-JS / search engine) version are all generated from this file.
//
// Dates are 'YYYY-MM' strings, shown as written (nothing on the site depends on today's date).
// `model` names a file in src/world/models/. To add a job or project: add an entry below and
// (optionally) a model; the index and the text version pick it up automatically.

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
    fuzzy: true, // exact term not public: shown as "2027", still a construction site in the city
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

/** Skills, drawn from the experience and projects above; punched out of townsfolk in the game. */
export const skills = [
  'Python', 'TypeScript', 'JavaScript', 'Three.js', 'React', 'FastAPI', 'SwiftUI', 'Blender', 'bpy',
  'Reinforcement learning', 'RL environments', 'Agentic judges', 'Multi-agent systems', 'Claude', 'Redis', 'ARQ',
  'Langfuse', 'SSE', 'Vercel Sandbox', 'Prime sandboxes', 'Plaid', 'Alpaca', 'Evals', 'Benchmarks',
];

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

// ---------------------------------------------------------------------------------------------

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

/**
 * Everything that becomes a landmark in the city, in one list.
 * kind: 'work' | 'edu' | 'project' | 'place'
 */
export function landmarks() {
  const out = [];
  out.push({ ...education, kind: 'edu', title: education.org, subtitle: education.role });
  for (const e of experience) out.push({ ...e, kind: 'work', title: e.org, subtitle: e.role });
  for (const p of projects) {
    if (!p.model) continue;
    out.push({ ...p, kind: 'project', title: p.name, subtitle: p.tagline });
  }
  for (const p of places) out.push({ ...p, kind: 'place', title: p.name, subtitle: p.tagline });
  return out;
}
