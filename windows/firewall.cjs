// Zapora Windows. Pytanie systemu nie wystarcza: domowe Wi‑Fi bywa oznaczone jako publiczne, a kliknięte „Anuluj” zostawia na stałe blokadę.
const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');

const EXE = process.execPath;
/** Nazwa zależy od położenia programu, bo reguła dotyczy konkretnego pliku. */
const RULE = `Doroszowe Melodie ${createHash('sha1').update(EXE.toLowerCase()).digest('hex').slice(0, 8)}`;
const run = (file, args) => new Promise((done) => { execFile(file, args, { windowsHide: true }, (error) => done(!error)); });
const encoded = (script) => Buffer.from(script, 'utf16le').toString('base64');

/** Czy telefony z tej samej sieci mogą się połączyć z aplikacją. */
const allowed = async () => process.platform !== 'win32' || run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${RULE}`]);

/** Windows pyta o zgodę administratora. Usuwa blokady tego programu i wpuszcza do niego tylko urządzenia z tej samej sieci. */
async function unblock() {
  if (process.platform !== 'win32') return true;
  const exe = `'${EXE.replaceAll("'", "''")}'`;
  const change = encoded(`Get-NetFirewallApplicationFilter -Program ${exe} -ErrorAction SilentlyContinue | Get-NetFirewallRule | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName '${RULE}' -Direction Inbound -Action Allow -Program ${exe} -RemoteAddress LocalSubnet -Profile Any`);
  await run('powershell', ['-NoProfile', '-EncodedCommand', encoded(`Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${change}'`)]);
  return allowed();
}

module.exports = { allowed, unblock };
