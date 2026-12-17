/* ============================================================
 *  POS : transaksi JUAL (kasir) & BELI (stok masuk)
 * ============================================================ */

Pages.pos = async function (el, jenis) {
  const JUAL = jenis === 'JUAL';
  const admin = isAdmin();
  const S = App.settings;
  const cartKey = 'toko_cart_' + jenis;
  const kontakTipe = JUAL ? 'Pelanggan' : 'Supplier';

  const newCart = () => ({ ref: uuid(), items: [], pihak: null, diskon_tipe: 'Rp', diskon_nilai: 0, dibayar: 0, dibayarAuto: true, transfer: 0, transferAuto: true, rekening: '', metode: 'Tunai', jatuh_tempo: '', keterangan: '', kirim: null });
  const REK = (S.rekening || []);
  let cart;
  try { cart = Object.assign(newCart(), JSON.parse(localStorage.getItem(cartKey)) || {}); } catch (e) { cart = newCart(); }
  if (!['Tunai', 'Transfer', 'Split'].includes(cart.metode)) cart.metode = 'Tunai';
  const saveCart = () => localStorage.setItem(cartKey, JSON.stringify(cart));

  el.innerHTML = `
    <div class="pos ${JUAL ? 'pos-jual' : 'pos-beli'}">
      <div class="pos-left">
        <div class="search-row">
          <input id="pos-q" type="search" placeholder="Cari nama / kode / barcode..." autocomplete="off" enterkeyhint="search">
          <button class="btn btn-primary" id="pos-scan" title="Scan barcode">📷 Scan</button>
        </div>
        ${filterBarHtml('pos')}
        <div class="pos-grid" id="pos-grid"></div>
      </div>
      <aside class="pos-right" id="pos-cart">
        <div class="cart-head">
          <button class="icon-btn mobile-only" id="cart-close" aria-label="Tutup">‹</button>
          <b>${JUAL ? 'Keranjang' : 'Daftar Pembelian'}</b>
          ${JUAL ? `<button class="btn btn-sm" id="cart-tahan" title="Tahan keranjang, lanjutkan nanti">⏸ Tahan</button>` : ''}
          <button class="btn btn-sm btn-ghost" id="cart-clear">Kosongkan</button>
        </div>
        <div class="cart-pending" id="cart-pending" hidden></div>
        <div class="cart-items" id="cart-items"></div>
        <div class="cart-summary" id="cart-summary"></div>
      </aside>
      <button class="pos-bar mobile-only" id="pos-bar"></button>
    </div>`;

  let barang = [];
  let bmap = {};
  const pref = filterPref('pos_' + jenis);
  let pending = []; // keranjang yang sedang ditahan (penjualan)
  const q = $('#pos-q', el);

  const reloadBarang = async force => {
    barang = (await loadBarang(force)).filter(b => b.aktif !== false);
    bmap = {};
    barang.forEach(b => { bmap[b.id] = b; });
    // buang item keranjang yang barangnya sudah tidak ada
    cart.items = cart.items.filter(it => bmap[it.barang_id] && bmap[it.barang_id].satuan.some(s => s.id === it.satuan_id));
  };

  /* ---------- daftar barang ---------- */
  const satuanDasar = b => b.satuan.find(s => s.isi === 1) || b.satuan[0];
  const hargaTampil = (b, s) => JUAL ? s.harga_jual : Math.round((b.harga_beli || 0) * s.isi);

  const filterBarang = () => {
    const k = q.value.trim().toLowerCase();
    return urutkanBarang(barang.filter(b => cocokKategori(b, pref.kat) && (!k ||
      b.nama.toLowerCase().includes(k) || b.kode.toLowerCase() === k || b.kode.toLowerCase().includes(k) ||
      b.id.toLowerCase() === k || b.satuan.some(s => s.barcode && s.barcode.includes(k)))), pref.sort, b => hargaTampil(b, satuanDasar(b)));
  };

  /** Jumlah (satuan dasar) barang ini yang ada di keranjang pending lain */
  const diPending = barangId => {
    let qty = 0, n = 0;
    pending.forEach(pd => {
      if (pd.id === cart.pending_id || !pd.cart || !Array.isArray(pd.cart.items)) return;
      let ada = false;
      pd.cart.items.forEach(it => {
        if (it.barang_id !== barangId || !bmap[barangId]) return;
        const st = bmap[barangId].satuan.find(x => x.id === it.satuan_id);
        qty += (Number(it.qty) || 0) * (st ? st.isi : 1);
        ada = true;
      });
      if (ada) n++;
    });
    return { qty, n };
  };

  const renderKategori = () => {
    pref.kat = fillKategori($('#pos-kat', el), barang, pref.kat);
    $('#pos-sort', el).value = pref.sort;
  };

  const renderGrid = () => {
    const rows = filterBarang();
    const shown = rows.slice(0, 120);
    $('#pos-grid', el).innerHTML = shown.length ? shown.map(b => {
      const s = satuanDasar(b);
      const low = b.stok <= b.stok_minimum;
      return `<button class="pcard" data-id="${esc(b.id)}">
        ${barangThumb(b, 200)}
        <div class="pcard-body">
          <div class="pcard-name">${esc(b.nama)}</div>
          <div class="pcard-price">${rp(hargaTampil(b, s))}<span class="muted">/${esc(s.satuan)}</span></div>
          <div class="pcard-stok ${b.stok <= 0 ? 'text-danger' : low ? 'text-warn' : 'muted'}">Stok ${fmtQty(b.stok)} ${esc(b.satuan_dasar)}</div>
          ${JUAL && diPending(b.id).qty ? `<div class="pcard-pend">📋 ${fmtQty(diPending(b.id).qty)} di pending</div>` : ''}
        </div></button>`;
    }).join('') + (rows.length > shown.length ? `<p class="muted center full">+${rows.length - shown.length} barang lain, persempit pencarian</p>` : '')
      : emptyState(barang.length ? 'Barang tidak ditemukan' : 'Belum ada barang. Tambahkan di menu Barang.', '🔍');
  };

  /* ---------- keranjang ---------- */
  const diskNom = (tipe, nilai, dasar) => {
    const v = tipe === '%' ? Math.round(dasar * Math.min(100, Math.max(0, Number(nilai) || 0)) / 100) : Math.round(Number(nilai) || 0);
    return Math.min(Math.max(0, v), dasar);
  };

  const calcLine = it => {
    const b = bmap[it.barang_id];
    const s = b.satuan.find(x => x.id === it.satuan_id);
    let harga;
    if (JUAL) harga = (admin && it.harga != null) ? it.harga : s.harga_jual;
    else harga = it.harga != null ? it.harga : Math.round((b.harga_beli || 0) * s.isi);
    const kotor = Math.round(harga * (Number(it.qty) || 0));
    const disk = diskNom(it.diskon_tipe, it.diskon_nilai, kotor);
    return { b, s, harga, kotor, disk, sub: kotor - disk };
  };

  const calc = () => {
    let bruto = 0, dItem = 0, subtotal = 0;
    const lines = cart.items.map(it => { const c = calcLine(it); bruto += c.kotor; dItem += c.disk; subtotal += c.sub; return c; });
    const dNota = diskNom(cart.diskon_tipe, cart.diskon_nilai, subtotal);
    const ongkir = JUAL && cart.kirim ? Math.max(0, Number(cart.kirim.ongkir) || 0) : 0;
    const total = subtotal - dNota + ongkir;
    let tunai = 0, transfer = 0;
    if (cart.metode === 'Tunai') {
      if (cart.dibayarAuto) cart.dibayar = total;
      tunai = cart.dibayar || 0;
    } else if (cart.metode === 'Transfer') {
      if (cart.transferAuto) cart.transfer = total;
      transfer = cart.transfer || 0;
    } else {
      transfer = cart.transfer || 0;
      if (cart.dibayarAuto) cart.dibayar = Math.max(0, total - transfer);
      tunai = cart.dibayar || 0;
    }
    const tunaiPakai = Math.min(tunai, Math.max(0, total - transfer));
    const dibayar = tunaiPakai + Math.min(transfer, total);
    return { lines, bruto, dItem, subtotal, dNota, ongkir, total, tunai, transfer, dibayar, kembali: tunai - tunaiPakai,
      sisa: Math.max(0, total - dibayar), overTransfer: transfer > total,
      count: cart.items.reduce((n, it) => n + (Number(it.qty) || 0), 0) };
  };

  const addItem = (b, s, qty) => {
    s = s || satuanDasar(b);
    const ex = cart.items.find(it => it.barang_id === b.id && it.satuan_id === s.id);
    if (ex) ex.qty = Math.round(((Number(ex.qty) || 0) + (qty || 1)) * 1000) / 1000;
    else cart.items.push({ barang_id: b.id, satuan_id: s.id, qty: qty || 1, harga: null, diskon_tipe: 'Rp', diskon_nilai: 0 });
    if (JUAL) {
      const need = cart.items.filter(it => it.barang_id === b.id).reduce((n, it) => n + it.qty * b.satuan.find(x => x.id === it.satuan_id).isi, 0);
      const pd = diPending(b.id);
      if (need > b.stok) toast(`Stok ${b.nama} tinggal ${fmtQty(b.stok)} ${b.satuan_dasar}`, 'warn');
      else if (pd.qty && need > b.stok - pd.qty) {
        toast(`Perhatian: stok ${b.nama} ${fmtQty(b.stok)}, ${fmtQty(pd.qty)} sedang di ${pd.n} keranjang pending`, 'warn');
      }
    }
    saveCart();
    renderCart();
    flashBar();
    return b.nama + ' (' + s.satuan + ')';
  };

  const flashBar = () => {
    const bar = $('#pos-bar', el);
    bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash');
  };

  const renderCart = () => {
    const c = calc();
    const cp = $('#cart-pending', el);
    cp.hidden = !cart.pending_id;
    cp.textContent = cart.pending_id ? '📋 Dari pending: ' + (cart.pending_label || '') : '';
    const th = $('#cart-tahan', el);
    if (th) th.disabled = !cart.items.length;
    $('#cart-items', el).innerHTML = c.lines.length ? c.lines.map((l, i) => {
      const it = cart.items[i];
      return `<div class="cart-line" data-i="${i}">
        <div class="cl-top">
          <div class="cl-name" data-edit>${esc(l.b.nama)}</div>
          <button class="icon-btn icon-sm" data-del aria-label="Hapus">✕</button>
        </div>
        <div class="cl-mid">
          ${l.b.satuan.length > 1
            ? `<select data-sat>${l.b.satuan.map(s => `<option value="${esc(s.id)}" ${s.id === it.satuan_id ? 'selected' : ''}>${esc(s.satuan)}${s.isi !== 1 ? ' (' + fmtQty(s.isi) + ')' : ''}</option>`).join('')}</select>`
            : `<span class="muted small">${esc(l.s.satuan)}</span>`}
          <button class="link small" data-edit>@ ${rp(l.harga)}${l.disk ? ` <span class="text-ok">−${rp(l.disk)}</span>` : ''} ✎</button>
        </div>
        <div class="cl-bot">
          <div class="stepper"><button data-minus>−</button><input data-qty type="number" inputmode="decimal" min="0" step="any" value="${it.qty}"><button data-plus>+</button></div>
          <b class="cl-sub">${rp(l.sub)}</b>
        </div>
      </div>`;
    }).join('') : emptyState(JUAL ? 'Keranjang kosong. Ketuk barang atau scan barcode.' : 'Belum ada barang. Ketuk barang atau scan barcode.', '🛒');
    renderSummary(c);
  };

  const renderSummary = c => {
    c = c || calc();
    const pihakLabel = cart.pihak ? cart.pihak.nama : (JUAL ? 'Umum' : '— pilih supplier —');
    $('#cart-summary', el).innerHTML = `
      <div class="sum-row"><span>Subtotal</span><span>${rp(c.subtotal)}</span></div>
      <div class="sum-row">
        <span>Diskon nota ${!admin && JUAL ? `<span class="muted small">(maks ${S.maks_diskon_kasir || 0}%)</span>` : ''}</span>
        <span class="disc-input">
          <button class="btn btn-sm" id="disc-type">${cart.diskon_tipe}</button>
          <input id="disc-val" type="text" inputmode="decimal" value="${cart.diskon_nilai ? (cart.diskon_tipe === '%' ? cart.diskon_nilai : num(cart.diskon_nilai)) : ''}" placeholder="0">
        </span>
      </div>
      ${c.dItem + c.dNota > 0 ? `<div class="sum-row muted small"><span>Total diskon</span><span>−${rp(c.dItem + c.dNota)}</span></div>` : ''}
      ${cart.kirim ? `<div class="sum-row" id="sum-ongkir"><span>🚚 Ongkir</span><span>${rp(c.ongkir)}</span></div>` : ''}
      <div class="sum-row sum-total"><span>TOTAL</span><span id="sum-total">${rp(c.total)}</span></div>
      <button class="pihak-btn" id="pihak-btn">${JUAL ? '👤 Pelanggan' : '🚚 Supplier'}: <b>${esc(pihakLabel)}</b> ›</button>
      ${JUAL ? `<div class="kirim-box ${cart.kirim ? 'on' : ''}">
        <label class="check"><input type="checkbox" id="kirim-on" ${cart.kirim ? 'checked' : ''}> 🚚 <b>Diantar</b> ke alamat pelanggan</label>
        ${cart.kirim ? `
          <div class="row-2"><label>Nama penerima<input id="k-nama" value="${esc(cart.kirim.nama)}"></label>
            <label>No. HP<input id="k-hp" inputmode="tel" value="${esc(cart.kirim.hp)}" placeholder="08..."></label></div>
          <label>Alamat lengkap *<textarea id="k-alamat" rows="2" placeholder="Jalan, RT/RW, desa, patokan...">${esc(cart.kirim.alamat)}</textarea></label>
          <div class="row-2"><label>Tanggal antar<input type="date" id="k-jadwal" value="${esc(cart.kirim.jadwal)}"></label>
            <label>Ongkir${moneyInput('id="k-ongkir"', cart.kirim.ongkir || '')}</label></div>
          <label>Catatan pengantaran<input id="k-catatan" value="${esc(cart.kirim.catatan)}" placeholder="misal: lantai 2, telepon dulu, antar sore"></label>` : ''}
      </div>` : ''}
      <div class="pay-box">
        <div class="seg seg-full" id="pay-metode">
          ${[['Tunai', '💵 Tunai'], ['Transfer', '🏦 Transfer'], ['Split', 'Tunai + Transfer']].map(m =>
            `<button type="button" data-m="${m[0]}" class="${cart.metode === m[0] ? 'active' : ''}">${m[1]}</button>`).join('')}
        </div>
        ${cart.metode !== 'Tunai' ? `
          <label>Jumlah transfer${moneyInput('id="pay-transfer"', c.transfer)}</label>
          ${REK.length
            ? `<label>Ke rekening<select id="pay-rek"><option value="">— pilih rekening —</option>${REK.map(r => `<option ${r === cart.rekening ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>`
            : `<label>Bank / rekening tujuan <span class="muted small">(opsional)</span><input id="pay-rek" value="${esc(cart.rekening)}" placeholder="misal BRI"></label>`}` : ''}
        ${cart.metode !== 'Transfer' ? `<label>${cart.metode === 'Split' ? 'Sisanya tunai' : 'Uang diterima (tunai)'}${moneyInput('id="pay-val"', c.tunai)}</label>` : ''}
        <div class="chips pay-quick" id="pay-quick"></div>
        <div id="pay-info"></div>
        <label id="jt-wrap">Jatuh tempo<input type="date" id="pay-jt" value="${esc(cart.jatuh_tempo)}"></label>
        <label>Keterangan<textarea id="pay-ket" rows="2" placeholder="Catatan transaksi (opsional)">${esc(cart.keterangan)}</textarea></label>
      </div>
      <button class="btn btn-primary btn-block btn-lg" id="btn-simpan" ${cart.items.length ? '' : 'disabled'}>💾 Simpan ${JUAL ? 'Transaksi' : 'Pembelian'}</button>`;
    bindSummary();
    updatePayInfo(c);
  };

  /** Update angka tanpa render ulang input (supaya ketikan tidak hilang) */
  const updateTotals = () => {
    const c = calc();
    c.lines.forEach((l, i) => {
      const row = $(`.cart-line[data-i="${i}"] .cl-sub`, el);
      if (row) row.textContent = rp(l.sub);
    });
    const tot = $('#sum-total', el);
    if (tot) tot.textContent = rp(c.total);
    const so = $('#sum-ongkir span:last-child', el);
    if (so) so.textContent = rp(c.ongkir);
    const sub = $('#cart-summary .sum-row span:last-child', el);
    if (sub) sub.textContent = rp(c.subtotal);
    const pv = $('#pay-val', el), pt = $('#pay-transfer', el);
    if (cart.dibayarAuto && pv && document.activeElement !== pv) pv.value = num(c.tunai);
    if (cart.transferAuto && pt && document.activeElement !== pt) pt.value = num(c.transfer);
    updatePayInfo(c);
    saveCart();
  };

  const updatePayInfo = c => {
    $('#pos-bar', el).innerHTML = `<span>🛒 ${fmtQty(c.count)} item</span><b>${rp(c.total)}</b><span class="pos-bar-go">Bayar ›</span>`;
    const info = $('#pay-info', el);
    if (!info) return;
    if (c.overTransfer) {
      info.innerHTML = `<div class="alert alert-err small">Jumlah transfer melebihi total belanja</div>`;
    } else if (c.sisa > 0) {
      info.innerHTML = `<div class="alert alert-warn small">Kurang <b>${rp(c.sisa)}</b> → dicatat sebagai <b>${JUAL ? 'piutang pelanggan' : 'hutang ke supplier'}</b></div>`;
    } else if (c.kembali > 0) {
      info.innerHTML = `<div class="kembali">Kembalian <b>${rp(c.kembali)}</b></div>`;
    } else info.innerHTML = c.total > 0 ? `<div class="muted small">Lunas${cart.metode === 'Tunai' ? ' (uang pas)' : c.transfer > 0 && c.tunai > 0 ? ` · transfer ${rp(c.transfer)} + tunai ${rp(c.dibayar - c.transfer)}` : ''}</div>` : '';
    const jt = $('#jt-wrap', el);
    if (jt) jt.style.display = c.sisa > 0 ? '' : 'none';
    const quick = $('#pay-quick', el);
    if (quick) {
      const opts = [];
      const t = c.total;
      if (t > 0 && cart.metode === 'Transfer') opts.push(['Lunas', t]);
      if (t > 0 && cart.metode === 'Tunai') {
        opts.push(['Uang pas', t]);
        [5000, 10000, 20000, 50000, 100000, 500000, 1000000].forEach(step => {
          const v = Math.ceil(t / step) * step;
          if (v > t && !opts.some(o => o[1] === v) && opts.length < 5) opts.push([num(v), v]);
        });
      }
      opts.push([JUAL ? 'Hutang (0)' : 'Belum bayar (0)', 0]);
      const auto = cart.metode === 'Transfer' ? cart.transferAuto : cart.dibayarAuto;
      quick.innerHTML = opts.map(o => `<button class="chip ${(auto && (o[0] === 'Uang pas' || o[0] === 'Lunas')) || (!auto && c.dibayar === o[1] && c.kembali === 0 && o[1] === 0) || (!auto && cart.metode === 'Tunai' && cart.dibayar === o[1] && o[1] > 0) ? 'active' : ''}" data-v="${o[1]}" data-l="${esc(o[0])}">${o[0]}</button>`).join('');
    }
  };

  const bindSummary = () => {
    $('#disc-type', el).onclick = () => {
      cart.diskon_tipe = cart.diskon_tipe === 'Rp' ? '%' : 'Rp';
      cart.diskon_nilai = 0;
      saveCart(); renderSummary();
    };
    $('#disc-val', el).oninput = e => {
      if (cart.diskon_tipe === 'Rp') {
        const d = e.target.value.replace(/\D/g, '');
        e.target.value = d ? Number(d).toLocaleString('id-ID') : '';
      }
      cart.diskon_nilai = cart.diskon_tipe === '%' ? Math.min(100, parseFloat(String(e.target.value).replace(',', '.')) || 0) : parseNum(e.target.value);
      updateTotals();
    };
    const pay = $('#pay-val', el), tr = $('#pay-transfer', el), rek = $('#pay-rek', el);
    if (pay) bindMoney(pay, v => { cart.dibayar = v; cart.dibayarAuto = false; updateTotals(); });
    if (tr) bindMoney(tr, v => { cart.transfer = v; cart.transferAuto = false; updateTotals(); });
    if (rek) rek.addEventListener(rek.tagName === 'SELECT' ? 'change' : 'input', e => { cart.rekening = e.target.value; saveCart(); });
    $('#pay-quick', el).onclick = e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      const v = Number(b.dataset.v), l = b.dataset.l;
      if (v === 0) { cart.dibayar = 0; cart.transfer = 0; cart.dibayarAuto = false; cart.transferAuto = false; }
      else if (l === 'Uang pas') cart.dibayarAuto = true;
      else if (l === 'Lunas') cart.transferAuto = true;
      else { cart.dibayar = v; cart.dibayarAuto = false; }
      calc();
      if (pay) pay.value = num(cart.dibayar);
      if (tr) tr.value = num(cart.transfer);
      updateTotals();
    };
    $('#pay-metode', el).onclick = e => {
      const b = e.target.closest('[data-m]');
      if (!b || b.dataset.m === cart.metode) return;
      cart.metode = b.dataset.m;
      cart.dibayarAuto = true;
      cart.transferAuto = cart.metode === 'Transfer';
      if (cart.metode === 'Split') cart.transfer = 0;
      if (REK.length === 1 && !cart.rekening) cart.rekening = REK[0];
      saveCart(); renderSummary();
    };
    $('#pay-jt', el).onchange = e => { cart.jatuh_tempo = e.target.value; saveCart(); };
    $('#pay-ket', el).oninput = e => { cart.keterangan = e.target.value; saveCart(); };
    $('#pihak-btn', el).onclick = async () => {
      const k = await pickKontak(kontakTipe, { allowUmum: JUAL });
      if (k === undefined) return;
      cart.pihak = k ? { id: k.id, nama: k.nama, hp: k.hp, alamat: k.alamat } : null;
      if (cart.kirim && k) {
        if (!cart.kirim.nama) cart.kirim.nama = k.nama;
        if (!cart.kirim.hp) cart.kirim.hp = k.hp || '';
        if (!cart.kirim.alamat) cart.kirim.alamat = k.alamat || '';
      }
      saveCart(); renderSummary();
    };
    const kOn = $('#kirim-on', el);
    if (kOn) kOn.onchange = () => {
      const p = cart.pihak || {};
      cart.kirim = kOn.checked ? { nama: p.nama || '', hp: p.hp || '', alamat: p.alamat || '', jadwal: todayStr(), ongkir: 0, catatan: '' } : null;
      saveCart(); renderSummary();
      if (cart.kirim) { const a = $(cart.kirim.alamat ? '#k-ongkir' : '#k-alamat', el); if (a) a.focus(); }
    };
    if (cart.kirim) {
      [['#k-nama', 'nama'], ['#k-hp', 'hp'], ['#k-alamat', 'alamat'], ['#k-jadwal', 'jadwal'], ['#k-catatan', 'catatan']].forEach(([sel, f]) => {
        const inp = $(sel, el);
        inp.addEventListener(f === 'jadwal' ? 'change' : 'input', () => { cart.kirim[f] = inp.value; saveCart(); });
      });
      bindMoney($('#k-ongkir', el), v => { cart.kirim.ongkir = v; updateTotals(); });
    }
    $('#btn-simpan', el).onclick = simpan;
  };

  /* ---------- edit baris (harga / diskon) ---------- */
  const editLine = i => {
    const it = cart.items[i];
    const l = calcLine(it);
    const canHarga = !JUAL || admin;
    const m = modal({
      title: l.b.nama,
      body: `<form id="el-form">
        <div class="row-2">
          <label>Satuan<select name="sat">${l.b.satuan.map(s => `<option value="${esc(s.id)}" ${s.id === it.satuan_id ? 'selected' : ''}>${esc(s.satuan)} (isi ${fmtQty(s.isi)})</option>`).join('')}</select></label>
          <label>Jumlah<input name="qty" type="number" inputmode="decimal" step="any" min="0" value="${it.qty}"></label>
        </div>
        <label>Harga ${JUAL ? 'jual' : 'beli'} per satuan ${canHarga ? '' : '<span class="muted small">(hanya admin yang bisa ubah)</span>'}
          ${moneyInput(`name="harga" ${canHarga ? '' : 'disabled'}`, l.harga)}</label>
        ${!JUAL ? `<p class="muted small">Harga beli terakhir: ${rp((l.b.harga_beli || 0) * l.s.isi)} / ${esc(l.s.satuan)}</p>` : ''}
        <label>Diskon barang ini
          <span class="disc-input"><select name="dt"><option ${it.diskon_tipe === 'Rp' ? 'selected' : ''}>Rp</option><option ${it.diskon_tipe === '%' ? 'selected' : ''}>%</option></select>
          <input name="dv" type="text" inputmode="decimal" value="${it.diskon_nilai || ''}" placeholder="0"></span></label>
      </form>`,
      footer: `<button class="btn btn-danger-ghost" data-hapus>Hapus</button><span class="flex1"></span>
               <button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>Simpan</button>`
    });
    const f = $('#el-form', m.el);
    if (canHarga) bindMoney(f.harga);
    f.sat.onchange = () => {
      const s = l.b.satuan.find(x => x.id === f.sat.value);
      f.harga.value = num(JUAL ? s.harga_jual : Math.round((l.b.harga_beli || 0) * s.isi));
    };
    $('[data-ok]', m.el).onclick = () => {
      const satBaru = f.sat.value;
      it.qty = Math.max(0, parseFloat(String(f.qty.value).replace(',', '.')) || 0);
      if (satBaru !== it.satuan_id) { it.satuan_id = satBaru; it.harga = null; }
      if (canHarga) {
        const s = l.b.satuan.find(x => x.id === satBaru);
        const def = JUAL ? s.harga_jual : Math.round((l.b.harga_beli || 0) * s.isi);
        const h = parseNum(f.harga.value);
        it.harga = h === def ? null : h;
      }
      it.diskon_tipe = f.dt.value;
      it.diskon_nilai = f.dt.value === '%' ? Math.min(100, parseFloat(String(f.dv.value).replace(',', '.')) || 0) : parseNum(f.dv.value);
      if (!it.qty) cart.items.splice(i, 1);
      saveCart(); renderCart(); m.close();
    };
    $('[data-hapus]', m.el).onclick = () => { cart.items.splice(i, 1); saveCart(); renderCart(); m.close(); };
  };

  /* ---------- simpan ---------- */
  const simpan = async () => {
    const c = calc();
    if (!cart.items.length) return;
    if (cart.items.some(it => !(Number(it.qty) > 0))) { toast('Ada jumlah barang yang 0', 'err'); return; }
    if (!JUAL && cart.items.some(it => calcLine(it).harga <= 0)) {
      if (!(await confirmBox('Ada barang dengan harga beli Rp0. Lanjutkan?'))) return;
    }
    if (cart.kirim && !String(cart.kirim.alamat || '').trim()) { toast('Isi alamat pengantaran', 'err'); $('#k-alamat', el).focus(); return; }
    if (c.overTransfer) { toast('Jumlah transfer melebihi total belanja', 'err'); return; }
    if (c.transfer > 0 && REK.length && !cart.rekening) { toast('Pilih rekening tujuan transfer', 'err'); $('#pay-rek', el).focus(); return; }
    if (c.sisa > 0 && !cart.pihak) {
      toast(`Belum lunas: pilih ${JUAL ? 'pelanggan' : 'supplier'} dulu supaya hutang tercatat`, 'err');
      $('#pihak-btn', el).click();
      return;
    }
    if (c.sisa > 0 && !(await confirmBox(`Sisa ${rp(c.sisa)} akan dicatat sebagai ${JUAL ? 'piutang' : 'hutang ke'} ${cart.pihak.nama}.\nLanjutkan?`))) return;

    const payload = {
      jenis, client_ref: cart.ref,
      pihak_id: cart.pihak ? cart.pihak.id : '',
      items: cart.items.map(it => ({
        barang_id: it.barang_id, satuan_id: it.satuan_id, qty: Number(it.qty),
        harga: (!JUAL || admin) ? calcLine(it).harga : undefined,
        diskon_tipe: it.diskon_tipe, diskon_nilai: it.diskon_nilai
      })),
      diskon_nota_tipe: cart.diskon_tipe, diskon_nota_nilai: cart.diskon_nilai,
      bayar_tunai: c.tunai, bayar_transfer: c.transfer, rekening: c.transfer > 0 ? cart.rekening : '', jatuh_tempo: c.sisa > 0 ? cart.jatuh_tempo : '', keterangan: cart.keterangan,
      kirim: JUAL && cart.kirim ? cart.kirim : undefined,
      pending_id: cart.pending_id || undefined
    };
    try {
      const res = await API.call('transaksiSimpan', payload, { text: 'Menyimpan transaksi...' });
      const hp = cart.pihak && cart.pihak.hp;
      cart = newCart();
      saveCart();
      $('#pos-cart', el).classList.remove('open');
      document.body.classList.remove('no-scroll');
      App.trxCache[periodeNow()] = null;
      reloadBarang(true).then(() => { renderGrid(); renderCart(); }).catch(() => { });
      if (JUAL) loadPending().catch(() => { });
      renderCart();
      showHasil(res, hp);
    } catch (e) { showError(e); }
  };

  const showHasil = (res, hp) => {
    const t = res.transaksi;
    const m = modal({
      title: JUAL ? 'Transaksi tersimpan' : 'Pembelian tersimpan',
      body: `<div class="center">
        <div class="big-check">✅</div>
        <div class="muted">${esc(t.id)}</div>
        <div class="big-total">${rp(t.total)}</div>
        <div class="muted small">${esc(t.metode)}${t.bayar_transfer > 0 ? ` · transfer ${rp(t.bayar_transfer)}${t.rekening ? ' ke ' + esc(t.rekening) : ''}` : ''}</div>
        ${res.kembalian > 0 ? `<div class="kembali">Kembalian <b>${rp(res.kembalian)}</b></div>` : ''}
        ${t.sisa > 0 ? `<div class="alert alert-warn">Sisa hutang <b>${rp(t.sisa)}</b> a.n. ${esc(t.pihak_nama)}</div>` : ''}
        ${res.pengiriman ? `<div class="alert alert-info small">🚚 Dijadwalkan diantar <b>${fmtTgl(res.pengiriman.jadwal, false)}</b> ke ${esc(res.pengiriman.nama)}</div>` : ''}
      </div>`,
      footer: `<button class="btn" data-print>🖨️ Cetak</button><button class="btn" data-wa>💬 WhatsApp</button>
               ${res.pengiriman ? `<button class="btn" data-sj>📄 Surat Jalan</button>` : ''}
               <button class="btn btn-primary" data-close>Transaksi baru</button>`,
      onClose: () => { if (window.matchMedia('(min-width: 900px)').matches) q.focus(); }
    });
    $('[data-print]', m.el).onclick = () => Struk.print(res);
    $('[data-wa]', m.el).onclick = () => Struk.wa(res, hp || (res.pengiriman && res.pengiriman.hp));
    if (res.pengiriman) $('[data-sj]', m.el).onclick = () => SuratJalan.print(res);
  };

  /* ---------- event ---------- */
  $('#pos-grid', el).onclick = e => {
    const c = e.target.closest('.pcard');
    if (c) addItem(bmap[c.dataset.id]);
  };
  $('#pos-kat', el).onchange = e => { pref.kat = e.target.value; filterPref('pos_' + jenis, pref); renderGrid(); };
  $('#pos-sort', el).onchange = e => { pref.sort = e.target.value; filterPref('pos_' + jenis, pref); renderGrid(); };
  q.addEventListener('input', debounce(renderGrid, 120));
  /** Enter: cocokkan barcode / kode persis (mendukung scanner USB/Bluetooth yang mengetik + Enter) */
  const cariPersis = code => {
    code = String(code).trim();
    if (!code) return null;
    const lc = code.toLowerCase();
    for (const b of barang) {
      const s = b.satuan.find(x => x.barcode && x.barcode === code);
      if (s) return { b, s };
    }
    const b = barang.find(x => x.kode.toLowerCase() === lc || x.id.toLowerCase() === lc);
    return b ? { b, s: satuanDasar(b) } : null;
  };
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const hit = cariPersis(q.value);
    if (hit) { addItem(hit.b, hit.s); q.value = ''; renderGrid(); return; }
    const rows = filterBarang();
    if (rows.length === 1) { addItem(rows[0]); q.value = ''; renderGrid(); }
    else if (!rows.length) toast('Barang tidak ditemukan: ' + q.value, 'err');
  });
  $('#pos-scan', el).onclick = () => Scanner.open({
    title: 'Scan barang', continuous: true,
    onScan: code => { const hit = cariPersis(code); return hit ? addItem(hit.b, hit.s) : null; }
  });

  const items = $('#cart-items', el);
  items.addEventListener('click', e => {
    const line = e.target.closest('.cart-line');
    if (!line) return;
    const i = Number(line.dataset.i);
    const it = cart.items[i];
    if (e.target.closest('[data-del]')) { cart.items.splice(i, 1); saveCart(); renderCart(); }
    else if (e.target.closest('[data-plus]')) { it.qty = Math.round(((Number(it.qty) || 0) + 1) * 1000) / 1000; saveCart(); renderCart(); }
    else if (e.target.closest('[data-minus]')) {
      it.qty = Math.round(((Number(it.qty) || 0) - 1) * 1000) / 1000;
      if (it.qty <= 0) cart.items.splice(i, 1);
      saveCart(); renderCart();
    } else if (e.target.closest('[data-edit]')) editLine(i);
  });
  items.addEventListener('input', e => {
    if (!e.target.matches('[data-qty]')) return;
    const i = Number(e.target.closest('.cart-line').dataset.i);
    cart.items[i].qty = Math.max(0, parseFloat(String(e.target.value).replace(',', '.')) || 0);
    updateTotals();
  });
  items.addEventListener('change', e => {
    if (e.target.matches('[data-qty]') && !(Number(e.target.value) > 0)) {
      cart.items.splice(Number(e.target.closest('.cart-line').dataset.i), 1);
      saveCart(); renderCart();
    }
    if (e.target.matches('[data-sat]')) {
      const it = cart.items[Number(e.target.closest('.cart-line').dataset.i)];
      it.satuan_id = e.target.value; it.harga = null;
      saveCart(); renderCart();
    }
  });
  $('#cart-clear', el).onclick = async () => {
    const msg = cart.pending_id ? 'Kosongkan keranjang?\n(Data di daftar pending tetap tersimpan.)' : 'Kosongkan keranjang?';
    if (!cart.items.length || await confirmBox(msg)) { cart = newCart(); saveCart(); renderCart(); }
  };

  /* ---------- keranjang pending ---------- */
  const loadPending = async () => {
    if (!JUAL) return;
    pending = await API.call('pendingList', {}, { silent: true });
    const n = $('#pend-n');
    if (n) n.textContent = pending.length || '';
  };

  const tutupPanel = () => { $('#pos-cart', el).classList.remove('open'); document.body.classList.remove('no-scroll'); };

  /** Tahan keranjang aktif. Mengembalikan true jika berhasil. */
  const tahan = async () => {
    if (!cart.items.length) return false;
    const label = await promptBox('⏸ Tahan keranjang', 'Label / nama pelanggan (agar mudah dicari)', {
      value: cart.pending_label || (cart.pihak ? cart.pihak.nama : ''), required: true
    });
    if (!label) return false;
    const c = calc();
    const simpanCart = Object.assign({}, cart, {
      items: cart.items.map(it => Object.assign({}, it, { harga_simpan: calcLine(it).harga }))
    });
    delete simpanCart.ref; delete simpanCart.pending_id; delete simpanCart.pending_label;
    try {
      await API.call('pendingSimpan', {
        id: cart.pending_id, label, pelanggan_nama: cart.pihak ? cart.pihak.nama : '', total: c.total, cart: simpanCart
      }, { text: 'Menahan keranjang...' });
      cart = newCart();
      saveCart(); renderCart(); tutupPanel();
      toast('Keranjang ditahan: ' + label);
      await loadPending();
      renderGrid();
      return true;
    } catch (e) { showError(e); return false; }
  };

  /** Pilihan jika keranjang aktif masih berisi saat membuka pending */
  const tanyaKeranjangAktif = () => new Promise(resolve => {
    let pilih = 'batal';
    const m = modal({
      title: 'Keranjang masih berisi',
      body: `<p>Keranjang sekarang berisi <b>${cart.items.length} barang</b>. Apa yang dilakukan dengan keranjang ini?</p>`,
      footer: `<button class="btn" data-close>Batal</button>
               <button class="btn btn-danger-ghost" data-p="buang">Buang</button>
               <button class="btn btn-primary" data-p="tahan">⏸ Tahan dulu</button>`,
      onClose: () => resolve(pilih)
    });
    $$('[data-p]', m.el).forEach(b => { b.onclick = () => { pilih = b.dataset.p; m.close(); }; });
  });

  const lanjutkan = async pd => {
    if (!pd.cart || !Array.isArray(pd.cart.items)) { toast('Data keranjang ini rusak, silakan hapus', 'err'); return; }
    if (cart.items.length && cart.pending_id !== pd.id) {
      const pilih = await tanyaKeranjangAktif();
      if (pilih === 'batal') return;
      if (pilih === 'tahan' && !(await tahan())) return;
    }
    await reloadBarang(true).catch(() => { });
    const items = pd.cart.items.filter(it => bmap[it.barang_id] && bmap[it.barang_id].satuan.some(s => s.id === it.satuan_id));
    cart = Object.assign(newCart(), pd.cart, { ref: uuid(), items, pending_id: pd.id, pending_label: pd.label });
    const catatan = [];
    if (items.length < pd.cart.items.length) catatan.push(`${pd.cart.items.length - items.length} barang sudah tidak dijual lagi dan dihapus dari keranjang.`);
    items.forEach(it => {
      const l = calcLine(it);
      if (it.harga_simpan != null && l.harga !== it.harga_simpan) catatan.push(`Harga ${l.b.nama} berubah: ${rp(it.harga_simpan)} → ${rp(l.harga)}`);
      const need = cart.items.filter(x => x.barang_id === it.barang_id).reduce((n, x) => n + x.qty * l.b.satuan.find(s => s.id === x.satuan_id).isi, 0);
      if (need > l.b.stok && !catatan.some(c => c.includes('Stok ' + l.b.nama))) catatan.push(`Stok ${l.b.nama} tinggal ${fmtQty(l.b.stok)} ${l.b.satuan_dasar}.`);
    });
    saveCart(); renderGrid(); renderCart();
    if (!window.matchMedia('(min-width: 900px)').matches) { $('#pos-cart', el).classList.add('open'); document.body.classList.add('no-scroll'); }
    if (catatan.length) modal({ title: 'Perhatian', body: `<ul class="pre-line">${catatan.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`, footer: `<button class="btn btn-primary" data-close>OK</button>` });
    else toast('Keranjang dilanjutkan: ' + pd.label);
  };

  const showPending = async () => {
    try { await loadPending(); } catch (e) { showError(e); return; }
    const m = modal({
      title: '📋 Keranjang pending',
      body: `<p class="muted small">Keranjang yang ditahan (belum dibayar, stok belum berkurang). Otomatis terhapus setelah ${App.settings.pending_hari || 7} hari.</p>
             ${pending.length ? `<input id="pd-q" type="search" placeholder="Cari label / pelanggan...">` : ''}
             <div id="pd-list"></div>`
    });
    const render = () => {
      const k = ($('#pd-q', m.el) || { value: '' }).value.trim().toLowerCase();
      const rows = pending.filter(p => !k || p.label.toLowerCase().includes(k) || p.pelanggan_nama.toLowerCase().includes(k));
      $('#pd-list', m.el).innerHTML = rows.length ? rows.map(p => `
        <div class="pend-item" data-id="${esc(p.id)}">
          <div class="flex1"><b>${esc(p.label)}</b>${p.id === cart.pending_id ? ' <span class="badge badge-info">sedang dibuka</span>' : ''}
            <div class="muted small">${p.cart && p.cart.items ? p.cart.items.length : 0} barang · ${esc(p.user_nama)} · ${fmtTgl(p.diubah)}</div>
            <div><b>${rp(p.total)}</b></div></div>
          <div class="btn-group">
            ${p.milik || isAdmin() ? `<button class="btn btn-sm btn-danger-ghost" data-hapus>Hapus</button>` : ''}
            <button class="btn btn-sm btn-primary" data-lanjut>Lanjutkan</button>
          </div>
        </div>`).join('') : emptyState(pending.length ? 'Tidak ditemukan' : 'Tidak ada keranjang yang ditahan', '📋');
    };
    if ($('#pd-q', m.el)) $('#pd-q', m.el).oninput = render;
    $('#pd-list', m.el).onclick = async e => {
      const row = e.target.closest('[data-id]');
      if (!row) return;
      const pd = pending.find(p => p.id === row.dataset.id);
      if (e.target.closest('[data-lanjut]')) { m.close(); lanjutkan(pd); }
      if (e.target.closest('[data-hapus]')) {
        if (!(await confirmBox(`Hapus keranjang pending "${pd.label}"?`, { danger: true, okText: 'Hapus' }))) return;
        try {
          await API.call('pendingHapus', { id: pd.id }, { text: 'Menghapus...' });
          if (cart.pending_id === pd.id) { cart.pending_id = ''; cart.pending_label = ''; saveCart(); renderCart(); }
          await loadPending();
          render(); renderGrid();
          toast('Pending dihapus');
        } catch (err) { showError(err); }
      }
    };
    render();
  };
  if (JUAL) $('#cart-tahan', el).onclick = tahan;
  $('#pos-bar', el).onclick = () => { $('#pos-cart', el).classList.add('open'); document.body.classList.add('no-scroll'); };
  $('#cart-close', el).onclick = () => { $('#pos-cart', el).classList.remove('open'); document.body.classList.remove('no-scroll'); };

  setActions(`${JUAL ? `<button class="btn btn-sm pend-btn" id="pos-pending" title="Keranjang pending">📋 Pending<span class="pend-n" id="pend-n"></span></button>` : ''}
    <button class="icon-btn" id="pos-refresh" title="Muat ulang barang">⟳</button>`);
  if (JUAL) $('#pos-pending').onclick = showPending;
  bindRefresh($('#pos-refresh'), async () => {
    await reloadBarang(true);
    await loadPending();
    renderKategori(); renderGrid(); renderCart();
  });

  await reloadBarang(false);
  if (JUAL) await loadPending().catch(() => { });
  renderKategori();
  renderGrid();
  renderCart();
  if (window.matchMedia('(min-width: 900px)').matches) q.focus();

  return () => document.body.classList.remove('no-scroll');
};
