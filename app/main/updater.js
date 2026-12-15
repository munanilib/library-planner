const { app, net } = require('electron');
const { fetchReleaseNotes } = require('./release-notes');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const path = require('path');

// app/main/update-feed.json can carry a built-in HTTPS update address, so a new PC needs no typing.
const defaultFeed = (() => { try { const url = String(JSON.parse(fs.readFileSync(path.join(__dirname, 'update-feed.json'), 'utf8')).url || '').trim(); return /^https:\/\//i.test(url) ? new URL(url).toString() : ''; } catch { return ''; } })();

function createUpdater(db, send) {
  let checking = false;
  let status = { state: 'idle', version: app.getVersion() };
  let notes = '';
  let downloadedVersion = '', downloadPromise = null, freshening = false, freshened = false;
  const get = key => db.prepare('SELECT value FROM settings WHERE key=?').pluck().get(key);
  const put = (key, value) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,value);
  const enabled = () => true;   // 자동 업데이트는 항상 켜짐
  const feed = () => get('updates_feed') || defaultFeed;
  const emit = (state, extra={}) => { status={state,version:app.getVersion(),...extra}; send(status); return status; };
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;           // a downloaded update is installed the next time the app really quits
  autoUpdater.on('checking-for-update', () => emit('checking'));
  autoUpdater.on('update-available', info => {
    notes = typeof info.releaseNotes === 'string' ? info.releaseNotes.trim() : '';
    emit('available',{latest:info.version,notes});
    if (get('updates_auto') !== 'false') downloadPromise = autoUpdater.downloadUpdate().catch(() => {});
    // The text typed into GitHub's "Describe this release" box is shown in the update pop-up.
    fetchReleaseNotes(net.fetch.bind(net), feed(), info.version).then(text => { if (text) { notes = text; status = { ...status, notes }; } });
  });
  autoUpdater.on('update-not-available', () => emit('current'));
  autoUpdater.on('download-progress', p => emit('downloading',{percent:Math.round(p.percent)}));
  autoUpdater.on('update-downloaded', info => { downloadedVersion = info.version; freshened = false; emit('ready',{latest:info.version,notes}); });
  autoUpdater.on('error', error => emit('error',{message:error.message}));

  async function check() {
    if (!enabled()) return emit('disabled');
    if (!app.isPackaged || process.platform !== 'win32') return emit('development');
    if (!fs.existsSync(path.join(process.resourcesPath,'app-update.yml'))) return emit('unsupported');
    const url=feed();
    if (!url) return emit('unconfigured');
    if (checking) return status;
    checking=true;
    try {
      autoUpdater.setFeedURL({provider:'generic',url});
      await autoUpdater.checkForUpdates();
      return status;
    } catch (error) { return emit('error',{message:error.message}); }
    finally { checking=false; }
  }
  function configure({enabled: turnOn, url}) {
    if (url !== undefined) {
      if (url && (!/^https:\/\//i.test(url) || new URL(url).username || new URL(url).password)) throw new Error('HTTPS 업데이트 주소를 입력하세요.');
      put('updates_feed',url ? new URL(url).toString() : '');
    }
    return state();
  }
  function state() { return {enabled:enabled(),configured:!!feed(),builtIn:!!defaultFeed,url:feed(),...status}; }
  async function download() {
    if (status.state!=='available') throw new Error('다운로드할 업데이트가 없습니다.');
    await autoUpdater.downloadUpdate(); return status;
  }
  function install() {
    if (status.state!=='ready') throw new Error('설치 준비가 끝나지 않았습니다.');
    app.isQuitting=true;
    setImmediate(()=>autoUpdater.quitAndInstall(false,true));
    return {state:'installing'};
  }
  // 종료할 때 한 번 더 최신 버전을 확인한다. 먼저 받아 둔 옛 버전(예: 0.4.12) 대신
  // 그사이 올라온 최신 버전(예: 0.4.14)을 바로 설치하게 해서, 한 단계씩 여러 번 업데이트되지 않도록 한다.
  const needsFreshen = () => !!downloadedVersion && !freshening && !freshened;
  async function freshen(limitMs = 90000) {
    freshening = true;
    const work = (async () => {
      const result = await autoUpdater.checkForUpdates();
      const latest = result?.updateInfo?.version;
      if (latest && latest !== downloadedVersion) { if (!downloadPromise) downloadPromise = autoUpdater.downloadUpdate().catch(() => {}); await downloadPromise; }
    })().catch(() => {});
    await Promise.race([work, new Promise(resolve => setTimeout(resolve, limitMs).unref())]);
    freshening = false; freshened = true;
  }
  return {check,configure,state,download,install,needsFreshen,freshen};
}
module.exports={createUpdater};
