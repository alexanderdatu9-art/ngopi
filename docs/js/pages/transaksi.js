/* ============================================================
 *  Riwayat transaksi : bulan berjalan + rentang bulan dari arsip
 *  (dimuat per bulan secara paralel lalu digabung)
 * ============================================================ */

Pages.transaksi = async function (el) {
  const admin = isAdmin();
  const cur = periodeNow();
  let dari = cur, sampai = cur;
  let rows = [];

  el.innerHTML = `
    <div class="card filter-card">
      ${admin ? `<div class="row-3">
        <label>Dari bulan<input type="month" id="t-dari" value="${cur}" max="${cur}"></label>
        <label>Sampai bulan<input type="month" id="t-sampai" value="${cur}" max="${cur}"></label>
        <label class="label-btn"><span>&nbsp;</span><button class="btn btn-primary" id="t-load">Tampilkan</button></label>
      </div>` : `<p class="muted small">Menampilkan transaksi ${labelPeriode(cur)}</p>`}
      <div id="t-progress" class="chips"></div>
      <div class="row-3">
        <label>Jenis<select id="t-jenis"><option value="">Semua</option><option value="JUAL">Penjualan</option>${bolehBeli() ? '<option value="BELI">Pembelian</option>' : ''}</select></label>
        <label>Status<select id="t-status"><option value="">Semua</option><option>LUNAS</option><option>HUTANG</option><option>BATAL</option></select></label>
        <label>Cari<input id="t-q" type="search" placeholder="No nota / nama / keterangan / kasir"></label>
      </div>
    </div>
    <div id="t-sum"></div>
    <div id="t-list" class="list"></div>`;
  setActions(`<button class="btn btn-sm" id="t-csv">⬇ CSV</button>`);

  const loadRange = async () => {
    const months = [];
    for (let p = dari; p <= sampai && months.length < 36; p = addMonths(p, 1)) months.push(p);
    if (!months.length) { toast('Rentang bulan tidak valid', 'err'); return; }
    const prog = $('#t-progress', el);
    const st = {};
    const drawProg = () => {
      prog.innerHTML = months.length > 1 ? months.map(p => `<span class="chip ${st[p] === 'ok' ? 'chip-ok' : st[p] === 'err' ? 'chip-err' : ''}">${BLN[Number(p.slice(5)) - 1]} ${p.slice(2, 4)} ${st[p] === 'ok' ? '✓' : st[p] === 'err' ? '✕' : '⏳'}</span>`).join('') : '';
    };
    drawProg();
    $('#t-list', el).innerHTML = `<p class="muted center">Memuat ${months.length} bulan...</p>`;
    const result = {};
    let idx = 0;
    const worker = async () => {
      while (idx < months.length) {
        const p = months[idx++];
        try {
          if (p !== cur && App.trxCache[p]) result[p] = App.trxCache[p];
          else {
            const r = await API.call('transaksiList', { periode: p }, { silent: true });
            result[p] = r.transaksi;
            if (p !== cur) App.trxCache[p] = r.transaksi;
          }
          st[p] = 'ok';
        } catch (e) { st[p] = 'err'; showError(e); }
        drawProg();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]); // 4 bulan sekaligus
    rows = months.slice().reverse().reduce((a, p) => a.concat(result[p] || []), []);
    render();
  };

  const filtered = () => {
    const j = $('#t-jenis', el).value, s = $('#t-status', el).value, k = $('#t-q', el).value.trim().toLowerCase();
    return rows.filter(t => (!j || t.jenis === j) && (!s || t.status === s) && (!k ||
      t.id.toLowerCase().includes(k) || String(t.pihak_nama).toLowerCase().includes(k) ||
      String(t.keterangan || '').toLowerCase().includes(k) || String(t.user_nama || '').toLowerCase().includes(k)));
  };

  const render = () => {
    const list = filtered();
    const ok = list.filter(t => t.status !== 'BATAL');
    const jual = ok.filter(t => t.jenis === 'JUAL'), beli = ok.filter(t => t.jenis === 'BELI');
    const sum = (a, f) => a.reduce((s, t) => s + (Number(t[f]) || 0), 0);
    $('#t-sum', el).innerHTML = `<div class="tiles tiles-4">
      <div class="tile"><div class="tile-label">Penjualan</div><div class="tile-value">${rp(sum(jual, 'total'))}</div><div class="tile-sub">${jual.length} nota</div></div>
      ${admin ? `<div class="tile"><div class="tile-label">Laba kotor</div><div class="tile-value">${rp(sum(jual, 'total') - sum(jual, 'hpp'))}</div></div>` : ''}
      ${bolehBeli() ? `<div class="tile"><div class="tile-label">Pembelian</div><div class="tile-value">${rp(sum(beli, 'total'))}</div><div class="tile-sub">${beli.length} nota</div></div>` : ''}
      <div class="tile"><div class="tile-label">Belum lunas</div><div class="tile-value">${rp(sum(ok, 'sisa'))}</div><div class="tile-sub">${ok.filter(t => t.status === 'HUTANG').length} nota</div></div>
    </div>`;
    const shown = list.slice(0, 300);
    $('#t-list', el).innerHTML = shown.length ? shown.map(t => `
      <div class="list-item clickable ${t.status === 'BATAL' ? 'nonaktif' : ''}" data-id="${esc(t.id)}">
        <div class="flex1">
          <b>${esc(t.pihak_nama)}</b> ${t.jenis === 'BELI' ? '<span class="badge badge-info">BELI</span>' : ''}
          <div class="muted small">${esc(t.id)} · ${fmtTgl(t.tanggal)} · ${esc(t.user_nama)}</div>
          ${t.keterangan ? `<div class="muted small">📝 ${esc(t.keterangan)}</div>` : ''}
        </div>
        <div class="right"><b>${rp(t.total)}</b><div>${badgeStatus(t.status)}</div>
          ${t.status === 'HUTANG' ? `<div class="small text-warn">sisa ${rp(t.sisa)}</div>` : ''}</div>
      </div>`).join('') + (list.length > shown.length ? `<p class="muted center">Menampilkan 300 dari ${list.length}. Persempit filter atau unduh CSV.</p>` : '')
      : emptyState('Tidak ada transaksi', '🧾');
  };

  $('#t-list', el).onclick = e => {
    const r = e.target.closest('[data-id]');
    if (r) showTransaksiDetail(r.dataset.id, () => { App.trxCache = {}; loadRange(); });
  };
  ['#t-jenis', '#t-status'].forEach(s => { $(s, el).onchange = render; });
  $('#t-q', el).addEventListener('input', debounce(render, 150));
  if (admin) {
    $('#t-load', el).onclick = () => {
      dari = $('#t-dari', el).value || cur;
      sampai = $('#t-sampai', el).value || cur;
      if (dari > sampai) [dari, sampai] = [sampai, dari];
      loadRange();
    };
  }
  $('#t-csv').onclick = () => {
    const list = filtered();
    if (!list.length) { toast('Tidak ada data untuk diunduh', 'warn'); return; }
    const head = ['No', 'Tanggal', 'Jenis', 'Pelanggan/Supplier', 'Subtotal', 'Diskon', 'Total', 'Dibayar', 'Sisa', 'Status', 'Metode', 'Bayar tunai', 'Bayar transfer', 'Rekening', 'Jatuh tempo', 'Keterangan', 'Kasir'];
    if (admin) head.push('HPP', 'Laba');
    downloadCSV(`transaksi_${dari}_sd_${sampai}.csv`, [head].concat(list.map(t => {
      const r = [t.id, t.tanggal, t.jenis, t.pihak_nama, t.subtotal, t.diskon_item + t.diskon_nota, t.total, t.dibayar, t.sisa, t.status, t.metode, t.bayar_tunai, t.bayar_transfer, t.rekening, t.jatuh_tempo, t.keterangan, t.user_nama];
      if (admin) r.push(t.hpp, t.jenis === 'JUAL' && t.status !== 'BATAL' ? t.total - t.hpp : '');
      return r;
    })));
  };

  await loadRange();
};

/** Modal detail transaksi (dipakai di banyak halaman) */
async function showTransaksiDetail(id, onChange) {
  let d;
  try { d = await API.call('transaksiDetail', { id }, { text: 'Memuat transaksi...' }); } catch (e) { showError(e); return; }
  const t = d.transaksi;
  const admin = isAdmin();
  const bisaBatal = admin && !d.arsip && t.status !== 'BATAL' && t.tanggal.slice(0, 7) === periodeNow();
  const bisaBayar = t.status === 'HUTANG' && (t.jenis === 'JUAL' || bolehBeli());
  const m = modal({
    title: (t.jenis === 'BELI' ? 'Pembelian ' : 'Transaksi ') + t.id,
    size: 'lg',
    body: `
      <div class="detail-grid">
        <div><span class="muted">Tanggal</span><b>${fmtTgl(t.tanggal)}</b></div>
        <div><span class="muted">${t.jenis === 'BELI' ? 'Supplier' : 'Pelanggan'}</span><b>${esc(t.pihak_nama)}</b></div>
        <div><span class="muted">Kasir</span><b>${esc(t.user_nama)}</b></div>
        <div><span class="muted">Status</span>${badgeStatus(t.status)}</div>
        <div><span class="muted">Metode bayar</span><b>${esc(t.metode || '-')}</b></div>
        ${t.bayar_transfer > 0 ? `<div><span class="muted">Transfer</span><b>${rp(t.bayar_transfer)}</b><span class="small">${esc(t.rekening || '')}</span></div>` : ''}
        ${t.jatuh_tempo ? `<div><span class="muted">Jatuh tempo</span><b>${fmtTgl(t.jatuh_tempo, false)}</b></div>` : ''}
      </div>
      ${t.keterangan ? `<div class="note">📝 ${esc(t.keterangan)}</div>` : ''}
      ${t.status === 'BATAL' ? `<div class="alert alert-err small">Dibatalkan oleh ${esc(t.batal_oleh)}: ${esc(t.batal_alasan)}</div>` : ''}
      ${d.arsip ? `<div class="muted small">📁 Data dari arsip bulanan</div>` : ''}
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Barang</th><th class="right">Qty</th><th class="right">Harga</th><th class="right">Diskon</th><th class="right">Subtotal</th>${admin && t.jenis === 'JUAL' ? '<th class="right">Laba</th>' : ''}</tr></thead>
        <tbody>${d.detail.map(x => `<tr>
          <td>${esc(x.nama_barang)}</td><td class="right">${fmtQty(x.qty)} ${esc(x.satuan)}</td><td class="right">${num(x.harga)}</td>
          <td class="right">${x.diskon ? '−' + num(x.diskon) : '-'}</td><td class="right">${num(x.subtotal)}</td>
          ${admin && t.jenis === 'JUAL' ? `<td class="right">${num(x.subtotal - x.hpp)}</td>` : ''}</tr>`).join('')}</tbody>
      </table></div>
      <div class="sum-box">
        <div class="sum-row"><span>Subtotal</span><span>${rp(t.subtotal)}</span></div>
        ${t.diskon_nota ? `<div class="sum-row"><span>Diskon nota</span><span>−${rp(t.diskon_nota)}</span></div>` : ''}
        ${t.ongkir ? `<div class="sum-row"><span>Ongkir</span><span>${rp(t.ongkir)}</span></div>` : ''}
        <div class="sum-row sum-total"><span>Total</span><span>${rp(t.total)}</span></div>
        <div class="sum-row"><span>Dibayar${t.bayar_tunai > 0 && t.bayar_transfer > 0 ? ` <span class="muted small">(tunai ${rp(t.bayar_tunai)} + transfer ${rp(t.bayar_transfer)})</span>` : ''}</span><span>${rp(t.dibayar)}</span></div>
        ${t.sisa > 0 ? `<div class="sum-row text-warn"><span>Sisa hutang</span><b>${rp(t.sisa)}</b></div>` : ''}
        ${admin && t.jenis === 'JUAL' ? `<div class="sum-row muted small"><span>HPP · Laba kotor</span><span>${rp(t.hpp)} · ${rp(t.total - t.hpp)}</span></div>` : ''}
      </div>
      ${d.pengiriman ? `<h4>Pengantaran</h4>
        <div class="note">🚚 ${badgeKirim(d.pengiriman.status)} <b>${fmtTgl(d.pengiriman.jadwal, false)}</b> · ${esc(d.pengiriman.nama)}${d.pengiriman.hp ? ' · ' + esc(d.pengiriman.hp) : ''}
          <div class="small">📍 ${esc(d.pengiriman.alamat)}</div>
          ${d.pengiriman.sopir ? `<div class="small muted">Sopir: ${esc(d.pengiriman.sopir)}</div>` : ''}
          ${d.pengiriman.penerima ? `<div class="small muted">Diterima ${esc(d.pengiriman.penerima)} · ${fmtTgl(d.pengiriman.waktu_selesai)}</div>` : ''}
          ${d.pengiriman.ongkir ? `<div class="small muted">Ongkir ${rp(d.pengiriman.ongkir)}</div>` : ''}</div>` : ''}
      ${d.pembayaran.length ? `<h4>Riwayat pembayaran</h4><div class="list">${d.pembayaran.map(p => `
        <div class="list-item"><div><b>${rp(p.jumlah)}</b> <span class="badge ${p.metode === 'Transfer' ? 'badge-info' : 'badge-muted'}">${esc(p.metode)}</span>${p.rekening ? ` <span class="muted small">${esc(p.rekening)}</span>` : ''}
          <div class="muted small">${fmtTgl(p.tanggal)} · ${esc(p.user_nama)}${p.keterangan ? ' · ' + esc(p.keterangan) : ''}</div></div></div>`).join('')}</div>` : ''}`,
    footer: `${bisaBatal ? `<button class="btn btn-danger-ghost" data-batal>Batalkan</button>` : ''}<span class="flex1"></span>
      ${d.pengiriman ? `<button class="btn" data-sj>📄 Surat Jalan</button>` : ''}<button class="btn" data-print>🖨️ Cetak</button><button class="btn" data-wa>💬 WA</button>
      ${bisaBayar ? `<button class="btn btn-primary" data-bayar>Bayar</button>` : ''}`
  });
  const hp = async () => {
    if (!t.pihak_id) return '';
    try {
      const list = await loadKontak(t.jenis === 'BELI' ? 'Supplier' : 'Pelanggan');
      const k = list.find(x => x.id === t.pihak_id);
      return k ? k.hp : '';
    } catch (e) { return ''; }
  };
  $('[data-print]', m.el).onclick = () => Struk.print(d);
  if (d.pengiriman) $('[data-sj]', m.el).onclick = () => SuratJalan.print(d);
  $('[data-wa]', m.el).onclick = async () => Struk.wa(d, await hp());
  if (bisaBayar) $('[data-bayar]', m.el).onclick = () => { m.close(); bayarHutangForm({ transaksi: t }, onChange); };
  if (bisaBatal) $('[data-batal]', m.el).onclick = async () => {
    const alasan = await promptBox('Batalkan ' + t.id, 'Alasan pembatalan (stok akan dikembalikan)', { required: true, textarea: true });
    if (!alasan) return;
    try {
      await API.call('transaksiBatal', { id: t.id, alasan }, { text: 'Membatalkan...' });
      toast('Transaksi dibatalkan, stok dikembalikan');
      App.barang = null;
      m.close();
      if (onChange) onChange();
    } catch (e) { showError(e); }
  };
}
