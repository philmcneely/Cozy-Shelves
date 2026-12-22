// The Windows installer from the finished program folder (build/installer-win.nsi): dist/CozyShelves-<version>-win64-setup.exe.
// Needs makensis (Linux: `apt install nsis`, Windows: `winget install NSIS.NSIS`); without it the portable ZIP is all.
//   node build/installer-win.js      again from dist/CozyShelves-win64, without packaging anew
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { root, dist, pkg } = require('./package-common');

function makensis() {
  const tries = ['makensis', path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'NSIS', 'makensis.exe')];
  return tries.find((t) => spawnSync(t, ['-VERSION']).status === 0) || null;
}
/** The commands that remove exactly the files of the package, then its folders if nothing else is in them. */
function removal(dir) {
  const files = [], dirs = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? rel + '\\' + e.name : e.name;
      if (e.isDirectory()) { walk(rel ? rel + '/' + e.name : e.name); dirs.push(r); } else files.push(r);
    }
  };
  walk('');
  const q = (s) => '"$INSTDIR\\' + s.replace(/\//g, '\\').replace(/\$/g, '$$$$') + '"';
  return [...files.map((f) => 'Delete ' + q(f)), ...dirs.map((d) => 'RMDir ' + q(d))].join('\r\n') + '\r\n';
}
function buildInstaller(source = path.join(dist, 'CozyShelves-win64')) {
  const nsis = makensis();
  if (!nsis) { console.warn('no installer: makensis (NSIS) is not installed'); return null; }
  const out = path.join(dist, `CozyShelves-${pkg.version}-win64-setup.exe`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-nsis-')), list = path.join(tmp, 'files.nsh'), license = path.join(tmp, 'license.txt');
  const bom = '\ufeff';
  try {
    fs.writeFileSync(list, bom + removal(source));
    fs.writeFileSync(license, bom + fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace(/\r?\n/g, '\r\n'));
    fs.rmSync(out, { force: true });
    const v = pkg.version.split('.').map((n) => parseInt(n) || 0);
    const def = { VERSION: pkg.version, VERSION4: [v[0] || 0, v[1] || 0, v[2] || 0, 0].join('.'), SOURCE: source, OUTPUT: out, ICONFILE: path.join(root, 'assets', 'icon.ico'), LICENSEFILE: license, FILELIST: list };
    const r = spawnSync(nsis, ['-V2', '-INPUTCHARSET', 'UTF8', ...Object.entries(def).map(([k, x]) => `-D${k}=${x}`), path.join(__dirname, 'installer-win.nsi')], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('makensis failed (' + r.status + ')');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('Installer:', out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
  return out;
}
module.exports = { buildInstaller, removal };
if (require.main === module) buildInstaller();
