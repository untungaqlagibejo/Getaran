import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

// Final MP4 output is rendered by the isolated GitHub Actions music-story worker.
const BUCKET = "gv-music-story-assets";
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;

const STEPS = [
  { id: "audio", label: "Audio & Lirik", number: "01" },
  { id: "concept", label: "Konsep Cerita", number: "02" },
  { id: "storyboard", label: "Storyboard", number: "03" },
  { id: "clips", label: "Produksi Klip", number: "04" },
  { id: "render", label: "Final Render", number: "05" }
];

function safeFileName(name) {
  return String(name || "lagu-audio").normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-100);
}

function buildScenePrompt(scene, index, concept, title) {
  const start = formatDuration(scene.start_seconds);
  const end = formatDuration(scene.end_seconds);
  return [
    "CINEMATIC STORY MUSIC VIDEO — SCENE " + String(index + 1).padStart(2, "0"),
    "Project: " + (title || "Untitled music story"),
    "Scene duration: " + start + " to " + end + " (match this exact segment of the original song).",
    "GLOBAL STORY CONTINUITY: Create one coherent " + (concept.tone || "emotional drama").toLowerCase() + " short-film narrative. Main character: " + (concept.main_character || "the same lead character throughout") + ". Primary setting: " + (concept.setting || "the established story location") + ". Story premise: " + (concept.premise || "follow the established story") + ".",
    "STORY ARC: Opening: " + (concept.opening || "establish the story naturally") + ". Development: " + (concept.development || "build the emotional progression") + ". Climax: " + (concept.climax || "follow the song climax") + ". Ending: " + (concept.ending || "resolve the story naturally") + ".",
    "Keep the same face, age, hairstyle, wardrobe, accessories, body proportions, visual identity, location layout, props, lighting logic, and cinematic color treatment across every scene. Do not redesign characters or relocate the story without an explicit storyboard reason.",
    "NARRATIVE POSITION: " + (scene.music_section || "Song section") + ". This scene must continue naturally from the previous scene and lead naturally into the next; do not create a random montage.",
    "LYRIC CUE: " + (scene.lyric_excerpt || "No specific lyric excerpt; follow the song's emotional progression."),
    "VISUAL: " + (scene.visual_description || "Show the story action clearly and cinematically."),
    "CHARACTER ACTION: " + (scene.character_action || "Use restrained, believable movement that supports the story."),
    "CAMERA: " + (scene.camera || "Use motivated cinematic framing and smooth controlled camera movement."),
    "CONTINUITY NOTES: " + (scene.continuity_notes || "Preserve all established character, costume, prop, and location continuity."),
    "MUSIC SYNC: Match visible action, cuts, gestures, and emotional changes to the supplied song segment. Respect the lyric cue and musical section. Do not invent lip-sync or singing when the scene is not explicitly a performance.",
    "FORMAT AND QUALITY: 16:9 widescreen, cinematic live-action look, natural human motion, consistent lighting, detailed environment, stable anatomy, clean composition. No captions, no subtitles, no logos, no watermarks, no split screens.",
    "OUTPUT: One continuous shot/scene for this storyboard time range. Preserve story continuity; avoid abrupt unrelated imagery."
  ].join("\n\n");
}

function formatDuration(seconds) {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0) return "—";
  const value = Math.floor(Number(seconds));
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}


function buildAutomaticStoryboard(lyrics, duration, concept) {
  const lyricContent = String(lyrics || "").split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^\[.*\]$/.test(line));
  const total = Math.max(1, Number(duration) || 1);
  const sceneCount = Math.ceil(total / 50);
  const plans = [
    { section:"Intro", visual:"Establish the world and introduce the lead character. "+(concept.opening||""), action:"Introduce the central situation through one clear action.", camera:"Begin wide, then slowly approach the character.", continuity:"Establish the definitive face, hairstyle, wardrobe, props, and visual identity." },
    { section:"Verse", visual:"Develop the central journey and relationship in the established world.", action:"The lead character takes a meaningful step connected to the lyrics.", camera:"Use motivated tracking and expressive medium shots.", continuity:"Preserve exact character identity, costume, props, and location geography." },
    { section:"Pre-Chorus", visual:"Increase emotional tension and show what the character hopes for or fears.", action:"Show a specific interaction, discovery, or decision.", camera:"Move gradually closer as emotional tension builds.", continuity:"Keep all established visual details consistent." },
    { section:"Chorus", visual:"Express the main emotional message through a memorable story event.", action:"The lead character experiences the emotional high point.", camera:"Use expressive close-ups and purposeful movement guided by the music.", continuity:"Continue directly from the previous event; do not reset the story." },
    { section:"Verse", visual:"Show the consequence or obstacle described by the lyrics. "+(concept.development||""), action:"The character faces a believable setback or realization.", camera:"Use restrained framing and gradual movement.", continuity:"Preserve character, wardrobe, props, and established location." },
    { section:"Chorus", visual:"Build toward the central climax. "+(concept.climax||""), action:"The character confronts the central conflict or defining choice.", camera:"Use purposeful close-ups and reveal the consequence in a wider frame.", continuity:"This is the narrative peak; maintain all visual identities." },
    { section:"Bridge", visual:"Show the character processing events and beginning to change.", action:"A quiet but meaningful realization moves the story forward.", camera:"Use a calm shot and slow push-in; let the moment breathe.", continuity:"Return to established visual motifs and preserve the same character." },
    { section:"Outro", visual:"Resolve the story in a visual way. "+(concept.ending||""), action:"Complete the character's journey with a clear final action.", camera:"End with a composed wide shot and a gentle pull-back.", continuity:"The ending must feel earned and conclusive." }
  ];
  return Array.from({length:sceneCount},(_,index)=>{
    const start=Number((index*50).toFixed(2)), end=Number(Math.min(total,(index+1)*50).toFixed(2));
    const plan=plans[Math.min(plans.length-1,Math.floor(index/Math.max(1,sceneCount-1)*(plans.length-1)))];
    const from=Math.floor(index/sceneCount*lyricContent.length), to=Math.floor((index+1)/sceneCount*lyricContent.length);
    return {id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+index),start_seconds:start,end_seconds:end,music_section:plan.section,lyric_excerpt:lyricContent.slice(from,to).join(" / ")||"Ikuti perkembangan emosi musik pada bagian ini.",visual_description:plan.visual+" Premise: "+(concept.premise||"Follow the established story.")+" Tone: "+(concept.tone||"Emotional drama")+".",character_action:plan.action,camera:plan.camera,continuity_notes:plan.continuity,flow_parts:[],prompt_text:""};
  });
}

function buildMasterReferencePrompts(concept,title) {
  return {
    character:"MASTER CHARACTER REFERENCE — "+(title||"Music Story")+"\nCreate one photorealistic cinematic character reference image of: "+(concept.main_character||"the established lead character")+". Show a clear full-body view and a separate close portrait in one clean reference sheet. Lock exact facial identity, age, hairstyle, body proportions, wardrobe, shoes, and accessories. Neutral readable lighting, realistic anatomy, no text, no logos, 16:9.",
    location:"MASTER LOCATION REFERENCE — "+(title||"Music Story")+"\nCreate the definitive cinematic environment reference for: "+(concept.setting||"the established story location")+". Show layout, architecture, key props, entrances, windows, furniture, landscape, and spatial relationships clearly. No characters, no text, no logos, 16:9.",
    style:"MASTER VISUAL STYLE REFERENCE — "+(title||"Music Story")+"\nCreate a cinematic visual mood reference for a "+(concept.tone||"emotional drama")+" music video. Establish consistent color grading, lighting direction, contrast, weather, atmosphere, lens character, and realism. Keep this treatment consistent throughout every scene. No text, no logos, 16:9."
  };
}

function buildFlowParts(scene,sceneIndex,concept,title) {
  const start=Number(scene.start_seconds)||0, end=Number(scene.end_seconds)||start+10;
  const count=Math.max(1,Math.ceil((end-start)/10));
  return Array.from({length:count},(_,partIndex)=>{
    const partStart=start+partIndex*10, partEnd=Math.min(end,partStart+10), seconds=Number((partEnd-partStart).toFixed(2));
    const referenceRule=partIndex===0
      ? "REFERENCE INPUT: Use the approved MASTER CHARACTER, MASTER LOCATION, and MASTER VISUAL STYLE reference images. Establish the opening moment of this scene."
      : "REFERENCE INPUT: Use the immediately previous Flow-generated video segment as the video continuation reference. Continue from its final visual moment; preserve exact face, clothing, props, location, screen direction, lighting, and camera movement. Do not restart or jump to a new scene.";
    const progression=["Begin the scene naturally and establish the action.","Continue the same uninterrupted event; advance the character action slightly.","Develop the same event with a natural emotional or physical progression.","Move toward the scene's key visual beat without changing location or identity.","Complete this scene's action and create a stable ending frame that can lead into the next scene."][Math.min(partIndex,4)];
    const prompt=[
      "FLOW CONTINUOUS MUSIC VIDEO — SCENE "+String(sceneIndex+1).padStart(2,"0")+" / PART "+String(partIndex+1).padStart(2,"0"),
      "Project: "+(title||"Music Story")+". Segment time: "+formatDuration(partStart)+" to "+formatDuration(partEnd)+". Generate exactly "+seconds+" seconds.",
      referenceRule,
      "GLOBAL LOCK: "+(concept.main_character||"same lead character")+". Location: "+(concept.setting||"same established location")+". Story premise: "+(concept.premise||"continue the approved story")+". Tone: "+(concept.tone||"emotional drama")+".",
      "SCENE STORY: "+(scene.visual_description||"Continue the approved storyboard scene.")+" Character action: "+(scene.character_action||"natural meaningful movement")+".",
      "PART PROGRESSION: "+progression,
      "LYRIC AND MUSIC CUE: "+(scene.lyric_excerpt||"Follow the emotional movement of the original song")+". Music section: "+(scene.music_section||"Song section")+".",
      "CAMERA: "+(scene.camera||"Smooth motivated cinematic camera movement")+". CONTINUITY: "+(scene.continuity_notes||"No identity, wardrobe, prop, or location changes")+".",
      "16:9 cinematic live action, realistic motion, stable anatomy, no captions, no subtitles, no logos, no watermark, no split screen. This continues one 50-second scene, not a new unrelated shot."
    ].join("\n\n");
    return {part_number:partIndex+1,start_seconds:Number(partStart.toFixed(2)),end_seconds:Number(partEnd.toFixed(2)),duration_seconds:seconds,prompt_text:prompt};
  });
}

function buildAutomaticConcept(lyrics, title, analysisData) {
  const raw = String(lyrics || "");
  const text = raw.toLowerCase();
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^\[.*\]$/.test(line));
  const has = (...words) => words.some(word => text.includes(word));
  let theme = "perjalanan hidup dan penerimaan";
  let tone = "Drama emosional";
  let premise = "Seseorang menghadapi perubahan besar dalam hidup, belajar memahami dirinya, lalu menemukan keberanian untuk melangkah ke depan.";
  let conflict = "Keraguan dan keadaan yang tidak sesuai harapan membuat tokoh utama hampir menyerah.";
  let climax = "Tokoh utama menghadapi kenyataan yang selama ini dihindari dan mengambil keputusan penting.";
  let ending = "Tokoh utama menerima perjalanan yang telah dilalui dan melangkah ke babak baru dengan harapan.";
  let opening = "Tokoh utama diperkenalkan dalam kesehariannya. Sebuah tempat atau benda sederhana memicu perjalanan cerita.";
  if (has("perpisahan","berpisah","kau pergi","engkau pergi","kehilangan","air mata","terluka","luka hati","mantan","tak kembali","tinggalkan")) {
    theme = "cinta, kehilangan, dan proses melepaskan";
    tone = "Melankolis";
    premise = "Seseorang mengenang hubungan yang pernah berarti, menghadapi kenyataan perpisahan, dan perlahan belajar merelakan tanpa menghapus kenangan.";
    opening = "Tokoh utama menemukan benda atau tempat yang menyimpan kenangan tentang seseorang yang pernah dekat dengannya.";
    conflict = "Kenangan indah bertabrakan dengan kenyataan bahwa hubungan itu telah berubah. Jarak emosional semakin terasa.";
    climax = "Tokoh utama bertemu kembali atau mengingat momen terakhir, lalu menyadari bahwa hubungan itu tidak bisa dipaksakan kembali.";
    ending = "Tokoh utama menyimpan kenangan dengan tenang dan memilih melanjutkan hidup.";
  } else if (has("rindu","merindukan","kangen","menunggu","tak jumpa","jarak memisahkan")) {
    theme = "kerinduan dan penantian";
    tone = "Melankolis";
    premise = "Seseorang menjalani hari-hari dalam kerinduan kepada sosok yang jauh, melewati penantian dan akhirnya menemukan cara untuk berdamai dengan jarak.";
    opening = "Tokoh utama menjalani rutinitas sambil terus teringat seseorang yang jauh darinya.";
    conflict = "Waktu dan jarak membuat penantian semakin berat, sementara kenangan terus hadir dalam keseharian.";
    climax = "Tokoh utama menghadapi pilihan antara terus menunggu atau menerima keadaan yang belum pasti.";
    ending = "Tokoh utama menemukan ketenangan, dengan harapan yang tetap hidup tanpa menghentikan langkahnya.";
  } else if (has("bangkit","mimpi","harapan","jangan menyerah","terus melangkah","berjuang","jatuh","berdiri","masa depan","percaya diri")) {
    theme = "perjuangan, harapan, dan kebangkitan";
    tone = "Inspiratif";
    premise = "Seseorang menghadapi kegagalan dan tekanan hidup, tetapi memilih bangkit, memperjuangkan impian, dan membuktikan bahwa perjalanan belum berakhir.";
    opening = "Tokoh utama berada di titik terendah setelah sebuah kegagalan atau hambatan besar.";
    conflict = "Usaha berulang kali menemui rintangan. Tokoh utama sempat kehilangan keyakinan, tetapi menemukan alasan untuk mencoba lagi.";
    climax = "Tokoh utama mengambil langkah berani dan menghadapi tantangan terbesarnya.";
    ending = "Tokoh utama belum tentu mendapatkan semua yang diinginkan, tetapi berhasil bangkit dan melanjutkan perjalanan dengan keyakinan baru.";
  } else if (has("ibu","ayah","bunda","ayahanda","keluarga","rumah","orang tua")) {
    theme = "keluarga, kasih sayang, dan pengorbanan";
    tone = "Drama emosional";
    premise = "Kisah seseorang yang menyadari besarnya kasih sayang dan pengorbanan keluarga setelah melalui perjalanan hidup yang penuh perubahan.";
    opening = "Tokoh utama kembali ke rumah atau menemukan benda keluarga yang membangkitkan kenangan masa lalu.";
    conflict = "Kesibukan dan jarak membuat tokoh utama menyadari momen berharga yang pernah terlewatkan.";
    climax = "Tokoh utama akhirnya mengungkapkan rasa terima kasih dan menghadapi perasaan yang lama dipendam.";
    ending = "Tokoh utama kembali mendekat kepada keluarga dan menghargai waktu bersama.";
  } else if (has("cinta","sayang","kasih","peluk","bersamamu","kekasih","bahagia")) {
    theme = "cinta dan hubungan yang tumbuh";
    tone = "Romantis hangat";
    premise = "Dua orang bertemu dan membangun hubungan melalui momen sederhana, menghadapi perbedaan, lalu memilih memahami arti kebersamaan.";
    opening = "Dua tokoh bertemu dalam situasi sederhana yang kemudian menjadi awal hubungan mereka.";
    conflict = "Perbedaan dan kesibukan menguji kedekatan mereka, tetapi keduanya belajar saling memahami.";
    climax = "Kedua tokoh mengungkapkan perasaan dan menentukan arah hubungan mereka.";
    ending = "Keduanya melanjutkan perjalanan bersama dengan komitmen yang lebih matang.";
  } else if (has("kenangan","dulu","pernah","masa lalu","masa kecil")) {
    theme = "kenangan dan perjalanan waktu";
    tone = "Melankolis";
    premise = "Tokoh utama kembali menelusuri tempat dan momen dari masa lalu, menyadari perubahan yang terjadi, lalu berdamai dengan perjalanan waktu.";
    opening = "Sebuah foto, surat, atau tempat lama membawa tokoh utama kembali pada kenangan.";
    conflict = "Tokoh utama membandingkan masa lalu dengan keadaan sekarang dan menyadari bahwa banyak hal telah berubah.";
    climax = "Tokoh utama mengunjungi kembali tempat paling berarti dan menerima bahwa waktu tidak dapat diputar kembali.";
    ending = "Tokoh utama membawa pelajaran dari masa lalu untuk menjalani hari esok.";
  }
  const lyricCues = lines.slice(0, 4).join(" / ");
  const character = "Tokoh utama Indonesia berusia sekitar 25–30 tahun; wajah, gaya rambut, bentuk tubuh, dan kostum utama harus konsisten di seluruh adegan.";
  const setting = "Kota kecil di Indonesia; rumah, jalan kota, tempat yang memiliki makna bagi tokoh, dan satu lokasi klimaks yang konsisten dengan cerita.";
  return {
    premise,
    main_character: character,
    setting,
    tone,
    opening,
    development: conflict,
    climax,
    ending,
    detected_theme: theme,
    lyric_basis: lyricCues,
    music_duration: analysisData?.duration_seconds || null,
    tempo_bpm_estimate: analysisData?.tempo_bpm_estimate || null
  };
}


async function analyzeAudioInput(source, remoteUrl = "") {
  let bytes;
  if (source) bytes = await source.arrayBuffer();
  else {
    if (!remoteUrl) throw new Error("Audio belum tersedia untuk dianalisis.");
    const response = await fetch(remoteUrl);
    if (!response.ok) throw new Error("Gagal mengambil audio tersimpan untuk analisis.");
    bytes = await response.arrayBuffer();
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Browser ini belum mendukung Web Audio API.");
  const context = new AudioContextClass();
  try {
    const buffer = await context.decodeAudioData(bytes.slice(0));
    const stepSeconds = 0.05;
    const frameSize = Math.max(1, Math.floor(buffer.sampleRate * stepSeconds));
    const frameCount = Math.ceil(buffer.length / frameSize);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
    const energy = new Float32Array(frameCount);

    for (let frame = 0; frame < frameCount; frame++) {
      const start = frame * frameSize;
      const end = Math.min(buffer.length, start + frameSize);
      let sum = 0;
      let count = 0;
      for (const channel of channels) {
        for (let i = start; i < end; i++) {
          const sample = channel[i];
          sum += sample * sample;
          count++;
        }
      }
      energy[frame] = count ? Math.sqrt(sum / count) : 0;
    }

    const novelty = new Float32Array(frameCount);
    let noveltyMean = 0;
    for (let i = 1; i < frameCount; i++) {
      novelty[i] = Math.max(0, energy[i] - energy[i - 1]);
      noveltyMean += novelty[i];
    }
    noveltyMean /= Math.max(1, frameCount - 1);
    let variance = 0;
    for (let i = 1; i < frameCount; i++) {
      const centered = novelty[i] - noveltyMean;
      variance += centered * centered;
    }
    const denominatorBase = variance || 1;

    let best = { bpm: 0, lag: 0, score: -1 };
    for (let bpm = 60; bpm <= 180; bpm++) {
      const lag = Math.max(1, Math.round(60 / bpm / stepSeconds));
      if (lag >= frameCount / 2) continue;
      let covariance = 0;
      let leftEnergy = 0;
      let rightEnergy = 0;
      for (let i = lag; i < frameCount; i++) {
        const left = novelty[i] - noveltyMean;
        const right = novelty[i - lag] - noveltyMean;
        covariance += left * right;
        leftEnergy += left * left;
        rightEnergy += right * right;
      }
      const score = covariance / Math.sqrt((leftEnergy || 1) * (rightEnergy || 1));
      if (score > best.score) best = { bpm: Math.round(60 / (lag * stepSeconds)), lag, score };
    }

    let phase = 0;
    if (best.lag > 0) {
      let bestPhaseScore = -Infinity;
      for (let candidate = 0; candidate < best.lag; candidate++) {
        let score = 0;
        for (let i = candidate; i < frameCount; i += best.lag) score += novelty[i];
        if (score > bestPhaseScore) { bestPhaseScore = score; phase = candidate; }
      }
    }

    const beatInterval = best.lag * stepSeconds;
    const beatGrid = [];
    if (beatInterval > 0) {
      for (let time = phase * stepSeconds; time < buffer.duration && beatGrid.length < 300; time += beatInterval) {
        beatGrid.push(Number(time.toFixed(3)));
      }
    }

    const blockSeconds = 5;
    const blockFrames = Math.max(1, Math.round(blockSeconds / stepSeconds));
    const energyProfile = [];
    for (let start = 0; start < frameCount; start += blockFrames) {
      const end = Math.min(frameCount, start + blockFrames);
      let sum = 0;
      for (let i = start; i < end; i++) sum += energy[i];
      energyProfile.push({
        start_seconds: Number((start * stepSeconds).toFixed(1)),
        end_seconds: Number(Math.min(buffer.duration, end * stepSeconds).toFixed(1)),
        rms: Number((sum / Math.max(1, end - start)).toFixed(5))
      });
    }

    return {
      analysis_version: "gv-music-story-browser-v1",
      duration_seconds: Number(buffer.duration.toFixed(3)),
      sample_rate: buffer.sampleRate,
      tempo_bpm_estimate: best.bpm || null,
      tempo_correlation_score: Number(Math.max(0, best.score).toFixed(3)),
      tempo_confidence: best.score >= 0.45 ? "medium" : best.score >= 0.25 ? "low" : "very_low",
      beat_interval_seconds_estimate: beatInterval ? Number(beatInterval.toFixed(3)) : null,
      beat_grid_candidates_seconds: beatGrid,
      energy_profile_seconds_per_block: blockSeconds,
      energy_profile: energyProfile,
      limitations: [
        "Tempo dan kandidat ketukan dihitung dari perubahan energi audio; hasilnya perkiraan, bukan beat/downbeat yang dijamin tepat.",
        "Belum memisahkan vokal dan instrumen.",
        "Belum menyelaraskan timestamp lirik secara otomatis.",
        "Struktur lagu dan emosi adegan masih perlu ditinjau."
      ]
    };
  } finally {
    await context.close().catch(() => {});
  }
}

export default function MusicStoryStudio({ userId }) {
  const [activeStep, setActiveStep] = useState("audio");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [audioStoragePath, setAudioStoragePath] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [lyrics, setLyrics] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [savedProjects, setSavedProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [analysisData, setAnalysisData] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [concept, setConcept] = useState({ premise: "", main_character: "", setting: "", tone: "Drama emosional", opening: "", development: "", climax: "", ending: "" });
  const [storyboard, setStoryboard] = useState([]);
  const [storySaving, setStorySaving] = useState(false);
  const [storyApproved, setStoryApproved] = useState(false);
  const [promptBusy, setPromptBusy] = useState(false);
  const [clipBusy, setClipBusy] = useState({});
  const [clipUrls, setClipUrls] = useState({});
  const [clipProgress, setClipProgress] = useState("");
  const [renderStatus, setRenderStatus] = useState("not_started");
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderError, setRenderError] = useState("");
  const [renderOutputUrl, setRenderOutputUrl] = useState("");
  const [renderBusy, setRenderBusy] = useState(false);
  const [driveConnection, setDriveConnection] = useState({ connected: false, google_email: "" });

  const lyricLines = useMemo(
    () => lyrics.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
    [lyrics]
  );
  const hasAudio = Boolean(audioFile || audioStoragePath);
  const storyboardChecks = useMemo(() => {
    const issues = [];
    if (!concept.premise.trim()) issues.push("Premis cerita belum diisi.");
    if (!concept.main_character.trim()) issues.push("Tokoh utama belum diisi.");
    if (!concept.setting.trim()) issues.push("Lokasi cerita belum diisi.");
    if (!storyboard.length) issues.push("Belum ada adegan storyboard.");
    const sorted = [...storyboard].sort((a,b) => Number(a.start_seconds)-Number(b.start_seconds));
    sorted.forEach((scene,index) => {
      const start=Number(scene.start_seconds), end=Number(scene.end_seconds);
      if (!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start) issues.push("Adegan "+(index+1)+": rentang waktu tidak valid.");
      if (duration>0 && end>duration+0.05) issues.push("Adegan "+(index+1)+": melewati durasi lagu.");
      if (!String(scene.visual_description||"").trim()) issues.push("Adegan "+(index+1)+": deskripsi visual belum diisi.");
      if (index>0 && start<Number(sorted[index-1].end_seconds)-0.05) issues.push("Adegan "+(index+1)+": waktunya bertumpuk dengan adegan sebelumnya.");
    });
    return issues;
  }, [concept, storyboard, duration]);
  const ready = Boolean(hasAudio && lyrics.trim());

  async function loadProjects() {
    if (!supabase || !userId) { setLoadingProjects(false); return; }
    setLoadingProjects(true);
    const { data, error: queryError } = await supabase
      .from("gv_music_story_projects")
      .select("id,title,audio_file_name,audio_storage_path,duration_seconds,status,render_status,render_progress,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(12);
    if (queryError) setError("Gagal memuat proyek tersimpan: " + queryError.message);
    else setSavedProjects(data || []);
    setLoadingProjects(false);
  }

  useEffect(() => { loadProjects(); }, [userId]);

  async function refreshDriveConnection() {
    if (!supabase || !userId) return;
    const { data, error: statusError } = await supabase.functions.invoke("google-drive-oauth-callback", {
      body: { action: "status" }
    });
    if (!statusError && data) {
      setDriveConnection({ connected: Boolean(data.connected), google_email: data.google_email || "" });
    }
  }

  useEffect(() => { refreshDriveConnection(); }, [userId]);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    async function resolveAudioUrl() {
      if (audioFile) {
        objectUrl = URL.createObjectURL(audioFile);
        if (active) setAudioUrl(objectUrl);
        return;
      }
      if (audioStoragePath && supabase) {
        const { data, error: signedError } = await supabase.storage.from(BUCKET)
          .createSignedUrl(audioStoragePath, 60 * 60);
        if (!active) return;
        if (signedError) setError("Audio tersimpan tidak dapat dibuka: " + signedError.message);
        setAudioUrl(data?.signedUrl || "");
        return;
      }
      if (active) setAudioUrl("");
    }
    resolveAudioUrl();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [audioFile, audioStoragePath]);

  function chooseAudio(event) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    setError("");
    setSaveMessage("");
    if (!file) return;
    if (!/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name) && !file.type.startsWith("audio/")) {
      setError("Pilih file audio MP3, WAV, M4A, AAC, OGG, atau FLAC.");
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setError("Ukuran file maksimal 100 MB.");
      return;
    }
    setAudioFile(file);
    setStoryApproved(false);
    setAnalysisData(null);
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
    setDuration(0);
  }

  async function saveProject() {
    if (!supabase || !userId) {
      setError("Koneksi database belum tersedia. Periksa konfigurasi Supabase.");
      return;
    }
    if (!title.trim()) {
      setError("Isi judul proyek terlebih dahulu.");
      return;
    }
    if (!hasAudio) {
      setError("Unggah file audio terlebih dahulu.");
      return;
    }
    setSaving(true);
    setError("");
    setSaveMessage("");
    let currentId = projectId;
    let previousPath = audioStoragePath;
    try {
      const basePayload = {
        user_id: userId,
        title: title.trim(),
        lyrics_text: lyrics,
        duration_seconds: duration || null,
        analysis_data: analysisData || {},
        story_concept: JSON.stringify(concept),
        storyboard_data: storyboard,
        status: storyApproved ? "approved" : (analysisData?.tempo_bpm_estimate ? "analyzed" : (audioStoragePath || audioFile ? "uploaded" : "draft"))
      };
      if (currentId) {
        const { error: updateError } = await supabase.from("gv_music_story_projects")
          .update({ ...basePayload, updated_at: new Date().toISOString() })
          .eq("id", currentId).eq("user_id", userId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("gv_music_story_projects")
          .insert(basePayload).select("id").single();
        if (insertError) throw insertError;
        currentId = data.id;
        setProjectId(currentId);
      }

      let nextPath = previousPath;
      if (audioFile) {
        const fileName = safeFileName(audioFile.name);
        nextPath = userId + "/" + currentId + "/" + Date.now() + "-" + fileName;
        const { error: uploadError } = await supabase.storage.from(BUCKET)
          .upload(nextPath, audioFile, {
            contentType: audioFile.type || "audio/mpeg",
            cacheControl: "3600",
            upsert: false
          });
        if (uploadError) throw uploadError;
        const { error: audioUpdateError } = await supabase.from("gv_music_story_projects")
          .update({
            audio_storage_path: nextPath,
            audio_file_name: audioFile.name,
            audio_mime_type: audioFile.type || "audio/mpeg",
            audio_size_bytes: audioFile.size,
            duration_seconds: duration || null,
            status: "uploaded",
            updated_at: new Date().toISOString()
          })
          .eq("id", currentId).eq("user_id", userId);
        if (audioUpdateError) {
          await supabase.storage.from(BUCKET).remove([nextPath]);
          throw audioUpdateError;
        }
        setAudioStoragePath(nextPath);
        setAudioFile(null);
        if (previousPath && previousPath !== nextPath) {
          await supabase.storage.from(BUCKET).remove([previousPath]);
        }
      }
      setSaveMessage("Proyek berhasil disimpan.");
      await loadProjects();
      return currentId;
    } catch (saveError) {
      setError("Gagal menyimpan proyek: " + (saveError?.message || "Kesalahan tidak diketahui."));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function openProject(id) {
    if (!supabase || !userId) return;
    setError("");
    setSaveMessage("");
    const { data, error: queryError } = await supabase.from("gv_music_story_projects")
      .select("*").eq("id", id).eq("user_id", userId).single();
    if (queryError) {
      setError("Gagal membuka proyek: " + queryError.message);
      return;
    }
    setProjectId(data.id);
    setStoryApproved(data.status === "approved");
    setTitle(data.title || "");
    setLyrics(data.lyrics_text || "");
    setDuration(Number(data.duration_seconds) || 0);
    setAnalysisData(data.analysis_data && Object.keys(data.analysis_data).length ? data.analysis_data : null);
    try { setConcept(data.story_concept ? JSON.parse(data.story_concept) : { premise: "", main_character: "", setting: "", tone: "Drama emosional", opening: "", development: "", climax: "", ending: "" }); } catch { setConcept({ premise: data.story_concept || "", main_character: "", setting: "", tone: "Drama emosional", opening: "", development: "", climax: "", ending: "" }); }
    setStoryboard(Array.isArray(data.storyboard_data) ? data.storyboard_data : []);
    setAudioStoragePath(data.audio_storage_path || "");
    setAudioFile(null);
    setActiveStep("audio");
    setSaveMessage("Proyek dimuat.");
  }

  function newProject() {
    setProjectId("");
    setStoryApproved(false);
    setTitle("");
    setAudioFile(null);
    setAudioStoragePath("");
    setDuration(0);
    setAnalysisData(null);
    setConcept({ premise: "", main_character: "", setting: "", tone: "Drama emosional", opening: "", development: "", climax: "", ending: "" });
    setStoryboard([]);
    setLyrics("");
    setError("");
    setSaveMessage("");
    setActiveStep("audio");
  }

  async function runAnalysis() {
    if (!ready) {
      setError("Unggah audio terlebih dahulu sebelum analisis.");
      return;
    }
    setAnalyzing(true);
    setError("");
    setSaveMessage("");
    const sourceFile = audioFile;
    try {
      const id = await saveProject();
      if (!id) return;
      if (!sourceFile && !audioUrl) throw new Error("Tunggu audio tersimpan selesai dimuat, lalu coba lagi.");
      const result = await analyzeAudioInput(sourceFile, sourceFile ? "" : audioUrl);
      const { error: updateError } = await supabase.from("gv_music_story_projects")
        .update({
          analysis_data: result,
          duration_seconds: result.duration_seconds,
          status: "analyzed",
          updated_at: new Date().toISOString()
        })
        .eq("id", id).eq("user_id", userId);
      if (updateError) throw updateError;
      setDuration(result.duration_seconds);
      setAnalysisData(result);
      setSaveMessage("Analisis selesai dan hasilnya tersimpan.");
      await loadProjects();
    } catch (analysisError) {
      setError("Analisis audio gagal: " + (analysisError?.message || "Kesalahan tidak diketahui."));
    } finally {
      setAnalyzing(false);
    }
  }




  async function saveStoryData() {
    if (!projectId) { setError("Simpan proyek Audio & Lirik terlebih dahulu."); setActiveStep("audio"); return; }
    setStorySaving(true); setError(""); setSaveMessage("");
    const { error: updateError } = await supabase.from("gv_music_story_projects")
      .update({ story_concept: JSON.stringify(concept), storyboard_data: storyboard, status: "storyboard_ready", updated_at: new Date().toISOString() })
      .eq("id", projectId).eq("user_id", userId);
    if (updateError) setError("Gagal menyimpan: " + updateError.message);
    else setSaveMessage("Konsep dan storyboard berhasil disimpan.");
    setStorySaving(false); await loadProjects();
  }
  async function approveStoryboard() {
    if (!projectId) { setError("Simpan proyek Audio & Lirik terlebih dahulu."); return; }
    if (storyboardChecks.length) { setError("Storyboard belum lolos pemeriksaan: " + storyboardChecks[0]); return; }
    setStorySaving(true); setError(""); setSaveMessage("");
    const { error: approvalError } = await supabase.from("gv_music_story_projects")
      .update({ story_concept: JSON.stringify(concept), storyboard_data: storyboard, status: "approved", updated_at: new Date().toISOString() })
      .eq("id", projectId).eq("user_id", userId);
    if (approvalError) setError("Gagal menyetujui storyboard: " + approvalError.message);
    else { setStoryApproved(true); setSaveMessage("Storyboard disetujui. Tahap Produksi Klip sekarang dapat dibuka."); }
    setStorySaving(false); await loadProjects();
  }

  function generateScenePrompts() {
    if (!storyApproved) { setError("Setujui storyboard terlebih dahulu."); return; }
    setError("");
    const master = buildMasterReferencePrompts(concept, title);
    setStoryboard(items => items.map((scene,index) => {
      const flowParts = buildFlowParts(scene,index,concept,title);
      return {...scene,master_reference_prompts:master,flow_parts:flowParts,prompt_text:flowParts.map(part=>part.prompt_text).join("\n\n===== NEXT FLOW PART =====\n\n")};
    }));
    setSaveMessage("Gambar master dan prompt Flow berkelanjutan berhasil dibuat untuk seluruh adegan.");
  }
  async function saveScenePrompts() {
    if (!projectId || !supabase) { setError("Proyek belum tersimpan."); return; }
    setPromptBusy(true); setError(""); setSaveMessage("");
    const { error: updateError } = await supabase.from("gv_music_story_projects")
      .update({ storyboard_data: storyboard, updated_at: new Date().toISOString() })
      .eq("id", projectId).eq("user_id", userId);
    if (updateError) setError("Gagal menyimpan prompt: " + updateError.message);
    else { setSaveMessage("Prompt adegan berhasil disimpan."); await loadProjects(); }
    setPromptBusy(false);
  }
  async function uploadSceneClip(sceneId, file) {
    if (!projectId || !supabase || !userId) { setError("Simpan proyek terlebih dahulu sebelum mengunggah klip."); return; }
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
      setError("Pilih file video MP4, MOV, WEBM, atau M4V."); return;
    }
    const maxBytes = 100 * 1024 * 1024;
    if (file.size > maxBytes) { setError("Ukuran setiap klip maksimal 100 MB untuk tahap unggah ini."); return; }
    setClipBusy(current => ({ ...current, [sceneId]: true }));
    setError(""); setSaveMessage(""); setClipProgress("Mengunggah " + file.name + "…");
    let path = "";
    try {
      const sceneIndex = storyboard.findIndex(item => item.id === sceneId);
      if (sceneIndex < 0) throw new Error("Adegan tidak ditemukan.");
      const pathName = safeFileName(file.name);
      path = userId + "/" + projectId + "/scene-" + String(sceneIndex + 1).padStart(2, "0") + "-" + Date.now() + "-" + pathName;
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "video/mp4", cacheControl: "3600", upsert: false
      });
      if (uploadError) throw uploadError;
      const nextStoryboard = storyboard.map(item => item.id === sceneId
        ? { ...item, clip_storage_path: path, clip_file_name: file.name, clip_size_bytes: file.size, clip_mime_type: file.type || "video/mp4" }
        : item);
      const { error: updateError } = await supabase.from("gv_music_story_projects")
        .update({ storyboard_data: nextStoryboard, updated_at: new Date().toISOString() })
        .eq("id", projectId).eq("user_id", userId);
      if (updateError) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw updateError;
      }
      const { data: signed, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
      if (signedError) throw signedError;
      setStoryboard(nextStoryboard);
      setClipUrls(current => ({ ...current, [sceneId]: signed?.signedUrl || "" }));
      setSaveMessage("Video adegan " + (sceneIndex + 1) + " berhasil diunggah dan disimpan.");
      setClipProgress("");
    } catch (uploadError) {
      setError("Gagal mengunggah klip: " + (uploadError?.message || "Kesalahan tidak diketahui."));
      setClipProgress("");
    } finally {
      setClipBusy(current => ({ ...current, [sceneId]: false }));
    }
  }

  async function startFinalRender() {
    if (!projectId || !supabase) { setError("Simpan dan buka proyek terlebih dahulu."); return; }
    if (!storyApproved || !storyboard.length || storyboard.some(scene => !scene.clip_storage_path)) {
      setError("Storyboard harus disetujui dan seluruh klip adegan harus tersedia.");
      return;
    }
    if (renderStatus === "queued" || renderStatus === "processing") return;
    setRenderBusy(true); setError(""); setRenderError(""); setRenderOutputUrl("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("dispatch-music-story-render", {
        body: { project_id: projectId }
      });
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.error);
      setRenderStatus("queued"); setRenderProgress(0);
      setSaveMessage(data?.message || "Render berhasil masuk antrean GitHub Actions.");
    } catch (dispatchError) {
      setError("Gagal memulai render: " + (dispatchError?.message || "Kesalahan tidak diketahui."));
    } finally {
      setRenderBusy(false);
    }
  }

  useEffect(() => {
    if (activeStep !== "render" || !projectId || !supabase) return;
    let active = true;
    let timer = null;
    const refresh = async () => {
      const { data, error: queryError } = await supabase.from("gv_music_story_projects")
        .select("render_status,render_progress,render_error,render_output_bucket,render_output_path")
        .eq("id", projectId).eq("user_id", userId).maybeSingle();
      if (!active || queryError || !data) return;
      const status = data.render_status || "not_started";
      setRenderStatus(status);
      setRenderProgress(Number(data.render_progress) || 0);
      setRenderError(data.render_error || "");
      if (status === "completed" && data.render_output_bucket === "google-drive" && data.render_output_path) {
        if (active) setRenderOutputUrl(data.render_output_path);
      } else if (status === "completed" && data.render_output_bucket && data.render_output_path) {
        const { data: signed, error: signedError } = await supabase.storage
          .from(data.render_output_bucket).createSignedUrl(data.render_output_path, 60 * 60);
        if (active && !signedError) setRenderOutputUrl(signed?.signedUrl || "");
        if (active && signedError) setRenderError("Video selesai, tetapi tautan pratinjau gagal dibuat: " + signedError.message);
      }
    };
    refresh();
    if (renderStatus === "queued" || renderStatus === "processing") timer = window.setInterval(refresh, 5000);
    return () => { active = false; if (timer) window.clearInterval(timer); };
  }, [activeStep, projectId, renderStatus, userId]);

  async function openSceneClip(scene) {
    if (clipUrls[scene.id]) return clipUrls[scene.id];
    if (!scene.clip_storage_path || !supabase) return "";
    const { data, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(scene.clip_storage_path, 60 * 60);
    if (signedError) { setError("Klip tidak dapat dibuka: " + signedError.message); return ""; }
    const url = data?.signedUrl || "";
    setClipUrls(current => ({ ...current, [scene.id]: url }));
    return url;
  }

  async function copyAllPrompts() {
    const master=storyboard[0]?.master_reference_prompts||{};
    const masterText=Object.entries(master).map(([key,value])=>"===== MASTER "+key.toUpperCase()+" =====\n"+value).join("\n\n");
    const sceneText=storyboard.map((scene,index)=>"===== ADEGAN "+String(index+1).padStart(2,"0")+" | "+formatDuration(scene.start_seconds)+"–"+formatDuration(scene.end_seconds)+" =====\n"+(scene.flow_parts||[]).map(part=>"----- BAGIAN "+part.part_number+" ("+formatDuration(part.start_seconds)+"–"+formatDuration(part.end_seconds)+") -----\n"+part.prompt_text).join("\n\n")).join("\n\n");
    const text=[masterText,sceneText].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(text); setSaveMessage("Semua prompt gambar master dan video berhasil disalin."); }
    catch { setError("Clipboard tidak tersedia. Salin prompt dari kotak teks."); }
  }
  async function copyOnePrompt(value) {
    try { await navigator.clipboard.writeText(value || ""); setSaveMessage("Prompt adegan berhasil disalin."); }
    catch { setError("Clipboard tidak tersedia di browser ini."); }
  }

  function updateConcept(key, value) { setStoryApproved(false); setConcept(p => ({ ...p, [key]: value })); }

  async function generateConceptAutomatically() {
    if (!lyrics.trim()) { setError("Masukkan lirik lengkap terlebih dahulu di tab Audio & Lirik."); setActiveStep("audio"); return; }
    if (!projectId) { setError("Simpan proyek Audio & Lirik terlebih dahulu."); setActiveStep("audio"); return; }
    setStorySaving(true); setError(""); setSaveMessage("");
    const generated = buildAutomaticConcept(lyrics, title, analysisData);
    setConcept(generated);
    setStoryboard([]);
    setStoryApproved(false);
    const { error: updateError } = await supabase.from("gv_music_story_projects")
      .update({ story_concept: JSON.stringify(generated), storyboard_data: [], status: "analyzed", updated_at: new Date().toISOString() })
      .eq("id", projectId).eq("user_id", userId);
    if (updateError) setError("Konsep berhasil disusun, tetapi gagal disimpan: " + updateError.message);
    else { setSaveMessage("Konsep cerita otomatis berhasil dibuat dari tema dan isi lirik. Periksa lalu lanjutkan ke Storyboard."); await loadProjects(); }
    setStorySaving(false);
  }

  async function generateStoryboardAutomatically() {
    if (!projectId) { setError("Simpan proyek Audio & Lirik terlebih dahulu."); setActiveStep("audio"); return; }
    if (!concept.premise.trim() || !concept.main_character.trim() || !concept.setting.trim()) {
      setError("Lengkapi premis, tokoh utama, dan lokasi di Konsep Cerita terlebih dahulu.");
      setActiveStep("concept");
      return;
    }
    if (!lyrics.trim() || !duration) { setError("Lirik dan durasi audio harus tersedia."); return; }
    const generated = buildAutomaticStoryboard(lyrics, duration, concept);
    setStoryApproved(false);
    setStoryboard(generated);
    setStorySaving(true);
    setError("");
    setSaveMessage("");
    const { error: updateError } = await supabase.from("gv_music_story_projects")
      .update({ story_concept: JSON.stringify(concept), storyboard_data: generated, status: "storyboard_ready", updated_at: new Date().toISOString() })
      .eq("id", projectId).eq("user_id", userId);
    if (updateError) setError("Storyboard dibuat, tetapi gagal disimpan: " + updateError.message);
    else { setSaveMessage("Storyboard otomatis berhasil dibuat dan disimpan. Periksa setiap adegan sebelum disetujui."); await loadProjects(); }
    setStorySaving(false);
  }

  function addScene() {
    setStoryApproved(false);
    const prev = storyboard[storyboard.length - 1];
    const start = prev ? Number(prev.end_seconds) || 0 : 0;
    setStoryboard(items => [...items, { id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), start_seconds: start, end_seconds: Math.min(Number(duration) || start + 15, start + 15), music_section: "Verse", lyric_excerpt: "", visual_description: "", character_action: "", camera: "", continuity_notes: "" }]);
  }
  function updateScene(id, key, value) { setStoryApproved(false); setStoryboard(items => items.map(s => s.id === id ? { ...s, [key]: value } : s)); }
  function removeScene(id) { setStoryApproved(false); setStoryboard(items => items.filter(s => s.id !== id)); }

  const maxEnergyLevel = Math.max(0.001, ...(analysisData?.energy_profile || []).map(item => item.rms));

  async function goNext() {
    if (!ready) {
      setError("Unggah audio dan masukkan lirik terlebih dahulu.");
      return;
    }
    setError("");
    const id = await saveProject();
    if (id) setActiveStep("concept");
  }

  return (
    <section className="content music-story-page">
      <div className="music-story-heading">
        <div>
          <div className="eyebrow">PRODUKSI VIDEO MUSIK BERBASIS CERITA</div>
          <h1>GV <em>Music Story</em></h1>
          <p>Bangun video musik 16:9 sebagai satu cerita utuh mengikuti perjalanan lagu dari awal sampai akhir.</p>
        </div>
        <div className="music-story-heading-actions">
          <button type="button" className="music-story-secondary" onClick={newProject}>＋ Proyek Baru</button>
          <div className="music-story-format"><strong>16:9</strong><span>FULL SONG</span></div>
        </div>
      </div>

      <nav className="music-story-steps" aria-label="Tahapan GV Music Story">
        {STEPS.map((step, index) => (
          <button key={step.id} type="button"
            className={activeStep === step.id ? "music-story-step active" : "music-story-step"}
            onClick={() => { if ((step.id === "clips" || step.id === "render") && !storyApproved) { setError("Selesaikan dan setujui storyboard terlebih dahulu."); setActiveStep("storyboard"); return; } setError(""); setActiveStep(step.id); }}>
            <span>{step.number}</span><strong>{step.label}</strong>
            {index < STEPS.length - 1 && <i aria-hidden="true">›</i>}
          </button>
        ))}
      </nav>

      {activeStep === "audio" && (
        <div className="music-story-grid">
          <article className="music-story-panel">
            <div className="music-story-panel-title"><span>01 / SUMBER MUSIK</span><h2>Masukkan audio dan lirik</h2><p>Gunakan file lagu final. Audio asli akan menjadi acuan durasi video.</p></div>
            <label className="music-story-field">Judul proyek
              <input value={title} onChange={event => setTitle(event.target.value)} placeholder="Contoh: Rindu yang Tertinggal" />
            </label>
            <div className="music-story-upload">
              <div className="music-story-upload-icon">♫</div>
              <strong>{audioFile ? audioFile.name : savedProjects.find(item => item.id === projectId)?.audio_file_name || (audioStoragePath ? "Audio tersimpan di proyek" : "Unggah file lagu")}</strong>
              <span>{audioFile ? (audioFile.size / (1024 * 1024)).toFixed(1) + " MB" : "MP3, WAV, M4A, AAC, OGG, atau FLAC · Maks. 100 MB"}</span>
              <label className="music-story-file-button">Pilih Audio<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={chooseAudio} /></label>
            </div>
            {audioUrl && (
              <div className="music-story-audio-preview">
                <audio controls src={audioUrl} onLoadedMetadata={event => {
                  const seconds = Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0;
                  if (seconds > 0) setDuration(seconds);
                }} />
                <span>Durasi terdeteksi: {formatDuration(duration)}</span>
              </div>
            )}
            {analysisData && (
              <div className="music-story-analysis">
                <div className="music-story-analysis-head"><strong>Hasil analisis awal</strong><span>PERKIRAAN OTOMATIS</span></div>
                <div className="music-story-analysis-stats">
                  <div><b>{analysisData.tempo_bpm_estimate || "—"}</b><span>BPM perkiraan</span></div>
                  <div><b>{formatDuration(analysisData.duration_seconds)}</b><span>Durasi audio</span></div>
                  <div><b>{analysisData.tempo_confidence || "—"}</b><span>Keyakinan tempo</span></div>
                </div>
                <div className="music-story-energy-label">Profil energi lagu · blok 5 detik</div>
                <div className="music-story-energy-bars" role="img" aria-label="Profil energi audio per lima detik">
                  {(analysisData.energy_profile || []).map((item, index) => (
                    <span key={index} title={formatDuration(item.start_seconds) + "–" + formatDuration(item.end_seconds)}
                      style={{ height: Math.max(8, Math.round((item.rms / maxEnergyLevel) * 100)) + "%" }} />
                  ))}
                </div>
                <p className="music-story-analysis-note">Tempo dan kandidat ketukan masih berupa perkiraan dari energi audio. Vokal, instrumen, serta timestamp lirik belum dipisahkan otomatis.</p>
              </div>
            )}
            <label className="music-story-field">Lirik lengkap
              <textarea rows="12" value={lyrics} onChange={event => { setStoryApproved(false); setLyrics(event.target.value); }} placeholder={"Tempel lirik lengkap di sini.\n\nPisahkan setiap baris lirik dengan baris baru."} />
            </label>
            <div className="music-story-form-footer">
              <span>{lyricLines.length} baris lirik · {formatDuration(duration)}</span>
              <div className="music-story-action-row">
                <button type="button" className="music-story-primary" onClick={saveProject} disabled={saving || !hasAudio}>{saving ? "Menyimpan…" : "Simpan Proyek"}</button>
                <button type="button" className="music-story-secondary" onClick={runAnalysis} disabled={saving || analyzing || !ready}>{analyzing ? "Menganalisis…" : "Analisis Audio"}</button>
                <button type="button" className="music-story-primary" onClick={goNext} disabled={!ready}>Lanjut ke Konsep Cerita <b>→</b></button>
              </div>
            </div>
            {saveMessage && <div className="music-story-success">{saveMessage}</div>}
            {error && <div className="music-story-error">{error}</div>}
          </article>

          <aside className="music-story-panel music-story-side">
            <div className="music-story-panel-title"><span>ALUR KERJA</span><h2>Bagaimana prosesnya?</h2></div>
            <ol className="music-story-checklist">
              <li><b>01</b><div><strong>Analisis musik</strong><p>Durasi, tempo, ketukan, energi, dan bagian vokal/instrumental.</p></div></li>
              <li><b>02</b><div><strong>Konsep otomatis</strong><p>Konsep cerita disusun dari tema dan isi lirik, lalu bisa diedit.</p></div></li>
              <li><b>03</b><div><strong>Storyboard detail</strong><p>Setiap adegan punya waktu, lirik, emosi, visual, dan gerakan kamera.</p></div></li>
              <li><b>04</b><div><strong>Produksi & sinkronisasi</strong><p>Klip disusun di timeline dan dipadukan dengan audio asli.</p></div></li>
            </ol>
            <div className="music-story-notice"><strong>Catatan tahap ini</strong><p>Proyek, audio, lirik, dan hasil analisis awal tersimpan secara privat. Analisis ini memperkirakan tempo serta profil energi; sinkronisasi vokal dan timestamp lirik menyusul.</p></div>
            <div className="music-story-project-list">
              <div className="music-story-project-list-head"><strong>Proyek tersimpan</strong><button type="button" onClick={loadProjects}>↻</button></div>
              {loadingProjects ? <p>Memuat proyek…</p> : savedProjects.length === 0 ? <p>Belum ada proyek tersimpan.</p> : savedProjects.map(item => (
                <button type="button" key={item.id} className={item.id === projectId ? "music-story-project-item selected" : "music-story-project-item"} onClick={() => openProject(item.id)}>
                  <strong>{item.title}</strong><span>{item.audio_file_name || "Audio belum diunggah"} · {formatDuration(item.duration_seconds)}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}


      {activeStep === "concept" && (
        <div className="music-story-panel">
          <div className="music-story-panel-title"><span>02 / STORY ENGINE</span><h2>Rancang cerita utama</h2><p>Buat satu alur film pendek yang berkembang mengikuti perjalanan lagu.</p></div>
          <div className="music-story-source-summary"><span>PROYEK</span><strong>{title || "Belum diberi judul"}</strong><span>DURASI</span><strong>{formatDuration(duration)}</strong></div>
          <div className="music-story-notice"><strong>Konsep dibuat dari lirik</strong><p>Sistem membaca tema dan kata kunci lirik untuk menyusun premis, tokoh, latar, konflik, klimaks, dan penutup. Hasil otomatis adalah draf awal yang bisa Mas edit.</p></div>
          <div className="music-story-action-row"><button type="button" className="music-story-primary" disabled={storySaving || !projectId || !lyrics.trim()} onClick={generateConceptAutomatically}>{storySaving ? "Menyusun konsep…" : "✦ Generate Konsep Cerita Otomatis"}</button></div>
          <label className="music-story-field">Premis / inti cerita<textarea rows="3" value={concept.premise} onChange={e => updateConcept("premise",e.target.value)} placeholder="Apa inti cerita lagu ini?" /></label>
          <div className="music-story-grid">
            <label className="music-story-field">Tokoh utama<input value={concept.main_character} onChange={e => updateConcept("main_character",e.target.value)} /></label>
            <label className="music-story-field">Lokasi / latar<input value={concept.setting} onChange={e => updateConcept("setting",e.target.value)} /></label>
          </div>
          <label className="music-story-field">Nuansa cerita<select value={concept.tone} onChange={e => updateConcept("tone",e.target.value)}>{["Drama emosional","Romantis hangat","Melankolis","Inspiratif","Komedi ringan","Sinema realistis"].map(x=><option key={x}>{x}</option>)}</select></label>
          <div className="music-story-grid">
            {["opening","development","climax","ending"].map((k,i)=><label className="music-story-field" key={k}>{["Pembuka","Perkembangan konflik","Klimaks","Penutup"][i]}<textarea rows="3" value={concept[k]} onChange={e=>updateConcept(k,e.target.value)} placeholder={["Bagaimana cerita dimulai?","Apa yang berkembang?","Momen emosional terkuat?","Bagaimana cerita berakhir?"][i]} /></label>)}
          </div>
          <div className="music-story-action-row"><button className="music-story-primary" type="button" disabled={storySaving||!projectId} onClick={saveStoryData}>{storySaving?"Menyimpan…":"Simpan Konsep"}</button><button className="music-story-secondary" type="button" onClick={()=>setActiveStep("storyboard")}>Lanjut ke Storyboard →</button></div>
          {!projectId&&<p className="music-story-analysis-note">Simpan proyek Audio & Lirik terlebih dahulu.</p>}
          {saveMessage&&<div className="music-story-success">{saveMessage}</div>}{error&&<div className="music-story-error">{error}</div>}
        </div>
      )}
      {activeStep === "storyboard" && (
        <div className="music-story-panel">
          <div className="music-story-panel-title"><span>03 / SCENE TIMELINE</span><h2>Storyboard per adegan</h2><p>Klik Generate Storyboard Otomatis untuk mengisi seluruh adegan dari durasi, lirik, dan konsep cerita. Hasilnya bisa diedit dan perlu diperiksa sebelum disetujui.</p></div>
          <div className="music-story-source-summary"><span>PROYEK</span><strong>{title}</strong><span>DURASI LAGU</span><strong>{formatDuration(duration)}</strong><span>ADEGAN</span><strong>{storyboard.length}</strong></div>
          {storyboard.map((s,i)=><article className="music-story-panel" key={s.id} style={{marginBottom:16}}>
            <div className="music-story-panel-title"><span>ADEGAN {String(i+1).padStart(2,"0")}</span><button type="button" className="music-story-secondary" onClick={()=>removeScene(s.id)}>Hapus adegan</button></div>
            <div className="music-story-grid">
              <label className="music-story-field">Mulai (detik)<input type="number" min="0" step="0.1" value={s.start_seconds} onChange={e=>updateScene(s.id,"start_seconds",e.target.value)} /></label>
              <label className="music-story-field">Selesai (detik)<input type="number" min="0" step="0.1" value={s.end_seconds} onChange={e=>updateScene(s.id,"end_seconds",e.target.value)} /></label>
              <label className="music-story-field">Bagian lagu<select value={s.music_section} onChange={e=>updateScene(s.id,"music_section",e.target.value)}>{["Intro","Verse","Pre-Chorus","Chorus","Interlude","Bridge","Outro"].map(x=><option key={x}>{x}</option>)}</select></label>
              <label className="music-story-field">Potongan lirik<input value={s.lyric_excerpt} onChange={e=>updateScene(s.id,"lyric_excerpt",e.target.value)} /></label>
            </div>
            <label className="music-story-field">Deskripsi visual<textarea rows="2" value={s.visual_description} onChange={e=>updateScene(s.id,"visual_description",e.target.value)} /></label>
            <div className="music-story-grid"><label className="music-story-field">Aksi tokoh<textarea rows="2" value={s.character_action} onChange={e=>updateScene(s.id,"character_action",e.target.value)} /></label><label className="music-story-field">Kamera & gerakan<textarea rows="2" value={s.camera} onChange={e=>updateScene(s.id,"camera",e.target.value)} /></label></div>
            <label className="music-story-field">Catatan kontinuitas<textarea rows="2" value={s.continuity_notes} onChange={e=>updateScene(s.id,"continuity_notes",e.target.value)} /></label>
          </article>)}
          <div className="music-story-action-row"><button type="button" className="music-story-primary" disabled={storySaving||!projectId||!lyrics.trim()||!duration} onClick={generateStoryboardAutomatically}>{storySaving?"Membuat & menyimpan…":"✦ Generate Storyboard Otomatis"}</button><button type="button" className="music-story-secondary" onClick={addScene}>＋ Tambah Adegan Manual</button><button type="button" className="music-story-secondary" disabled={storySaving||!projectId} onClick={saveStoryData}>{storySaving?"Menyimpan…":"Simpan Storyboard"}</button><button type="button" className="music-story-primary" disabled={storySaving||!projectId||storyboardChecks.length>0} onClick={approveStoryboard}>{storySaving?"Memproses…":"Setujui Storyboard"}</button></div>
          <div className={storyboardChecks.length ? "music-story-notice" : "music-story-success"}><strong>{storyApproved ? "Storyboard telah disetujui" : storyboardChecks.length ? "Perlu diperbaiki sebelum persetujuan" : "Storyboard siap disetujui"}</strong>{storyboardChecks.length ? <ul>{storyboardChecks.map((issue,i)=><li key={i}>{issue}</li>)}</ul> : <p>Waktu adegan valid, tidak bertumpuk, dan setiap adegan memiliki deskripsi visual.</p>}</div>
          {!projectId&&<p className="music-story-analysis-note">Simpan proyek Audio & Lirik terlebih dahulu.</p>}
          {saveMessage&&<div className="music-story-success">{saveMessage}</div>}{error&&<div className="music-story-error">{error}</div>}
        </div>
      )}
      {activeStep === "clips" && storyApproved && (
        <div className="music-story-panel">
          <div className="music-story-panel-title"><span>04 / PROMPT STUDIO</span><h2>Gambar Master & Prompt Flow Berkelanjutan</h2><p>Durasi setiap adegan maksimal 50 detik dan dibagi menjadi prompt 10 detik. Bagian pertama memakai gambar master; bagian berikutnya memakai hasil video sebelumnya sebagai referensi kelanjutan.</p></div>
          <div className="music-story-source-summary"><span>PROYEK</span><strong>{title || "Belum diberi judul"}</strong><span>ADEGAN</span><strong>{storyboard.length}</strong><span>FORMAT</span><strong>16:9</strong></div>
          <div className="music-story-notice"><strong>Urutan produksi Flow</strong><p>1) Buat tiga gambar master di Flow: karakter, lokasi, dan gaya visual. 2) Prompt bagian 1 memakai gambar master. 3) Prompt bagian 2–5 memakai video bagian sebelumnya sebagai referensi video. 4) Simpan satu hasil video maksimal 50 detik untuk setiap adegan besar. Adegan terakhir otomatis menyesuaikan sisa durasi lagu.</p></div>
          {storyboard[0]?.master_reference_prompts && <article className="music-story-panel" style={{marginBottom:16}}>
            <div className="music-story-panel-title"><span>MASTER REFERENCES</span><strong>3 gambar acuan</strong></div>
            {Object.entries(storyboard[0].master_reference_prompts).map(([key,value])=><label className="music-story-field" key={key}>Prompt gambar master — {key==="character"?"Karakter":key==="location"?"Lokasi":"Gaya visual"}<textarea rows="5" value={value} onChange={e=>setStoryboard(items=>items.map((item,index)=>index===0?{...item,master_reference_prompts:{...item.master_reference_prompts,[key]:e.target.value}}:item))}/><button type="button" className="music-story-secondary" onClick={()=>copyOnePrompt(value)}>Salin prompt gambar</button></label>)}
          </article>}
          <div className="music-story-action-row">
            <button type="button" className="music-story-primary" onClick={generateScenePrompts}>✦ Buat Prompt Semua Adegan</button>
            <button type="button" className="music-story-secondary" onClick={saveScenePrompts} disabled={promptBusy || !storyboard.some(s => s.prompt_text)}>{promptBusy ? "Menyimpan…" : "Simpan Prompt"}</button>
            <button type="button" className="music-story-secondary" onClick={copyAllPrompts} disabled={!storyboard.some(s => s.prompt_text)}>Salin Semua Prompt</button>
          </div>
          {storyboard.map((scene,index) => (
            <article className="music-story-panel" key={scene.id} style={{marginBottom:16}}>
              <div className="music-story-panel-title"><span>ADEGAN {String(index+1).padStart(2,"0")} · {formatDuration(scene.start_seconds)}–{formatDuration(scene.end_seconds)}</span><button type="button" className="music-story-secondary" disabled={!scene.prompt_text} onClick={()=>copyOnePrompt(scene.prompt_text)}>Salin Prompt</button></div>
              <div className="music-story-source-summary"><span>BAGIAN LAGU</span><strong>{scene.music_section || "—"}</strong><span>CUE LIRIK</span><strong>{scene.lyric_excerpt || "Tidak ditentukan"}</strong></div>
              {(scene.flow_parts||[]).length ? scene.flow_parts.map((part,partIndex)=><label className="music-story-field" key={part.part_number}>Prompt Flow bagian {part.part_number} · {formatDuration(part.start_seconds)}–{formatDuration(part.end_seconds)} ({part.duration_seconds} detik)<textarea rows="8" value={part.prompt_text||""} onChange={e=>setStoryboard(items=>items.map((item,i)=>i===index?{...item,flow_parts:item.flow_parts.map((p,j)=>j===partIndex?{...p,prompt_text:e.target.value}:p),prompt_text:item.flow_parts.map((p,j)=>j===partIndex?e.target.value:p.prompt_text).join("\n\n===== NEXT FLOW PART =====\n\n")}:item))}/><button type="button" className="music-story-secondary" onClick={()=>copyOnePrompt(part.prompt_text)}>Salin bagian {part.part_number}</button></label>) : <p className="music-story-analysis-note">Klik Buat Prompt Semua Adegan untuk membuat prompt berkelanjutan.</p>}
            </article>
          ))}
          <div className="music-story-action-row"><button type="button" className="music-story-secondary" onClick={()=>setActiveStep("storyboard")}>← Kembali ke Storyboard</button><button type="button" className="music-story-primary" onClick={saveScenePrompts} disabled={promptBusy || !storyboard.some(s => s.prompt_text)}>{promptBusy ? "Menyimpan…" : "Simpan Perubahan Prompt"}</button></div>
          {saveMessage&&<div className="music-story-success">{saveMessage}</div>}{error&&<div className="music-story-error">{error}</div>}
          <p className="music-story-analysis-note">Tahap ini hanya menyiapkan teks prompt. Tidak menjalankan Flow, tidak membuat klip, dan tidak memakai kredit.</p>
        </div>
      )}
      {activeStep === "render" && storyApproved && (
        <div className="music-story-panel">
          <div className="music-story-panel-title"><span>05 / FINAL RENDER</span><h2>Timeline & Render Final</h2><p>Setiap hasil Flow berdurasi maksimal 50 detik disusun sesuai timeline storyboard. Adegan terakhir menyesuaikan sisa durasi lagu; transisi silang 0,35 detik dibuat di batas adegan dan audio asli tetap berjalan utuh.</p></div>
          <div className="music-story-notice"><strong>Penyimpanan hasil akhir</strong><p>{driveConnection.connected ? "Google Drive terhubung: " + driveConnection.google_email + ". Hasil akan disimpan di GV / Music Story / Video Hasil Render." : "Google Drive belum terhubung. Buka Pengaturan → Integrasi untuk menghubungkan akun Drive."}</p></div>
          <div className="music-story-source-summary"><span>PROYEK</span><strong>{title || "Belum diberi judul"}</strong><span>DURASI</span><strong>{formatDuration(duration)}</strong><span>KLIP</span><strong>{storyboard.filter(scene => scene.clip_storage_path).length} / {storyboard.length}</strong><span>FORMAT</span><strong>1920 × 1080 · 16:9</strong></div>
          <div className="music-story-notice"><strong>Susunan timeline</strong><p>Setiap klip mengisi rentang adegannya masing-masing. Jika durasi video Flow lebih pendek dari adegan, video akan di-loop dan dipotong tepat di batas adegan. Audio lagu asli menjadi satu jalur kontinu dari awal hingga akhir. Render dijalankan di GitHub Actions menggunakan FFmpeg, tanpa GPU dan tanpa layanan berbayar tambahan.</p></div>
          <div className="music-story-panel" style={{marginBottom:16}}>
            <div className="music-story-panel-title"><span>PREVIEW TIMELINE</span><strong>{storyboard.length} ADEGAN</strong></div>
            {storyboard.map((scene,index) => (
              <div className="music-story-source-summary" key={scene.id} style={{marginBottom:8}}>
                <span>{String(index+1).padStart(2,"0")} · {formatDuration(scene.start_seconds)}–{formatDuration(scene.end_seconds)}</span>
                <strong>{scene.clip_file_name || "Klip belum tersedia"}</strong>
                <span>{Math.max(0, Number(scene.end_seconds)-Number(scene.start_seconds)).toFixed(1)} detik</span>
                <strong>{scene.clip_storage_path ? "Siap" : "Belum ada klip"}</strong>
              </div>
            ))}
          </div>
          {storyboard.map((scene,index) => (
            <article className="music-story-panel" key={scene.id} style={{marginBottom:16}}>
              <div className="music-story-panel-title"><span>ADEGAN {String(index+1).padStart(2,"0")} · {formatDuration(scene.start_seconds)}–{formatDuration(scene.end_seconds)}</span><strong>{scene.clip_storage_path ? "Video tersimpan" : "Video belum diunggah"}</strong></div>
              <div className="music-story-source-summary"><span>BAGIAN LAGU</span><strong>{scene.music_section || "—"}</strong><span>NAMA FILE</span><strong>{scene.clip_file_name || "Belum ada file"}</strong></div>
              <label className="music-story-file-button">{clipBusy[scene.id] ? "Mengunggah…" : scene.clip_storage_path ? "Ganti Video Adegan" : "Pilih Video Adegan"}
                <input type="file" accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v" disabled={Boolean(clipBusy[scene.id]) || renderStatus === "queued" || renderStatus === "processing"} onChange={event => { const file=event.target.files?.[0]; event.target.value=""; if(file) uploadSceneClip(scene.id,file); }} />
              </label>
              {scene.clip_storage_path && <button type="button" className="music-story-secondary" onClick={async()=>{const url=await openSceneClip(scene);if(url)window.open(url,"_blank","noopener,noreferrer");}}>Pratinjau Video</button>}
            </article>
          ))}
          {clipProgress && <div className="music-story-analysis-note">{clipProgress}</div>}
          <div className="music-story-notice">
            <strong>Status render: {({not_started:"Belum dimulai",queued:"Dalam antrean",processing:"Sedang diproses",completed:"Selesai",failed:"Gagal"})[renderStatus] || renderStatus}</strong>
            {(renderStatus === "queued" || renderStatus === "processing") && <p>Proses render berjalan di server GitHub Actions. Halaman ini memeriksa progres secara otomatis.</p>}
            {(renderStatus === "queued" || renderStatus === "processing" || renderStatus === "completed") && <p>Progres: {renderProgress}%</p>}
            {(renderStatus === "queued" || renderStatus === "processing" || renderStatus === "completed") && <div style={{height:8,background:"var(--border, #ddd)",borderRadius:8,overflow:"hidden"}}><div style={{height:"100%",width:renderProgress+"%",background:"var(--accent, #16a34a)",transition:"width .3s"}} /></div>}
            {renderError && <p>{renderError}</p>}
          </div>
          {renderOutputUrl && <div className="music-story-success"><strong>Video final siap.</strong><p>MP4 16:9 sudah tersimpan. Klik tombol untuk membuka hasil render.</p><button type="button" className="music-story-primary" onClick={()=>window.open(renderOutputUrl,"_blank","noopener,noreferrer")}>Buka Video Final</button></div>}
          <div className="music-story-action-row">
            <button type="button" className="music-story-secondary" onClick={()=>setActiveStep("clips")}>← Kembali ke Prompt Adegan</button>
            <button type="button" className="music-story-primary" disabled={!driveConnection.connected || !projectId || !storyboard.length || storyboard.some(scene=>!scene.clip_storage_path) || renderBusy || renderStatus==="queued" || renderStatus==="processing"} onClick={startFinalRender}>{renderBusy ? "Menyiapkan render…" : renderStatus==="completed" ? "Render Ulang" : "Mulai Render Final"}</button>
          </div>
          {saveMessage && <div className="music-story-success">{saveMessage}</div>}
          {error && <div className="music-story-error">{error}</div>}
          <p className="music-story-analysis-note">Hasil akhir diunggah langsung ke folder Google Drive GV / Music Story / Video Hasil Render.</p>
        </div>
      )}
      {(activeStep === "clips" || activeStep === "render") && !storyApproved && <div className="music-story-panel"><h2>Storyboard belum disetujui</h2><p>Periksa storyboard dan setujui terlebih dahulu sebelum masuk tahap produksi.</p><button type="button" className="music-story-secondary" onClick={()=>setActiveStep("storyboard")}>Buka Storyboard</button></div>}
      <footer>GETARAN VIRTUAL <span>•</span> GV MUSIC STORY</footer>
    </section>
  );
}