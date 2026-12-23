const path = require('node:path');

// Maps an app:// URL to a file under `root`, or null for anything that is not
// one. Encoded separators survive URL normalisation, so containment is checked
// on the decoded, resolved path.
const resolveAsset = (root, url) => {
  try {
    const { protocol, host, pathname } = new URL(url);
    if (protocol !== 'app:' || host !== 'game') return null;
    const decoded = decodeURIComponent(pathname);
    if (decoded.includes('\0')) return null;
    const file = path.resolve(root, '.' + (decoded === '/' ? '/index.html' : decoded));
    return file.startsWith(path.resolve(root) + path.sep) ? file : null;
  } catch {
    return null;
  }
};

module.exports = { resolveAsset };
