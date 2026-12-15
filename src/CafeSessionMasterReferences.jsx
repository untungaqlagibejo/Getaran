import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const BUCKET = "gv-cafe-session-assets";
const ITEMS = [
  { key: "guitarist", label: "Master Gitaris Perempuan", detail: "Wajah, rambut, gitar sunburst, dan seluruh pakaian karakter." },
  { key: "keyboardist", label: "Master Keyboardist Laki-laki", detail: "Wajah, rambut, keyboard, dan seluruh pakaian karakter." },
  { key: "stage", label: "Master Panggung Kafe", detail: "Panggung, posisi mikrofon, tata ruang, dan tulisan GETARAN VIRTUAL." }
];

export default function CafeSessionMasterReferences({ userId }) {
  const storageKey = "gv-cafe-master-references-v1-" + userId;
  const [refs, setRefs] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadReferences() {
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch { stored = {}; }
      const refreshed = { ...stored };
      for (const item of ITEMS) {
        if (!stored[item.key]?.path) continue;
        const { data } = await supabase.storage.from(BUCKET).createSignedUrl(stored[item.key].path, 604800);
        if (data?.signedUrl) refreshed[item.key] = { ...stored[item.key], url: data.signedUrl };
      }
      if (active) { setRefs(refreshed); setLoaded(true); }
    }
    loadReferences();
    return () => { active = false; };
  }, [storageKey]);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(storageKey, JSON.stringify(refs)); }
    catch { setError("Daftar referensi tidak dapat disimpan di browser ini."); }
  }, [refs, storageKey, loaded]);

  async function uploadReference(item, file) {
    if (!file) return;
    if (!/^image\\/(jpeg|png|webp)$/i.test(file.type) && !/\\.(jpe?g|png|webp)$/i.test(file.name)) {
      setError("Gunakan gambar JPG, PNG, atau WebP.");
      return;
    }
    setBusy(item.key);
    setError("");
    setMessage("Mengunggah " + item.label + "...");
    try {
      const extension = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = userId + "/master-references/" + item.key + "." + extension;
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
        upsert: true,
        contentType: file.type || "image/jpeg",
        cacheControl: "3600"
      });
      if (uploadError) throw uploadError;
      const { data, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(path, 604800);
      if (signedError) throw signedError;
      if (!data?.signedUrl) throw new Error("URL gambar tidak tersedia dari penyimpanan.");
      setRefs(current => ({ ...current, [item.key]: { url: data.signedUrl, name: file.name, path } }));
      setMessage(item.label + " berhasil disimpan di penyimpanan Cafe Session.");
    } catch (uploadError) {
      setError("Gagal menyimpan " + item.label + ": " + (uploadError?.message || "Kesalahan tidak diketahui."));
      setMessage("");
    } finally {
      setBusy("");
    }
  }

  return <section style={{ margin: "22px 0", padding: "18px", border: "1px solid var(--border, rgba(127,127,127,.22))", borderRadius: "14px", background: "var(--panel, rgba(127,127,127,.045))" }}>
    <div style={{ marginBottom: 14 }}>
      <div className="eyebrow">MASTER VISUAL CAFE SESSION</div>
      <h3 style={{ margin: "5px 0" }}>Tiga referensi tetap</h3>
      <p className="cafe-storage-note" style={{ margin: 0 }}>Simpan master karakter dan panggung di penyimpanan Cafe Session. Gunakan tiga gambar yang sama setiap kali membuat klip.</p>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 14 }}>
      {ITEMS.map(item => {
        const saved = refs[item.key];
        return <div key={item.key} style={{ minWidth: 0, padding: 12, borderRadius: 10, border: "1px solid var(--border, rgba(127,127,127,.2))" }}>
          <strong style={{ display: "block", marginBottom: 5 }}>{item.label}</strong>
          <small style={{ display: "block", minHeight: 34, opacity: .75 }}>{item.detail}</small>
          {saved?.url
            ? <img src={saved.url} alt={item.label} style={{ width: "100%", height: 150, objectFit: "contain", margin: "10px 0", borderRadius: 8, background: "#171717" }} />
            : <div style={{ height: 150, margin: "10px 0", display: "grid", placeItems: "center", borderRadius: 8, background: "rgba(127,127,127,.1)", fontSize: 13 }}>Belum diunggah</div>}
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, cursor: busy ? "wait" : "pointer" }}>
            {busy === item.key ? "Mengunggah..." : saved?.url ? "Ganti gambar master" : "Unggah gambar master"}
            <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={Boolean(busy)} onChange={event => { uploadReference(item, event.target.files?.[0]); event.target.value = ""; }} style={{ display: "block", width: "100%", marginTop: 7, fontSize: 11 }} />
          </label>
          {saved?.url && <a href={saved.url} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 9, fontSize: 12 }}>Buka gambar master ↗</a>}
        </div>;
      })}
    </div>
    {message && <p className="music-message success" role="status">{message}</p>}
    {error && <p className="music-message error" role="alert">{error}</p>}
    <div className="bottom-note" style={{ marginTop: 14 }}>
      <div className="note-icon">!</div>
      <div><strong>Catatan penggunaan di Google Flow</strong><p>Gambar master sekarang tersimpan dan bisa dibuka dari sini. Sebelum membuat setiap klip, lampirkan ketiga gambar tersebut di Flow sebagai referensi visual. GETARAN saat ini belum memiliki koneksi resmi untuk mengirim lampiran langsung ke sesi Flow.</p></div>
    </div>
  </section>;
}
