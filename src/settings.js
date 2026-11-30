// Pengaturan teknis yang bisa diubah admin dari menu Pengaturan.
// Nilai disimpan di tabel `settings`; jika belum diisi, memakai nilai dari environment (config.js).
const { query } = require('./db');
const config = require('./config');

const DEFS = {
  schoolName: { key: 'school_name', def: () => config.schoolName, parse: (v) => v },
  requiredApprovals: { key: 'required_approvals', def: () => config.requiredApprovals, parse: (v) => Math.max(1, Number(v) || 1) },
  minWitnesses: { key: 'min_witnesses', def: () => config.minWitnesses, parse: (v) => Math.max(2, Number(v) || 2) },
  letterCode: { key: 'letter_code', def: () => 'SKP/OSIS', parse: (v) => v },
  // Kop surat & tanda tangan surat pelanggaran (kiri bawah & kanan bawah).
  letterAddress: { key: 'letter_address', def: () => '', parse: (v) => v },
  letterCity: { key: 'letter_city', def: () => 'Jakarta', parse: (v) => v },
  sigLeftTitle: { key: 'sig_left_title', def: () => 'Pembina OSIS', parse: (v) => v },
  sigLeftName: { key: 'sig_left_name', def: () => '', parse: (v) => v },
  sigLeftId: { key: 'sig_left_id', def: () => '', parse: (v) => v },
  sigRightTitle: { key: 'sig_right_title', def: () => 'Ketua OSIS', parse: (v) => v },
  sigRightName: { key: 'sig_right_name', def: () => '', parse: (v) => v },
  sigRightId: { key: 'sig_right_id', def: () => '', parse: (v) => v },
};

async function getSettings(db = { query }) {
  const { rows } = await db.query('SELECT key, value FROM settings WHERE key = ANY($1)', [Object.values(DEFS).map((d) => d.key)]);
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const out = {};
  for (const [name, d] of Object.entries(DEFS)) {
    out[name] = stored[d.key] != null && stored[d.key] !== '' ? d.parse(stored[d.key]) : d.def();
  }
  return out;
}

async function saveSettings(db, values) {
  for (const [name, value] of Object.entries(values)) {
    const d = DEFS[name];
    if (!d || value === undefined) continue;
    if (value === '' || value === null) { await db.query('DELETE FROM settings WHERE key=$1', [d.key]); continue; }
    await db.query(
      'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [d.key, String(value)]);
  }
}

module.exports = { getSettings, saveSettings };
