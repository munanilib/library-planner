// Finds the release description that was typed on GitHub ("Describe this release") for a given version.
function githubReleaseApiUrl(feedUrl, version) {
  let u; try { u = new URL(feedUrl); } catch { return null; }
  if (u.hostname !== 'github.com') return null;
  const m = u.pathname.match(/^\/([^/]+)\/([^/]+)\/releases\//);
  return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/releases/tags/v${encodeURIComponent(String(version).replace(/^v/, ''))}` : null;
}
async function fetchReleaseNotes(fetchFn, feedUrl, version) {
  const api = githubReleaseApiUrl(feedUrl, version);
  if (!api) return '';
  try {
    const response = await fetchFn(api, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'librarian-teacher-planner' } });
    if (!response.ok) return '';
    const data = await response.json();
    return String(data.body || '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
  } catch { return ''; }
}
// Hosts a GitHub release download touches (page, API and the redirected asset servers).
const GITHUB_UPDATE_ORIGINS = ['https://github.com', 'https://api.github.com', 'https://objects.githubusercontent.com', 'https://release-assets.githubusercontent.com', 'https://github-releases.githubusercontent.com'];
function updateOrigins(feedUrl) {
  const origins = new Set();
  try { const u = new URL(feedUrl); if (u.protocol === 'https:') { origins.add(u.origin); if (u.hostname === 'github.com') GITHUB_UPDATE_ORIGINS.forEach(o => origins.add(o)); } } catch {}
  return origins;
}
module.exports = { githubReleaseApiUrl, fetchReleaseNotes, updateOrigins };
