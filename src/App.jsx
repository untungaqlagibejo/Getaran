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

function App() {
  const [databaseStatus, setDatabaseStatus] = useState("checking");

  useEffect(() => {
    let active = true;
    async function checkConnection() {
      if (!supabase) {
        if (active) setDatabaseStatus("missing-config");
        return;
      }
      try {
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        });
        if (active) setDatabaseStatus(response.ok ? "connected" : "error");
      } catch {
        if (active) setDatabaseStatus("error");
      }
    }
    checkConnection();
    return () => { active = false; };
  }, []);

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
          <div>
            <strong>GETARAN</strong>
            <span>VIRTUAL STUDIO</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="navigation" aria-label="Navigasi utama">
          {navigation.map((item) => (
            <button
              className={item.active ? "nav-item active" : "nav-item"}
              key={item.label}
              type="button"
              disabled={!item.active}
              title={item.active ? item.label : "Fitur ini akan dibangun pada tahap berikutnya"}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {!item.active && <span className="nav-soon">NANTI</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="status-dot" />
          <div><strong>Workspace siap</strong><span>Fondasi aplikasi</span></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> Ringkasan</div>
          <div className="topbar-right">
            <span className="environment"><i /> PROJECT BARU</span>
            <div className="avatar">GV</div>
          </div>
        </header>

        <section className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow">VIDEO WORKSPACE</div>
              <h1>Selamat datang di <em>Getaran Virtual.</em></h1>
              <p>Ruang kerja untuk menyiapkan, mengelola, dan menerbitkan video.</p>
            </div>
            <div className="welcome-symbol" aria-hidden="true">✳</div>
          </div>

          <div className="section-heading">
            <div><span className="eyebrow">PUSAT KENDALI</span><h2>Ringkasan workspace</h2></div>
            <span className="setup-tag"><i /> Tahap pembangunan</span>
          </div>

          <div className="feature-grid">
            <article className="feature-card">
              <div className="card-icon purple">▣</div>
              <div className="card-kicker">01 / PRODUKSI</div>
              <h3>Studio Video</h3>
              <p>Tempat menyusun video dengan format vertikal 9:16 dan horizontal 16:9.</p>
              <span className="card-state">Akan dibangun</span>
            </article>
            <article className="feature-card">
              <div className="card-icon orange">♫</div>
              <div className="card-kicker">02 / ASET</div>
              <h3>Musik & Video Latar</h3>
              <p>Kelola koleksi musik dan video latar yang akan digunakan dalam produksi.</p>
              <span className="card-state">Akan dibangun</span>
            </article>
            <article className="feature-card">
              <div className="card-icon blue">▤</div>
              <div className="card-kicker">03 / PERSIAPAN</div>
              <h3>Thumbnail</h3>
              <p>Unggah thumbnail sendiri untuk setiap video yang akan diterbitkan.</p>
              <span className="card-state">Akan dibangun</span>
            </article>
            <article className="feature-card">
              <div className="card-icon green">↗</div>
              <div className="card-kicker">04 / PUBLIKASI</div>
              <h3>Publikasi YouTube</h3>
              <p>Siapkan metadata, unggah video, dan tentukan jadwal tayang pilihanmu.</p>
              <span className="card-state">Akan dibangun</span>
            </article>
          </div>

          <div className="bottom-note"><div className="note-icon">⌁</div><div><strong>{connectionLabel}</strong><p>{databaseStatus === "connected" ? "Aplikasi berhasil menjangkau layanan Supabase." : databaseStatus === "checking" ? "Sedang menguji alamat dan kunci koneksi." : databaseStatus === "missing-config" ? "Periksa VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di Cloudflare Pages." : "Periksa kembali variabel Cloudflare dan status layanan Supabase."}</p></div></div>
          <div className="bottom-note">
            <div className="note-icon">✦</div>
            <div><strong>Dibangun tahap demi tahap</strong><p>Fitur akan diaktifkan setelah fondasi dan koneksi database siap. Tidak ada fitur AI.</p></div>
          </div>
          <footer>GETARAN VIRTUAL <span>•</span> WORKSPACE PRODUKSI VIDEO</footer>
        </section>
      </main>
    </div>
  );
}

export default App;
