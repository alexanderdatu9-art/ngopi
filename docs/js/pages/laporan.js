/* ============================================================
 *  Laporan tahunan (gabungan rekap bulanan + bulan berjalan),
 *  barang terlaris, daftar arsip, tutup bulan manual
 * ============================================================ */

Pages.laporan = async function (el) {
  let tahun = periodeNow().slice(0, 4);
  let ukuran = 'omzet';
  let data = null;

  el.innerHTML = `
    <div class="search-row">
      <select id="l-tahun"></select>
      <button class="btn" id="l-csv">⬇ CSV</button>
    </div>
    <div id="l-body"></div>
    <section class="card mt">
      <h3 class="card-title">Arsip bulanan</h3>
      <p class="muted small">Setiap tanggal 1 jam 01.00 transaksi bulan lalu otomatis dipindah ke spreadsheet arsip
        (<i>Arsip_YYYY-MM</i>) dan direkap. Nota yang masih hutang tetap di file utama sampai lunas.</p>
      <button class="btn btn-outline btn-sm" id="l-tutup">Tutup bulan sekarang (manual)</button>
      <div id="l-arsip" class="list mt"></div>
    </section>`;

  const LABELS = { omzet: 'Penjualan', laba: 'Laba kotor', kas_masuk: 'Kas masuk', pembelian: 'Pembelian' };

  const chart = () => {
    const vals = BLN.map((_, i) => {
      const p = tahun + '-' + pad2(i + 1);
      const r = data.bulan.find(b => b.periode === p);
      return { p, label: BLN[i], v: r ? r[ukuran] : null, live: r && r.live };
    });
    const nums = vals.map(x => x.v || 0);
    const max = Math.max(0, ...nums), min = Math.min(0, ...nums);
    const range = (max - min) || 1;
    const zero = (max / range) * 100; // posisi garis nol dari atas (%)
    return `
      <div class="seg" id="l-seg">${Object.keys(LABELS).map(k => `<button class="${k === ukuran ? 'active' : ''}" data-u="${k}">${LABELS[k]}</button>`).join('')}</div>
      <div class="chart" role="img" aria-label="${LABELS[ukuran]} per bulan ${tahun}">
        <div class="chart-axis"><span>${shortRp(max)}</span><span>${min < 0 ? shortRp(min) : '0'}</span></div>
        <div class="chart-plot">
          <div class="chart-zero" style="top:${zero}%"></div>
          ${vals.map(x => {
            const h = x.v ? Math.abs(x.v) / range * 100 : 0;
            const top = x.v >= 0 ? zero - h : zero;
            return `<div class="chart-col" data-tip="${esc(BULAN[Number(x.p.slice(5)) - 1])}: ${x.v == null ? 'tidak ada data' : rp(x.v)}${x.live ? ' (berjalan)' : ''}">
              ${x.v ? `<div class="chart-bar ${x.v < 0 ? 'neg' : ''} ${x.live ? 'live' : ''}" style="top:${top}%;height:${Math.max(h, 0.5)}%"></div>` : ''}
              <span class="chart-x">${x.label}</span>
            </div>`;
          }).join('')}
          <div class="chart-tip hidden" id="l-tip"></div>
        </div>
      </div>
      <p class="muted small">Batang bergaris = bulan yang belum ditutup (angka sementara). Rincian angka ada di tabel di bawah.</p>`;
  };

  const render = () => {
    const B = data.bulan;
    const sum = k => B.reduce((s, r) => s + r[k], 0);
    $('#l-body', el).innerHTML = `
      <div class="tiles tiles-4">
        <div class="tile"><div class="tile-label">Penjualan ${tahun}</div><div class="tile-value">${rp(sum('omzet'))}</div><div class="tile-sub">${num(sum('jumlah_jual'))} nota</div></div>
        <div class="tile"><div class="tile-label">Laba kotor</div><div class="tile-value">${rp(sum('laba'))}</div><div class="tile-sub">margin ${sum('omzet') ? (sum('laba') / sum('omzet') * 100).toFixed(1) : 0}%</div></div>
        <div class="tile"><div class="tile-label">Pembelian</div><div class="tile-value">${rp(sum('pembelian'))}</div><div class="tile-sub">${num(sum('jumlah_beli'))} nota</div></div>
        <div class="tile"><div class="tile-label">Kas bersih</div><div class="tile-value">${rp(sum('kas_masuk') - sum('kas_keluar'))}</div><div class="tile-sub">💵 ${rp(sum('masuk_tunai'))} · 🏦 ${rp(sum('masuk_transfer'))}</div></div>
      </div>
      <section class="card">${chart()}</section>
      <section class="card">
        <h3 class="card-title">Rekap per bulan</h3>
        <div class="table-wrap"><table class="table table-num">
          <thead><tr><th>Bulan</th><th>Penjualan</th><th>Ongkir</th><th>Diskon</th><th>HPP</th><th>Laba</th><th>Nota</th><th>Pembelian</th><th>Masuk tunai</th><th>Masuk transfer</th><th>Kas keluar</th></tr></thead>
          <tbody>${B.length ? B.map(r => `<tr><td>${labelPeriode(r.periode)}${r.live ? ' <span class="badge badge-muted">berjalan</span>' : ''}</td>
            <td>${num(r.omzet)}</td><td>${num(r.ongkir)}</td><td>${num(r.diskon)}</td><td>${num(r.hpp)}</td><td><b>${num(r.laba)}</b></td><td>${num(r.jumlah_jual)}</td>
            <td>${num(r.pembelian)}</td><td>${num(r.masuk_tunai)}</td><td>${num(r.masuk_transfer)}</td><td>${num(r.kas_keluar)}</td></tr>`).join('')
            : `<tr><td colspan="11" class="center muted">Belum ada data</td></tr>`}</tbody>
          ${B.length ? `<tfoot><tr><th>Total</th><th>${num(sum('omzet'))}</th><th>${num(sum('ongkir'))}</th><th>${num(sum('diskon'))}</th><th>${num(sum('hpp'))}</th><th>${num(sum('laba'))}</th>
            <th>${num(sum('jumlah_jual'))}</th><th>${num(sum('pembelian'))}</th><th>${num(sum('masuk_tunai'))}</th><th>${num(sum('masuk_transfer'))}</th><th>${num(sum('kas_keluar'))}</th></tr></tfoot>` : ''}
        </table></div>
      </section>
      <section class="card">
        <h3 class="card-title">Barang terlaris ${tahun}</h3>
        <div class="table-wrap"><table class="table table-num">
          <thead><tr><th>#</th><th>Barang</th><th>Qty (satuan dasar)</th><th>Penjualan</th><th>Laba</th></tr></thead>
          <tbody>${data.barang.length ? data.barang.slice(0, 30).map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.nama_barang)}</td>
            <td>${fmtQty(b.qty_dasar)}</td><td>${num(b.omzet)}</td><td>${num(b.laba)}</td></tr>`).join('')
            : `<tr><td colspan="5" class="center muted">Belum ada data</td></tr>`}</tbody>
        </table></div>
        <p class="muted small">Penjualan per barang dihitung sebelum diskon nota.</p>
      </section>`;
    $('#l-seg', el).onclick = e => { const b = e.target.closest('[data-u]'); if (b) { ukuran = b.dataset.u; render(); } };
    const plot = $('.chart-plot', el), tip = $('#l-tip', el);
    const showTip = col => {
      tip.textContent = col.dataset.tip;
      tip.classList.remove('hidden');
      const pr = plot.getBoundingClientRect(), cr = col.getBoundingClientRect();
      const half = tip.offsetWidth / 2 + 4;
      tip.style.left = Math.min(Math.max(cr.left - pr.left + cr.width / 2, half), pr.width - half) + 'px';
      $$('.chart-col', plot).forEach(c => c.classList.toggle('hover', c === col));
    };
    plot.addEventListener('mouseover', e => { const c = e.target.closest('.chart-col'); if (c) showTip(c); });
    plot.addEventListener('click', e => { const c = e.target.closest('.chart-col'); if (c) showTip(c); });
    plot.addEventListener('mouseleave', () => { tip.classList.add('hidden'); $$('.chart-col', plot).forEach(c => c.classList.remove('hover')); });
  };

  const loadArsip = async () => {
    const list = await API.call('arsipList', {}, { silent: true });
    $('#l-arsip', el).innerHTML = list.length ? list.map(a => `
      <div class="list-item"><div><b>${labelPeriode(a.periode)}</b><div class="muted small">${num(a.jumlah_transaksi)} transaksi · diperbarui ${fmtTgl(a.diperbarui)}</div></div>
      <a class="btn btn-sm" href="${esc(a.url)}" target="_blank" rel="noopener">Buka sheet ↗</a></div>`).join('')
      : `<p class="muted small">Belum ada arsip.</p>`;
  };

  const load = async () => {
    data = await API.call('laporanTahunan', { tahun }, { text: 'Menghitung laporan...' });
    $('#l-tahun', el).innerHTML = data.tahun_tersedia.map(t => `<option ${t === tahun ? 'selected' : ''}>${t}</option>`).join('');
    render();
  };

  $('#l-tahun', el).onchange = e => { tahun = e.target.value; load().catch(showError); };
  $('#l-csv', el).onclick = () => {
    if (!data) return;
    downloadCSV(`laporan_${tahun}.csv`, [['Periode', 'Penjualan', 'Ongkir', 'Diskon', 'HPP', 'Laba', 'Nota jual', 'Pembelian', 'Nota beli', 'Kas masuk', 'Masuk tunai', 'Masuk transfer', 'Kas keluar', 'Keluar tunai', 'Keluar transfer', 'Piutang akhir', 'Hutang akhir']]
      .concat(data.bulan.map(r => [r.periode, r.omzet, r.ongkir, r.diskon, r.hpp, r.laba, r.jumlah_jual, r.pembelian, r.jumlah_beli, r.kas_masuk, r.masuk_tunai, r.masuk_transfer, r.kas_keluar, r.keluar_tunai, r.keluar_transfer, r.piutang_akhir, r.hutang_akhir]))
      .concat([[], ['Barang', 'Qty dasar', 'Penjualan', 'HPP', 'Laba']])
      .concat(data.barang.map(b => [b.nama_barang, b.qty_dasar, b.omzet, b.hpp, b.laba])));
  };
  $('#l-tutup', el).onclick = async () => {
    if (!(await confirmBox('Rekap & pindahkan semua transaksi bulan lalu (yang sudah lunas/batal) ke spreadsheet arsip sekarang?\n\nProses bisa memakan waktu hingga 1 menit.'))) return;
    try {
      const r = await API.call('tutupBulan', {}, { text: 'Mengarsipkan... jangan tutup halaman' });
      toast(r.diarsip.length ? `Selesai: ${r.diarsip.map(a => labelPeriode(a.periode) + ' (' + a.transaksi + ' nota)').join(', ')}` : 'Tidak ada data yang perlu diarsip');
      App.trxCache = {};
      await Promise.all([load(), loadArsip()]);
    } catch (e) { showError(e); }
  };

  await Promise.all([load(), loadArsip()]);
};

function shortRp(v) {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace('.0', '') + ' M';
  if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace('.0', '') + ' jt';
  if (a >= 1e3) return s + Math.round(a / 1e3) + ' rb';
  return s + Math.round(a);
}
