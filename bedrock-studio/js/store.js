// On-device storage. IndexedDB when the browser allows it, otherwise memory only (the page then says so and
// the backup button is the way to keep work). Sound files live in their own store so undo stays light.
const DB = "bedrock-studio", VER = 1;
let db = null, mem = null;

function open() {
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB, VER); } catch (e) { resolve(null); return; }
    const t = setTimeout(() => resolve(null), 4000);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of ["projects", "sounds", "settings"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    req.onsuccess = () => { clearTimeout(t); resolve(req.result); };
    req.onerror = () => { clearTimeout(t); resolve(null); };
    req.onblocked = () => { clearTimeout(t); resolve(null); };
  });
}

export async function init() {
  db = await open();
  if (!db) mem = { projects: new Map(), sounds: new Map(), settings: new Map() };
  return !!db;
}
export const persistent = () => !!db;

function tx(store, mode, fn) {
  if (!db) return Promise.resolve(fn(null));
  return new Promise((resolve, reject) => {
    let out;
    try {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      out = fn(s);
      t.oncomplete = () => resolve(out && out.result !== undefined && out instanceof IDBRequest ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    } catch (e) { reject(e); }
  });
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function put(store, key, value) {
  if (!db) { mem[store].set(key, value); return; }
  await tx(store, "readwrite", (s) => s.put(value, key));
}
export async function get(store, key) {
  if (!db) return mem[store].get(key);
  const t = db.transaction(store, "readonly");
  return reqP(t.objectStore(store).get(key));
}
export async function del(store, key) {
  if (!db) { mem[store].delete(key); return; }
  await tx(store, "readwrite", (s) => s.delete(key));
}
export async function all(store) {
  if (!db) return [...mem[store].values()];
  const t = db.transaction(store, "readonly");
  return reqP(t.objectStore(store).getAll());
}

// ------------------------------------------------------------------ projects
export async function listProjects() {
  const ps = await all("projects");
  return ps.filter((p) => p && p.id).sort((a, b) => b.modified - a.modified);
}
export const saveProject = (p) => put("projects", p.id, p);
export const loadProject = (id) => get("projects", id);
export async function deleteProject(p) {
  for (const sid of Object.keys(p.sounds || {})) await del("sounds", sid);
  await del("projects", p.id);
}
export const putSound = (sid, bytes) => put("sounds", sid, bytes);
export const getSound = (sid) => get("sounds", sid);
export const delSound = (sid) => del("sounds", sid);
export const getSetting = (k) => get("settings", k);
export const setSetting = (k, v) => put("settings", k, v);
