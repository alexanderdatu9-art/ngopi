/* ============================================================
 *  Barang : daftar, tambah/edit, multi satuan, foto (maks 3),
 *           stok opname
 * ============================================================ */

Pages.barang = async function (el) {
  const admin = isAdmin();
  const pref = filterPref('barang');
  let tampilNonaktif = false;

  el.innerHTML = `
    <div class="search-row">
      <input id="b-q" type="search" placeholder="Cari nama / kode / barcode..." autocomplete="off">
      <button class="btn" id="b-scan" title="Scan barcode">📷</button>
    </div>
    ${filterBarHtml('b')}
    ${admin ? `<label class="check small"><input type="checkbox" id="b-nonaktif"> Tampilkan barang nonaktif</label>` : ''}
    <div id="b-info" class="muted small mt"></div>
    <div class="list" id="b-list"></div>`;

  setActions(`${admin ? `<button class="btn btn-primary btn-sm" id="b-add">+ Barang</button>` : ''}
    <button class="icon-btn" id="b-refresh" title="Muat ulang">⟳</button>`);

  const q = $('#b-q', el);

  const render = () => {
    const all = App.barang || [];
    const tampil = all.filter(b => tampilNonaktif || b.aktif !== false);
    pref.kat = fillKategori($('#b-kat', el), tampil, pref.kat);
    const k = q.value.trim().toLowerCase();
    const harga = b => (b.satuan.find(x => x.isi === 1) || b.satuan[0] || { harga_jual: 0 }).harga_jual;
    const rows = urutkanBarang(tampil.filter(b => cocokKategori(b, pref.kat) && (!k ||
      b.nama.toLowerCase().includes(k) || b.kode.toLowerCase().includes(k) || b.id.toLowerCase() === k ||
      b.satuan.some(s => s.barcode && s.barcode.includes(k)))), pref.sort, harga);
    $('#b-info', el).textContent = rows.length + ' barang';
    $('#b-list', el).innerHTML = rows.length ? rows.map(b => {
      const s = b.satuan.find(x => x.isi === 1) || b.satuan[0] || { harga_jual: 0, satuan: b.satuan_dasar };
      const low = b.stok <= b.stok_minimum;
      return `<div class="list-item clickable barang-row ${b.aktif === false ? 'nonaktif' : ''}" data-id="${esc(b.id)}">
        ${barangThumb(b, 120)}
        <div class="flex1">
          <b>${esc(b.nama)}</b> ${b.aktif === false ? '<span class="badge badge-muted">nonaktif</span>' : ''}
          <div class="muted small">${esc(b.kode || b.id)}${b.kategori ? ' · ' + esc(b.kategori) : ''}${b.satuan.length > 1 ? ' · ' + b.satuan.length + ' satuan' : ''}</div>
          <div class="small">${rp(s.harga_jual)}/${esc(s.satuan)}${admin ? ` <span class="muted">· beli ${rp(b.harga_beli)}</span>` : ''}</div>
        </div>
        <div class="right"><b class="${b.stok <= 0 ? 'text-danger' : low ? 'text-warn' : ''}">${fmtQty(b.stok)}</b><div class="muted small">${esc(b.satuan_dasar)}</div></div>
      </div>`;
    }).join('') : emptyState(all.length ? 'Barang tidak ditemukan' : 'Belum ada barang' + (admin ? '. Ketuk "+ Barang" untuk menambah.' : ''), '🏷️');
  };

  const reload = async () => { await loadBarang(true); render(); };

  q.addEventListener('input', debounce(render, 120));
  $('#b-sort', el).value = pref.sort;
  $('#b-kat', el).onchange = e => { pref.kat = e.target.value; filterPref('barang', pref); render(); };
  $('#b-sort', el).onchange = e => { pref.sort = e.target.value; filterPref('barang', pref); render(); };
  if (admin) $('#b-nonaktif', el).onchange = e => { tampilNonaktif = e.target.checked; render(); };
  $('#b-list', el).onclick = e => {
    const r = e.target.closest('[data-id]');
    if (!r) return;
    const b = App.barang.find(x => x.id === r.dataset.id);
    admin ? barangForm(b, reload) : barangView(b);
  };
  $('#b-scan', el).onclick = () => Scanner.open({
    onScan: code => {
      const b = (App.barang || []).find(x => x.satuan.some(s => s.barcode === code) || x.kode === code);
      if (b) { admin ? barangForm(b, reload) : barangView(b); return b.nama; }
      q.value = code; render();
      if (admin) toast('Barcode belum terdaftar. Tambahkan sebagai barang baru?', 'warn');
      return null;
    }
  });
  bindRefresh($('#b-refresh'), reload);
  if (admin) $('#b-add').onclick = () => barangForm(null, reload);

  await loadBarang(false);
  render();
  if (admin && routeParams().baru) barangForm(null, reload);
};

/** Tampilan detail barang untuk kasir (tanpa harga beli) */
function barangView(b) {
  modal({
    title: b.nama,
    body: `
      ${b.foto_ids.length ? `<div class="foto-strip">${b.foto_ids.map(id => fotoImg(id, 600, 'foto-big')).join('')}</div>` : ''}
      <p class="muted">${esc(b.kode || b.id)}${b.kategori ? ' · ' + esc(b.kategori) : ''}</p>
      <p>Stok: <b>${fmtQty(b.stok)} ${esc(b.satuan_dasar)}</b></p>
      <table class="table"><thead><tr><th>Satuan</th><th>Isi</th><th class="right">Harga</th><th>Barcode</th></tr></thead>
      <tbody>${b.satuan.map(s => `<tr><td>${esc(s.satuan)}</td><td>${fmtQty(s.isi)}</td><td class="right">${rp(s.harga_jual)}</td><td class="small">${esc(s.barcode || '-')}</td></tr>`).join('')}</tbody></table>`
  });
}

/** Form tambah / edit barang (admin) */
function barangForm(b, onSaved) {
  const baru = !b;
  b = b || { kode: '', nama: '', kategori: '', satuan_dasar: 'pcs', harga_beli: 0, stok: 0, stok_minimum: 0, aktif: true, foto_ids: [], satuan: [] };
  let satuan = b.satuan.length ? b.satuan.map(s => Object.assign({}, s)) : [{ satuan: b.satuan_dasar || 'pcs', isi: 1, harga_jual: 0, barcode: '' }];
  satuan.sort((a, c) => a.isi - c.isi);
  let fotos = b.foto_ids.slice();
  const pending = []; // foto baru (dataURL) untuk barang yang belum tersimpan
  const KATEGORI_AWAL = ['Springbed', 'Kasur', 'Lemari', 'Rak', 'Meja', 'Kursi', 'Sofa', 'Divan', 'Sembako'];
  const kats = [...new Set(KATEGORI_AWAL.concat((App.barang || []).map(x => x.kategori).filter(Boolean)))].sort();

  const m = modal({
    title: baru ? 'Tambah Barang' : 'Edit Barang',
    size: 'lg',
    sticky: true,
    body: `<form id="bf" autocomplete="off">
      <div class="foto-slots" id="bf-foto"></div>
      <input type="file" accept="image/*" id="bf-file" hidden>
      <div class="row-2">
        <label>Nama barang *<input name="nama" required value="${esc(b.nama)}" ${baru ? 'autofocus' : ''}></label>
        <label>Kode / SKU <span class="muted small">(opsional)</span>
          <span class="input-btn"><input name="kode" value="${esc(b.kode)}"><button type="button" class="btn" data-scan-kode>📷</button></span></label>
      </div>
      <div class="row-2">
        <label>Kategori<input name="kategori" list="bf-kats" value="${esc(b.kategori)}"><datalist id="bf-kats">${kats.map(k => `<option value="${esc(k)}">`).join('')}</datalist></label>
        <label>Satuan dasar (terkecil) *<input name="satuan_dasar" required value="${esc(satuan[0].satuan)}" placeholder="unit / set / pcs / kg"></label>
      </div>
      <div class="row-2">
        <label>Harga beli per <span class="sd-label">${esc(satuan[0].satuan)}</span>${moneyInput('name="harga_beli"', b.harga_beli)}</label>
        <label>Stok minimum (peringatan)<input name="stok_minimum" type="number" step="any" min="0" value="${b.stok_minimum}"></label>
      </div>
      ${baru
        ? `<label>Stok awal (<span class="sd-label">${esc(satuan[0].satuan)}</span>)<input name="stok_awal" type="number" step="any" min="0" value="0"></label>`
        : `<div class="stok-box"><span>Stok sekarang: <b>${fmtQty(b.stok)} ${esc(b.satuan_dasar)}</b></span>
             <button type="button" class="btn btn-sm" data-opname>Stok opname / koreksi</button></div>`}
      <h4 class="mt">Satuan &amp; harga jual</h4>
      <p class="muted small">Baris pertama adalah satuan dasar (isi 1). Tambahkan satuan lain, misal "dus" isi 24.</p>
      <div id="bf-sat"></div>
      <button type="button" class="btn btn-sm btn-outline" data-add-sat>+ Tambah satuan</button>
      ${!baru ? `<label class="check mt"><input type="checkbox" name="aktif" ${b.aktif !== false ? 'checked' : ''}> Barang aktif (hilangkan centang untuk menyembunyikan dari kasir)</label>` : ''}
    </form>`,
    footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-save>Simpan</button>`
  });
  const f = $('#bf', m.el);
  bindMoney(f.harga_beli, () => renderSat());

  /* ---- foto ---- */
  const renderFoto = () => {
    const items = baru ? pending.map((src, i) => ({ src, key: 'p' + i })) : fotos.map(id => ({ id, key: id }));
    $('#bf-foto', m.el).innerHTML = items.map(it =>
      `<div class="foto-slot">${it.id ? fotoImg(it.id, 300) : `<img src="${it.src}" alt="">`}
        <button type="button" class="foto-del" data-del-foto="${esc(it.key)}" aria-label="Hapus foto">✕</button></div>`).join('') +
      (items.length < 3 ? `<button type="button" class="foto-slot foto-add" data-add-foto>📷<span>Tambah foto<br>(${items.length}/3)</span></button>` : '');
  };
  $('#bf-foto', m.el).onclick = async e => {
    if (e.target.closest('[data-add-foto]')) { $('#bf-file', m.el).click(); return; }
    const del = e.target.closest('[data-del-foto]');
    if (!del) return;
    const key = del.dataset.delFoto;
    if (baru) { pending.splice(Number(key.slice(1)), 1); renderFoto(); return; }
    if (!(await confirmBox('Hapus foto ini?', { danger: true, okText: 'Hapus' }))) return;
    try {
      const r = await API.call('fotoHapus', { barang_id: b.id, foto_id: key }, { text: 'Menghapus foto...' });
      fotos = r.foto_ids; b.foto_ids = fotos; renderFoto();
    } catch (err) { showError(err); }
  };
  $('#bf-file', m.el).onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = await compressImage(file);
      if (baru) { pending.push(data); renderFoto(); return; }
      const r = await API.call('fotoUpload', { barang_id: b.id, data, mime: 'image/jpeg' }, { text: 'Mengunggah foto...' });
      fotos = r.foto_ids; b.foto_ids = fotos; renderFoto();
      toast('Foto tersimpan');
    } catch (err) { showError(err); }
  };

  /* ---- satuan ---- */
  const renderSat = () => {
    const hb = parseNum(f.harga_beli.value);
    $('#bf-sat', m.el).innerHTML = satuan.map((s, i) => {
      const modal = Math.round(hb * (Number(s.isi) || 0));
      const margin = (Number(s.harga_jual) || 0) - modal;
      return `<div class="sat-row" data-i="${i}">
        <label>Satuan<input data-f="satuan" value="${esc(s.satuan)}" ${i === 0 ? 'readonly class="ro"' : ''} placeholder="dus"></label>
        <label>Isi (${esc(satuan[0].satuan)})<input data-f="isi" type="number" step="any" min="0" value="${s.isi}" ${i === 0 ? 'readonly class="ro"' : ''}></label>
        <label>Harga jual${moneyInput('data-f="harga_jual"', s.harga_jual)}</label>
        <label>Barcode<span class="input-btn"><input data-f="barcode" value="${esc(s.barcode || '')}" inputmode="numeric"><button type="button" class="btn" data-scan-bc>📷</button></span></label>
        ${i > 0 ? `<button type="button" class="icon-btn sat-del" data-del-sat aria-label="Hapus satuan">✕</button>` : '<span></span>'}
        <div class="sat-margin small ${margin < 0 ? 'text-danger' : 'muted'}">Modal ${rp(modal)} · margin ${rp(margin)}</div>
      </div>`;
    }).join('');
    $$('#bf-sat .money', m.el).forEach(inp => bindMoney(inp, v => {
      satuan[Number(inp.closest('.sat-row').dataset.i)].harga_jual = v;
      updMargin(inp.closest('.sat-row'));
    }));
  };
  const updMargin = row => {
    const s = satuan[Number(row.dataset.i)];
    const modal = Math.round(parseNum(f.harga_beli.value) * (Number(s.isi) || 0));
    const margin = (Number(s.harga_jual) || 0) - modal;
    const box = $('.sat-margin', row);
    box.className = 'sat-margin small ' + (margin < 0 ? 'text-danger' : 'muted');
    box.textContent = `Modal ${rp(modal)} · margin ${rp(margin)}`;
  };
  $('#bf-sat', m.el).addEventListener('input', e => {
    const row = e.target.closest('.sat-row');
    const fld = e.target.dataset.f;
    if (!row || !fld || fld === 'harga_jual') return;
    const s = satuan[Number(row.dataset.i)];
    s[fld] = fld === 'isi' ? (parseFloat(e.target.value) || 0) : e.target.value;
    if (fld === 'isi') updMargin(row);
  });
  $('#bf-sat', m.el).addEventListener('click', e => {
    const row = e.target.closest('.sat-row');
    if (!row) return;
    const i = Number(row.dataset.i);
    if (e.target.closest('[data-del-sat]')) { satuan.splice(i, 1); renderSat(); }
    if (e.target.closest('[data-scan-bc]')) {
      Scanner.open({ onScan: code => { satuan[i].barcode = code; $('[data-f=barcode]', row).value = code; return code; } });
    }
  });
  $('[data-add-sat]', m.el).onclick = () => { satuan.push({ satuan: '', isi: '', harga_jual: 0, barcode: '' }); renderSat(); };
  f.satuan_dasar.addEventListener('input', () => {
    satuan[0].satuan = f.satuan_dasar.value.trim();
    $$('.sd-label', m.el).forEach(x => { x.textContent = satuan[0].satuan; });
    const first = $('#bf-sat [data-i="0"] [data-f=satuan]', m.el);
    if (first) first.value = satuan[0].satuan;
  });
  $('[data-scan-kode]', m.el).onclick = () => Scanner.open({ onScan: code => { f.kode.value = code; return code; } });

  if (!baru) {
    $('[data-opname]', m.el).onclick = async () => {
      const v = await promptBox('Stok opname', `Stok fisik sebenarnya (${b.satuan_dasar})`, { type: 'number', value: b.stok, required: true });
      if (v === null) return;
      const ket = await promptBox('Keterangan', 'Alasan koreksi (opsional)', { value: 'Stok opname' });
      try {
        const r = await API.call('stokOpname', { barang_id: b.id, stok_baru: parseFloat(v.replace(',', '.')), keterangan: ket || 'Stok opname' }, { text: 'Menyimpan...' });
        toast(`Stok diperbarui (${r.selisih >= 0 ? '+' : ''}${fmtQty(r.selisih)})`);
        m.close();
        if (onSaved) onSaved();
      } catch (err) { showError(err); }
    };
  }

  /* ---- simpan ---- */
  $('[data-save]', m.el).onclick = async () => {
    if (!f.nama.value.trim()) { toast('Nama barang wajib diisi', 'err'); f.nama.focus(); return; }
    if (!satuan[0].satuan) { toast('Satuan dasar wajib diisi', 'err'); f.satuan_dasar.focus(); return; }
    const data = {
      id: b.id, kode: f.kode.value, nama: f.nama.value, kategori: f.kategori.value,
      harga_beli: parseNum(f.harga_beli.value), stok_minimum: parseFloat(f.stok_minimum.value) || 0,
      satuan: satuan.filter(s => String(s.satuan).trim()).map(s => ({ id: s.id, satuan: s.satuan, isi: Number(s.isi), harga_jual: Number(s.harga_jual) || 0, barcode: s.barcode }))
    };
    if (baru) data.stok_awal = parseFloat(f.stok_awal.value) || 0;
    else data.aktif = f.aktif.checked;
    try {
      const r = await API.call('barangSimpan', data, { text: 'Menyimpan barang...' });
      for (let i = 0; i < pending.length; i++) {
        try {
          await API.call('fotoUpload', { barang_id: r.id, data: pending[i], mime: 'image/jpeg' }, { text: `Mengunggah foto ${i + 1}/${pending.length}...` });
        } catch (err) { showError(err); }
      }
      toast('Barang tersimpan');
      m.close();
      if (onSaved) onSaved();
    } catch (err) { showError(err); }
  };

  renderFoto();
  renderSat();
}
