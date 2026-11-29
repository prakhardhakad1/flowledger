// Settings: theme, number format, backup and reset.
import { $, getTheme, setTheme, toast } from '../../../shared/ui.js';
import { fmt } from './money.js';
import { settings, saveSettings, exportAll, resetAll, sim, saveSim, download } from './common.js';
import { incomesFor } from './sim.js';

const press = (box, v) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
const draw = () => { press($('#theme'), getTheme()); press($('#grouping'), settings.grouping); $('#sample').textContent = `Example: ${fmt(123456700n)}`; };
$('#theme').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setTheme(b.dataset.v); draw(); } });
document.addEventListener('fl:theme', draw);
$('#grouping').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; settings.grouping = b.dataset.v; saveSettings(); draw(); toast('Number format saved'); });
$('#backup').addEventListener('click', () => { download('fin-cascade-backup.json', 'application/json', exportAll()); toast('Backup downloaded'); });
$('#reset-sim').addEventListener('click', () => { Object.assign(sim, { style: 'feast', avg: 150000, incomes: incomesFor('feast', 150000), goal: { name: 'Travel fund', bucketId: '', amount: 100000 }, month: 0 }); saveSim(); toast('Simulator reset'); });
const dlg = $('#confirm');
$('#reset-all').addEventListener('click', () => dlg.showModal());
dlg.addEventListener('close', () => { if (dlg.returnValue === 'yes') { resetAll(); toast('All Fin Cascade data erased'); setTimeout(() => { location.href = 'index.html'; }, 900); } });
draw();
