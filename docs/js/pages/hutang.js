/* ============================================================
 *  Hutang & Piutang : per pelanggan/supplier, cicilan,
 *                     bayar gabungan, tagih via WhatsApp
 * ============================================================ */

Pages.hutang = async function (el) {
  let tab = routeParams().tab === 'BELI' && bolehBeli() ? 'BELI' : 'JUAL';
  let data = { transaksi: [], kontak: {} };
  const terbuka = {};

  el.innerHTML = `
    ${bolehBeli() ? `<div class="tabs" id="h-tabs">
      <button data-tab="JUAL">Piutang Pelanggan</button>
      <button data-tab="BELI">Hutang ke Supplier</button>
    </div>` : ''}
    <div id="h-sum"></div>
    <div class="search-row"><input id="h-q" type="search" placeholder="Cari nama / no nota / keterangan..."></div>
    <div id="h-list"></div>`;
  setActions(`<button class="icon-btn" id="h-refresh" title="Muat ulang">⟳</button>`);

  const today = todayStr();

  const load = async () => {
    data = await API.call('hutangList', { jenis: tab });
    render();
  };

  const groups = () => {
    const g = {};
    data.transaksi.forEach(t => {
      const k = t.pihak_id || ('_' + t.pihak_nama);
      if (!g[k]) g[k] = { id: t.pihak_id, nama: t.pihak_nama, hp: (data.kontak[t.pihak_id] || {}).hp || '', list: [], sisa: 0, telat: 0 };
      g[k].list.push(t);
      g[k].sisa += t.sisa;
      if (t.jatuh_tempo && t.jatuh_tempo < today) g[k].telat++;
    });
    return Object.values(g).sort((a, b) => b.sisa - a.sisa);
  };

  const render = () => {
    if ($('#h-tabs', el)) $$('#h-tabs button', el).forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const all = groups();
    const total = all.reduce((s, g) => s + g.sisa, 0);
    const telat = all.reduce((s, g) => s + g.telat, 0);
    $('#h-sum', el).innerHTML = `<div class="tiles tiles-3">
      <div class="tile"><div class="tile-label">Total ${tab === 'JUAL' ? 'piutang' : 'hutang'}</div><div class="tile-value">${rp(total)}</div></div>
      <div class="tile"><div class="tile-label">${tab === 'JUAL' ? 'Pelanggan' : 'Supplier'}</div><div class="tile-value">${all.length}</div><div class="tile-sub">${data.transaksi.length} nota</div></div>
      <div class="tile"><div class="tile-label">Lewat jatuh tempo</div><div class="tile-value ${telat ? 'text-danger' : ''}">${telat}</div><div class="tile-sub">nota</div></div>
    </div>`;
    const k = $('#h-q', el).value.trim().toLowerCase();
    const rows = all.filter(g => !k || g.nama.toLowerCase().includes(k) ||
      g.list.some(t => t.id.toLowerCase().includes(k) || String(t.keterangan || '').toLowerCase().includes(k)));
    $('#h-list', el).innerHTML = rows.length ? rows.map(g => {
      const key = g.id || g.nama;
      const open = terbuka[key] || k;
      return `<div class="card hgroup" data-key="${esc(key)}">
        <div class="hgroup-head" data-toggle>
          <div><b>${esc(g.nama)}</b>${g.telat ? ` <span class="badge badge-danger">${g.telat} telat</span>` : ''}
            <div class="muted small">${g.list.length} nota · sejak ${fmtTgl(g.list[0].tanggal, false)}${g.hp ? ' · ' + esc(g.hp) : ''}</div></div>
          <div class="right"><b class="big">${rp(g.sisa)}</b><div class="muted small">${open ? '▲' : '▼'} rincian</div></div>
        </div>
        <div class="hgroup-actions">
          ${g.id ? `<button class="btn btn-sm btn-primary" data-bayar-semua>Bayar${g.list.length > 1 ? ' gabungan' : ''}</button>` : ''}
          ${tab === 'JUAL' ? `<button class="btn btn-sm" data-wa>💬 Tagih via WA</button>` : ''}
        </div>
        ${open ? `<div class="list">${g.list.map(t => `
          <div class="list-item">
            <div class="flex1">
              <b>${esc(t.id)}</b> <span class="muted small">${fmtTgl(t.tanggal)}</span>
              ${t.jatuh_tempo ? `<span class="badge ${t.jatuh_tempo < today ? 'badge-danger' : 'badge-muted'}">JT ${fmtTgl(t.jatuh_tempo, false)}</span>` : ''}
              <div class="small">Total ${rp(t.total)} · dibayar ${rp(t.dibayar)}</div>
              ${t.keterangan ? `<div class="muted small">📝 ${esc(t.keterangan)}</div>` : ''}
            </div>
            <div class="right">
              <b class="text-warn">${rp(t.sisa)}</b>
              <div class="btn-group"><button class="btn btn-sm" data-detail="${esc(t.id)}">Detail</button>
              <button class="btn btn-sm btn-primary" data-bayar="${esc(t.id)}">Bayar</button></div>
            </div>
          </div>`).join('')}</div>` : ''}
      </div>`;
    }).join('') : emptyState(data.transaksi.length ? 'Tidak ditemukan' : (tab === 'JUAL' ? 'Tidak ada piutang. Semua pelanggan lunas 🎉' : 'Tidak ada hutang ke supplier 🎉'), '✅');
  };

  $('#h-list', el).onclick = e => {
    const card = e.target.closest('.hgroup');
    if (!card) return;
    const key = card.dataset.key;
    const g = groups().find(x => (x.id || x.nama) === key);
    if (e.target.closest('[data-detail]')) return showTransaksiDetail(e.target.closest('[data-detail]').dataset.detail, load);
    if (e.target.closest('[data-bayar]')) {
      const t = data.transaksi.find(x => x.id === e.target.closest('[data-bayar]').dataset.bayar);
      return bayarHutangForm({ transaksi: t }, load);
    }
    if (e.target.closest('[data-bayar-semua]')) {
      return g.list.length === 1 ? bayarHutangForm({ transaksi: g.list[0] }, load) : bayarHutangForm({ group: g, jenis: tab }, load);
    }
    if (e.target.closest('[data-wa]')) return tagihWA(g);
    if (e.target.closest('[data-toggle]')) { terbuka[key] = !terbuka[key]; render(); }
  };
  if ($('#h-tabs', el)) $('#h-tabs', el).onclick = e => {
    const b = e.target.closest('[data-tab]');
    if (b && b.dataset.tab !== tab) { tab = b.dataset.tab; load().catch(showError); }
  };
  $('#h-q', el).addEventListener('input', debounce(render, 150));
  bindRefresh($('#h-refresh'), load);

  await load();
};

function tagihWA(g) {
  const S = App.settings;
  const lines = [`Halo ${g.nama},`, ``, `Berikut rincian tagihan di *${S.nama_toko || 'toko kami'}*:`];
  g.list.forEach(t => lines.push(`• ${t.id} (${fmtTgl(t.tanggal, false)}): sisa ${rp(t.sisa)}${t.jatuh_tempo ? ', jatuh tempo ' + fmtTgl(t.jatuh_tempo, false) : ''}`));
  lines.push('', `*Total: ${rp(g.sisa)}*`, '', 'Terima kasih 🙏');
  openWA(g.hp, lines.join('\n'));
}

/** opts: { transaksi } untuk satu nota, atau { group, jenis } untuk bayar gabungan */
function bayarHutangForm(opts, onDone) {
  const single = !!opts.transaksi;
  const sisa = single ? opts.transaksi.sisa : opts.group.sisa;
  const nama = single ? opts.transaksi.pihak_nama : opts.group.nama;
  const ref = uuid();
  const m = modal({
    title: single ? 'Bayar ' + opts.transaksi.id : 'Bayar gabungan',
    body: `<form id="bh">
      <p><b>${esc(nama)}</b><br><span class="muted">Sisa ${single ? 'nota ini' : 'total ' + opts.group.list.length + ' nota'}: </span><b>${rp(sisa)}</b></p>
      ${!single ? `<p class="muted small">Pembayaran dialokasikan ke nota paling lama lebih dulu.</p>` : ''}
      <label>Jumlah dibayar<span class="input-btn">${moneyInput('name="jumlah" autofocus')}<button type="button" class="btn" data-lunas>Lunasi</button></span></label>
      ${metodeFields()}
      <label>Keterangan<textarea name="ket" rows="2" placeholder="misal: cicilan ke-2, titip lewat anaknya"></textarea></label>
      <div id="bh-info"></div>
    </form>`,
    footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>Simpan pembayaran</button>`
  });
  const f = $('#bh', m.el);
  const getMetode = bindMetode(f);
  bindMoney(f.jumlah, v => {
    $('#bh-info', m.el).innerHTML = v > sisa ? `<div class="alert alert-err small">Melebihi sisa hutang</div>`
      : v > 0 ? `<div class="muted small">Sisa setelah bayar: <b>${rp(sisa - v)}</b>${v === sisa ? ' → LUNAS ✅' : ''}</div>` : '';
  });
  $('[data-lunas]', m.el).onclick = () => { f.jumlah.value = num(sisa); f.jumlah.dispatchEvent(new Event('input')); };
  const submit = async e => {
    if (e) e.preventDefault();
    const jumlah = parseNum(f.jumlah.value);
    if (jumlah <= 0) { toast('Isi jumlah pembayaran', 'err'); return; }
    if (jumlah > sisa) { toast('Jumlah melebihi sisa hutang', 'err'); return; }
    let mb;
    try { mb = getMetode(); } catch (err) { showError(err); return; }
    try {
      if (single) {
        await API.call('hutangBayar', { transaksi_id: opts.transaksi.id, jumlah, metode: mb.metode, rekening: mb.rekening, keterangan: f.ket.value, client_ref: ref }, { text: 'Menyimpan...' });
      } else {
        await API.call('hutangBayarPihak', { jenis: opts.jenis, pihak_id: opts.group.id, jumlah, metode: mb.metode, rekening: mb.rekening, keterangan: f.ket.value, client_ref: ref }, { text: 'Menyimpan...' });
      }
      toast(jumlah === sisa ? 'Lunas ✅' : 'Pembayaran tersimpan');
      App.trxCache[periodeNow()] = null;
      m.close();
      if (onDone) onDone();
    } catch (err) { showError(err); }
  };
  f.onsubmit = submit;
  $('[data-ok]', m.el).onclick = submit;
}
