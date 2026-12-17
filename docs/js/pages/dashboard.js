/* Dashboard */
Pages.dashboard = async function (el) {
  setActions(`<button class="icon-btn" id="dash-refresh" title="Muat ulang">⟳</button>`);
  const load = async () => {
    const d = await API.call('dashboard');
    const admin = isAdmin();
    el.innerHTML = `
      ${d.belum_tutup && d.belum_tutup.length ? `
        <div class="alert alert-warn">⚠️ Bulan <b>${d.belum_tutup.map(labelPeriode).join(', ')}</b> belum ditutup/diarsip.
          <a href="#/laporan">Buka Laporan &amp; Arsip</a></div>` : ''}
      <div class="quick">
        <a class="quick-btn" href="#/kasir">🛒<span>Transaksi Jual</span></a>
        ${bolehBeli() ? `<a class="quick-btn" href="#/pembelian">📦<span>Stok Masuk</span></a>` : ''}
        <a class="quick-btn" href="#/hutang">💳<span>Terima Cicilan</span></a>
        ${admin ? `<a class="quick-btn" href="#/barang?baru=1">➕<span>Barang Baru</span></a>` : `<a class="quick-btn" href="#/barang">🏷️<span>Cek Barang</span></a>`}
      </div>
      <div class="tiles">
        <div class="tile"><div class="tile-label">Penjualan hari ini</div><div class="tile-value">${rp(d.hari.omzet)}</div><div class="tile-sub">${d.hari.jumlah} nota</div></div>
        <div class="tile"><div class="tile-label">Kas masuk hari ini</div><div class="tile-value">${rp(d.hari.kas_masuk)}</div><div class="tile-sub">💵 ${rp(d.hari.tunai)} · 🏦 ${rp(d.hari.transfer)}</div></div>
        ${admin ? `<div class="tile"><div class="tile-label">Laba kotor hari ini</div><div class="tile-value">${rp(d.hari.laba)}</div><div class="tile-sub">bulan ini ${rp(d.bulan.laba)}</div></div>` : ''}
        <div class="tile"><div class="tile-label">Penjualan bulan ini</div><div class="tile-value">${rp(d.bulan.omzet)}</div><div class="tile-sub">${d.bulan.jumlah} nota</div></div>
        <a class="tile tile-link" href="#/hutang"><div class="tile-label">Piutang pelanggan</div><div class="tile-value">${rp(d.piutang.total)}</div>
          <div class="tile-sub">${d.piutang.pelanggan} pelanggan · ${d.piutang.nota} nota${d.piutang.jatuh_tempo ? ` · <span class="text-danger">${d.piutang.jatuh_tempo} lewat jatuh tempo</span>` : ''}</div></a>
        ${d.pengiriman ? `<a class="tile tile-link" href="#/pengiriman"><div class="tile-label">Pengiriman</div>
          <div class="tile-value">${d.pengiriman.menunggu + d.pengiriman.dikirim} aktif</div>
          <div class="tile-sub">${d.pengiriman.hari_ini} jadwal hari ini · ${d.pengiriman.dikirim} di jalan${d.pengiriman.terlambat ? ` · <span class="text-danger">${d.pengiriman.terlambat} terlambat</span>` : ''}</div></a>` : ''}
        ${d.hutang ? `<a class="tile tile-link" href="#/hutang?tab=BELI"><div class="tile-label">Hutang ke supplier</div><div class="tile-value">${rp(d.hutang.total)}</div>
          <div class="tile-sub">${d.hutang.nota} nota${d.hutang.jatuh_tempo ? ` · <span class="text-danger">${d.hutang.jatuh_tempo} lewat jatuh tempo</span>` : ''}</div></a>` : ''}
      </div>
      <div class="grid-2">
        <section class="card">
          <h3 class="card-title">Stok menipis</h3>
          ${d.stok_menipis.length ? `<div class="list">${d.stok_menipis.map(b => `
            <div class="list-item"><div>${esc(b.nama)}<div class="muted small">min. ${fmtQty(b.stok_minimum)} ${esc(b.satuan_dasar)}</div></div>
            <b class="${b.stok <= 0 ? 'text-danger' : 'text-warn'}">${fmtQty(b.stok)} ${esc(b.satuan_dasar)}</b></div>`).join('')}</div>`
          : `<p class="muted">Semua stok aman 👍</p>`}
        </section>
        <section class="card">
          <h3 class="card-title">Transaksi terakhir</h3>
          ${d.terakhir.length ? `<div class="list">${d.terakhir.map(t => `
            <div class="list-item clickable" data-trx="${esc(t.id)}">
              <div><b>${esc(t.pihak_nama)}</b> <span class="muted small">${t.jenis === 'BELI' ? '· Beli' : ''}</span>
                <div class="muted small">${esc(t.id)} · ${fmtTgl(t.tanggal)}</div></div>
              <div class="right"><b>${rp(t.total)}</b><div>${badgeStatus(t.status)}</div></div>
            </div>`).join('')}</div>` : `<p class="muted">Belum ada transaksi</p>`}
        </section>
      </div>`;
    $$('[data-trx]', el).forEach(r => r.onclick = () => showTransaksiDetail(r.dataset.trx, load));
  };
  bindRefresh($('#dash-refresh'), load);
  await load();
};
