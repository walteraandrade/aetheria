const KEY = 'aetheria.settings';

export const LANGUAGES = ['en', 'pt-br'];

export const detectLocale = (languages) =>
  (languages?.[0]?.toLowerCase().startsWith('pt') ? 'pt-br' : 'en');

const DEFAULTS = {
  master: 0.8, music: 0.7, sfx: 0.9,
  shake: true, flashes: true, seeLeap: false, fullscreen: true,
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

const normalize = (raw, languages) => ({
  ...Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => {
    const value = raw?.[key];
    if (typeof value !== typeof fallback || Number.isNaN(value)) return [key, fallback];
    return [key, typeof value === 'number' ? clamp01(value) : value];
  })),
  language: LANGUAGES.includes(raw?.language) ? raw.language : detectLocale(languages),
});

export const loadSettings = (storage, languages) => {
  try {
    return normalize(JSON.parse(storage.getItem(KEY)), languages);
  } catch {
    return normalize(null, languages);
  }
};

export const saveSettings = (storage, settings) => {
  try {
    storage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full disk: the session still plays with what it has.
  }
};

export const stepSetting = (settings, key, dir) => {
  const value = settings[key];
  if (key === 'language') {
    const next = (LANGUAGES.indexOf(value) + dir + LANGUAGES.length) % LANGUAGES.length;
    return { ...settings, language: LANGUAGES[next] };
  }
  if (typeof value === 'boolean') return { ...settings, [key]: !value };
  return { ...settings, [key]: clamp01(Math.round((value + dir * 0.1) * 10) / 10) };
};
