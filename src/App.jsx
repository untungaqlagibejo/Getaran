import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import CafeSessionMasterReferences from "./CafeSessionMasterReferences";
import BuatVideo from "./BuatVideo";
import BuatShort from "./BuatShort";


function cleanYoutubeTitle(value) {
  return String(value || "")
    .replace(/\bshorts?\b/gi, "")
    .replace(/\s*([|–—-])\s*/g, " $1 ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([|–—-])/g, "$1")
    .replace(/([|–—-])\s*([|–—-])/g, "$1")
    .replace(/^\s*[|–—-]+\s*|\s*[|–—-]+\s*$/g, "")
    .trim()
    .slice(0, 100);
}

function googleDrivePreviewUrl(url) {
  const value = String(url || "");
  const match = value.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  return match ? "https://drive.google.com/file/d/" + match[1] + "/preview" : value;
}

function googleDriveVideoUrl(url) {
  const value = String(url || "");
  const match = value.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  return match ? "https://drive.google.com/uc?export=download&id=" + match[1] : value;
}

async function downloadMp4Direct(url, filename) {
  if (!url) throw new Error("Tautan video tidak tersedia.");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Gagal mengunduh video. Silakan coba lagi.");
  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename || "video-getaran.mp4";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 60000);
}

const PLAYLISTS = [
  "LAGU GALAU & PATAH HATI",
  "LAGU CINTA & ROMANTIS",
  "MUSIK AKUSTIK & SANTAI",
  "DANGDUT POP MODERN"
];
const PLAYLIST_DESCRIPTIONS = {
  "LAGU GALAU & PATAH HATI": "Kumpulan lagu tentang patah hati, kehilangan, perpisahan, rindu yang menyakitkan, dan perjalanan untuk bangkit kembali. Temani setiap rasa yang sulit diungkapkan lewat musik.",
  "LAGU CINTA & ROMANTIS": "Kumpulan lagu tentang cinta, kasih sayang, kesetiaan, jatuh hati, dan kisah romantis. Musik untuk menemani momen bersama orang tersayang dan setiap cerita cinta.",
  "MUSIK AKUSTIK & SANTAI": "Pilihan musik akustik dan lagu bernuansa lembut untuk bersantai, menemani waktu luang, bekerja, menikmati pagi atau senja, dan menenangkan pikiran.",
  "DANGDUT POP MODERN": "Kumpulan lagu dangdut pop modern dengan sentuhan koplo, melodi pop yang mudah diingat, dan irama yang enerjik. Cocok untuk menemani suasana ceria dan bergoyang."
};

const categoryLabels = Object.fromEntries(PLAYLISTS.map(name => [name, name]));

function classifyCategory(text) {
  const value = (text || "").toLocaleLowerCase("id-ID");
  const rules = [
    ["LAGU GALAU & PATAH HATI", ["galau", "patah hati", "kehilangan", "ditinggalkan", "perpisahan", "putus", "mantan", "luka", "kecewa", "air mata", "kesepian", "rindu yang menyakitkan", "tak kembali", "berpisah"]],
    ["LAGU CINTA & ROMANTIS", ["cinta", "sayang", "rindu", "kasih", "romantis", "jatuh hati", "kekasih", "pasangan", "setia", "bersamamu", "selamanya", "pelukan", "janji", "bahagia"]],
    ["DANGDUT POP MODERN", ["dangdut", "koplo", "goyang", "kendang", "sayang", "cinta", "rindu", "pesta", "joget", "bergoyang", "gembira", "ceria", "asik", "asyik"]],
    ["MUSIK AKUSTIK & SANTAI", ["akustik", "acoustic", "gitar", "santai", "tenang", "damai", "relaks", "relax", "pagi", "senja", "kopi", "perjalanan", "menenangkan", "chill"]]
  ];
  let winner = "MUSIK AKUSTIK & SANTAI";
  let highest = 0;
  for (const [category, keywords] of rules) {
    const score = keywords.reduce((total, keyword) => total + (value.includes(keyword) ? (keyword.includes(" ") ? 2 : 1) : 0), 0);
    if (score > highest) { winner = category; highest = score; }
  }
  return winner;
}

function youtubeUnicodeBold(value) {
  return String(value || "").replace(/[A-Za-z]/g, character => {
    const code = character.charCodeAt(0);
    return String.fromCodePoint(code >= 65 && code <= 90 ? 0x1D400 + code - 65 : 0x1D41A + code - 97);
  });
}

function buildRuleBasedYoutubeKit(video, sourceText = "") {
  const rawTitle = String(video.title || "Musik Getaran Virtual")
    .replace(/\.(mp4|mov|mkv|webm)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s*[-–—|]+\s*(?:official\s+)?music\s+video\b.*$/i, "")
    .replace(/\s*[-–—|]+\s*(?:potongan|short|clip|cut|trim)(?:\s*\(\d+\))?\s*$/i, "")
    .replace(/[-–—]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const songTitle = cleanYoutubeTitle(rawTitle || "Musik Getaran Virtual");
  // Prompt Flow, storyboard, and production instructions are never publication metadata.
  const context = [songTitle, video.quote_text || "", video.category || ""].join(" ").trim();
  const playlist = PLAYLISTS.includes(video.category) ? video.category : classifyCategory(context);
  const playlistDescription = PLAYLIST_DESCRIPTIONS[playlist] || PLAYLIST_DESCRIPTIONS["MUSIK AKUSTIK & SANTAI"];
  const youtubeTitle = cleanYoutubeTitle("🎵 " + songTitle.replace(/\s*[-–—|:]\s*(?:official music video|potongan|clip|cut|trim).*$/i, "") + " | Official Music Video");
  const description = [
    "🎵 " + youtubeUnicodeBold(songTitle) + "\n" + youtubeUnicodeBold("OFFICIAL MUSIC VIDEO") + " · Getaran Virtual",
    "\n\n🎧 " + youtubeUnicodeBold("TENTANG MUSIK INI") + "\n" + playlistDescription,
    "\n\n❤️ " + youtubeUnicodeBold("DUKUNG GETARAN VIRTUAL") + "\nJika lagu ini menyentuh perasaanmu, bantu kami dengan Like 👍, bagikan 🔁, dan Subscribe 🔔. Tulis bagian favoritmu di kolom komentar!",
    "\n\n━━━━━━━━━━━━━━━━━━\n🎶 " + youtubeUnicodeBold("DENGARKAN · RASAKAN · BAGIKAN") + "\n#GetaranVirtual #MusikIndonesia #OfficialMusicVideo"
  ].join("").trim();
  const words = context.toLocaleLowerCase("id-ID").match(/[a-z0-9]+/g) || [];
  const titleWords = songTitle.toLocaleLowerCase("id-ID").match(/[a-z0-9]+/g) || [];
  const playlistTags = {
    "LAGU GALAU & PATAH HATI": ["lagu galau", "lagu patah hati", "lagu sedih", "musik galau"],
    "LAGU CINTA & ROMANTIS": ["lagu cinta", "lagu romantis", "musik romantis", "lagu kasih sayang"],
    "MUSIK AKUSTIK & SANTAI": ["musik santai", "musik akustik", "lagu santai", "musik indonesia"],
    "DANGDUT POP MODERN": ["dangdut pop", "dangdut modern", "lagu koplo", "musik dangdut"]
  };
  const relatedMusicTags = [
    "getaran virtual", "official music video", "video musik indonesia", "lagu indonesia",
    "musik indonesia terbaru", "lagu terbaru", "music video", "official video",
    "lirik lagu", "lagu populer", "musik populer", "video klip indonesia",
    "indonesian music", "indonesian song", "lagu viral", "musik viral",
    "new music indonesia", "audio resmi", "lagu full"
  ];
  const titlePhrases = [];
  for (let size = Math.min(3, titleWords.length); size >= 2; size -= 1) {
    for (let index = 0; index <= titleWords.length - size; index += 1) {
      titlePhrases.push(titleWords.slice(index, index + size).join(" "));
    }
  }
  const contextPhrases = [];
  const contextWords = [...new Set(words.filter(word => word.length > 3))];
  for (let index = 0; index < contextWords.length - 1; index += 1) {
    contextPhrases.push(contextWords[index] + " " + contextWords[index + 1]);
  }
  const tagCandidates = [...new Set([
    ...titlePhrases,
    ...titleWords.filter(word => word.length > 2),
    ...((playlistTags[playlist]) || []),
    ...contextPhrases,
    ...relatedMusicTags
  ])].filter(tag => tag.length <= 30
    && !tag.split(/\s+/).some(word => ["320", "potongan"].includes(word)));
  const tags = [];
  let tagCharacters = 0;
  for (const tag of tagCandidates) {
    const nextLength = tagCharacters + (tags.length ? 2 : 0) + tag.length;
    if (nextLength <= 500) {
      tags.push(tag);
      tagCharacters = nextLength;
    }
  }
  return {
    title: youtubeTitle,
    description,
    tags,
    playlist_name: playlist,
    pinned_comment: "❤️ Terima kasih sudah mendengarkan karya Getaran Virtual!\n\n🎶 Bagian mana yang paling berkesan buat kamu? Ceritakan di kolom komentar, ya.\n\n👍 Like · 🔁 Bagikan · 🔔 Subscribe\nDukunganmu berarti untuk perjalanan musik kami!"
  };
}

const navigation = [
  { label: "Buat Video", icon: "🎬" },
  { label: "Buat Short", icon: "▯" },
  { label: "Video Jadi", icon: "▰" },
  { label: "Short Jadi", icon: "▯" },
  { label: "Pengaturan", icon: "⚙" },
];


function ReuploadAudioEditor() {
  const [file, setFile] = useState(null);
  const [audioBuffer, setAudioBuffer] = useState(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [startText, setStartText] = useState("00:00");
  const [endText, setEndText] = useState("00:00");
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [outputUrl, setOutputUrl] = useState("");
  const [outputName, setOutputName] = useState("");
  const [musicUpload, setMusicUpload] = useState(null);
  const [portraitUpload, setPortraitUpload] = useState(null);
  const [bodyUpload, setBodyUpload] = useState(null);
  const [portraitPreview, setPortraitPreview] = useState("");
  const [bodyPreview, setBodyPreview] = useState("");
  const [sceneTitle, setSceneTitle] = useState("");
  const [musicDuration, setMusicDuration] = useState(0);
  const [sceneLyrics, setSceneLyrics] = useState("");
  const [sceneEnvironment, setSceneEnvironment] = useState("");
  const [sceneStyle, setSceneStyle] = useState("cinematic realistic");
  const [scenePrompts, setScenePrompts] = useState([]);
  const [sceneBusy, setSceneBusy] = useState(false);
  const [sceneNotice, setSceneNotice] = useState("");
  const [sceneError, setSceneError] = useState("");

  useEffect(() => {
    if (!musicUpload) { setMusicDuration(0); setSceneTitle(""); return; }
    const baseName = musicUpload.name.replace(/\.[^.]+$/, "").replace(/-potongan$/i, "").trim();
    setSceneTitle(baseName);
    const url = URL.createObjectURL(musicUpload);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.src = url;
    audio.onloadedmetadata = () => { setMusicDuration(Number.isFinite(audio.duration) ? audio.duration : 0); URL.revokeObjectURL(url); };
    audio.onerror = () => { setMusicDuration(0); URL.revokeObjectURL(url); };
    return () => { audio.onloadedmetadata = null; audio.onerror = null; URL.revokeObjectURL(url); };
  }, [musicUpload]);

  const formatSceneDuration = value => {
    const seconds = Math.max(0, Math.floor(value || 0));
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0") + " (" + seconds + " detik)";
  };

  function makeSceneEnvironment(sourceText) {
    const t = String(sourceText || "").toLocaleLowerCase("id-ID");
    const rules = [
      [/pergi|berpisah|kehilangan|ditinggal|air mata|menangis|luka|patah hati|kenangan/, "MAIN LOCATION: A quiet seaside promenade at dusk. Keep the ocean in the far background, a stone walkway in the foreground, one wooden bench on the left, and a single street lamp on the right. Keep the same layout and objects in every clip. Muted emotional evening light."],
      [/pantai|laut|ombak|samudra|nelayan|pelabuhan|kapal|perahu|pasir/, "MAIN LOCATION: A quiet Indonesian beach at sunset. The sea stays in the background, open sand fills the foreground, one palm tree and a wooden bench remain on the left, and a small fishing boat stays far to the right. Keep the same layout and objects in every clip. Soft sunset light."],
      [/desa|kampung|sawah|padi|ladang|rumah|pulang|kampung halaman|pedesaan/, "MAIN LOCATION: A small village road in Java in the late afternoon. Simple houses stay far in the background, rice fields remain on the right, and one large tree with a wooden bench stays on the left. Keep the same layout in every clip. Natural afternoon light."],
      [/gunung|bukit|pendaki|puncak|lembah|kabut|hutan|rimba/, "MAIN LOCATION: A mountain viewpoint in the early morning. Keep a wooden shelter on the left, a low stone wall in the foreground, layered green mountains in the background, and light morning mist. Keep all objects and positions unchanged in every clip."],
      [/kereta|stasiun|peron|rel|perjalanan jauh|tiket/, "MAIN LOCATION: A quiet train station platform in the evening. Keep the same wooden bench on the left, a clock above the platform, railway tracks on the right, and warm platform lights. No readable signs or text. Keep the layout unchanged in every clip."],
      [/pasar|dagangan|pedagang|warung|kota tua|jalanan|jalanan kota/, "MAIN LOCATION: A small traditional Indonesian market street in the morning. Keep the same wooden fruit stall on the left, a blue bicycle beside it, simple shop fronts in the background, and a narrow paved lane. Keep all objects in the same positions in every clip."],
      [/sungai|jembatan|tepian|air mengalir|danau/, "MAIN LOCATION: A peaceful riverside walkway at golden hour. Keep the river on the right, a stone path in the foreground, two large trees on the left, and a small wooden bridge in the background. Keep the same layout in every clip."],
      [/hujan|gerimis|malam|lampu kota|sendiri di kota|jalanan malam/, "MAIN LOCATION: A quiet old-town street after light rain in the evening. Keep the same row of simple buildings in the background, one street lamp on the left, a small café entrance on the right, and wet stone pavement. Keep the layout and objects unchanged in every clip."],
      [/kantor|kerja|pekerjaan|gedung|perkotaan|kota|jalanan|aspal/, "MAIN LOCATION: A quiet pedestrian street in an Indonesian city at sunset. The walkway runs from foreground to background. Keep one shade tree and a metal bench on the left, one black street lamp on the right, and city buildings far in the background. Keep the same layout and objects in every clip. Warm sunset light."],
      [/cinta|sayang|rindu|kangen|kekasih|berdua|bersama|romantis|pelukan|janji/, "MAIN LOCATION: A peaceful garden courtyard beside a small traditional Indonesian house at golden hour. Keep one flowering tree and a wooden bench on the left, a stone path through the center, and the house veranda in the background. Keep the same layout and objects in every clip. Warm romantic natural light."],
      [/mimpi|berjuang|perjuangan|harapan|bangkit|masa depan|berhasil|sukses/, "MAIN LOCATION: A hilltop viewpoint overlooking an Indonesian city at sunrise. Keep a simple paved path in the foreground, one wooden bench on the left, and the city skyline in the distance. Keep the same layout and objects in every clip. Hopeful early morning light."]
    ];
    for (const [pattern, location] of rules) if (pattern.test(t)) return location;
    return "MAIN LOCATION: A quiet Indonesian city park at golden hour. Keep one large shade tree and a wooden bench on the left, a paved walking path through the center, and a small lake in the background. Keep the same layout and objects in every clip. Soft natural light.";
  }
  function makeSceneVisualStory(lyrics) {
    const t = lyrics.toLowerCase();
    if (/pergi|berpisah|kehilangan|ditinggal|air mata|menangis|luka|patah hati/.test(t)) return "VISUAL STORY: One character is dealing with a breakup. Show meaningful memories through simple actions and places. The character moves through sadness and slowly accepts what happened. Show feelings through natural facial expressions and body language. No dialogue.";
    if (/rindu|kangen|menunggu|menanti|kenangan|teringat|kembali/.test(t)) return "VISUAL STORY: One character misses someone who is far away. Show the passing of time, small daily routines that bring back memories, waiting, and finally acceptance. Use clear actions and natural expressions. No dialogue.";
    if (/cinta|sayang|kasih|bersama|bahagia|kekasih/.test(t)) return "VISUAL STORY: Two characters share warm and simple moments together. Show their connection through natural interaction, small acts of care, and a shared journey. End with an emotional moment. Do not show singing or posing for the camera.";
    if (/mimpi|berjuang|perjuangan|harapan|bangkit|masa depan|berhasil/.test(t)) return "VISUAL STORY: One character faces difficulties but keeps trying. Show moments of doubt, steady effort, and growing hope. The character becomes more confident and takes a clear step forward. Show this through real actions.";
    return "VISUAL STORY: Show one character going through an emotional journey. Begin with a quiet, thoughtful moment, continue through several meaningful events, and end with a clear emotional change. Every clip must show an action or story development, not just a pose.";
  }
  async function createScenePrompts() {
    if (!musicUpload) { setSceneError("Upload Musik terlebih dahulu pada bagian 3."); return; }
    if (!sceneLyrics.trim() && !sceneTitle.trim() && !musicUpload.name.trim()) { setSceneError("Isi judul lagu atau paste lirik sebagai referensi."); return; }
    setSceneBusy(true); setSceneError(""); setSceneNotice("Menyusun adegan visual berdasarkan tema lirik...");
    let objectUrl = "";
    try {
      objectUrl = URL.createObjectURL(musicUpload);
      const audio = new Audio(); audio.preload = "metadata"; audio.src = objectUrl;
      const duration = await new Promise((resolve, reject) => {
        audio.onloadedmetadata = () => resolve(audio.duration);
        audio.onerror = () => reject(new Error("Durasi musik tidak dapat dibaca."));
      });
      URL.revokeObjectURL(objectUrl); objectUrl = "";
      if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi musik tidak valid.");
      const title = (sceneTitle || musicUpload.name.replace(/\.[^.]+$/, "")).trim();
      const lyrics = sceneLyrics.trim() || title;
      const sourceText = title + " " + lyrics;
      const story = makeSceneVisualStory(sourceText);
      const environment = sceneEnvironment.trim() || makeSceneEnvironment(sourceText);
      const count = Math.ceil(duration / 10);
      const actions = ["Wide opening shot: the character enters the location and begins an action related to the story.","Medium side shot: the character performs a small action that shows their feelings.","Smooth tracking shot: the character moves naturally through the same location while continuing the action.","The character pauses, notices an object in the environment, and reacts naturally.","Close-up of the character showing emotion during an important moment. The character does not look at the camera.","Over-the-shoulder shot: the character looks at something connected to the story.","The character uses an object in the location in a meaningful, natural way.","Wide shot showing the character, the setting, and how the situation changes.","Side profile: the character makes a decision or shows a change of emotion through body language.","Closing shot: the character completes the action and moves toward the story ending."];
      const next = Array.from({length:count},(_,i)=>{
        const seconds = Math.min(10,duration-i*10);
        const progress = i/Math.max(1,count-1);
        const beat = progress<.2 ? "OPENING: introduce the character, location, and starting situation." : progress<.75 ? "STORY DEVELOPMENT: continue naturally from the previous clip. Do not repeat the same action." : "ENDING: show an emotional change or story resolution through a clear visual action.";
        const prompt = "CREATE ONE VIDEO CLIP, "+seconds.toFixed(2)+" SECONDS LONG.\nASPECT RATIO: 16:9, horizontal.\nRESOLUTION: 360p.\nVIDEO MODEL: Omni 1.2 Flash.\nVISUAL STYLE: "+sceneStyle+".\n\nMUSIC TITLE: "+title+".\n\nVISUAL STORY SUMMARY: "+story+"\n\nFIXED LOCATION AND BACKGROUND: "+environment+"\n\nBACKGROUND CONTINUITY: Every clip takes place in exactly the same physical location. Do not add, remove, move, or change the main objects. Camera angles may change, but the layout must stay the same.\n\nCHARACTER REFERENCES: Use the uploaded portrait image as the exact reference for the character's face, hair, and identity. Use the full-body image as the reference for body shape, clothes, and overall appearance. Keep the same character in every clip. Attach both reference images to Flow for each clip.\n\nSTORY PROGRESSION: "+beat+"\nACTION IN THIS CLIP: "+actions[i%actions.length]+"\n\nVISUAL STORY ONLY: This is a silent visual illustration for a music track. The character acts in the story but never sings or speaks. No lip-sync, no mouth movement as if talking, and no generated dialogue or sound. No microphone, stage, concert, karaoke, or recording studio. The original music will be added later during video editing.\n\nVISUAL RULES: Show natural acting and realistic body movement. The character must not pose for the camera or look directly into the camera. Eye direction must follow the action. Do not show lyrics, captions, subtitles, signs with readable text, logos, or watermarks.\n\nCONTINUITY: Keep the same character identity, location, time of day, weather, visual style, and color tone across all clips. Use one continuous scene with smooth camera movement and realistic motion.\n\nIMPORTANT: Write and follow all visual instructions in clear, simple English. Do not create any text on screen.";;
        return {number:i+1,seconds,prompt};
      });
      setSceneEnvironment(environment); setScenePrompts(next);
      setSceneNotice("Berhasil membuat "+count+" prompt ilustrasi visual. Lirik tidak disalin ke prompt Flow.");
    } catch(e) { setSceneError(e.message || "Gagal membuat prompt."); setSceneNotice(""); }
    finally { if(objectUrl) URL.revokeObjectURL(objectUrl); setSceneBusy(false); }
  }

  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const objectUrlRef = useRef("");
  const encoderReadyRef = useRef(false);

  const formatTime = value => {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
  };
  const parseTime = value => {
    const parts = String(value || "").trim().split(":");
    if (!parts.length || parts.length > 3 || parts.some(part => !/^\\d+$/.test(part))) return null;
    const numbers = parts.map(Number);
    if (numbers.length === 1) return numbers[0];
    if (numbers.length === 2) return numbers[0] * 60 + numbers[1];
    return numbers[0] * 3600 + numbers[1] * 60 + numbers[2];
  };
  function commitStartText() {
    const parsed = parseTime(startText);
    if (parsed === null) { setStartText(formatTime(start)); return; }
    const next = Math.max(0, Math.min(parsed, Math.max(0, end - 0.1)));
    setStart(next); setStartText(formatTime(next));
  }
  function commitEndText() {
    const parsed = parseTime(endText);
    if (parsed === null) { setEndText(formatTime(end)); return; }
    const next = Math.max(Math.min(duration, parsed), Math.min(duration, start + 0.1));
    setEnd(next); setEndText(formatTime(next));
  }

  useEffect(() => {
    if (window.lamejs) { encoderReadyRef.current = true; return; }
    const existing = document.querySelector('script[data-gv-lamejs="true"]');
    if (existing) {
      existing.addEventListener("load", () => { encoderReadyRef.current = Boolean(window.lamejs); });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js";
    script.async = true;
    script.dataset.gvLamejs = "true";
    script.onload = () => { encoderReadyRef.current = Boolean(window.lamejs); };
    script.onerror = () => setError("Komponen encoder MP3 gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.");
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !audioBuffer) return;
    const ctx = canvas.getContext("2d");
    const width = canvas.width, height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const data = audioBuffer.getChannelData(0);
    const samplesPerBar = Math.max(1, Math.floor(data.length / width));
    const middle = height / 2;
    ctx.fillStyle = "#64748b";
    for (let x = 0; x < width; x++) {
      let peak = 0;
      const from = x * samplesPerBar;
      for (let j = 0; j < samplesPerBar && from + j < data.length; j++) peak = Math.max(peak, Math.abs(data[from + j]));
      const bar = Math.max(2, peak * (height * 0.88));
      ctx.fillRect(x, middle - bar / 2, 1.4, bar);
    }
    const left = Math.round((start / duration) * width);
    const right = Math.round((end / duration) * width);
    ctx.fillStyle = "rgba(37,99,235,0.16)";
    ctx.fillRect(0, 0, left, height);
    ctx.fillRect(right, 0, width - right, height);
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(left, 0); ctx.lineTo(left, height); ctx.moveTo(right, 0); ctx.lineTo(right, height); ctx.stroke();
  }, [audioBuffer, start, end, duration]);

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    if (audioRef.current) audioRef.current.pause();
  }, []);

  async function loadFile(nextFile) {
    setError(""); setStatus(""); setOutputUrl(""); setOutputName("");
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    setFile(null); setAudioBuffer(null); setDuration(0); setStart(0); setEnd(0);
    if (!nextFile) return;
    if (!/\.mp3$/i.test(nextFile.name) && nextFile.type !== "audio/mpeg") {
      setError("Pilih file MP3."); return;
    }
    if (nextFile.size > 100 * 1024 * 1024) {
      setError("Ukuran MP3 maksimal 100 MB."); return;
    }
    try {
      setStatus("Membaca audio...");
      const bytes = await nextFile.arrayBuffer();
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const context = new AudioContextClass();
      const decoded = await context.decodeAudioData(bytes.slice(0));
      await context.close();
      setFile(nextFile); setAudioBuffer(decoded); setDuration(decoded.duration); setEnd(decoded.duration); setStartText("00:00"); setEndText(formatTime(decoded.duration));
      objectUrlRef.current = URL.createObjectURL(nextFile);
      setStatus("MP3 siap dipotong.");
    } catch (e) {
      setError("MP3 tidak dapat dibaca browser. Coba file MP3 lain.");
      setStatus("");
    }
  }

  function playSelection() {
    if (!audioBuffer || !objectUrlRef.current) return;
    const audio = audioRef.current;
    if (playing) { audio.pause(); setPlaying(false); return; }
    audio.currentTime = start;
    audio.play().then(() => setPlaying(true)).catch(() => setError("Audio tidak dapat diputar."));
  }

  async function exportMp3() {
    if (!audioBuffer || !file) return;
    if (end <= start) { setError("Titik akhir harus lebih besar dari titik awal."); return; }
    if (!window.lamejs) { setError("Encoder MP3 masih dimuat. Tunggu sebentar lalu coba lagi."); return; }
    setBusy(true); setError(""); setStatus("Memotong dan membuat file MP3...");
    try {
      const sampleRate = audioBuffer.sampleRate;
      const from = Math.floor(start * sampleRate);
      const to = Math.min(audioBuffer.length, Math.floor(end * sampleRate));
      const left = audioBuffer.getChannelData(0).slice(from, to);
      const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1).slice(from, to) : null;
      const toInt16 = data => {
        const out = new Int16Array(data.length);
        for (let i = 0; i < data.length; i++) {
          const value = Math.max(-1, Math.min(1, data[i]));
          out[i] = value < 0 ? value * 32768 : value * 32767;
        }
        return out;
      };
      const left16 = toInt16(left);
      const right16 = right ? toInt16(right) : null;
      const channels = right16 ? 2 : 1;
      const encoder = new window.lamejs.Mp3Encoder(channels, sampleRate, 192);
      const chunks = [];
      for (let i = 0; i < left16.length; i += 1152) {
        const l = left16.subarray(i, i + 1152);
        const encoded = right16
          ? encoder.encodeBuffer(l, right16.subarray(i, i + 1152))
          : encoder.encodeBuffer(l);
        if (encoded.length) chunks.push(new Uint8Array(encoded));
      }
      const flush = encoder.flush();
      if (flush.length) chunks.push(new Uint8Array(flush));
      const blob = new Blob(chunks, { type: "audio/mpeg" });
      const url = URL.createObjectURL(blob);
      setOutputUrl(url);
      setOutputName((file.name.replace(/\.mp3$/i, "") || "audio") + "-potongan.mp3");
      setStatus("Selesai. MP3 hasil potongan siap diunduh.");
    } catch (e) {
      setError("Gagal membuat MP3: " + (e?.message || "kesalahan tidak diketahui"));
      setStatus("");
    } finally { setBusy(false); }
  }

  return <section className="content">
    <div className="eyebrow">EDITOR AUDIO</div>
    <h1>♫ Potong Lagu</h1>
    <p className="login-intro">Upload MP3, pilih bagian lagu melalui gelombang audio, lalu unduh hasil potongan dalam format MP3.</p>
    <div className="panel" style={{maxWidth:980,marginTop:20}}>
      <h2>1. Upload Musik MP3</h2>
      <input type="file" accept=".mp3,audio/mpeg" onChange={e=>loadFile(e.target.files?.[0] || null)} />
      {file && <p><strong>{file.name}</strong> · {(file.size/1024/1024).toFixed(2)} MB · Durasi {formatTime(duration)}</p>}
      {audioBuffer && <>
        <h2 style={{marginTop:24}}>2. Potong Bagian Musik</h2>
        <div style={{background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:12,padding:12,overflow:"hidden"}}>
          <canvas ref={canvasRef} width="900" height="130" style={{width:"100%",height:130,display:"block"}} />
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:18,marginTop:16}}>
          <label>Awal potongan:
            <div style={{display:"flex",alignItems:"center",gap:8,marginTop:6}}>
              <strong>{formatTime(start)}</strong>
              <input type="text" inputMode="numeric" aria-label="Ketik waktu awal potongan" placeholder="MM:SS" value={startText} onChange={e=>setStartText(e.target.value)} onBlur={commitStartText} onKeyDown={e=>{if(e.key==="Enter"){e.currentTarget.blur();}}} style={{width:92,padding:"7px 9px",border:"1px solid #cbd5e1",borderRadius:7}} />
            </div>
            <input type="range" min="0" max={duration} step="0.1" value={start} onChange={e=>{const v=Number(e.target.value);const next=Math.min(v,Math.max(0,end-0.1));setStart(next);setStartText(formatTime(next));}} style={{width:"100%"}} />
          </label>
          <label>Akhir potongan:
            <div style={{display:"flex",alignItems:"center",gap:8,marginTop:6}}>
              <strong>{formatTime(end)}</strong>
              <input type="text" inputMode="numeric" aria-label="Ketik waktu akhir potongan" placeholder="MM:SS" value={endText} onChange={e=>setEndText(e.target.value)} onBlur={commitEndText} onKeyDown={e=>{if(e.key==="Enter"){e.currentTarget.blur();}}} style={{width:92,padding:"7px 9px",border:"1px solid #cbd5e1",borderRadius:7}} />
            </div>
            <input type="range" min="0" max={duration} step="0.1" value={end} onChange={e=>{const next=Math.max(Number(e.target.value),start+0.1);setEnd(next);setEndText(formatTime(next));}} style={{width:"100%"}} />
          </label>
        </div>
        <p>Durasi hasil: <strong>{formatTime(Math.max(0,end-start))}</strong></p>
        <audio ref={audioRef} src={objectUrlRef.current} onTimeUpdate={e=>{if(e.currentTarget.currentTime>=end){e.currentTarget.pause();setPlaying(false);}}} onEnded={()=>setPlaying(false)} controls style={{width:"100%"}} />
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:14}}>
          <button type="button" className="primary-button" onClick={playSelection}>{playing ? "Jeda" : "Putar Bagian Terpilih"}</button>
          <button type="button" className="primary-button" onClick={exportMp3} disabled={busy}>{busy ? "Memproses..." : "Potong & Buat MP3"}</button>
          {outputUrl && <a className="primary-button" href={outputUrl} download={outputName}>Unduh MP3</a>}
        </div>
      </>}
      {status && <p style={{color:"#166534",marginTop:14}}>{status}</p>}
      {error && <p style={{color:"#b91c1c",marginTop:14}}>{error}</p>}
      <p style={{fontSize:13,color:"#64748b",marginTop:18}}>Pemrosesan dilakukan di browser. File MP3 tidak diunggah atau disimpan ke Supabase.</p>
    </div>

  </section>;
}

function PublicationManager({ userId, initialProjectId = "" }) {
  const [projects, setProjects] = useState([]);
  const [publications, setPublications] = useState([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [publicationType, setPublicationType] = useState("video");
  const [selectedShortParent, setSelectedShortParent] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [playlist, setPlaylist] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("19:00");
  const [youtubeVideoId, setYoutubeVideoId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [metadataGenerating, setMetadataGenerating] = useState(false);
  const [metadataMessage, setMetadataMessage] = useState("");
  const metadataRequestRef = useRef(0);
  const [youtubeConnection, setYoutubeConnection] = useState({ connected: false, channel_title: "" });
  const [youtubeBusy, setYoutubeBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState("");
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [backfillProgress, setBackfillProgress] = useState("");
  const [batchPublishing, setBatchPublishing] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");

  async function loadData() {
    setLoading(true); setError("");
    const [projectResult, storyResult, publicationResult] = await Promise.all([
      supabase.from("gv_video_projects")
        .select("id,title,quote_text,aspect_ratio,status,output_path,thumbnail_asset_id,video_asset_id,category,project_settings,created_at")
        .eq("user_id", userId).in("status", ["ready","completed","published"])
        .order("created_at", { ascending: false }),
      supabase.from("gv_music_story_projects")
        .select("id,title,render_status,render_output_bucket,render_output_path,thumbnail_asset_id,created_at")
        .eq("user_id", userId).eq("render_status", "completed").not("render_output_path", "is", null)
        .order("created_at", { ascending: false }),
      supabase.from("gv_video_publications")
        .select("id,project_id,source_type,music_story_project_id,youtube_title,description,tags,playlist_name,scheduled_at,status,youtube_video_id,error_message,created_at")
        .eq("user_id", userId).order("created_at", { ascending: false })
    ]);
    if (projectResult.error) setError("Gagal memuat video siap publikasi: " + projectResult.error.message);
    else if (storyResult.error) setError("Gagal memuat hasil Music Story: " + storyResult.error.message);
    else {
      const videoRows = (projectResult.data || []).map(project => ({ ...project, source_type: "video" }));
      const storyRows = (storyResult.data || []).map(project => ({
        id: project.id, title: project.title, aspect_ratio: "16:9", status: "ready",
        output_path: project.render_output_path, output_bucket: project.render_output_bucket,
        thumbnail_asset_id: project.thumbnail_asset_id, category: "",
        project_settings: { workflow_type: "music_story" }, source_type: "music_story",
        created_at: project.created_at
      }));
      const projectRows = [...videoRows, ...storyRows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const thumbnailIds = [...new Set(projectRows.map(project => project.thumbnail_asset_id).filter(Boolean))];
      let thumbnailMap = {};
      if (thumbnailIds.length) {
        const { data: assets } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        const signed = await Promise.all((assets || []).map(async asset => {
          const { data } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
          return [asset.id, data?.signedUrl || ""];
        }));
        thumbnailMap = Object.fromEntries(signed);
      }
      setProjects(projectRows.map(project => ({ ...project, thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "" })));
    }
    if (publicationResult.error) setError("Gagal memuat daftar publikasi: " + publicationResult.error.message);
    else setPublications((publicationResult.data || []).map(item => ({
      ...item, source_type: item.source_type || "video",
      project_id: item.project_id || item.music_story_project_id
    })));
    setLoading(false);
  }
  async function loadYoutubeConnection() {
    const { data, error: connectionError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "status" } });
    if (!connectionError && data) setYoutubeConnection({ connected: Boolean(data.connected), channel_title: data.channel_title || "" });
  }
  useEffect(() => {
    if (!initialProjectId || !projects.length || selectedProject) return;
    const project = projects.find(item => item.id === initialProjectId);
    if (!project) return;
    setSelectedProject(project.id);
    if (project.project_settings?.workflow_type === "kata_bijak_short" || String(project.aspect_ratio || "").includes("9:16")) {
      setPublicationType("short");
      setSelectedShortParent(project.project_settings?.parent_project_id || "");
    } else {
      setPublicationType("video");
    }
  }, [initialProjectId, projects, selectedProject]);

  useEffect(() => {
    loadData();
    loadYoutubeConnection();
    const params = new URLSearchParams(window.location.search);
    const youtubeStatus = params.get("youtube");
    if (youtubeStatus === "connected") setMessage("Akun YouTube berhasil dihubungkan: " + (params.get("youtube_message") || "Channel terhubung") + ".");
    if (youtubeStatus === "error") setError("Koneksi YouTube gagal: " + (params.get("youtube_message") || "Silakan coba lagi."));
    if (youtubeStatus) {
      params.delete("youtube"); params.delete("youtube_message");
      const query = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
    }
  }, [userId]);

  const currentProject = projects.find(item => item.id === selectedProject);
  const selectableProjects = projects.filter(project => project.source_type === "music_story" ||
    (project.project_settings?.workflow_type !== "kata_bijak_short" && String(project.aspect_ratio || "").includes("16:9")));
  const selectableShorts = projects.filter(project => {
    const settings = project.project_settings || {};
    const parent = projects.find(item => item.id === selectedShortParent);
    return settings.workflow_type === "kata_bijak_short"
      && settings.parent_project_id === selectedShortParent
      && (!parent?.project_settings?.shorts_batch_id || settings.shorts_batch_id === parent.project_settings.shorts_batch_id);
  }).sort((a, b) => Number(a.project_settings?.short_index || 0) - Number(b.project_settings?.short_index || 0));
  useEffect(() => {
    if (initialProjectId && projects.some(project => project.id === initialProjectId) && selectedProject !== initialProjectId) {
      const initialProject = projects.find(project => project.id === initialProjectId);
      if (initialProject?.project_settings?.workflow_type === "kata_bijak_short") {
        setPublicationType("short");
        setSelectedShortParent(initialProject.project_settings.parent_project_id || "");
      } else setPublicationType("video");
      chooseProject(initialProjectId);
    }
  }, [initialProjectId, projects]);
  async function chooseProject(id) {
    const requestId = ++metadataRequestRef.current;
    setSelectedProject(id);
    setMetadataMessage("");
    const project = projects.find(item => item.id === id);
    if (!project) {
      setMetadataGenerating(false);
      return;
    }
    setTitle("");
    setDescription("");
    setTags("");
    setPlaylist("");
    setMetadataGenerating(true);
    setMetadataMessage("Menyusun instrumen dengan standar yang sama seperti menu Video 16:9...");
    try {
      let sourceText = String(project.quote_text || "");
      if (project.source_type === "music_story") {
        const { data: story, error: storyError } = await supabase.from("gv_music_story_projects")
          .select("title,lyrics_text,story_concept,storyboard_data")
          .eq("id", project.id).eq("user_id", userId).maybeSingle();
        if (storyError) throw new Error("Gagal membaca data Music Story: " + storyError.message);
        if (story) {
          const storyboardText = Array.isArray(story.storyboard_data)
            ? story.storyboard_data.map(scene => [scene?.action, scene?.description, scene?.prompt].filter(Boolean).join(" ")).join(" ")
            : Array.isArray(story.storyboard_data?.scenes)
              ? story.storyboard_data.scenes.map(scene => [scene?.action, scene?.description, scene?.prompt, scene?.lyric].filter(Boolean).join(" ")).join(" ")
              : "";
          sourceText = [story.lyrics_text, story.story_concept, storyboardText].filter(Boolean).join(" ").slice(0, 12000);
        }
      }
      if (requestId !== metadataRequestRef.current) return;
      const data = buildRuleBasedYoutubeKit(project, sourceText);
      setTitle(data.title);
      setDescription(data.description);
      setTags(data.tags.join(", "));
      setPlaylist(data.playlist_name || "");
      setMetadataMessage("Instrumen YouTube berhasil dibuat dengan format yang sama seperti Video 16:9. Periksa atau edit sebelum menyimpan.");
    } catch (metadataError) {
      if (requestId !== metadataRequestRef.current) return;
      setMetadataMessage("Instrumen YouTube gagal dibuat: " + (metadataError instanceof Error ? metadataError.message : "Kesalahan tidak diketahui") + ".");
    } finally {
      if (requestId === metadataRequestRef.current) setMetadataGenerating(false);
    }
  }
  function resetForm() {
    metadataRequestRef.current += 1;
    setMetadataGenerating(false); setMetadataMessage("");
    setEditingId(""); setSelectedProject(""); setPublicationType("video"); setSelectedShortParent(""); setTitle(""); setDescription("");
    setTags(""); setPlaylist(""); setScheduleDate("");
    setScheduleTime("19:00"); setYoutubeVideoId("");
  }
  async function editPublication(item) {
    const requestId = ++metadataRequestRef.current;
    const publicationProject = projects.find(project => project.id === item.project_id);
    setMetadataGenerating(false); setMetadataMessage("");
    setPublicationType(publicationProject?.project_settings?.workflow_type === "kata_bijak_short" ? "short" : "video");
    setSelectedShortParent(publicationProject?.project_settings?.parent_project_id || "");
    setEditingId(item.id); setSelectedProject(item.project_id); setTitle(cleanYoutubeTitle(item.youtube_title));
    setDescription(item.description || ""); setTags((item.tags || []).join(", "));
    setPlaylist(item.playlist_name || "");
    if (item.scheduled_at) {
      const date = new Date(item.scheduled_at);
      const local = new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString();
      setScheduleDate(local.slice(0,10)); setScheduleTime(local.slice(11,16));
    } else { setScheduleDate(""); setScheduleTime("19:00"); }
    setYoutubeVideoId(item.youtube_video_id || "");
    setMessage(""); setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });

    // Older scheduled items may have been queued before metadata generation was connected.
    // Backfill only missing metadata; never change the scheduled time, status, playlist, or video ID.
    const hasDescription = Boolean(String(item.description || "").trim());
    const existingTags = Array.isArray(item.tags) ? item.tags : [];
    if ((!hasDescription || existingTags.length === 0) && publicationProject) {
      setMetadataGenerating(true);
      setMetadataMessage("Melengkapi deskripsi dan tag otomatis dari data video...");
      const { data, error: metadataError } = await supabase.functions.invoke("generate-publication-metadata", {
        body: { project_id: item.project_id, source_type: item.source_type === "music_story" ? "music_story" : "video" }
      });
      if (requestId !== metadataRequestRef.current) return;
      setMetadataGenerating(false);
      if (metadataError || data?.error || !data?.description || !Array.isArray(data?.tags) || data.tags.length < 5) {
        setMetadataMessage("Metadata otomatis belum berhasil dibuat: " + (data?.error || metadataError?.message || "Hasil metadata belum lengkap") + ". Jadwal tetap aman dan tidak diubah.");
        return;
      }
      const nextDescription = hasDescription ? item.description : String(data.description).trim();
      const nextTags = existingTags.length ? existingTags : data.tags.map(tag => String(tag).trim()).filter(Boolean);
      const { data: updatedPublication, error: updateError } = await supabase.from("gv_video_publications")
        .update({ description: nextDescription, tags: nextTags })
        .eq("id", item.id).eq("user_id", userId)
        .select("id").maybeSingle();
      if (requestId !== metadataRequestRef.current) return;
      if (updateError || !updatedPublication?.id) {
        const saveReason = updateError?.message || "Database tidak mengonfirmasi perubahan pada baris antrean.";
        setMetadataMessage("Deskripsi dan tag berhasil dibuat, tetapi belum terbukti tersimpan: " + saveReason + ". Jadwal tetap aman dan tidak diubah.");
        setDescription(nextDescription); setTags(nextTags.join(", "));
        return;
      }
      setDescription(nextDescription);
      setTags(nextTags.join(", "));
      setMetadataMessage("Deskripsi dan tag berhasil dibuat dan disimpan. Jadwal tayang tetap sama.");
      await loadData();
    }
  }
  async function backfillMissingPublicationMetadata() {
    const pending = publications.filter(item =>
      !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0
    );
    if (!pending.length) {
      setMessage("Semua publikasi sudah memiliki deskripsi dan tag.");
      return;
    }
    setBackfillBusy(true); setError(""); setMessage("");
    let saved = 0;
    const failed = [];
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index];
      setBackfillProgress("Melengkapi metadata " + (index + 1) + " dari " + pending.length + ": " + (item.youtube_title || "Video"));
      try {
        const { data, error: metadataError } = await supabase.functions.invoke("generate-publication-metadata", {
          body: { project_id: item.project_id, source_type: item.source_type === "music_story" ? "music_story" : "video" }
        });
        if (metadataError || data?.error || !data?.description || !Array.isArray(data?.tags) || data.tags.length < 5) {
          throw new Error(data?.error || metadataError?.message || "Hasil metadata belum lengkap");
        }
        const nextDescription = String(item.description || "").trim() ? item.description : String(data.description).trim();
        const nextTags = Array.isArray(item.tags) && item.tags.length
          ? item.tags : data.tags.map(tag => String(tag).trim()).filter(Boolean);
        const { data: updatedPublication, error: updateError } = await supabase.from("gv_video_publications")
          .update({ description: nextDescription, tags: nextTags })
          .eq("id", item.id).eq("user_id", userId)
          .select("id").maybeSingle();
        if (updateError || !updatedPublication?.id) {
          throw new Error(updateError?.message || "Database tidak mengonfirmasi penyimpanan");
        }
        saved += 1;
      } catch (err) {
        failed.push((item.youtube_title || item.id) + ": " + (err instanceof Error ? err.message : "Gagal"));
      }
    }
    setBackfillBusy(false); setBackfillProgress("");
    await loadData();
    setMessage("Pelengkapan metadata selesai: " + saved + " dari " + pending.length + " publikasi berhasil disimpan." +
      (failed.length ? " " + failed.length + " belum berhasil; jadwal tetap tidak berubah." : " Semua deskripsi dan tag sudah tersimpan."));
    if (failed.length) console.warn("Publication metadata backfill failures:", failed);
  }
  async function savePublication(asScheduled) {
    if (!selectedProject) { setError("Pilih video yang akan dipublikasikan."); return; }
    if (!title.trim()) { setError("Judul YouTube wajib diisi."); return; }
    let scheduledAt = null;
    if (asScheduled) {
      if (!scheduleDate || !scheduleTime) { setError("Isi tanggal dan jam publikasi."); return; }
      const parsed = new Date(scheduleDate + "T" + scheduleTime);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) { setError("Jadwal harus berada di waktu mendatang."); return; }
      scheduledAt = parsed.toISOString();
    }
    setSaving(true); setError(""); setMessage("");
    const payload = {
      user_id: userId,
      source_type: currentProject?.source_type === "music_story" ? "music_story" : "video",
      project_id: currentProject?.source_type === "music_story" ? null : selectedProject,
      music_story_project_id: currentProject?.source_type === "music_story" ? selectedProject : null,
      youtube_title: cleanYoutubeTitle(title),
      description, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean),
      playlist_name: playlist || null, scheduled_at: scheduledAt,
      status: asScheduled ? "scheduled" : "draft",
      youtube_video_id: youtubeVideoId.trim() || null, error_message: null
    };
    const result = editingId
      ? await supabase.from("gv_video_publications").update(payload).eq("id", editingId).eq("user_id", userId)
      : await supabase.from("gv_video_publications").insert(payload);
    if (result.error) setError("Gagal menyimpan publikasi: " + result.error.message);
    else { setMessage(asScheduled ? "Rencana tayang tersimpan. Klik Kirim ke YouTube agar video diunggah sekarang dan jadwal tayang dijalankan oleh YouTube." : "Draft publikasi berhasil disimpan."); resetForm(); await loadData(); }
    setSaving(false);
  }
  async function connectYoutube() {
    setYoutubeBusy(true); setError(""); setMessage("");
    const { data, error: connectError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "start" } });
    setYoutubeBusy(false);
    if (connectError || !data?.authorization_url) {
      setError("Gagal memulai koneksi Google: " + (data?.error || connectError?.message || "Konfigurasi OAuth belum lengkap."));
      return;
    }
    window.location.assign(data.authorization_url);
  }
  async function disconnectYoutube() {
    if (!window.confirm("Putuskan koneksi akun YouTube dari GETARAN VIRTUAL?")) return;
    setYoutubeBusy(true);
    const { error: disconnectError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "disconnect" } });
    setYoutubeBusy(false);
    if (disconnectError) setError("Gagal memutus koneksi: " + disconnectError.message);
    else { setYoutubeConnection({ connected: false, channel_title: "" }); setMessage("Koneksi YouTube berhasil diputus."); }
  }
  async function publishToYoutube(item, skipConfirmation = false) {
    if (!youtubeConnection.connected) { setError("Hubungkan akun YouTube terlebih dahulu."); return false; }
    const plannedAt = item.scheduled_at ? new Date(item.scheduled_at) : null;
    const hasFutureSchedule = Boolean(plannedAt && plannedAt.getTime() > Date.now());
    const scheduleText = hasFutureSchedule ? " Video akan diunggah SEKARANG sebagai privat dan dijadwalkan YouTube untuk tayang " + plannedAt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) + "." : " Video akan langsung dipublikasikan ke channel.";
    if (!skipConfirmation && !window.confirm("Kirim video ini sekarang ke channel YouTube " + youtubeConnection.channel_title + "?" + scheduleText)) return false;
    setUploadingId(item.id); setError(""); setMessage("");
    try {
      const { data: prepared, error: prepareError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "prepare", publication_id: item.id }
      });
      if (prepareError) {
        let detail = prepareError.message || "Permintaan persiapan upload gagal.";
        const response = prepareError.context;
        if (response && typeof response.clone === "function") {
          const payload = await response.clone().json().catch(() => null);
          if (payload?.error) detail = String(payload.error);
        }
        throw new Error("Gagal menyiapkan upload YouTube: " + detail);
      }
      if (!prepared?.job_id) throw new Error(prepared?.error || "Railway tidak mengembalikan ID pekerjaan upload.");
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) throw new Error("Sesi login GETARAN sudah berakhir. Silakan login ulang.");
      const workerUrl = "https://youtube-upload-worker-production.up.railway.app";
      let uploadResult = null;
      for (let attempt = 0; attempt < 1200; attempt++) {
        const statusResponse = await fetch(workerUrl + "/status/" + encodeURIComponent(prepared.job_id), {
          headers: { "Authorization": "Bearer " + accessToken }
        });
        const statusData = await statusResponse.json().catch(() => ({}));
        if (!statusResponse.ok) throw new Error(statusData.detail || "Gagal membaca status upload dari Railway.");
        if (statusData.status === "completed" && statusData.youtube_video_id) {
          uploadResult = { id: statusData.youtube_video_id };
          break;
        }
        if (statusData.status === "failed") throw new Error(statusData.error || "Upload video ke YouTube gagal.");
        if (attempt === 1199) throw new Error("Upload masih berjalan setelah batas waktu tunggu. Periksa status sebelum mencoba ulang.");
        await new Promise(resolve => window.setTimeout(resolve, 3000));
      }
      if (!uploadResult?.id) throw new Error("Railway belum menyelesaikan upload YouTube.");
      const { data: completed, error: completeError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "complete", publication_id: item.id, youtube_video_id: uploadResult.id }
      });
      if (completeError || !completed?.success) throw new Error(completed?.error || completeError?.message || "Video terunggah, tetapi status publikasi gagal diperbarui.");
      let thumbnailMessage = "";
      try {
        for (let attempt = 0; attempt < 60; attempt++) {
          const { data: thumbnailResult, error: thumbnailError } = await supabase.functions.invoke("youtube-upload", {
            body: { action: "set_thumbnail", publication_id: item.id, youtube_video_id: uploadResult.id }
          });
          if (thumbnailError) throw thumbnailError;
          if (thumbnailResult?.status === "set" || thumbnailResult?.status === "skipped" || thumbnailResult?.status === "failed") {
            thumbnailMessage = thumbnailResult.message || "";
            break;
          }
          if (thumbnailResult?.status !== "pending") {
            thumbnailMessage = thumbnailResult?.message || "Status thumbnail belum dapat dipastikan.";
            break;
          }
          if (attempt === 59) thumbnailMessage = "Video sudah terkirim, tetapi YouTube masih memprosesnya. Thumbnail belum dipastikan terpasang; coba lagi setelah beberapa menit.";
          await new Promise(resolve => window.setTimeout(resolve, 10000));
        }
      } catch (thumbnailError) {
        thumbnailMessage = "Video berhasil terkirim, tetapi pemasangan thumbnail gagal: " + (thumbnailError?.message || "silakan coba lagi.");
      }
      setMessage([completed.warning, thumbnailMessage, "Video berhasil dikirim ke channel YouTube " + youtubeConnection.channel_title + "."].filter(Boolean).join(" "));
      await loadData();
      return true;
    } catch (uploadError) {
      await supabase.functions.invoke("youtube-upload", {
        body: { action: "failed", publication_id: item.id, error_message: uploadError instanceof Error ? uploadError.message : "Upload gagal." }
      });
      setError(uploadError instanceof Error ? uploadError.message : "Upload YouTube gagal.");
      await loadData();
      return false;
    } finally {
      setUploadingId("");
    }
  }
  async function publishAllToYoutube() {
    if (!youtubeConnection.connected) { setError("Hubungkan akun YouTube terlebih dahulu."); return; }
    const queue = publications.filter(item =>
      item.status !== "published" &&
      !(item.status === "scheduled" && item.youtube_video_id) &&
      item.status !== "uploading"
    );
    if (!queue.length) { setMessage("Tidak ada publikasi yang menunggu dikirim ke YouTube."); return; }
    if (!window.confirm("Kirim " + queue.length + " video ke channel YouTube " + youtubeConnection.channel_title + "? Proses berjalan SATU PER SATU. Video yang sudah berhasil tidak akan dikirim ulang. Jika satu gagal, proses lanjut ke video berikutnya.")) return;
    setBatchPublishing(true); setBatchProgress(""); setError(""); setMessage("");
    let succeeded = 0;
    const failed = [];
    try {
      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index];
        setBatchProgress("Mengirim " + (index + 1) + " dari " + queue.length + ": " + (item.youtube_title || projectLabel(item.project_id)));
        const ok = await publishToYoutube(item, true);
        if (ok) succeeded += 1;
        else failed.push(item.youtube_title || projectLabel(item.project_id));
      }
      setMessage("Antrean selesai: " + succeeded + " dari " + queue.length + " video berhasil dikirim." +
        (failed.length ? " Gagal: " + failed.join("; ") + "." : " Semua video berhasil."));
      setBatchProgress("");
      await loadData();
    } finally {
      setBatchPublishing(false);
      setUploadingId("");
    }
  }
  async function deletePublication(item) {
    if (!window.confirm("Hapus draft/jadwal publikasi ini?")) return;
    const { error: deleteError } = await supabase.from("gv_video_publications").delete().eq("id", item.id).eq("user_id", userId);
    if (deleteError) setError("Gagal menghapus publikasi: " + deleteError.message);
    else { setMessage("Data publikasi dihapus."); if (editingId === item.id) resetForm(); await loadData(); }
  }
  const statusLabel = { draft:"Draft", scheduled:"Rencana Tayang", uploading:"Sedang diunggah", published:"Terunggah", failed:"Gagal" };
  const projectLabel = id => projects.find(project => project.id === id)?.title || "Video tidak ditemukan";
  return <section className="content publication-content">
    <div className="publication-heading"><div><div className="eyebrow">YOUTUBE STUDIO WORKSPACE</div><h1>Publikasi <em>YouTube.</em></h1><p>Siapkan metadata, thumbnail, dan rencana waktu tayang video.</p></div><span className="publication-connection">{youtubeConnection.connected ? "YOUTUBE TERHUBUNG" : "BELUM TERHUBUNG"}</span></div>
    <div className="publication-notice"><strong>{youtubeConnection.connected ? "YouTube terhubung" : "Hubungkan YouTube"}</strong><span>{youtubeConnection.connected ? "Channel aktif: " + youtubeConnection.channel_title + ". Tombol Publikasikan akan mengunggah video sebagai publik." : "Hubungkan akun Google pemilik channel GETARAN VIRTUAL untuk mengaktifkan publikasi langsung."}</span><div className="publication-youtube-connect"><span className={youtubeConnection.connected ? "youtube-connected" : "youtube-disconnected"}>{youtubeConnection.connected ? "TERHUBUNG" : "BELUM TERHUBUNG"}</span>{youtubeConnection.connected ? <button type="button" className="publication-secondary" disabled={youtubeBusy} onClick={disconnectYoutube}>{youtubeBusy ? "Memproses..." : "Putuskan koneksi"}</button> : <button type="button" className="publication-primary" disabled={youtubeBusy} onClick={connectYoutube}>{youtubeBusy ? "Menghubungkan..." : "Hubungkan akun Google / YouTube"}</button>}</div></div>
    <div className="publication-layout">
      <div className="publication-editor">
        {!editingId && <div className="publication-type-picker">
          <div className="publication-section-title"><span>00 / PILIH KONTEN</span><h2>Pilih Video atau Short</h2></div>
          <div className="publication-form-actions">
            <button type="button" className={publicationType === "video" ? "publication-primary" : "publication-secondary"} onClick={() => { setPublicationType("video"); setSelectedProject(""); setSelectedShortParent(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>Pilih video</button>
            <button type="button" className={publicationType === "short" ? "publication-primary" : "publication-secondary"} onClick={() => { setPublicationType("short"); setSelectedProject(""); setSelectedShortParent(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>Pilih Short</button>
          </div>
        </div>}
        <div className="publication-section-title"><span>01 / DETAIL VIDEO</span><h2>{editingId ? "Edit publikasi" : "Buat publikasi baru"}</h2></div>
        {publicationType === "video" ? <>
          <label>Video 16:9 siap publikasi</label>
          <select value={selectedProject} onChange={event=>chooseProject(event.target.value)}>
            <option value="">Pilih video 16:9 dari hasil produksi...</option>
            {selectableProjects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}
          </select>
        </> : <>
          <label>1. Pilih video induk 16:9</label>
          <select value={selectedShortParent} onChange={event=>{ setSelectedShortParent(event.target.value); setSelectedProject(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>
            <option value="">Pilih video 16:9 untuk melihat Shorts...</option>
            {selectableProjects.filter(project => project.source_type !== "music_story").map(project=><option key={project.id} value={project.id}>{project.title}</option>)}
          </select>
          {selectedShortParent && <div className="publication-short-choices">
            <label>2. Pilih Short yang akan di-upload ke YouTube</label>
            {selectableShorts.length ? <div className="publication-short-choice-list">
              {selectableShorts.map(short=><button key={short.id} type="button" className={selectedProject === short.id ? "publication-short-choice selected" : "publication-short-choice"} onClick={()=>chooseProject(short.id)}>
                <span><strong>Short {short.project_settings?.short_index || ""}</strong> — {short.title || short.quote_text || "Short siap publikasi"}</span>
                {selectedProject === short.id && <strong>✓</strong>}
              </button>)}
            </div> : <div className="publication-empty">Belum ada Short siap publikasi untuk video ini.</div>}
          </div>}
        </>}
        {currentProject && <>
          <div className="publication-selected"><strong>{currentProject.title}</strong><span>{currentProject.aspect_ratio} · {currentProject.status}</span><small>{currentProject.thumbnailUrl ? "Thumbnail video" : "Thumbnail belum dipilih pada proyek"}</small></div>
          <div className="publication-thumbnail-preview">
            <div className="publication-thumbnail-heading">Thumbnail</div>
            {currentProject.thumbnailUrl
              ? <img src={currentProject.thumbnailUrl} alt={"Thumbnail " + currentProject.title} style={{ aspectRatio: String(currentProject.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9" }} />
              : <div className="publication-thumbnail-empty" style={{ aspectRatio: String(currentProject.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9" }}>Belum ada thumbnail untuk video ini.</div>}
          </div>
        </>}
        <label htmlFor="publication-title">Judul YouTube</label>
        <input id="publication-title" value={title} maxLength={100} onChange={event=>setTitle(event.target.value)} placeholder={metadataGenerating ? "Sistem sedang membuat judul YouTube..." : "Judul YouTube otomatis muncul setelah video dipilih."} />
        <div className="publication-count">{title.length}/100 karakter</div>
        <label htmlFor="publication-description">Deskripsi</label>
        <textarea id="publication-description" rows="6" value={description} onChange={event=>setDescription(event.target.value)} placeholder={metadataGenerating ? "Sistem sedang menyusun deskripsi..." : "Deskripsi otomatis akan muncul setelah video dipilih."} />
        <label htmlFor="publication-tags">Tag (pisahkan dengan koma)</label>
        <input id="publication-tags" value={tags} onChange={event=>setTags(event.target.value)} placeholder={metadataGenerating ? "Sistem sedang menyusun tag..." : "Tag otomatis akan muncul setelah video dipilih."} />
        {metadataMessage && <div className={"publication-feedback " + (metadataGenerating ? "" : metadataMessage.startsWith("Metadata otomatis gagal") ? "error" : "success")}>{metadataGenerating && <span className="metadata-loading-dot" />} {metadataMessage}</div>}
        <label htmlFor="publication-playlist">Playlist channel</label>
        <select id="publication-playlist" value={playlist} onChange={event=>setPlaylist(event.target.value)}>
          <option value="">Tanpa playlist</option>
          <option>LAGU GALAU & PATAH HATI</option><option>LAGU CINTA & ROMANTIS</option>
          <option>MUSIK AKUSTIK & SANTAI</option><option>DANGDUT POP MODERN</option>
        </select>
        <div className="publication-section-title schedule-title"><span>02 / WAKTU TAYANG</span><h2>Jadwalkan publikasi</h2></div>
        <div className="publication-schedule-fields"><div><label htmlFor="publication-date">Tanggal</label><input id="publication-date" type="date" value={scheduleDate} min={new Date().toLocaleDateString("en-CA")} onChange={event=>setScheduleDate(event.target.value)} /></div><div><label htmlFor="publication-time">Jam</label><input id="publication-time" type="time" value={scheduleTime} onChange={event=>setScheduleTime(event.target.value)} /></div></div>
        <label htmlFor="publication-youtube-id">ID video YouTube (diisi setelah upload)</label>
        <input id="publication-youtube-id" value={youtubeVideoId} onChange={event=>setYoutubeVideoId(event.target.value)} placeholder="Contoh: dQw4w9WgXcQ" />
        {error && <div className="publication-feedback error">{error}</div>}
        {message && <div className="publication-feedback success">{message}</div>}
        <div className="publication-form-actions"><button type="button" className="publication-secondary" onClick={resetForm}>Kosongkan</button><button type="button" disabled={saving} className="publication-secondary" onClick={()=>savePublication(false)}>{saving ? "Menyimpan..." : "Simpan Draft"}</button><button type="button" disabled={saving} className="publication-primary" onClick={()=>savePublication(true)}>{saving ? "Menyimpan..." : "Simpan Jadwal"}</button></div>
      </div>
      <aside className="publication-side">
        <div className="publication-section-title"><span>03 / RINGKASAN</span><h2>Daftar publikasi</h2></div>
         <button type="button" className="publication-primary" style={{width:"100%", marginBottom:10}} disabled={!youtubeConnection.connected || batchPublishing || loading || Boolean(uploadingId)} onClick={publishAllToYoutube}>{batchPublishing ? "Mengirim antrean..." : "↗ KIRIM KE YOUTUBE SEMUA"}</button>
         {batchProgress && <div className="publication-feedback">{batchProgress}</div>}
        <div className="publication-stat-grid"><div><strong>{publications.length}</strong><span>Total</span></div><div><strong>{publications.filter(item=>item.status==="draft").length}</strong><span>Draft</span></div><div><strong>{publications.filter(item=>item.status==="scheduled").length}</strong><span>Jadwal</span></div></div>
        {publications.some(item => !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0) && <div className="publication-feedback"><strong>{publications.filter(item => !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0).length} publikasi belum memiliki deskripsi/tag.</strong><button type="button" className="publication-primary" disabled={backfillBusy || loading} onClick={backfillMissingPublicationMetadata}>{backfillBusy ? "Sedang melengkapi..." : "Lengkapi semua metadata kosong"}</button>{backfillProgress && <small>{backfillProgress}</small>}</div>}
        {message && <div className="publication-feedback success">{message}</div>}
        {loading ? <div className="publication-empty">Memuat data publikasi...</div> : publications.length===0 ? <div className="publication-empty">Belum ada draft atau jadwal. Pilih video untuk mulai menyiapkan publikasi.</div> :
          <div className="publication-list">{publications.map(item=><article className="publication-item" key={item.id}>
            <div className="publication-item-top"><span className={"publication-status "+item.status}>{item.status === "scheduled" && item.youtube_video_id ? "Terjadwal di YouTube" : (statusLabel[item.status] || item.status)}</span><small>{new Date(item.created_at).toLocaleDateString("id-ID")}</small></div>
            <strong>{item.youtube_title || projectLabel(item.project_id)}</strong><span>{projectLabel(item.project_id)}</span>
            {item.status === "failed" && <div className="publication-feedback error" style={{ marginTop: 8, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><strong>Penyebab gagal:</strong> {item.error_message || "Detail penyebab belum tercatat oleh sistem."}</div>}
            {item.scheduled_at && <small>Rencana tayang: {new Date(item.scheduled_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})}</small>}
            {item.youtube_video_id && <a href={"https://www.youtube.com/watch?v="+encodeURIComponent(item.youtube_video_id)} target="_blank" rel="noreferrer">{item.status === "scheduled" ? "Lihat jadwal di YouTube ↗" : "Buka video YouTube ↗"}</a>}
            <div className="publication-item-actions">{item.status !== "published" && !(item.status === "scheduled" && item.youtube_video_id) && <button type="button" className="publication-primary" disabled={!youtubeConnection.connected || Boolean(uploadingId) || batchPublishing} onClick={()=>publishToYoutube(item)}>{uploadingId === item.id ? "Mengunggah..." : "Kirim ke YouTube"}</button>}{item.status === "scheduled" && item.youtube_video_id && <small>Jadwal sudah diserahkan ke YouTube</small>}<button type="button" onClick={()=>editPublication(item)}>Edit</button><button type="button" className="danger" onClick={()=>deletePublication(item)}>Hapus</button></div>
          </article>)}</div>}
      </aside>
    </div>
  </section>;
}


function LoginScreen() {
  const [email, setEmail] = useState("admin@getaran.com");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function handleSubmit(event) {
    event.preventDefault();
    if (!supabase) return setError("Koneksi Supabase belum dikonfigurasi.");
    setBusy(true); setError("");
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) setError(signInError.message === "Invalid login credentials" ? "Email atau password tidak sesuai." : signInError.message);
    setBusy(false);
  }
  return <main className="login-page"><section className="login-card">
    <div className="login-brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
    <div className="login-eyebrow">RUANG KERJA PRIBADI</div><h1>Selamat datang kembali.</h1>
    <p className="login-intro">Masuk untuk melanjutkan workspace Getaran Virtual.</p>
    <form onSubmit={handleSubmit} className="login-form"><label htmlFor="login-email">Email</label>
      <input id="login-email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required />
      <label htmlFor="login-password">Password</label><input id="login-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required />
      {error && <div className="login-error" role="alert">{error}</div>}
      <button className="login-submit" type="submit" disabled={busy}>{busy ? "Memeriksa akun..." : "Masuk ke workspace"}</button>
    </form><div className="login-foot">AKSES TERBATAS · ADMIN GETARAN VIRTUAL</div>
  </section></main>;
}

function MusicLibrary({ userId }) {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");
  const [downloading, setDownloading] = useState("");
  const [playing, setPlaying] = useState("");

  async function loadTracks() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,duration_seconds,created_at")
      .eq("user_id", userId).eq("asset_type", "music").order("created_at", { ascending: false });
    if (queryError) setError("Gagal memuat koleksi: " + queryError.message);
    else setTracks(data || []);
    setLoading(false);
  }
  useEffect(() => { loadTracks(); }, [userId]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih file audio saja (MP3, WAV, M4A, AAC, OGG, atau FLAC)."); return; }
    const tooLarge = allowed.find(file => file.size > 50 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap file maksimal 50 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "audio";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-music").upload(path, file, { contentType: file.type || "audio/mpeg", upsert: false });
      if (storageError) { setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "music", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-music").remove([path]);
        setError("File " + file.name + " tersimpan gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " file musik berhasil ditambahkan.");
    setUploading(false);
    await loadTracks();
  }

  async function deleteTrack(track) {
    if (!window.confirm('Hapus musik "' + track.name + '" dari koleksi?')) return;
    setDeleting(track.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-music").remove([track.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", track.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else setMessage("Musik berhasil dihapus.");
    setDeleting(""); await loadTracks();
  }

  async function togglePreview(track) {
    if (playing === track.id) { const currentAudio = document.getElementById("gv-audio-preview"); if (currentAudio) currentAudio.pause(); setPlaying(""); return; }
    const { data, error: urlError } = await supabase.storage.from("gv-music").createSignedUrl(track.storage_path, 60 * 60);
    if (urlError) { setError("Tidak dapat memutar musik: " + urlError.message); return; }
    setPlaying(track.id);
    const audio = document.getElementById("gv-audio-preview");
    if (audio) { audio.src = data.signedUrl; audio.play().catch(() => setError("Browser tidak dapat memutar file ini.")); }
  }

  async function downloadTrack(track) {
    setError("");
    setDownloading(track.id);
    try {
      const { data, error: urlError } = await supabase.storage.from("gv-music").createSignedUrl(track.storage_path, 60 * 60);
      if (urlError || !data?.signedUrl) throw urlError || new Error("Tautan unduhan tidak tersedia.");
      await downloadMp4Direct(data.signedUrl, track.name || "musik-getaran.mp3");
    } catch (downloadError) {
      setError("Gagal mengunduh musik: " + (downloadError?.message || "Silakan coba lagi."));
    } finally {
      setDownloading("");
    }
  }

  const filtered = tracks.filter(track => track.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = tracks.reduce((sum, track) => sum + (track.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Koleksi <em>Musik.</em></h1><p>Simpan dan kelola musik latar untuk video Getaran Virtual.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Musik"}
        <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH MUSIK</span><strong>{tracks.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>50 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua musik</strong><span>{tracks.length} file tersimpan</span></div><input aria-label="Cari musik" placeholder="Cari nama musik..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi musik...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">♫</div><strong>{tracks.length ? "Musik tidak ditemukan" : "Koleksi musik masih kosong"}</strong><p>{tracks.length ? "Coba kata pencarian lain." : "Unggah file musik pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="track-list">{filtered.map((track,index)=><article className="track-row" key={track.id}>
        <div className="track-number">{String(index+1).padStart(2,"0")}</div><div className="track-art">♫</div>
        <div className="track-info"><strong title={track.name}>{track.name}</strong><span>{formatSize(track.size_bytes || 0)} · {new Date(track.created_at).toLocaleDateString("id-ID")}</span></div>
        <button className="preview-button" type="button" onClick={()=>togglePreview(track)}>{playing===track.id ? "Ⅱ" : "▶"} <span>{playing===track.id ? "Putar" : "Dengar"}</span></button>
        <button className="preview-button" type="button" disabled={downloading===track.id} onClick={()=>downloadTrack(track)}>{downloading===track.id ? "Mengunduh..." : "↓ Unduh"}</button>
        <button className="delete-button" type="button" disabled={deleting===track.id} onClick={()=>deleteTrack(track)}>{deleting===track.id ? "..." : "Hapus"}</button>
      </article>)}</div>}
    <audio id="gv-audio-preview" controls className="audio-preview" onEnded={()=>setPlaying("")} />
    <div className="music-hint">Format audio: MP3, WAV, M4A, AAC, OGG, FLAC · Maksimal 50 MB per file. File disimpan secara privat.</div>
  </section>;
}


function BackgroundLibrary({ userId }) {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");
  const [playing, setPlaying] = useState("");

  async function loadVideos() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,duration_seconds,created_at")
      .eq("user_id", userId).eq("asset_type", "background").order("created_at", { ascending: false });
    if (queryError) setError("Gagal memuat video latar: " + queryError.message);
    else setVideos(data || []);
    setLoading(false);
  }
  useEffect(() => { loadVideos(); }, [userId, resultType]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih video MP4, WEBM, MOV, atau M4V saja."); return; }
    const tooLarge = allowed.find(file => file.size > 500 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap video maksimal 500 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0;
    let failed = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "video";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-backgrounds").upload(path, file, {
        contentType: file.type || "video/mp4", upsert: false
      });
      if (storageError) { failed++; setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "background", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-backgrounds").remove([path]);
        failed++; setError("File " + file.name + " gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " video latar berhasil ditambahkan." + (failed ? " " + failed + " file gagal." : ""));
    setUploading(false);
    await loadVideos();
  }

  async function deleteVideo(video) {
    if (!window.confirm('Hapus video latar "' + video.name + '" dari koleksi?')) return;
    setDeleting(video.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-backgrounds").remove([video.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", video.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else { setMessage("Video latar berhasil dihapus."); if (playing === video.id) setPlaying(""); }
    setDeleting(""); await loadVideos();
  }

  async function togglePreview(video) {
    const player = document.getElementById("gv-background-preview");
    if (playing === video.id) { if (player) player.pause(); setPlaying(""); return; }
    const { data, error: urlError } = await supabase.storage.from("gv-backgrounds").createSignedUrl(video.storage_path, 60 * 60);
    if (urlError) { setError("Tidak dapat membuka pratinjau: " + urlError.message); return; }
    setPlaying(video.id);
    if (player) { player.src = data.signedUrl; player.load(); player.play().catch(() => setError("Browser tidak dapat memutar format video ini.")); }
  }

  const filtered = videos.filter(video => video.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = videos.reduce((sum, video) => sum + (video.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Video <em>Latar.</em></h1><p>Unggah dan kelola video latar untuk produksi Getaran Virtual.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Video"}
        <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH VIDEO</span><strong>{videos.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>500 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua video latar</strong><span>{videos.length} file tersimpan</span></div><input aria-label="Cari video latar" placeholder="Cari nama video..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi video...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">▧</div><strong>{videos.length ? "Video tidak ditemukan" : "Koleksi video latar masih kosong"}</strong><p>{videos.length ? "Coba kata pencarian lain." : "Unggah video latar pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="background-grid">{filtered.map((video,index)=><article className="background-card" key={video.id}>
        <div className="background-preview"><div className="background-index">{String(index+1).padStart(2,"0")}</div><span>VIDEO LATAR</span></div>
        <div className="background-details"><strong title={video.name}>{video.name}</strong><span>{formatSize(video.size_bytes || 0)} · {new Date(video.created_at).toLocaleDateString("id-ID")}</span>
          <div className="background-actions"><button className="preview-button" type="button" onClick={()=>togglePreview(video)}>{playing===video.id ? "Ⅱ Jeda" : "▶ Pratinjau"}</button>
            <button className="delete-button" type="button" disabled={deleting===video.id} onClick={()=>deleteVideo(video)}>{deleting===video.id ? "..." : "Hapus"}</button></div>
        </div>
      </article>)}</div>}
    <video id="gv-background-preview" controls playsInline className="background-player" onEnded={()=>setPlaying("")} />
    <div className="music-hint">Format video: MP4, WEBM, MOV, M4V · Maksimal 500 MB per file. File disimpan secara privat.</div>
  </section>;
}


function ThumbnailLibrary({ userId }) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");

  async function loadImages() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,created_at")
      .eq("user_id", userId).eq("asset_type", "thumbnail").order("created_at", { ascending: false });
    if (queryError) {
      setError("Gagal memuat thumbnail: " + queryError.message);
      setImages([]);
    } else {
      const rows = await Promise.all((data || []).map(async image => {
        const { data: signed, error: signedError } = await supabase.storage.from("gv-thumbnails")
          .createSignedUrl(image.storage_path, 60 * 60);
        return { ...image, previewUrl: signedError ? "" : signed?.signedUrl || "" };
      }));
      setImages(rows);
    }
    setLoading(false);
  }
  useEffect(() => { loadImages(); }, [userId]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => ["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih gambar JPG, JPEG, PNG, atau WEBP saja."); return; }
    const tooLarge = allowed.find(file => file.size > 10 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap thumbnail maksimal 10 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0, failed = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "thumbnail";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-thumbnails").upload(path, file, {
        contentType: file.type || "image/jpeg", upsert: false
      });
      if (storageError) { failed++; setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "thumbnail", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-thumbnails").remove([path]);
        failed++; setError("File " + file.name + " gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " thumbnail berhasil ditambahkan." + (failed ? " " + failed + " file gagal." : ""));
    setUploading(false);
    await loadImages();
  }

  async function deleteImage(image) {
    if (!window.confirm('Hapus thumbnail "' + image.name + '" dari koleksi?')) return;
    setDeleting(image.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-thumbnails").remove([image.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", image.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else setMessage("Thumbnail berhasil dihapus.");
    setDeleting("");
    await loadImages();
  }

  const filtered = images.filter(image => image.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = images.reduce((sum, image) => sum + (image.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Koleksi <em>Thumbnail.</em></h1><p>Unggah dan kelola gambar thumbnail buatanmu sendiri.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Thumbnail"}
        <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH THUMBNAIL</span><strong>{images.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>10 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua thumbnail</strong><span>{images.length} gambar tersimpan</span></div><input aria-label="Cari thumbnail" placeholder="Cari nama thumbnail..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi thumbnail...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">▤</div><strong>{images.length ? "Thumbnail tidak ditemukan" : "Koleksi thumbnail masih kosong"}</strong><p>{images.length ? "Coba kata pencarian lain." : "Unggah thumbnail pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="thumbnail-grid">{filtered.map((image,index)=><article className="thumbnail-card" key={image.id}>
        <div className="thumbnail-image">{image.previewUrl ? <img src={image.previewUrl} alt={image.name} loading="lazy" /> : <span>Pratinjau tidak tersedia</span>}<span className="thumbnail-index">{String(index+1).padStart(2,"0")}</span></div>
        <div className="thumbnail-details"><strong title={image.name}>{image.name}</strong><span>{formatSize(image.size_bytes || 0)} · {new Date(image.created_at).toLocaleDateString("id-ID")}</span>
          <button className="delete-button" type="button" disabled={deleting===image.id} onClick={()=>deleteImage(image)}>{deleting===image.id ? "Menghapus..." : "Hapus thumbnail"}</button></div>
      </article>)}</div>}
    <div className="music-hint">Format gambar: JPG, JPEG, PNG, WEBP · Maksimal 10 MB per file. Thumbnail diunggah manual dan disimpan secara privat.</div>
  </section>;
}


function VideoStudio({ userId, initialProject }) {
  const [title, setTitle] = useState("");
  const [referenceLyrics, setReferenceLyrics] = useState("");
  const [subtitleCorrections, setSubtitleCorrections] = useState("");
  const [typingSpeed, setTypingSpeed] = useState(55);
  const [textSize, setTextSize] = useState(72);
  const [textColor, setTextColor] = useState("cyan");
  const [textPosition, setTextPosition] = useState("center");
  const [ratio, setRatio] = useState("9:16");
  const [musicId, setMusicId] = useState("");
  const [backgroundId, setBackgroundId] = useState("");
  const [thumbnailId, setThumbnailId] = useState("");
  const [assets, setAssets] = useState({ music: [], background: [], thumbnail: [] });
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [previewUrls, setPreviewUrls] = useState({ music: "", background: "", thumbnail: "" });
  const [rendering, setRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderedUrl, setRenderedUrl] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState("");

  async function loadStudio() {
    setLoading(true); setError("");
    const [assetResult, projectResult] = await Promise.all([
      supabase.from("gv_media_assets").select("id,name,asset_type,storage_path").eq("user_id", userId).in("asset_type", ["music","background","thumbnail"]).order("created_at", { ascending: false }),
      supabase.from("gv_video_projects").select("id,title,quote_text,category,aspect_ratio,status,music_asset_id,background_asset_id,thumbnail_asset_id,typing_speed_ms,text_size,text_color,text_position,project_settings,output_bucket,output_path,output_duration_seconds,render_error,created_at").eq("user_id", userId).order("updated_at", { ascending: false })
    ]);
    if (assetResult.error) setError("Gagal memuat aset: " + assetResult.error.message);
    else {
      const rows = assetResult.data || [];
      setAssets({
        music: rows.filter(row => row.asset_type === "music"),
        background: rows.filter(row => row.asset_type === "background"),
        thumbnail: rows.filter(row => row.asset_type === "thumbnail")
      });
    }
    if (projectResult.error) setError("Gagal memuat proyek: " + projectResult.error.message);
    else setProjects(projectResult.data || []);
    setLoading(false);
  }
  useEffect(() => { loadStudio(); }, [userId]);
  useEffect(() => { if (initialProject?.id) openProject(initialProject); }, [initialProject?.id]);

  useEffect(() => {
    let active = true;
    async function loadSelectedPreviews() {
      const selected = [
        ["music", musicId, assets.music, "gv-music"],
        ["background", backgroundId, assets.background, "gv-backgrounds"],
        ["thumbnail", thumbnailId, assets.thumbnail, "gv-thumbnails"]
      ];
      const next = { music: "", background: "", thumbnail: "" };
      await Promise.all(selected.map(async ([type, id, list, bucket]) => {
        const item = list.find(asset => asset.id === id);
        if (!item?.storage_path) return;
        const { data, error: urlError } = await supabase.storage.from(bucket).createSignedUrl(item.storage_path, 60 * 60);
        if (!urlError && data?.signedUrl) next[type] = data.signedUrl;
      }));
      if (active) setPreviewUrls(next);
    }
    loadSelectedPreviews();
    return () => { active = false; };
  }, [musicId, backgroundId, thumbnailId, assets]);

  function openProject(project) {
    setEditingId(project.id);
    setTitle(project.title || "");
    setReferenceLyrics("");
    const savedCorrections = project.project_settings?.subtitle_corrections || {};
    setSubtitleCorrections(Object.entries(savedCorrections).map(([wrong, right]) => `${wrong}=${right}`).join("\n"));
    setTypingSpeed(Number(project.typing_speed_ms || 55));
    setTextSize(Number(project.text_size || 72));
    setTextColor(project.text_color || "cyan");
    setTextPosition(project.text_position || "center");
    setRatio(project.aspect_ratio || "9:16");
    setMusicId(project.music_asset_id || "");
    setBackgroundId(project.background_asset_id || "");
    setThumbnailId(project.thumbnail_asset_id || "");
    setError(""); setMessage("Draft dibuka. Silakan ubah pengaturan lalu simpan perubahan.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetEditor() {
    setEditingId(""); setTitle(""); setReferenceLyrics(""); setSubtitleCorrections(""); setTypingSpeed(55); setTextSize(72); setTextColor("cyan"); setTextPosition("center"); setRatio("9:16");
    setMusicId(""); setBackgroundId(""); setThumbnailId("");
    setError(""); setMessage("Form siap untuk proyek baru.");
  }

  async function uploadProductionAsset(type, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const config = {
      music: { bucket: "gv-music", accept: file.type.startsWith("audio/") || /\\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name), max: 50 * 1024 * 1024, label: "musik", idSetter: setMusicId },
      background: { bucket: "gv-backgrounds", accept: file.type.startsWith("video/") || /\\.(mp4|webm|mov|m4v)$/i.test(file.name), max: 500 * 1024 * 1024, label: "video latar", idSetter: setBackgroundId },
      thumbnail: { bucket: "gv-thumbnails", accept: ["image/jpeg","image/png","image/webp"].includes(file.type) || /\\.(jpe?g|png|webp)$/i.test(file.name), max: 10 * 1024 * 1024, label: "thumbnail", idSetter: setThumbnailId }
    }[type];
    if (!config) { setError("Jenis aset tidak dikenal."); return; }
    if (!config.accept) { setError("Format file " + config.label + " tidak didukung."); return; }
    if (file.size > config.max) { setError("Ukuran file " + config.label + " melebihi batas."); return; }
    setError(""); setMessage(""); setUploadingAsset(type);
    let storagePath = "";
    try {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || type;
      storagePath = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from(config.bucket).upload(storagePath, file, {
        contentType: file.type || undefined, upsert: false
      });
      if (storageError) throw new Error(storageError.message || "Penyimpanan menolak file.");
      const { data, error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: type, name: file.name, storage_path: storagePath,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      }).select("id,name,asset_type,storage_path").single();
      if (insertError) {
        await supabase.storage.from(config.bucket).remove([storagePath]);
        storagePath = "";
        throw new Error(insertError.message || "Gagal mencatat aset ke koleksi.");
      }
      setAssets(current => ({ ...current, [type]: [data, ...current[type]] }));
      config.idSetter(data.id);
      setMessage(file.name + " berhasil ditambahkan untuk produksi ini.");
    } catch (uploadError) {
      setError("Gagal mengunggah " + config.label + ": " + (uploadError?.message || "Silakan coba lagi."));
      if (storagePath) {
        await supabase.storage.from(config.bucket).remove([storagePath]).catch(() => {});
      }
    } finally {
      setUploadingAsset("");
    }
  }

  function parseSubtitleCorrections(raw) {
    const corrections = {};
    for (const line of String(raw || "").split(/\r?\n/)) {
      const separator = line.indexOf("=");
      if (separator < 1) continue;
      const wrong = line.slice(0, separator).trim().toLocaleLowerCase("id-ID");
      const right = line.slice(separator + 1).trim();
      if (wrong && right && !/\s/.test(wrong)) corrections[wrong] = right;
    }
    return corrections;
  }

  const category = classifyCategory(title);

  async function createProject(event) {
    event.preventDefault();
    if (editingId) { await renderVideo(); return; }
    setError(""); setMessage(""); setRenderedUrl(""); setRenderProgress(0);
    if (!title.trim()) { setError("Masukkan nama proyek terlebih dahulu."); return; }
    if (!musicId || !backgroundId) { setError("Unggah/pilih musik dan video latar terlebih dahulu."); return; }
    if (uploadingAsset) { setError("Tunggu unggahan aset selesai."); return; }
    setSaving(true);
    let createdProjectId = "";
    try {
      const values = {
        user_id: userId, title: title.trim(), quote_text: "", category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: {
          editor_version: 1,
          canvas_ratio: ratio,
          subtitle_corrections: parseSubtitleCorrections(subtitleCorrections),
          ...(referenceLyrics.trim() ? { subtitle_reference_lyrics: referenceLyrics.trim() } : {})
        },
        status: "queued"
      };
      const { data: project, error: projectError } = await supabase.from("gv_video_projects")
        .insert(values)
        .select("id,title,quote_text,category,aspect_ratio,status,music_asset_id,background_asset_id,thumbnail_asset_id,typing_speed_ms,text_size,text_color,text_position,output_bucket,output_path,output_duration_seconds,render_error,created_at")
        .single();
      if (projectError) throw projectError;
      createdProjectId = project.id;
      setEditingId(project.id);
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({
        project_id: project.id, user_id: userId, status: "queued", progress: 0
      }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: project.id, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        const clearedSettings = { ...values.project_settings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings }).eq("id", project.id).eq("user_id", userId);
        throw new Error(dispatchError.message);
      }
      setProjects(current => [project, ...current]);
      setRendering(true);
      setRenderProgress(1);
      setMessage("Proses pembuatan MP4 dimulai. Tunggu sampai video selesai.");
    } catch (createError) {
      if (createdProjectId && referenceLyrics.trim()) {
        const clearedSettings = {
          editor_version: 1,
          canvas_ratio: ratio,
          subtitle_corrections: parseSubtitleCorrections(subtitleCorrections)
        };
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings })
          .eq("id", createdProjectId).eq("user_id", userId);
      }
      setError(createError?.message || "Gagal memulai pembuatan video.");
    } finally {
      setSaving(false);
    }
  }

  async function renderVideo() {
    if (!editingId) { setError("Simpan draft terlebih dahulu."); return; }
    if (!musicId || !backgroundId) { setError("Pilih musik dan video latar terlebih dahulu."); return; }
    if (!previewUrls.music || !previewUrls.background) { setError("Tunggu sampai pratinjau musik dan video latar siap."); return; }
    setError(""); setMessage(""); setRenderedUrl(""); setRenderProgress(0);
    setSaving(true);
    let pendingProjectSettings = null;
    try {
      const nextProjectSettings = {
        ...(projects.find(project => project.id === editingId)?.project_settings || {}),
        editor_version: 1,
        canvas_ratio: ratio,
        subtitle_corrections: parseSubtitleCorrections(subtitleCorrections)
      };
      if (ratio === "16:9" && Array.isArray(nextProjectSettings.subtitle_words) && nextProjectSettings.subtitle_words.length) {
        nextProjectSettings.subtitle_locked = true;
      }
      if (referenceLyrics.trim()) nextProjectSettings.subtitle_reference_lyrics = referenceLyrics.trim();
      else delete nextProjectSettings.subtitle_reference_lyrics;
      pendingProjectSettings = nextProjectSettings;
      const { error: projectError } = await supabase.from("gv_video_projects").update({
        title: title.trim(), quote_text: "", category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: nextProjectSettings,
        status: "queued", output_path: null, render_error: null, updated_at: new Date().toISOString()
      }).eq("id", editingId).eq("user_id", userId);
      if (projectError) throw projectError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({
        project_id: editingId, user_id: userId, status: "queued", progress: 0
      }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: editingId, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        const clearedSettings = { ...nextProjectSettings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings }).eq("id", editingId).eq("user_id", userId);
        throw new Error(dispatchError.message);
      }
      setRendering(true);
      setRenderProgress(1);
      setProjects(current => current.map(project => project.id === editingId ? {
        ...project, title: title.trim(), quote_text: "", category, aspect_ratio: ratio, status: "queued"
      } : project));
      setMessage("Proses pembuatan MP4 dimulai. Kamu bisa menunggu di halaman ini.");
    } catch (renderError) {
      if (pendingProjectSettings?.subtitle_reference_lyrics) {
        const clearedSettings = { ...pendingProjectSettings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings })
          .eq("id", editingId).eq("user_id", userId);
      }
      setError(renderError?.message || "Gagal memulai proses render.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!rendering || !editingId) return undefined;
    let active = true;
    const poll = async () => {
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .select("status,progress,error_message")
        .eq("project_id", editingId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (jobError) { setError("Gagal memeriksa proses render: " + jobError.message); return; }
      if (job) setRenderProgress(Number(job.progress || 0));
      if (job?.status === "failed") {
        setRendering(false);
        setError(job.error_message || "Render gagal. Silakan coba lagi.");
        await loadStudio();
        return;
      }
      if (job?.status === "completed") {
        const { data: project, error: projectError } = await supabase.from("gv_video_projects")
          .select("output_bucket,output_path,output_duration_seconds,status")
          .eq("id", editingId).eq("user_id", userId).single();
        if (!active) return;
        if (projectError) { setRendering(false); setError(projectError.message); return; }
        if (project.output_bucket && project.output_path) {
          const { data: signed, error: signedError } = await supabase.storage.from(project.output_bucket)
            .createSignedUrl(project.output_path, 60 * 60);
          if (!active) return;
          if (signedError) setError("MP4 selesai, tetapi tautan pemutaran gagal dibuat: " + signedError.message);
          else setRenderedUrl(signed.signedUrl);
        }
        setRendering(false);
        setRenderProgress(100);
        setMessage("Selesai! Video MP4 sudah jadi dan tersimpan.");
        setReferenceLyrics("");
        await loadStudio();
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [rendering, editingId, userId]);

  const assetName = (list,id) => list.find(item => item.id === id)?.name || "Belum dipilih";
  return <section className="content music-content studio-content">
    <div className="music-heading"><div><div className="eyebrow">RUANG PRODUKSI</div><h1>Studio <em>Video.</em></h1><p>Atur video, unggah aset, lalu langsung buat MP4.</p></div></div>
    <div className="studio-layout">
      <form className="studio-form" onSubmit={createProject}>
        <div className="studio-section-title"><span>01 / PENGATURAN VIDEO</span><strong>Siapkan video baru</strong></div>
        <div className="studio-category-hint">Playlist ditentukan otomatis: <strong>{category}</strong></div>
        <label className="studio-label">Nama proyek<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Contoh: Semangat menjalani hari" maxLength={120} required /></label>
        <label className="studio-label">Lirik Lagu (opsional)
          <textarea value={referenceLyrics} onChange={e=>setReferenceLyrics(e.target.value)} placeholder="Tempelkan lirik lagu di sini untuk membantu koreksi subtitle..." rows={7} maxLength={20000} />
          <small>Lirik hanya dipakai sementara sebagai referensi koreksi dan pelengkapan subtitle. Setelah render selesai, lirik dihapus. Kata tambahan dan pengulangan penyanyi tetap mengikuti audio. Subtitle maksimal dua baris; kalimat pendek tetap satu baris.</small>
        </label>
        <label className="studio-label">Koreksi ejaan subtitle lagu (opsional)<textarea value={subtitleCorrections} onChange={e=>setSubtitleCorrections(e.target.value)} placeholder={"Salah=Benar\ncontoh: bahagya=bahagia"} rows={4} /><small>Satu koreksi per baris dengan format kata salah=kata benar. Koreksi diterapkan pada kata hasil deteksi Whisper tanpa mengubah waktu karaoke. Gunakan hanya kata yang memang terdengar di lagu.</small></label>
        <div className="studio-section-title"><span>02 / FORMAT VIDEO</span><strong>Pilih rasio layar</strong></div>
        <div className="ratio-options">
          <button type="button" className={ratio==="9:16" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("9:16")}><span className="ratio-shape vertical-shape" /><strong>9:16</strong><small>Vertikal · Shorts</small></button>
          <button type="button" className={ratio==="16:9" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("16:9")}><span className="ratio-shape horizontal-shape" /><strong>16:9</strong><small>Horizontal · Maks. 60 menit</small></button>
        </div>
        <div className="studio-section-title"><span>03 / TAMPILAN TEKS</span><strong>Atur gaya kata-kata</strong></div>
        <label className="studio-label">Kecepatan efek ketik: {typingSpeed} ms per huruf<input type="range" min="25" max="100" step="5" value={typingSpeed} onChange={e=>setTypingSpeed(Number(e.target.value))}/></label>
        <label className="studio-label">Ukuran teks: {textSize}px<input type="range" min="42" max="96" step="2" value={textSize} onChange={e=>setTextSize(Number(e.target.value))}/></label>
        <div className="style-control-grid">
          <label>Warna teks<select value={textColor} onChange={e=>setTextColor(e.target.value)}><option value="cyan">Biru toska</option><option value="white">Putih</option><option value="gold">Emas</option></select></label>
          <label>Posisi teks<select value={textPosition} onChange={e=>setTextPosition(e.target.value)}><option value="upper">Atas</option><option value="center">Tengah</option><option value="lower">Bawah</option></select></label>
        </div>
        <div className="studio-section-title"><span>04 / TAMBAHKAN ASET</span><strong>Unggah saat akan produksi</strong></div>
        <label className="studio-label">Musik latar<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("music",e)} /><small>{assetName(assets.music,musicId)} · Maks. 50 MB · MP3/WAV/M4A/AAC/OGG/FLAC</small></label>
        <label className="studio-label">Video latar<input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("background",e)} /><small>{assetName(assets.background,backgroundId)} · Maks. 500 MB · MP4/WEBM/MOV/M4V</small></label>
        <label className="studio-label">Thumbnail manual<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("thumbnail",e)} /><small>{assetName(assets.thumbnail,thumbnailId)} · Maks. 10 MB · JPG/PNG/WEBP</small></label>
        {uploadingAsset && <div className="music-message success">Mengunggah {uploadingAsset}...</div>}
        {error && <div className="music-message error">{error}</div>}
        {message && <div className="music-message success">{message}</div>}
        <button className="studio-render-button" type="submit" disabled={saving || rendering || !!uploadingAsset}>▶ BUAT VIDEO MP4</button>
        <div className="studio-render-panel">
          {rendering && <><div className="studio-render-track" role="progressbar" aria-label="Progres pembuatan video" aria-valuemin="0" aria-valuemax="100" aria-valuenow={renderProgress}><span className={renderProgress <= 1 ? "is-indeterminate" : ""} style={renderProgress > 1 ? {width:renderProgress+"%"} : undefined} /></div><small>{renderProgress <= 1 ? "Menyiapkan mesin render..." : renderProgress < 15 ? "Menyiapkan bahan video..." : renderProgress < 90 ? "Merender video..." : "Menyimpan hasil MP4..."}</small></>}
          {renderedUrl && <div className="studio-render-result"><strong>Video MP4 selesai</strong><video src={renderedUrl} controls playsInline /><button className="studio-render-button" type="button" onClick={() => downloadMp4Direct(renderedUrl, projects.find(project => project.id === editingId)?.output_path?.split("/").pop() || (title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".mp4").catch(error => window.alert(error.message))}>Unduh MP4</button></div>}
          <small>{ratio === "16:9" ? "Durasi mengikuti musik, maksimal 60 menit." : "Durasi mengikuti musik (40–60 detik)."} Video latar pendek diulang otomatis hingga musik selesai. Hasil akhir MP4 Full HD.</small>
        </div>
        <p className="studio-footnote">Video akan langsung diproses dan otomatis tersimpan di menu Hasil Video setelah selesai.</p>
      </form>
      <aside className="studio-summary">
        <div className="studio-section-title"><span>PRATINJAU PENGATURAN</span><strong>Ringkasan proyek</strong></div>
        <div className="studio-canvas-wrap"><div className={ratio==="9:16" ? "studio-canvas canvas-vertical" : "studio-canvas canvas-horizontal"}><span>{ratio}</span><strong>{title.trim() || "Judul proyek"}</strong><small>PRATINJAU KONSEP</small></div></div>
        <div className="studio-live-previews">
          {backgroundId && <div className="studio-live-preview"><span>PRATINJAU VIDEO LATAR</span>{previewUrls.background ? <video src={previewUrls.background} controls playsInline crossOrigin="anonymous" /> : <small>Memuat pratinjau video...</small>}</div>}
          {musicId && <div className="studio-live-preview"><span>PRATINJAU MUSIK</span>{previewUrls.music ? <audio src={previewUrls.music} controls crossOrigin="anonymous" /> : <small>Memuat pratinjau musik...</small>}</div>}
          {thumbnailId && <div className="studio-live-preview"><span>THUMBNAIL TERPILIH</span>{previewUrls.thumbnail ? <img src={previewUrls.thumbnail} alt="Thumbnail terpilih" /> : <small>Memuat thumbnail...</small>}</div>}
          {!musicId && !backgroundId && !thumbnailId && <div className="studio-preview-empty">Pilih musik, video latar, atau thumbnail untuk melihat pratinjau aset di sini.</div>}
        </div>
        <div className="studio-asset-summary"><div><span>♫ Musik</span><strong>{assetName(assets.music,musicId)}</strong></div><div><span>▧ Video latar</span><strong>{assetName(assets.background,backgroundId)}</strong></div><div><span>▤ Thumbnail</span><strong>{assetName(assets.thumbnail,thumbnailId)}</strong></div></div>
      </aside>
    </div>

  </section>;
}



function VideoResults({ userId, onEdit, onPublish, resultType = "studio" }) {
  const isLandscapeResults = resultType === "landscape";
  const isPortraitMusicResults = resultType === "portrait-music";
  const isFinishedVideoResults = isLandscapeResults || isPortraitMusicResults;
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [syncingPlaylists, setSyncingPlaylists] = useState(false);
  const [playlistSyncMessage, setPlaylistSyncMessage] = useState("");
  const [activeCategory, setActiveCategory] = useState("Semua");
  const [activeRatio, setActiveRatio] = useState("Semua");
  const [openMenuId, setOpenMenuId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [uploadingThumbnailId, setUploadingThumbnailId] = useState("");
  const [thumbnailMessage, setThumbnailMessage] = useState("");
  const [shortsBusyId, setShortsBusyId] = useState("");
  const [expandedShortsId, setExpandedShortsId] = useState("");
  const [playingShortId, setPlayingShortId] = useState("");
  const [playingVideoId, setPlayingVideoId] = useState("");
  const [shortsMessage, setShortsMessage] = useState("");
  const [shortsCropVideo, setShortsCropVideo] = useState(null);
  const [shortsCropUrl, setShortsCropUrl] = useState("");
  const [shortsCropCenter, setShortsCropCenter] = useState(50);
  const [shortsCropLoading, setShortsCropLoading] = useState(false);
  const [subtitleEditorVideo, setSubtitleEditorVideo] = useState(null);
  const [subtitleDraft, setSubtitleDraft] = useState([]);
  const [subtitleSaving, setSubtitleSaving] = useState(false);
  const [subtitleProgress, setSubtitleProgress] = useState("");
  const [editingShort, setEditingShort] = useState(null);
  const [shortEditFiles, setShortEditFiles] = useState([null, null]);
  const [shortEditBusy, setShortEditBusy] = useState(false);
  const [shortEditMessage, setShortEditMessage] = useState("");
  const [youtubeKitBusyId, setYoutubeKitBusyId] = useState("");
  const [youtubeKits, setYoutubeKits] = useState({});
  const [openYoutubeKitIds, setOpenYoutubeKitIds] = useState([]);
  const [youtubeKitSaving, setYoutubeKitSaving] = useState(false);
  const [youtubeKitError, setYoutubeKitError] = useState("");
  const [youtubeKitNotice, setYoutubeKitNotice] = useState("");
  const [youtubeUploadBusyId, setYoutubeUploadBusyId] = useState("");
  const [youtubeUploadMessage, setYoutubeUploadMessage] = useState("");
  const [youtubeUploadError, setYoutubeUploadError] = useState("");
  const [youtubeUploadProgress, setYoutubeUploadProgress] = useState("");

  async function saveYoutubeKit(videoId) {
    const kit = youtubeKits[videoId];
    if (!kit?.videoId || youtubeKitSaving) return;
    const targetVideo = videos.find(video => video.id === videoId);
    if (!targetVideo) {
      setYoutubeKitError("Video sumber tidak ditemukan. Muat ulang halaman lalu coba lagi.");
      return;
    }
    setYoutubeKitSaving(true);
    setYoutubeKitError("");
    setYoutubeKitNotice("");
    try {
      if (targetVideo.project_settings?.workflow_type === "music_story") {
        const { error } = await supabase.from("gv_music_story_projects")
          .update({ youtube_kit: { ...kit } })
          .eq("id", targetVideo.source_project_id)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        const nextSettings = {
          ...(targetVideo.project_settings || {}),
          youtube_kit: { ...kit }
        };
        const { error } = await supabase.from("gv_video_projects")
          .update({ project_settings: nextSettings })
          .eq("id", videoId)
          .eq("user_id", userId);
        if (error) throw error;
      }
      setVideos(current => current.map(video => video.id === videoId
        ? { ...video, project_settings: { ...(video.project_settings || {}), youtube_kit: { ...kit } } }
        : video
      ));
      setYoutubeKitNotice("✓ Perubahan instrumen berhasil disimpan permanen.");
    } catch (saveError) {
      setYoutubeKitError("Gagal menyimpan instrumen: " + (saveError?.message || "Kesalahan tidak diketahui"));
    } finally {
      setYoutubeKitSaving(false);
    }
  }

  async function uploadVideoDirectlyToYoutube(video) {
    if (youtubeUploadBusyId) return;
    const sourceProjectId = video.source_project_id;
    if (!sourceProjectId) {
      setYoutubeUploadError("ID proyek sumber video tidak ditemukan. Upload dibatalkan.");
      return;
    }
    setYoutubeUploadBusyId(video.id);
    setYoutubeUploadMessage("");
    setYoutubeUploadError("");
    setYoutubeUploadProgress("Memulai proses upload ke YouTube...");
    let publicationId = "";
    try {
      const { data: connection, error: connectionError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "status" } });
      if (connectionError || !connection?.connected) {
        throw new Error("Akun YouTube Getaran Virtual belum terhubung. Hubungkan kembali melalui Pengaturan.");
      }
      setYoutubeUploadProgress("Koneksi YouTube terverifikasi. Memeriksa file video...");
      const { data: source, error: sourceError } = await supabase.from("gv_music_story_projects")
        .select("id,title,render_status,render_output_bucket,render_output_path,youtube_kit")
        .eq("id", sourceProjectId).eq("user_id", userId).maybeSingle();
      if (sourceError) throw new Error("Gagal memeriksa video sumber: " + sourceError.message);
      if (!source || source.render_status !== "completed" || !source.render_output_path) {
        throw new Error("File video belum berstatus selesai atau lokasi file tidak tersedia.");
      }
      const savedKit = source.youtube_kit && typeof source.youtube_kit === "object" ? source.youtube_kit : {};
      const generatedKit = buildRuleBasedYoutubeKit(video, video.title || "");
      const activeKit = youtubeKits[video.id] || savedKit;
      const resolvedKit = {
        title: activeKit.title || generatedKit.title,
        description: activeKit.description || generatedKit.description,
        tags: String(activeKit.tags || generatedKit.tags.join(", ")),
        playlist: activeKit.playlist || activeKit.playlist_name || generatedKit.playlist_name,
        publishAt: String(activeKit.publishAt || "").trim()
      };
      const nextKit = { videoId: video.id, videoTitle: video.title || "", ...resolvedKit };
      const { error: kitSaveError } = await supabase.from("gv_music_story_projects")
        .update({ youtube_kit: nextKit })
        .eq("id", sourceProjectId)
        .eq("user_id", userId);
      if (kitSaveError) throw new Error("Instrumen dibuat, tetapi gagal disimpan permanen: " + kitSaveError.message);
      setYoutubeKits(current => ({ ...current, [video.id]: nextKit }));
      setOpenYoutubeKitIds(current => current.includes(video.id) ? current : [...current, video.id]);
      let scheduledAt = null;
      if (resolvedKit.publishAt) {
        const match = resolvedKit.publishAt.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
        if (!match) throw new Error("Format tanggal dan jam tayang tidak valid. Pilih kembali jadwal dalam WIB.");
        const [, yearText, monthText, dayText, hourText, minuteText] = match;
        const year = Number(yearText), month = Number(monthText), day = Number(dayText);
        const hour = Number(hourText), minute = Number(minuteText);
        const localCheck = new Date(Date.UTC(year, month - 1, day, hour, minute));
        if (localCheck.getUTCFullYear() !== year || localCheck.getUTCMonth() + 1 !== month
          || localCheck.getUTCDate() !== day || hour > 23 || minute > 59) {
          throw new Error("Tanggal atau jam tayang tidak valid.");
        }
        const scheduledTimestamp = Date.UTC(year, month - 1, day, hour - 7, minute);
        if (scheduledTimestamp <= Date.now() + 30000) {
          throw new Error("Jadwal tayang harus lebih dari 30 detik dari waktu sekarang (WIB).");
        }
        scheduledAt = new Date(scheduledTimestamp).toISOString();
      }
      const scheduleConfirmation = scheduledAt
        ? " Video akan diunggah sekarang sebagai Privat, lalu dijadwalkan tayang " + resolvedKit.publishAt.slice(0, 10).split("-").reverse().join("/") + " pukul " + resolvedKit.publishAt.slice(11, 16) + " WIB."
        : " Karena tanggal dan jam tayang kosong, video akan langsung dipublikasikan (Public).";
      if (!window.confirm("Upload video ini ke channel YouTube Getaran Virtual?" + scheduleConfirmation)) return;
      const uploadTitle = cleanYoutubeTitle(resolvedKit.title || video.title || "Getaran Virtual");
      if (!uploadTitle) throw new Error("Judul YouTube tidak tersedia.");
      const tagList = resolvedKit.tags.split(",").map(tag => tag.trim()).filter(Boolean);
      const publicationPayload = {
        user_id: userId,
        source_type: "music_story",
        project_id: null,
        music_story_project_id: sourceProjectId,
        youtube_title: uploadTitle,
        description: String(resolvedKit.description || ""),
        tags: tagList,
        playlist_name: resolvedKit.playlist || null,
        scheduled_at: scheduledAt,
        status: "draft",
        youtube_video_id: null,
        error_message: null
      };
      setYoutubeUploadProgress("Data publikasi siap. Menyiapkan antrean upload...");
      const { data: publication, error: insertError } = await supabase.from("gv_video_publications")
        .insert(publicationPayload).select("id").single();
      if (insertError || !publication?.id) throw new Error("Gagal menyiapkan data upload: " + (insertError?.message || "ID publikasi tidak diterima."));
      publicationId = publication.id;
      setYoutubeUploadProgress("Mengirim video ke antrean upload...");
      const { data: prepared, error: prepareError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "prepare", publication_id: publicationId }
      });
      if (prepareError || !prepared?.job_id) {
        let detail = prepared?.error || prepareError?.message || "Railway tidak mengembalikan ID pekerjaan upload.";
        const response = prepareError?.context;
        if (response && typeof response.clone === "function") {
          const payload = await response.clone().json().catch(() => null);
          if (payload?.error) detail = String(payload.error);
        }
        throw new Error("Gagal menyiapkan upload YouTube: " + detail);
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) throw new Error("Sesi login GETARAN sudah berakhir. Silakan login ulang.");
      const workerUrl = "https://youtube-upload-worker-production.up.railway.app";
      let youtubeVideoId = "";
      setYoutubeUploadProgress("Video sedang diunggah ke YouTube. Jangan tutup halaman ini...");
      for (let attempt = 0; attempt < 1200; attempt++) {
        const response = await fetch(workerUrl + "/status/" + encodeURIComponent(prepared.job_id), {
          headers: { "Authorization": "Bearer " + accessToken }
        });
        const status = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(status.detail || "Gagal membaca status upload dari Railway.");
        if (status.status === "processing" && attempt % 4 === 0) setYoutubeUploadProgress("Upload sedang berjalan di server. Mohon tunggu...");
        if (status.status === "completed" && status.youtube_video_id) {
          youtubeVideoId = status.youtube_video_id;
          break;
        }
        if (status.status === "failed") throw new Error(status.error || "Upload video ke YouTube gagal.");
        if (attempt === 1199) throw new Error("Upload masih berjalan. Periksa status sebelum mencoba ulang.");
        await new Promise(resolve => window.setTimeout(resolve, 3000));
      }
      if (!youtubeVideoId) throw new Error("Railway belum menyelesaikan upload YouTube.");
      setYoutubeUploadProgress("Upload selesai. Menyimpan tautan video YouTube...");
      const { data: completed, error: completeError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "complete", publication_id: publicationId, youtube_video_id: youtubeVideoId }
      });
      if (completeError || !completed?.success) throw new Error(completed?.error || completeError?.message || "Video terunggah, tetapi status publikasi gagal diperbarui.");
      setYoutubeUploadProgress("Video sudah terkirim. Memasang thumbnail...");
      let thumbnailMessage = "";
      try {
        for (let attempt = 0; attempt < 60; attempt++) {
          const { data: thumbnailResult, error: thumbnailError } = await supabase.functions.invoke("youtube-upload", {
            body: { action: "set_thumbnail", publication_id: publicationId, youtube_video_id: youtubeVideoId }
          });
          if (thumbnailError) throw thumbnailError;
          if (thumbnailResult?.status === "set" || thumbnailResult?.status === "skipped" || thumbnailResult?.status === "failed") {
            thumbnailMessage = thumbnailResult.message || "";
            break;
          }
          if (thumbnailResult?.status !== "pending") {
            thumbnailMessage = thumbnailResult?.message || "Status thumbnail belum dapat dipastikan.";
            break;
          }
          if (attempt === 59) thumbnailMessage = "YouTube masih memproses video; thumbnail belum dapat dipastikan.";
          await new Promise(resolve => window.setTimeout(resolve, 10000));
        }
      } catch (thumbnailError) {
        thumbnailMessage = "Video terkirim, tetapi pemasangan thumbnail gagal: " + (thumbnailError?.message || "silakan coba lagi.");
      }
      let cleanupMessage = "";
      try {
        const { data: cleanupResult, error: cleanupError } = await supabase.functions.invoke("youtube-upload", {
          body: { action: "cleanup", publication_id: publicationId, youtube_video_id: youtubeVideoId, project_id: sourceProjectId }
        });
        if (cleanupError || !cleanupResult?.success) {
          cleanupMessage = "File produksi belum berhasil dibersihkan otomatis: " + (cleanupResult?.error || cleanupError?.message || "silakan coba lagi setelah koneksi Supabase pulih.");
        } else {
          setVideos(current => current.filter(item => item.id !== video.id));
        }
      } catch (cleanupError) {
        cleanupMessage = "Video sudah terunggah, tetapi pembersihan file produksi belum selesai: " + (cleanupError?.message || "silakan coba lagi.");
      }
      setYoutubeUploadProgress("");
      const publicationMessage = scheduledAt
        ? "✓ Video berhasil diunggah dan dijadwalkan tayang " + resolvedKit.publishAt.slice(0, 10).split("-").reverse().join("/") + " pukul " + resolvedKit.publishAt.slice(11, 16) + " WIB."
        : "✓ Video berhasil diunggah dan langsung dipublikasikan ke YouTube Getaran Virtual.";
      setYoutubeUploadMessage([publicationMessage, "https://youtu.be/" + youtubeVideoId, completed.warning, thumbnailMessage, cleanupMessage].filter(Boolean).join(" "));
    } catch (uploadError) {
      if (publicationId) {
        await supabase.functions.invoke("youtube-upload", {
          body: { action: "failed", publication_id: publicationId, error_message: uploadError instanceof Error ? uploadError.message : "Upload gagal." }
        }).catch(() => {});
      }
      setYoutubeUploadProgress("");
      setYoutubeUploadError(uploadError instanceof Error ? uploadError.message : "Upload YouTube gagal.");
    } finally {
      setYoutubeUploadBusyId("");
    }
  }

  async function createYoutubeKit(video) {
    const isMusicStory = video.project_settings?.workflow_type === "music_story";
    if (isMusicStory && !video.source_project_id) { setYoutubeKitError("ID proyek Music Story tidak ditemukan."); return; }
    setYoutubeKitBusyId(video.id);
    setYoutubeKitError("");
    setYoutubeKitNotice("");
    try {
      let sourceText = String(video.quote_text || "");
      let savedKit = {};
      if (isMusicStory) {
        const { data: story, error: storyError } = await supabase.from("gv_music_story_projects")
          .select("title,lyrics_text,story_concept,storyboard_data,youtube_kit")
          .eq("id", video.source_project_id).eq("user_id", userId).maybeSingle();
        if (storyError) throw new Error("Gagal membaca data Music Story: " + storyError.message);
        if (!story) throw new Error("Data proyek Music Story tidak ditemukan.");
        savedKit = story.youtube_kit && typeof story.youtube_kit === "object" ? story.youtube_kit : {};
        const storyboardText = Array.isArray(story.storyboard_data)
          ? story.storyboard_data.map(scene => [scene?.action, scene?.description, scene?.prompt].filter(Boolean).join(" ")).join(" ")
          : "";
        sourceText = [story.lyrics_text, story.story_concept, storyboardText].filter(Boolean).join(" ").slice(0, 12000);
      }
      const data = buildRuleBasedYoutubeKit(video, sourceText);
      const nextKit = {
        videoId: video.id,
        videoTitle: video.title || "",
        title: savedKit.title || data.title,
        description: savedKit.description || data.description,
        tags: (savedKit.tags
          ? String(savedKit.tags).split(",").map(tag => tag.trim()).filter(tag => tag && !tag.toLocaleLowerCase("id-ID").split(/\s+/).some(word => ["320", "potongan"].includes(word))).join(", ")
          : data.tags.join(", ")),
        playlist: savedKit.playlist || savedKit.playlist_name || data.playlist_name,
        publishAt: String(savedKit.publishAt || "")
      };
      if (isMusicStory) {
        const { error: saveError } = await supabase.from("gv_music_story_projects")
          .update({ youtube_kit: nextKit })
          .eq("id", video.source_project_id).eq("user_id", userId);
        if (saveError) throw new Error("Instrumen berhasil dibuat tetapi gagal disimpan: " + saveError.message);
      }
      setYoutubeKits(current => ({ ...current, [video.id]: nextKit }));
      setOpenYoutubeKitIds(current => current.includes(video.id) ? current : [...current, video.id]);
    } catch (err) {
      setYoutubeKitError("Gagal membuat instrumen YouTube: " + (err instanceof Error ? err.message : "Kesalahan tidak diketahui"));
    } finally {
      setYoutubeKitBusyId("");
    }
  }

  const categories = PLAYLISTS;

  const displayCategory = value => categoryLabels[value] || value || "MUSIK AKUSTIK & SANTAI";

  async function loadVideos(isRefresh = false) {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");

    // Video Jadi dan Short Jadi hanya membaca proyek dari alur produksi Music Story baru.
    // Keduanya tidak mengambil atau mencampur data dari arsip Studio Video lama.
    if (isLandscapeResults || isPortraitMusicResults) {
      const expectedRatio = isLandscapeResults ? "16:9" : "9:16";
      const { data: storyProjects, error: storyError } = await supabase.from("gv_music_story_projects")
        .select("id,title,duration_seconds,render_status,render_progress,render_output_bucket,render_output_path,render_error,youtube_kit,thumbnail_asset_id,analysis_data,created_at,updated_at")
        .eq("user_id", userId)
        .in("render_status", ["queued", "processing", "completed", "failed"])
        .order("updated_at", { ascending: false });
      if (storyError) {
        setError("Gagal memuat hasil produksi musik: " + storyError.message);
        setVideos([]);
      } else {
        const matchingProjects = (storyProjects || []).filter(project => {
          const ratio = String(project.analysis_data?.visual_aspect_ratio || "").replace(/\\s/g, "");
          const active = ["queued", "processing", "failed"].includes(project.render_status);
          const completedOnDrive = project.render_status === "completed"
            && project.render_output_bucket === "google-drive" && Boolean(project.render_output_path);
          return ratio === expectedRatio && (active || completedOnDrive);
        });
        // Bersihkan proyek lama yang sudah punya ID video YouTube setelah Edge Function
        // memverifikasi video tersebut benar-benar milik channel pengguna.
        const { data: priorPublications, error: priorPublicationsError } = await supabase.from("gv_video_publications")
          .select("id,music_story_project_id,status,youtube_video_id")
          .eq("user_id", userId)
          .eq("source_type", "music_story")
          .in("status", ["published", "scheduled"])
          .not("youtube_video_id", "is", null);
        const cleanedProjectIds = new Set();
        if (!priorPublicationsError) {
          for (const project of matchingProjects) {
            if (project.render_status !== "completed") continue;
            const publication = (priorPublications || []).find(item => item.music_story_project_id === project.id);
            if (!publication?.youtube_video_id) continue;
            try {
              const { data: cleanupResult, error: cleanupError } = await supabase.functions.invoke("youtube-upload", {
                body: {
                  action: "cleanup",
                  publication_id: publication.id,
                  youtube_video_id: publication.youtube_video_id,
                  project_id: project.id
                }
              });
              if (!cleanupError && cleanupResult?.success) {
                cleanedProjectIds.add(project.id);
              } else {
                console.warn("Pembersihan proyek lama belum berhasil:", cleanupResult?.error || cleanupError?.message || "Status belum terkonfirmasi.");
              }
            } catch (cleanupError) {
              console.warn("Pembersihan proyek lama tertunda:", cleanupError?.message || cleanupError);
            }
          }
        } else {
          console.warn("Tidak dapat memeriksa publikasi lama untuk pembersihan:", priorPublicationsError.message);
        }
        const projectsAfterCleanup = matchingProjects.filter(project => !cleanedProjectIds.has(project.id));
        // Reuse signed media URLs during status refreshes. Reissuing them every poll
        // changes iframe/img src values and makes the browser download media again.
        const now = Date.now();
        const existingByProjectId = new Map(
          videos.filter(video => video.source_project_id).map(video => [video.source_project_id, video])
        );
        const thumbnailMap = {};
        const thumbnailExpiryMap = {};
        const thumbnailIds = [...new Set(projectsAfterCleanup.map(project => project.thumbnail_asset_id).filter(Boolean))];
        const cachedThumbnails = new Map();
        for (const project of projectsAfterCleanup) {
          const existing = existingByProjectId.get(project.id);
          if (project.thumbnail_asset_id && existing?.thumbnailUrl
            && existing.thumbnailUrlExpiresAt && existing.thumbnailUrlExpiresAt > now + 5 * 60 * 1000) {
            cachedThumbnails.set(project.thumbnail_asset_id, {
              url: existing.thumbnailUrl,
              expiresAt: existing.thumbnailUrlExpiresAt
            });
          }
        }
        for (const [assetId, cached] of cachedThumbnails) {
          thumbnailMap[assetId] = cached.url;
          thumbnailExpiryMap[assetId] = cached.expiresAt;
        }
        const missingThumbnailIds = thumbnailIds.filter(id => !thumbnailMap[id]);
        if (missingThumbnailIds.length) {
          const { data: assets } = await supabase.from("gv_media_assets")
            .select("id,storage_path").in("id", missingThumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
          const signed = await Promise.all((assets || []).map(async asset => {
            const { data } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
            return [asset.id, data?.signedUrl || "", Date.now() + 55 * 60 * 1000];
          }));
          for (const [assetId, url, expiresAt] of signed) {
            thumbnailMap[assetId] = url;
            thumbnailExpiryMap[assetId] = expiresAt;
          }
        }

        // Playback tickets last six hours; reuse them until shortly before expiry.
        const playbackUrlMap = {};
        const playbackExpiryMap = {};
        const projectsNeedingPlayback = [];
        for (const project of projectsAfterCleanup) {
          if (project.render_status !== "completed" || project.render_output_bucket !== "google-drive") continue;
          const existing = existingByProjectId.get(project.id);
          if (existing?.videoUrl && existing.playbackUrlExpiresAt
            && existing.playbackUrlExpiresAt > now + 5 * 60 * 1000) {
            playbackUrlMap[project.id] = existing.videoUrl;
            playbackExpiryMap[project.id] = existing.playbackUrlExpiresAt;
          } else {
            projectsNeedingPlayback.push(project);
          }
        }
        let playbackFailure = "";
        if (projectsNeedingPlayback.length) {
          const { data: currentSession } = await supabase.auth.getSession();
          const userAccessToken = currentSession?.session?.access_token;
          if (userAccessToken) {
            const playbackResults = await Promise.all(projectsNeedingPlayback.map(async project => {
              try {
                const response = await fetch("https://vqxepwpdfcunfdvrmtka.supabase.co/functions/v1/music-story-drive-worker-token", {
                  method: "POST",
                  headers: {
                    "Authorization": "Bearer " + userAccessToken,
                    "Content-Type": "application/json",
                    "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY || ""
                  },
                  body: JSON.stringify({ action: "enable_playback", project_id: project.id })
                });
                const result = await response.json();
                if (!response.ok || !result.playback_url) {
                  playbackFailure = result.error || "Tautan pemutaran video gagal disiapkan.";
                  return [project.id, "", null];
                }
                return [project.id, result.playback_url, Date.now() + 5 * 60 * 60 * 1000 + 50 * 60 * 1000];
              } catch (playbackError) {
                playbackFailure = playbackError instanceof Error ? playbackError.message : "Gagal menyiapkan tautan pemutaran video.";
                return [project.id, "", null];
              }
            }));
            for (const [projectId, url, expiresAt] of playbackResults) {
              playbackUrlMap[projectId] = url;
              if (expiresAt) playbackExpiryMap[projectId] = expiresAt;
            }
          } else {
            playbackFailure = "Sesi login tidak ditemukan. Silakan masuk kembali.";
          }
        }
        if (playbackFailure) setError("Pemutar video: " + playbackFailure);
        const resultRows = projectsAfterCleanup.map(project => ({
          id: "music-story-" + project.id,
          source_project_id: project.id,
          title: project.title || (isLandscapeResults ? "Video selesai" : "Short selesai"),
          category: "",
          aspect_ratio: expectedRatio,
          output_duration_seconds: Number(project.duration_seconds || 0),
          created_at: project.created_at,
          updated_at: project.updated_at || project.created_at,
          render_error: project.render_error || null,
          render_status: project.render_status || "completed",
          render_progress: Number(project.render_progress || (project.render_status === "completed" ? 100 : 0)),
          output_bucket: project.render_output_bucket || "",
          output_path: project.render_output_path || "",
          videoUrl: playbackUrlMap[project.id] || "",
          playbackUrlExpiresAt: playbackExpiryMap[project.id] || null,
          externalUrl: project.render_status === "completed" ? (playbackUrlMap[project.id] || "") : "",
          thumbnail_asset_id: project.thumbnail_asset_id || null,
          thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "",
          thumbnailUrlExpiresAt: thumbnailExpiryMap[project.thumbnail_asset_id] || null,
          project_settings: { workflow_type: "music_story", youtube_kit: project.youtube_kit || {} },
          shorts: []
        }));
        setVideos(resultRows);
        const persistedKits = Object.fromEntries(resultRows
          .filter(video => video.project_settings?.youtube_kit && Object.keys(video.project_settings.youtube_kit).length)
          .map(video => [video.id, {
            ...video.project_settings.youtube_kit,
            videoId: video.id,
            videoTitle: video.title || video.project_settings.youtube_kit.videoTitle || ""
          }]));
        setYoutubeKits(current => ({ ...persistedKits, ...current }));
        setOpenYoutubeKitIds(current => [...new Set([...current, ...Object.keys(persistedKits)])]);
      }
      setLoading(false);
      setRefreshing(false);
      return;
    }

    // Arsip Studio Video lama tetap berada di jalur terpisah dan tidak dipakai oleh Video Jadi/Short Jadi.
    if (isPortraitMusicResults) {
      const { data: storyProjects, error: storyError } = await supabase.from("gv_music_story_projects")
        .select("id,title,duration_seconds,render_status,render_progress,render_output_bucket,render_output_path,render_error,youtube_kit,thumbnail_asset_id,analysis_data,created_at,updated_at")
        .eq("user_id", userId).eq("render_status", "completed").eq("render_output_bucket", "google-drive")
        .not("render_output_path", "is", null).order("updated_at", { ascending: false });
      if (storyError) {
        setError("Gagal memuat Short dari proyek baru: " + storyError.message);
        setVideos([]);
      } else {
        const shortStoryProjects = (storyProjects || []).filter(project =>
          String(project.analysis_data?.visual_aspect_ratio || "").trim() === "9:16"
        );
        const storyThumbnailIds = [...new Set(shortStoryProjects.map(project => project.thumbnail_asset_id).filter(Boolean))];
        let storyThumbnailMap = {};
        if (storyThumbnailIds.length) {
          const { data: storyAssets } = await supabase.from("gv_media_assets")
            .select("id,storage_path").in("id", storyThumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
          const signedStoryThumbnails = await Promise.all((storyAssets || []).map(async asset => {
            const { data: signed } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
            return [asset.id, signed?.signedUrl || ""];
          }));
          storyThumbnailMap = Object.fromEntries(signedStoryThumbnails);
        }
        const shortRows = shortStoryProjects.map(project => ({
          id: "music-story-" + project.id,
          source_project_id: project.id,
          title: project.title || "Short Music Story",
          category: "MUSIC STORY",
          aspect_ratio: "9:16",
          output_duration_seconds: Number(project.duration_seconds || 0),
          created_at: project.created_at,
          updated_at: project.updated_at || project.created_at,
          render_error: project.render_error || null,
          render_status: project.render_status || "completed",
          render_progress: Number(project.render_progress || 100),
          output_bucket: project.render_output_bucket || "",
          output_path: project.render_output_path || "",
          videoUrl: "",
          externalUrl: project.render_output_path || "",
          thumbnail_asset_id: project.thumbnail_asset_id || null,
          thumbnailUrl: storyThumbnailMap[project.thumbnail_asset_id] || "",
          project_settings: { workflow_type: "music_story", youtube_kit: project.youtube_kit || {} },
          shorts: []
        }));
        setVideos(shortRows);
        const savedYoutubeKit = shortRows.find(video => video.project_settings?.youtube_kit && Object.keys(video.project_settings.youtube_kit).length)?.project_settings?.youtube_kit;
        if (savedYoutubeKit) setYoutubeKit(savedYoutubeKit);
      }
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const { data, error: queryError } = await supabase.from("gv_video_projects")
      .select("id,title,quote_text,category,aspect_ratio,output_bucket,output_path,output_duration_seconds,created_at,updated_at,status,render_error,thumbnail_asset_id,music_asset_id,background_asset_id,typing_speed_ms,text_size,text_color,text_position,project_settings")
      .eq("user_id", userId).or("status.eq.completed,and(project_settings->>workflow_type.eq.kata_bijak_short,status.in.(failed,rendering,completed))").not("output_path", "is", null)
      .order("updated_at", { ascending: false });
    if (queryError) {
      setError("Gagal memuat hasil video: " + queryError.message);
      setVideos([]);
    } else {
      const allProjects = data || [];
      const projects = allProjects.filter(project => {
        const workflow = (project.project_settings || {}).workflow_type;
        if (isLandscapeResults) return true;
        if (isPortraitMusicResults) {
          const ratio = String(project.aspect_ratio || "").replace(/\s/g, "").toLowerCase();
          // Arsip Short hanya boleh menampilkan proyek vertikal 9:16.
          // Hasil horizontal 16:9 dan proyek Music Story selalu berada di Video 16:9.
          return workflow !== "kata_bijak" && workflow !== "kata_bijak_short"
            && workflow !== "music_story"
            && String(project.category || "").toUpperCase() !== "MUSIC STORY"
            && ratio === "9:16";
        }
        return workflow !== "kata_bijak" && workflow !== "kata_bijak_short";
      });
      const thumbnailIds = [...new Set(projects.map(project => project.thumbnail_asset_id).filter(Boolean))];
      let thumbnailMap = {};
      if (thumbnailIds.length) {
        const { data: assets } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId);
        const signedThumbnails = await Promise.all((assets || []).map(async asset => {
          const { data: signed } = await supabase.storage.from("gv-thumbnails")
            .createSignedUrl(asset.storage_path, 60 * 60);
          return [asset.id, signed?.signedUrl || ""];
        }));
        thumbnailMap = Object.fromEntries(signedThumbnails);
      }
      const rows = await Promise.all(projects.map(async project => {
        const isDriveOutput = project.output_bucket === "google-drive";
        if (isDriveOutput) return { ...project, videoUrl: "", externalUrl: project.output_path || "",
          thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "" };
        const { data: signed, error: signedError } = await supabase.storage
          .from(project.output_bucket || "gv-rendered-videos")
          .createSignedUrl(project.output_path, 60 * 60);
        return { ...project, videoUrl: signedError ? "" : signed?.signedUrl || "",
          externalUrl: "", thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "" };
      }));
      if (isLandscapeResults) {
        const parents = rows.filter(project => (project.project_settings || {}).workflow_type !== "kata_bijak_short"
          && String(project.aspect_ratio || "").includes("16:9"));
        const children = rows.filter(project => (project.project_settings || {}).workflow_type === "kata_bijak_short");
        const parentRows = parents.map(parent => {
          const parentSettings = parent.project_settings || {};
          const shorts = children.filter(short => {
            const shortSettings = short.project_settings || {};
            return shortSettings.parent_project_id === parent.id
              && shortSettings.shorts_batch_id === parentSettings.shorts_batch_id;
          }).sort((a, b) => Number(a.project_settings?.short_index || 0) - Number(b.project_settings?.short_index || 0));
          return { ...parent, shorts };
        });

        // Music Story uses its own project table; include completed 16:9 Drive renders in this archive.
        const { data: storyProjects, error: storyError } = await supabase.from("gv_music_story_projects")
          .select("id,title,duration_seconds,render_status,render_progress,render_output_bucket,render_output_path,render_error,youtube_kit,thumbnail_asset_id,analysis_data,created_at,updated_at")
          .eq("user_id", userId).in("render_status", ["queued", "processing", "completed", "failed"])
          .order("updated_at", { ascending: false });
        if (storyError) {
          setError("Hasil Studio Video dimuat, tetapi arsip Music Story gagal dimuat: " + storyError.message);
        }
        const storyThumbnailIds = [...new Set((storyProjects || []).map(project => project.thumbnail_asset_id).filter(Boolean))];
        let storyThumbnailMap = {};
        if (storyThumbnailIds.length) {
          const { data: storyAssets } = await supabase.from("gv_media_assets")
            .select("id,storage_path").in("id", storyThumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
          const signedStoryThumbnails = await Promise.all((storyAssets || []).map(async asset => {
            const { data: signed } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
            return [asset.id, signed?.signedUrl || ""];
          }));
          storyThumbnailMap = Object.fromEntries(signedStoryThumbnails);
        }
        const storyRows = (storyProjects || [])
          .filter(project => ["queued", "processing", "failed"].includes(project.render_status)
            || (project.render_status === "completed" && project.render_output_bucket === "google-drive" && project.render_output_path))
          .map(project => ({
            id: "music-story-" + project.id,
            source_project_id: project.id,
            title: project.title || "Video Music Story",
            category: "MUSIC STORY",
            aspect_ratio: "16:9",
            output_duration_seconds: Number(project.duration_seconds || 0),
            created_at: project.created_at,
            updated_at: project.updated_at || project.created_at,
            render_error: project.render_error || null,
            render_status: project.render_status || "processing",
            render_progress: Number(project.render_progress || 0),
            output_bucket: project.render_output_bucket || "",
            output_path: project.render_output_path || "",
            videoUrl: "",
            externalUrl: project.render_status === "completed" ? (project.render_output_path || "") : "",
            thumbnail_asset_id: project.thumbnail_asset_id || null,
            thumbnailUrl: storyThumbnailMap[project.thumbnail_asset_id] || "",
            project_settings: { workflow_type: "music_story", ...(project.youtube_kit && Object.keys(project.youtube_kit).length ? { youtube_kit: project.youtube_kit } : {}) },
            shorts: []
          }));
        const combinedRows = [...parentRows, ...storyRows].sort((a, b) =>
          new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0)
        );
        setVideos(combinedRows);
        const savedYoutubeKit = combinedRows.find(video => video.project_settings?.youtube_kit)?.project_settings?.youtube_kit;
        if (savedYoutubeKit) setYoutubeKit(savedYoutubeKit);
      } else if (isPortraitMusicResults) {
        const { data: storyProjects, error: storyError } = await supabase.from("gv_music_story_projects")
          .select("id,title,duration_seconds,render_status,render_progress,render_output_bucket,render_output_path,render_error,youtube_kit,thumbnail_asset_id,analysis_data,created_at,updated_at")
          .eq("user_id", userId).eq("render_status", "completed").eq("render_output_bucket", "google-drive")
          .not("render_output_path", "is", null).order("updated_at", { ascending: false });
        if (storyError) setError("Hasil Short dimuat, tetapi arsip Music Story gagal dimuat: " + storyError.message);
        const shortStoryProjects = (storyProjects || []).filter(project =>
          String(project.analysis_data?.visual_aspect_ratio || "").replace(/\\s/g, "") === "9:16"
        );
        const storyThumbnailIds = [...new Set(shortStoryProjects.map(project => project.thumbnail_asset_id).filter(Boolean))];
        let storyThumbnailMap = {};
        if (storyThumbnailIds.length) {
          const { data: storyAssets } = await supabase.from("gv_media_assets")
            .select("id,storage_path").in("id", storyThumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
          const signedStoryThumbnails = await Promise.all((storyAssets || []).map(async asset => {
            const { data: signed } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
            return [asset.id, signed?.signedUrl || ""];
          }));
          storyThumbnailMap = Object.fromEntries(signedStoryThumbnails);
        }
        const storyRows = shortStoryProjects.map(project => ({
          id: "music-story-" + project.id,
          source_project_id: project.id,
          title: project.title || "Short Music Story",
          category: "MUSIC STORY",
          aspect_ratio: "9:16",
          output_duration_seconds: Number(project.duration_seconds || 0),
          created_at: project.created_at,
          updated_at: project.updated_at || project.created_at,
          render_error: project.render_error || null,
          render_status: project.render_status || "completed",
          render_progress: Number(project.render_progress || 100),
          output_bucket: project.render_output_bucket || "",
          output_path: project.render_output_path || "",
          videoUrl: "",
          externalUrl: project.render_output_path || "",
          thumbnail_asset_id: project.thumbnail_asset_id || null,
          thumbnailUrl: storyThumbnailMap[project.thumbnail_asset_id] || "",
          project_settings: { workflow_type: "music_story", youtube_kit: project.youtube_kit || {} },
          shorts: []
        }));
        // Short Jadi hanya menampilkan hasil dari alur Buat Short (Music Story 9:16).
        // Jangan gabungkan arsip video lama dari gv_video_projects karena itu membuat
        // video vertikal dari workflow terdahulu ikut tampil di menu Short Jadi.
        const shortRows = storyRows.sort((a, b) =>
          new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0)
        );
        setVideos(shortRows);
        const savedYoutubeKit = shortRows.find(video => video.project_settings?.youtube_kit && Object.keys(video.project_settings.youtube_kit).length)?.project_settings?.youtube_kit;
        if (savedYoutubeKit) setYoutubeKit(savedYoutubeKit);
      } else {
        setVideos(rows);
        const savedYoutubeKit = rows.find(video => video.project_settings?.youtube_kit)?.project_settings?.youtube_kit;
        if (savedYoutubeKit) setYoutubeKit(savedYoutubeKit);
      }
    }
    setLoading(false);
    setRefreshing(false);
  }

  async function syncYoutubePlaylists() {
    const approved = window.confirm("Samakan empat playlist resmi GETARAN VIRTUAL di YouTube? Sistem akan membuat atau memperbarui nama dan deskripsi playlist, lalu mengelompokkan seluruh video channel ke playlist yang paling sesuai. Video akan dipindahkan antar empat playlist resmi. Playlist lain di luar empat playlist ini tidak dihapus.");
    if (!approved) return;
    setSyncingPlaylists(true);
    setPlaylistSyncMessage("");
    setError("");
    try {
      const { data, error: syncError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "sync_playlists" }
      });
      if (syncError || data?.error || !data?.success) {
        throw new Error(data?.error || syncError?.message || (data?.errors || []).slice(0, 3).join(" | ") || "Sinkronisasi belum selesai.");
      }
      const counts = data.category_counts || {};
      setPlaylistSyncMessage("Playlist YouTube berhasil disamakan. " + data.videos_scanned + " video diperiksa; " + data.added + " video ditambahkan dan " + data.removed + " keanggotaan playlist lama dipindahkan. " +
        PLAYLISTS.map(name => name + ": " + (counts[name] || 0)).join(" • "));
    } catch (syncError) {
      setError("Sinkronisasi playlist YouTube gagal: " + (syncError?.message || "Silakan coba lagi."));
    } finally {
      setSyncingPlaylists(false);
    }
  }

  useEffect(() => { setVideos([]); loadVideos(); }, [userId, resultType]);
  useEffect(() => {
    const hasActiveRender = videos.some(video =>
      ["queued", "processing"].includes(video.render_status)
    );
    const hasActiveBatch = videos.some(video =>
      ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)
    );
    // Completed archives stay still; poll only while work is actually in progress.
    if (!hasActiveRender && !hasActiveBatch) return undefined;
    const timer = window.setInterval(() => loadVideos(true), isLandscapeResults ? 10000 : 5000);
    return () => window.clearInterval(timer);
  }, [videos, userId, isLandscapeResults]);

  async function openShortsCropModal(video) {
    if (!video.background_asset_id) {
      setError("Video latar proyek ini tidak ditemukan. Pasang video latar terlebih dahulu.");
      return;
    }
    setShortsCropLoading(true);
    setError("");
    try {
      const { data: asset, error: assetError } = await supabase.from("gv_media_assets")
        .select("id,name,storage_path").eq("id", video.background_asset_id)
        .eq("user_id", userId).eq("asset_type", "background").single();
      if (assetError) throw assetError;
      const { data: signed, error: signedError } = await supabase.storage.from("gv-backgrounds")
        .createSignedUrl(asset.storage_path, 60 * 60);
      if (signedError) throw signedError;
      setShortsCropVideo(video);
      setShortsCropUrl(signed.signedUrl);
      setShortsCropCenter(50);
    } catch (cropError) {
      setError("Gagal membuka video latar: " + (cropError?.message || "Silakan coba lagi."));
    } finally { setShortsCropLoading(false); }
  }

  async function createShortsBatch(video, cropCenter = 50) {
    const currentStatus = video.project_settings?.shorts_batch_status;
    if (["queued", "processing"].includes(currentStatus)) return;
    if (currentStatus === "completed" && (video.shorts?.length || 0) === 7) {
      window.alert("Tujuh Shorts untuk video ini sudah selesai dibuat.");
      return;
    }
    // Seven distinct clips need enough source time for their 15-second minimums and clean cuts.
    if (Number(video.output_duration_seconds || 0) < 110) {
      setError("Video induk minimal 1 menit 50 detik agar tujuh Shorts 15 detik dapat dibuat tanpa mengulang waktu.");
      return;
    }
    setShortsBusyId(video.id);
    setError("");
    setShortsMessage("");
    const batchId = crypto.randomUUID();
    const nextSettings = {
      ...(video.project_settings || {}),
      shorts_batch_id: batchId,
      shorts_batch_status: "queued",
      shorts_batch_progress: 0,
      shorts_batch_completed_count: 0,
      shorts_batch_error: null,
      shorts_child_ids: [],
      shorts_background_asset_id: video.background_asset_id,
      shorts_background_crop_center: Math.max(0, Math.min(100, Number(cropCenter))) / 100,
      shorts_subtitles_from_audio: true
    };
    let createdJobId = "";
    let previousChildrenCleaned = false;
    try {
      const previousChildIds = video.project_settings?.shorts_child_ids || [];
      if (previousChildIds.length) {
        const { data: previousChildren, error: childrenQueryError } = await supabase.from("gv_video_projects")
          .select("id,output_bucket,output_path").in("id", previousChildIds).eq("user_id", userId);
        if (childrenQueryError) throw childrenQueryError;
        const pathsByBucket = {};
        for (const child of previousChildren || []) {
          if (!child.output_path) continue;
          const bucket = child.output_bucket || "gv-rendered-videos";
          pathsByBucket[bucket] = [...(pathsByBucket[bucket] || []), child.output_path];
        }
        for (const [bucket, paths] of Object.entries(pathsByBucket)) {
          const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
          if (removeError) throw removeError;
        }
        const { error: deleteChildrenError } = await supabase.from("gv_video_projects")
          .delete().in("id", previousChildIds).eq("user_id", userId);
        if (deleteChildrenError) throw deleteChildrenError;
      }
      previousChildrenCleaned = true;
      const { error: updateError } = await supabase.from("gv_video_projects")
        .update({ project_settings: nextSettings })
        .eq("id", video.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: video.id, user_id: userId, status: "queued", progress: 0 })
        .select("id").single();
      if (jobError) throw jobError;
      createdJobId = job.id;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: video.id, job_id: job.id }
      });
      if (dispatchError) throw dispatchError;
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, project_settings: nextSettings, shorts: [] }
        : item));
      setShortsMessage("Analisis video dimulai. GETARAN sedang memilih tujuh hook dan merender Shorts satu per satu.");
    } catch (batchError) {
      const message = batchError?.message || "Gagal memulai proses tujuh Shorts.";
      const failedBaseSettings = previousChildrenCleaned ? nextSettings : (video.project_settings || {});
      const failedSettings = { ...failedBaseSettings, shorts_batch_status: "failed", shorts_batch_error: message };
      await supabase.from("gv_video_projects").update({ project_settings: failedSettings })
        .eq("id", video.id).eq("user_id", userId);
      if (createdJobId) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: message, finished_at: new Date().toISOString() })
          .eq("id", createdJobId).eq("user_id", userId);
      }
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, project_settings: failedSettings, shorts: previousChildrenCleaned ? [] : item.shorts }
        : item));
      setError("Gagal memulai pembuatan 7 Shorts: " + message);
    } finally {
      setShortsBusyId("");
    }
  }

  const formatDuration = value => {
    if (value == null) return "—";
    const seconds = Math.round(Number(value));
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  };
  // Short Jadi sudah difilter 9:16 dari tabel Music Story saat pemuatan.
  // Jangan menyaring ulang berdasarkan kategori/jenis workflow di sini.
  const ratioVideos = isLandscapeResults || isPortraitMusicResults
    ? videos
    : activeRatio === "Semua"
      ? videos : videos.filter(video => String(video.aspect_ratio || "").includes(activeRatio));
  const visibleVideos = activeCategory === "Semua"
    ? ratioVideos
    : ratioVideos.filter(video => displayCategory(video.category) === activeCategory);

  async function uploadVideoThumbnail(video, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setThumbnailMessage("");
    const validType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
      || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) { setError("Thumbnail harus berupa JPG, PNG, atau WEBP."); return; }
    if (file.size > 10 * 1024 * 1024) { setError("Ukuran thumbnail maksimal 10 MB."); return; }

    setUploadingThumbnailId(video.id);
    try {
      let uploadFile = file;
      if (file.type === "image/webp" || /\.webp$/i.test(file.name)) {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Browser tidak dapat mengonversi thumbnail WEBP.");
        context.drawImage(bitmap, 0, 0); bitmap.close();
        const pngBlob = await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Konversi thumbnail ke PNG gagal.")), "image/png"));
        uploadFile = new File([pngBlob], file.name.replace(/\.webp$/i, ".png"), { type: "image/png" });
      }
      const safeName = uploadFile.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "thumbnail.png";
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-thumbnails").upload(path, uploadFile, {
        contentType: uploadFile.type || "image/png", upsert: false
      });
      if (storageError) throw storageError;

      const { data: asset, error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "thumbnail", name: uploadFile.name, storage_path: path,
        mime_type: uploadFile.type || null, size_bytes: uploadFile.size, metadata: { original_name: file.name }
      }).select("id").single();
      if (insertError) {
        await supabase.storage.from("gv-thumbnails").remove([path]);
        throw insertError;
      }

      const isMusicStory = video.project_settings?.workflow_type === "music_story" && video.source_project_id;
      const projectTable = isMusicStory ? "gv_music_story_projects" : "gv_video_projects";
      const projectId = isMusicStory ? video.source_project_id : video.id;
      const { error: projectError } = await supabase.from(projectTable)
        .update({ thumbnail_asset_id: asset.id }).eq("id", projectId).eq("user_id", userId);
      if (projectError) {
        await supabase.from("gv_media_assets").delete().eq("id", asset.id).eq("user_id", userId);
        await supabase.storage.from("gv-thumbnails").remove([path]);
        throw projectError;
      }

      const { data: signed, error: signedError } = await supabase.storage.from("gv-thumbnails").createSignedUrl(path, 60 * 60);
      if (signedError) throw signedError;
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, thumbnail_asset_id: asset.id, thumbnailUrl: signed.signedUrl }
        : { ...item, shorts: (item.shorts || []).map(short => short.id === video.id
          ? { ...short, thumbnail_asset_id: asset.id, thumbnailUrl: signed.signedUrl }
          : short) }));
      setThumbnailMessage("Thumbnail berhasil dipasang pada " + (video.project_settings?.workflow_type === "kata_bijak_short" || video.project_settings?.short_index ? "Short." : "video."));
      setOpenMenuId("");
    } catch (uploadError) {
      setError("Gagal mengunggah thumbnail: " + (uploadError?.message || "Silakan coba lagi."));
    } finally {
      setUploadingThumbnailId("");
    }
  }

  async function saveShortEdit() {
    if (!editingShort || shortEditBusy) return;
    if (shortEditFiles.some(file => !file)) { setError("Pilih dua video Flow terlebih dahulu."); return; }
    for (const file of shortEditFiles) {
      if (!String(file.type || "").startsWith("video/") && !/\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
        setError("File latar harus berupa video MP4, MOV, atau WEBM."); return;
      }
      if (file.size > 150 * 1024 * 1024) { setError("Ukuran setiap video maksimal 150 MB."); return; }
    }
    setShortEditBusy(true); setError(""); setShortEditMessage("Mengunggah dua video Flow...");
    const uploaded = [];
    try {
      for (let index = 0; index < 2; index++) {
        const file = shortEditFiles[index];
        const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-") || "flow.mp4";
        const path = userId + "/short-edits/" + crypto.randomUUID() + "-" + safeName;
        const { error: storageError } = await supabase.storage.from("gv-backgrounds").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
        if (storageError) throw storageError;
        const { data: asset, error: assetError } = await supabase.from("gv_media_assets").insert({
          user_id: userId, asset_type: "background", name: file.name, storage_path: path,
          mime_type: file.type || null, size_bytes: file.size,
          metadata: { purpose: "short_edit_flow", short_id: editingShort.id, flow_clip: index + 1 }
        }).select("id").single();
        if (assetError) { await supabase.storage.from("gv-backgrounds").remove([path]); throw assetError; }
        uploaded.push(asset.id);
      }
      const settings = { ...(editingShort.project_settings || {}), short_edit_status: "queued", short_edit_error: null, edit_background_asset_ids: uploaded };
      if (!settings.source_video_path) throw new Error("Video induk sumber tidak ditemukan untuk Short ini.");
      const { error: updateError } = await supabase.from("gv_video_projects").update({ project_settings: settings, render_error: null }).eq("id", editingShort.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({ project_id: editingShort.id, user_id: userId, status: "queued", progress: 0 }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", { body: { project_id: editingShort.id, job_id: job.id } });
      if (dispatchError) throw dispatchError;
      setShortEditMessage("Render ulang berjalan. Audio dan subtitle memakai bagian lagu yang sama.");
      setVideos(current => current.map(parent => ({ ...parent, shorts: (parent.shorts || []).map(short => short.id === editingShort.id ? { ...short, project_settings: settings } : short) })));
      const poll = window.setInterval(async () => {
        try {
          const { data: currentJob, error: pollError } = await supabase.from("gv_render_jobs").select("status,error_message").eq("id", job.id).eq("user_id", userId).maybeSingle();
          if (pollError) throw pollError;
          if (currentJob?.status === "completed") {
            window.clearInterval(poll); setShortEditMessage("Berhasil! Short sudah diperbarui."); await loadVideos(true); setEditingShort(null);
          } else if (currentJob?.status === "failed") {
            window.clearInterval(poll); setError("Render ulang Short gagal: " + (currentJob.error_message || "Silakan coba lagi."));
          }
        } catch (pollError) { window.clearInterval(poll); setError("Gagal memeriksa proses render: " + (pollError?.message || "Silakan coba lagi.")); }
      }, 4000);
    } catch (editError) {
      if (uploaded.length) {
        const { data: assets } = await supabase.from("gv_media_assets").select("id,storage_path").in("id", uploaded).eq("user_id", userId);
        if (assets?.length) { await supabase.storage.from("gv-backgrounds").remove(assets.map(asset => asset.storage_path)); await supabase.from("gv_media_assets").delete().in("id", uploaded).eq("user_id", userId); }
      }
      setError("Gagal memproses edit Short: " + (editError?.message || "Silakan coba lagi."));
    } finally { setShortEditBusy(false); }
  }

  async function deleteShort(parent, short) {
    if (!window.confirm("Hapus Short " + (short.project_settings?.short_index || "") + " saja? Video utama dan Shorts lainnya tidak akan dihapus.")) return;
    setDeletingId(short.id); setError(""); setShortsMessage("");
    try {
      const { error: jobsError } = await supabase.from("gv_render_jobs").delete().eq("project_id", short.id).eq("user_id", userId);
      if (jobsError) throw jobsError;
      if (short.output_path) {
        const { error: storageError } = await supabase.storage.from(short.output_bucket || "gv-rendered-videos").remove([short.output_path]);
        if (storageError) throw storageError;
      }
      const { error: childError } = await supabase.from("gv_video_projects").delete().eq("id", short.id).eq("user_id", userId);
      if (childError) throw childError;
      const nextIds = (parent.project_settings?.shorts_child_ids || []).filter(id => id !== short.id);
      const remainingShorts = (parent.shorts || []).filter(child => child.id !== short.id);
      const allShortsDeleted = remainingShorts.length === 0;
      const nextSettings = {
        ...(parent.project_settings || {}),
        shorts_child_ids: nextIds,
        ...(allShortsDeleted ? {
          shorts_batch_id: null,
          shorts_batch_status: null,
          shorts_batch_progress: 0,
          shorts_batch_completed_count: 0,
          shorts_batch_completed_at: null,
          shorts_batch_error: null
        } : {})
      };
      const { error: parentError } = await supabase.from("gv_video_projects").update({ project_settings: nextSettings }).eq("id", parent.id).eq("user_id", userId);
      if (parentError) throw parentError;
      setVideos(current => current.map(item => item.id === parent.id
        ? { ...item, project_settings: nextSettings, shorts: remainingShorts }
        : item));
      setShortsMessage("Short berhasil dihapus. Video utama dan Shorts lainnya tetap aman.");
    } catch (deleteError) {
      setError("Gagal menghapus Short: " + (deleteError?.message || "Kesalahan tidak diketahui"));
    } finally { setDeletingId(""); }
  }

  async function deleteMusicStoryResult(video) {
    if (!window.confirm('HAPUS PERMANEN "' + (video.title || "Music Story") + '"? Data proyek, thumbnail, dan file MP4 di Google Drive akan ikut dihapus. Tindakan ini tidak dapat dibatalkan.')) return;
    setDeletingId(video.id);
    setError("");
    try {
      const projectId = video.source_project_id;
      const { data: driveResult, error: driveError } = await supabase.functions.invoke("google-drive-oauth-callback", {
        body: { action: "delete_output", project_type: "music_story", project_id: projectId }
      });
      if (driveError || driveResult?.error) throw new Error(driveResult?.error || driveError?.message || "Gagal menghapus file Google Drive.");
      if (video.thumbnail_asset_id) {
        const { data: asset, error: assetError } = await supabase.from("gv_media_assets")
          .select("id,storage_path").eq("id", video.thumbnail_asset_id).eq("user_id", userId).eq("asset_type", "thumbnail").maybeSingle();
        if (assetError) throw assetError;
        if (asset?.storage_path) {
          const { error: storageError } = await supabase.storage.from("gv-thumbnails").remove([asset.storage_path]);
          if (storageError) throw storageError;
        }
        const { error: rowError } = await supabase.from("gv_media_assets").delete()
          .eq("id", video.thumbnail_asset_id).eq("user_id", userId).eq("asset_type", "thumbnail");
        if (rowError) throw rowError;
      }
      const { error: deleteError } = await supabase.from("gv_music_story_projects")
        .delete().eq("id", projectId).eq("user_id", userId);
      if (deleteError) throw deleteError;
      setVideos(current => current.filter(item => item.id !== video.id));
      setShortsMessage("Proyek, thumbnail, dan file MP4 Google Drive berhasil dihapus permanen.");
    } catch (deleteError) {
      setError("Gagal menghapus seluruh hasil: " + (deleteError?.message || "Silakan coba lagi."));
    } finally {
      setDeletingId("");
    }
  }

  async function deleteVideo(video) {
    const shortCount = video.shorts?.length || video.project_settings?.shorts_child_ids?.length || 0;
    if (!window.confirm("HAPUS PERMANEN video 16:9 ini beserta " + shortCount + " Shorts yang terhubung? Data proyek, thumbnail, file MP4 di Supabase Storage, dan file video di Google Drive akan ikut dihapus. Tindakan ini tidak dapat dibatalkan.")) return;
    setDeletingId(video.id);
    setError("");
    setShortsMessage("");
    try {
      const { data: linkedChildren, error: childrenQueryError } = await supabase.from("gv_video_projects")
        .select("id,output_bucket,output_path,thumbnail_asset_id")
        .eq("user_id", userId)
        .contains("project_settings", { parent_project_id: video.id });
      if (childrenQueryError) throw childrenQueryError;

      const knownIds = [
        ...(video.project_settings?.shorts_child_ids || []),
        ...(video.shorts || []).map(short => short.id),
        ...((linkedChildren || []).map(child => child.id))
      ];
      const childIds = [...new Set(knownIds.filter(id => id && id !== video.id))];
      let children = linkedChildren || [];
      if (childIds.length) {
        const { data: allChildren, error: allChildrenError } = await supabase.from("gv_video_projects")
          .select("id,output_bucket,output_path,thumbnail_asset_id")
          .in("id", childIds).eq("user_id", userId);
        if (allChildrenError) throw allChildrenError;
        children = allChildren || [];
      }

      // Hapus file Google Drive milik proyek utama dan seluruh Shorts terkait sebelum menghapus data arsip.
      for (const project of [video, ...children]) {
        if (project.output_bucket !== "google-drive" || !project.output_path) continue;
        const { data: driveResult, error: driveError } = await supabase.functions.invoke("google-drive-oauth-callback", {
          body: { action: "delete_output", project_type: "video", project_id: project.id }
        });
        if (driveError || driveResult?.error) throw new Error(driveResult?.error || driveError?.message || "Gagal menghapus file Google Drive.");
      }

      const allProjectIds = [video.id, ...childIds];
      const { error: jobsError } = await supabase.from("gv_render_jobs")
        .delete().in("project_id", allProjectIds).eq("user_id", userId);
      if (jobsError) throw jobsError;

      const pathsByBucket = {};
      for (const project of [video, ...children]) {
        if (!project.output_path) continue;
        const bucket = project.output_bucket || "gv-rendered-videos";
        if (bucket === "google-drive") continue;
        pathsByBucket[bucket] = [...(pathsByBucket[bucket] || []), project.output_path];
      }
      for (const [bucket, paths] of Object.entries(pathsByBucket)) {
        const { error: removeError } = await supabase.storage.from(bucket).remove([...new Set(paths)]);
        if (removeError) throw removeError;
      }

      const thumbnailIds = [...new Set([video.thumbnail_asset_id, ...children.map(child => child.thumbnail_asset_id)].filter(Boolean))];
      if (thumbnailIds.length) {
        const { data: thumbnails, error: thumbnailQueryError } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        if (thumbnailQueryError) throw thumbnailQueryError;
        const thumbnailPaths = (thumbnails || []).map(asset => asset.storage_path).filter(Boolean);
        if (thumbnailPaths.length) {
          const { error: thumbnailStorageError } = await supabase.storage.from("gv-thumbnails").remove(thumbnailPaths);
          if (thumbnailStorageError) throw thumbnailStorageError;
        }
        const { error: thumbnailRowsError } = await supabase.from("gv_media_assets")
          .delete().in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        if (thumbnailRowsError) throw thumbnailRowsError;
      }

      if (childIds.length) {
        const { error: deleteChildrenError } = await supabase.from("gv_video_projects")
          .delete().in("id", childIds).eq("user_id", userId);
        if (deleteChildrenError) throw deleteChildrenError;
      }
      const { error: projectError } = await supabase.from("gv_video_projects")
        .delete().eq("id", video.id).eq("user_id", userId);
      if (projectError) throw projectError;

      setVideos(current => current.filter(item => item.id !== video.id));
      setOpenMenuId("");
      setShortsMessage("Video utama, " + childIds.length + " Shorts, thumbnail, dan seluruh file Google Drive berhasil dihapus permanen.");
    } catch (deleteError) {
      setError("Gagal menghapus video beserta Shorts: " + (deleteError?.message || "Kesalahan tidak diketahui"));
    } finally {
      setDeletingId("");
    }
  }

  function openSubtitleEditor(video) {
    const words = video.project_settings?.subtitle_words || [];
    if (!words.length) {
      setError("Transkrip subtitle belum tersedia untuk video ini. Buat ulang video satu kali agar sistem menyimpan hasil deteksi lirik.");
      return;
    }
    setSubtitleEditorVideo(video);
    setSubtitleDraft(words.map(word => ({ ...word })));
    setSubtitleProgress("");
    setOpenMenuId("");
  }

  async function saveSubtitleAndRender() {
    if (!subtitleEditorVideo || !subtitleDraft.length || subtitleSaving) return;
    if (subtitleDraft.some(word => !String(word.text || "").trim())) {
      setError("Teks subtitle tidak boleh kosong.");
      return;
    }
    setSubtitleSaving(true);
    setError("");
    setSubtitleProgress("Menyimpan subtitle dan mengantrekan render ulang...");
    try {
      const nextSettings = { ...(subtitleEditorVideo.project_settings || {}), subtitle_words: subtitleDraft };
      const { error: updateError } = await supabase.from("gv_video_projects")
        .update({ project_settings: nextSettings, render_error: null })
        .eq("id", subtitleEditorVideo.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: subtitleEditorVideo.id, user_id: userId, status: "queued", progress: 0 })
        .select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: subtitleEditorVideo.id, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        throw dispatchError;
      }
      setVideos(current => current.map(item => item.id === subtitleEditorVideo.id
        ? { ...item, project_settings: nextSettings } : item));
      setSubtitleProgress("Render ulang berjalan. Video lama tetap tersimpan sampai hasil baru selesai.");
      const projectId = subtitleEditorVideo.id;
      const pollSubtitleJob = async () => {
        const { data: currentJob, error: pollError } = await supabase.from("gv_render_jobs")
          .select("status,error_message").eq("id", job.id).eq("user_id", userId).maybeSingle();
        if (pollError) throw pollError;
        if (currentJob?.status === "completed") {
          setSubtitleProgress("Berhasil! MP4 baru dengan subtitle yang diperbaiki sudah tersimpan.");
          setSubtitleEditorVideo(null);
          await loadVideos(true);
          return true;
        }
        if (currentJob?.status === "failed") throw new Error(currentJob.error_message || "Render ulang gagal.");
        return false;
      };
      const pollTimer = window.setInterval(async () => {
        try {
          if (await pollSubtitleJob()) window.clearInterval(pollTimer);
        } catch (pollError) {
          window.clearInterval(pollTimer);
          setSubtitleProgress("");
          setError("Render ulang gagal: " + (pollError?.message || "Silakan coba lagi."));
        }
      }, 4000);
    } catch (saveError) {
      setSubtitleProgress("");
      setError("Gagal memperbarui subtitle: " + (saveError?.message || "Silakan coba lagi."));
    } finally {
      setSubtitleSaving(false);
    }
  }

  return <section className="content video-results-content">
    {youtubeKitError && <div className="music-message error">{youtubeKitError}</div>}

    {subtitleEditorVideo && <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Edit subtitle video">
      <div className="shorts-crop-dialog">
        <div className="studio-section-title"><span>PERBAIKAN SUBTITLE</span><strong>{subtitleEditorVideo.title}</strong></div>
        <p>Edit teks pada setiap baris. Waktu karaoke tiap kata dipertahankan, jadi jangan menghapus atau menambah baris.</p>
        <div className="subtitle-word-editor">
          {subtitleDraft.map((word, index) => <label key={index}>
            <small>{index + 1} · {Number(word.start).toFixed(2)}s {word.needs_review ? "· ⚠ Perlu diperiksa" : ""}</small>
            <input value={word.text} onChange={event => setSubtitleDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item))} />
            {word.needs_review && <button type="button" className="preview-button" onClick={() => setSubtitleDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, needs_review: false } : item))}>Tandai sudah diperiksa</button>}
          </label>)}
        </div>
        {subtitleProgress && <div className="music-message success">{subtitleProgress}</div>}
        <div className="shorts-crop-actions">
          <button type="button" disabled={subtitleSaving} onClick={() => setSubtitleEditorVideo(null)}>Tutup</button>
          <button type="button" className="studio-render-button" disabled={subtitleSaving || !subtitleDraft.length} onClick={saveSubtitleAndRender}>{subtitleSaving ? "Menyimpan..." : "Simpan & Perbarui MP4"}</button>
        </div>
      </div>
    </div>}
    <div className="music-heading">
      <div><div className="eyebrow">ARSIP PRODUKSI</div><h1>{isLandscapeResults ? <>Video <em>16:9.</em></> : isPortraitMusicResults ? <>Short <em>9:16.</em></> : <>Hasil <em>Video.</em></>}</h1>
        <p>{isLandscapeResults ? "Video utama 16:9, hasil render Music Story dari Google Drive, dan tujuh Shorts anaknya." : isPortraitMusicResults ? "Hasil produksi musik dengan rasio layar 9:16 tersimpan di sini." : "Semua video dari Studio Video tersimpan di sini."}</p></div>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        {isLandscapeResults && <button className="upload-button" type="button" onClick={syncYoutubePlaylists} disabled={syncingPlaylists}>
          {syncingPlaylists ? "Menyamakan..." : "Samakan Playlist YouTube"}
        </button>}
        <button className="upload-button" type="button" onClick={() => loadVideos(true)} disabled={refreshing}>
          {refreshing ? "Memuat..." : "↻ Muat Ulang"}
        </button>
      </div>
    </div>
    {!isLandscapeResults && !isPortraitMusicResults && <div className="video-results-category-tabs video-results-ratio-tabs" role="tablist" aria-label="Filter rasio video">
      {[
        { label: "Semua Rasio", value: "Semua" },
        { label: "16:9", value: "16:9" },
        { label: "9:16", value: "9:16" }
      ].map(option => {
        const count = option.value === "Semua"
          ? videos.length
          : videos.filter(video => String(video.aspect_ratio || "").includes(option.value)).length;
        return <button key={option.value} type="button" role="tab"
          aria-selected={activeRatio === option.value} className={activeRatio === option.value ? "active" : ""}
          onClick={() => setActiveRatio(option.value)}><strong>{option.label} ({count})</strong></button>;
      })}
    </div>}
    {!isPortraitMusicResults && <div className="video-results-category-tabs" role="tablist" aria-label="Filter kategori video">
      {["Semua", ...categories].map(category => {
        const count = category === "Semua"
          ? videos.length
          : videos.filter(video => displayCategory(video.category) === category).length;
        return <button key={category} type="button" role="tab"
          aria-selected={activeCategory === category} className={activeCategory === category ? "active" : ""}
          onClick={() => setActiveCategory(category)}><strong>{category} ({count})</strong></button>;
      })}
    </div>}
    {!isPortraitMusicResults && activeCategory !== "Semua" && <div style={{ margin: "12px 0 18px", padding: "14px 16px", borderRadius: "12px", background: "var(--panel, rgba(127,127,127,.08))", border: "1px solid var(--border, rgba(127,127,127,.18))" }}>
      <strong>{activeCategory}</strong>
      <p style={{ margin: "6px 0 0", lineHeight: 1.6 }}>{PLAYLIST_DESCRIPTIONS[activeCategory] || ""}</p>
    </div>}
    {playlistSyncMessage && <div className="music-message success">{playlistSyncMessage}</div>}
    {error && <div className="music-message error">{error}</div>}
    {thumbnailMessage && <div className="music-message success">{thumbnailMessage}</div>}
    {shortsMessage && <div className="music-message success">{shortsMessage}</div>}
    {loading ? <div className="music-empty">Memuat hasil video...</div> :
      visibleVideos.length === 0 ? <div className="music-empty">
        <div className="empty-note">▶</div><strong>{videos.length ? "Belum ada video dalam kategori ini" : "Belum ada video selesai"}</strong>
        <p>{videos.length ? "Pilih kategori lain untuk melihat video yang tersimpan." : "Video yang berhasil dibuat dari Studio Video akan otomatis muncul di halaman ini."}</p>
      </div> :
      <div className={isLandscapeResults ? "video-results-grid landscape-family-list" : "video-results-grid"}>{visibleVideos.map((video, index) => <article className={"video-result-card " + (String(video.aspect_ratio || "").includes("16:9") ? "is-landscape" : "is-portrait")} key={video.id}>
        <div className={isLandscapeResults ? "video-result-main" : undefined}>
        {video.externalUrl ? <div className="video-result-cover" style={{ position: "relative", display: "block", width: "100%", aspectRatio: String(video.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9", overflow: "hidden", background: "#080808" }}>
          {isPortraitMusicResults ? <video
            src={googleDriveVideoUrl(video.externalUrl)}
            title={"Putar " + (video.title || "Short Getaran Virtual")}
            controls
            playsInline
            preload="metadata"
            style={{ width: "100%", height: "100%", display: "block", objectFit: "contain", background: "#080808" }}
          /> : isLandscapeResults ? (playingVideoId === video.id ? <iframe
            src={googleDrivePreviewUrl(video.externalUrl)}
            title={"Putar " + (video.title || "video Getaran Virtual")}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
            style={{ width: "100%", height: "100%", border: 0, display: "block" }}
          /> : <button type="button" onClick={() => setPlayingVideoId(video.id)}
            aria-label={"Putar " + (video.title || "video Getaran Virtual")}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", padding: 0, border: 0, cursor: "pointer", background: "#080808", color: "#fff" }}>
            {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt={"Thumbnail " + (video.title || "video Getaran Virtual")} loading="lazy"
              style={{ width: "100%", height: "100%", display: "block", objectFit: "cover" }} /> :
              <div className="video-result-placeholder"><span>GETARAN VIRTUAL</span><small style={{ display: "block", marginTop: 8 }}>Video siap diputar</small></div>}
            <span style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: 58, height: 58, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(0,0,0,.72)", color: "#fff", fontSize: 25 }}>▶</span>
          </button>) : <iframe
            src={googleDrivePreviewUrl(video.externalUrl)}
            title={"Putar " + (video.title || "video Getaran Virtual")}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
            style={{ width: "100%", height: "100%", border: 0, display: "block" }}
          />}
          <span className="video-result-status is-completed">SELESAI</span>
        </div> : <div className="video-result-cover" style={{ position: "relative", display: "flex", aspectRatio: String(video.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9", alignItems: "center", justifyContent: "center", overflow: "hidden", background: "#080808" }}>
          <div className="video-result-placeholder"><span>GETARAN VIRTUAL</span></div>
          {video.project_settings?.workflow_type === "music_story" && <span className={"video-result-status " + (video.render_status === "failed" ? "is-failed" : "is-processing")}>
            {video.render_status === "failed" ? "GAGAL" : video.render_status === "queued" ? "MENUNGGU" : "SEDANG RENDER"}
          </span>}
        </div>}
        {video.project_settings?.workflow_type === "music_story" && ["queued", "processing", "failed"].includes(video.render_status) && <div style={{ margin: "12px 0", padding: "12px", borderRadius: "10px", background: "var(--panel, rgba(127,127,127,.08))", border: "1px solid var(--border, rgba(127,127,127,.18))" }}>
          <strong>{video.render_status === "failed" ? "Render gagal" : video.render_status === "queued" ? "Render menunggu antrean" : "Render sedang berjalan"}</strong>
          {video.render_status !== "failed" && <>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: "8px", fontSize: "13px" }}><span>Progres render</span><strong>{Math.max(0, Math.min(100, video.render_progress || 0))}%</strong></div>
            <div style={{ height: "7px", borderRadius: "8px", overflow: "hidden", background: "rgba(127,127,127,.2)", marginTop: "6px" }}><div style={{ height: "100%", width: Math.max(0, Math.min(100, video.render_progress || 0)) + "%", background: "#269b68", transition: "width .3s ease" }}/></div>
          </>}
          {video.render_status === "failed" && video.render_error && <p style={{ margin: "8px 0 0", fontSize: "13px" }}>{video.render_error}</p>}
        </div>}
        {(isFinishedVideoResults || video.project_settings?.workflow_type === "music_story") && <div className={isPortraitMusicResults ? "short-result-actions" : "video-result-actions"}>
          {isFinishedVideoResults && <button type="button" className="video-result-download action-instrument" disabled={youtubeKitBusyId === video.id || (video.project_settings?.workflow_type === "music_story" && video.render_status !== "completed")} onClick={() => createYoutubeKit(video)}>
            {youtubeKitBusyId === video.id ? "Membuat Instrumen YT..." : "✦ Buat Instrumen YT"}
          </button>}
          {video.externalUrl && <>
            <label className="video-result-download action-drive" htmlFor={"thumbnail-upload-" + video.id}>
              {uploadingThumbnailId === video.id ? "Mengunggah Thumbnail..." : "▧ Upload Thumbnail"}
            </label>
            <input id={"thumbnail-upload-" + video.id} className="video-result-file-input" type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              disabled={uploadingThumbnailId === video.id}
              onChange={event => uploadVideoThumbnail(video, event)} />
          </>}
          {isFinishedVideoResults && video.render_status !== "failed" && <button type="button" className="video-result-download action-upload" disabled={youtubeUploadBusyId === video.id} onClick={() => uploadVideoDirectlyToYoutube(video)}>{youtubeUploadBusyId === video.id ? "Mengunggah ke YouTube..." : "↑ Upload ke YouTube"}</button>}
          {video.project_settings?.workflow_type === "music_story" && <button className="video-result-download action-delete" type="button"
            disabled={deletingId === video.id}
            onClick={() => deleteMusicStoryResult(video)}>{deletingId === video.id ? "Menghapus..." : "Hapus dari daftar"}</button>}
        </div>}
        {!video.externalUrl && video.videoUrl && <button className="video-result-download video-result-subtitle-edit" type="button"
          onClick={() => openSubtitleEditor(video)}>✎ Edit Subtitle</button>}
          {!video.externalUrl && video.videoUrl && <button className="video-result-download" type="button"
            onClick={() => downloadMp4Direct(video.videoUrl, video.output_path?.split("/").pop() || (video.title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".mp4").catch(error => window.alert(error.message))}>↓ Download MP4</button>}
            {!video.externalUrl && <button className="shorts-create-button" type="button"
              disabled={shortsBusyId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status) || (video.project_settings?.shorts_batch_status === "completed" && (video.shorts?.length || 0) === 7) || Number(video.output_duration_seconds || 0) < 110}              onClick={() => openShortsCropModal(video)}>
              {shortsBusyId === video.id ? "Menyiapkan..." :
                video.project_settings?.shorts_batch_status === "queued" || video.project_settings?.shorts_batch_status === "processing"
                  ? "Sedang membuat " + Number(video.project_settings?.shorts_batch_completed_count || 0) + "/7 Shorts..."
                  : video.project_settings?.shorts_batch_status === "completed" && (video.shorts?.length || 0) === 7 ? "✓ 7 Shorts selesai"
                  : video.project_settings?.shorts_batch_status === "failed" ? "↻ Coba Lagi Buat 7 Shorts"
                  : "▶ Buat 7 Shorts"}
            </button>}
          {!video.externalUrl && <div className="video-result-management-actions">
            <label className="video-result-management-item" htmlFor={"thumbnail-upload-" + video.id}>
              {uploadingThumbnailId === video.id ? "Mengunggah..." : "▧ Upload Thumbnail"}
            </label>
            <input id={"thumbnail-upload-" + video.id} className="video-result-file-input" type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              disabled={uploadingThumbnailId === video.id}
              onChange={event => uploadVideoThumbnail(video, event)} />
            <button type="button" className="video-result-management-item" onClick={() => onEdit(video)}>✎ Edit video</button>
            {video.shorts?.length > 0 && <button className="shorts-folder-toggle video-result-management-item" type="button"
              onClick={() => setExpandedShortsId(current => current === video.id ? "" : video.id)}>
              ▣ Folder 7 Shorts ({video.shorts.length}/7) {expandedShortsId === video.id ? "−" : "+"}
            </button>}
            <button type="button" className="video-result-management-item danger" disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)} onClick={() => deleteVideo(video)}>
              {deletingId === video.id ? "Menghapus..." : "⌫ Hapus video"}
            </button>
          </div>}
        </div>
        <div className="video-result-info">
          <div className="video-result-actions">
          </div>
          <span className="video-result-category">{displayCategory(video.category)}</span>
          <span>{formatDuration(video.output_duration_seconds)} · {new Date(video.created_at || video.updated_at).toLocaleDateString("id-ID")}</span>
          {video.render_error && <span className="video-result-error">{video.render_error}</span>}
          {isFinishedVideoResults && openYoutubeKitIds.includes(video.id) && <section className="youtube-kit-inline" aria-label="Paket publikasi YouTube">
            <div className="youtube-kit-inline-heading"><strong>PAKET PUBLIKASI YOUTUBE</strong><span>{youtubeKits[video.id]?.videoTitle || video.title}</span></div>
            <label>Judul YouTube<input maxLength={100} value={youtubeKits[video.id]?.title || ""} onChange={event => setYoutubeKits(current => ({ ...current, [video.id]: { ...current[video.id], title: event.target.value } }))} /></label>
            <label>Deskripsi YouTube<textarea rows={7} value={youtubeKits[video.id]?.description || ""} onChange={event => setYoutubeKits(current => ({ ...current, [video.id]: { ...current[video.id], description: event.target.value } }))} /></label>
            <label>Tag YouTube ({(youtubeKits[video.id]?.tags || "").length}/500 karakter)<textarea rows={3} maxLength={500} value={youtubeKits[video.id]?.tags || ""} onChange={event => setYoutubeKits(current => ({ ...current, [video.id]: { ...current[video.id], tags: event.target.value.slice(0, 500) } }))} /></label>
            <label>Playlist YouTube<input value={youtubeKits[video.id]?.playlist || ""} onChange={event => setYoutubeKits(current => ({ ...current, [video.id]: { ...current[video.id], playlist: event.target.value } }))} /></label>
            <label>🗓️ Tanggal & Jam Tayang YouTube (WIB)<input type="datetime-local" value={youtubeKits[video.id]?.publishAt || ""} onChange={event => setYoutubeKits(current => ({ ...current, [video.id]: { ...current[video.id], publishAt: event.target.value } }))} /></label>
            <small>Jika tanggal dan jam diisi, Getaran Virtual mengunggah video sebagai Privat dan mengirim jadwal tayang ke YouTube secara otomatis. Jika dikosongkan, video langsung dipublikasikan.</small>
            <button type="button" className="primary-button" onClick={() => saveYoutubeKit(video.id)} disabled={youtubeKitSaving}>
              {youtubeKitSaving ? "Menyimpan..." : "💾 Simpan Perubahan"}
            </button>
            {youtubeKitNotice && <div className="music-message success">{youtubeKitNotice}</div>}
            {youtubeKitError && <div className="music-message error">{youtubeKitError}</div>}
            {youtubeUploadBusyId === video.id && <div className="music-message" role="status" aria-live="polite">{youtubeUploadProgress || "Upload sedang berjalan..."}</div>}
            {youtubeUploadMessage && youtubeUploadBusyId === video.id && <div className="music-message success" role="status">{youtubeUploadMessage}</div>}
            {youtubeUploadError && youtubeUploadBusyId === video.id && <div className="music-message error" role="alert">{youtubeUploadError}</div>}
          </section>}

          {isLandscapeResults && video.aspect_ratio === "16:9" && !video.externalUrl && <div className="shorts-folder-panel">
            {Number(video.output_duration_seconds || 0) < 110
              ? <small>Minimal durasi video induk 1 menit 45 detik agar tujuh Shorts tidak mengulang bagian waktu.</small>
              : <small>Audio dari video induk · satu video latar dipotong manual untuk semua Shorts · subtitle dibuat ulang.</small>}
            {video.project_settings?.shorts_batch_error && video.project_settings?.shorts_batch_status === "failed"
              && <small className="shorts-folder-error">{video.project_settings.shorts_batch_error}</small>}
            {(isLandscapeResults || expandedShortsId === video.id) && video.shorts?.length > 0 && <div className={isLandscapeResults ? "shorts-folder-grid landscape-shorts-row" : "shorts-folder-grid"}>
              {video.shorts.map(short => <div className="shorts-child-card" key={short.id}>
                <div className="shorts-child-media" style={{ position: "relative", width: "100%", aspectRatio: "9 / 16", overflow: "hidden", borderRadius: "8px", background: "#111" }}>
                  {short.videoUrl ? <video id={"short-video-" + short.id} className="shorts-child-video" src={short.videoUrl} poster={short.thumbnailUrl || undefined} playsInline preload="metadata" onEnded={() => setPlayingShortId("")} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : short.thumbnailUrl ? <img src={short.thumbnailUrl} alt={"Thumbnail Short " + (short.project_settings?.short_index || "")} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div className="shorts-child-placeholder">VIDEO SHORT {short.project_settings?.short_index || ""}</div>}
                  {short.videoUrl && <button type="button" aria-label={playingShortId === short.id ? "Jeda Short" : "Putar Short"} onClick={() => { const player = document.getElementById("short-video-" + short.id); if (!player) return; if (playingShortId === short.id) { player.pause(); setPlayingShortId(""); } else { document.querySelectorAll(".shorts-child-video").forEach(item => item.pause()); player.play().then(() => setPlayingShortId(short.id)).catch(() => setError("Video Short tidak dapat diputar.")); } }} style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: "52px", height: "52px", border: "0", borderRadius: "50%", background: "rgba(0,0,0,.72)", color: "#fff", fontSize: "22px", cursor: "pointer", display: "grid", placeItems: "center" }}>{playingShortId === short.id ? "Ⅱ" : "▶"}</button>}
                </div>
                <strong>Short {short.project_settings?.short_index || ""}</strong>
                <p>{short.quote_text}</p>
                <small>{formatDuration(short.output_duration_seconds)} · {Number(short.project_settings?.source_start_seconds || 0).toFixed(1)}–{Number(short.project_settings?.source_end_seconds || 0).toFixed(1)} detik pada video induk</small>
                <div className="shorts-child-actions">
                  <label className="video-result-management-item" htmlFor={"short-thumbnail-upload-" + short.id}
                    style={{ cursor: uploadingThumbnailId === short.id ? "wait" : "pointer", opacity: uploadingThumbnailId === short.id ? 0.65 : 1 }}>
                    {uploadingThumbnailId === short.id ? "Mengunggah..." : "＋ Add Thumbnail"}
                  </label>
                  <input id={"short-thumbnail-upload-" + short.id} className="video-result-file-input" type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    disabled={uploadingThumbnailId === short.id}
                    onChange={event => uploadVideoThumbnail(short, event)} />
                  <button type="button" onClick={() => onPublish?.(short)}>↗ Kirim ke YouTube</button>
                  <button type="button" onClick={() => openShortEdit(short)}>✎ Edit</button>{short.videoUrl && <button type="button" onClick={() => downloadMp4Direct(short.videoUrl, short.output_path?.split("/").pop() || "getaran-short.mp4").catch(error => window.alert(error.message))}>↓ Unduh</button>}
                  <button type="button" className="danger" disabled={deletingId === short.id} onClick={() => deleteShort(video, short)}>{deletingId === short.id ? "Menghapus..." : "Hapus Short"}</button>
                </div>
              </div>)}
            </div>}
          </div>}
          {isLandscapeResults && !video.externalUrl && <button type="button"
            disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)}
            title={["queued", "processing"].includes(video.project_settings?.shorts_batch_status) ? "Tunggu proses pembuatan Shorts selesai sebelum menghapus." : "Hapus video 16:9 beserta semua Shorts"}
            onClick={() => deleteVideo(video)}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", marginTop: "4px", padding: "7px 8px", border: "1px solid #b42318", borderRadius: "6px", background: "#b42318", color: "#fff", fontSize: "8px", fontWeight: 700, cursor: "pointer", opacity: deletingId === video.id ? 0.65 : 1 }}>
            {deletingId === video.id ? "Menghapus video + Shorts..." : "⌫ HAPUS VIDEO 16:9 + SEMUA SHORTS"}
          </button>}
        </div>
      </article>)}</div>}
    {editingShort && <div className="shorts-crop-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !shortEditBusy) setEditingShort(null); }}>
      <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Edit video Short">
        <div className="shorts-crop-heading"><div><span>EDIT SHORT</span><h2>Ganti dua video latar Flow</h2><p>Audio lagu dan subtitle tetap mengikuti bagian Short yang sama.</p></div><button type="button" aria-label="Tutup" disabled={shortEditBusy} onClick={() => setEditingShort(null)}>×</button></div>
        <div className="shorts-crop-controls"><strong>Short {editingShort.project_settings?.short_index || ""}</strong><p>Unggah dua klip Flow berbeda, masing-masing 8 detik dan seamless loop.</p>
          {[0,1].map(index => <label key={index} style={{display:"block",marginTop:14}}><strong>Video Flow {index + 1} · 8 detik</strong><input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={shortEditBusy} onChange={event => setShortEditFiles(current => current.map((file,i) => i === index ? event.target.files?.[0] || null : file))} /><small>{shortEditFiles[index]?.name || "Belum ada video dipilih"}</small></label>)}
          {shortEditMessage && <p>{shortEditMessage}</p>}
        </div>
        <div className="shorts-crop-actions"><button type="button" disabled={shortEditBusy} onClick={() => setEditingShort(null)}>Batal</button><button type="button" className="shorts-crop-confirm" disabled={shortEditBusy || shortEditFiles.some(file => !file)} onClick={saveShortEdit}>{shortEditBusy ? "Memproses..." : "Simpan & Render Ulang"}</button></div>
      </div>
    </div>}
    {shortsCropVideo && <div className="shorts-crop-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) { setShortsCropVideo(null); setShortsCropUrl(""); }
    }}>
      <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Potong video latar Shorts">
        <div className="shorts-crop-heading">
          <div><span>LANGKAH SEBELUM RENDER</span><h2>Potong video latar 9:16</h2><p>Satu video bergerak ini dipakai untuk ketujuh Shorts.</p></div>
          <button type="button" aria-label="Tutup" onClick={() => { setShortsCropVideo(null); setShortsCropUrl(""); }}>×</button>
        </div>
        <div className="shorts-crop-workspace">
          <div className="shorts-crop-preview-wrap"><div className="shorts-crop-preview">
            <video src={shortsCropUrl} controls muted playsInline loop style={{ objectPosition: String(shortsCropCenter) + "% center" }} />
            <span>PRATINJAU 9:16</span>
          </div></div>
          <div className="shorts-crop-controls">
            <strong>{shortsCropVideo.title}</strong>
            <p>Geser bingkai ke kiri atau kanan sampai subjek berada di posisi yang kamu inginkan. Gerakan video tetap dipertahankan.</p>
            <label htmlFor="shorts-crop-position">Posisi potongan horizontal</label>
            <input id="shorts-crop-position" type="range" min="0" max="100" value={shortsCropCenter} onChange={event => setShortsCropCenter(Number(event.target.value))} />
            <div className="shorts-crop-range-labels"><span>Kiri</span><strong>{shortsCropCenter}%</strong><span>Kanan</span></div>
            <small>Potongan yang sama digunakan pada semua 7 Shorts. Audio dan subtitle dibuat terpisah dari video induk.</small>
          </div>
        </div>
        <div className="shorts-crop-actions">
          <button type="button" className="shorts-crop-cancel" onClick={() => { setShortsCropVideo(null); setShortsCropUrl(""); }}>Batal</button>
          <button type="button" className="shorts-crop-confirm" disabled={Boolean(shortsBusyId)} onClick={() => {
            const selected = shortsCropVideo; const center = shortsCropCenter;
            setShortsCropVideo(null); setShortsCropUrl(""); createShortsBatch(selected, center);
          }}>Gunakan potongan ini & Buat 7 Shorts</button>
        </div>
      </div>
    </div>}
  </section>;
}



function CafeSessionLyrics({ userId }) {
  const lyricsKey = "gv-cafe-session-lyrics-v1-" + userId;
  const [lyrics,setLyrics]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(lyricsKey)||"{}");
      if(typeof saved==="string") return saved;
      if(saved.full) return saved.full;
      return ["intro","verse1","chorus","verse2","outro"].map(key=>saved[key]||"").filter(Boolean).join("\n\n");
    } catch { return ""; }
  });
  useEffect(()=>{
    try { localStorage.setItem(lyricsKey,JSON.stringify({full:lyrics})); } catch {}
    window.dispatchEvent(new Event("gv-cafe-session-lyrics-updated"));
  },[lyrics,lyricsKey]);
  return <section className="cafe-lyrics-panel">
    <div className="section-heading"><div><span className="eyebrow">ACUAN LAGU</span><h2>Lirik Lagu</h2></div><span className="setup-tag"><i/> Tersimpan otomatis</span></div>
    <p className="cafe-storage-note">Tempel seluruh lirik lagu dalam satu kolom, dari awal sampai akhir. Tidak perlu dipisah menjadi intro, verse, chorus, bridge, atau outro.</p>
    <label className="cafe-clip-card cafe-full-lyrics"><strong>Lirik lengkap</strong><textarea rows={18} value={lyrics} onChange={event=>setLyrics(event.target.value)} placeholder="Tempel seluruh lirik lagu di sini..."/></label>
    <div className="bottom-note"><div className="note-icon">♫</div><div><strong>Satu lirik untuk satu lagu</strong><p>Seluruh lirik disimpan sebagai satu acuan dan tidak dibagi berdasarkan lima klip render.</p></div></div>
  </section>;
}


function CafeSessionRender({ userId }) {
  const [title,setTitle]=useState("");
  const [audio,setAudio]=useState(null);
  const [clips,setClips]=useState(Array(5).fill(null));
  const [introSeconds,setIntroSeconds]=useState("12");
  const [busy,setBusy]=useState(false);
  const [driveBusy,setDriveBusy]=useState(false);
  const [driveConnection,setDriveConnection]=useState({connected:false,google_email:""});
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [jobs,setJobs]=useState([]);
  const [outputUrl,setOutputUrl]=useState("");
  const [retryingJobId,setRetryingJobId]=useState("");
  const lyricsKey="gv-cafe-session-lyrics-v1-"+userId;
  const [lyrics,setLyrics]=useState(()=>{try{const saved=JSON.parse(localStorage.getItem(lyricsKey)||"{}");return typeof saved==="string"?saved:(saved.full||["intro","verse1","chorus","verse2","outro"].map(key=>saved[key]||"").filter(Boolean).join("\n\n"));}catch{return "";}});
  const bucket="gv-cafe-session-assets";
  const voiceType="stage_solo";
  const requiredClipIndexes=[0,1,2,3,4];
  const clipNames=["01 · Panggung & Penonton — Intro Instrumental","02 · Verse 1 & Pre-Chorus — Senyum di Balik Sepi","03 · Chorus — Lelaki yang Tak Pernah Menangis","04 · Verse 2 & Bridge — Aku Ingin Mendengar Ceritamu","05 · Penutup Instrumental — Aku Sudah Jatuh Hati"];

  async function loadDriveConnection(){
    const {data,error:statusError}=await supabase.functions.invoke("google-drive-oauth-callback",{body:{action:"status"}});
    if(!statusError&&data)setDriveConnection({connected:Boolean(data.connected),google_email:data.google_email||""});
  }
  async function connectDrive(){
    setDriveBusy(true);setError("");setNotice("Membuka persetujuan Google Drive...");
    const {data,error:connectError}=await supabase.functions.invoke("google-drive-oauth-callback",{body:{action:"start"}});
    if(connectError||!data?.auth_url){
      setError("Gagal memulai koneksi Google Drive: "+(data?.error||connectError?.message||"URL persetujuan tidak tersedia."));
      setNotice("");setDriveBusy(false);return;
    }
    window.location.assign(data.auth_url);
  }
  async function loadJobs(){
    const {data,error:loadError}=await supabase.from("gv_cafe_render_jobs")
      .select("id,title,status,progress,lipsync_status,lipsync_progress,output_path,output_url,error_message,created_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).limit(10);
    if(!loadError)setJobs(data||[]);
  }
  useEffect(()=>{
    const syncLyrics=()=>{try{const saved=JSON.parse(localStorage.getItem(lyricsKey)||"{}");setLyrics(typeof saved==="string"?saved:(saved.full||["intro","verse1","chorus","verse2","outro"].map(key=>saved[key]||"").filter(Boolean).join("\n\n")));}catch{setLyrics("");}};
    syncLyrics();window.addEventListener("gv-cafe-session-lyrics-updated",syncLyrics);
    return ()=>window.removeEventListener("gv-cafe-session-lyrics-updated",syncLyrics);
  },[lyricsKey]);
  useEffect(()=>{
    loadJobs();loadDriveConnection();
    const params=new URLSearchParams(window.location.search);
    const driveStatus=params.get("drive");
    if(driveStatus==="connected")setNotice("Google Drive berhasil dihubungkan. Hasil render akan disimpan ke GV/Cafe Session/Video Hasil Render.");
    if(driveStatus==="error")setError("Koneksi Google Drive gagal: "+(params.get("drive_message")||"Silakan coba lagi."));
    if(driveStatus){params.delete("drive");params.delete("drive_message");const q=params.toString();window.history.replaceState({},"",window.location.pathname+(q?"?"+q:"")+window.location.hash);}
  },[userId]);
  useEffect(()=>{const timer=window.setInterval(()=>{loadJobs();loadDriveConnection();},10000);return ()=>window.clearInterval(timer);},[userId]);
  async function startRender(){
    setError("");setNotice("");setOutputUrl("");
    if(!driveConnection.connected){setError("Hubungkan Google Drive terlebih dahulu.");return;}
    if(!title.trim()){setError("Isi judul lagu terlebih dahulu.");return;}
    if(!audio){setError("Pilih file audio lagu.");return;}
    if(requiredClipIndexes.some(index=>!clips[index])){setError("Lengkapi semua 5 klip Flow sesuai urutan: intro, Verse 1 & Pre-Chorus, Chorus, Verse 2 & Bridge, dan penutup instrumental.");return;}
    if(!audio.type.startsWith("audio/")&&!/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(audio.name)){setError("File lagu harus berupa audio.");return;}
    const invalid=clips.find(file=>file&& !file.type.startsWith("video/")&&!/\.(mp4|mov|webm|m4v)$/i.test(file.name));
    if(invalid){setError("Semua klip harus berupa video MP4, MOV, atau WebM.");return;}
    setBusy(true);
    const safe=(name)=>name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"-").replace(/^-+|-+$/g,"")||"media";
    const base=userId+"/"+crypto.randomUUID();
    try{
      setNotice("Mengunggah audio lagu...");
      const audioPath=base+"/audio-"+safe(audio.name);
      const audioUpload=await supabase.storage.from(bucket).upload(audioPath,audio,{contentType:audio.type||"audio/mpeg",upsert:false});
      if(audioUpload.error)throw audioUpload.error;
      const clipPaths=[];
      for(let i=0;i<clips.length;i++){
        if(!requiredClipIndexes.includes(i)){
          // Isi slot yang tidak dipakai pada mode suara ini dengan klip 1
          // agar format lima path lama tetap kompatibel tanpa upload tambahan.
          clipPaths.push(clipPaths[1]||clipPaths[0]);
          continue;
        }
        setNotice("Mengunggah klip Flow "+(i+1)+" dari 5...");
        const path=base+"/clip-"+String(i+1).padStart(2,"0")+"-"+safe(clips[i].name);
        const result=await supabase.storage.from(bucket).upload(path,clips[i],{contentType:clips[i].type||"video/mp4",upsert:false});
        if(result.error)throw result.error;
        clipPaths.push(path);
      }
      setNotice("Menyimpan antrean render Panggung Session...");
      const {data:job,error:insertError}=await supabase.from("gv_cafe_render_jobs").insert({
        user_id:userId,title:title.trim(),audio_path:audioPath,clip_paths:{clips:clipPaths,intro_seconds:Math.max(0,Math.min(180,Number(introSeconds)||0)),voice_type:voiceType},status:"queued",progress:0,lipsync_status:"skipped",lipsync_progress:100,lipsync_error:null
      }).select("id").single();
      if(insertError)throw insertError;
      setNotice("Memanggil worker render khusus Panggung Session...");
      const {data:dispatchData,error:dispatchError}=await supabase.functions.invoke("dispatch-cafe-render",{body:{job_id:job.id}});
      if(dispatchError||dispatchData?.error)throw new Error(dispatchData?.error||dispatchError?.message||"Worker belum berhasil dipanggil.");
      setNotice("Render Panggung Session masuk antrean. Hasil akhir akan disimpan ke Google Drive.");
      setAudio(null);setClips(Array(5).fill(null));
      await loadJobs();
    }catch(err){
      setError("Gagal memulai render: "+(err?.message||"Kesalahan tidak diketahui")+". Jika antrean sudah tersimpan, periksa status render sebelum mengulang.");
    }finally{setBusy(false);}
  }
  async function retryRender(job){
    if(!driveConnection.connected){setError("Hubungkan Google Drive terlebih dahulu sebelum memulihkan render.");return;}
    setRetryingJobId(job.id);setError("");setNotice("Memulihkan antrean render "+job.title+"...");
    const {data:requeued,error:resetError}=await supabase.rpc("gv_cafe_requeue_render_job",{p_job_id:job.id});
    if(resetError||!requeued){setError("Gagal memulihkan antrean: "+(resetError?.message||"Job tidak lagi berstatus gagal atau tidak ditemukan."));setNotice("");setRetryingJobId("");return;}
    const {data:dispatchData,error:dispatchError}=await supabase.functions.invoke("dispatch-cafe-render",{body:{job_id:job.id}});
    if(dispatchError||dispatchData?.error){
      const message=dispatchData?.error||dispatchError?.message||"Worker belum berhasil dipanggil.";
      await supabase.from("gv_cafe_render_jobs").update({status:"failed",error_message:message}).eq("id",job.id).eq("user_id",userId);
      setError("Gagal menjalankan ulang render: "+message);setNotice("");setRetryingJobId("");await loadJobs();return;
    }
    setNotice("Render "+job.title+" berhasil dimasukkan kembali ke antrean. Hasil akhirnya akan langsung disimpan ke Google Drive.");
    setRetryingJobId("");await loadJobs();
  }
  async function openOutput(job){
    if(job.output_url){setOutputUrl(job.output_url);return;}
    setError("Tautan Google Drive hasil render belum tersedia. Muat ulang riwayat beberapa saat lagi.");
  }
  return <div className="cafe-render-layout">
    <div className="cafe-render-editor">
      <div className="section-heading"><div><span className="eyebrow">WORKER TERPISAH</span><h2>Render Video Panggung Session</h2></div><span className="setup-tag"><i/> FFmpeg · 16:9</span></div>
      <p className="cafe-storage-note">Satu personel: penyanyi perempuan sekaligus gitaris. Gunakan kelima klip sesuai urutan adegan: klip 1 intro instrumental, klip 2 Verse 1 & Pre-Chorus, klip 3 Chorus, klip 4 Verse 2 & Bridge, dan klip 5 penutup instrumental 8 detik. Semua klip wajib dan harus memakai tiga gambar master dengan identitas, lokasi, posisi, serta framing yang konsisten. LipSync tidak memakai Colab atau LatentSync karena gerak bibir sudah dibuat langsung pada video Flow.</p>
      <div className="bottom-note"><div className="note-icon">♫</div><div><strong>Render Panggung Session — satu penyanyi</strong><p>Tidak ada keyboardist, mode duet, atau worker GPU tambahan. Klip 2, 3, dan 4 adalah bagian lagu yang berbeda, bukan sudut kamera alternatif; pertahankan komposisi wide shot frontal yang sama pada ketiganya.</p></div></div><div className="cafe-drive-connect">
        <div><strong>Google Drive</strong><small>{driveConnection.connected?"Terhubung: "+driveConnection.google_email:"Belum terhubung"}</small><small>Folder tujuan: GV / Cafe Session / Video Hasil Render</small></div>
        <button type="button" disabled={driveBusy} onClick={connectDrive}>{driveBusy?"Menghubungkan...":driveConnection.connected?"Hubungkan Ulang Google Drive":"Hubungkan Google Drive"}</button>
      </div>
      <label className="cafe-render-field">Judul lagu<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Masukkan judul lagu"/></label>
      <label className="cafe-render-field">Audio lagu (MP3 / WAV / M4A)<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={e=>setAudio(e.target.files?.[0]||null)}/>{audio&&<small>{audio.name}</small>}</label>
      <div className="cafe-render-field"><strong>Personel / jenis suara</strong><p>Satu penyanyi perempuan sekaligus gitaris. Tidak ada pilihan keyboardist atau duet.</p></div>
      <label className="cafe-render-field">Durasi intro sebelum pemain mulai bernyanyi (detik)<input type="number" min="0" max="180" step="1" value={introSeconds} onChange={e=>setIntroSeconds(e.target.value)}/><small>Contoh 12 detik. Klip 1 mengisi intro; klip 2–4 diputar berurutan untuk bagian tengah lagu; klip 5 mengisi 8 detik terakhir sebagai penutup instrumental.</small></label>
      {lyrics.trim()&&<div className="cafe-render-field"><strong>Lirik lagu lengkap</strong><p style={{whiteSpace:"pre-wrap"}}>{lyrics}</p></div>}<div className="cafe-render-clip-grid">{clipNames.map((name,index)=><label className="cafe-render-field" key={name}><span>{name}</span><input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v" onChange={e=>setClips(current=>current.map((file,i)=>i===index?(e.target.files?.[0]||null):file))}/><small>{clips[index]?.name||"Belum dipilih"}</small></label>)}</div>
      <div className="cafe-render-actions"><button type="button" disabled={busy||!driveConnection.connected} onClick={startRender}>{busy?"Menyiapkan render...":"Mulai Render Panggung Session"}</button></div>
      {notice&&<p className="cafe-flow-notice">{notice}</p>}
      {error&&<div className="publication-feedback error">{error}</div>}
      {outputUrl&&<div className="cafe-render-output"><strong>Hasil render siap</strong><video controls playsInline preload="metadata" src={outputUrl} style={{width:"100%",maxHeight:"520px",background:"#000",borderRadius:"12px"}}/><a href={outputUrl} target="_blank" rel="noreferrer">Buka / Unduh MP4</a></div>}
    </div>
    <aside className="cafe-render-history"><div className="section-heading"><div><span className="eyebrow">ANTREAN KHUSUS</span><h2>Riwayat Render</h2></div><button type="button" onClick={loadJobs}>Muat ulang</button></div>
      {jobs.length?jobs.map(job=><article className="cafe-render-job" key={job.id}><strong>{job.title}</strong><span className={"publication-status "+job.status}>{({queued:"Menunggu",processing:"Diproses",completed:"Selesai",failed:"Gagal"})[job.status]||job.status}</span><div className="cafe-render-progress"><i style={{width:Math.max(0,Math.min(100,job.progress||0))+"%"}}/></div><small>{job.status==="completed"?"Video tersimpan di Google Drive":job.status==="failed"?(job.error_message||"Render gagal"):job.lipsync_status==="processing"?("LatentSync GPU "+(job.lipsync_progress||0)+"% · Render "+(job.progress||0)+"%"):job.lipsync_status==="queued"?"Menunggu worker render":job.lipsync_status==="skipped"?"Gerak bibir mengikuti video Flow — tanpa worker LipSync":("Progress "+(job.progress||0)+"%")}</small>{job.status==="completed"&&<button type="button" onClick={()=>openOutput(job)}>Buka hasil MP4</button>}{job.status==="failed"&&<button type="button" disabled={!!retryingJobId||!driveConnection.connected} onClick={()=>retryRender(job)}>{retryingJobId===job.id?"Memulihkan...":"Pulihkan & Render Ulang"}</button>}</article>):<div className="publication-empty">Belum ada riwayat render Cafe Session.</div>}
    </aside>
  </div>;
}

const CAFE_SCENE_PRESETS = {
  "Panggung kafe": {
    description: "Pertunjukan akustik di dalam kafe yang hangat dan nyaman, dengan meja pelanggan di sekitar area panggung.",
    stage: "Panggung kayu rendah di dalam ruangan, backdrop kayu, mikrofon pada stand di tengah, lampu gantung hangat, dinding bata, tanaman hias, dan meja penonton di sisi kiri serta kanan.",
    lighting: "Lampu gantung warm white dan lampu panggung amber lembut; wajah penyanyi dan gitar tetap terang dan jelas.",
    audience: "Pelanggan duduk santai di meja kafe, menikmati musik, beberapa tersenyum dan bertepuk tangan."
  },
  "Panggung trotoar": {
    description: "Pertunjukan musik jalanan di area pedestrian perkotaan, terbuka dan berada di tepi trotoar.",
    stage: "Area tampil sederhana setinggi permukaan trotoar, tanpa panggung kayu tinggi, dengan satu mikrofon, speaker kecil, dan latar toko serta gedung kota.",
    lighting: "Cahaya alami sore menjelang malam dengan lampu jalan dan cahaya etalase toko.",
    audience: "Pejalan kaki berhenti menonton dari tepi trotoar; sebagian merekam dengan ponsel tanpa menghalangi penyanyi."
  },
  "Panggung hajatan": {
    description: "Panggung hiburan acara hajatan keluarga di halaman atau area tenda resepsi warga.",
    stage: "Panggung portabel berkarpet dengan backdrop dekorasi pesta, rangka tenda, dua speaker di sisi panggung, dan mikrofon pada stand.",
    lighting: "Lampu pesta warna-warni yang tertata rapi dengan cahaya utama terang pada penyanyi.",
    audience: "Tamu hajatan duduk di kursi berbaris menghadap panggung, menikmati hiburan dengan suasana akrab."
  },
  "Panggung aula": {
    description: "Pertunjukan musik di dalam aula serbaguna yang luas dengan susunan kursi penonton menghadap panggung.",
    stage: "Panggung permanen sedikit lebih tinggi, backdrop polos atau panel aula, tirai samping, mikrofon pada stand, dan speaker di kedua sisi.",
    lighting: "Lampu panggung putih hangat dari depan dengan pencahayaan ruangan yang merata.",
    audience: "Penonton duduk rapi di kursi-kursi aula, fokus menyaksikan penampilan."
  },
  "Panggung taman": {
    description: "Pertunjukan musik santai di taman terbuka dengan pepohonan dan ruang hijau di sekelilingnya.",
    stage: "Panggung kecil terbuka dari platform kayu sederhana, tanpa dinding ruangan, dengan pepohonan, tanaman, dan lampu taman sebagai latar.",
    lighting: "Cahaya senja alami berpadu lampu taman warm white yang lembut.",
    audience: "Pengunjung taman duduk di bangku atau kursi santai menghadap panggung, menikmati musik di ruang terbuka."
  },
  "Panggung konser": {
    description: "Pertunjukan musik di panggung konser luar ruang dengan area penonton yang luas.",
    stage: "Panggung konser lebar dan tinggi dengan backdrop LED besar, rangka truss, speaker line array di sisi panggung, dan mikrofon pada stand.",
    lighting: "Sorot lampu panggung terarah dengan kombinasi warna konser, sementara wajah penyanyi tetap terlihat jelas.",
    audience: "Penonton berdiri di depan panggung dalam area konser, menikmati pertunjukan dan mengangkat tangan secara natural."
  }
};

function CafeSessionStudio({ userId }) {
  const [activeTab, setActiveTab] = useState("Personil");
  const [songTitle, setSongTitle] = useState("");
  const [clipPrompts, setClipPrompts] = useState([]);
  const [clipNotice, setClipNotice] = useState("");
  const storageKey = "gv-cafe-session-v1-" + userId;
  const masterReferenceKey = "gv-cafe-master-references-v1-" + userId;
  const [masterReferences, setMasterReferences] = useState({});
  useEffect(() => {
    function readMasterReferences() {
      try { setMasterReferences(JSON.parse(localStorage.getItem(masterReferenceKey) || "{}")); }
      catch { setMasterReferences({}); }
    }
    readMasterReferences();
    window.addEventListener("focus", readMasterReferences);
    window.addEventListener("gv-cafe-master-references-updated", readMasterReferences);
    return () => {
      window.removeEventListener("focus", readMasterReferences);
      window.removeEventListener("gv-cafe-master-references-updated", readMasterReferences);
    };
  }, [masterReferenceKey, activeTab]);
  const masterReferenceItems = [
    { key: "guitarist", label: "IMAGE 1 — Master Penyanyi" },
    { key: "stage", label: "IMAGE 2 — Master Panggung" },
    { key: "combined", label: "IMAGE 3 — Master Gabungan Penyanyi + Panggung" }
  ];
  const readyMasterReferences = masterReferenceItems.filter(item => masterReferences[item.key]?.url);
  const defaultProfile = {
    role: "Penyanyi sekaligus gitaris perempuan",
    detail: "Satu-satunya personel adalah perempuan Indonesia dewasa muda yang cantik dan imut, wajah manis, rambut hitam panjang bergelombang. Memakai outfit panggung yang menarik dan konsisten persis dengan Master Karakter, memainkan gitar elektrik sunburst yang sama. Perempuan ini sekaligus menjadi penyanyi utama. Saat instrumental, dia tetap memainkan gitar dan mulut tertutup."
  };
  const [profile, setProfile] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      const oldBand = Array.isArray(stored.band) ? stored.band : [];
      const oldGuitar = oldBand.find(member => member.role === "Gitaris perempuan") || {};
      return { ...defaultProfile, ...oldGuitar, role: defaultProfile.role };
    } catch { return defaultProfile; }
  });
  const [scene, setScene] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("gv-cafe-scene-v1-" + userId) || "{}");
      const location = stored.location || "Panggung kafe";
      const preset = CAFE_SCENE_PRESETS[location] || CAFE_SCENE_PRESETS["Panggung kafe"];
      return {
        location,
        description: (stored.locationStyle || stored.cafeStyle) && !String(stored.locationStyle || stored.cafeStyle).includes("Lokasi pertunjukan fleksibel") ? (stored.locationStyle || stored.cafeStyle) : preset.description,
        stage: stored.stage && !String(stored.stage).startsWith("Satu panggung yang sesuai dengan lokasi pilihan") ? stored.stage : preset.stage,
        lighting: stored.lighting && !String(stored.lighting).startsWith("Pencahayaan disesuaikan dengan lokasi") ? stored.lighting : preset.lighting,
        audience: stored.audience && !String(stored.audience).startsWith("Penonton sesuai suasana lokasi") ? stored.audience : preset.audience,
        camera: "Satu kamera frontal pada tripod yang diam. Jarak, tinggi, lensa, dan framing sama pada semua klip."
      };
    } catch {
      return { location:"Panggung kafe", ...CAFE_SCENE_PRESETS["Panggung kafe"], camera:"Satu kamera frontal pada tripod yang diam. Jarak, tinggi, lensa, dan framing sama pada semua klip." };
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ band:[profile] }));
      localStorage.setItem("gv-cafe-scene-v1-" + userId, JSON.stringify({
        location: scene.location, locationStyle: scene.description, stage: scene.stage, lighting: scene.lighting, audience: scene.audience
      }));
    } catch {}
  }, [profile, scene, storageKey, userId]);
  const prompt = [
    "KONSISTENSI PANGGUNG SESSION — tepat SATU personel pada seluruh klip.",
    "Penyanyi sekaligus gitaris perempuan: " + profile.detail,
    "Hanya perempuan ini yang bernyanyi. Saat bagian instrumental, dia tetap memainkan gitar dan mulut tertutup.",
    "Wajah, rambut, pakaian lengkap, warna pakaian, aksesori, sepatu, dan gitar elektrik sunburst harus sama persis dengan Master Karakter pada SEMUA klip.",
    "Tidak ada vokalis tambahan, pemain band, drummer, keyboardist, karakter duplikat, atau instrumen tambahan."
  ].join("\n");
  const scenePrompt = [
    "MASTER LOKASI PANGGUNG — lokasi pertunjukan: " + scene.location + ".",
    "Deskripsi lokasi: " + scene.description,
    "Desain panggung: " + scene.stage,
    "Pencahayaan: " + scene.lighting,
    "Penonton: " + scene.audience,
    "KAMERA: " + scene.camera,
    "KUNCI KONTINUITAS: gunakan satu lokasi dan tata panggung yang sama persis di semua klip. Posisi penyanyi, gitar, mikrofon, stand, properti, latar, pencahayaan, dan framing tidak boleh berubah. Penonton boleh bergerak natural tanpa mengubah tata lokasi."
  ].join("\n");
  return <section className="content">
    <div className="welcome-row"><div><div className="eyebrow">LIVE STAGE SESSION</div><h1>Panggung <em>Session.</em></h1><p>Satu penyanyi perempuan yang sekaligus memainkan gitar, dengan lokasi pertunjukan fleksibel.</p></div><div className="welcome-symbol" aria-hidden="true">♫</div></div>
    <div className="cafe-tabs" role="tablist" aria-label="Menu Panggung Session">
      {["Personil","Panggung","Lirik","Prompt","Render"].map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab===tab} className={activeTab===tab ? "cafe-tab active" : "cafe-tab"} onClick={() => setActiveTab(tab)}>{tab}</button>)}
    </div>
    {activeTab==="Personil" && <>
      <div className="section-heading"><div><span className="eyebrow">SATU PERSONEL UTAMA</span><h2>Penyanyi sekaligus gitaris</h2></div><span className="setup-tag"><i /> Tersimpan otomatis</span></div>
      <div className="cafe-band-grid"><label className="cafe-band-member"><span>01 / PENYANYI SEKALIGUS GITARIS</span><textarea rows="7" value={profile.detail} onChange={e=>setProfile(current=>({...current,detail:e.target.value}))}/></label></div>
      <CafeSessionMasterReferences userId={userId}/>
      <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Satu personel, dua peran</strong><p>Pemain gitar perempuan juga menjadi penyanyi utama. Tidak ada personel band atau vokalis tambahan.</p></div></div>
      <pre className="cafe-prompt-preview">{prompt}</pre>
      <div className="cafe-actions"><button type="button" onClick={()=>navigator.clipboard?.writeText(prompt).then(()=>window.alert("Prompt personil berhasil disalin."))}>Salin Prompt Personil</button><button type="button" className="cafe-reset" onClick={()=>{if(window.confirm("Kembalikan identitas penyanyi dan gitaris ke pengaturan awal?"))setProfile(defaultProfile);}}>Reset ke Awal</button></div>
    </>}
    {activeTab==="Panggung" && <>
      <div className="section-heading"><div><span className="eyebrow">SETUP 02 / LOKASI</span><h2>Desain Panggung</h2></div><span className="setup-tag"><i/> Tersimpan otomatis</span></div>
      <p className="cafe-storage-note">Pilih konsep lokasi. Panggung dapat berupa kafe, trotoar, hajatan, aula, taman, atau konser.</p>
      <div className="cafe-form-grid">
        <label>Jenis lokasi<select value={scene.location} onChange={e=>{const location=e.target.value;setScene(current=>({...current,location,...CAFE_SCENE_PRESETS[location]}));}}><option>Panggung kafe</option><option>Panggung trotoar</option><option>Panggung hajatan</option><option>Panggung aula</option><option>Panggung taman</option><option>Panggung konser</option></select></label>
        <label>Deskripsi lokasi<textarea rows="3" value={scene.description} onChange={e=>setScene(current=>({...current,description:e.target.value}))}/></label>
        <label>Desain panggung & properti<textarea rows="3" value={scene.stage} onChange={e=>setScene(current=>({...current,stage:e.target.value}))}/></label>
        <label>Pencahayaan<textarea rows="3" value={scene.lighting} onChange={e=>setScene(current=>({...current,lighting:e.target.value}))}/></label>
        <label>Suasana penonton<textarea rows="3" value={scene.audience} onChange={e=>setScene(current=>({...current,audience:e.target.value}))}/></label>
        <label>Aturan kamera<textarea rows="3" value={scene.camera} readOnly/></label>
      </div>
      <div className="cafe-master-flow-panel" style={{ marginTop: 16 }}>
        <div className="cafe-master-flow-heading"><strong>Preview Master Panggung yang diunggah</strong><span>{masterReferences.stage?.url ? "Gambar aktif" : "Belum diunggah"}</span></div>
        {masterReferences.stage?.url
          ? <img src={masterReferences.stage.url} alt="Preview Master Panggung" style={{ display:"block", width:"100%", maxHeight:420, objectFit:"contain", borderRadius:10, background:"#171717" }}/>
          : <p>Belum ada gambar Master Panggung. Unggah gambar melalui tab Personil.</p>}
        <p>Preview ini menampilkan file asli yang Mas unggah, bukan ilustrasi contoh.</p>
      </div>
      <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Master lokasi Panggung</strong><p>Gambar yang tampil di sini adalah gambar yang akan digunakan sebagai Master Panggung pada tab Prompt.</p></div></div>
      <pre className="cafe-prompt-preview">{scenePrompt}</pre>
      <div className="cafe-actions"><button type="button" onClick={()=>navigator.clipboard?.writeText(scenePrompt).then(()=>window.alert("Prompt panggung berhasil disalin."))}>Salin Prompt Panggung</button></div>
    </>}
    {activeTab==="Lirik" && <CafeSessionLyrics userId={userId}/>}
    {activeTab==="Prompt" && <>
      <div className="section-heading"><div><span className="eyebrow">SETUP 03 / FLOW VIDEO</span><h2>Prompt & Klip Flow</h2></div><span className="setup-tag"><i/> 5 klip × 8 detik</span></div>
      <p className="cafe-storage-note">Lampirkan tiga gambar master yang sama dan berurutan pada setiap klip. Buat 5 klip, masing-masing 8 detik.</p>
      <div className="cafe-master-flow-panel">
        <div className="cafe-master-flow-heading"><strong>Urutan 3 gambar referensi di Flow</strong><span>{readyMasterReferences.length}/3 tersedia</span></div>
        <div className="cafe-master-flow-grid">{masterReferenceItems.map(item=>{const reference=masterReferences[item.key];return <article className="cafe-master-flow-item" key={item.key}>{reference?.url?<a href={reference.url} target="_blank" rel="noreferrer"><img src={reference.url} alt={item.label}/></a>:<div className="cafe-master-flow-missing">Belum tersedia</div>}<strong>{item.label}</strong>{reference?.url?<a href={reference.url} target="_blank" rel="noreferrer">Buka gambar untuk dilampirkan ↗</a>:<small>Unggah gambar pada tab Personil.</small>}</article>;})}</div>
        <p>IMAGE 1: Penyanyi. IMAGE 2: Panggung. IMAGE 3: referensi posisi/skala penyanyi saja, bukan sumber lokasi atau panggung. Lampirkan ketiganya dalam urutan ini pada setiap klip.</p>
      </div>
      <div className="cafe-flow-toolbar"><label>Judul lagu<input value={songTitle} onChange={e=>setSongTitle(e.target.value)} placeholder="Contoh: Jika Kamu Adalah Rumah"/></label><button type="button" onClick={()=>{
        const continuity="ATURAN REFERENSI DAN KONTINUITAS WAJIB. IMAGE 1 adalah satu-satunya sumber identitas penyanyi: wajah, rambut, tubuh, pakaian, aksesori, sepatu, dan gitar. IMAGE 2 adalah satu-satunya sumber lokasi dan panggung; gunakan panggung yang sudah ada apa adanya dan jangan membuat, menambah, menggandakan, atau mengubah panggung. IMAGE 3 hanya acuan posisi dan skala penyanyi terhadap panggung, bukan sumber latar atau panggung. Tepat satu penyanyi perempuan sekaligus gitaris. Tidak ada personel atau karakter tambahan. Pertahankan wajah, rambut, pakaian, gitar, posisi berdiri, panggung, penonton, properti, pencahayaan, dan tata letak yang sama. Kamera tripod frontal wide shot tetap, tanpa zoom, pan, tilt, tracking, cut, montage, atau pergantian sudut. Penyanyi tetap di titik yang sama di atas panggung; penonton tetap di area masing-masing dan hanya bergerak natural.";
        const text="PROMPT UTAMA FLOW — "+(songTitle.trim()||"Pertunjukan musik live")+".\n\nREFERENSI WAJIB: lampirkan IMAGE 1 = Master Penyanyi, IMAGE 2 = Master Panggung, IMAGE 3 = Master Gabungan Penyanyi + Panggung. Urutan gambar harus selalu sama.\n\n"+continuity+"\n\nADEGAN: satu pertunjukan musik live yang utuh dan natural. Penyanyi perempuan memainkan gitar sambil membawakan lagu dengan ekspresi yang berkembang mengikuti suasana musik. Saat bagian vokal terdengar, gerakan bibir mengikuti nyanyian secara wajar. Saat musik instrumental atau jeda vokal, mulut tertutup dan penyanyi tetap memainkan gitar. Petikan gitar, gerakan tangan, kepala, bahu, dan ekspresi wajah terlihat alami, tanpa berpindah dari titik berdiri. Penonton menikmati pertunjukan dengan senyum, anggukan, dan tepuk tangan ringan di tempat masing-masing.\n\nFORMAT: video horizontal 16:9, satu shot kontinu, gerakan realistis dan stabil, pencahayaan serta warna konsisten, tanpa teks, logo, subtitle, watermark, atau perubahan lokasi. Gunakan prompt utama yang sama sebagai acuan visual untuk seluruh rangkaian video agar identitas dan panggung tetap konsisten.";
        setClipPrompts([{number:"01",name:"Prompt Utama Flow",text}]);
        setClipNotice("Satu prompt utama Flow berhasil dibuat. Gunakan prompt yang sama sebagai acuan seluruh rangkaian video.");
      }}>Buat 1 Prompt Flow</button></div>
      {clipNotice&&<p className="cafe-flow-notice">{clipNotice}</p>}
      {clipPrompts.length>0?<><div className="cafe-flow-heading"><strong>Prompt utama untuk seluruh lagu</strong><button type="button" onClick={()=>navigator.clipboard?.writeText(clipPrompts[0].text).then(()=>setClipNotice("Prompt utama berhasil disalin."))}>Salin Prompt</button></div><div className="cafe-clip-grid"><article className="cafe-clip-card cafe-full-prompt"><div className="cafe-clip-top"><strong>1 PROMPT UTAMA</strong></div><textarea rows="18" value={clipPrompts[0].text} onChange={e=>setClipPrompts([{...clipPrompts[0],text:e.target.value}])}/><button type="button" onClick={()=>navigator.clipboard?.writeText(clipPrompts[0].text).then(()=>setClipNotice("Prompt utama berhasil disalin."))}>Salin Prompt Utama</button></article></div></>:<div className="cafe-coming-soon"><div className="note-icon">✦</div><h2>Siap membuat prompt Flow</h2><p>Tekan Buat 1 Prompt Flow untuk membuat satu prompt utama yang dipakai sebagai acuan visual seluruh lagu.</p><span>1 PROMPT UTAMA</span></div>}
    </>}
    {activeTab==="Render"&&<CafeSessionRender userId={userId}/>}
    <footer>GETARAN VIRTUAL <span>•</span> PANGGUNG SESSION</footer>
  </section>;
}
function SettingsPanel() {
  const [drive, setDrive] = useState({ connected: false, google_email: "" });
  const [youtube, setYoutube] = useState({ connected: false, channel_title: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refreshDrive() {
    if (!supabase) return;
    const { data, error: statusError } = await supabase.functions.invoke("google-drive-oauth-callback", { body: { action: "status" } });
    if (statusError) setError("Gagal memeriksa koneksi Google Drive: " + statusError.message);
    else setDrive({ connected: Boolean(data?.connected), google_email: data?.google_email || "" });
  }

  async function refreshYoutube() {
    if (!supabase) return;
    const { data, error: statusError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "status" } });
    if (statusError) setError("Gagal memeriksa koneksi YouTube: " + statusError.message);
    else setYoutube({ connected: Boolean(data?.connected), channel_title: data?.channel_title || "" });
  }

  useEffect(() => {
    refreshDrive();
    refreshYoutube();
    const params = new URLSearchParams(window.location.search);
    const driveStatus = params.get("drive");
    const driveDetail = params.get("drive_message");
    const youtubeStatus = params.get("youtube");
    const youtubeDetail = params.get("youtube_message");
    if (driveStatus === "connected") setMessage("Google Drive berhasil dihubungkan" + (driveDetail ? ": " + driveDetail : "."));
    else if (driveStatus === "error") setError("Koneksi Google Drive gagal: " + (driveDetail || "Silakan coba lagi."));
    if (youtubeStatus === "connected") setMessage("YouTube berhasil dihubungkan" + (youtubeDetail ? ": " + youtubeDetail : "."));
    else if (youtubeStatus === "error") setError("Koneksi YouTube gagal: " + (youtubeDetail || "Silakan coba lagi."));
    if (driveStatus || youtubeStatus) {
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
      refreshDrive();
      refreshYoutube();
    }
  }, []);

  async function connectDrive() {
    setBusy(true); setError(""); setMessage("");
    const { data, error: invokeError } = await supabase.functions.invoke("google-drive-oauth-callback", { body: { action: "start" } });
    setBusy(false);
    if (invokeError || !data?.auth_url) {
      setError("Gagal memulai koneksi Google Drive: " + (data?.error || invokeError?.message || "Konfigurasi OAuth belum lengkap."));
      return;
    }
    window.location.assign(data.auth_url);
  }

  async function disconnectDrive() {
    if (!window.confirm("Putuskan koneksi Google Drive dari GETARAN VIRTUAL?")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: invokeError } = await supabase.functions.invoke("google-drive-oauth-callback", { body: { action: "disconnect" } });
    setBusy(false);
    if (invokeError) setError("Gagal memutuskan Google Drive: " + invokeError.message);
    else { setDrive({ connected: false, google_email: "" }); setMessage("Koneksi Google Drive telah diputus."); }
  }

  async function connectYoutube() {
    setBusy(true); setError(""); setMessage("");
    const { data, error: invokeError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "start" } });
    setBusy(false);
    if (invokeError || !data?.authorization_url) {
      setError("Gagal memulai koneksi YouTube: " + (data?.error || invokeError?.message || "Konfigurasi OAuth belum lengkap."));
      return;
    }
    window.location.assign(data.authorization_url);
  }

  async function disconnectYoutube() {
    if (!window.confirm("Putuskan koneksi YouTube dari GETARAN VIRTUAL?")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: invokeError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "disconnect" } });
    setBusy(false);
    if (invokeError) setError("Gagal memutuskan YouTube: " + invokeError.message);
    else { setYoutube({ connected: false, channel_title: "" }); setMessage("Koneksi YouTube telah diputus."); }
  }

  const cardStyle = { maxWidth: 760, marginTop: 22 };
  const statusStyle = connected => ({
    padding: "5px 10px", borderRadius: 20,
    background: connected ? "#e7f6ec" : "#fff3e0",
    color: connected ? "#18723a" : "#8a4b08",
    fontSize: 13, fontWeight: 700
  });

  return <section className="content">
    <div className="eyebrow">PREFERENSI WORKSPACE</div>
    <h1>Pengaturan</h1>
    <p className="login-intro">Hubungkan Google Drive untuk penyimpanan hasil produksi dan YouTube untuk publikasi video.</p>
    <div className="feature-card" style={cardStyle}>
      <div className="card-icon blue">▣</div>
      <div className="card-kicker">INTEGRASI PENYIMPANAN</div>
      <h3>Google Drive</h3>
      <p>Gunakan Google Drive untuk menyimpan musik, klip Flow, dan hasil akhir produksi.</p>
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",margin:"18px 0"}}>
        <strong>Status koneksi:</strong>
        <span style={statusStyle(drive.connected)}>{drive.connected ? "Terhubung" : "Belum terhubung"}</span>
      </div>
      {drive.connected && <p><strong>Akun:</strong> {drive.google_email || "Google Drive terhubung"}</p>}
      <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:16}}>
        {drive.connected
          ? <><button className="login-submit" type="button" onClick={connectDrive} disabled={busy}>{busy?"Memproses…":"Ganti akun Google"}</button><button className="logout-button" type="button" onClick={disconnectDrive} disabled={busy}>{busy?"Memproses…":"Putuskan koneksi"}</button></>
          : <button className="login-submit" type="button" onClick={connectDrive} disabled={busy}>{busy?"Menghubungkan…":"Hubungkan Google Drive"}</button>}
        <button className="logout-button" type="button" onClick={refreshDrive} disabled={busy}>Periksa koneksi</button>
      </div>
    </div>
    <div className="feature-card" style={cardStyle}>
      <div className="card-icon blue">▶</div>
      <div className="card-kicker">INTEGRASI PUBLIKASI</div>
      <h3>YouTube</h3>
      <p>Hubungkan channel Getaran Virtual agar video panjang dan Short dapat disiapkan dan diunggah dari workspace.</p>
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",margin:"18px 0"}}>
        <strong>Status koneksi:</strong>
        <span style={statusStyle(youtube.connected)}>{youtube.connected ? "Terhubung" : "Belum terhubung"}</span>
      </div>
      {youtube.connected && <p><strong>Channel:</strong> {youtube.channel_title || "Channel YouTube terhubung"}</p>}
      <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:16}}>
        {youtube.connected
          ? <><button className="login-submit" type="button" onClick={connectYoutube} disabled={busy}>Ganti akun YouTube</button><button className="logout-button" type="button" onClick={disconnectYoutube} disabled={busy}>Putuskan koneksi</button></>
          : <button className="login-submit" type="button" onClick={connectYoutube} disabled={busy}>{busy?"Menghubungkan…":"Hubungkan YouTube"}</button>}
        <button className="logout-button" type="button" onClick={refreshYoutube} disabled={busy}>Periksa koneksi</button>
      </div>
    </div>
    {(message || error) && <p role={error ? "alert" : "status"} style={{marginTop:14,color:error?"#b42318":"#18723a"}}>{error || message}</p>}
  </section>;
}

function RingkasanMusicTrending() {
  const [items, setItems] = useState([]);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [fetchedAt, setFetchedAt] = useState("");

  async function showTrending() {
    if (visible) { setVisible(false); return; }
    setVisible(true);
    if (items.length) return;
    setLoading(true);
    setError("");
    const { data, error: invokeError } = await supabase.functions.invoke("youtube-top-music", { body: {} });
    setLoading(false);
    if (invokeError || data?.error) {
      setError(data?.error || invokeError?.message || "Data musik belum dapat dimuat.");
      return;
    }
    setItems(Array.isArray(data?.items) ? data.items : []);
    setNote(data?.note || "");
    setFetchedAt(data?.fetchedAt || "");
  }

  const formatViews = value => new Intl.NumberFormat("id-ID").format(Number(value || 0));
  const formatDate = value => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "";

  return <section className="content">
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,flexWrap:"wrap",marginBottom:18}}>
      <div>
        <div className="eyebrow">YOUTUBE · INDONESIA</div>
        <h1 style={{marginBottom:6}}>5 Musik Terpopuler dalam 3 Hari Ini</h1>
        <p className="login-intro" style={{margin:0}}>Video musik biasa, bukan Shorts · Diurutkan berdasarkan jumlah penayangan.</p>
      </div>
      <button className="login-submit" type="button" onClick={showTrending} disabled={loading} style={{width:"auto",minWidth:116}}>
        {loading ? "Memuat…" : visible ? "Sembunyikan" : "Tampilkan"}
      </button>
    </div>
    {visible && <div style={{border:"1px solid #e5e7eb",borderRadius:14,padding:18,background:"#ffffff",color:"#111111"}}>
      {loading && <p>Memuat data musik YouTube Indonesia…</p>}
      {error && <div style={{padding:14,borderRadius:10,background:"rgba(180,35,24,.07)",color:"var(--text, #7f1d1d)"}}>
        <strong>Data belum tersedia.</strong><p style={{margin:"8px 0 0"}}>{error}</p>
      </div>}
      {!loading && !error && items.length === 0 && <p>Belum ditemukan video musik yang memenuhi kriteria dalam 3 hari terakhir.</p>}
      {!loading && items.map((item,index) => <div key={item.id} style={{display:"grid",gridTemplateColumns:"32px 112px minmax(0,1fr)",gap:12,alignItems:"center",padding:"12px 0",borderBottom:index===items.length-1?"none":"1px solid var(--border, #e5e7eb)"}}>
        <strong style={{fontSize:20,textAlign:"center"}}>{index+1}</strong>
        <a href={item.url} target="_blank" rel="noreferrer" style={{display:"block"}}>
          {item.thumbnail ? <img src={item.thumbnail} alt="" style={{width:112,aspectRatio:"16/9",objectFit:"cover",borderRadius:8,display:"block"}}/> : <div style={{width:112,aspectRatio:"16/9",background:"#ddd",borderRadius:8}}/>}
        </a>
        <div style={{minWidth:0}}>
          <a href={item.url} target="_blank" rel="noreferrer" style={{fontWeight:650,color:"#111111",textDecoration:"none"}}>{item.title}</a>
          <div style={{fontSize:13,color:"#333333",marginTop:5}}>{item.channelTitle}</div>
          <div style={{fontSize:13,color:"#111111",marginTop:4}}><strong>{formatViews(item.views)} penayangan</strong> · {formatDate(item.publishedAt)}</div>
        </div>
      </div>)}
      {note && !error && <p style={{fontSize:12,color:"#333333",marginTop:12}}>{note}</p>}
      {fetchedAt && !error && <p style={{fontSize:11,color:"#444444",margin:"6px 0 0"}}>Data diambil: {formatDate(fetchedAt)}</p>}
    </div>}
  </section>;
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("checking");
  const [signingOut, setSigningOut] = useState(false);
  const [activePage, setActivePage] = useState("Buat Video");
  const [projectToEdit, setProjectToEdit] = useState(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("drive")) setActivePage("Pengaturan");
  }, []);
  useEffect(() => {
    if (!supabase) { setDatabaseStatus("missing-config"); setAuthReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSession(data?.session ?? null); setDatabaseStatus(error ? "error" : "connected"); setAuthReady(true);
    }).catch(() => { if (active) { setDatabaseStatus("error"); setAuthReady(true); } });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setAuthReady(true); });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  async function handleSignOut() {
    if (!supabase) return;
    setSigningOut(true); const { error } = await supabase.auth.signOut();
    if (error) window.alert("Gagal keluar: " + error.message);
    setSigningOut(false);
  }
  if (!authReady) return <main className="login-page"><div className="login-loading">Menyiapkan Getaran Virtual...</div></main>;
  if (!session) return <LoginScreen />;
  const user = session.user;
  if (user?.app_metadata?.app_role !== "admin") return <main className="login-page"><section className="login-card">
    <div className="login-brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
    <h1>Akses belum diizinkan.</h1><p className="login-intro">Akun ini belum memiliki hak akses admin Getaran Virtual.</p>
    <button className="login-submit" onClick={handleSignOut}>Keluar</button></section></main>;
  const displayName = user.user_metadata?.display_name || "Mabfuri";
  const connectionLabel = { checking:"Memeriksa koneksi...",connected:"Supabase terhubung",error:"Koneksi Supabase bermasalah","missing-config":"Konfigurasi Supabase belum terbaca" }[databaseStatus];
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
      <div className="workspace-label">WORKSPACE</div><nav className="navigation" aria-label="Navigasi utama">
        {navigation.map(item=><button className={activePage===item.label ? "nav-item active" : "nav-item"} key={item.label} type="button"
          onClick={()=>setActivePage(item.label)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span></button>)}
      </nav><div className="sidebar-bottom"><div className="status-dot" /><div><strong>Workspace siap</strong><span>Admin pribadi</span></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {activePage}</div>
      <div className="topbar-right"><span className="environment"><i /> ADMIN</span><div className="user-chip"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><span>{displayName}</span></div>
        <button className="logout-button" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? "Keluar..." : "Keluar"}</button></div></header>
      {activePage==="Buat Video" ? <BuatVideo userId={user.id}/> : activePage==="Buat Short" ? <BuatShort userId={user.id}/> : activePage==="Video Jadi" ? <VideoResults userId={user.id} resultType="landscape" onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }}/> : activePage==="Short Jadi" ? <VideoResults userId={user.id} resultType="portrait-music" onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }}/> : activePage==="Pengaturan" ? <SettingsPanel/> :
        <section className="content"><div className="eyebrow">DALAM PENGEMBANGAN</div><h1>{activePage}</h1><p className="login-intro">Menu ini akan kita bangun pada tahap berikutnya.</p></section>}
    </main></div>;
}
export default App;