/* ============================================================
 *  Kontak, Pengguna, Pengaturan, Akun, Menu (mobile)
 * ============================================================ */

Pages.kontak = async function (el) {
  let tipe = 'Pelanggan';
  let semua = false;
  el.innerHTML = `
    ${bolehBeli() ? `<div class="tabs" id="k-tabs"><button data-t="Pelanggan">Pelanggan</button><button data-t="Supplier">Supplier</button></div>` : ''}
    <div class="search-row"><input id="k-q" type="search" placeholder="Cari nama / HP / alamat..."></div>
    ${isAdmin() ? `<label class="check small"><input type="checkbox" id="k-semua"> Tampilkan nonaktif</label>` : ''}
    <div id="k-list" class="list"></div>`;
  setActions(`<button class="btn btn-primary btn-sm" id="k-add">+ Tambah</button>`);
  let list = [];

  const load = async () => {
    list = await API.call('kontakList', { tipe, semua }, { text: 'Memuat...' });
    if (!semua) App.kontak[tipe] = list;
    render();
  };
  const render = () => {
    $$('#k-tabs button', el).forEach(b => b.classList.toggle('active', b.dataset.t === tipe));
    const k = $('#k-q', el).value.trim().toLowerCase();
    const rows = list.filter(x => !k || x.nama.toLowerCase().includes(k) || x.hp.includes(k) || x.alamat.toLowerCase().includes(k));
    $('#k-list', el).innerHTML = rows.length ? rows.map(x => `
      <div class="list-item clickable ${x.aktif ? '' : 'nonaktif'}" data-id="${esc(x.id)}">
        <div class="flex1"><b>${esc(x.nama)}</b>${x.aktif ? '' : ' <span class="badge badge-muted">nonaktif</span>'}
          <div class="muted small">${esc(x.hp || '-')}${x.alamat ? ' · ' + esc(x.alamat) : ''}</div>
          ${x.catatan ? `<div class="muted small">📝 ${esc(x.catatan)}</div>` : ''}</div>
        ${x.hp ? `<a class="btn btn-sm" data-wa href="https://wa.me/${waNumber(x.hp)}" target="_blank" rel="noopener">💬</a>` : ''}
      </div>`).join('') : emptyState('Belum ada ' + tipe.toLowerCase(), '👥');
  };
  $('#k-list', el).onclick = async e => {
    if (e.target.closest('[data-wa]')) return;
    const r = e.target.closest('[data-id]');
    if (!r) return;
    if (await kontakForm(tipe, list.find(x => x.id === r.dataset.id))) load().catch(showError);
  };
  if ($('#k-tabs', el)) $('#k-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tipe = b.dataset.t; load().catch(showError); } };
  if ($('#k-semua', el)) $('#k-semua', el).onchange = e => { semua = e.target.checked; load().catch(showError); };
  $('#k-q', el).addEventListener('input', debounce(render, 150));
  $('#k-add').onclick = async () => { if (await kontakForm(tipe)) load().catch(showError); };
  await load();
};

Pages.pengguna = async function (el) {
  setActions(`<button class="btn btn-primary btn-sm" id="u-add">+ Pengguna</button>`);
  el.innerHTML = `<p class="muted small">Admin: akses penuh. Kasir: transaksi jual, terima cicilan, lihat barang &amp; piutang (tanpa harga beli/laba).
    Karyawan yang berhenti cukup dinonaktifkan supaya riwayat transaksinya tetap ada.</p><div id="u-list" class="list"></div>`;
  let list = [];
  const load = async () => {
    list = await API.call('userList', {}, { text: 'Memuat...' });
    $('#u-list', el).innerHTML = list.map(u => `
      <div class="list-item clickable ${u.aktif ? '' : 'nonaktif'}" data-id="${esc(u.id)}">
        <div class="flex1"><b>${esc(u.nama)}</b> ${u.id === App.user.id ? '<span class="badge badge-info">Anda</span>' : ''}
          <div class="muted small">@${esc(u.username)} · dibuat ${fmtTgl(u.dibuat, false)}</div></div>
        <div class="right"><span class="badge ${u.role === 'admin' ? 'badge-info' : 'badge-muted'}">${esc(u.role)}</span>
          ${u.aktif ? '' : '<div><span class="badge badge-danger">nonaktif</span></div>'}</div>
      </div>`).join('');
  };
  const form = u => {
    u = u || { role: 'kasir', aktif: true };
    const m = modal({
      title: u.id ? 'Edit Pengguna' : 'Tambah Pengguna',
      body: `<form id="uf" autocomplete="off">
        <label>Nama lengkap *<input name="nama" required value="${esc(u.nama || '')}" autofocus></label>
        <label>Username *<input name="username" required value="${esc(u.username || '')}" autocapitalize="none" placeholder="huruf kecil, tanpa spasi"></label>
        <label>Role<select name="role"><option value="kasir" ${u.role === 'kasir' ? 'selected' : ''}>Kasir / Karyawan</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option></select></label>
        <label>${u.id ? 'Reset password <span class="muted small">(kosongkan jika tidak diubah)</span>' : 'Password *'}<input name="password" type="text" autocomplete="new-password" placeholder="min. 6 karakter"></label>
        ${u.id ? `<label class="check"><input type="checkbox" name="aktif" ${u.aktif ? 'checked' : ''}> Aktif (bisa login)</label>` : ''}
      </form>`,
      footer: `<button class="btn" data-close>Batal</button><button class="btn btn-primary" data-ok>Simpan</button>`
    });
    const f = $('#uf', m.el);
    const save = async e => {
      if (e) e.preventDefault();
      try {
        await API.call('userSimpan', { id: u.id, nama: f.nama.value, username: f.username.value, role: f.role.value, password: f.password.value, aktif: f.aktif ? f.aktif.checked : true }, { text: 'Menyimpan...' });
        toast('Pengguna tersimpan');
        m.close();
        load().catch(showError);
      } catch (err) { showError(err); }
    };
    f.onsubmit = save;
    $('[data-ok]', m.el).onclick = save;
  };
  $('#u-list', el).onclick = e => { const r = e.target.closest('[data-id]'); if (r) form(list.find(x => x.id === r.dataset.id)); };
  $('#u-add').onclick = () => form();
  await load();
};

Pages.pengaturan = async function (el) {
  const me = await API.call('me', {}, { text: 'Memuat...' });
  App.setSettings(me.settings);
  const s = App.settings;
  el.innerHTML = `<form id="sf" class="card">
    <h3 class="card-title">Informasi toko (tampil di struk)</h3>
    <label>Nama toko<input name="nama_toko" value="${esc(s.nama_toko)}"></label>
    <label>Alamat<input name="alamat_toko" value="${esc(s.alamat_toko)}"></label>
    <label>Telepon<input name="telp_toko" value="${esc(s.telp_toko)}"></label>
    <label>Catatan bawah struk<input name="footer_struk" value="${esc(s.footer_struk)}"></label>
    <h3 class="card-title mt">Rekening untuk transfer</h3>
    <label>Satu rekening per baris (muncul sebagai pilihan saat bayar transfer)
      <textarea name="rekening_bank" rows="3" placeholder="BRI 1234567890 a.n. UD. HIKAM&#10;BCA 0987654321 a.n. UD. HIKAM">${esc((s.rekening || []).join('\n'))}</textarea></label>
    <label>Lebar kertas struk<select name="lebar_struk"><option value="58" ${s.lebar_struk != 80 ? 'selected' : ''}>58 mm</option><option value="80" ${s.lebar_struk == 80 ? 'selected' : ''}>80 mm</option></select></label>
    <h3 class="card-title mt">Aturan kasir</h3>
    <label>Keranjang pending dihapus otomatis setelah (hari)<input name="pending_hari" type="number" min="1" max="90" value="${s.pending_hari || 7}"></label>
    <label>Batas diskon kasir (% dari total belanja)<input name="maks_diskon_kasir" type="number" min="0" max="100" step="any" value="${s.maks_diskon_kasir}"></label>
    <label class="check"><input type="checkbox" name="kasir_boleh_beli" ${s.kasir_boleh_beli ? 'checked' : ''}> Kasir boleh input pembelian / stok masuk &amp; lihat hutang supplier</label>
    <label class="check"><input type="checkbox" name="izinkan_stok_minus" ${s.izinkan_stok_minus ? 'checked' : ''}> Izinkan jual walau stok tidak cukup (stok bisa minus)</label>
    <button class="btn btn-primary mt" type="submit">Simpan pengaturan</button>
  </form>`;
  $('#sf', el).onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    try {
      const r = await API.call('pengaturanSimpan', {
        nama_toko: f.nama_toko.value, alamat_toko: f.alamat_toko.value, telp_toko: f.telp_toko.value, footer_struk: f.footer_struk.value,
        lebar_struk: f.lebar_struk.value, rekening_bank: f.rekening_bank.value, maks_diskon_kasir: f.maks_diskon_kasir.value, pending_hari: f.pending_hari.value,
        kasir_boleh_beli: f.kasir_boleh_beli.checked, izinkan_stok_minus: f.izinkan_stok_minus.checked
      }, { text: 'Menyimpan...' });
      App.setSettings(r);
      toast('Pengaturan tersimpan');
      Router.go();
    } catch (err) { showError(err); }
  };
};

Pages.akun = async function (el) {
  el.innerHTML = `
    <div class="card"><b>${esc(App.user.nama)}</b><div class="muted">@${esc(App.user.username)} · ${esc(App.user.role)}</div></div>
    <form id="pf" class="card">
      <h3 class="card-title">Ganti password</h3>
      <label>Password lama${pwInput('name="lama" required autocomplete="current-password"')}</label>
      <label>Password baru${pwInput('name="baru" required minlength="6" autocomplete="new-password"')}</label>
      <label>Ulangi password baru${pwInput('name="ulang" required autocomplete="new-password"')}</label>
      <button class="btn btn-primary" type="submit">Simpan password</button>
    </form>
    <button class="btn btn-block btn-danger-ghost" id="ak-logout">Keluar</button>`;
  $('#pf', el).onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    if (f.baru.value !== f.ulang.value) { toast('Ulangi password tidak sama', 'err'); return; }
    try {
      await API.call('gantiPassword', { password_lama: f.lama.value, password_baru: f.baru.value }, { text: 'Menyimpan...' });
      toast('Password berhasil diganti');
      f.reset();
    } catch (err) { showError(err); }
  };
  $('#ak-logout', el).onclick = doLogout;
};

Pages.menu = async function (el) {
  const keys = Object.keys(ROUTES).filter(k => allowed(k) && !BOTTOM.includes(k));
  el.innerHTML = `<div class="card"><b>${esc(App.user.nama)}</b> <span class="muted">· ${esc(App.user.role)}</span></div>
    <div class="menu-grid">${keys.map(k => `<a class="menu-item" href="#/${k}"><span>${ROUTES[k].icon}</span>${esc(ROUTES[k].title)}</a>`).join('')}
    <button class="menu-item" id="m-logout"><span>🚪</span>Keluar</button></div>`;
  $('#m-logout', el).onclick = doLogout;
};
