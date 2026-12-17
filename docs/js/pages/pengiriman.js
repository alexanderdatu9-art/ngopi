/* ============================================================
 *  Pengiriman : jadwal antar, berangkat, selesai/gagal,
 *               surat jalan, kabari pelanggan via WhatsApp
 * ============================================================ */

function badgeKirim(s) {
  const m = { MENUNGGU: ['warn', 'Perlu diantar'], DIKIRIM: ['info', 'Dalam perjalanan'], SELESAI: ['ok', 'Diterima'], BATAL: ['muted', 'Batal'] }[s] || ['muted', s];
  return `<span class="badge badge-${m[0]}">${esc(m[1])}</span>`;
}

function labelJadwal(tgl) {
  const today = todayStr();
  const besok = new Date(); besok.setDate(besok.getDate() + 1);
  const b = besok.getFullYear() + '-' + pad2(besok.getMonth() + 1) + '-' + pad2(besok.getDate());
  if (tgl === today) return '<span class="badge badge-info">Hari ini</span>';
  if (tgl === b) return '<span class="badge badge-muted">Besok</span>';
  if (tgl < today) return `<span class="badge badge-danger">Terlambat · ${fmtTgl(tgl, false)}</span>`;
  return `<span class="badge badge-muted">${fmtTgl(tgl, false)}</span>`;
}

Pages.pengiriman = async function (el) {
  let tab = 'MENUNGGU';
  let list = [];
  const admin = isAdmin();

  el.innerHTML = `
    <div class="tabs" id="kr-tabs">
      <button data-t="MENUNGGU">Perlu diantar</button>
      <button data-t="DIKIRIM">Di perjalanan</button>
      <button data-t="SELESAI">Selesai</button>
    </div>
    <div class="search-row"><input id="kr-q" type="search" placeholder="Cari nama / alamat / no nota / sopir..."></div>
    <div id="kr-list"></div>`;
  setActions(`<button class="icon-btn" id="kr-refresh" title="Muat ulang">⟳</button>`);

  const load = async () => {
    list = await API.call('pengirimanList', {}, { text: 'Memuat pengiriman...' });
    render();
  };

  const render = () => {
    const count = s => list.filter(k => s === 'SELESAI' ? (k.status === 'SELESAI' || k.status === 'BATAL') : k.status === s).length;
    $$('#kr-tabs button', el).forEach(b => {
      b.classList.toggle('active', b.dataset.t === tab);
      const n = count(b.dataset.t);
      b.textContent = { MENUNGGU: 'Perlu diantar', DIKIRIM: 'Di perjalanan', SELESAI: 'Selesai' }[b.dataset.t] + (n && b.dataset.t !== 'SELESAI' ? ` (${n})` : '');
    });
    const q = $('#kr-q', el).value.trim().toLowerCase();
    let rows = list.filter(k => tab === 'SELESAI' ? (k.status === 'SELESAI' || k.status === 'BATAL') : k.status === tab);
    if (q) rows = rows.filter(k => [k.nama, k.alamat, k.transaksi_id, k.id, k.sopir, k.barang, k.hp].some(v => String(v || '').toLowerCase().includes(q)));
    if (tab === 'SELESAI') rows = rows.slice().reverse();
    const today = todayStr();
    $('#kr-list', el).innerHTML = rows.length ? rows.map(k => `
      <div class="kcard ${(k.status === 'MENUNGGU' || k.status === 'DIKIRIM') && k.jadwal < today ? 'telat' : ''}" data-id="${esc(k.id)}">
        <div class="kcard-head">
          <div><b>${esc(k.nama)}</b> ${k.status === 'MENUNGGU' ? labelJadwal(k.jadwal) : badgeKirim(k.status)}
            <div class="muted small">${esc(k.id)} · nota <a href="#" data-nota>${esc(k.transaksi_id)}</a></div></div>
          ${k.sisa > 0 ? `<div class="right"><div class="small muted">Tagih saat tiba</div><b class="text-warn">${rp(k.sisa)}</b></div>`
            : `<span class="badge badge-ok">Lunas</span>`}
        </div>
        <div class="kline">📍 ${esc(k.alamat)} <a href="${mapsUrl(k.alamat)}" target="_blank" rel="noopener">Maps ↗</a></div>
        ${k.hp ? `<div class="kline">📞 <a href="tel:${esc(k.hp)}">${esc(k.hp)}</a></div>` : ''}
        <div class="kline">📦 ${esc(k.barang)}</div>
        ${k.catatan ? `<div class="kline muted">📝 ${esc(k.catatan)}</div>` : ''}
        ${k.sopir ? `<div class="kline muted">🚚 Sopir: ${esc(k.sopir)}${k.waktu_kirim ? ' · berangkat ' + fmtTgl(k.waktu_kirim) : ''}</div>` : ''}
        ${k.status === 'SELESAI' ? `<div class="kline text-ok">✅ Diterima ${esc(k.penerima || '')} · ${fmtTgl(k.waktu_selesai)}${k.catatan_selesai ? ' · ' + esc(k.catatan_selesai) : ''}</div>` : ''}
        ${k.status === 'BATAL' ? `<div class="kline muted">✕ ${esc(k.catatan_selesai)}</div>` : ''}
        <div class="kcard-actions">
          ${k.status === 'MENUNGGU' ? `<button class="btn btn-sm btn-primary" data-a="berangkat">🚚 Berangkat</button>` : ''}
          ${k.status === 'DIKIRIM' ? `<button class="btn btn-sm btn-primary" data-a="selesai">✅ Sudah diterima</button>
             <button class="btn btn-sm" data-a="gagal">↩ Gagal antar</button>` : ''}
          ${k.status === 'MENUNGGU' || k.status === 'DIKIRIM' ? `<button class="btn btn-sm" data-a="ubah">✎ Ubah</button>` : ''}
          <button class="btn btn-sm" data-a="sj">📄 Surat Jalan</button>
          ${k.hp ? `<button class="btn btn-sm" data-a="wa">💬 WA</button>` : ''}
        </div>
      </div>`).join('')
      : emptyState({ MENUNGGU: 'Tidak ada barang yang perlu diantar', DIKIRIM: 'Tidak ada pengiriman di perjalanan', SELESAI: 'Belum ada pengiriman selesai' }[tab], '🚚');
  };

  const update = async (k, data, pesan) => {
    await API.call('pengirimanUpdate', Object.assign({ id: k.id }, data), { text: 'Menyimpan...' });
    toast(pesan);
    await load();
  };

  const waText = (k, jenis) => {
    const S = App.settings;
    if (jenis === 'berangkat') {
      return `Halo ${k.nama}, pesanan Anda dari *${S.nama_toko || 'UD. HIKAM'}* sedang dalam perjalanan 🚚\n\n` +
        `📦 ${k.barang}\n📍 ${k.alamat}${k.sopir ? `\nSopir: ${k.sopir}` : ''}` +
        (k.sisa > 0 ? `\n\nSisa pembayaran saat barang tiba: *${rp(k.sisa)}*` : '') + '\n\nTerima kasih 🙏';
    }
    return `Halo ${k.nama}, kami dari *${S.nama_toko || 'UD. HIKAM'}* akan mengantar pesanan Anda pada ${fmtTgl(k.jadwal, false)}.\n\n` +
      `📦 ${k.barang}\n📍 ${k.alamat}\n\nMohon konfirmasi apakah ada orang di rumah. Terima kasih 🙏`;
  };

  /* ---- aksi ---- */
  const berangkat = k => {
    const sopirLama = [...new Set(list.map(x => x.sopir).filter(Boolean))];
    const m = modal({
      title: 'Berangkat antar',
      body: `<form id="kf-b">
        <p><b>${esc(k.nama)}</b><br><span class="muted small">${esc(k.alamat)}</span></p>
        <label>Nama sopir / pengantar<input name="sopir" list="kf-sopir" value="${esc(k.sopir || App.user.nama)}" autofocus>
          <datalist id="kf-sopir">${sopirLama.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
        ${k.hp ? `<label class="check"><input type="checkbox" name="wa" checked> Kabari pelanggan via WhatsApp</label>` : ''}
      </form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>🚚 Berangkat</button>`
    });
    $('[data-ok]', m.el).onclick = async () => {
      const f = $('#kf-b', m.el);
      try {
        const sopir = f.sopir.value.trim();
        const kabari = f.wa && f.wa.checked;
        m.close();
        await update(k, { aksi: 'berangkat', sopir }, 'Status: dalam perjalanan');
        if (kabari) openWA(k.hp, waText(Object.assign({}, k, { sopir }), 'berangkat'));
      } catch (e) { showError(e); }
    };
  };

  const selesai = k => {
    const m = modal({
      title: 'Barang sudah diterima',
      body: `<form id="kf-s">
        <p><b>${esc(k.transaksi_id)}</b> · ${esc(k.barang)}</p>
        <label>Diterima oleh<input name="penerima" value="${esc(k.nama)}" autofocus></label>
        <label>Catatan<input name="catatan" placeholder="misal: diterima anaknya, barang sudah dirakit"></label>
        ${k.sisa > 0 ? `<div class="alert alert-warn small">Masih ada tagihan <b>${rp(k.sisa)}</b>. Setelah disimpan, Anda bisa langsung mencatat pembayarannya.</div>` : ''}
      </form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>✅ Simpan</button>`
    });
    $('[data-ok]', m.el).onclick = async () => {
      const f = $('#kf-s', m.el);
      try {
        m.close();
        await update(k, { aksi: 'selesai', penerima: f.penerima.value, catatan: f.catatan.value }, 'Pengiriman selesai ✅');
        if (k.sisa > 0 && await confirmBox(`Terima pembayaran sisa ${rp(k.sisa)} dari ${k.nama} sekarang?`, { okText: 'Terima pembayaran' })) {
          const d = await API.call('transaksiDetail', { id: k.transaksi_id }, { text: 'Memuat...' });
          bayarHutangForm({ transaksi: d.transaksi }, load);
        }
      } catch (e) { showError(e); }
    };
  };

  const gagal = k => {
    const m = modal({
      title: 'Gagal antar',
      body: `<form id="kf-g">
        <label>Alasan *<input name="alasan" placeholder="misal: rumah kosong, alamat tidak ketemu" autofocus></label>
        <label>Jadwal ulang<input type="date" name="jadwal" value="${esc(k.jadwal < todayStr() ? todayStr() : k.jadwal)}"></label>
      </form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>Simpan</button>`
    });
    $('[data-ok]', m.el).onclick = async () => {
      const f = $('#kf-g', m.el);
      if (!f.alasan.value.trim()) { toast('Isi alasan', 'err'); return; }
      try {
        m.close();
        await update(k, { aksi: 'gagal', catatan: f.alasan.value, jadwal: f.jadwal.value }, 'Dijadwalkan ulang');
      } catch (e) { showError(e); }
    };
  };

  const ubah = k => {
    const m = modal({
      title: 'Ubah pengiriman ' + k.id,
      body: `<form id="kf-u">
        <div class="row-2"><label>Nama penerima<input name="nama" value="${esc(k.nama)}"></label>
          <label>No. HP<input name="hp" inputmode="tel" value="${esc(k.hp)}"></label></div>
        <label>Alamat *<textarea name="alamat" rows="2">${esc(k.alamat)}</textarea></label>
        <label>Tanggal antar<input type="date" name="jadwal" value="${esc(k.jadwal)}"></label>
        <label>Catatan<input name="catatan" value="${esc(k.catatan)}"></label>
      </form>`,
      footer: `${admin ? `<button class="btn btn-danger-ghost" data-batal>Batalkan antar</button>` : ''}<span class="flex1"></span>
        ${k.hp ? `<button class="btn" data-wa>💬 Konfirmasi jadwal</button>` : ''}
        <button class="btn" data-close>Tutup</button><button class="btn btn-primary" data-ok>Simpan</button>`
    });
    const f = $('#kf-u', m.el);
    $('[data-ok]', m.el).onclick = async () => {
      if (!f.alamat.value.trim()) { toast('Alamat wajib diisi', 'err'); return; }
      try {
        m.close();
        await update(k, { aksi: 'ubah', nama: f.nama.value, hp: f.hp.value, alamat: f.alamat.value, jadwal: f.jadwal.value, catatan: f.catatan.value }, 'Pengiriman diperbarui');
      } catch (e) { showError(e); }
    };
    if (k.hp) $('[data-wa]', m.el).onclick = () => openWA(f.hp.value, waText(Object.assign({}, k, { jadwal: f.jadwal.value, alamat: f.alamat.value, nama: f.nama.value }), 'jadwal'));
    if (admin) $('[data-batal]', m.el).onclick = async () => {
      const alasan = await promptBox('Batalkan pengantaran', 'Alasan (misal: pelanggan ambil sendiri). Ongkir di nota tidak berubah.', { required: true });
      if (!alasan) return;
      try { m.close(); await update(k, { aksi: 'batal', catatan: alasan }, 'Pengantaran dibatalkan'); } catch (e) { showError(e); }
    };
  };

  $('#kr-list', el).onclick = async e => {
    const card = e.target.closest('.kcard');
    if (!card) return;
    const k = list.find(x => x.id === card.dataset.id);
    if (e.target.closest('[data-nota]')) { e.preventDefault(); return showTransaksiDetail(k.transaksi_id, load); }
    const a = e.target.closest('[data-a]');
    if (!a) return;
    const aksi = a.dataset.a;
    if (aksi === 'berangkat') berangkat(k);
    else if (aksi === 'selesai') selesai(k);
    else if (aksi === 'gagal') gagal(k);
    else if (aksi === 'ubah') ubah(k);
    else if (aksi === 'wa') openWA(k.hp, waText(k, k.status === 'DIKIRIM' ? 'berangkat' : 'jadwal'));
    else if (aksi === 'sj') {
      try {
        const d = await API.call('transaksiDetail', { id: k.transaksi_id }, { text: 'Menyiapkan surat jalan...' });
        SuratJalan.print(Object.assign({}, d, { pengiriman: k }));
      } catch (err) { showError(err); }
    }
  };
  $('#kr-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; render(); } };
  $('#kr-q', el).addEventListener('input', debounce(render, 150));
  bindRefresh($('#kr-refresh'), load);

  await load();
};
