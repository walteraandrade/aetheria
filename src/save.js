// Wraps the session's JSON for localStorage. The session owns what is inside
// `data`; the shell only adds the lifted zones, which drive the music layers
// across maps that have not been loaded again yet.
const KEY = 'aetheria.save';
const VERSION = 1;

export const createSave = (storage) => ({
  load: () => {
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      if (saved?.v !== VERSION || !saved.data || saved.data.completed) return null;
      return { data: saved.data, lifted: Array.isArray(saved.lifted) ? saved.lifted : [] };
    } catch {
      return null;
    }
  },
  write: (data, lifted) => {
    try {
      storage.setItem(KEY, JSON.stringify({ v: VERSION, data, lifted: [...lifted] }));
    } catch (err) {
      console.warn('save: could not write', err);
    }
  },
  clear: () => {
    try {
      storage.removeItem(KEY);
    } catch (err) {
      console.warn('save: could not clear', err);
    }
  },
});
