(function () {
  /* ========== PENGATURAN ========== */
  var LABS = ["Lab Komputer 1", "Lab Jaringan", "Lab Multimedia", "Lab Fisika"];
  var OPEN = 420;     // jam buka 07:00 (dalam menit)
  var CLOSE = 1020;   // jam tutup 17:00
  var MAXLEN = 240;   // durasi maksimal 4 jam
  var STEP = 30;      // pilihan jam per 30 menit

  var USERS = [
    { u: "mahasiswa", p: "mhs123",   name: "Rani Putri",       role: "user" },
    { u: "dosen",     p: "dosen123", name: "Dr. Bima Santoso", role: "user" },
    { u: "admin",     p: "admin123", name: "Admin Lab",        role: "admin" }
  ];
  var STATUS = { pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak", cancelled: "Dibatalkan" };

  /* ========== PENYIMPANAN (localStorage) ========== */
  var mem = {};
  var store = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem(k);
        return v ? JSON.parse(v) : (k in mem ? mem[k] : d);
      } catch (e) { return k in mem ? mem[k] : d; }
    },
    set: function (k, v) {
      mem[k] = v;
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }
  };

  /* ========== FUNGSI BANTU ========== */
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function hm(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }      // 540 -> "09:00"
  function tm(s) { var p = s.split(":"); return +p[0] * 60 + +p[1]; }         // "09:00" -> 540
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function fdate(s) {
    return new Date(s + "T00:00").toLocaleDateString("id-ID",
      { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  function nextWeekday() {
    var d = new Date();
    do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ========== DATA AWAL ========== */
  var me = store.get("lab_session", null);   // pengguna yang sedang login

  if (!store.get("lab_seeded", false)) {
    // satu contoh peminjaman supaya timeline tidak kosong
    store.set("lab_bookings", [{
      id: uid(), lab: LABS[0], date: nextWeekday(), s: 540, e: 660,
      purpose: "Praktikum pemrograman dasar", u: "dosen",
      name: "Dr. Bima Santoso", status: "approved"
    }]);
    store.set("lab_seeded", true);
  }
  var bookings = function () { return store.get("lab_bookings", []); };
  var saveB = function (b) { store.set("lab_bookings", b); };

  /* ========== NOTIFIKASI ========== */
  function toast(text, type) {
    var t = document.createElement("div");
    t.className = "toast " + (type || "");
    t.textContent = text;
    $("toasts").appendChild(t);
    setTimeout(function () { t.remove(); }, 5500);
  }

  // kirim notifikasi ke satu pengguna (disimpan, lalu tampil jika dia sedang login)
  function notify(to, text, type) {
    var n = store.get("lab_notifs", []);
    n.unshift({ id: uid(), to: to, text: text, t: Date.now(), read: false });
    store.set("lab_notifs", n.slice(0, 100));
    if (me && me.u === to) {
      toast(text, type);
      renderBell();
      try {
        if ("Notification" in window && Notification.permission === "granted" && document.hidden)
          new Notification("Peminjaman Lab", { body: text });
      } catch (e) {}
    }
  }
  function notifyAdmins(text, type) {
    USERS.forEach(function (u) { if (u.role === "admin") notify(u.u, text, type); });
  }

  function renderBell() {
    if (!me) return;
    var mine = store.get("lab_notifs", []).filter(function (n) { return n.to === me.u; });
    var unread = mine.filter(function (n) { return !n.read; }).length;
    $("badge").hidden = !unread;
    $("badge").textContent = unread;

    var h = mine.length
      ? '<button class="btn ghost sm" id="readAll" style="margin:4px 4px 8px">Tandai semua dibaca</button>' : "";
    h += mine.length
      ? mine.slice(0, 20).map(function (n) {
          return '<div class="n' + (n.read ? "" : " new") + '">' + esc(n.text) +
            "<small>" + new Date(n.t).toLocaleString("id-ID",
              { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</small></div>";
        }).join("")
      : '<div class="n">Belum ada notifikasi.</div>';
    $("panel").innerHTML = h;

    var ra = $("readAll");
    if (ra) ra.onclick = function () {
      var all = store.get("lab_notifs", []);
      all.forEach(function (n) { if (n.to === me.u) n.read = true; });
      store.set("lab_notifs", all);
      renderBell();
    };
  }

  // pengingat 15 menit sebelum peminjaman yang sudah disetujui
  function checkReminders() {
    if (!me) return;
    var b = bookings(), changed = false, t = todayStr(), nm = nowMin();
    b.forEach(function (x) {
      if (x.u === me.u && x.status === "approved" && x.date === t &&
          !x.reminded && x.s - nm <= 15 && x.s > nm - 1) {
        x.reminded = true; changed = true;
        notify(me.u, "Pengingat: " + x.lab + " dimulai pukul " + hm(x.s) +
          " (" + Math.max(x.s - nm, 0) + " menit lagi).", "warn");
      }
    });
    if (changed) saveB(b);
  }

  /* ========== VALIDASI JADWAL ========== */
  // cari peminjaman lain yang waktunya tumpang tindih
  function conflicts(lab, date, s, e, ignoreId) {
    return bookings().filter(function (b) {
      return b.lab === lab && b.date === date && b.id !== ignoreId &&
        (b.status === "approved" || b.status === "pending") &&
        s < b.e && e > b.s;
    });
  }

  // kembalikan daftar pesan error (kosong = jadwal valid)
  function validate() {
    var lab = $("lab").value, date = $("date").value;
    var s = tm($("start").value), e = tm($("end").value), errs = [];

    if (!date) {
      errs.push("Pilih tanggal peminjaman.");
    } else {
      var d = new Date(date + "T00:00");
      if (date < todayStr())
        errs.push("Tanggal sudah lewat. Pilih hari ini atau setelahnya.");
      else if (d.getDay() === 0 || d.getDay() === 6)
        errs.push("Lab tutup pada Sabtu dan Minggu. Pilih hari Senin sampai Jumat.");
      else if (date === todayStr() && s <= nowMin())
        errs.push("Jam mulai sudah lewat. Pilih jam yang belum berlangsung.");
    }

    if (e <= s) errs.push("Jam selesai harus setelah jam mulai.");
    else if (e - s > MAXLEN) errs.push("Durasi maksimal 4 jam per peminjaman.");

    if (date && e > s) {
      conflicts(lab, date, s, e).forEach(function (c) {
        errs.push("Bentrok dengan jadwal " + hm(c.s) + "-" + hm(c.e) +
          " (" + STATUS[c.status].toLowerCase() + ", " + c.name + ").");
      });
    }
    return errs;
  }

  /* ========== TAMPILAN ========== */
  function renderTimeline() {
    if (!me) return;
    var lab = $("lab").value, date = $("date").value;
    $("tlTitle").textContent = date ? lab + ", " + fdate(date) : lab;

    var span = CLOSE - OPEN, h = "";
    for (var m = OPEN; m <= CLOSE; m += 60)
      h += '<div class="tick" style="left:' + ((m - OPEN) / span * 100) + '%"></div>';

    // blok jadwal yang sudah ada
    bookings().filter(function (b) {
      return b.lab === lab && b.date === date && (b.status === "approved" || b.status === "pending");
    }).forEach(function (b) {
      h += '<div class="blk ' + b.status + '" style="left:' + ((b.s - OPEN) / span * 100) +
        '%;width:' + ((b.e - b.s) / span * 100) + '%" title="' + esc(b.name) + ": " + esc(b.purpose) +
        '">' + hm(b.s) + " " + esc(b.name) + "</div>";
    });

    // blok pilihan pengguna (merah kalau bentrok)
    var s = tm($("start").value), e = tm($("end").value);
    if (e > s) {
      var bad = date && conflicts(lab, date, s, e).length > 0;
      h += '<div class="blk prev' + (bad ? " conflict" : "") + '" style="left:' +
        ((s - OPEN) / span * 100) + "%;width:" + ((e - s) / span * 100) + '%"></div>';
    }
    $("tl").innerHTML = h;

    var hh = "";
    for (var k = OPEN; k <= CLOSE; k += 120) hh += "<span>" + hm(k) + "</span>";
    $("hours").innerHTML = hh;

    // pesan validasi langsung di bawah form
    var errs = validate(), hint = $("hint");
    if (errs.length) {
      hint.className = "hint warn";
      hint.innerHTML = esc(errs[0]) + (errs.length > 1 ? " (+" + (errs.length - 1) + " masalah lain)" : "");
    } else {
      hint.className = "hint good";
      hint.textContent = "Jadwal tersedia. Silakan ajukan peminjaman.";
    }
  }

  function renderList() {
    if (!me) return;
    var admin = me.role === "admin";
    $("listTitle").textContent = admin ? "Semua pengajuan" : "Peminjaman saya";

    var b = bookings()
      .filter(function (x) { return admin || x.u === me.u; })
      .sort(function (a, c) { return (c.date + hm(c.s)).localeCompare(a.date + hm(a.s)); });

    if (!b.length) {
      $("list").innerHTML = '<p class="empty">Belum ada peminjaman. Isi formulir untuk mengajukan yang pertama.</p>';
      return;
    }

    var h = '<table><thead><tr><th>Lab</th><th>Jadwal</th>' + (admin ? "<th>Peminjam</th>" : "") +
      "<th>Keperluan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>";
    b.forEach(function (x) {
      var act = "";
      if (admin && x.status === "pending")
        act = '<button class="btn ok sm" data-a="approve" data-id="' + x.id + '">Setujui</button> ' +
              '<button class="btn bad sm" data-a="reject" data-id="' + x.id + '">Tolak</button>';
      else if (!admin && (x.status === "pending" || x.status === "approved"))
        act = '<button class="btn ghost sm" data-a="cancel" data-id="' + x.id + '">Batalkan</button>';

      h += "<tr><td>" + esc(x.lab) + "</td><td>" + fdate(x.date) + "<br>" + hm(x.s) + " - " + hm(x.e) + "</td>" +
        (admin ? "<td>" + esc(x.name) + "</td>" : "") +
        "<td>" + esc(x.purpose) + '</td><td><span class="st ' + x.status + '">' + STATUS[x.status] +
        "</span></td><td>" + act + "</td></tr>";
    });
    $("list").innerHTML = h + "</tbody></table>";
  }

  function refresh() { renderTimeline(); renderList(); renderBell(); }

  function fillSelects() {
    $("lab").innerHTML = LABS.map(function (l) { return "<option>" + l + "</option>"; }).join("");
    var s = "", e = "";
    for (var m = OPEN; m < CLOSE; m += STEP) s += '<option value="' + hm(m) + '">' + hm(m) + "</option>";
    for (var n = OPEN + STEP; n <= CLOSE; n += STEP) e += '<option value="' + hm(n) + '">' + hm(n) + "</option>";
    $("start").innerHTML = s;
    $("end").innerHTML = e;
    $("start").value = "08:00";
    $("end").value = "10:00";
    $("date").min = todayStr();
    $("date").value = todayStr();
    var d = new Date();
    if (d.getDay() === 0 || d.getDay() === 6 || nowMin() >= CLOSE - STEP) $("date").value = nextWeekday();
  }

  function showApp() {
    $("login").hidden = true;
    $("app").hidden = false;
    $("who").textContent = me.name + (me.role === "admin" ? " (admin)" : "");
    fillSelects();
    refresh();
    checkReminders();
    try {
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    } catch (e) {}
  }
  function showLogin() {
    $("app").hidden = true;
    $("login").hidden = false;
    $("lu").focus();
  }

  /* ========== EVENT: LOGIN & LOGOUT ========== */
  $("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var u = $("lu").value.trim().toLowerCase(), p = $("lp").value;
    var found = USERS.filter(function (x) { return x.u === u && x.p === p; })[0];
    if (!found) {
      $("lerr").textContent = "Nama pengguna atau kata sandi salah. Periksa lagi atau pakai akun contoh.";
      return;
    }
    $("lerr").textContent = "";
    me = found;
    store.set("lab_session", found);
    $("lp").value = "";
    showApp();
    toast("Selamat datang, " + found.name + ".", "ok");
  });

  // tombol akun contoh mengisi form otomatis
  document.querySelectorAll(".demo [data-u]").forEach(function (b) {
    b.addEventListener("click", function () {
      $("lu").value = b.dataset.u;
      $("lp").value = b.dataset.p;
      $("lerr").textContent = "";
    });
  });

  $("logout").onclick = function () {
    me = null;
    store.set("lab_session", null);
    $("panel").hidden = true;
    showLogin();
  };

  $("bellBtn").onclick = function () {
    var p = $("panel");
    p.hidden = !p.hidden;
    $("bellBtn").setAttribute("aria-expanded", String(!p.hidden));
  };
  document.addEventListener("click", function (ev) {
    if (!ev.target.closest(".bellwrap")) { var p = $("panel"); if (p) p.hidden = true; }
  });

  /* ========== EVENT: FORM PEMINJAMAN ========== */
  ["lab", "date", "start", "end"].forEach(function (id) {
    $(id).addEventListener("input", renderTimeline);
  });

  // kalau jam mulai dimajukan melewati jam selesai, jam selesai ikut digeser
  $("start").addEventListener("change", function () {
    if (tm($("end").value) <= tm($("start").value)) {
      $("end").value = hm(Math.min(tm($("start").value) + 120, CLOSE));
    }
    renderTimeline();
  });

  $("bookForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var purpose = $("purpose").value.trim(), errs = validate();
    if (purpose.length < 5) errs.push("Isi keperluan peminjaman minimal 5 karakter.");
    if (errs.length) { toast(errs[0], "err"); renderTimeline(); return; }

    var b = bookings();
    var x = {
      id: uid(), lab: $("lab").value, date: $("date").value,
      s: tm($("start").value), e: tm($("end").value),
      purpose: purpose, u: me.u, name: me.name, status: "pending"
    };
    b.push(x);
    $("purpose").value = "";

    if (me.role === "admin") {
      x.status = "approved";   // admin langsung disetujui
      saveB(b);
      toast("Peminjaman admin langsung disetujui.", "ok");
    } else {
      saveB(b);
      toast("Pengajuan terkirim. Menunggu persetujuan admin.", "ok");
      notifyAdmins(me.name + " mengajukan " + x.lab + " pada " + x.date +
        " pukul " + hm(x.s) + "-" + hm(x.e) + ".", "warn");
    }
    refresh();
  });

  /* ========== EVENT: SETUJUI / TOLAK / BATALKAN ========== */
  $("list").addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-a]");
    if (!t) return;
    var b = bookings();
    var x = b.filter(function (i) { return i.id === t.dataset.id; })[0];
    if (!x) return;

    var a = t.dataset.a;
    var info = x.lab + ", " + x.date + " " + hm(x.s) + "-" + hm(x.e);

    if (a === "approve") {
      var clash = conflicts(x.lab, x.date, x.s, x.e, x.id).some(function (c) { return c.status === "approved"; });
      if (clash) { toast("Tidak bisa disetujui: bentrok dengan jadwal yang sudah disetujui.", "err"); return; }
      x.status = "approved";
      saveB(b);
      toast("Pengajuan disetujui.", "ok");
      notify(x.u, "Pengajuan " + info + " disetujui.", "ok");
    } else if (a === "reject") {
      x.status = "rejected";
      saveB(b);
      toast("Pengajuan ditolak.", "warn");
      notify(x.u, "Pengajuan " + info + " ditolak oleh admin.", "err");
    } else if (a === "cancel") {
      if (!confirm("Batalkan peminjaman " + info + "?")) return;
      x.status = "cancelled";
      saveB(b);
      toast("Peminjaman dibatalkan.", "warn");
      notifyAdmins(x.name + " membatalkan " + info + ".", "warn");
    }
    refresh();
  });

  /* ========== SINKRON ANTAR TAB & PENGINGAT BERKALA ========== */
  window.addEventListener("storage", function () { if (me) refresh(); });
  setInterval(checkReminders, 30000);

  /* ========== MULAI ========== */
  if (me) showApp(); else showLogin();
})();