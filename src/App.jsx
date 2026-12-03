import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const navigation = [
  { label: "Ringkasan", icon: "⌂", active: true },
  { label: "Studio Video", icon: "▣" },
  { label: "Koleksi Musik", icon: "♫" },
  { label: "Video Latar", icon: "▧" },
  { label: "Thumbnail", icon: "▤" },
  { label: "Publikasi", icon: "↗" },
  { label: "Pengaturan", icon: "⚙" },
];

function LoginScreen() {
  const [email, setEmail] = useState("admin@getaran.com");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (!supabase) {
      setError("Koneksi Supabase belum dikonfigurasi. Periksa variabel Cloudflare Pages.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) setError(signInError.message === "Invalid login credentials"
      ? "Email atau password tidak sesuai."
      : signInError.message);
    setBusy(false);
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <div className="brand-mark">GV</div>
          <div><strong>GETARAN</strong><span>VIRTUAL STUDIO</span></div>
        </div>
        <div className="login-eyebrow">RUANG KERJA PRIBADI</div>
        <h1>Selamat datang kembali.</h1>
        <p className="login-intro">Masuk untuk melanjutkan workspace Getaran Virtual.</p>
        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" type="email" autoComplete="username" value={email}
            onChange={(event) => setEmail(event.target.value)} required />
          <label htmlFor="login-password">Password</label>
          <input id="login-password" type="password" autoComplete="current-password"
            value={password} onChange={(event) => setPassword(event.target.value)} required />
          {error && <div className="login-error" role="alert">{error}</div>}
          <button className="login-submit" type="submit" disabled={busy}>
            {busy ? "Memeriksa akun..." : "Masuk ke workspace"}
          </button>
        </form>
        <div className="login-foot">AKSES TERBATAS · ADMIN GETARAN VIRTUAL</div>
      </section>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("checking");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setDatabaseStatus("missing-config");
      setAuthReady(true);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSession(data?.session ?? null);
      setDatabaseStatus(error ? "error" : "connected");
      setAuthReady(true);
    }).catch(() => {
      if (active) {
        setDatabaseStatus("error");
        setAuthReady(true);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    if (!supabase) return;
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) window.alert("Gagal keluar: " + error.message);
    setSigningOut(false);
  }

  if (!authReady) return <main className="login-page"><div className="login-loading">Menyiapkan Getaran Virtual...</div></main>;
  if (!session) return <LoginScreen />;

  const user = session.user;
  const isAdmin = user?.app_metadata?.app_role === "admin";
  if (!isAdmin) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="login-brand"><div className="brand-mark">GV</div><div><strong>GETARAN</strong><span>VIRTUAL STUDIO</span></div></div>
          <h1>Akses belum diizinkan.</h1>
          <p className="login-intro">Akun ini belum memiliki hak akses admin Getaran Virtual.</p>
          <button className="login-submit" onClick={handleSignOut}>Keluar</button>
        </section>
      </main>
    );
  }

  const displayName = user.user_metadata?.display_name || "Mabfuri";
  const connectionLabel = {
    checking: "Memeriksa koneksi...",
    connected: "Supabase terhubung",
    error: "Koneksi Supabase bermasalah",
    "missing-config": "Konfigurasi Supabase belum terbaca",
  }[databaseStatus];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">GV</div>
          <div><strong>GETARAN</strong><span>VIRTUAL STUDIO</span></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="navigation" aria-label="Navigasi utama">
          {navigation.map((item) => (
            <button className={item.active ? "nav-item active" : "nav-item"} key={item.label}
              type="button" disabled={!item.active}
              title={item.active ? item.label : "Fitur ini akan dibangun pada tahap berikutnya"}>
              <span className="nav-icon">{item.icon}</span><span>{item.label}</span>
              {!item.active && <span className="nav-soon">NANTI</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom"><div className="status-dot" />
          <div><strong>Workspace siap</strong><span>Admin pribadi</span></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> Ringkasan</div>
          <div className="topbar-right">
            <span className="environment"><i /> ADMIN</span>
            <div className="user-chip"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><span>{displayName}</span></div>
            <button className="logout-button" type="button" onClick={handleSignOut} disabled={signingOut}>
              {signingOut ? "Keluar..." : "Keluar"}
            </button>
          </div>
        </header>
        <section className="content">
          <div className="welcome-row"><div><div className="eyebrow">VIDEO WORKSPACE</div>
            <h1>Selamat datang, <em>{displayName}.</em></h1>
            <p>Ruang kerja pribadi untuk menyiapkan, mengelola, dan menerbitkan video.</p>
          </div><div className="welcome-symbol" aria-hidden="true">✳</div></div>
          <div className="section-heading"><div><span className="eyebrow">PUSAT KENDALI</span><h2>Ringkasan workspace</h2></div>
            <span className="setup-tag"><i /> Tahap pembangunan</span></div>
          <div className="feature-grid">
            <article className="feature-card"><div className="card-icon purple">▣</div><div className="card-kicker">01 / PRODUKSI</div><h3>Studio Video</h3><p>Tempat menyusun video dengan format vertikal 9:16 dan horizontal 16:9.</p><span className="card-state">Akan dibangun</span></article>
            <article className="feature-card"><div className="card-icon orange">♫</div><div className="card-kicker">02 / ASET</div><h3>Musik & Video Latar</h3><p>Kelola koleksi musik dan video latar yang akan digunakan dalam produksi.</p><span className="card-state">Akan dibangun</span></article>
            <article className="feature-card"><div className="card-icon blue">▤</div><div className="card-kicker">03 / PERSIAPAN</div><h3>Thumbnail</h3><p>Unggah thumbnail sendiri untuk setiap video yang akan diterbitkan.</p><span className="card-state">Akan dibangun</span></article>
            <article className="feature-card"><div className="card-icon green">↗</div><div className="card-kicker">04 / PUBLIKASI</div><h3>Publikasi YouTube</h3><p>Siapkan metadata, unggah video, dan tentukan jadwal tayang pilihanmu.</p><span className="card-state">Akan dibangun</span></article>
          </div>
          <div className="bottom-note"><div className="note-icon">⌁</div><div><strong>{connectionLabel}</strong><p>{databaseStatus === "connected" ? "Aplikasi berhasil menjangkau layanan Supabase." : databaseStatus === "checking" ? "Sedang menguji koneksi." : databaseStatus === "missing-config" ? "Periksa variabel Supabase di Cloudflare Pages." : "Periksa kembali variabel Cloudflare dan status layanan Supabase."}</p></div></div>
          <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Dibangun tahap demi tahap</strong><p>Fitur akan diaktifkan setelah fondasi dan koneksi database siap. Tidak ada fitur AI.</p></div></div>
          <footer>GETARAN VIRTUAL <span>•</span> WORKSPACE PRODUKSI VIDEO</footer>
        </section>
      </main>
    </div>
  );
}

export default App;
