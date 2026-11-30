/* Ekakarsa Point - frontend. Semua data dari API server; tidak ada logika keamanan di sisi klien. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (d) => new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const fmtDay = (d) => new Date(d).toLocaleDateString('id-ID', { dateStyle: 'long' });
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  // Tanggal lokal (zona waktu perangkat) dalam format YYYY-MM-DD.
  const localISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const state = {
    me: null, members: [], divisions: [], programs: [], history: [], violations: [], users: [],
    vconfig: null, tab: 'dashboard', sub: null, settings: null,
    items: [], activeLoans: [], returnedLoans: [],
    schedule: [], attendance: null, recap: [], attDirty: false,
  };
  const isAdmin = () => state.me?.role === 'admin';
  const isApprover = () => ['pembina', 'ketua', 'calon_ketua'].includes(state.me?.role);
  const canEditViolation = () => ['admin', 'pembina'].includes(state.me?.role);

  /* ---------------- API ---------------- */
  async function api(method, url, body) {
    const opts = { method, headers: { 'X-Requested-With': 'EkakarsaPoint' }, credentials: 'same-origin' };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && state.me && !url.startsWith('/api/auth/login')) { state.me = null; applyRole(); }
    if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`);
    return data;
  }

  function toast(msg, type = 'ok') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = `fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-lg shadow-lg text-sm text-white max-w-[90vw] ${type === 'ok' ? 'bg-brandGreen' : 'bg-red-600'}`;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.add('hidden'), 3500);
  }

  // Menjalankan aksi dengan penanganan error & tombol non-aktif.
  async function run(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, 'err'); } finally { if (btn) btn.disabled = false; }
  }

  /* ---------------- Load data ---------------- */
  async function loadSummary() {
    const s = await api('GET', '/api/summary');
    Object.assign(state, { members: s.members, divisions: s.divisions, programs: s.programs });
  }
  async function loadHistory() {
    if (!state.me) { state.history = []; return; }
    const m = $('#historyFilter').value;
    state.history = (await api('GET', `/api/history?limit=300${m ? `&member=${m}` : ''}`)).history;
  }
  async function loadViolations() {
    if (!state.me) { state.violations = []; return; }
    const r = await api('GET', '/api/violations');
    state.violations = r.violations;
    if (!state.vconfig) state.vconfig = await api('GET', '/api/violations/config');
  }
  async function loadItems() {
    const r = await api('GET', '/api/items');
    Object.assign(state, { items: r.items, activeLoans: r.activeLoans, returnedLoans: r.returnedLoans });
  }
  async function loadPiket() {
    const date = $('#piketDate').value || localISO();
    const to = localISO(); const from = localISO(new Date(Date.now() - 29 * 864e5));
    const [s, a, r] = await Promise.all([
      api('GET', '/api/piket'),
      api('GET', `/api/piket/attendance?date=${date}`),
      api('GET', `/api/piket/recap?from=${from}&to=${to}`),
    ]);
    state.schedule = s.schedule; state.recap = r.recap;
    if (!state.attDirty) state.attendance = a;
  }
  async function loadUsers() { state.users = isAdmin() ? (await api('GET', '/api/users')).users : []; }
  async function loadSettings() { state.settings = isAdmin() ? await api('GET', '/api/settings') : null; }

  async function refresh() {
    await Promise.all([loadSummary(), loadHistory(), loadViolations(), loadUsers(), loadSettings(), loadItems(), loadPiket()]);
    renderAll();
  }

  /* ---------------- Render ---------------- */
  function renderAll() {
    populateSelects();
    renderDashboard(); renderAnggota(); renderDivisi(); renderProker(); renderRiwayat(); renderViolations(); renderUsers(); renderSettings();
    renderBarang(); renderPiket();
  }

  const pointClass = (p) => (p < 0 ? 'text-red-600' : 'text-brandGreen');

  function renderDashboard() {
    $('#dashTotalPoin').textContent = state.members.reduce((a, m) => a + m.points, 0);
    $('#dashCount').textContent = state.members.length;
  }

  function renderAnggota() {
    const q = $('#searchAnggota').value.trim().toLowerCase();
    const list = [...state.members].sort((a, b) => a.kelas.localeCompare(b.kelas) || a.name.localeCompare(b.name))
      .filter((m) => !q || `${m.name} ${m.kelas} ${m.division || ''} ${m.jabatan}`.toLowerCase().includes(q));
    const admin = isAdmin();
    $('#tableAnggota').innerHTML = list.length ? list.map((m) => `
      <tr class="hover:bg-gray-50">
        <td class="p-3 font-medium text-gray-800">${state.me ? `<button class="hover:text-brandGreen hover:underline text-left" title="Lihat riwayat" data-action="member-history" data-id="${m.id}">${esc(m.name)}</button>` : esc(m.name)}</td>
        <td class="p-3 text-gray-600">${esc(m.kelas || '-')}</td>
        <td class="p-3 text-gray-600">${esc(m.division || 'Tanpa Divisi')}</td>
        <td class="p-3 text-gray-600">${esc(m.jabatan)}</td>
        <td class="p-3 text-right font-bold ${pointClass(m.points)}">${m.points}</td>
        ${admin ? `<td class="p-3 text-center whitespace-nowrap">
          <button class="icon-btn text-brandGreen hover:bg-green-50" title="Tambah/Kurangi poin" data-action="points" data-id="${m.id}"><i class="fa-solid fa-plus-minus"></i></button>
          <button class="icon-btn text-sky-600 hover:bg-sky-50" title="Edit" data-action="edit-member" data-id="${m.id}"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus" data-action="delete-member" data-id="${m.id}"><i class="fa-solid fa-trash"></i></button>
        </td>` : ''}
      </tr>`).join('') : `<tr><td colspan="6" class="p-4 text-center text-gray-400">${q ? 'Tidak ada yang cocok' : 'Belum ada data anggota'}</td></tr>`;
  }

  function renderDivisi() {
    const admin = isAdmin();
    $('#gridDivisi').innerHTML = state.divisions.map((d) => {
      const members = state.members.filter((m) => m.division_id === d.id);
      const progs = state.programs.filter((p) => p.division_id === d.id).length;
      return `<div class="bg-white p-5 rounded-xl shadow-sm border hover:shadow-md transition space-y-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-green-50 text-brandGreen flex items-center justify-center"><i class="fa-solid fa-sitemap"></i></div>
          <div class="min-w-0 flex-1"><h3 class="font-bold text-gray-800 truncate">${esc(d.name)}</h3>
          <p class="text-xs text-gray-500">${d.member_count} anggota &middot; ${progs} proker &middot; ${d.total_points} poin</p></div>
          ${admin ? `<div class="shrink-0 whitespace-nowrap">
            <button class="icon-btn text-sky-600 hover:bg-sky-50" title="Ganti nama divisi" data-action="edit-division" data-id="${d.id}"><i class="fa-solid fa-pen"></i></button>
            <button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus divisi" data-action="delete-division" data-id="${d.id}"><i class="fa-solid fa-trash"></i></button>
          </div>` : ''}
        </div>
        ${members.length ? `<ul class="text-xs text-gray-600 space-y-1">${members.map((m) => `<li class="flex justify-between gap-2"><span class="truncate">${esc(m.name)} <span class="text-gray-400">(${esc(m.jabatan)})</span></span><b class="${pointClass(m.points)}">${m.points}</b></li>`).join('')}</ul>` : '<p class="text-xs text-gray-400">Belum ada anggota</p>'}
      </div>`;
    }).join('') || '<p class="text-gray-400">Belum ada divisi</p>';
  }

  const PROKER = {
    belum: ['Belum terlaksana', 'bg-amber-100 text-amber-700', 'fa-hourglass-half text-amber-500'],
    sudah: ['Sudah terlaksana', 'bg-green-100 text-brandGreen', 'fa-circle-check text-brandGreen'],
    tidak: ['Tidak terlaksana', 'bg-red-100 text-red-700', 'fa-circle-xmark text-red-500'],
  };
  const prokerOf = (p) => PROKER[p.status] || PROKER.belum;

  function renderProker() {
    const admin = isAdmin();
    const f = $('#prokerFilter').value;
    $('#prokerStats').innerHTML = ['sudah', 'belum', 'tidak'].map((k) => {
      const [label, cls] = PROKER[k];
      return `<div class="bg-white p-4 rounded-xl shadow-sm border"><p class="text-xs text-gray-500 uppercase">${label}</p>
        <p class="text-2xl font-bold"><span class="chip ${cls} text-base px-3">${state.programs.filter((p) => p.status === k).length}</span></p></div>`;
    }).join('');
    $('#listProker').innerHTML = state.divisions.map((d) => {
      const progs = state.programs.filter((p) => p.division_id === d.id && (!f || p.status === f));
      if (f && !progs.length) return '';
      return `<div class="bg-white rounded-xl shadow-sm border p-5">
        <h3 class="font-bold text-gray-800 mb-3 flex items-center gap-2"><i class="fa-solid fa-folder-open text-brandGold"></i> ${esc(d.name)}</h3>
        ${progs.length ? `<ul class="space-y-2">${progs.map((p) => {
          const [label, cls, icon] = prokerOf(p);
          return `<li class="flex items-start justify-between gap-2 bg-gray-50 px-3 py-2 rounded-lg text-sm">
          <div class="min-w-0">
            <p><i class="fa-solid ${icon} mr-2"></i>${esc(p.name)} <span class="chip ${cls} ml-1">${label}</span></p>
            ${p.note ? `<p class="text-xs text-gray-500 mt-1 ml-6">Keterangan: ${esc(p.note)}</p>` : ''}
          </div>
          ${admin ? `<div class="shrink-0 whitespace-nowrap">
            <button class="icon-btn text-sky-600 hover:bg-sky-50" title="Edit proker / ubah status" data-action="edit-program" data-id="${p.id}"><i class="fa-solid fa-pen"></i></button>
            <button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus proker" data-action="delete-program" data-id="${p.id}"><i class="fa-solid fa-trash"></i></button>
          </div>` : ''}
        </li>`;
        }).join('')}</ul>` : '<p class="text-sm text-gray-400">Belum ada program kerja</p>'}
      </div>`;
    }).join('') || '<p class="text-center text-gray-400 py-6 bg-white rounded-xl border">Tidak ada proker dengan status ini</p>';
  }

  const HISTORY_ICON = {
    poin_tambah: ['fa-arrow-up', 'bg-green-100 text-brandGreen'], poin_kurang: ['fa-arrow-down', 'bg-red-100 text-red-600'],
    pelanggaran: ['fa-gavel', 'bg-red-100 text-red-600'], poin_reset: ['fa-rotate-left', 'bg-gray-100 text-gray-600'],
    reset_semua: ['fa-triangle-exclamation', 'bg-red-100 text-red-700'], import_excel: ['fa-file-excel', 'bg-green-100 text-brandGreen'],
  };
  function renderRiwayat() {
    $('#listRiwayat').innerHTML = state.history.length ? state.history.map((h) => {
      const [icon, cls] = HISTORY_ICON[h.action] || ['fa-pen-to-square', 'bg-sky-100 text-sky-600'];
      const delta = h.delta != null && h.points_before != null
        ? `<div class="text-right shrink-0"><div class="font-bold ${h.delta < 0 ? 'text-red-600' : 'text-brandGreen'}">${signed(h.delta)}</div><div class="text-[11px] text-gray-400">${h.points_before} &rarr; ${h.points_after}</div></div>` : '';
      return `<div class="flex items-start gap-3 p-3 border rounded-lg">
        <div class="w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${cls}"><i class="fa-solid ${icon}"></i></div>
        <div class="flex-1 min-w-0">
          ${h.member_name ? `<p class="font-semibold text-gray-800 text-sm">${esc(h.member_name)}</p>` : ''}
          <p class="text-sm text-gray-700">${esc(h.description)}</p>
          <p class="text-[11px] text-gray-400 mt-1">${fmtDate(h.created_at)} &middot; oleh ${esc(h.actor_name)}</p>
        </div>${delta}
      </div>`;
    }).join('') : '<p class="text-center text-gray-400 py-4">Belum ada riwayat</p>';
  }

  const STATUS = {
    pending: ['Menunggu persetujuan', 'bg-amber-100 text-amber-700'],
    approved: ['Disahkan', 'bg-green-100 text-brandGreen'],
    rejected: ['Ditolak', 'bg-gray-200 text-gray-600'],
  };
  function renderViolations() {
    const pending = state.violations.filter((v) => v.status === 'pending').length;
    const badge = $('#pendingBadge');
    badge.textContent = pending; badge.classList.toggle('hidden', !pending);
    if (state.vconfig) {
      $('#violationRule').textContent = `Setiap laporan wajib memiliki minimal ${state.vconfig.minWitnesses} saksi dan disetujui oleh ${state.vconfig.requiredApprovals} orang dari Pembina / Ketua / Calon Ketua OSIS sebelum poin dikurangi.`;
    }
    const f = $('#violationFilter').value;
    const list = state.violations.filter((v) => !f || v.status === f);
    $('#listViolations').innerHTML = list.length ? list.map((v) => {
      const [label, cls] = STATUS[v.status];
      const approvals = v.approvals.filter((a) => a.decision === 'approve').length;
      return `<div class="bg-white rounded-xl shadow-sm border p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div class="flex-1 min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-2"><span class="chip ${cls}">${label}</span><span class="text-xs text-gray-400">#${v.id}${v.letter_number ? ` &middot; No. ${esc(v.letter_number)}` : ''}</span></div>
          <p class="font-semibold text-gray-800">${esc(v.member_name)} <span class="text-gray-400 font-normal text-sm">${v.member_kelas ? `Kelas ${esc(v.member_kelas)}` : ''}</span></p>
          <p class="text-sm text-gray-700">${esc(v.jenis)} <b class="text-red-600">(-${v.points} poin)</b></p>
          <p class="text-xs text-gray-400">${fmtDay(v.incident_date)} &middot; ${v.witnesses.length} saksi &middot; dilaporkan oleh ${esc(v.reporter_name)}${v.status === 'pending' ? ` &middot; persetujuan ${approvals}/${state.vconfig?.requiredApprovals ?? 1}` : ''}</p>
        </div>
        <div class="flex gap-2 shrink-0">
          <button class="btn-ghost" data-action="violation-detail" data-id="${v.id}">Detail</button>
          ${canEditViolation() ? `<button class="btn-ghost text-sky-700" data-action="edit-violation" data-id="${v.id}" title="Edit"><i class="fa-solid fa-pen"></i></button>` : ''}
          ${v.status === 'approved' ? `<a class="btn-primary" href="/surat/${v.id}" target="_blank" rel="noopener"><i class="fa-solid fa-print"></i> Surat</a>` : ''}
        </div>
      </div>`;
    }).join('') : '<p class="text-center text-gray-400 py-6 bg-white rounded-xl border">Belum ada laporan pelanggaran</p>';
  }

  function renderUsers() {
    if (!isAdmin()) { $('#listUsers').innerHTML = ''; return; }
    $('#listUsers').innerHTML = state.users.map((u) => `<div class="flex items-center justify-between py-2 gap-2">
      <div><b>${esc(u.name)}</b> <span class="text-gray-400">@${esc(u.username)}</span> <span class="chip bg-green-50 text-brandGreen ml-1">${esc(u.roleLabel)}</span></div>
      ${u.id === state.me.id ? '<span class="text-xs text-gray-400">Akun Anda</span>' : `<button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus akun" data-action="delete-user" data-id="${u.id}"><i class="fa-solid fa-trash"></i></button>`}
    </div>`).join('');
  }

  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  function updateLetterPreview() {
    const code = $('#settingsForm').letterCode.value.trim() || 'SKP/OSIS';
    const now = new Date();
    $('#letterPreview').textContent = `001/${code}/${ROMAN[now.getMonth()]}/${now.getFullYear()}`;
  }
  function renderSettings() {
    const s = state.settings; const form = $('#settingsForm');
    if (!s || form.dataset.dirty === '1') return;
    for (const k of ['schoolName', 'letterAddress', 'letterCity', 'sigLeftTitle', 'sigLeftName', 'sigLeftId', 'sigRightTitle', 'sigRightName', 'sigRightId', 'requiredApprovals', 'minWitnesses', 'letterCode']) form[k].value = s[k] ?? '';
    updateLetterPreview();
  }

  function populateSelects() {
    const opts = state.divisions.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    $$('.division-select').forEach((s) => { const v = s.value; s.innerHTML = `<option value="">Tanpa Divisi</option>${opts}`; s.value = v; });
    $$('.division-select-plain').forEach((s) => { const v = s.value; s.innerHTML = opts; if (v) s.value = v; });
    const hs = $('#historyFilter'); const hv = hs.value;
    hs.innerHTML = `<option value="">Semua anggota</option>${[...state.members].sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}`;
    hs.value = state.members.some((m) => String(m.id) === hv) ? hv : '';
  }

  function applyRole() {
    const me = state.me;
    $('#adminStatus').textContent = me ? `Mode: ${me.roleLabel} (${me.name})` : 'Mode: Pengunjung';
    $('#adminTabLabel').textContent = me ? 'Panel Pengelola' : 'Akses Admin';
    $('#adminLoginBox').classList.toggle('hidden', !!me);
    $('#adminPanel').classList.toggle('hidden', !me);
    $$('.admin-only').forEach((el) => el.classList.toggle('hidden', !isAdmin()));
    $$('.staff-only').forEach((el) => el.classList.toggle('hidden', !me));
    $('#approverInfo').classList.toggle('hidden', !isApprover());
    $('#editorNote').classList.toggle('hidden', state.me?.role !== 'pembina');
    if (me) switchSub(state.sub);
    if (me) {
      $('#panelTitle').textContent = `Panel ${me.roleLabel}`;
      $('#panelSubtitle').textContent = isAdmin() ? 'Akun pengelola, riwayat aktivitas, dan pengaturan sistem. Tambah/edit data dilakukan di menu masing-masing.' : 'Riwayat aktivitas & laporan pelanggaran';
      $('#approverRole').textContent = me.roleLabel;
    }
    if (!me && state.tab === 'pelanggaran') switchTab('dashboard');
  }

  function switchTab(tab) {
    state.tab = tab;
    $$('main > section').forEach((s) => s.classList.toggle('hidden', s.id !== `tab-${tab}`));
    $$('#tabs .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    try { sessionStorage.setItem('ep_tab', tab); } catch (_) { /* abaikan */ }
  }

  // Submenu di Panel Pengelola. Menu khusus admin disembunyikan untuk peran lain.
  function switchSub(sub) {
    const allowed = $$('.sub-btn').filter((b) => !b.classList.contains('hidden')).map((b) => b.dataset.sub);
    if (!allowed.includes(sub)) sub = isAdmin() ? 'akun' : 'riwayat';
    state.sub = sub;
    $$('.sub-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `sub-${sub}`));
    $$('.sub-btn').forEach((b) => b.classList.toggle('active', b.dataset.sub === sub));
    try { sessionStorage.setItem('ep_sub', sub); } catch (_) { /* abaikan */ }
  }

  /* ---------------- Modal ---------------- */
  function openModal(html, onSubmit) {
    const m = $('#modal');
    $('#modalBody').innerHTML = html;
    m.classList.remove('hidden'); m.classList.add('flex');
    const form = $('#modalBody form');
    if (form && onSubmit) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const btn = form.querySelector('[type=submit]');
        run(btn, async () => { await onSubmit(form, new FormData(form)); });
      });
    }
    const first = $('#modalBody input:not([type=hidden]), #modalBody select, #modalBody textarea');
    if (first) first.focus();
  }
  function closeModal() { const m = $('#modal'); m.classList.add('hidden'); m.classList.remove('flex'); $('#modalBody').innerHTML = ''; }
  const modalButtons = (submitLabel, cls = 'btn-primary') => `<div class="flex justify-end gap-2 pt-2">
    <button type="button" class="btn-ghost" data-action="close-modal">Batal</button>
    <button type="submit" class="${cls}">${submitLabel}</button></div>`;

  function confirmModal(title, text, label, fn) {
    openModal(`<h3 class="text-lg font-bold text-gray-800">${esc(title)}</h3><p class="text-sm text-gray-600">${text}</p>
      <form>${modalButtons(esc(label), 'btn-danger')}</form>`, async () => { await fn(); closeModal(); });
  }

  const memberById = (id) => state.members.find((m) => m.id === Number(id));

  function openPoints(id) {
    const m = memberById(id);
    openModal(`<h3 class="text-lg font-bold text-gray-800">Tambah / Kurangi Poin</h3>
      <p class="text-sm text-gray-600"><b>${esc(m.name)}</b> &middot; poin saat ini <b class="${pointClass(m.points)}">${m.points}</b></p>
      <form class="space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <label class="flex items-center gap-2 border rounded-lg p-2 cursor-pointer has-[:checked]:border-brandGreen has-[:checked]:bg-green-50"><input type="radio" name="dir" value="1" checked> <i class="fa-solid fa-plus text-brandGreen"></i> Tambah</label>
          <label class="flex items-center gap-2 border rounded-lg p-2 cursor-pointer has-[:checked]:border-red-500 has-[:checked]:bg-red-50"><input type="radio" name="dir" value="-1"> <i class="fa-solid fa-minus text-red-600"></i> Kurangi</label>
        </div>
        <input type="number" name="amount" min="1" max="100000" placeholder="Jumlah poin" class="input" required>
        <input type="text" name="reason" maxlength="300" placeholder="Alasan (cth: Panitia MPLS, terlambat rapat)" class="input" required>
        <p class="text-xs text-gray-400">Untuk pelanggaran tata tertib gunakan tab Pelanggaran (butuh saksi & persetujuan).</p>
        ${modalButtons('Simpan')}
      </form>`, async (_f, fd) => {
      const delta = Number(fd.get('amount')) * Number(fd.get('dir'));
      await api('POST', `/api/members/${id}/points`, { delta, reason: fd.get('reason') });
      closeModal(); toast(`Poin ${m.name} ${signed(delta)}`); await refresh();
    });
  }

  function openEditMember(id) {
    const m = memberById(id);
    const opts = state.divisions.map((d) => `<option value="${d.id}" ${d.id === m.division_id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    openModal(`<h3 class="text-lg font-bold text-gray-800">Edit Anggota</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Nama</label><input name="name" class="input mt-1" required maxlength="120" value="${esc(m.name)}"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Kelas</label><input name="kelas" class="input mt-1" maxlength="20" value="${esc(m.kelas)}"></div>
          <div><label class="text-xs text-gray-500">Jabatan</label><input name="jabatan" class="input mt-1" maxlength="60" value="${esc(m.jabatan)}"></div>
        </div>
        <div><label class="text-xs text-gray-500">Divisi</label><select name="divisionId" class="input mt-1"><option value="">Tanpa Divisi</option>${opts}</select></div>
        <p class="text-xs text-gray-400">Poin diubah lewat tombol <i class="fa-solid fa-plus-minus"></i> agar tercatat di riwayat.</p>
        ${modalButtons('Simpan')}
      </form>`, async (_f, fd) => {
      await api('PUT', `/api/members/${id}`, Object.fromEntries(fd));
      closeModal(); toast('Data anggota diperbarui'); await refresh();
    });
  }

  function openMemberHistory(id) {
    $('#historyFilter').value = String(id);
    switchTab('admin'); switchSub('riwayat');
    run(null, async () => { await loadHistory(); renderRiwayat(); });
  }

  function importReportHtml(r) {
    const rowsTable = (items, cols) => `<div class="max-h-60 overflow-y-auto border rounded-lg"><table class="w-full text-xs"><tbody class="divide-y">${items.map((i) => `<tr>${cols.map((c) => `<td class="p-1.5">${esc(i[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="grid grid-cols-3 gap-2 text-center text-sm">
        <div class="bg-green-50 rounded-lg p-2"><b class="text-lg text-brandGreen">${r.created.length}</b><br>baru</div>
        <div class="bg-sky-50 rounded-lg p-2"><b class="text-lg text-sky-700">${r.updated.length}</b><br>diperbarui</div>
        <div class="bg-gray-100 rounded-lg p-2"><b class="text-lg text-gray-600">${r.skipped.length + r.errors.length}</b><br>dilewati</div>
      </div>
      ${r.newDivisions.length ? `<p class="text-xs text-amber-700 bg-amber-50 p-2 rounded">Divisi baru yang akan dibuat: ${r.newDivisions.map(esc).join(', ')}</p>` : ''}
      ${r.created.length ? `<p class="text-xs font-semibold text-gray-600">Anggota baru</p>${rowsTable(r.created, ['row', 'name', 'kelas', 'division', 'jabatan', 'points'])}` : ''}
      ${r.skipped.length || r.errors.length ? `<p class="text-xs font-semibold text-gray-600">Dilewati</p>${rowsTable([...r.errors, ...r.skipped], ['row', 'name', 'reason'])}` : ''}`;
  }

  async function handleImport(form) {
    const file = form.file.files[0];
    if (!file) throw new Error('Pilih file .xlsx');
    const mode = form.update.checked ? 'update' : 'skip';
    const fd = new FormData(); fd.append('file', file);
    const preview = await api('POST', `/api/import/members?dryRun=1&mode=${mode}`, fd);
    const nothing = !preview.created.length && !preview.updated.length;
    openModal(`<h3 class="text-lg font-bold text-gray-800">Pratinjau Import: ${esc(file.name)}</h3>
      <p class="text-sm text-gray-600">${preview.total} baris terbaca.</p>${importReportHtml(preview)}
      <form>${nothing ? '<div class="flex justify-end"><button type="button" class="btn-ghost" data-action="close-modal">Tutup</button></div>' : modalButtons(`Import ${preview.created.length + preview.updated.length} Anggota`)}</form>`,
    async () => {
      const fd2 = new FormData(); fd2.append('file', file);
      const r = await api('POST', `/api/import/members?mode=${mode}`, fd2);
      closeModal(); form.reset();
      toast(`Import selesai: ${r.created.length} baru, ${r.updated.length} diperbarui`);
      await refresh();
    });
  }

  /* ---------- Pelanggaran ---------- */
  function memberOptions(exclude, selected) {
    return [...state.members].sort((a, b) => a.name.localeCompare(b.name)).filter((m) => m.id !== exclude)
      .map((m) => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)}${m.kelas ? ` (${esc(m.kelas)})` : ''}</option>`).join('');
  }
  // w (opsional) = saksi yang sudah ada, untuk form edit.
  function witnessRow(i, w) {
    const fromMember = w?.member_id && memberById(w.member_id);
    const manual = w && !fromMember ? `${w.name}${w.info ? `, ${w.info}` : ''}` : '';
    return `<div class="witness grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center border rounded-lg p-2">
      <select name="w_member_${i}" class="input"><option value="">— Saksi dari anggota OSIS —</option>${memberOptions(undefined, fromMember ? w.member_id : null)}</select>
      <input name="w_name_${i}" class="input" placeholder="atau nama saksi lain + keterangan (cth: Bu Sri, Guru BK)" maxlength="240" value="${esc(manual)}">
      <button type="button" class="icon-btn text-red-600 hover:bg-red-50" data-action="remove-witness" title="Hapus saksi"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
  }

  function readWitnesses(form) {
    return $$('.witness', form).map((row) => {
      const sel = row.querySelector('select').value;
      const raw = row.querySelector('input').value.trim();
      const [name, ...info] = raw.split(',');
      return sel ? { memberId: Number(sel) } : { name: (name || '').trim(), info: info.join(',').trim() };
    }).filter((w) => w.memberId || w.name);
  }

  const dateOnly = (d) => (d ? new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }) : '');

  // Edit laporan / surat pelanggaran (Admin & Pembina).
  function openViolationEdit(id) {
    const v = state.violations.find((x) => x.id === Number(id));
    const approved = v.status === 'approved';
    const min = state.vconfig?.minWitnesses ?? 2;
    const incident = dateOnly(v.incident_date);
    const rows = v.witnesses.map((w, i) => witnessRow(i, w));
    while (rows.length < min) rows.push(witnessRow(rows.length));
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-pen-to-square text-sky-600"></i> Edit ${approved ? 'Surat' : 'Laporan'} Pelanggaran #${v.id}</h3>
      <p class="text-sm text-gray-600">Terlapor: <b>${esc(v.member_name)}</b>${v.member_kelas ? `, Kelas ${esc(v.member_kelas)}` : ''}</p>
      <form class="space-y-3">
        ${approved ? `<div class="grid grid-cols-3 gap-3 bg-sky-50 p-3 rounded-lg">
          <div class="col-span-2"><label class="text-xs text-gray-500">Nomor surat</label><input name="letterNumber" class="input mt-1" required maxlength="100" value="${esc(v.letter_number)}"></div>
          <div><label class="text-xs text-gray-500">Tanggal surat</label><input type="date" name="letterDate" class="input mt-1" required value="${dateOnly(v.decided_at)}"></div>
        </div>` : ''}
        <div class="grid grid-cols-3 gap-3">
          <div class="col-span-2"><label class="text-xs text-gray-500">Jenis pelanggaran</label><input name="jenis" class="input mt-1" required maxlength="200" value="${esc(v.jenis)}"></div>
          <div><label class="text-xs text-gray-500">Poin dikurangi</label><input type="number" name="points" min="1" max="1000" class="input mt-1" required value="${v.points}"></div>
        </div>
        ${approved ? '<p class="text-xs text-amber-700 bg-amber-50 p-2 rounded">Surat sudah disahkan: jika poin diubah, poin anggota otomatis dikoreksi sebesar selisihnya dan tercatat di riwayat.</p>' : ''}
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Tanggal kejadian</label><input type="date" name="incidentDate" class="input mt-1" required value="${incident}"></div>
          <div><label class="text-xs text-gray-500">Tempat</label><input name="location" class="input mt-1" maxlength="200" value="${esc(v.location)}"></div>
        </div>
        <div><label class="text-xs text-gray-500">Kronologi / keterangan</label><textarea name="description" rows="3" maxlength="2000" class="input mt-1">${esc(v.description)}</textarea></div>
        <div class="space-y-2">
          <div class="flex justify-between items-center"><label class="text-xs text-gray-500 font-semibold">Saksi (minimal ${min})</label>
            <button type="button" class="text-xs text-brandGreen hover:underline" data-action="add-witness"><i class="fa-solid fa-plus"></i> Tambah saksi</button></div>
          <div id="witnessList" class="space-y-2">${rows.join('')}</div>
        </div>
        ${modalButtons('Simpan Perubahan')}
      </form>`, async (form, fd) => {
      const body = Object.fromEntries(fd);
      await api('PUT', `/api/violations/${v.id}`, {
        jenis: body.jenis, points: Number(body.points), incidentDate: body.incidentDate, location: body.location,
        description: body.description, witnesses: readWitnesses(form),
        ...(approved ? { letterNumber: body.letterNumber, letterDate: body.letterDate } : {}),
      });
      closeModal(); toast(`Laporan #${v.id} diperbarui`); await refresh();
    });
  }

  function openViolationForm() {
    if (!state.members.length) { toast('Belum ada anggota', 'err'); return; }
    const min = state.vconfig?.minWitnesses ?? 2;
    const today = new Date().toISOString().slice(0, 10);
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-gavel text-red-600"></i> Laporan Pelanggaran</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Anggota terlapor</label><select name="memberId" class="input mt-1" required><option value="">— Pilih anggota —</option>${memberOptions()}</select></div>
        <div class="grid grid-cols-3 gap-3">
          <div class="col-span-2"><label class="text-xs text-gray-500">Jenis pelanggaran</label><input name="jenis" class="input mt-1" required maxlength="200" placeholder="cth: Tidak hadir rapat tanpa izin"></div>
          <div><label class="text-xs text-gray-500">Poin dikurangi</label><input type="number" name="points" min="1" max="1000" class="input mt-1" required></div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Tanggal kejadian</label><input type="date" name="incidentDate" class="input mt-1" required max="${today}" value="${today}"></div>
          <div><label class="text-xs text-gray-500">Tempat</label><input name="location" class="input mt-1" maxlength="200" placeholder="cth: Ruang OSIS"></div>
        </div>
        <div><label class="text-xs text-gray-500">Kronologi / keterangan</label><textarea name="description" rows="3" maxlength="2000" class="input mt-1"></textarea></div>
        <div class="space-y-2">
          <div class="flex justify-between items-center"><label class="text-xs text-gray-500 font-semibold">Saksi (minimal ${min})</label>
            <button type="button" class="text-xs text-brandGreen hover:underline" data-action="add-witness"><i class="fa-solid fa-plus"></i> Tambah saksi</button></div>
          <div id="witnessList" class="space-y-2">${Array.from({ length: min }, (_, i) => witnessRow(i)).join('')}</div>
        </div>
        <p class="text-xs text-amber-700 bg-amber-50 p-2 rounded">Poin baru dikurangi setelah laporan disetujui Pembina / Ketua / Calon Ketua OSIS.</p>
        ${modalButtons('Kirim Laporan', 'btn-danger')}
      </form>`, async (form, fd) => {
      const witnesses = readWitnesses(form);
      const body = Object.fromEntries(fd);
      await api('POST', '/api/violations', {
        memberId: Number(body.memberId), jenis: body.jenis, points: Number(body.points),
        incidentDate: body.incidentDate, location: body.location, description: body.description, witnesses,
      });
      closeModal(); toast('Laporan terkirim, menunggu persetujuan');
      await refresh();
    });
  }

  function openViolationDetail(id) {
    const v = state.violations.find((x) => x.id === Number(id));
    const [label, cls] = STATUS[v.status];
    const already = v.approvals.some((a) => a.user_id === state.me.id);
    const canDecide = isApprover() && v.status === 'pending' && v.reported_by !== state.me.id && !already;
    openModal(`<div class="flex items-start justify-between gap-2"><h3 class="text-lg font-bold text-gray-800">Laporan Pelanggaran #${v.id}</h3><span class="chip ${cls}">${label}</span></div>
      <dl class="text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-gray-500">Terlapor</dt><dd class="font-semibold">${esc(v.member_name)}${v.member_kelas ? `, Kelas ${esc(v.member_kelas)}` : ''}${v.member_division ? ` &middot; ${esc(v.member_division)}` : ''}</dd>
        <dt class="text-gray-500">Pelanggaran</dt><dd>${esc(v.jenis)}</dd>
        <dt class="text-gray-500">Poin</dt><dd class="text-red-600 font-bold">-${v.points}</dd>
        <dt class="text-gray-500">Waktu/Tempat</dt><dd>${fmtDay(v.incident_date)}${v.location ? `, ${esc(v.location)}` : ''}</dd>
        <dt class="text-gray-500">Pelapor</dt><dd>${esc(v.reporter_name)}</dd>
        ${v.letter_number ? `<dt class="text-gray-500">No. Surat</dt><dd>${esc(v.letter_number)}</dd>` : ''}
      </dl>
      ${v.description ? `<p class="text-sm bg-gray-50 p-3 rounded-lg whitespace-pre-line">${esc(v.description)}</p>` : ''}
      <div><p class="text-xs font-semibold text-gray-500 mb-1">Saksi</p><ol class="text-sm list-decimal pl-5">${v.witnesses.map((w) => `<li>${esc(w.name)}${w.info ? ` <span class="text-gray-400">(${esc(w.info)})</span>` : ''}</li>`).join('')}</ol></div>
      <div><p class="text-xs font-semibold text-gray-500 mb-1">Keputusan</p>${v.approvals.length ? `<ul class="text-sm space-y-1">${v.approvals.map((a) => `<li><i class="fa-solid ${a.decision === 'approve' ? 'fa-check text-brandGreen' : 'fa-xmark text-red-600'}"></i> ${esc(a.user_name)} <span class="text-gray-400">(${esc(a.roleLabel)}, ${fmtDate(a.created_at)})</span>${a.note ? `: ${esc(a.note)}` : ''}</li>`).join('')}</ul>` : '<p class="text-sm text-gray-400">Belum ada</p>'}</div>
      ${canDecide ? `<form class="space-y-2 border-t pt-3">
        <textarea name="note" rows="2" maxlength="500" class="input" placeholder="Catatan (wajib jika menolak)"></textarea>
        <div class="flex justify-end gap-2">
          <button type="submit" name="decision" value="reject" class="btn-ghost text-red-600">Tolak</button>
          <button type="submit" name="decision" value="approve" class="btn-primary">Setujui & Kurangi Poin</button>
        </div></form>` : ''}
      ${v.status === 'pending' && isApprover() && !canDecide ? `<p class="text-xs text-gray-400">${v.reported_by === state.me.id ? 'Anda adalah pelapor, sehingga tidak dapat menyetujui laporan ini.' : 'Anda sudah memberikan keputusan.'}</p>` : ''}
      <div class="flex justify-end gap-2 border-t pt-3">
        ${isAdmin() && v.status !== 'approved' ? `<button type="button" class="btn-ghost text-red-600" data-action="delete-violation" data-id="${v.id}">Hapus Laporan</button>` : ''}
        ${canEditViolation() ? `<button type="button" class="btn-ghost text-sky-700" data-action="edit-violation" data-id="${v.id}"><i class="fa-solid fa-pen"></i> Edit${v.status === 'approved' ? ' Surat' : ''}</button>` : ''}
        ${v.status === 'approved' ? `<a class="btn-primary" href="/surat/${v.id}" target="_blank" rel="noopener"><i class="fa-solid fa-print"></i> Cetak Surat</a>` : ''}
        <button type="button" class="btn-ghost" data-action="close-modal">Tutup</button>
      </div>`);
    const form = $('#modalBody form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const decision = e.submitter?.value;
        run(e.submitter, async () => {
          const r = await api('POST', `/api/violations/${v.id}/decision`, { decision, note: form.note.value });
          closeModal();
          toast(r.status === 'approved' ? `Disahkan. Surat No. ${r.letterNumber}` : r.status === 'rejected' ? 'Laporan ditolak' : `Persetujuan tercatat (${r.approvals}/${state.vconfig.requiredApprovals})`);
          await refresh();
        });
      });
    }
  }

  /* ---------- Barang ---------- */
  const CONDITION = {
    baik: ['Baik', 'bg-green-100 text-brandGreen'],
    rusak_ringan: ['Rusak ringan', 'bg-amber-100 text-amber-700'],
    rusak_berat: ['Rusak berat', 'bg-red-100 text-red-700'],
  };
  const conditionChip = (c) => { const [l, cls] = CONDITION[c] || CONDITION.baik; return `<span class="chip ${cls}">${l}</span>`; };

  function renderBarang() {
    const q = $('#searchBarang').value.trim().toLowerCase();
    const admin = isAdmin();
    const list = state.items.filter((i) => !q || `${i.name} ${i.category} ${i.location}`.toLowerCase().includes(q));
    $('#itemCount').textContent = state.items.length;
    $('#loanCount').textContent = state.activeLoans.length;
    $('#brokenCount').textContent = state.items.filter((i) => i.condition !== 'baik').length;
    $('#tableBarang').innerHTML = list.length ? list.map((i) => {
      const avail = i.quantity - i.borrowed;
      return `<tr class="hover:bg-gray-50">
        <td class="p-3"><div class="font-medium text-gray-800">${esc(i.name)}</div>${i.notes ? `<div class="text-xs text-gray-400">${esc(i.notes)}</div>` : ''}</td>
        <td class="p-3 text-gray-600">${esc(i.category || '-')}</td>
        <td class="p-3 text-right">${i.quantity} <span class="text-gray-400 text-xs">${esc(i.unit)}</span></td>
        <td class="p-3 text-right font-bold ${avail > 0 ? 'text-brandGreen' : 'text-red-600'}">${avail}</td>
        <td class="p-3">${conditionChip(i.condition)}</td>
        <td class="p-3 text-gray-600">${esc(i.location || '-')}</td>
        ${admin ? `<td class="p-3 text-center whitespace-nowrap">
          <button class="icon-btn text-sky-600 hover:bg-sky-50" title="Edit" data-action="edit-item" data-id="${i.id}"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus" data-action="delete-item" data-id="${i.id}"><i class="fa-solid fa-trash"></i></button>
        </td>` : ''}
      </tr>`;
    }).join('') : `<tr><td colspan="7" class="p-4 text-center text-gray-400">${q ? 'Tidak ada yang cocok' : 'Belum ada data barang'}</td></tr>`;

    const today = localISO();
    const staff = !!state.me;
    $('#listLoans').innerHTML = state.activeLoans.length ? state.activeLoans.map((l) => {
      const late = l.due_date && l.due_date < today;
      return `<div class="flex flex-col sm:flex-row sm:items-center gap-2 border rounded-lg p-3 ${late ? 'border-red-300 bg-red-50' : ''}">
        <div class="flex-1 min-w-0 text-sm">
          <p><b>${esc(l.borrower_name)}</b> meminjam <b>${l.quantity} &times; ${esc(l.item_name)}</b></p>
          <p class="text-xs text-gray-500">${l.purpose ? `${esc(l.purpose)} &middot; ` : ''}sejak ${fmtDay(l.loan_date)}${l.due_date ? ` &middot; kembali ${fmtDay(l.due_date)}` : ''}${late ? ' <b class="text-red-600">(terlambat)</b>' : ''}</p>
        </div>
        ${staff ? `<div class="flex gap-2 shrink-0">
          <button class="btn-primary" data-action="return-loan" data-id="${l.id}"><i class="fa-solid fa-rotate-left"></i> Kembalikan</button>
          ${isAdmin() ? `<button class="icon-btn text-red-600 hover:bg-red-50" title="Hapus catatan" data-action="delete-loan" data-id="${l.id}"><i class="fa-solid fa-trash"></i></button>` : ''}
        </div>` : ''}
      </div>`;
    }).join('') : '<p class="text-sm text-gray-400">Tidak ada barang yang sedang dipinjam</p>';

    $('#listReturned').innerHTML = state.returnedLoans.length ? state.returnedLoans.slice(0, 20).map((l) => `
      <div class="flex items-start justify-between gap-2 border-b last:border-0 py-2 text-sm">
        <div class="min-w-0"><p><b>${esc(l.borrower_name)}</b> &middot; ${l.quantity} &times; ${esc(l.item_name)}</p>
        <p class="text-xs text-gray-400">${fmtDay(l.loan_date)} &rarr; ${fmtDate(l.returned_at)}${l.return_note ? ` &middot; ${esc(l.return_note)}` : ''}</p></div>
        ${conditionChip(l.return_condition)}
      </div>`).join('') : '<p class="text-sm text-gray-400">Belum ada pengembalian</p>';
  }

  /* ---------- Piket ---------- */
  const DAYS = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const ATT = {
    hadir: ['Hadir', 'bg-green-100 text-brandGreen'], izin: ['Izin', 'bg-sky-100 text-sky-700'],
    sakit: ['Sakit', 'bg-amber-100 text-amber-700'], alpa: ['Alpa', 'bg-red-100 text-red-700'],
  };

  function renderPiket() {
    const admin = isAdmin();
    const todayDay = new Date().getDay();
    $('#gridPiket').innerHTML = DAYS.slice(1).map((name, idx) => {
      const day = idx + 1;
      const list = state.schedule.filter((s) => s.day === day);
      return `<div class="bg-white p-4 rounded-xl shadow-sm border ${day === todayDay ? 'border-brandGreen ring-2 ring-green-100' : ''}">
        <h3 class="font-bold text-gray-800 mb-2 flex items-center justify-between">${name}${day === todayDay ? '<span class="chip bg-green-100 text-brandGreen">Hari ini</span>' : ''}</h3>
        ${list.length ? `<ul class="space-y-1 text-sm">${list.map((s) => `<li class="flex items-center justify-between gap-2">
          <span class="truncate">${esc(s.member_name)} <span class="text-gray-400 text-xs">${s.kelas ? `(${esc(s.kelas)})` : ''}${s.task ? ` &middot; ${esc(s.task)}` : ''}</span></span>
          ${admin ? `<button class="icon-btn text-red-600 hover:bg-red-50 shrink-0" title="Hapus dari jadwal" data-action="delete-piket" data-id="${s.id}"><i class="fa-solid fa-xmark"></i></button>` : ''}
        </li>`).join('')}</ul>` : '<p class="text-xs text-gray-400">Belum ada petugas</p>'}
      </div>`;
    }).join('');
    renderAttendance();
    $('#tableRecap').innerHTML = state.recap.length ? state.recap.map((r) => `<tr>
      <td class="p-2">${esc(r.member_name)}</td><td class="p-2 text-center text-brandGreen font-semibold">${r.hadir}</td>
      <td class="p-2 text-center">${r.izin}</td><td class="p-2 text-center">${r.sakit}</td>
      <td class="p-2 text-center ${r.alpa ? 'text-red-600 font-semibold' : ''}">${r.alpa}</td></tr>`).join('')
      : '<tr><td colspan="5" class="p-3 text-center text-gray-400">Belum ada absensi</td></tr>';
  }

  function renderAttendance() {
    const a = state.attendance;
    if (!a || state.attDirty) return;
    $('#piketDayName').textContent = `· ${a.dayName}, ${fmtDay(a.date)}`;
    const staff = !!state.me;
    const future = a.date > localISO();
    $('#saveAttendanceBtn').disabled = future || !a.records.length;
    $('#listAttendance').innerHTML = a.records.length ? a.records.map((r) => {
      const cur = r.attendance;
      const control = staff && !future
        ? `<div class="flex flex-wrap gap-1">${['', ...Object.keys(ATT)].map((k) => `<label class="cursor-pointer"><input type="radio" class="sr-only peer" name="st_${r.member_id}" value="${k}" ${(cur?.status || '') === k ? 'checked' : ''}>
            <span class="chip border peer-checked:border-brandGreen peer-checked:ring-1 peer-checked:ring-brandGreen ${k ? ATT[k][1] : 'bg-gray-50 text-gray-500'}">${k ? ATT[k][0] : 'Belum'}</span></label>`).join('')}
           <input name="note_${r.member_id}" maxlength="200" class="input py-1 text-xs mt-1" placeholder="Catatan (opsional)" value="${esc(cur?.note || '')}"></div>`
        : (cur ? `<span class="chip ${ATT[cur.status][1]}">${ATT[cur.status][0]}</span>${cur.note ? ` <span class="text-xs text-gray-400">${esc(cur.note)}</span>` : ''}` : '<span class="text-xs text-gray-400">Belum diabsen</span>');
      return `<div class="py-2 flex flex-col sm:flex-row sm:items-center gap-2" data-member="${r.member_id}">
        <div class="flex-1 min-w-0"><b>${esc(r.member_name)}</b> <span class="text-xs text-gray-400">${r.kelas ? `(${esc(r.kelas)})` : ''}${r.task ? ` &middot; ${esc(r.task)}` : ''}</span></div>
        <div class="sm:w-80">${control}</div>
      </div>`;
    }).join('') : `<p class="text-gray-400 py-2">${a.day === 7 ? 'Hari Minggu tidak ada jadwal piket.' : 'Tidak ada petugas piket terjadwal untuk hari ini.'}</p>`;
  }

  function openItemForm(id) {
    const i = id ? state.items.find((x) => x.id === Number(id)) : { name: '', category: '', quantity: 1, unit: 'buah', condition: 'baik', location: '', notes: '' };
    const cats = [...new Set(state.items.map((x) => x.category).filter(Boolean))].sort();
    openModal(`<h3 class="text-lg font-bold text-gray-800">${id ? 'Edit' : 'Tambah'} Barang</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Nama barang</label><input name="name" class="input mt-1" required maxlength="120" value="${esc(i.name)}" placeholder="cth: Sound system portable"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Kategori</label><input name="category" list="itemCats" class="input mt-1" maxlength="60" value="${esc(i.category)}" placeholder="cth: Elektronik"><datalist id="itemCats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div><label class="text-xs text-gray-500">Lokasi</label><input name="location" class="input mt-1" maxlength="120" value="${esc(i.location)}" placeholder="cth: Ruang OSIS"></div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="text-xs text-gray-500">Jumlah</label><input type="number" name="quantity" min="${id ? i.borrowed : 0}" max="100000" class="input mt-1" required value="${i.quantity}"></div>
          <div><label class="text-xs text-gray-500">Satuan</label><input name="unit" class="input mt-1" maxlength="20" value="${esc(i.unit)}"></div>
          <div><label class="text-xs text-gray-500">Kondisi</label><select name="condition" class="input mt-1">${Object.entries(CONDITION).map(([k, [l]]) => `<option value="${k}" ${i.condition === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
        <div><label class="text-xs text-gray-500">Catatan</label><textarea name="notes" rows="2" maxlength="500" class="input mt-1">${esc(i.notes)}</textarea></div>
        ${modalButtons('Simpan')}
      </form>`, async (_f, fd) => {
      const body = Object.fromEntries(fd);
      if (id) await api('PUT', `/api/items/${id}`, body); else await api('POST', '/api/items', body);
      closeModal(); toast(id ? 'Barang diperbarui' : 'Barang ditambahkan'); await refresh();
    });
  }

  function openLoanForm() {
    const avail = state.items.filter((i) => i.quantity - i.borrowed > 0);
    if (!avail.length) { toast('Tidak ada barang yang tersedia untuk dipinjam', 'err'); return; }
    const today = localISO();
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-hand-holding text-brandGold"></i> Catat Peminjaman</h3>
      <form class="space-y-3">
        <div class="grid grid-cols-3 gap-3">
          <div class="col-span-2"><label class="text-xs text-gray-500">Barang</label><select name="itemId" class="input mt-1" required><option value="">— Pilih barang —</option>${avail.map((i) => `<option value="${i.id}">${esc(i.name)} (tersedia ${i.quantity - i.borrowed} ${esc(i.unit)})</option>`).join('')}</select></div>
          <div><label class="text-xs text-gray-500">Jumlah</label><input type="number" name="quantity" min="1" value="1" class="input mt-1" required></div>
        </div>
        <div><label class="text-xs text-gray-500">Peminjam</label><select name="memberId" class="input mt-1"><option value="">— Bukan anggota OSIS (isi nama di bawah) —</option>${memberOptions()}</select></div>
        <input name="borrowerName" class="input" maxlength="120" placeholder="Nama peminjam lain (cth: Pak Budi, Guru Olahraga)">
        <div><label class="text-xs text-gray-500">Keperluan</label><input name="purpose" class="input mt-1" maxlength="300" placeholder="cth: Acara class meeting"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Tanggal pinjam</label><input type="date" name="loanDate" class="input mt-1" value="${today}" required></div>
          <div><label class="text-xs text-gray-500">Rencana kembali</label><input type="date" name="dueDate" class="input mt-1" min="${today}"></div>
        </div>
        ${modalButtons('Simpan')}
      </form>`, async (_f, fd) => {
      await api('POST', '/api/loans', Object.fromEntries(fd));
      closeModal(); toast('Peminjaman dicatat'); await refresh();
    });
  }

  function openReturnForm(id) {
    const l = state.activeLoans.find((x) => x.id === Number(id));
    openModal(`<h3 class="text-lg font-bold text-gray-800">Pengembalian Barang</h3>
      <p class="text-sm text-gray-600"><b>${esc(l.borrower_name)}</b> mengembalikan <b>${l.quantity} &times; ${esc(l.item_name)}</b></p>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Kondisi saat dikembalikan</label><select name="condition" class="input mt-1">${Object.entries(CONDITION).map(([k, [lb]]) => `<option value="${k}">${lb}</option>`).join('')}</select></div>
        <input name="note" class="input" maxlength="300" placeholder="Catatan (opsional)">
        <p class="text-xs text-gray-400">Jika barang rusak, ubah juga kondisi barang lewat tombol edit di daftar barang.</p>
        ${modalButtons('Konfirmasi Kembali')}
      </form>`, async (_f, fd) => {
      await api('POST', `/api/loans/${id}/return`, Object.fromEntries(fd));
      closeModal(); toast('Barang dikembalikan'); await refresh();
    });
  }

  function openPiketForm() {
    if (!state.members.length) { toast('Belum ada anggota', 'err'); return; }
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-broom text-brandGreen"></i> Tambah Petugas Piket</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Hari</label><select name="day" class="input mt-1" required>${DAYS.slice(1).map((d, i) => `<option value="${i + 1}">${d}</option>`).join('')}</select></div>
        <div><label class="text-xs text-gray-500">Anggota</label><select name="memberId" class="input mt-1" required><option value="">— Pilih anggota —</option>${memberOptions()}</select></div>
        <div><label class="text-xs text-gray-500">Tugas (opsional)</label><input name="task" class="input mt-1" maxlength="120" placeholder="cth: Kebersihan ruang OSIS"></div>
        ${modalButtons('Tambah')}
      </form>`, async (form, fd) => {
      await api('POST', '/api/piket', Object.fromEntries(fd));
      form.memberId.value = ''; toast('Petugas piket ditambahkan'); await refresh();
    });
  }

  /* ---------- Form tambah/edit per menu ---------- */
  const divisionOptions = (selected, withEmpty) => `${withEmpty ? '<option value="">Tanpa Divisi</option>' : ''}${state.divisions.map((d) => `<option value="${d.id}" ${d.id === Number(selected) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}`;

  function openMemberForm() {
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-user-plus text-brandGreen"></i> Tambah Anggota</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Nama</label><input name="name" class="input mt-1" required maxlength="120"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-xs text-gray-500">Kelas</label><input name="kelas" class="input mt-1" maxlength="20" placeholder="cth: X / XI"></div>
          <div><label class="text-xs text-gray-500">Poin awal</label><input type="number" name="points" class="input mt-1" value="0" required></div>
        </div>
        <div><label class="text-xs text-gray-500">Divisi</label><select name="divisionId" class="input mt-1">${divisionOptions(null, true)}</select></div>
        <div><label class="text-xs text-gray-500">Jabatan</label><input name="jabatan" class="input mt-1" value="Anggota" maxlength="60"></div>
        ${modalButtons('Tambah')}
      </form>`, async (form, fd) => {
      await api('POST', '/api/members', Object.fromEntries(fd));
      toast(`${fd.get('name')} ditambahkan`);
      form.reset(); form.jabatan.value = 'Anggota'; form.points.value = 0; form.name.focus();
      await refresh();
    });
  }

  function openImport() {
    openModal(`<h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-file-excel text-brandGreen"></i> Import Anggota dari Excel</h3>
      <p class="text-xs text-gray-500">Kolom yang dibaca: <b>Nama</b> (wajib), Kelas, Divisi, Jabatan, Poin. Anggota baru dibuat otomatis; divisi yang belum ada juga dibuat otomatis.</p>
      <form class="space-y-3">
        <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="block w-full text-sm text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-green-50 file:text-brandGreen file:font-medium" required>
        <label class="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" name="update" class="rounded"> Perbarui divisi/jabatan anggota yang sudah ada</label>
        <a href="/api/import/template" class="text-xs text-brandGreen hover:underline"><i class="fa-solid fa-download"></i> Unduh template</a>
        ${modalButtons('Pratinjau Import')}
      </form>`, (form) => handleImport(form));
  }

  function openDivisionForm(id) {
    const d = id ? state.divisions.find((x) => x.id === Number(id)) : { name: '' };
    openModal(`<h3 class="text-lg font-bold text-gray-800">${id ? 'Ganti Nama Divisi' : 'Tambah Divisi'}</h3>
      <form class="space-y-3">
        <input name="name" class="input" required maxlength="80" placeholder="Nama divisi" value="${esc(d.name)}">
        ${modalButtons(id ? 'Simpan' : 'Tambah')}
      </form>`, async (_f, fd) => {
      if (id) await api('PUT', `/api/divisions/${id}`, Object.fromEntries(fd)); else await api('POST', '/api/divisions', Object.fromEntries(fd));
      closeModal(); toast(id ? 'Nama divisi diperbarui' : 'Divisi ditambahkan'); await refresh();
    });
  }

  function openProgramForm(id) {
    if (!state.divisions.length) { toast('Tambahkan divisi terlebih dahulu', 'err'); return; }
    const p = id ? state.programs.find((x) => x.id === Number(id)) : { name: '', division_id: state.divisions[0].id, status: 'belum', note: '' };
    openModal(`<h3 class="text-lg font-bold text-gray-800">${id ? 'Edit' : 'Tambah'} Program Kerja</h3>
      <form class="space-y-3">
        <div><label class="text-xs text-gray-500">Divisi</label><select name="divisionId" class="input mt-1" required>${divisionOptions(p.division_id)}</select></div>
        <div><label class="text-xs text-gray-500">Nama program kerja</label><input name="name" class="input mt-1" required maxlength="200" value="${esc(p.name)}"></div>
        <div><label class="text-xs text-gray-500">Status pelaksanaan</label>
          <div class="grid grid-cols-3 gap-2 mt-1">${Object.entries(PROKER).map(([k, [label]]) => `<label class="flex items-center gap-2 border rounded-lg p-2 cursor-pointer text-sm has-[:checked]:border-brandGreen has-[:checked]:bg-green-50"><input type="radio" name="status" value="${k}" ${p.status === k ? 'checked' : ''}> ${label}</label>`).join('')}</div></div>
        <div><label class="text-xs text-gray-500">Keterangan (opsional)</label><textarea name="note" rows="2" maxlength="500" class="input mt-1" placeholder="cth: Dilaksanakan 12 Okt 2026 / ditunda karena ujian">${esc(p.note)}</textarea></div>
        ${modalButtons(id ? 'Simpan' : 'Tambah')}
      </form>`, async (form, fd) => {
      if (id) {
        await api('PUT', `/api/programs/${id}`, Object.fromEntries(fd));
        closeModal(); toast('Proker diperbarui');
      } else {
        await api('POST', '/api/programs', Object.fromEntries(fd));
        toast('Proker ditambahkan'); form.name.value = ''; form.note.value = ''; form.name.focus();
      }
      await refresh();
    });
  }

  function openUserForm() {
    openModal(`<h3 class="text-lg font-bold text-gray-800">Tambah Akun Pengelola</h3>
      <form class="space-y-3">
        <input type="text" name="name" placeholder="Nama lengkap" class="input" required maxlength="120">
        <input type="text" name="username" placeholder="Username" class="input" required pattern="[a-z0-9._\-]{3,32}" title="3-32 karakter: huruf kecil, angka, titik, minus, garis bawah" autocomplete="off">
        <select name="role" class="input" required>
          <option value="pembina">Pembina OSIS</option>
          <option value="ketua">Ketua OSIS</option>
          <option value="calon_ketua">Calon Ketua OSIS</option>
          <option value="admin">Admin</option>
        </select>
        <input type="password" name="password" placeholder="Password (min. 8)" class="input" required minlength="8" autocomplete="new-password">
        ${modalButtons('Buat Akun')}
      </form>`, async (_f, fd) => {
      await api('POST', '/api/users', Object.fromEntries(fd));
      closeModal(); toast('Akun dibuat'); await refresh();
    });
  }

  function openPassword() {
    openModal(`<h3 class="text-lg font-bold text-gray-800">Ganti Password</h3>
      <form class="space-y-3">
        <input type="password" name="oldPassword" class="input" placeholder="Password lama" required autocomplete="current-password">
        <input type="password" name="newPassword" class="input" placeholder="Password baru (min. 8)" minlength="8" required autocomplete="new-password">
        ${modalButtons('Simpan')}
      </form>`, async (_f, fd) => {
      await api('POST', '/api/auth/password', Object.fromEntries(fd));
      closeModal(); toast('Password diganti. Sesi di perangkat lain otomatis keluar.');
    });
  }

  /* ---------------- Events ---------------- */
  function bindForm(id, fn) {
    const form = document.getElementById(id);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      run(form.querySelector('[type=submit]'), () => fn(form, new FormData(form)));
    });
  }

  function bind() {
    $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });
    $('#searchAnggota').addEventListener('input', renderAnggota);
    $('#violationFilter').addEventListener('change', renderViolations);
    $('#prokerFilter').addEventListener('change', renderProker);
    $('#panelNav').addEventListener('click', (e) => { const b = e.target.closest('[data-sub]'); if (b) switchSub(b.dataset.sub); });
    $('#settingsForm').addEventListener('input', (e) => { e.currentTarget.dataset.dirty = '1'; updateLetterPreview(); });
    $('#searchBarang').addEventListener('input', renderBarang);
    $('#piketDate').value = localISO();
    $('#piketDate').addEventListener('change', () => run(null, async () => { state.attDirty = false; await loadPiket(); renderPiket(); }));
    $('#attendanceForm').addEventListener('change', () => { state.attDirty = true; });
    $('#historyFilter').addEventListener('change', () => run(null, async () => { await loadHistory(); renderRiwayat(); }));
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const { action, id } = el.dataset;
      const actions = {
        'close-modal': closeModal,
        points: () => openPoints(id),
        'edit-member': () => openEditMember(id),
        'member-history': () => openMemberHistory(id),
        'delete-member': () => { const m = memberById(id); confirmModal('Hapus Anggota', `Hapus <b>${esc(m.name)}</b>? Riwayatnya tetap tersimpan.`, 'Hapus', async () => { await api('DELETE', `/api/members/${id}`); toast('Anggota dihapus'); await refresh(); }); },
        'delete-program': () => { const p = state.programs.find((x) => x.id === Number(id)); confirmModal('Hapus Program Kerja', `Hapus proker <b>${esc(p.name)}</b>?`, 'Hapus', async () => { await api('DELETE', `/api/programs/${id}`); toast('Proker dihapus'); await refresh(); }); },
        'open-member-form': openMemberForm,
        'open-import': openImport,
        'open-division-form': () => openDivisionForm(),
        'edit-division': () => openDivisionForm(id),
        'open-program-form': () => openProgramForm(),
        'edit-program': () => openProgramForm(id),
        'open-user-form': openUserForm,
        'edit-violation': () => openViolationEdit(id),
        'delete-division': () => {
          const d = state.divisions.find((x) => x.id === Number(id));
          if (!d) return;
          confirmModal('Hapus Divisi', `Hapus <b>${esc(d.name)}</b>? ${d.member_count} anggota akan menjadi "Tanpa Divisi" dan proker divisi ini ikut terhapus.`, 'Hapus', async () => { await api('DELETE', `/api/divisions/${d.id}`); toast('Divisi dihapus'); await refresh(); });
        },
        'delete-user': () => { const u = state.users.find((x) => x.id === Number(id)); confirmModal('Hapus Akun', `Hapus akun <b>${esc(u.name)}</b> (${esc(u.roleLabel)})?`, 'Hapus', async () => { await api('DELETE', `/api/users/${id}`); toast('Akun dihapus'); await refresh(); }); },
        'open-violation-form': openViolationForm,
        'violation-detail': () => openViolationDetail(id),
        'delete-violation': () => confirmModal('Hapus Laporan', `Hapus laporan #${esc(id)}?`, 'Hapus', async () => { await api('DELETE', `/api/violations/${id}`); toast('Laporan dihapus'); await refresh(); }),
        'add-witness': () => { const list = $('#witnessList'); list.insertAdjacentHTML('beforeend', witnessRow(list.children.length + Date.now())); },
        'remove-witness': () => el.closest('.witness').remove(),
        'open-password': openPassword,
        'open-item-form': () => openItemForm(),
        'edit-item': () => openItemForm(id),
        'delete-item': () => { const i = state.items.find((x) => x.id === Number(id)); confirmModal('Hapus Barang', `Hapus <b>${esc(i.name)}</b> dari daftar barang?`, 'Hapus', async () => { await api('DELETE', `/api/items/${id}`); toast('Barang dihapus'); await refresh(); }); },
        'open-loan-form': openLoanForm,
        'return-loan': () => openReturnForm(id),
        'delete-loan': () => confirmModal('Hapus Catatan Peminjaman', 'Hapus catatan peminjaman ini? Stok tersedia akan kembali seperti sebelum dipinjam.', 'Hapus', async () => { await api('DELETE', `/api/loans/${id}`); toast('Catatan dihapus'); await refresh(); }),
        'open-piket-form': openPiketForm,
        'delete-piket': () => { const p = state.schedule.find((x) => x.id === Number(id)); confirmModal('Hapus dari Jadwal', `Hapus <b>${esc(p.member_name)}</b> dari jadwal piket hari ${DAYS[p.day]}?`, 'Hapus', async () => { await api('DELETE', `/api/piket/${id}`); toast('Jadwal diperbarui'); await refresh(); }); },
        logout: () => run(el, async () => { await api('POST', '/api/auth/logout'); state.me = null; applyRole(); await refresh(); toast('Anda telah keluar'); }),
      };
      if (actions[action]) { e.preventDefault(); actions[action](); }
    });

    bindForm('loginForm', async (form, fd) => {
      const r = await api('POST', '/api/auth/login', Object.fromEntries(fd));
      state.me = r.user; form.reset(); applyRole(); await refresh();
      toast(`Selamat datang, ${r.user.name}`);
    });
    bindForm('settingsForm', async (form, fd) => {
      state.settings = await api('PUT', '/api/settings', Object.fromEntries(fd));
      state.vconfig = null; form.dataset.dirty = '';
      toast('Pengaturan disimpan'); await refresh();
    });
    bindForm('attendanceForm', async (form) => {
      const a = state.attendance;
      const records = a.records.map((r) => ({
        memberId: r.member_id,
        status: form.querySelector(`input[name="st_${r.member_id}"]:checked`)?.value || '',
        note: form.querySelector(`[name="note_${r.member_id}"]`)?.value || '',
      }));
      await api('PUT', '/api/piket/attendance', { date: a.date, records });
      state.attDirty = false; toast('Absensi piket disimpan'); await refresh();
    });
    bindForm('resetForm', async (form, fd) => {
      const body = Object.fromEntries(fd);
      if (body.confirm !== 'RESET') throw new Error('Ketik RESET (huruf besar) untuk konfirmasi');
      const r = await api('POST', '/api/members/reset-points', body);
      form.reset(); toast(`Poin ${r.affected} anggota direset ke 0`); await refresh();
    });
  }

  async function init() {
    bind();
    let tab = 'dashboard';
    try { tab = sessionStorage.getItem('ep_tab') || tab; state.sub = sessionStorage.getItem('ep_sub'); } catch (_) { /* abaikan */ }
    try { state.me = (await api('GET', '/api/auth/me')).user; } catch (_) { state.me = null; }
    applyRole();
    switchTab(document.getElementById(`tab-${tab}`) && (tab !== 'pelanggaran' || state.me) ? tab : 'dashboard');
    try { await refresh(); } catch (e) { toast(e.message, 'err'); }
    // Segarkan data publik berkala agar anggota melihat perubahan terbaru.
    setInterval(() => { if (document.visibilityState === 'visible' && $('#modal').classList.contains('hidden')) refresh().catch(() => {}); }, 30000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
