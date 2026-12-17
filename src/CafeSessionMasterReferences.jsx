import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const BUCKET = "gv-cafe-session-assets";
const ITEMS = [
  { key: "guitarist", label: "IMAGE 1 — Master Penyanyi", detail: "Patokan identitas: wajah, rambut, pakaian, aksesori, sepatu, dan gitar." },
  { key: "stage", label: "IMAGE 2 — Master Panggung", detail: "Patokan lokasi: bentuk panggung, papan nama PASAR KERSANA, mikrofon, properti, dan penonton." },
  { key: "combined", label: "IMAGE 3 — Master Gabungan Penyanyi + Panggung", detail: "Patokan komposisi akhir: posisi penyanyi di panggung, skala, jarak, sudut, dan framing kamera." }
];

export default function CafeSessionMasterReferences({ userId }) {
  const storageKey = "gv-cafe-master-references-v1-" + userId;
  const [refs, setRefs] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [stageCandidates, setStageCandidates] = useState([]);

  useEffect(() => {
    let active = true;
    async function loadReferences() {
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch { stored = {}; }
      const refreshed = { ...stored };
      const { data: stageFiles } = await supabase.storage.from(BUCKET).list(userId + "/master-references", { limit: 50, sortBy: { column: "updated_at", order: "desc" } });
      const candidates = [];
      for (const file of stageFiles || []) {
        if (!/^stage\\.(jpe?g|png|webp)$/i.test(file.name)) continue;
        const path = userId + "/master-references/" + file.name;
        const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(path, 604800);
        if (signed?.signedUrl) candidates.push({ path, name: file.name, url: signed.signedUrl, updatedAt: file.updated_at || file.created_at || "" });
      }
      if (active) setStageCandidates(candidates);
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

  async function selectExistingStage(candidate) {
    setBusy("stage");
    setError("");
    try {
      const selected = { url: candidate.url + (candidate.url.includes("?") ? "&" : "?") + "v=" + Date.now(), name: candidate.name, path: candidate.path };
      setRefs(current => ({ ...current, stage: selected }));
      window.dispatchEvent(new CustomEvent("gv-cafe-master-references-updated"));
      setMessage("Master Panggung menggunakan file tersimpan: " + candidate.name);
    } catch (selectionError) {
      setError("Gagal memilih Master Panggung: " + (selectionError?.message || "Kesalahan tidak diketahui."));
    } finally {
      setBusy("");
    }
  }

  async function uploadReference(item, file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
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
      const freshUrl = data.signedUrl + (data.signedUrl.includes("?") ? "&" : "?") + "v=" + Date.now();
      setRefs(current => ({ ...current, [item.key]: { url: freshUrl, name: file.name, path } }));
      window.dispatchEvent(new CustomEvent("gv-cafe-master-references-updated"));
      setMessage(item.label + " berhasil disimpan dan preview memakai gambar yang baru diunggah.");
    } catch (uploadError) {
      setError("Gagal menyimpan " + item.label + ": " + (uploadError?.message || "Kesalahan tidak diketahui."));
      setMessage("");
    } finally {
      setBusy("");
    }
  }

  return <section style={{ margin: "22px 0", padding: "18px", border: "1px solid var(--border, rgba(127,127,127,.22))", borderRadius: "14px", background: "var(--panel, rgba(127,127,127,.045))" }}>
    <div style={{ marginBottom: 14 }}>
      <div className="eyebrow">MASTER VISUAL PANGGUNG SESSION</div>
      <h3 style={{ margin: "5px 0" }}>Tiga referensi tetap</h3>
      <p className="cafe-storage-note" style={{ margin: 0 }}>Simpan tiga gambar master. Gunakan ketiganya dalam urutan yang sama pada setiap klip Flow.</p>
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
          {item.key === "stage" && stageCandidates.length > 0 && <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border, rgba(127,127,127,.2))" }}>
            <strong style={{ display: "block", fontSize: 12, marginBottom: 8 }}>Pilih dari gambar Master Panggung yang sudah tersimpan</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
              {stageCandidates.map(candidate => <div key={candidate.path} style={{ minWidth: 0 }}>
                <img src={candidate.url} alt={candidate.name} style={{ width: "100%", height: 105, objectFit: "contain", borderRadius: 7, background: "#171717" }} />
                <small style={{ display: "block", overflowWrap: "anywhere", margin: "4px 0" }}>{candidate.name}</small>
                <button type="button" disabled={Boolean(busy)} onClick={() => selectExistingStage(candidate)} style={{ width: "100%", padding: "7px 8px", fontSize: 11 }}>Gunakan gambar ini</button>
              </div>)}
            </div>
          </div>}
        </div>;
      })}
    </div>
    {message && <p className="music-message success" role="status">{message}</p>}
    {error && <p className="music-message error" role="alert">{error}</p>}
    <div className="bottom-note" style={{ marginTop: 14 }}>
      <div className="note-icon">!</div>
      <div><strong>Catatan penggunaan di Google Flow</strong><p>Gambar master tersimpan dan bisa dibuka dari sini. Pada setiap klip, lampirkan berurutan: IMAGE 1 Penyanyi, IMAGE 2 Panggung, IMAGE 3 Gabungan. GETARAN belum memiliki koneksi resmi untuk mengirim lampiran langsung ke sesi Flow.</p></div>
    </div>
  </section>;
}
