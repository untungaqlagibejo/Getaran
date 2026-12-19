import React from "react";

export default function PenyanyiCewek() {
  return (
    <section className="content">
      <div className="eyebrow">PRODUKSI VIDEO MUSIK</div>
      <h1>Penyanyi Cewek</h1>
      <p className="login-intro">
        Ruang kerja baru untuk menghidupkan satu karakter penyanyi perempuan dari satu gambar master,
        menyanyi sambil memainkan gitar, dengan proses animasi melalui Railway CPU.
      </p>
      <article className="feature-card" style={{ maxWidth: 760, marginTop: 22 }}>
        <div className="card-icon purple">♫</div>
        <div className="card-kicker">SISTEM BARU</div>
        <h3>Persiapan mesin animasi</h3>
        <p>
          Alur lama sudah dipisahkan. Tahap berikutnya adalah menyiapkan mesin animasi gambar-ke-video
          yang dapat menggerakkan wajah, tubuh, dan permainan gitar tanpa GPU.
          Form unggah gambar dan lagu akan diaktifkan setelah metode CPU diuji agar hasilnya tidak dijanjikan sebelum terbukti.
        </p>
        <span className="card-state">Menunggu implementasi Railway CPU</span>
      </article>
      <div className="bottom-note" style={{ marginTop: 18 }}>
        <div className="note-icon">✓</div>
        <div>
          <strong>Data proyek lama tetap aman</strong>
          <p>Penghapusan kode GitHub tidak menghapus database, audio, klip, atau hasil render lama.</p>
        </div>
      </div>
    </section>
  );
}
