'use strict';
/* =============================================================
 *  FRONTEND APLIKASI PENJUALAN & STOK (vanilla JavaScript)
 * ============================================================= */

// ---------- Helper ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
const fnum = n => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const monthStart = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), 1)); };

const state = {
  token: localStorage.getItem('token'),
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  barang: [],
  cart: []
};

const MENU = {
  admin: [
    ['dashboard', 'Dashboard'],
    ['kasir', 'Kasir'],
    ['barang', 'Barang & Stok'],
    ['masuk', 'Stok Masuk'],
    ['gerobak', 'Gerobak & Opname'],
    ['laporan', 'Laporan'],
    ['users', 'Pengguna'],
    ['database', 'Database'],
    ['akun', 'Akun']
  ],
  karyawan: [
    ['kasir', 'Kasir'],
    ['riwayat', 'Gerobak Saya'],
    ['akun', 'Akun']
  ]
};

// ---------- UI kecil ----------
let loadingCount = 0;
function loading(on) {
  loadingCount = Math.max(0, loadingCount + (on ? 1 : -1));
  $('#loading').classList.toggle('hidden', loadingCount === 0);
}

function toast(msg, type = 'ok') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), type === 'err' ? 5000 : 3000);
}

function table(cols, rows, opts = {}) {
  if (!rows.length) return `<p class="muted">${esc(opts.empty || 'Belum ada data')}</p>`;
  const head = cols.map(c => `<th class="${c.cls || ''}">${esc(c.label)}</th>`).join('');
  const body = rows.map((r, i) => '<tr>' + cols.map(c => {
    const val = c.html ? c.html(r, i) : esc(c.fmt ? c.fmt(r[c.key], r) : r[c.key]);
    return `<td class="${c.cls || ''}">${val}</td>`;
  }).join('') + '</tr>').join('');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${opts.foot || ''}</table></div>`;
}

function downloadCSV(filename, cols, rows) {
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.map(c => cell(c.label)).join(';')]
    .concat(rows.map(r => cols.map(c => cell(r[c.key])).join(';')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const stokOf = b => (b.stok_total ?? b.stok);
const signed = (v, f = fnum) => `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${v > 0 ? '+' : ''}${f(v)}</span>`;

function stokBadge(b) {
  if (b.aktif === false) return '<span class="badge off">Nonaktif</span>';
  if (stokOf(b) <= 0) return '<span class="badge bad">Habis</span>';
  if (stokOf(b) <= b.stok_min) return '<span class="badge warn">Menipis</span>';
  return '<span class="badge ok">Aman</span>';
}

// ---------- API ----------
async function api(action, data = {}) {
  loading(true);
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      // text/plain supaya tidak memicu CORS preflight (Apps Script tidak mendukung OPTIONS)
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, data, token: state.token })
    });
    if (!res.ok) throw new Error('Server error (' + res.status + ')');
    const json = await res.json();
    if (!json.ok) {
      if (json.code === 'AUTH') logout();
      throw new Error(json.error || 'Terjadi kesalahan');
    }
    return json.data;
  } catch (e) {
    if (e instanceof TypeError) throw new Error('Gagal terhubung ke server. Cek internet atau URL API.');
    if (e instanceof SyntaxError) throw new Error('Respon server tidak valid. Cek deployment Apps Script.');
    throw e;
  } finally {
    loading(false);
  }
}

async function loadBarang() {
  state.barang = await api('getBarang');
  return state.barang;
}

// ---------- Login / logout / routing ----------
function startApp() {
  $('#view-login').classList.add('hidden');
  $('#view-app').classList.remove('hidden');
  $('#who').textContent = `${state.user.nama} · ${state.user.role}`;
  const menu = MENU[state.user.role] || MENU.karyawan;
  $('#nav').innerHTML = menu.map(([k, l]) => `<a href="#${k}" data-page="${k}">${esc(l)}</a>`).join('');
  route();
}

function logout() {
  state.token = null;
  state.user = null;
  state.cart = [];
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  $('#view-app').classList.add('hidden');
  $('#view-login').classList.remove('hidden');
  $('#main').innerHTML = '';
  history.replaceState(null, '', location.pathname);
}

function route() {
  if (!state.token || !state.user) return;
  const menu = MENU[state.user.role] || MENU.karyawan;
  let page = location.hash.slice(1);
  if (!menu.some(m => m[0] === page)) page = menu[0][0];
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  $('#main').innerHTML = '';
  Promise.resolve(PAGES[page]()).catch(e => toast(e.message, 'err'));
}

// =============================================================
//  HALAMAN
// =============================================================
const PAGES = {};

// ---------- KASIR (admin & karyawan) ----------
PAGES.kasir = async function () {
  const main = $('#main');
  main.innerHTML = `
    <div class="grid2">
      <div class="card">
        <h2>Input Penjualan</h2>
        <div id="kasir-info"></div>
        <form id="f-add" class="form">
          <label>Cari barang
            <input id="cari" placeholder="Ketik nama atau kode..." autocomplete="off">
          </label>
          <label>Barang <select id="sel-barang"></select></label>
          <div class="row">
            <label>Jumlah <input id="qty" type="number" min="0.001" step="any" value="1" required></label>
            <label>Harga satuan <input id="harga" readonly></label>
          </div>
          <button class="btn primary" type="submit">+ Tambah ke Keranjang</button>
        </form>
      </div>
      <div class="card">
        <div class="card-head"><h2>Keranjang</h2><button class="btn small" id="btn-kosong" type="button">Kosongkan</button></div>
        <div id="cart"></div>
        <form id="f-simpan" class="form">
          <div class="row">
            <label>Pelanggan (opsional) <input id="pelanggan"></label>
            <label>Catatan (opsional) <input id="catatan"></label>
          </div>
          <div class="row">
            <label>Uang dibayar <input id="bayar" type="number" min="0" step="any" placeholder="0"></label>
            <label>Kembalian <input id="kembali" readonly></label>
          </div>
          <button class="btn success block" id="btn-simpan" type="submit">Simpan Penjualan</button>
        </form>
      </div>
    </div>`;

  await loadBarang();
  if (state.user.role !== 'admin' && !state.barang.some(b => b.stok > 0)) {
    $('#kasir-info').innerHTML = '<div class="alert" style="margin-bottom:10px">Gerobak Anda masih kosong. Minta admin mengisi gerobak dulu (menu Gerobak &amp; Opname).</div>';
  } else if (state.user.role === 'admin') {
    $('#kasir-info').innerHTML = '<p class="muted" style="margin-top:-6px">Penjualan admin mengambil stok <b>gudang</b>.</p>';
  }

  const sel = $('#sel-barang');
  const cariBarang = kode => state.barang.find(b => b.kode === kode);
  const diKeranjang = kode => state.cart.filter(c => c.kode === kode).reduce((s, c) => s + c.qty, 0);
  const totalCart = () => state.cart.reduce((s, c) => s + c.qty * c.harga, 0);

  function isiPilihan() {
    const q = $('#cari').value.trim().toLowerCase();
    const list = state.barang.filter(b => b.aktif && (b.nama.toLowerCase().includes(q) || b.kode.toLowerCase().includes(q)));
    sel.innerHTML = list.length
      ? list.map(b => {
          const sisa = b.stok - diKeranjang(b.kode);
          return `<option value="${esc(b.kode)}" ${sisa <= 0 ? 'disabled' : ''}>${esc(b.nama)} — ${rp(b.harga_jual)} (stok ${fnum(sisa)} ${esc(b.satuan)})</option>`;
        }).join('')
      : '<option value="">— tidak ada barang —</option>';
    updateHarga();
  }

  function updateHarga() {
    const b = cariBarang(sel.value);
    $('#harga').value = b ? rp(b.harga_jual) : '';
  }

  function hitungKembali() {
    const bayar = Number($('#bayar').value || 0);
    const k = bayar - totalCart();
    $('#kembali').value = $('#bayar').value === '' ? '' : (k < 0 ? 'Kurang ' + rp(-k) : rp(k));
  }

  function renderCart() {
    const rows = state.cart.map((c, i) => ({ ...c, i, sub: c.qty * c.harga }));
    $('#cart').innerHTML = table([
      { key: 'nama', label: 'Barang' },
      { key: 'qty', label: 'Qty', cls: 'right', fmt: (v, r) => `${fnum(v)} ${r.satuan}` },
      { key: 'harga', label: 'Harga', cls: 'right', fmt: rp },
      { key: 'sub', label: 'Subtotal', cls: 'right', fmt: rp },
      { label: '', html: r => `<button class="btn small danger" type="button" data-del="${r.i}">✕</button>` }
    ], rows, { empty: 'Keranjang kosong' }) + `<div class="total-box"><span>Total</span><span>${rp(totalCart())}</span></div>`;
    hitungKembali();
    isiPilihan();
  }

  $('#cari').addEventListener('input', isiPilihan);
  sel.addEventListener('change', updateHarga);
  $('#bayar').addEventListener('input', hitungKembali);
  $('#btn-kosong').addEventListener('click', () => { state.cart = []; renderCart(); });

  $('#cart').addEventListener('click', e => {
    const i = e.target.dataset.del;
    if (i !== undefined) { state.cart.splice(Number(i), 1); renderCart(); }
  });

  $('#f-add').addEventListener('submit', e => {
    e.preventDefault();
    const b = cariBarang(sel.value);
    const qty = Number($('#qty').value);
    if (!b) return toast('Pilih barang dulu', 'err');
    if (!(qty > 0)) return toast('Jumlah harus lebih dari 0', 'err');
    const sisa = b.stok - diKeranjang(b.kode);
    if (qty > sisa) return toast(`Stok ${b.nama} hanya tersisa ${fnum(sisa)}`, 'err');
    const ada = state.cart.find(c => c.kode === b.kode);
    if (ada) ada.qty = Math.round((ada.qty + qty) * 1000) / 1000;
    else state.cart.push({ kode: b.kode, nama: b.nama, satuan: b.satuan, harga: b.harga_jual, qty });
    $('#qty').value = 1;
    $('#cari').value = '';
    renderCart();
    $('#cari').focus();
  });

  $('#f-simpan').addEventListener('submit', async e => {
    e.preventDefault();
    if (!state.cart.length) return toast('Keranjang masih kosong', 'err');
    const bayar = $('#bayar').value;
    if (bayar !== '' && Number(bayar) < totalCart()) return toast('Uang dibayar kurang', 'err');
    if (!confirm(`Simpan penjualan sebesar ${rp(totalCart())}?`)) return;
    const btn = $('#btn-simpan');
    btn.disabled = true;
    try {
      const r = await api('addPenjualan', {
        items: state.cart.map(c => ({ kode: c.kode, qty: c.qty })),
        pelanggan: $('#pelanggan').value,
        catatan: $('#catatan').value
      });
      toast(`Tersimpan! Nota ${r.id} · ${rp(r.total)}`);
      state.cart = [];
      $('#f-simpan').reset();
      await loadBarang();
      renderCart();
    } catch (err) {
      toast(err.message, 'err');
      loadBarang().then(renderCart).catch(() => {});
    } finally {
      btn.disabled = false;
    }
  });

  renderCart();
};

// ---------- RIWAYAT HARI INI (karyawan) ----------
PAGES.riwayat = async function () {
  const [g, rows] = await Promise.all([api('getStokSaya'), api('getPenjualanSaya')]);
  const stokRows = g.items.filter(x => x.awal || x.dibawa || x.terjual || x.sisa);
  const nota = {};
  rows.forEach(r => {
    (nota[r.id] = nota[r.id] || { id: r.id, tanggal: r.tanggal, pelanggan: r.pelanggan, items: [], total: 0 });
    nota[r.id].items.push(`${r.nama_barang} × ${fnum(r.qty)}`);
    nota[r.id].total += Number(r.total);
  });
  const list = Object.values(nota);
  const total = list.reduce((s, n) => s + n.total, 0);
  $('#main').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="lbl">Uang yang harus disetor</div><div class="val">${rp(g.omzet)}</div><div class="muted">${g.transaksi} transaksi sejak opname terakhir</div></div>
      <div class="stat"><div class="lbl">Sisa di gerobak</div><div class="val">${fnum(stokRows.reduce((s, x) => s + x.sisa, 0))}</div><div class="muted">total semua menu</div></div>
      <div class="stat"><div class="lbl">Penjualan hari ini</div><div class="val">${rp(total)}</div><div class="muted">${list.length} transaksi</div></div>
    </div>
    <div class="card">
      <h2>🛒 Stok Gerobak Saya</h2>
      <p class="muted">Sejak opname terakhir: <b>${esc(g.sejak || 'belum pernah')}</b>. Kolom <b>Sisa</b> = jumlah yang harus ada di gerobak saat pulang.</p>
      ${table([
        { key: 'nama', label: 'Menu' },
        { key: 'awal', label: 'Sisa awal', cls: 'right', fmt: fnum },
        { key: 'dibawa', label: 'Dibawa', cls: 'right', fmt: fnum },
        { key: 'terjual', label: 'Terjual', cls: 'right', fmt: fnum },
        { key: 'sisa', label: 'Sisa', cls: 'right', html: r => `<b>${fnum(r.sisa)}</b> ${esc(r.satuan)}` }
      ], stokRows, { empty: 'Gerobak masih kosong. Minta admin mengisi gerobak.' })}
    </div>
    <div class="card">
      <div class="card-head"><h2>Penjualan Saya Hari Ini</h2><button class="btn small" id="btn-refresh">Muat ulang</button></div>
      ${table([
        { key: 'tanggal', label: 'Waktu', fmt: v => v.slice(11) },
        { key: 'id', label: 'Nota' },
        { key: 'items', label: 'Barang', html: r => r.items.map(esc).join('<br>') },
        { key: 'pelanggan', label: 'Pelanggan' },
        { key: 'total', label: 'Total', cls: 'right', fmt: rp }
      ], list, { empty: 'Belum ada penjualan hari ini' })}
    </div>`;
  $('#btn-refresh').addEventListener('click', route);
};

// ---------- AKUN (ganti password) ----------
PAGES.akun = function () {
  $('#main').innerHTML = `
    <div class="card" style="max-width:420px">
      <h2>Ganti Password</h2>
      <p class="muted">Login sebagai <b>${esc(state.user.username)}</b> (${esc(state.user.role)})</p>
      <form id="f-pw" class="form">
        <label>Password lama <input type="password" name="lama" required autocomplete="current-password"></label>
        <label>Password baru <input type="password" name="baru" required minlength="6" autocomplete="new-password"></label>
        <label>Ulangi password baru <input type="password" name="ulang" required minlength="6" autocomplete="new-password"></label>
        <button class="btn primary" type="submit">Simpan</button>
      </form>
    </div>`;
  $('#f-pw').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    if (f.baru.value !== f.ulang.value) return toast('Ulangi password tidak sama', 'err');
    try {
      await api('gantiPassword', { lama: f.lama.value, baru: f.baru.value });
      f.reset();
      toast('Password berhasil diganti');
    } catch (err) { toast(err.message, 'err'); }
  });
};

// ---------- DASHBOARD (admin) ----------
PAGES.dashboard = async function () {
  const [lap, barang] = await Promise.all([
    api('getLaporan', { dari: monthStart(), sampai: today() }),
    loadBarang()
  ]);
  const hariIni = lap.penjualan.filter(r => r.tanggal.startsWith(today()));
  const omzetHariIni = hariIni.reduce((s, r) => s + Number(r.total), 0);
  const notaHariIni = new Set(hariIni.map(r => r.id)).size;
  const menipis = barang.filter(b => b.aktif && stokOf(b) <= b.stok_min).sort((a, b) => stokOf(a) - stokOf(b));
  const terlaris = lap.ringkasan.filter(r => r.terjual > 0).sort((a, b) => b.omzet - a.omzet).slice(0, 5);
  const maxOmzet = terlaris.length ? terlaris[0].omzet : 1;
  const nilaiStok = barang.reduce((s, b) => s + Math.max(0, stokOf(b)) * (b.harga_beli || 0), 0);

  $('#main').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="lbl">Penjualan hari ini</div><div class="val">${rp(omzetHariIni)}</div><div class="muted">${notaHariIni} transaksi</div></div>
      <div class="stat"><div class="lbl">Penjualan bulan ini</div><div class="val">${rp(lap.total.omzet)}</div><div class="muted">${lap.total.transaksi} transaksi</div></div>
      <div class="stat"><div class="lbl">Laba kotor bulan ini</div><div class="val">${rp(lap.total.laba)}</div></div>
      <div class="stat"><div class="lbl">Pembelian bulan ini</div><div class="val">${rp(lap.total.pembelian)}</div></div>
      <div class="stat"><div class="lbl">Nilai stok (harga beli)</div><div class="val">${rp(nilaiStok)}</div><div class="muted">gudang + semua gerobak</div></div>
      <div class="stat"><div class="lbl">Selisih opname bulan ini</div><div class="val">${signed(lap.total.selisih_stok, rp)}</div><div class="muted">selisih uang: ${signed(lap.total.selisih_uang, rp)}</div></div>
    </div>
    <div class="grid2">
      <div class="card">
        <h2>⚠️ Stok Menipis / Habis (${menipis.length})</h2>
        ${table([
          { key: 'nama', label: 'Barang' },
          { key: 'stok_total', label: 'Sisa', cls: 'right', fmt: (v, r) => `${fnum(v)} ${r.satuan}` },
          { key: 'stok_min', label: 'Min', cls: 'right', fmt: fnum },
          { label: 'Status', html: stokBadge }
        ], menipis, { empty: 'Semua stok aman 👍' })}
      </div>
      <div class="card">
        <h2>🏆 Terlaris Bulan Ini</h2>
        ${terlaris.length ? terlaris.map(t => `
          <div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between"><span>${esc(t.nama)}</span><b>${rp(t.omzet)}</b></div>
            <div class="muted" style="font-size:.85rem">${fnum(t.terjual)} ${esc(t.satuan)} terjual</div>
            <div class="bar"><span style="width:${Math.max(3, t.omzet / maxOmzet * 100)}%"></span></div>
          </div>`).join('') : '<p class="muted">Belum ada penjualan bulan ini</p>'}
      </div>
    </div>`;
};

// ---------- BARANG & STOK (admin) ----------
PAGES.barang = async function () {
  $('#main').innerHTML = `
    <div class="card">
      <div class="card-head"><h2 id="judul-form">Tambah Barang</h2><button class="btn small hidden" id="btn-batal-edit" type="button">Batal edit</button></div>
      <form id="f-barang" class="form">
        <input type="hidden" name="mode" value="baru">
        <div class="row">
          <label>Kode barang <input name="kode" required placeholder="mis. KS01"></label>
          <label>Nama barang <input name="nama" required></label>
        </div>
        <div class="row">
          <label>Satuan <input name="satuan" placeholder="cup / botol / pcs" value="cup"></label>
          <label>Stok minimum (peringatan) <input name="stok_min" type="number" min="0" step="any" value="5"></label>
        </div>
        <div class="row">
          <label>Harga beli (modal) <input name="harga_beli" type="number" min="0" step="any" required></label>
          <label>Harga jual <input name="harga_jual" type="number" min="0" step="any" required></label>
        </div>
        <div class="row">
          <label id="lbl-stok-awal">Stok awal (opsional) <input name="stok_awal" type="number" min="0" step="any" placeholder="0"></label>
          <label class="check"><input type="checkbox" name="aktif" checked> Aktif (tampil di kasir)</label>
        </div>
        <button class="btn primary" type="submit">Simpan Barang</button>
      </form>
    </div>
    <div class="card">
      <div class="card-head">
        <h2>Daftar Barang & Sisa Stok</h2>
        <div class="filters">
          <input id="cari-barang" placeholder="Cari..." style="width:180px">
          <button class="btn small" id="btn-csv-barang" type="button">Export CSV</button>
        </div>
      </div>
      <div id="tbl-barang"></div>
    </div>`;

  const f = $('#f-barang');
  const cols = [
    { key: 'kode', label: 'Kode' },
    { key: 'nama', label: 'Nama' },
    { key: 'satuan', label: 'Satuan' },
    { key: 'harga_beli', label: 'Harga Beli', cls: 'right', fmt: rp },
    { key: 'harga_jual', label: 'Harga Jual', cls: 'right', fmt: rp },
    { key: 'stok', label: 'Gudang', cls: 'right', fmt: fnum },
    { key: 'stok_gerobak', label: 'Di Gerobak', cls: 'right', fmt: fnum },
    { key: 'stok_total', label: 'Total', cls: 'right', fmt: fnum },
    { key: 'stok_min', label: 'Min', cls: 'right', fmt: fnum },
    { label: 'Status', html: stokBadge },
    { label: '', html: r => `<button class="btn small" type="button" data-edit="${esc(r.kode)}">Edit</button>` }
  ];

  function resetForm() {
    f.reset();
    f.mode.value = 'baru';
    f.kode.readOnly = false;
    $('#judul-form').textContent = 'Tambah Barang';
    $('#lbl-stok-awal').classList.remove('hidden');
    $('#btn-batal-edit').classList.add('hidden');
  }

  function render() {
    const q = $('#cari-barang').value.trim().toLowerCase();
    const rows = state.barang.filter(b => b.nama.toLowerCase().includes(q) || b.kode.toLowerCase().includes(q));
    $('#tbl-barang').innerHTML = table(cols, rows, { empty: 'Belum ada barang. Tambahkan lewat form di atas.' });
  }

  $('#cari-barang').addEventListener('input', render);
  $('#btn-batal-edit').addEventListener('click', resetForm);
  $('#btn-csv-barang').addEventListener('click', () =>
    downloadCSV(`stok-${today()}.csv`, cols.filter(c => c.key), state.barang));

  $('#tbl-barang').addEventListener('click', e => {
    const kode = e.target.dataset.edit;
    if (!kode) return;
    const b = state.barang.find(x => x.kode === kode);
    f.mode.value = 'edit';
    f.kode.value = b.kode;
    f.kode.readOnly = true;
    f.nama.value = b.nama;
    f.satuan.value = b.satuan;
    f.stok_min.value = b.stok_min;
    f.harga_beli.value = b.harga_beli;
    f.harga_jual.value = b.harga_jual;
    f.aktif.checked = b.aktif;
    $('#judul-form').textContent = 'Edit Barang: ' + b.nama;
    $('#lbl-stok-awal').classList.add('hidden');
    $('#btn-batal-edit').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    const data = {
      mode: f.mode.value,
      kode: f.kode.value,
      nama: f.nama.value,
      satuan: f.satuan.value,
      stok_min: f.stok_min.value,
      harga_beli: f.harga_beli.value,
      harga_jual: f.harga_jual.value,
      stok_awal: f.stok_awal.value,
      aktif: f.aktif.checked
    };
    if (Number(data.harga_jual) < Number(data.harga_beli) && !confirm('Harga jual lebih kecil dari harga beli. Lanjutkan?')) return;
    try {
      await api('saveBarang', data);
      toast('Barang tersimpan');
      resetForm();
      await loadBarang();
      render();
    } catch (err) { toast(err.message, 'err'); }
  });

  await loadBarang();
  render();
};

// ---------- STOK MASUK / PEMBELIAN (admin) ----------
PAGES.masuk = async function () {
  $('#main').innerHTML = `
    <div class="card">
      <h2>Input Stok Masuk (Pembelian)</h2>
      <form id="f-masuk" class="form">
        <label>Barang <select name="kode" required></select></label>
        <div class="row">
          <label>Jumlah masuk <input name="qty" type="number" min="0.001" step="any" required></label>
          <label>Harga beli per satuan <input name="harga_beli" type="number" min="0" step="any" required></label>
        </div>
        <div class="row">
          <label>Supplier (opsional) <input name="supplier"></label>
          <label>Catatan (opsional) <input name="catatan"></label>
        </div>
        <div class="muted" id="info-masuk"></div>
        <button class="btn primary" type="submit">Simpan Stok Masuk</button>
      </form>
    </div>
    <div class="card">
      <h2>Riwayat Stok Masuk 30 Hari Terakhir</h2>
      <div id="tbl-masuk"></div>
    </div>`;

  const f = $('#f-masuk');
  const info = () => {
    const b = state.barang.find(x => x.kode === f.kode.value);
    const qty = Number(f.qty.value || 0), hb = Number(f.harga_beli.value || 0);
    $('#info-masuk').textContent = b ? `Stok gudang sekarang: ${fnum(b.stok)} ${b.satuan} → setelah masuk: ${fnum(b.stok + qty)} ${b.satuan}. Total belanja: ${rp(qty * hb)}` : '';
  };

  async function muat() {
    const [barang, lap] = await Promise.all([loadBarang(), api('getLaporan', { dari: daysAgo(30), sampai: today() })]);
    f.kode.innerHTML = barang.filter(b => b.aktif)
      .map(b => `<option value="${esc(b.kode)}">${esc(b.kode)} — ${esc(b.nama)} (stok ${fnum(b.stok)})</option>`).join('');
    const b = barang.find(x => x.kode === f.kode.value);
    if (b) f.harga_beli.value = b.harga_beli;
    info();
    $('#tbl-masuk').innerHTML = table([
      { key: 'tanggal', label: 'Tanggal' },
      { key: 'nama_barang', label: 'Barang' },
      { key: 'qty', label: 'Qty', cls: 'right', fmt: fnum },
      { key: 'harga_beli', label: 'Harga', cls: 'right', fmt: rp },
      { key: 'total', label: 'Total', cls: 'right', fmt: rp },
      { key: 'supplier', label: 'Supplier' },
      { key: 'catatan', label: 'Catatan' },
      { key: 'oleh', label: 'Oleh' }
    ], lap.pembelian);
  }

  f.kode.addEventListener('change', () => {
    const b = state.barang.find(x => x.kode === f.kode.value);
    if (b) f.harga_beli.value = b.harga_beli;
    info();
  });
  f.qty.addEventListener('input', info);
  f.harga_beli.addEventListener('input', info);

  f.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('addStokMasuk', {
        kode: f.kode.value, qty: f.qty.value, harga_beli: f.harga_beli.value,
        supplier: f.supplier.value, catatan: f.catatan.value
      });
      toast('Stok masuk tersimpan');
      const kode = f.kode.value;
      f.reset();
      await muat();
      f.kode.value = kode;
    } catch (err) { toast(err.message, 'err'); }
  });

  await muat();
};

// ---------- LAPORAN (admin) ----------
PAGES.laporan = async function () {
  $('#main').innerHTML = `
    <div class="card">
      <form id="f-lap" class="filters">
        <label>Dari <input type="date" name="dari" required></label>
        <label>Sampai <input type="date" name="sampai" required></label>
        <button class="btn primary" type="submit">Tampilkan</button>
        <button class="btn" type="button" data-q="hari">Hari ini</button>
        <button class="btn" type="button" data-q="7">7 hari</button>
        <button class="btn" type="button" data-q="bulan">Bulan ini</button>
      </form>
    </div>
    <div id="hasil"></div>`;

  const f = $('#f-lap');
  f.dari.value = monthStart();
  f.sampai.value = today();

  const colRing = [
    { key: 'kode', label: 'Kode' },
    { key: 'nama', label: 'Barang' },
    { key: 'masuk', label: 'Masuk (beli)', cls: 'right', fmt: fnum },
    { key: 'nilai_beli', label: 'Nilai Beli', cls: 'right', fmt: rp },
    { key: 'terjual', label: 'Terjual', cls: 'right', fmt: fnum },
    { key: 'omzet', label: 'Omzet', cls: 'right', fmt: rp },
    { key: 'laba', label: 'Laba Kotor', cls: 'right', fmt: rp },
    { key: 'selisih', label: 'Selisih Opname', cls: 'right', fmt: fnum },
    { key: 'nilai_selisih', label: 'Nilai Selisih', cls: 'right', fmt: rp },
    { key: 'sisa_gudang', label: 'Sisa Gudang', cls: 'right', fmt: fnum },
    { key: 'sisa_gerobak', label: 'Sisa Gerobak', cls: 'right', fmt: fnum },
    { key: 'sisa', label: 'Sisa Total', cls: 'right', fmt: fnum }
  ];
  const colSetor = [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'karyawan', label: 'Karyawan' },
    { key: 'penjualan_sistem', label: 'Penjualan (sistem)', cls: 'right', fmt: rp },
    { key: 'uang_setor', label: 'Uang Disetor', cls: 'right', fmt: rp },
    { key: 'selisih_uang', label: 'Selisih Uang', cls: 'right', fmt: rp },
    { key: 'nilai_selisih_stok', label: 'Selisih Stok (Rp)', cls: 'right', fmt: rp },
    { key: 'catatan', label: 'Catatan' }
  ];
  const colOpname = [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'karyawan', label: 'Karyawan' },
    { key: 'nama_barang', label: 'Menu' },
    { key: 'stok_sistem', label: 'Sistem', cls: 'right', fmt: fnum },
    { key: 'stok_fisik', label: 'Fisik', cls: 'right', fmt: fnum },
    { key: 'selisih', label: 'Selisih', cls: 'right', fmt: fnum },
    { key: 'nilai_selisih', label: 'Nilai', cls: 'right', fmt: rp }
  ];
  const colJual = [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'id', label: 'Nota' },
    { key: 'nama_barang', label: 'Barang' },
    { key: 'qty', label: 'Qty', cls: 'right', fmt: fnum },
    { key: 'harga_jual', label: 'Harga', cls: 'right', fmt: rp },
    { key: 'total', label: 'Total', cls: 'right', fmt: rp },
    { key: 'pelanggan', label: 'Pelanggan' },
    { key: 'oleh', label: 'Kasir' },
    { key: 'lokasi', label: 'Dari', fmt: v => (!v || v === 'GUDANG') ? 'Gudang' : 'Gerobak ' + v }
  ];
  const colBeli = [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'nama_barang', label: 'Barang' },
    { key: 'qty', label: 'Qty', cls: 'right', fmt: fnum },
    { key: 'harga_beli', label: 'Harga', cls: 'right', fmt: rp },
    { key: 'total', label: 'Total', cls: 'right', fmt: rp },
    { key: 'supplier', label: 'Supplier' },
    { key: 'oleh', label: 'Oleh' }
  ];

  async function tampil() {
    const lap = await api('getLaporan', { dari: f.dari.value, sampai: f.sampai.value });
    const ring = lap.ringkasan.filter(r => r.masuk || r.terjual || r.sisa || r.selisih);
    const opSelisih = lap.opname.filter(r => Number(r.selisih) !== 0);
    const periode = `${lap.dari}_sd_${lap.sampai}`;
    $('#hasil').innerHTML = `
      <div class="stats">
        <div class="stat"><div class="lbl">Omzet penjualan</div><div class="val">${rp(lap.total.omzet)}</div></div>
        <div class="stat"><div class="lbl">Laba kotor</div><div class="val">${rp(lap.total.laba)}</div></div>
        <div class="stat"><div class="lbl">Total pembelian</div><div class="val">${rp(lap.total.pembelian)}</div></div>
        <div class="stat"><div class="lbl">Jumlah transaksi</div><div class="val">${lap.total.transaksi}</div></div>
        <div class="stat"><div class="lbl">Selisih stok opname</div><div class="val">${signed(lap.total.selisih_stok, rp)}</div></div>
        <div class="stat"><div class="lbl">Selisih uang setoran</div><div class="val">${signed(lap.total.selisih_uang, rp)}</div></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Ringkasan per Barang</h2><button class="btn small" data-csv="ring">Export CSV</button></div>
        ${table(colRing, ring)}
      </div>
      <div class="card">
        <div class="card-head"><h2>Barang Terjual (${lap.penjualan.length} baris)</h2><button class="btn small" data-csv="jual">Export CSV</button></div>
        ${table(colJual.concat([{ label: '', html: r => `<button class="btn small danger" data-batal="${esc(r.id)}">Batalkan nota</button>` }]), lap.penjualan)}
      </div>
      <div class="card">
        <div class="card-head"><h2>Barang Dibeli / Stok Masuk (${lap.pembelian.length} baris)</h2><button class="btn small" data-csv="beli">Export CSV</button></div>
        ${table(colBeli, lap.pembelian)}
      </div>
      <div class="card">
        <div class="card-head"><h2>Setoran & Opname Gerobak (${lap.setoran.length})</h2><button class="btn small" data-csv="setor">Export CSV</button></div>
        ${table(colSetor, lap.setoran, { empty: 'Belum ada opname di periode ini' })}
        <h3 style="margin-top:16px">Menu yang selisih saat opname</h3>
        ${table(colOpname, opSelisih, { empty: 'Tidak ada selisih stok 👍' })}
      </div>`;

    $('#hasil').onclick = async e => {
      const csv = e.target.dataset.csv;
      if (csv === 'ring') downloadCSV(`ringkasan-${periode}.csv`, colRing, ring);
      if (csv === 'jual') downloadCSV(`penjualan-${periode}.csv`, colJual, lap.penjualan);
      if (csv === 'beli') downloadCSV(`pembelian-${periode}.csv`, colBeli, lap.pembelian);
      if (csv === 'setor') downloadCSV(`setoran-${periode}.csv`, colSetor, lap.setoran);
      const id = e.target.dataset.batal;
      if (id) {
        if (!confirm(`Batalkan seluruh nota ${id}? Stok akan dikembalikan.`)) return;
        try {
          await api('batalkanPenjualan', { id });
          toast('Nota dibatalkan');
          tampil();
        } catch (err) { toast(err.message, 'err'); }
      }
    };
  }

  f.addEventListener('submit', e => { e.preventDefault(); tampil().catch(err => toast(err.message, 'err')); });
  f.addEventListener('click', e => {
    const q = e.target.dataset.q;
    if (!q) return;
    f.sampai.value = today();
    f.dari.value = q === 'hari' ? today() : q === '7' ? daysAgo(6) : monthStart();
    tampil().catch(err => toast(err.message, 'err'));
  });

  await tampil();
};

// ---------- GEROBAK & OPNAME (admin) ----------
PAGES.gerobak = async function () {
  const main = $('#main');
  let pilih = state.gerobakKaryawan || '';

  async function muat() {
    const r = await api('getGerobak', { karyawan: pilih });
    if (!r.data) {
      main.innerHTML = '<div class="card"><h2>Belum ada karyawan</h2><p class="muted">Tambahkan akun karyawan dulu di menu <a href="#users">Pengguna</a>.</p></div>';
      return;
    }
    const g = r.data;
    pilih = state.gerobakKaryawan = g.karyawan;
    const nama = (r.karyawanList.find(k => k.username === pilih) || {}).nama || pilih;
    const distItems = g.items.filter(x => x.aktif);
    const opItems = g.items.filter(x => x.awal || x.dibawa || x.terjual || x.sisa);
    const sum = (arr, k) => arr.reduce((s, x) => s + Number(x[k] || 0), 0);

    main.innerHTML = `
      <div class="card">
        <div class="filters">
          <label>Gerobak milik
            <select id="sel-k">${r.karyawanList.map(k => `<option value="${esc(k.username)}" ${k.username === pilih ? 'selected' : ''}>${esc(k.nama)} (${esc(k.username)})</option>`).join('')}</select>
          </label>
          <button class="btn" id="btn-reload" type="button">Muat ulang</button>
        </div>
        <p class="muted" style="margin:10px 0 0">Sesi jualan berjalan sejak opname terakhir: <b>${esc(g.sejak || 'belum pernah opname')}</b></p>
      </div>
      <div class="stats">
        <div class="stat"><div class="lbl">Penjualan sesi ini</div><div class="val">${rp(g.omzet)}</div><div class="muted">${g.transaksi} transaksi</div></div>
        <div class="stat"><div class="lbl">Dibawa</div><div class="val">${fnum(sum(opItems, 'dibawa'))}</div><div class="muted">+ sisa awal ${fnum(sum(opItems, 'awal'))}</div></div>
        <div class="stat"><div class="lbl">Terjual</div><div class="val">${fnum(sum(opItems, 'terjual'))}</div></div>
        <div class="stat"><div class="lbl">Sisa di gerobak (sistem)</div><div class="val">${fnum(sum(opItems, 'sisa'))}</div></div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>1️⃣ Isi Gerobak (berangkat jualan)</h2>
          <select id="arah" style="width:auto">
            <option value="bawa">Gudang → gerobak (isi)</option>
            <option value="kembali">Gerobak → gudang (ambil kembali)</option>
          </select>
        </div>
        <form id="f-dist">
          ${table([
            { key: 'nama', label: 'Menu' },
            { key: 'gudang', label: 'Gudang', cls: 'right', fmt: fnum },
            { key: 'sisa', label: 'Gerobak', cls: 'right', fmt: fnum },
            { label: 'Jumlah', html: (x, i) => `<input type="number" min="0" step="any" class="in-dist" data-kode="${esc(x.kode)}" placeholder="0">` }
          ], distItems, { empty: 'Belum ada menu aktif' })}
          <label style="margin-top:10px">Catatan (opsional) <input name="catatan" placeholder="mis. shift pagi"></label>
          <button class="btn primary" type="submit" style="margin-top:10px">Simpan Muatan Gerobak</button>
        </form>
      </div>

      <div class="card">
        <h2>2️⃣ Opname (pulang jualan)</h2>
        <p class="muted">Hitung sisa barang yang benar-benar ada di gerobak, lalu isi kolom <b>Fisik</b>. Selisih minus = barang kurang / hilang.</p>
        <form id="f-op" class="form">
          ${table([
            { key: 'nama', label: 'Menu' },
            { key: 'awal', label: 'Sisa Awal', cls: 'right', fmt: fnum },
            { key: 'dibawa', label: 'Dibawa', cls: 'right', fmt: fnum },
            { key: 'terjual', label: 'Terjual', cls: 'right', fmt: fnum },
            { key: 'sisa', label: 'Sisa Sistem', cls: 'right', html: x => `<b>${fnum(x.sisa)}</b>` },
            { label: 'Fisik', html: x => `<input type="number" min="0" step="any" class="in-fisik" data-i="${opItems.indexOf(x)}" value="${Math.max(0, x.sisa)}">` },
            { label: 'Selisih', cls: 'right', html: x => `<span data-sel="${opItems.indexOf(x)}">0</span>` },
            { label: 'Nilai (harga jual)', cls: 'right', html: x => `<span data-nilai="${opItems.indexOf(x)}">Rp 0</span>` }
          ], opItems, { empty: 'Gerobak ini belum diisi dan belum ada penjualan.' })}
          <div class="row">
            <label>Penjualan menurut sistem <input value="${rp(g.omzet)}" readonly></label>
            <label>Uang yang disetor karyawan <input name="uang" type="number" min="0" step="any" value="${g.omzet}" required></label>
          </div>
          <label class="check"><input type="checkbox" name="kembalikan" checked> Kembalikan semua sisa fisik ke gudang (gerobak kosong lagi)</label>
          <label>Catatan opname (opsional) <input name="catatan" placeholder="mis. 1 cup tumpah"></label>
          <div class="total-box" style="flex-wrap:wrap;gap:8px"><span>Selisih stok: <span id="op-stok">Rp 0</span></span><span>Selisih uang: <span id="op-uang">Rp 0</span></span></div>
          <button class="btn success block" type="submit">Simpan Opname &amp; Setoran</button>
        </form>
      </div>

      <div class="card">
        <h2>Riwayat Setoran ${esc(nama)}</h2>
        ${table([
          { key: 'tanggal', label: 'Tanggal' },
          { key: 'penjualan_sistem', label: 'Penjualan', cls: 'right', fmt: rp },
          { key: 'uang_setor', label: 'Disetor', cls: 'right', fmt: rp },
          { key: 'selisih_uang', label: 'Selisih Uang', cls: 'right', html: x => signed(Number(x.selisih_uang), rp) },
          { key: 'nilai_selisih_stok', label: 'Selisih Stok', cls: 'right', html: x => signed(Number(x.nilai_selisih_stok), rp) },
          { key: 'catatan', label: 'Catatan' }
        ], r.riwayat, { empty: 'Belum pernah opname' })}
      </div>`;

    const fop = $('#f-op');
    function hitungOpname() {
      let totalNilai = 0;
      $$('.in-fisik', fop).forEach(inp => {
        const x = opItems[Number(inp.dataset.i)];
        const sel = Math.round((Number(inp.value || 0) - x.sisa) * 1000) / 1000;
        const nilai = sel * x.harga_jual;
        totalNilai += nilai;
        $(`[data-sel="${inp.dataset.i}"]`, fop).innerHTML = signed(sel);
        $(`[data-nilai="${inp.dataset.i}"]`, fop).innerHTML = signed(nilai, rp);
      });
      const selUang = Number(fop.uang.value || 0) - g.omzet;
      $('#op-stok').innerHTML = signed(totalNilai, rp);
      $('#op-uang').innerHTML = signed(selUang, rp);
      return { totalNilai, selUang };
    }
    fop.addEventListener('input', hitungOpname);
    hitungOpname();

    $('#sel-k').addEventListener('change', e => { pilih = e.target.value; muat().catch(err => toast(err.message, 'err')); });
    $('#btn-reload').addEventListener('click', () => muat().catch(err => toast(err.message, 'err')));

    $('#f-dist').addEventListener('submit', async e => {
      e.preventDefault();
      const items = $$('.in-dist').map(inp => ({ kode: inp.dataset.kode, qty: Number(inp.value || 0) })).filter(x => x.qty > 0);
      if (!items.length) return toast('Isi jumlah minimal satu menu', 'err');
      const arah = $('#arah').value;
      const teks = items.map(x => `${distItems.find(d => d.kode === x.kode).nama} × ${fnum(x.qty)}`).join('\n');
      if (!confirm(`${arah === 'bawa' ? 'Isi gerobak' : 'Ambil kembali dari gerobak'} ${nama}:\n${teks}`)) return;
      try {
        await api('addDistribusi', { karyawan: pilih, arah, items, catatan: e.target.catatan.value });
        toast('Muatan gerobak tersimpan');
        await muat();
      } catch (err) { toast(err.message, 'err'); }
    });

    fop.addEventListener('submit', async e => {
      e.preventDefault();
      const h = hitungOpname();
      const msg = `Simpan opname gerobak ${nama}?\n\nPenjualan sistem: ${rp(g.omzet)}\nUang disetor: ${rp(fop.uang.value)}\nSelisih uang: ${rp(h.selUang)}\nSelisih stok: ${rp(h.totalNilai)}` +
        (fop.kembalikan.checked ? '\n\nSisa fisik akan dikembalikan ke gudang.' : '\n\nSisa tetap di gerobak untuk besok.');
      if (!confirm(msg)) return;
      try {
        await api('simpanOpname', {
          karyawan: pilih,
          items: $$('.in-fisik', fop).map(inp => ({ kode: opItems[Number(inp.dataset.i)].kode, fisik: Number(inp.value || 0) })),
          uang_setor: fop.uang.value,
          kembalikan: fop.kembalikan.checked,
          catatan: fop.catatan.value
        });
        toast('Opname & setoran tersimpan');
        await muat();
      } catch (err) { toast(err.message, 'err'); }
    });
  }

  await muat();
};

// ---------- DATABASE / PERAWATAN (admin) ----------
PAGES.database = async function () {
  const info = await api('getDbInfo');
  const pctBaris = Math.min(100, info.transaksi / info.batasNyaman * 100);
  const pctSel = Math.min(100, info.totalSel / info.batasSel * 100);
  const sisaHari = info.perHari > 0 ? Math.max(0, Math.floor((info.batasNyaman - info.transaksi) / info.perHari)) : null;
  const status = pctBaris >= 100 || pctSel >= 80
    ? '<span class="badge bad">Wajib arsip sekarang</span>'
    : pctBaris >= 70 || pctSel >= 60
      ? '<span class="badge warn">Sebaiknya segera arsip</span>'
      : '<span class="badge ok">Aman</span>';
  const d = new Date();
  const saranArsip = ymd(new Date(d.getFullYear(), d.getMonth() - 3, 1)); // simpan 3 bulan terakhir
  const link = u => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">Buka ↗</a>` : '';

  $('#main').innerHTML = `
    <div class="card">
      <div class="card-head"><h2>🩺 Kesehatan Database</h2>${status}</div>
      <div class="stats" style="margin-bottom:8px">
        <div class="stat">
          <div class="lbl">Baris transaksi</div>
          <div class="val">${fnum(info.transaksi)}</div>
          <div class="muted">batas nyaman ± ${fnum(info.batasNyaman)}</div>
          <div class="bar" style="margin-top:6px"><span style="width:${Math.max(1, pctBaris)}%"></span></div>
        </div>
        <div class="stat">
          <div class="lbl">Sel terpakai (batas Google)</div>
          <div class="val">${pctSel.toFixed(1)}%</div>
          <div class="muted">${fnum(info.totalSel)} dari ${fnum(info.batasSel)} sel</div>
          <div class="bar" style="margin-top:6px"><span style="width:${Math.max(1, pctSel)}%"></span></div>
        </div>
        <div class="stat">
          <div class="lbl">Pertambahan data</div>
          <div class="val">± ${fnum(Math.round(info.perHari))}</div>
          <div class="muted">baris per hari (rata-rata 30 hari)</div>
        </div>
        <div class="stat">
          <div class="lbl">Perkiraan perlu arsip</div>
          <div class="val">${sisaHari === null ? '—' : sisaHari === 0 ? 'Sekarang' : '± ' + fnum(sisaHari) + ' hari'}</div>
          <div class="muted">data tertua: ${esc(info.terlama || '-')}</div>
        </div>
      </div>
      <details>
        <summary class="muted" style="cursor:pointer">Detail per sheet</summary>
        ${table([
          { key: 'nama', label: 'Sheet' },
          { key: 'baris', label: 'Baris data', cls: 'right', fmt: fnum },
          { key: 'sel', label: 'Sel (termasuk kosong)', cls: 'right', fmt: fnum }
        ], info.sheets)}
      </details>
      <button class="btn small" id="btn-rapikan" type="button" style="margin-top:10px">🧹 Rapikan sheet (buang baris/kolom kosong)</button>
    </div>

    <div class="grid2">
      <div class="card">
        <h2>💾 Backup</h2>
        <p class="muted">Membuat salinan lengkap spreadsheet di Google Drive Anda. Lakukan minimal seminggu sekali, dan selalu sebelum mengarsip.</p>
        <button class="btn primary" id="btn-backup" type="button">Backup Sekarang</button>
        <div id="hasil-backup" style="margin-top:10px"></div>
      </div>
      <div class="card">
        <h2>📦 Arsipkan Data Lama</h2>
        <p class="muted">Transaksi <b>sebelum</b> tanggal yang dipilih dipindah ke file spreadsheet arsip baru, sehingga aplikasi kembali ringan.
          Sisa stok gudang &amp; gerobak <b>tetap benar</b> (disimpan sebagai saldo awal). Data pengguna, barang, dan setoran tidak dipindah.</p>
        <form id="f-arsip" class="form">
          <label>Arsipkan transaksi sebelum tanggal <input type="date" name="sampai" value="${saranArsip}" required></label>
          <p class="muted" style="margin:0;font-size:.85rem">Saran: pilih tanggal 1 suatu bulan, supaya laporan bulanan tidak terpotong. Laporan untuk periode yang diarsip hanya bisa dilihat di file arsip.</p>
          <button class="btn danger" type="submit">Arsipkan</button>
        </form>
        <div id="hasil-arsip" style="margin-top:10px"></div>
      </div>
    </div>

    <div class="card">
      <h2>Riwayat Backup &amp; Arsip</h2>
      ${table([
        { key: 'tanggal', label: 'Waktu' },
        { key: 'jenis', label: 'Jenis', html: r => r.jenis === 'arsip' ? '<span class="badge warn">Arsip</span>' : '<span class="badge ok">Backup</span>' },
        { key: 'sampai_tanggal', label: 'Data sebelum' },
        { key: 'jumlah_baris', label: 'Baris', cls: 'right', fmt: v => v ? fnum(v) : '' },
        { key: 'oleh', label: 'Oleh' },
        { label: 'File', html: r => link(r.url) }
      ], info.riwayat, { empty: 'Belum pernah backup / arsip' })}
    </div>`;

  $('#btn-rapikan').addEventListener('click', async () => {
    try {
      const r = await api('rapikanDb');
      toast(`Dirapikan: ${fnum(r.sebelum)} → ${fnum(r.sesudah)} sel`);
      route();
    } catch (err) { toast(err.message, 'err'); }
  });

  $('#btn-backup').addEventListener('click', async e => {
    e.target.disabled = true;
    try {
      const r = await api('backupDb');
      $('#hasil-backup').innerHTML = `<div class="alert">✅ Backup dibuat: <b>${esc(r.nama)}</b> ${link(r.url)}</div>`;
      toast('Backup berhasil');
    } catch (err) { toast(err.message, 'err'); } finally { e.target.disabled = false; }
  });

  $('#f-arsip').addEventListener('submit', async e => {
    e.preventDefault();
    const tgl = e.target.sampai.value;
    if (!confirm(`Pindahkan semua transaksi SEBELUM ${tgl} ke file arsip?\n\nDisarankan klik "Backup Sekarang" dulu.\nProses bisa memakan waktu hingga 1 menit.`)) return;
    try {
      const r = await api('arsipkan', { sampai: tgl });
      $('#hasil-arsip').innerHTML = `<div class="alert">✅ ${fnum(r.jumlah)} baris dipindah ke arsip. ${link(r.url)}</div>`;
      toast('Arsip selesai');
      setTimeout(route, 2500);
    } catch (err) { toast(err.message, 'err'); }
  });
};

// ---------- PENGGUNA (admin) ----------
PAGES.users = async function () {
  $('#main').innerHTML = `
    <div class="card">
      <div class="card-head"><h2 id="judul-user">Tambah Pengguna</h2><button class="btn small hidden" id="btn-batal-user" type="button">Batal edit</button></div>
      <form id="f-user" class="form">
        <input type="hidden" name="mode" value="baru">
        <div class="row">
          <label>Username <input name="username" required title="3-30 huruf kecil/angka/titik/minus" autocapitalize="none"></label>
          <label>Nama lengkap <input name="nama" required></label>
        </div>
        <div class="row">
          <label>Role
            <select name="role"><option value="karyawan">Karyawan</option><option value="admin">Admin</option></select>
          </label>
          <label><span id="lbl-pw">Password</span> <input name="password" type="password" minlength="6" autocomplete="new-password"></label>
        </div>
        <label class="check"><input type="checkbox" name="aktif" checked> Aktif (boleh login)</label>
        <button class="btn primary" type="submit">Simpan Pengguna</button>
      </form>
    </div>
    <div class="card"><h2>Daftar Pengguna</h2><div id="tbl-user"></div></div>`;

  const f = $('#f-user');
  let users = [];

  function resetForm() {
    f.reset();
    f.mode.value = 'baru';
    f.username.readOnly = false;
    $('#judul-user').textContent = 'Tambah Pengguna';
    $('#lbl-pw').textContent = 'Password';
    $('#btn-batal-user').classList.add('hidden');
  }

  async function muat() {
    users = await api('getUsers');
    $('#tbl-user').innerHTML = table([
      { key: 'username', label: 'Username' },
      { key: 'nama', label: 'Nama' },
      { key: 'role', label: 'Role' },
      { label: 'Status', html: r => r.aktif ? '<span class="badge ok">Aktif</span>' : '<span class="badge off">Nonaktif</span>' },
      { label: '', html: r => `<button class="btn small" data-edit="${esc(r.username)}">Edit</button>` }
    ], users);
  }

  $('#btn-batal-user').addEventListener('click', resetForm);
  $('#tbl-user').addEventListener('click', e => {
    const u = users.find(x => x.username === e.target.dataset.edit);
    if (!u) return;
    f.mode.value = 'edit';
    f.username.value = u.username;
    f.username.readOnly = true;
    f.nama.value = u.nama;
    f.role.value = u.role;
    f.aktif.checked = u.aktif;
    f.password.value = '';
    $('#judul-user').textContent = 'Edit Pengguna: ' + u.username;
    $('#lbl-pw').textContent = 'Password baru (kosongkan jika tidak diganti)';
    $('#btn-batal-user').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (f.mode.value === 'baru' && !f.password.value) return toast('Password wajib diisi', 'err');
    try {
      await api('saveUser', {
        mode: f.mode.value, username: f.username.value, nama: f.nama.value,
        role: f.role.value, password: f.password.value, aktif: f.aktif.checked
      });
      toast('Pengguna tersimpan');
      resetForm();
      await muat();
    } catch (err) { toast(err.message, 'err'); }
  });

  await muat();
};

// =============================================================
//  START
// =============================================================
document.title = CONFIG.APP_NAME + ' — Penjualan & Stok';
$$('.app-name').forEach(el => { el.textContent = CONFIG.APP_NAME; });
if (!CONFIG.API_URL || CONFIG.API_URL.includes('TEMPEL')) $('#config-warning').classList.remove('hidden');

$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  try {
    const r = await api('login', { username: f.username.value, password: f.password.value });
    state.token = r.token;
    state.user = r.user;
    localStorage.setItem('token', r.token);
    localStorage.setItem('user', JSON.stringify(r.user));
    f.reset();
    startApp();
  } catch (err) { toast(err.message, 'err'); }
});

$('#btn-logout').addEventListener('click', () => { if (confirm('Keluar dari aplikasi?')) logout(); });
window.addEventListener('hashchange', route);

if (state.token && state.user) startApp();
