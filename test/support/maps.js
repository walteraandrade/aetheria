import { readFile } from 'node:fs/promises';

// The session loads maps over fetch; tests serve the exported files from disk.
export const stubFetch = () => {
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => JSON.parse(await readFile(new URL(`../../public${url}`, import.meta.url), 'utf8')),
  });
};
