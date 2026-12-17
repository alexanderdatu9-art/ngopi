/* ============================================================
 *  core.js : state, koneksi API, utilitas, komponen UI,
 *            foto, scanner barcode, struk, export CSV
 * ============================================================ */

const Pages = {};

const App = {
  token: localStorage.getItem('toko_token') || '',
  user: JSON.parse(localStorage.getItem('toko_user') || 'null'),
  settings: JSON.parse(localStorage.getItem('toko_settings') || '{"nama_toko":"UD. HIKAM"}'),
  barang: null,
  kontak: {},
  trxCache: {},

  setSession(data) {
    if (data.token) { this.token = data.token; localStorage.setItem('toko_token', data.token); }
    if (data.user) { this.user = data.user; localStorage.setItem('toko_user', JSON.stringify(data.user)); }
    if (data.settings) this.setSettings(data.settings);
  },
  setSettings(s) {
    this.settings = s;
    localStorage.setItem('toko_settings', JSON.stringify(s));
  },
  logout(expired) {
    this.token = ''; this.user = null; this.barang = null; this.kontak = {}; this.trxCache = {};
    localStorage.removeItem('toko_token'); localStorage.removeItem('toko_user');
    if (expired) toast('Sesi berakhir, silakan login ulang', 'warn');
    location.hash = '#/login';
    if (window.Router) Router.go();
  }
};

const isAdmin = () => App.user && App.user.role === 'admin';
const bolehBeli = () => isAdmin() || !!(App.settings && App.settings.kasir_boleh_beli);

/* ---------------- API ---------------- */

let loadingCount = 0;
function showLoading(text) {
  loadingCount++;
  $('#loading-text').textContent = text || 'Memuat...';
  $('#loading').classList.remove('hidden');
}
function hideLoading() {
  loadingCount = Math.max(0, loadingCount - 1);
  if (!loadingCount) $('#loading').classList.add('hidden');
}

const API = {
  async call(action, data, opts) {
    opts = opts || {};
    if (!opts.silent) showLoading(opts.text);
    try {
      let res;
      try {
        res = await fetch(CONFIG.API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, token: App.token, data: data || {} }),
          redirect: 'follow'
        });
      } catch (e) {
        throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.');
      }
      if (!res.ok) throw new Error('Server error (' + res.status + ')');
      let j;
      try { j = await res.json(); } catch (e) { throw new Error('Respon server tidak valid. Cek URL API & deployment.'); }
      if (!j.ok) {
        const err = new Error(j.error || 'Terjadi kesalahan');
        err.code = j.code;
        if (j.code === 'AUTH' && action !== 'login') App.logout(true);
        throw err;
      }
      return j.data;
    } finally {
      if (!opts.silent) hideLoading();
    }
  }
};

async function loadBarang(force) {
  if (App.barang && !force) return App.barang;
  App.barang = await API.call('barangList', { semua: isAdmin() }, { silent: !!App.barang, text: 'Memuat barang...' });
  return App.barang;
}

async function loadKontak(tipe, force) {
  if (App.kontak[tipe] && !force) return App.kontak[tipe];
  App.kontak[tipe] = await API.call('kontakList', { tipe }, { silent: true });
  return App.kontak[tipe];
}

/* ---------------- UTILITAS ---------------- */

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.from((r || document).querySelectorAll(s)); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function num(n) { return Math.round(Number(n) || 0).toLocaleString('id-ID'); }
function rp(n) { const v = Math.round(Number(n) || 0); return (v < 0 ? '-Rp' : 'Rp') + Math.abs(v).toLocaleString('id-ID'); }
function fmtQty(n) { return (Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 }); }
function parseNum(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').trim();
  if (!s) return 0;
  s = s.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}
function uuid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function pad2(n) { return String(n).padStart(2, '0'); }
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function periodeNow() { return todayStr().slice(0, 7); }
function labelPeriode(p) { return BULAN[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4); }
function fmtTgl(s, withTime) {
  s = String(s || '');
  if (!s) return '-';
  const [d, t] = s.split(' ');
  const [y, m, dd] = d.split('-');
  let out = Number(dd) + ' ' + BLN[Number(m) - 1] + ' ' + y;
  if (withTime !== false && t) out += ' ' + t.slice(0, 5);
  return out;
}
function addMonths(p, n) {
  let y = Number(p.slice(0, 4)), m = Number(p.slice(5, 7)) - 1 + n;
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  return y + '-' + pad2(m + 1);
}
function routeParams() {
  const qs = location.hash.split('?')[1] || '';
  const o = {};
  new URLSearchParams(qs).forEach((v, k) => { o[k] = v; });
  return o;
}
function debounce(fn, ms) { let t; return function () { clearTimeout(t); const a = arguments; t = setTimeout(() => fn.apply(this, a), ms); }; }

/** Input uang: tampil 1.250.000, baca dengan parseNum() */
function bindMoney(input, onChange) {
  const fmt = () => {
    const digits = input.value.replace(/\D/g, '');
    input.value = digits ? Number(digits).toLocaleString('id-ID') : '';
    if (onChange) onChange(parseNum(input.value));
  };
  input.addEventListener('input', fmt);
  input.addEventListener('focus', () => setTimeout(() => input.select(), 0));
}
function moneyInput(attrs, value) {
  const v = value === '' || value == null ? '' : num(value);
  return `<input type="text" inputmode="numeric" class="money" ${attrs || ''} value="${v}">`;
}

/** Normalisasi nomor HP ke format wa.me (628xxx) */
function waNumber(hp) {
  let d = String(hp || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}
function openWA(hp, text) {
  const n = waNumber(hp);
  window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(text), '_blank');
}

/* ---------------- UI: toast, modal, konfirmasi ---------------- */

function toast(msg, type) {
  const el = document.createElement('div');
  el.className = 'toast toast-' + (type || 'ok');
  el.textContent = msg;
  const root = $('#toast-root');
  while (root.children.length >= 2) root.firstChild.remove();
  root.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, type === 'err' ? 4500 : 2600);
}

function showError(e) { toast(e && e.message ? e.message : String(e), 'err'); }

const openModals = [];
function modal(opts) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal ${opts.size ? 'modal-' + opts.size : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(opts.title || '')}</h3><button class="icon-btn" data-close aria-label="Tutup">✕</button></div>
      <div class="modal-body">${opts.body || ''}</div>
      ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
    </div>`;
  $('#modal-root').appendChild(wrap);
  document.body.classList.add('no-scroll');
  let closed = false;
  const api = {
    el: wrap,
    body: $('.modal-body', wrap),
    close() {
      if (closed) return;
      closed = true;
      wrap.remove();
      openModals.splice(openModals.indexOf(api), 1);
      if (!openModals.length) document.body.classList.remove('no-scroll');
      if (opts.onClose) opts.onClose();
    }
  };
  wrap.addEventListener('click', e => {
    if (e.target === wrap && !opts.sticky) api.close();
    if (e.target.closest('[data-close]')) api.close();
  });
  openModals.push(api);
  setTimeout(() => {
    const f = $('[autofocus]', wrap);
    if (f && !wrap.contains(document.activeElement)) f.focus();
  }, 50);
  return api;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && openModals.length) openModals[openModals.length - 1].close();
});

function confirmBox(msg, opts) {
  opts = opts || {};
  return new Promise(resolve => {
    let ok = false;
    const m = modal({
      title: opts.title || 'Konfirmasi',
      body: `<p class="pre-line">${esc(msg)}</p>`,
      footer: `<button class="btn" data-close>Batal</button>
               <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(opts.okText || 'Ya, lanjutkan')}</button>`,
      onClose: () => resolve(ok)
    });
    $('[data-ok]', m.el).onclick = () => { ok = true; m.close(); };
  });
}

function promptBox(title, label, opts) {
  opts = opts || {};
  return new Promise(resolve => {
    let val = null;
    const m = modal({
      title,
      body: `<form><label>${esc(label)}${opts.textarea
        ? `<textarea name="v" rows="3" autofocus>${esc(opts.value || '')}</textarea>`
        : `<input name="v" type="${opts.type || 'text'}" value="${esc(opts.value || '')}" autofocus>`}</label></form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>OK</button>`,
      onClose: () => resolve(val)
    });
    const submit = e => {
      if (e) e.preventDefault();
      const v = $('[name=v]', m.el).value.trim();
      if (opts.required && !v) { toast(label + ' wajib diisi', 'err'); return; }
      val = v; m.close();
    };
    $('form', m.el).onsubmit = submit;
    $('[data-ok]', m.el).onclick = submit;
  });
}

function badgeStatus(s) {
  const cls = { LUNAS: 'ok', HUTANG: 'warn', BATAL: 'muted' }[s] || 'muted';
  return `<span class="badge badge-${cls}">${esc(s)}</span>`;
}

function emptyState(text, icon) {
  return `<div class="empty"><div class="empty-icon">${icon || '📭'}</div><p>${esc(text)}</p></div>`;
}

/* ---------------- FOTO ---------------- */

function fotoUrl(id, w) {
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 400);
}
function fotoImg(id, w, cls) {
  const alt = 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(id) + '=w' + (w || 400);
  return `<img class="${cls || ''}" loading="lazy" src="${fotoUrl(id, w)}" onerror="if(!this.dataset.f){this.dataset.f=1;this.src='${alt}'}" alt="">`;
}
function barangThumb(b, w) {
  if (b.foto_ids && b.foto_ids.length) return fotoImg(b.foto_ids[0], w || 200, 'thumb');
  return `<div class="thumb thumb-empty">${esc((b.nama || '?').charAt(0).toUpperCase())}</div>`;
}

/** Kecilkan foto di HP sebelum upload (lebar maks 800px, JPEG) */
function compressImage(file, maxW, quality) {
  maxW = maxW || 800; quality = quality || 0.72;
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxW / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File bukan gambar yang valid')); };
    img.src = url;
  });
}

/* ---------------- SCANNER BARCODE (kamera HP) ---------------- */

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 1200; g.gain.value = 0.08;
    o.start(); o.stop(ctx.currentTime + 0.09);
    setTimeout(() => ctx.close(), 200);
  } catch (e) { /* abaikan */ }
  if (navigator.vibrate) navigator.vibrate(60);
}

const Scanner = {
  /** opts: { title, continuous, onScan(text) } */
  open(opts) {
    if (!window.Html5Qrcode) { toast('Library scanner belum termuat. Periksa koneksi internet.', 'err'); return; }
    let qr = null;
    const stop = async () => {
      try { if (qr && qr.isScanning) await qr.stop(); if (qr) qr.clear(); } catch (e) { /* abaikan */ }
    };
    const m = modal({
      title: opts.title || 'Scan Barcode',
      body: `<div id="scan-reader" class="scan-reader"></div>
             <p class="muted center" id="scan-info">${opts.continuous ? 'Scan beberapa barang berturut-turut. Tekan Selesai jika sudah.' : 'Arahkan kamera ke barcode'}</p>
             <div id="scan-last" class="center"></div>`,
      footer: `<button class="btn btn-primary" data-close>Selesai</button>`,
      onClose: stop
    });
    let last = '', lastT = 0;
    qr = new Html5Qrcode('scan-reader', { verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
    qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.9, 340)), height: Math.floor(Math.min(h * 0.6, 180)) }) },
      text => {
        const now = Date.now();
        if (text === last && now - lastT < 2500) return;
        last = text; lastT = now;
        beep();
        const label = opts.onScan(text);
        if (!opts.continuous) { m.close(); return; }
        const box = $('#scan-last', m.el);
        if (box) box.innerHTML = `<span class="badge ${label ? 'badge-ok' : 'badge-warn'}">${esc(label || ('Tidak ditemukan: ' + text))}</span>`;
      },
      () => { }
    ).catch(err => {
      const info = $('#scan-info', m.el);
      if (info) info.textContent = 'Kamera tidak bisa dibuka (' + err + '). Pastikan izin kamera diberikan & halaman dibuka lewat https.';
    });
  }
};

/* ---------------- STRUK (cetak & WhatsApp) ---------------- */

const Struk = {
  width() { return Number(App.settings.lebar_struk) === 80 ? 42 : 32; },
  line(l, r, W) {
    l = String(l); r = String(r);
    const space = W - l.length - r.length;
    if (space < 1) return l + '\n' + ' '.repeat(Math.max(0, W - r.length)) + r;
    return l + ' '.repeat(space) + r;
  },
  center(s, W) {
    s = String(s || '');
    const out = [];
    for (let i = 0; i < s.length; i += W) {
      const part = s.slice(i, i + W);
      out.push(' '.repeat(Math.max(0, Math.floor((W - part.length) / 2))) + part);
    }
    return out.join('\n');
  },
  wrap(s, W) {
    const words = String(s || '').split(/\s+/); const lines = []; let cur = '';
    words.forEach(w => {
      if ((cur + ' ' + w).trim().length > W) { if (cur) lines.push(cur); cur = w; }
      else cur = (cur + ' ' + w).trim();
    });
    if (cur) lines.push(cur);
    return lines.join('\n');
  },
  /** data = { transaksi, detail, kembalian? } */
  text(data) {
    const W = this.width(), S = App.settings, t = data.transaksi, L = [];
    const hr = '-'.repeat(W);
    L.push(this.center((S.nama_toko || 'UD. HIKAM').toUpperCase(), W));
    if (S.alamat_toko) L.push(this.center(S.alamat_toko, W));
    if (S.telp_toko) L.push(this.center('Telp ' + S.telp_toko, W));
    L.push(hr);
    if (t.jenis === 'BELI') L.push(this.center('NOTA PEMBELIAN', W));
    L.push('No   : ' + t.id);
    L.push('Tgl  : ' + fmtTgl(t.tanggal));
    L.push('Kasir: ' + (t.user_nama || '-'));
    if (t.pihak_nama && t.pihak_nama !== 'Umum') L.push((t.jenis === 'BELI' ? 'Supp : ' : 'Plgn : ') + t.pihak_nama);
    L.push(hr);
    data.detail.forEach(x => {
      L.push(this.wrap(x.nama_barang, W));
      L.push(this.line('  ' + fmtQty(x.qty) + ' ' + x.satuan + ' x ' + num(x.harga), num(x.qty * x.harga), W));
      if (x.diskon > 0) L.push(this.line('  Diskon', '-' + num(x.diskon), W));
    });
    L.push(hr);
    L.push(this.line('Subtotal', num(t.subtotal), W));
    if (t.diskon_nota > 0) L.push(this.line('Diskon', '-' + num(t.diskon_nota), W));
    if (t.ongkir > 0) L.push(this.line('Ongkir', num(t.ongkir), W));
    L.push(this.line('TOTAL', num(t.total), W));
    const kembali = Number(data.kembalian) || 0;
    const tunai = (t.bayar_tunai != null ? t.bayar_tunai : t.dibayar) + kembali;
    const transfer = t.bayar_transfer || 0;
    if (tunai > 0 || !transfer) L.push(this.line('Tunai', num(tunai), W));
    if (transfer > 0) {
      L.push(this.line('Transfer', num(transfer), W));
      if (t.rekening) L.push(this.wrap('  ke ' + t.rekening, W));
    }
    if (kembali > 0) L.push(this.line('Kembali', num(kembali), W));
    if (data.pembayaran && t.hutang) {
      const cicil = data.pembayaran.filter(p => !/^Pembayaran awal/.test(p.keterangan || ''));
      cicil.forEach(p => L.push(this.line('Cicilan ' + fmtTgl(p.tanggal, false), num(p.jumlah), W)));
    }
    if (t.sisa > 0) {
      L.push(this.line('SISA HUTANG', num(t.sisa), W));
      if (t.jatuh_tempo) L.push('Jatuh tempo: ' + fmtTgl(t.jatuh_tempo, false));
    }
    if (t.status === 'BATAL') { L.push(hr); L.push(this.center('*** DIBATALKAN ***', W)); }
    if (t.keterangan) { L.push(hr); L.push(this.wrap('Ket: ' + t.keterangan, W)); }
    const k = data.pengiriman;
    if (k && k.status !== 'BATAL') {
      L.push(hr);
      L.push('Diantar: ' + fmtTgl(k.jadwal, false));
      L.push(this.wrap(k.nama + (k.hp ? ' (' + k.hp + ')' : ''), W));
      L.push(this.wrap(k.alamat, W));
    }
    L.push(hr);
    if (S.footer_struk) L.push(this.center(S.footer_struk, W));
    return L.join('\n');
  },
  print(data) { printText(this.text(data)); },
  wa(data, hp) {
    openWA(hp, '```\n' + this.text(data) + '\n```');
  }
};

function printText(text) {
  const area = $('#print-area');
  area.className = 'w' + (Number(App.settings.lebar_struk) === 80 ? 80 : 58);
  area.innerHTML = `<pre class="struk">${esc(text)}</pre>`;
  setTimeout(() => window.print(), 50);
}

/* ---------------- SURAT JALAN (tanpa harga, untuk sopir & pelanggan) ---------------- */

const SuratJalan = {
  /** data = { transaksi, detail, pengiriman } */
  text(data) {
    const W = Struk.width(), S = App.settings, t = data.transaksi, k = data.pengiriman, L = [];
    const hr = '-'.repeat(W);
    L.push(Struk.center((S.nama_toko || 'UD. HIKAM').toUpperCase(), W));
    if (S.alamat_toko) L.push(Struk.center(S.alamat_toko, W));
    if (S.telp_toko) L.push(Struk.center('Telp ' + S.telp_toko, W));
    L.push(hr);
    L.push(Struk.center('SURAT JALAN', W));
    L.push(hr);
    L.push('No     : ' + k.id);
    L.push('Nota   : ' + t.id);
    L.push('Tgl    : ' + fmtTgl(k.jadwal, false));
    if (k.sopir) L.push('Sopir  : ' + k.sopir);
    L.push(hr);
    L.push('Kepada : ' + k.nama);
    if (k.hp) L.push('HP     : ' + k.hp);
    L.push(Struk.wrap('Alamat : ' + k.alamat, W));
    if (k.catatan) L.push(Struk.wrap('Catatan: ' + k.catatan, W));
    L.push(hr);
    L.push('BARANG');
    data.detail.forEach((x, i) => {
      L.push(Struk.wrap((i + 1) + '. ' + x.nama_barang, W));
      L.push('   ' + fmtQty(x.qty) + ' ' + x.satuan);
    });
    L.push(hr);
    if (t.sisa > 0) L.push(Struk.line('TAGIH SAAT TIBA', num(t.sisa), W));
    else L.push('Pembayaran: LUNAS');
    L.push(hr);
    L.push('');
    L.push(Struk.line('Penerima,', 'Pengirim,', W));
    L.push('', '', '');
    L.push(Struk.line('(..........)', '(..........)', W));
    return L.join('\n');
  },
  print(data) { printText(this.text(data)); }
};

/** Link Google Maps dari alamat */
function mapsUrl(alamat) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(alamat || ''); }

/** Pilihan metode bayar (Tunai / Transfer + rekening) untuk form cicilan */
function metodeFields() {
  const rek = App.settings.rekening || [];
  return `<div class="seg seg-full" data-metode-seg><button type="button" class="active" data-m="Tunai">💵 Tunai</button><button type="button" data-m="Transfer">🏦 Transfer</button></div>
    <label data-rek-wrap style="display:none">Ke rekening${rek.length
      ? `<select name="rekening"><option value="">— pilih rekening —</option>${rek.map(r => `<option ${rek.length === 1 ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>`
      : `<input name="rekening" placeholder="Bank / rekening tujuan (opsional)">`}</label>`;
}
function bindMetode(root) {
  let metode = 'Tunai';
  const seg = $('[data-metode-seg]', root), wrap = $('[data-rek-wrap]', root);
  seg.onclick = e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    metode = b.dataset.m;
    $$('[data-m]', seg).forEach(x => x.classList.toggle('active', x === b));
    wrap.style.display = metode === 'Transfer' ? '' : 'none';
  };
  return () => {
    const rekening = metode === 'Transfer' ? $('[name=rekening]', root).value : '';
    if (metode === 'Transfer' && (App.settings.rekening || []).length && !rekening) throw new Error('Pilih rekening tujuan transfer');
    return { metode, rekening };
  };
}

/* ---------------- IKON MATA: intip password ---------------- */

const ICON_MATA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_MATA_TUTUP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-7-11-7a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

/** Input password dengan tombol mata */
function pwInput(attrs) {
  return `<span class="pw-wrap"><input type="password" ${attrs}><button type="button" class="pw-eye" aria-label="Tampilkan password" title="Tampilkan password">${ICON_MATA}</button></span>`;
}
document.addEventListener('click', e => {
  const btn = e.target.closest('.pw-eye');
  if (!btn) return;
  const inp = btn.parentElement.querySelector('input');
  const lihat = inp.type === 'password';
  inp.type = lihat ? 'text' : 'password';
  btn.innerHTML = lihat ? ICON_MATA_TUTUP : ICON_MATA;
  btn.setAttribute('aria-label', lihat ? 'Sembunyikan password' : 'Tampilkan password');
  btn.title = btn.getAttribute('aria-label');
  inp.focus();
});
document.querySelectorAll('.pw-eye:empty').forEach(b => { b.innerHTML = ICON_MATA; });

/* ---------------- TOMBOL ⟳ (muat ulang dengan loading) ---------------- */

/** Pasang aksi muat ulang: ikon berputar, tombol dikunci, layar loading, lalu pesan "Data diperbarui". */
function bindRefresh(btn, fn) {
  if (!btn) return;
  btn.onclick = async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add('spin');
    showLoading('Memuat data...');
    try {
      await fn();
      toast('Data diperbarui ✓');
    } catch (e) {
      showError(e);
    } finally {
      hideLoading();
      btn.disabled = false;
      btn.classList.remove('spin');
    }
  };
}

/* ---------------- FILTER KATEGORI & URUTAN (dropdown) ---------------- */

const URUTAN = [['nama', 'Nama A–Z'], ['stok', 'Stok paling sedikit'], ['murah', 'Harga termurah'], ['mahal', 'Harga termahal'], ['baru', 'Barang terbaru']];

function filterBarHtml(id) {
  return `<div class="filter-row">
    <label>Kategori<select id="${id}-kat"></select></label>
    <label>Urutkan<select id="${id}-sort">${URUTAN.map(u => `<option value="${u[0]}">${u[1]}</option>`).join('')}</select></label>
  </div>`;
}

/** Simpan / baca pilihan filter terakhir per halaman */
function filterPref(key, val) {
  const k = 'toko_filter_' + key;
  if (val) { localStorage.setItem(k, JSON.stringify(val)); return val; }
  try { return Object.assign({ kat: '', sort: 'nama' }, JSON.parse(localStorage.getItem(k)) || {}); } catch (e) { return { kat: '', sort: 'nama' }; }
}

/** Isi dropdown kategori: "Semua kategori (n)", "Lemari (3)", ... Mengembalikan kategori terpilih yang valid. */
function fillKategori(select, list, current) {
  const count = {};
  list.forEach(b => { const k = b.kategori || ''; count[k] = (count[k] || 0) + 1; });
  const kats = Object.keys(count).filter(Boolean).sort((a, b) => a.localeCompare(b, 'id'));
  if (current && !count[current]) current = '';
  select.innerHTML = `<option value="">Semua kategori (${list.length})</option>` +
    kats.map(k => `<option value="${esc(k)}">${esc(k)} (${count[k]})</option>`).join('') +
    (count[''] ? `<option value="__tanpa">Tanpa kategori (${count['']})</option>` : '');
  select.value = current;
  return current;
}

function cocokKategori(b, kat) {
  return !kat || (kat === '__tanpa' ? !b.kategori : b.kategori === kat);
}

function urutkanBarang(list, mode, hargaFn) {
  const idNum = b => Number(String(b.id).replace(/\D/g, '')) || 0;
  const arr = list.slice();
  const byNama = (a, b) => a.nama.localeCompare(b.nama, 'id');
  if (mode === 'stok') arr.sort((a, b) => a.stok - b.stok || byNama(a, b));
  else if (mode === 'murah') arr.sort((a, b) => hargaFn(a) - hargaFn(b) || byNama(a, b));
  else if (mode === 'mahal') arr.sort((a, b) => hargaFn(b) - hargaFn(a) || byNama(a, b));
  else if (mode === 'baru') arr.sort((a, b) => idNum(b) - idNum(a));
  else arr.sort(byNama);
  return arr;
}

/* ---------------- EXPORT CSV (bisa dibuka di Excel) ---------------- */

function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(v => {
    v = v == null ? '' : String(v);
    return /[";\n,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------------- PEMILIH KONTAK (pelanggan/supplier) ---------------- */

/** Buka daftar kontak + tambah cepat. Resolve {id,nama,hp} | null (Umum) | undefined (batal) */
function pickKontak(tipe, opts) {
  opts = opts || {};
  return new Promise(async resolve => {
    let result;
    const label = tipe === 'Supplier' ? 'Supplier' : 'Pelanggan';
    const m = modal({
      title: 'Pilih ' + label,
      body: `<div class="search-row"><input id="pk-q" placeholder="Cari nama / HP..." autofocus></div>
             <button class="btn btn-block btn-outline" id="pk-add">+ ${label} baru</button>
             <div id="pk-list" class="list mt"></div>`,
      onClose: () => resolve(result)
    });
    let list = [];
    const render = () => {
      const q = $('#pk-q', m.el).value.toLowerCase();
      const rows = list.filter(k => !q || k.nama.toLowerCase().includes(q) || k.hp.includes(q)).slice(0, 100);
      $('#pk-list', m.el).innerHTML =
        (opts.allowUmum ? `<div class="list-item clickable" data-umum><div><b>Umum</b><div class="muted small">Tanpa nama (hanya untuk transaksi lunas)</div></div></div>` : '') +
        (rows.length ? rows.map(k => `<div class="list-item clickable" data-id="${esc(k.id)}"><div><b>${esc(k.nama)}</b><div class="muted small">${esc(k.hp || '-')} ${k.alamat ? '· ' + esc(k.alamat) : ''}</div></div></div>`).join('')
          : `<p class="muted center">Tidak ada data</p>`);
    };
    $('#pk-list', m.el).onclick = e => {
      if (e.target.closest('[data-umum]')) { result = null; m.close(); return; }
      const it = e.target.closest('[data-id]');
      if (it) { result = list.find(k => k.id === it.dataset.id); m.close(); }
    };
    $('#pk-q', m.el).oninput = render;
    $('#pk-add', m.el).onclick = async () => {
      const k = await kontakForm(tipe, null, $('#pk-q', m.el).value);
      if (k) { result = k; m.close(); }
    };
    try { list = await loadKontak(tipe); } catch (e) { showError(e); }
    render();
  });
}

/** Form tambah/edit kontak. Resolve kontak tersimpan atau null. */
function kontakForm(tipe, k, namaAwal) {
  return new Promise(resolve => {
    let saved = null;
    k = k || {};
    const m = modal({
      title: (k.id ? 'Edit ' : 'Tambah ') + (tipe === 'Supplier' ? 'Supplier' : 'Pelanggan'),
      body: `<form id="kf">
        <label>Nama *<input name="nama" required value="${esc(k.nama || namaAwal || '')}" autofocus></label>
        <label>No. HP / WhatsApp<input name="hp" inputmode="tel" value="${esc(k.hp || '')}" placeholder="08xxxxxxxxxx"></label>
        <label>Alamat<input name="alamat" value="${esc(k.alamat || '')}"></label>
        <label>Catatan<textarea name="catatan" rows="2">${esc(k.catatan || '')}</textarea></label>
        ${k.id && isAdmin() ? `<label class="check"><input type="checkbox" name="aktif" ${k.aktif !== false ? 'checked' : ''}> Aktif</label>` : ''}
      </form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-save>Simpan</button>`,
      onClose: () => resolve(saved)
    });
    const save = async e => {
      if (e) e.preventDefault();
      const f = $('#kf', m.el);
      const data = { tipe, id: k.id, nama: f.nama.value, hp: f.hp.value, alamat: f.alamat.value, catatan: f.catatan.value };
      if (f.aktif) data.aktif = f.aktif.checked;
      try {
        saved = await API.call('kontakSimpan', data, { text: 'Menyimpan...' });
        App.kontak[tipe] = null;
        toast('Tersimpan');
        m.close();
      } catch (err) { showError(err); }
    };
    $('#kf', m.el).onsubmit = save;
    $('[data-save]', m.el).onclick = save;
  });
}
