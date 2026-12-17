/* ============================================================
 *  app.js : navigasi (hash router), menu, login
 * ============================================================ */

const ROUTES = {
  dashboard: { title: 'Dashboard', icon: '🏠', render: el => Pages.dashboard(el) },
  kasir: { title: 'Kasir', icon: '🛒', render: el => Pages.pos(el, 'JUAL'), wide: true },
  pembelian: { title: 'Pembelian / Stok Masuk', short: 'Pembelian', icon: '📦', render: el => Pages.pos(el, 'BELI'), cond: bolehBeli, wide: true },
  barang: { title: 'Barang', icon: '🏷️', render: el => Pages.barang(el) },
  hutang: { title: 'Hutang & Piutang', short: 'Hutang', icon: '💳', render: el => Pages.hutang(el) },
  pengiriman: { title: 'Pengiriman', icon: '🚚', render: el => Pages.pengiriman(el) },
  transaksi: { title: 'Riwayat Transaksi', short: 'Riwayat', icon: '🧾', render: el => Pages.transaksi(el) },
  laporan: { title: 'Laporan & Arsip', short: 'Laporan', icon: '📊', render: el => Pages.laporan(el), cond: isAdmin },
  kontak: { title: 'Pelanggan & Supplier', short: 'Kontak', icon: '👥', render: el => Pages.kontak(el) },
  pengguna: { title: 'Pengguna', icon: '👤', render: el => Pages.pengguna(el), cond: isAdmin },
  pengaturan: { title: 'Pengaturan', icon: '⚙️', render: el => Pages.pengaturan(el), cond: isAdmin },
  akun: { title: 'Akun Saya', icon: '🔑', render: el => Pages.akun(el) },
  menu: { title: 'Menu', icon: '☰', render: el => Pages.menu(el), hideSide: true }
};
const BOTTOM = ['dashboard', 'kasir', 'barang', 'hutang', 'menu'];

function allowed(key) {
  const r = ROUTES[key];
  return r && (!r.cond || r.cond());
}

const Router = {
  cleanup: null,
  async go() {
    const hash = location.hash.replace(/^#\/?/, '');
    const key = hash.split('?')[0] || 'dashboard';
    if (this.cleanup) { try { this.cleanup(); } catch (e) { /* abaikan */ } this.cleanup = null; }
    while (openModals.length) openModals[openModals.length - 1].close();

    if (!App.token || !App.user) { showLogin(); return; }
    if (key === 'login') { location.hash = '#/dashboard'; return; }
    if (!allowed(key)) { location.hash = '#/dashboard'; return; }

    showApp();
    const r = ROUTES[key];
    $('#page-title').textContent = r.title;
    $('#topbar-actions').innerHTML = '';
    $('#main').classList.toggle('wide', !!r.wide);
    $$('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === key ||
      (key !== 'menu' && !BOTTOM.includes(key) && a.dataset.route === 'menu' && a.closest('#bottom-nav'))));
    // wadah baru per halaman: proses async dari halaman lama menulis ke elemen yang sudah terlepas, tidak error
    const page = $('#page');
    page.innerHTML = '';
    const el = document.createElement('div');
    page.appendChild(el);
    window.scrollTo(0, 0);
    try {
      const c = await r.render(el);
      if (typeof c === 'function') this.cleanup = c;
    } catch (e) {
      showError(e);
      el.innerHTML = emptyState('Gagal memuat halaman: ' + e.message, '⚠️');
    }
  }
};
window.Router = Router;

function setActions(html) {
  const box = $('#topbar-actions');
  box.innerHTML = html;
  return box;
}

function renderNav() {
  const side = Object.keys(ROUTES).filter(k => allowed(k) && !ROUTES[k].hideSide);
  $('#side-nav').innerHTML = side.map(k =>
    `<a href="#/${k}" data-route="${k}"><span class="nav-ic">${ROUTES[k].icon}</span>${esc(ROUTES[k].short || ROUTES[k].title)}</a>`).join('');
  $('#bottom-nav').innerHTML = BOTTOM.filter(allowed).map(k =>
    `<a href="#/${k}" data-route="${k}"><span class="nav-ic">${ROUTES[k].icon}</span><span>${esc(ROUTES[k].short || ROUTES[k].title)}</span></a>`).join('');
  $('#side-user').innerHTML = `<div><b>${esc(App.user.nama)}</b><div class="muted small">${esc(App.user.role)}</div></div>
    <button class="btn btn-sm" id="side-logout">Keluar</button>`;
  $('#side-logout').onclick = doLogout;
  $('#brand-name').textContent = App.settings.nama_toko || 'UD. HIKAM';
  document.title = App.settings.nama_toko || 'UD. HIKAM';
}

function showLogin() {
  $('#app').classList.add('hidden');
  $('#login-screen').classList.remove('hidden');
  $('#login-title').textContent = App.settings.nama_toko || 'UD. HIKAM';
  $('#config-warning').classList.toggle('hidden', !/GANTI_DENGAN/.test(CONFIG.API_URL));
}

let navRenderedFor = '';
function showApp() {
  $('#login-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  const sig = App.user.id + JSON.stringify(App.settings);
  if (navRenderedFor !== sig) { renderNav(); navRenderedFor = sig; }
}

async function doLogout() {
  if (!(await confirmBox('Keluar dari aplikasi?', { okText: 'Keluar' }))) return;
  try { await API.call('logout', {}, { silent: true }); } catch (e) { /* abaikan */ }
  App.logout();
}

$('#login-form').addEventListener('submit', async e => {
  const eye = $('#login-form .pw-eye');
  if (eye && $('#login-form [name=password]').type === 'text') eye.click(); // sembunyikan lagi setelah login
  e.preventDefault();
  const f = e.target;
  try {
    const data = await API.call('login', { username: f.username.value, password: f.password.value }, { text: 'Masuk...' });
    App.setSession(data);
    f.password.value = '';
    navRenderedFor = '';
    location.hash = '#/dashboard';
    Router.go();
  } catch (err) { showError(err); }
});

window.addEventListener('hashchange', () => Router.go());

// Mulai: cek sesi lama masih berlaku
(async function init() {
  if (App.token) {
    try {
      const me = await API.call('me', {}, { text: 'Menyambungkan...' });
      App.setSession(me);
    } catch (e) {
      if (e.code !== 'AUTH') showError(e);
    }
  }
  Router.go();
})();
