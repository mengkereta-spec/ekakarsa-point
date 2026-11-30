(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (d) => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const date = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const box = document.getElementById('letter');

  async function load() {
    const id = location.pathname.split('/').pop();
    const res = await fetch(`/api/violations/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    const v = await res.json().catch(() => ({}));
    if (res.status === 401) { box.innerHTML = '<p class="text-center py-20">Silakan masuk sebagai pengelola terlebih dahulu untuk melihat surat ini.</p>'; return; }
    if (!res.ok) { box.innerHTML = `<p class="text-center py-20">${esc(v.error || 'Surat tidak ditemukan.')}</p>`; return; }
    if (v.status !== 'approved') { box.innerHTML = '<p class="text-center py-20">Surat hanya tersedia untuk laporan yang sudah disahkan.</p>'; return; }
    document.title = `Surat Keterangan Pelanggaran ${v.letter_number}`;
    const lh = v.letterhead || { name: v.schoolName, address: '', city: '' };
    const sigBlock = (sig, top) => `<div class="sig flex flex-col">
        <p>${top}</p><p>${esc(sig.title)}</p>
        <p class="mt-20 font-bold underline">${sig.name ? esc(sig.name) : '(.................................)'}</p>
        ${sig.idNumber ? `<p class="text-[11pt]">${esc(sig.idNumber)}</p>` : ''}
      </div>`;
    const [left, right] = v.signatures;
    box.innerHTML = `
      <header class="kop flex items-center gap-4 border-b-4 border-double border-black pb-3 mb-6">
        <img src="/img/logo-osis.png" alt="Logo OSIS" class="kop-logo">
        <div class="flex-1 text-center">
          <h1 class="text-xl font-bold uppercase leading-tight">${esc(lh.name)}</h1>
          ${lh.address ? `<p class="text-[10.5pt] leading-snug mt-1">${esc(lh.address)}</p>` : ''}
        </div>
        <img src="/img/logo-sekolah.png" alt="Logo Sekolah" class="kop-logo">
      </header>
      <div class="text-center mb-6">
        <h2 class="text-lg font-bold underline uppercase">Surat Keterangan Pelanggaran</h2>
        <p>Nomor: ${esc(v.letter_number)}</p>
      </div>
      <p class="mb-3">Yang bertanda tangan di bawah ini menerangkan bahwa pengurus OSIS:</p>
      <table class="data mb-4 ml-6"><tbody>
        <tr><td class="w-40">Nama</td><td>:</td><td><b>${esc(v.member_name)}</b></td></tr>
        <tr><td>Kelas</td><td>:</td><td>${esc(v.member_kelas || '-')}</td></tr>
        <tr><td>Divisi</td><td>:</td><td>${esc(v.member_division || '-')}</td></tr>
      </tbody></table>
      <p class="mb-3">telah terbukti melakukan pelanggaran dengan rincian sebagai berikut:</p>
      <table class="data mb-4 ml-6"><tbody>
        <tr><td class="w-40">Jenis pelanggaran</td><td>:</td><td>${esc(v.jenis)}</td></tr>
        <tr><td>Hari, tanggal</td><td>:</td><td>${day(v.incident_date)}</td></tr>
        <tr><td>Tempat</td><td>:</td><td>${esc(v.location || '-')}</td></tr>
        <tr><td>Pengurangan poin</td><td>:</td><td><b>${v.points} poin</b></td></tr>
        ${v.description ? `<tr><td>Kronologi</td><td>:</td><td class="whitespace-pre-line">${esc(v.description)}</td></tr>` : ''}
      </tbody></table>
      <p class="mb-2">Pelanggaran tersebut disaksikan oleh:</p>
      <ol class="list-decimal ml-12 mb-4">${v.witnesses.map((w) => `<li>${esc(w.name)}${w.info ? ` (${esc(w.info)})` : ''}</li>`).join('')}</ol>
      <p class="mb-8 text-justify">Laporan ini dibuat oleh ${esc(v.reporter_name)} dan telah disahkan pada ${date(v.decided_at)}. Pengurangan poin telah dicatat dalam sistem. Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
      <div class="grid grid-cols-2 gap-10 text-center mt-6">
        ${sigBlock(left, 'Mengetahui,')}
        ${sigBlock(right, `${lh.city ? `${esc(lh.city)}, ` : ''}${date(v.decided_at)}`)}
      </div>
      <p class="text-[9pt] text-gray-500 mt-10">Dokumen dibuat otomatis oleh Ekakarsa Point &middot; ID laporan #${v.id}</p>`;
  }

  document.getElementById('printBtn').addEventListener('click', () => window.print());
  load().catch(() => { box.innerHTML = '<p class="text-center py-20">Gagal memuat surat.</p>'; });
})();
