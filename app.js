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
    ['laporan', 'Laporan'],
    ['users', 'Pengguna'],
    ['akun', 'Akun']
  ],
  karyawan: [
    ['kasir', 'Kasir'],
    ['riwayat', 'Riwayat Hari Ini'],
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
  const body = rows.map(r => '<tr>' + cols.map(c => {
    const val = c.html ? c.html(r) : esc(c.fmt ? c.fmt(r[c.key], r) : r[c.key]);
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

function stokBadge(b) {
  if (b.aktif === false) return '<span class="badge off">Nonaktif</span>';
  if (b.stok <= 0) return '<span class="badge bad">Habis</span>';
  if (b.stok <= b.stok_min) return '<span class="badge warn">Menipis</span>';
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
  const rows = await api('getPenjualanSaya');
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
      <div class="stat"><div class="lbl">Transaksi hari ini</div><div class="val">${list.length}</div></div>
      <div class="stat"><div class="lbl">Total penjualan hari ini</div><div class="val">${rp(total)}</div></div>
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
  const menipis = barang.filter(b => b.aktif && b.stok <= b.stok_min).sort((a, b) => a.stok - b.stok);
  const terlaris = lap.ringkasan.filter(r => r.terjual > 0).sort((a, b) => b.omzet - a.omzet).slice(0, 5);
  const maxOmzet = terlaris.length ? terlaris[0].omzet : 1;
  const nilaiStok = barang.reduce((s, b) => s + Math.max(0, b.stok) * (b.harga_beli || 0), 0);

  $('#main').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="lbl">Penjualan hari ini</div><div class="val">${rp(omzetHariIni)}</div><div class="muted">${notaHariIni} transaksi</div></div>
      <div class="stat"><div class="lbl">Penjualan bulan ini</div><div class="val">${rp(lap.total.omzet)}</div><div class="muted">${lap.total.transaksi} transaksi</div></div>
      <div class="stat"><div class="lbl">Laba kotor bulan ini</div><div class="val">${rp(lap.total.laba)}</div></div>
      <div class="stat"><div class="lbl">Pembelian bulan ini</div><div class="val">${rp(lap.total.pembelian)}</div></div>
      <div class="stat"><div class="lbl">Nilai stok (harga beli)</div><div class="val">${rp(nilaiStok)}</div></div>
    </div>
    <div class="grid2">
      <div class="card">
        <h2>⚠️ Stok Menipis / Habis (${menipis.length})</h2>
        ${table([
          { key: 'nama', label: 'Barang' },
          { key: 'stok', label: 'Sisa', cls: 'right', fmt: (v, r) => `${fnum(v)} ${r.satuan}` },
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
    { key: 'stok', label: 'Sisa Stok', cls: 'right', fmt: fnum },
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
    $('#info-masuk').textContent = b ? `Stok sekarang: ${fnum(b.stok)} ${b.satuan} → setelah masuk: ${fnum(b.stok + qty)} ${b.satuan}. Total belanja: ${rp(qty * hb)}` : '';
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
    { key: 'sisa', label: 'Sisa Stok', cls: 'right', fmt: fnum }
  ];
  const colJual = [
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'id', label: 'Nota' },
    { key: 'nama_barang', label: 'Barang' },
    { key: 'qty', label: 'Qty', cls: 'right', fmt: fnum },
    { key: 'harga_jual', label: 'Harga', cls: 'right', fmt: rp },
    { key: 'total', label: 'Total', cls: 'right', fmt: rp },
    { key: 'pelanggan', label: 'Pelanggan' },
    { key: 'oleh', label: 'Kasir' }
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
    const ring = lap.ringkasan.filter(r => r.masuk || r.terjual || r.sisa);
    const periode = `${lap.dari}_sd_${lap.sampai}`;
    $('#hasil').innerHTML = `
      <div class="stats">
        <div class="stat"><div class="lbl">Omzet penjualan</div><div class="val">${rp(lap.total.omzet)}</div></div>
        <div class="stat"><div class="lbl">Laba kotor</div><div class="val">${rp(lap.total.laba)}</div></div>
        <div class="stat"><div class="lbl">Total pembelian</div><div class="val">${rp(lap.total.pembelian)}</div></div>
        <div class="stat"><div class="lbl">Jumlah transaksi</div><div class="val">${lap.total.transaksi}</div></div>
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
      </div>`;

    $('#hasil').onclick = async e => {
      const csv = e.target.dataset.csv;
      if (csv === 'ring') downloadCSV(`ringkasan-${periode}.csv`, colRing, ring);
      if (csv === 'jual') downloadCSV(`penjualan-${periode}.csv`, colJual, lap.penjualan);
      if (csv === 'beli') downloadCSV(`pembelian-${periode}.csv`, colBeli, lap.pembelian);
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
