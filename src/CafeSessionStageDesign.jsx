import React, { useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

const THEMES = {
  "Panggung kafe": { sky:"#342a27", wall:"#594039", floor:"#201a19", accent:"#e9a65a", label:"CAFE SESSION" },
  "Panggung trotoar": { sky:"#253747", wall:"#52616a", floor:"#30383b", accent:"#f4c56b", label:"STREET SESSION" },
  "Panggung hajatan": { sky:"#4b2544", wall:"#8b456f", floor:"#392238", accent:"#f6d77a", label:"HAJATAN SESSION" },
  "Panggung aula": { sky:"#26334a", wall:"#4b5870", floor:"#252b36", accent:"#e8c58a", label:"HALL SESSION" },
  "Panggung taman": { sky:"#24483d", wall:"#3f7657", floor:"#263e31", accent:"#f1d18a", label:"GARDEN SESSION" },
  "Panggung konser": { sky:"#171b39", wall:"#34345e", floor:"#191a2b", accent:"#8ed7ff", label:"LIVE CONCERT" }
};

function sceneSvg(location) {
  const t = THEMES[location] || THEMES["Panggung kafe"];
  let backdrop = "";
  if (location === "Panggung kafe") backdrop = `
    <rect x="75" y="70" width="1050" height="365" rx="18" fill="#302725" stroke="#a47753" stroke-width="8"/>
    <path d="M90 90H1110V420H90Z" fill="url(#wall)"/>
    <g fill="#f8d9a0" opacity=".75"><rect x="125" y="125" width="190" height="220" rx="8"/><rect x="885" y="125" width="190" height="220" rx="8"/></g>
    <g stroke="#47342c" stroke-width="12"><path d="M220 125V345M125 235H315M980 125V345M885 235H1075"/></g>
    <g fill="#f5d18d"><circle cx="390" cy="150" r="9"/><circle cx="810" cy="150" r="9"/></g>
    <path d="M360 95Q600 35 840 95" fill="none" stroke="#d8a36a" stroke-width="5"/>
  `;
  else if (location === "Panggung trotoar") backdrop = `
    <rect x="60" y="75" width="1080" height="355" fill="#34444d"/>
    <rect x="90" y="110" width="260" height="270" fill="#60717a"/><rect x="850" y="110" width="260" height="270" fill="#60717a"/>
    <g fill="#f4d58c"><rect x="120" y="145" width="200" height="95"/><rect x="880" y="145" width="200" height="95"/></g>
    <path d="M0 385H1200" stroke="#c7c4b8" stroke-width="12"/><path d="M60 410H1140" stroke="#e5dfc9" stroke-width="5" stroke-dasharray="28 22"/>
    <g fill="#1c2927"><circle cx="70" cy="130" r="65"/><circle cx="1130" cy="125" r="70"/></g>
  `;
  else if (location === "Panggung hajatan") backdrop = `
    <path d="M65 390V125L600 40L1135 125V390Z" fill="#8c456c" stroke="#f0c66d" stroke-width="10"/>
    <path d="M90 125L600 55L1110 125" fill="none" stroke="#f8d98a" stroke-width="18"/>
    <path d="M100 135Q250 260 400 135Q600 275 800 135Q950 260 1100 135" fill="none" stroke="#f3b7d4" stroke-width="24"/>
    <g fill="#ffe4a0"><circle cx="175" cy="180" r="18"/><circle cx="1025" cy="180" r="18"/><circle cx="600" cy="110" r="22"/></g>
  `;
  else if (location === "Panggung aula") backdrop = `
    <rect x="70" y="65" width="1060" height="370" rx="8" fill="#36445a"/>
    <path d="M90 65H280V435H90ZM920 65H1110V435H920Z" fill="#7a344f"/>
    <path d="M280 65Q350 160 280 435M920 65Q850 160 920 435" fill="none" stroke="#c18a9b" stroke-width="12"/>
    <rect x="330" y="105" width="540" height="240" fill="#59677c" stroke="#c4a879" stroke-width="8"/>
    <g stroke="#c4a879" stroke-width="5"><path d="M360 145H840M360 205H840M360 265H840"/></g>
  `;
  else if (location === "Panggung taman") backdrop = `
    <rect x="0" y="300" width="1200" height="180" fill="#345a3f"/>
    <g fill="#1c5139"><circle cx="130" cy="150" r="115"/><circle cx="270" cy="190" r="95"/><circle cx="970" cy="155" r="120"/><circle cx="1090" cy="205" r="100"/></g>
    <g stroke="#694c35" stroke-width="24"><path d="M130 180V410M270 220V410M970 185V410M1090 220V410"/></g>
    <path d="M0 310Q300 245 600 310T1200 300" fill="none" stroke="#8ac27b" stroke-width="12"/>
    <g fill="#f7d995"><circle cx="390" cy="125" r="8"/><circle cx="810" cy="125" r="8"/><circle cx="600" cy="95" r="8"/></g>
  `;
  else backdrop = `
    <rect x="80" y="65" width="1040" height="370" fill="#252747" stroke="#7273a7" stroke-width="8"/>
    <path d="M120 95H1080M160 95V410M1040 95V410" stroke="#8ed7ff" stroke-width="8"/>
    <g stroke="#a5a6d5" stroke-width="12" fill="none"><path d="M130 95L260 25L390 95L520 25L650 95L780 25L910 95L1040 25"/><path d="M130 95V410M1070 95V410"/></g>
    <g fill="#8ed7ff"><circle cx="260" cy="120" r="16"/><circle cx="600" cy="120" r="16"/><circle cx="940" cy="120" r="16"/></g>
    <rect x="380" y="135" width="440" height="160" rx="10" fill="#10152b" stroke="#8ed7ff" stroke-width="5"/>
    <text x="600" y="230" fill="#8ed7ff" font-size="46" font-weight="bold" text-anchor="middle">LIVE MUSIC</text>
  `;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <defs><linearGradient id="wall" x2="0" y2="1"><stop stop-color="${t.wall}"/><stop offset="1" stop-color="${t.sky}"/></linearGradient><linearGradient id="floor" x2="0" y2="1"><stop stop-color="#443c37"/><stop offset="1" stop-color="${t.floor}"/></linearGradient></defs>
    <rect width="1200" height="675" fill="${t.sky}"/>${backdrop}
    <rect x="0" y="430" width="1200" height="245" fill="url(#floor)"/>
    <path d="M175 450L1025 450L1110 565H90Z" fill="#171719" stroke="${t.accent}" stroke-width="8"/>
    <path d="M205 465H995L1045 535H155Z" fill="${t.wall}" opacity=".9"/>
    <g fill="#17191e" stroke="#08090b" stroke-width="5"><rect x="95" y="365" width="78" height="125" rx="8"/><rect x="1027" y="365" width="78" height="125" rx="8"/></g>
    <g stroke="#171717" stroke-width="10" fill="none"><path d="M600 440V260"/><path d="M575 260Q600 235 625 260"/><path d="M600 440L565 475M600 440L635 475"/></g>
    <g fill="${t.accent}"><circle cx="350" cy="440" r="10"/><circle cx="850" cy="440" r="10"/></g>
    <g fill="#111820" opacity=".95"><circle cx="180" cy="590" r="35"/><circle cx="300" cy="605" r="30"/><circle cx="450" cy="610" r="32"/><circle cx="750" cy="610" r="32"/><circle cx="900" cy="605" r="30"/><circle cx="1020" cy="590" r="35"/></g>
    <text x="600" y="625" fill="#fff" font-size="25" font-family="Arial,sans-serif" font-weight="bold" letter-spacing="5" text-anchor="middle">${t.label}</text>
  </svg>`;
}

export default function CafeSessionStageDesign({ scene, userId }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const svg = useMemo(() => sceneSvg(scene.location), [scene.location]);
  async function applyAsMaster() {
    setBusy(true); setError(""); setMessage("Membuat gambar Master Panggung...");
    try {
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const objectUrl = URL.createObjectURL(svgBlob);
      const image = new Image();
      image.src = objectUrl;
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const canvas = document.createElement("canvas");
      canvas.width = 1200; canvas.height = 675;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, 1200, 675);
      URL.revokeObjectURL(objectUrl);
      const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!png) throw new Error("Gambar PNG gagal dibuat.");
      const path = userId + "/master-references/stage.png";
      const { error: uploadError } = await supabase.storage.from("gv-cafe-session-assets").upload(path, png, { upsert: true, contentType: "image/png", cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data, error: signedError } = await supabase.storage.from("gv-cafe-session-assets").createSignedUrl(path, 604800);
      if (signedError || !data?.signedUrl) throw signedError || new Error("URL gambar tidak tersedia.");
      const key = "gv-cafe-master-references-v1-" + userId;
      let refs = {};
      try { refs = JSON.parse(localStorage.getItem(key) || "{}"); } catch {}
      refs.stage = { url: data.signedUrl, name: "Master Panggung - " + scene.location + ".png", path };
      localStorage.setItem(key, JSON.stringify(refs));
      setMessage("Master Panggung berhasil dibuat dan langsung dipasang sebagai Gambar 1 di tab Prompt.");
    } catch (e) { setError("Gagal menerapkan Master Panggung: " + (e?.message || "Kesalahan tidak diketahui.")); setMessage(""); }
    finally { setBusy(false); }
  }
  return <div style={{ margin:"18px 0", padding:16, border:"1px solid var(--border,rgba(127,127,127,.22))", borderRadius:14, background:"var(--panel,rgba(127,127,127,.04))" }}>
    <div style={{ display:"flex", justifyContent:"space-between", gap:12, alignItems:"center", flexWrap:"wrap" }}>
      <div><strong>Pratinjau visual desain panggung</strong><p className="cafe-storage-note" style={{ margin:"5px 0 12px" }}>Pratinjau berubah mengikuti jenis lokasi yang dipilih.</p></div>
      <span className="setup-tag">{scene.location}</span>
    </div>
    <img src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)} alt={"Pratinjau " + scene.location} style={{ display:"block", width:"100%", borderRadius:10, border:"1px solid var(--border,rgba(127,127,127,.2))" }}/>
    <div className="cafe-actions" style={{ marginTop:12 }}><button type="button" disabled={busy} onClick={applyAsMaster}>{busy ? "Membuat Master..." : "Terapkan sebagai Master Panggung (Gambar 1)"}</button></div>
    {message && <p className="music-message success" role="status">{message}</p>}
    {error && <p className="music-message error" role="alert">{error}</p>}
    <small style={{ display:"block", opacity:.72, marginTop:8 }}>Catatan: ini adalah ilustrasi desain panggung 16:9 yang dibuat langsung dari pilihan lokasi, bukan foto realistis hasil generator gambar.</small>
  </div>;
}
