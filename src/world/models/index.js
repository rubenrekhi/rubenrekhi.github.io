// Every file in this folder (except index.js and palette.js) is a model: it exports build(b).
// The file name is the model id. Adding a model needs no change here.
const mods = import.meta.glob(['./*.js', '!./index.js', '!./palette.js'], { eager: true });

export const MODELS = {};
for (const [path, mod] of Object.entries(mods)) {
  const id = path.slice(2, -3);
  if (typeof mod.build === 'function') MODELS[id] = mod;
}
