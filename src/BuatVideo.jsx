import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabaseClient";

const BUCKET = "gv-music-story-assets";
const ACCEPT_AUDIO = ".mp3,.wav,.m4a,.aac,.ogg";
const ACCEPT_VIDEO = ".mp4,.mov,.m4v,.webm";

function safeName(value) {
  return String(value || "file").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(0, 90);
}
function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function parseClock(value) {
  const match = String(value).trim().match(/^(\d{1,3}):(\d{1,2})$/);
  if (!match || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
function wavBlob(buffer, start, end) {
  const rate = buffer.sampleRate, first = Math.max(0, Math.floor(start * rate));
  const last = Math.min(buffer.length, Math.floor(end * rate)), length = last - first, channels = buffer.numberOfChannels;
  if (length < rate) throw new Error("Potongan musik minimal 1 detik.");
  const bytes = 2, ab = new ArrayBuffer(44 + length * channels * bytes), view = new DataView(ab);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, "RIFF"); view.setUint32(4, 36 + length * channels * bytes, true); write(8, "WAVE"); write(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * bytes, true);
  view.setUint16(32, channels * bytes, true); view.setUint16(34, 16, true); write(36, "data"); view.setUint32(40, length * channels * bytes, true);
  let offset = 44;
  // Ambil data tiap channel sekali saja; hindari pemanggilan getChannelData berulang jutaan kali.
  const channelData = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  for (let i = first; i < last; i++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][i]));
      view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

function readAudioDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => { const duration = audio.duration; URL.revokeObjectURL(url); Number.isFinite(duration) ? resolve(duration) : reject(new Error("Durasi musik tidak terbaca.")); };
    audio.onerror = () => { URL.revokeObjectURL(url); reject(new Error("File musik tidak dapat dibaca browser.")); };
    audio.src = url;
  });
}

function buildAutomaticStory(title, lyrics = "") {
  const song = String(title || "").trim();
  const source = String(lyrics || "").replace(/\s+/g, " ").trim();
  const text = (song + " " + source).toLowerCase();
  const hasBreakup = /perpisah|berpisah|kehilangan|ditinggal|mantan|tak bersama|berakhir|ora\s*maksane|merelakan|mengikhlaskan/.test(text);
  const hasLonging = /rindu|kangen|menunggu|menanti|ngenteni|jarak|kembali|pulang/.test(text);
  const hasBetrayal = /luka|kecewa|bohong|palsu|khianat|air mata|terluka/.test(text);
  const hasHope = /mimpi|harapan|berjuang|perjuang|bangkit|usaha|masa depan/.test(text);
  const theme = hasBreakup ? {
    name: "hubungan yang berakhir dan proses mengikhlaskan",
    start: "Dua tokoh diperkenalkan melalui kebersamaan yang nyata dan hubungan yang sudah terjalin.",
    middle: "Perbedaan perasaan memunculkan percakapan sulit, usaha memahami, penolakan, dan keputusan untuk berpisah.",
    end: "Tokoh utama menerima keputusan tersebut, mendapat dukungan, dan mulai membangun kehidupan baru."
  } : hasBetrayal ? {
    name: "kepercayaan yang retak dan keberanian mengambil keputusan",
    start: "Tokoh utama menjalani hubungan atau keadaan yang awalnya tampak baik.",
    middle: "Sebuah tindakan atau pengakuan mengubah keadaan; tokoh utama menghadapi bukti, meminta penjelasan, dan menentukan sikap.",
    end: "Tokoh utama mengambil keputusan yang menunjukkan harga diri dan perubahan nyata."
  } : hasLonging ? {
    name: "kerinduan, penantian, dan pertemuan",
    start: "Tokoh utama teringat seseorang melalui sebuah tempat atau benda yang punya arti bersama.",
    middle: "Penantian berkembang melalui komunikasi, bantuan orang terdekat, dan usaha untuk memahami jarak.",
    end: "Kerinduan mencapai titik temu, atau tokoh utama menerima keadaan melalui keputusan yang jelas."
  } : hasHope ? {
    name: "perjuangan dan harapan",
    start: "Tokoh utama memiliki tujuan konkret yang penting bagi dirinya dan orang-orang terdekat.",
    middle: "Hambatan nyata memaksanya meminta bantuan, mencoba cara lain, dan menghadapi konsekuensi pilihannya.",
    end: "Sebuah keputusan atau hasil memperlihatkan perubahan dan harapan baru."
  } : {
    name: "perjalanan emosional kehidupan",
    start: "Perkenalkan tokoh utama, hubungan pentingnya, dan keadaan yang sedang dihadapi melalui kejadian konkret.",
    middle: "Satu masalah berkembang menjadi beberapa peristiwa yang memaksa tokoh berinteraksi, memilih, dan menghadapi akibatnya.",
    end: "Tokoh utama mengambil keputusan yang menyelesaikan konflik dan memperlihatkan perubahan."
  };
  const lyricAnchor = source
    ? " Makna lirik yang menjadi sumber cerita harus dipertahankan: " + source.slice(0, 1800) + "."
    : " Gunakan lirik yang telah dikonfirmasi dan analisis lagu sebagai rujukan utama saat menyusun rincian adegan.";
  return (song ? 'Drama pendek untuk lagu "' + song + '" mengangkat tema ' + theme.name + ". " : "Drama pendek mengangkat tema " + theme.name + ". ") +
    "SINOPSIS: " + theme.start + " " + theme.middle + " " + theme.end +
    lyricAnchor +
    " STRUKTUR CERITA: pembukaan memperkenalkan tokoh dan hubungan; perkembangan menghadirkan konflik dan interaksi dua arah; klimaks memperlihatkan keputusan atau kejadian yang mengubah keadaan; penutup menunjukkan akibat dan penyelesaian. " +
    "ATURAN VISUAL: setiap klip harus memperlihatkan satu kejadian spesifik dengan tindakan, respons, dan perubahan keadaan. Utamakan percakapan tanpa dialog terdengar, interaksi dengan karakter pendukung, aktivitas bermakna, penggunaan properti, dan reaksi emosional. Jangan menjadikan berjalan, melangkah, berdiri, atau memandang kejauhan sebagai aksi utama berulang. Perjalanan fisik hanya digunakan jika benar-benar menjadi peristiwa penting dalam lirik.";
}

function buildCharacterRecommendations(title, lyrics, story, analysis = {}) {
  const source = (String(title || "") + " " + String(lyrics || "") + " " + String(story || "") + " " + String(analysis?.theme || "")).toLowerCase();
  const inferred = inferSongCharacterGender(title, story);
  const leadGender = inferred === "Wanita" ? "Wanita" : "Pria";
  const partnerGender = leadGender === "Pria" ? "Wanita" : "Pria";
  const relationship = /cinta|love|romance|romantis|kekasih|pasangan|rindu|kangen|perpisah|berpisah|mantan|sayang|hati|menikah|suami|istri/.test(source);
  const family = /ibu|bunda|ayah|bapak|anak|keluarga|putra|putri|orang tua/.test(source);
  const struggle = /sahabat|teman|tolong|bantuan|bersama|berjuang|usaha|pekerjaan|mimpi|harapan/.test(source);
  const cast = [{ id: "lead", gender: leadGender, role: "Tokoh utama — pusat sudut pandang dan perkembangan emosi cerita." }];
  if (relationship) cast.push({ id: "partner", gender: partnerGender, role: "Pasangan / orang yang memiliki hubungan emosional dengan tokoh utama." });
  if (struggle || relationship) cast.push({ id: "support", gender: leadGender === "Pria" ? "Wanita" : "Pria", role: "Sahabat atau orang terdekat yang memberi respons dan dukungan nyata." });
  if (family) cast.push({ id: "family", gender: leadGender === "Pria" ? "Wanita" : "Pria", role: "Anggota keluarga yang terlibat langsung dalam konflik atau keputusan." });
  if (cast.length < 2) cast.push({ id: "support", gender: partnerGender, role: "Karakter pendukung yang membantu perkembangan cerita melalui interaksi nyata." });
  return cast;
}

function buildAutomaticEnvironment() { return ""; }

function getConceptForScene(index, count, storyConcept) {
  const parts = String(storyConcept || "").split(/(?<=[.!?])\s+|\n+/).map(part => part.trim()).filter(Boolean);
  if (!parts.length) return String(storyConcept || "").trim();
  const total = Math.max(1, count);
  const start = Math.floor(index * parts.length / total);
  const end = Math.max(start + 1, Math.floor((index + 1) * parts.length / total));
  return parts.slice(start, end).join(" ");
}


function buildContinuationFromPreviousClip(explanation, sceneNumber) {
  const source = String(explanation || "").replace(/\n/g, " ").replace(/\s+/g, " ").trim();
  if (!source) return null;
  const section = (labels, nextLabels) => {
    const labelPattern = labels.join("|");
    const nextPattern = nextLabels.join("|");
    const match = source.match(new RegExp("(?:^|\\s)(?:" + labelPattern + ")\\s*:?\\s*([\\s\\S]*?)(?=\\s*(?:" + nextPattern + ")\\s*:|$)", "i"));
    return match ? match[1].replace(/^[-*•\s]+|[-*•\s]+$/g, "").trim() : "";
  };
  const action = section(["Aksi karakter", "Aksi"], ["Posisi serta arah gerak di akhir klip", "Posisi akhir karakter", "Kondisi lokasi", "Pergerakan kamera", "Gerakan kamera", "Perubahan penting"]);
  const position = section(["Posisi serta arah gerak di akhir klip", "Posisi akhir karakter"], ["Kondisi lokasi", "Pergerakan kamera", "Gerakan kamera", "Perubahan penting"]);
  const location = section(["Kondisi lokasi"], ["Pergerakan kamera", "Gerakan kamera", "Perubahan penting"]);
  if (!position && !location && !action) return null;
  const locationSentence = location.match(/[^.!?]+[.!?]?/)?.[0]?.trim() || location || "lokasi yang sama seperti keadaan terakhir klip sebelumnya";
  const continuationAction = /menyerahkan|menerima|memberikan|diserahkan|diterima/i.test(action)
    ? "Mulai tepat setelah interaksi serah-terima selesai. Tunjukkan reaksi lanjutan yang wajar dari penerima dan respons karakter utama; jangan mengulang proses menyerahkan atau menerima benda."
    : /duduk|bersandar/i.test(position)
      ? "Pertahankan posisi duduk atau gerakan menuju duduk yang sudah dimulai; selesaikan gerakan itu dengan wajar, lalu tunjukkan gestur kecil yang sesuai."
      : /berjalan|melangkah|bergerak menjauh|menuju/i.test(position)
        ? "Lanjutkan langkah dari arah dan posisi terakhir yang dijelaskan; jangan mengulang perjalanan yang sudah selesai atau membalik arah tanpa alasan."
        : /berdiri|diam|menunggu|berhenti/i.test(position)
          ? "Mulai dari posisi berdiri/diam terakhir; pertahankan tempatnya dan lanjutkan dengan gestur atau interaksi kecil yang masuk akal."
          : "Lanjutkan tepat dari posisi tubuh dan arah gerak terakhir; jangan mengembalikan tokoh ke posisi awal.";
  const environment = "LOKASI ADEGAN " + sceneNumber + ": " + locationSentence.replace(/[.!?]+$/, "") + ". WAKTU: lanjutkan waktu dan pencahayaan yang sama. CIRI VISUAL: " + location + ". PRIORITAS: lokasi aktual klip sebelumnya dipertahankan.";
  const direction = "AKSI: " + continuationAction + " Keadaan aksi yang telah terjadi: " + action + ". Posisi dan arah terakhir: " + position + ". Buat perkembangan aksi baru yang terbaca dalam lokasi yang sama; perpindahan lokasi dilarang kecuali perpindahan itu sudah terlihat dimulai pada akhir klip sebelumnya. KAMERA: gunakan framing yang menjaga posisi, lalu perlihatkan reaksi karakter melalui medium shot dan detail ekspresi/tangan tanpa mengulang framing klip sebelumnya.";
  return { environment, direction, position, location, action };
}

function buildSceneEnvironment(index, count, conceptText, storyConcept, baseEnvironment, previousEnvironments = [], fullLyrics = "") {
  const cue = String(conceptText || storyConcept || "").toLowerCase();
  const previous = (Array.isArray(previousEnvironments) ? previousEnvironments : []).map(value => String(value || "").toLowerCase());
  const places = [
    { test: /kamar|ranjang|tidur|rumah|pulang|pintu|jendela|omah/, name: "interior rumah sederhana", time: "pagi atau sore", detail: "ruang keluarga dan jendela rumah" },
    { test: /pantai|laut|ombak|pasir|pesisir|perahu|segara/, name: "pantai pesisir Jawa", time: "senja keemasan", detail: "garis ombak, pasir, dan cakrawala" },
    { test: /stasiun|kereta|rel|peron|sepur/, name: "peron stasiun kereta", time: "sore mendung", detail: "rel, bangku peron, dan kanopi" },
    { test: /hujan|gerimis|payung|basah|mendung|udan|adhem|adem/, name: "jalan kota setelah hujan", time: "sore", detail: "trotoar basah dan pantulan cahaya" },
    { test: /sawah|desa|kampung|ladang|petani|padi|ndeso/, name: "jalan kecil pedesaan Jawa", time: "pagi berkabut", detail: "sawah, pematang, dan rumah desa" },
    { test: /gunung|bukit|lembah|kabut|pendaki/, name: "jalur perbukitan", time: "pagi berkabut", detail: "lereng hijau dan cakrawala pegunungan" },
    { test: /sungai|jembatan|tepi air|kali/, name: "jembatan kecil di tepi sungai", time: "sore teduh", detail: "aliran sungai dan pepohonan" },
    { test: /kafe|cafe|kopi|meja|kursi|minum|warung|ngopi/, name: "kafe kecil bernuansa hangat", time: "sore menjelang malam", detail: "meja kayu dan jendela besar" },
    { test: /kantor|kerja|pekerjaan|sekolah|kelas|belajar|gawean/, name: "lingkungan aktivitas kawasan kota", time: "siang", detail: "ruang aktivitas dan area luar gedung" },
    { test: /taman|bunga|pohon|bangku|daun|kembang/, name: "taman kota yang rindang", time: "sore", detail: "jalur taman dan pepohonan" },
    { test: /jalan|dalan|trotoar|pedestrian|kendaraan|motor|mobil|perjalanan|kilometer|tempuh|melangkah|menyusuri/, name: "jalan pedestrian kawasan kota Indonesia", time: "pagi", detail: "trotoar, pepohonan, dan bangunan kota" }
  ];
  const explicit = places.find(place => place.test.test(cue));
  if (isRelationshipBreakupStory(fullLyrics || cue)) {
    const breakupLocations = [
      { name: "warung kopi sederhana di kota kecil Jawa", time: "sore menjelang malam", detail: "meja kayu untuk dua orang, gelas minuman, pintu warung dan aktivitas warga yang alami" },
      { name: "teras rumah sederhana di permukiman Jawa", time: "senja", detail: "teras rumah, dua kursi, pintu depan dan suasana lingkungan tempat tinggal" },
      { name: "peron stasiun kereta lokal", time: "malam", detail: "bangku tunggu, jalur kereta, lampu peron dan penumpang yang bergerak wajar" },
      { name: "interior rumah sederhana dengan jendela terbuka", time: "pagi", detail: "meja kecil, lemari, jendela dan cahaya pagi yang masuk ke ruangan" }
    ];
    const chosen = breakupLocations[Math.min(3, Math.floor(index / 7))];
    return "LOKASI ADEGAN " + (index + 1) + ": " + chosen.name + ". WAKTU: " + chosen.time + ". CIRI VISUAL: " + chosen.detail + ". ARAH EMOSI: hubungan yang retak, perpisahan, lalu keikhlasan. Perpindahan lokasi hanya terjadi pada pergantian babak cerita.";
  }
  const fallback = [
    { name: "area pedestrian pusat kota", time: "pagi", detail: "trotoar lebar, pertokoan, dan bangunan kota" },
    { name: "halaman luar bangunan publik", time: "siang teduh", detail: "teras terbuka, pilar, dan halaman gedung" },
    { name: "gang permukiman Jawa yang tenang", time: "pagi", detail: "rumah sederhana dan jalan lingkungan" },
    { name: "area halte transportasi umum", time: "sore mendung", detail: "halte, bangku tunggu, dan jalur kendaraan" },
    { name: "pelataran terbuka tepi kota", time: "senja", detail: "ruang terbuka dan siluet bangunan" }
  ];
  const previousLocation = previous.length ? (previous[previous.length - 1].match(/LOKASI ADEGAN(?:\s+\d+)?\s*:\s*([^.]+)/i) || [,""])[1].trim() : "";
  const transitions = [
    { from: /jalan pedestrian|area pedestrian|jalan kota/, to: [
      { name: "area halte transportasi umum", time: "pagi beranjak siang", detail: "halte, bangku tunggu, dan lalu lintas kota" },
      { name: "kawasan depan stasiun kereta", time: "siang", detail: "pintu stasiun, papan petunjuk, dan arus penumpang" },
      { name: "pasar tradisional kawasan kota", time: "siang", detail: "kios, pedagang, dan pengunjung pasar" },
      { name: "plaza atau alun-alun kota", time: "siang teduh", detail: "ruang terbuka, pepohonan, dan aktivitas warga" },
      { name: "jembatan penyeberangan orang", time: "siang", detail: "tangga, pagar jembatan, dan panorama kota" },
      { name: "gang pertokoan dan kawasan kuliner", time: "sore", detail: "deretan toko, papan nama, dan pengunjung" }
    ] },
    { from: /halte|terminal|stasiun|peron|kawasan depan stasiun/, to: [
      { name: "area kedai kopi dekat stasiun", time: "sore", detail: "kedai kopi, meja kecil, dan orang yang singgah" },
      { name: "trotoar kawasan pertokoan", time: "sore", detail: "etalase toko, pepohonan, dan pejalan kaki" },
      { name: "taman kecil dekat pusat transportasi", time: "sore teduh", detail: "bangku taman, tanaman, dan jalur pejalan kaki" },
      { name: "pelataran depan gedung stasiun", time: "sore", detail: "pintu stasiun dan area penjemputan" }
    ] },
    { from: /kafe|cafe|kedai kopi|warung|kawasan kuliner/, to: [
      { name: "trotoar pertokoan sekitar kafe", time: "sore menjelang malam", detail: "etalase, lampu toko, dan pejalan kaki" },
      { name: "taman kota yang rindang", time: "sore", detail: "jalur taman, pepohonan, dan bangku taman" },
      { name: "toko buku dan sudut baca kota", time: "sore", detail: "etalase buku, jendela, dan suasana tenang" },
      { name: "plaza pejalan kaki kawasan kota", time: "senja", detail: "ruang terbuka dan aktivitas warga" }
    ] },
    { from: /taman|plaza|alun-alun/, to: [
      { name: "jalur pedestrian tepi sungai", time: "senja", detail: "jalur tepi air, pepohonan, dan pantulan cahaya" },
      { name: "jembatan pejalan kaki di atas sungai", time: "senja", detail: "pagar jembatan, aliran sungai, dan cahaya langit" },
      { name: "kawasan lapangan terbuka kota", time: "sore", detail: "lapangan dan aktivitas warga" },
      { name: "tepi danau taman kota", time: "senja", detail: "tepian danau, air tenang, dan pepohonan" }
    ] },
    { from: /sungai|tepi air|jembatan pejalan|tepi danau/, to: [
      { name: "gazebo tepi sungai", time: "senja menjelang malam", detail: "gazebo, aliran air, dan lampu kawasan" },
      { name: "dermaga kecil di tepian air", time: "senja", detail: "dermaga kayu, perahu tertambat, dan permukaan air" },
      { name: "jalan setapak kawasan tepi air", time: "senja", detail: "pepohonan, pagar pembatas, dan panorama air" },
      { name: "pelataran panorama matahari terbenam", time: "senja", detail: "ruang terbuka dan cakrawala hangat" }
    ] },
    { from: /pedesaan|desa|gang permukiman|jalan kecil pedesaan/, to: [
      { name: "warung sederhana di pinggir desa", time: "pagi menjelang siang", detail: "warung terbuka, bangku kayu, dan aktivitas warga" },
      { name: "pematang sawah di pinggir kampung", time: "pagi", detail: "petak sawah, tanaman padi, dan jalan setapak" },
      { name: "jembatan kecil penghubung desa", time: "siang teduh", detail: "jembatan, aliran irigasi, dan pepohonan" }
    ] },
    { from: /pantai|pesisir/, to: [
      { name: "dermaga nelayan di pesisir", time: "senja", detail: "perahu nelayan, tali tambat, dan aktivitas pesisir" },
      { name: "warung pantai sederhana", time: "senja", detail: "meja kayu, lampu warung, dan panorama laut" },
      { name: "jalan pesisir dekat permukiman", time: "senja", detail: "rumah pesisir, perahu, dan garis pantai" }
    ] },
    { from: /interior rumah|rumah sederhana/, to: [
      { name: "teras depan rumah", time: "pagi atau sore", detail: "teras, halaman kecil, dan pintu rumah" },
      { name: "jalan lingkungan permukiman", time: "pagi atau sore", detail: "rumah tetangga, pagar, dan jalan lingkungan" },
      { name: "halaman rumah dengan taman kecil", time: "sore", detail: "tanaman, kursi teras, dan suasana rumah" }
    ] }
  ];
  const expandedLocationGroups = [
  {
    "id": "city",
    "pattern": "jalan|trotoar|pedestrian|pusat kota|pertokoan|plaza|alun-alun|gang kota|kawasan kota|jembatan penyeberangan",
    "time": "siang atau sore",
    "detail": "aktivitas warga, bangunan, jalur pejalan kaki dan kendaraan",
    "places": [
      "koridor pedestrian pusat bisnis",
      "kawasan ruko lama",
      "simpang lima kota",
      "jalur zebra cross pusat kota",
      "lorong mural perkotaan",
      "boulevard dengan pepohonan",
      "pelataran gedung perkantoran",
      "kawasan toko pakaian",
      "jalan heritage pusat kota",
      "teras pertokoan modern"
    ]
  },
  {
    "id": "transit",
    "pattern": "halte|terminal|stasiun|peron|kereta|angkutan|bandara|pelabuhan penumpang",
    "time": "siang",
    "detail": "penumpang, papan informasi, area tunggu dan akses transportasi",
    "places": [
      "halte bus tepi boulevard",
      "terminal bus antarkota",
      "peron kereta komuter",
      "concourse stasiun",
      "area taksi stasiun",
      "jembatan penghubung peron",
      "lobi terminal penumpang",
      "area keberangkatan bandara",
      "ruang tunggu pelabuhan",
      "pintu keluar stasiun"
    ]
  },
  {
    "id": "market",
    "pattern": "pasar|kios|pedagang|pertokoan|ruko|toko|pusat belanja",
    "time": "pagi atau sore",
    "detail": "kios, etalase, pedagang dan pengunjung",
    "places": [
      "pasar sayur tradisional",
      "pasar bunga",
      "pasar barang antik",
      "lorong pasar basah",
      "kawasan toko elektronik",
      "sentra kerajinan lokal",
      "pasar malam terbuka",
      "pusat grosir kota",
      "deretan toko kelontong",
      "galeri pertokoan kecil"
    ]
  },
  {
    "id": "food",
    "pattern": "kafe|cafe|kopi|warung|kuliner|restoran|kedai|rumah makan",
    "time": "sore menjelang malam",
    "detail": "meja makan, pengunjung, pekerja dan suasana tempat makan",
    "places": [
      "kedai kopi pinggir jalan",
      "warung makan keluarga",
      "teras restoran terbuka",
      "kedai roti dan pastry",
      "food court terbuka",
      "gerobak jajanan malam",
      "kedai mi sederhana",
      "kedai teh di sudut kota",
      "restoran tepi jalan",
      "area jajanan kaki lima"
    ]
  },
  {
    "id": "park",
    "pattern": "taman|plaza|alun-alun|lapangan|pepohonan|bangku taman",
    "time": "sore",
    "detail": "jalur taman, pepohonan, bangku dan aktivitas warga",
    "places": [
      "taman bunga kota",
      "kebun botani",
      "taman bermain keluarga",
      "taman dengan kolam refleksi",
      "lapangan rumput kota",
      "taman baca terbuka",
      "kebun komunitas",
      "hutan kota",
      "jalur jogging taman",
      "pelataran air mancur"
    ]
  },
  {
    "id": "water",
    "pattern": "sungai|tepi air|tepi danau|danau|dermaga|jembatan pejalan|kanal",
    "time": "senja",
    "detail": "permukaan air, jalur tepi air, pepohonan dan pantulan cahaya",
    "places": [
      "promenade tepi sungai",
      "jembatan lengkung pejalan kaki",
      "dermaga kayu kecil",
      "tepi waduk kota",
      "jalur kanal perkotaan",
      "gazebo tepian danau",
      "taman tepi sungai",
      "bantaran sungai tertata",
      "menara pandang tepi air",
      "pelataran dermaga wisata"
    ]
  },
  {
    "id": "home",
    "pattern": "rumah|interior|teras|halaman|permukiman|perumahan|pintu rumah",
    "time": "pagi atau sore",
    "detail": "rumah, pagar, halaman dan suasana lingkungan tempat tinggal",
    "places": [
      "teras rumah bergaya tropis",
      "halaman rumah dengan pohon mangga",
      "gang perumahan sederhana",
      "kompleks rumah berkanopi",
      "halaman belakang rumah",
      "beranda rumah kayu",
      "jalan komplek saat senja",
      "taman kecil depan rumah",
      "pos ronda permukiman",
      "halaman rumah tetangga"
    ]
  },
  {
    "id": "village",
    "pattern": "desa|kampung|pedesaan|jalan kecil|warung desa",
    "time": "pagi",
    "detail": "rumah warga, jalan kampung, pepohonan dan aktivitas desa",
    "places": [
      "jalan utama desa",
      "balai desa",
      "warung kopi kampung",
      "jembatan irigasi desa",
      "lapangan desa",
      "gang rumah kampung",
      "halaman rumah joglo",
      "jalan setapak antar dusun",
      "pos ronda desa",
      "pendopo kampung"
    ]
  },
  {
    "id": "farm",
    "pattern": "sawah|padi|ladang|kebun|petani|perkebunan",
    "time": "pagi berkabut",
    "detail": "hamparan tanaman, pematang, pepohonan dan aktivitas pertanian",
    "places": [
      "pematang sawah luas",
      "kebun sayur dataran tinggi",
      "perkebunan teh",
      "kebun kopi",
      "ladang jagung",
      "kebun buah tropis",
      "saluran irigasi sawah",
      "saung tengah sawah",
      "jalan kebun bambu",
      "terasering pertanian"
    ]
  },
  {
    "id": "forest",
    "pattern": "hutan|pepohonan lebat|rimba|air terjun|curug",
    "time": "pagi",
    "detail": "pepohonan, jalur alami, suara alam dan cahaya menembus dedaunan",
    "places": [
      "jalur hutan pinus",
      "hutan bambu",
      "jalur menuju air terjun",
      "jembatan kayu dalam hutan",
      "pondok istirahat hutan",
      "sungai kecil hutan",
      "kawasan konservasi hijau",
      "jalur akar pepohonan",
      "padang rumput tepi hutan",
      "gardu pandang hutan"
    ]
  },
  {
    "id": "hill",
    "pattern": "bukit|perbukitan|lembah|lereng",
    "time": "pagi atau senja",
    "detail": "kontur bukit, vegetasi dan panorama lembah",
    "places": [
      "puncak bukit rumput",
      "jalan berkelok perbukitan",
      "gardu pandang lembah",
      "jalur setapak lereng",
      "kebun teh di lereng",
      "teras batu bukit",
      "padang ilalang perbukitan",
      "pondok bukit",
      "jembatan kecil lembah",
      "area istirahat jalur bukit"
    ]
  },
  {
    "id": "mountain",
    "pattern": "gunung|pendaki|pegunungan|kawah",
    "time": "pagi berkabut",
    "detail": "lereng gunung, kabut, vegetasi dan panorama pegunungan",
    "places": [
      "pos pendakian gunung",
      "jalur hutan menuju puncak",
      "area camping pegunungan",
      "padang edelweiss",
      "tepi danau vulkanik",
      "jalan desa kaki gunung",
      "gardu pandang gunung",
      "pondok pendaki",
      "jalur batu pegunungan",
      "lembah berkabut"
    ]
  },
  {
    "id": "beach",
    "pattern": "pantai|pesisir|ombak|pasir|laut",
    "time": "senja",
    "detail": "garis pantai, ombak, pasir dan cakrawala laut",
    "places": [
      "pantai pasir hitam",
      "pantai teluk tenang",
      "jalur kayu tepi pantai",
      "pantai karang",
      "pantai nelayan",
      "laguna pesisir",
      "bukit pasir pantai",
      "pondok pantai",
      "pantai dengan batu pemecah ombak",
      "jalur pesisir saat matahari terbenam"
    ]
  },
  {
    "id": "harbor",
    "pattern": "pelabuhan|nelayan|perahu|kapal|dermaga",
    "time": "sore",
    "detail": "perahu, dermaga, tali tambat dan aktivitas pesisir",
    "places": [
      "dermaga kapal nelayan",
      "tempat pelelangan ikan",
      "galangan perahu kayu",
      "kampung nelayan",
      "mercusuar pesisir",
      "dermaga penyeberangan",
      "gudang pelabuhan lama",
      "jalan tepi pelabuhan",
      "dermaga wisata",
      "area tambat perahu"
    ]
  },
  {
    "id": "campus",
    "pattern": "sekolah|kampus|universitas|kelas|perpustakaan|belajar",
    "time": "siang",
    "detail": "pelajar, gedung pendidikan, halaman dan koridor",
    "places": [
      "koridor kampus terbuka",
      "perpustakaan umum",
      "halaman sekolah",
      "taman kampus",
      "selasar gedung kuliah",
      "lapangan basket sekolah",
      "kantin kampus",
      "aula pendidikan",
      "gerbang universitas",
      "laboratorium luar gedung"
    ]
  },
  {
    "id": "office",
    "pattern": "kantor|kerja|pekerjaan|gedung|perkantoran",
    "time": "siang",
    "detail": "gedung, lobi, pekerja dan area publik perkantoran",
    "places": [
      "lobi gedung perkantoran",
      "skybridge antargedung",
      "teras gedung kantor",
      "plaza bisnis",
      "koridor kantor modern",
      "area parkir gedung",
      "tangga darurat luar gedung",
      "kantin perkantoran",
      "taman atap gedung",
      "lobi gedung pemerintahan"
    ]
  },
  {
    "id": "culture",
    "pattern": "museum|galeri|seni|budaya|heritage|sejarah",
    "time": "siang",
    "detail": "arsitektur, karya seni, pengunjung dan suasana budaya",
    "places": [
      "halaman museum kota",
      "galeri seni kontemporer",
      "kawasan bangunan kolonial",
      "pendopo budaya",
      "alun-alun heritage",
      "koridor museum",
      "teras gedung kesenian",
      "kampung batik",
      "sentra kerajinan tradisional",
      "halaman situs bersejarah"
    ]
  },
  {
    "id": "sport",
    "pattern": "stadion|olahraga|sepak bola|basket|lapangan|jogging",
    "time": "sore",
    "detail": "fasilitas olahraga dan orang yang beraktivitas",
    "places": [
      "lintasan jogging stadion",
      "lapangan sepak bola lingkungan",
      "lapangan basket terbuka",
      "arena skatepark",
      "lapangan badminton luar ruang",
      "jalur sepeda kota",
      "area olahraga taman",
      "tribun stadion",
      "lapangan voli pantai",
      "kompleks olahraga warga"
    ]
  },
  {
    "id": "religious",
    "pattern": "masjid|gereja|vihara|pura|tempat ibadah",
    "time": "pagi atau sore",
    "detail": "arsitektur tempat ibadah dan area luar yang tenang",
    "places": [
      "halaman masjid lingkungan",
      "pelataran gereja kota",
      "taman sekitar vihara",
      "halaman pura",
      "serambi masjid",
      "jalan menuju tempat ibadah",
      "pelataran rumah doa",
      "halaman kompleks pesantren",
      "taman refleksi umum",
      "koridor kawasan religi"
    ]
  },
  {
    "id": "resort",
    "pattern": "hotel|penginapan|villa|resor|resort",
    "time": "pagi atau senja",
    "detail": "bangunan penginapan, taman, jalur pejalan kaki dan suasana santai",
    "places": [
      "lobi hotel butik",
      "taman vila tropis",
      "teras penginapan pegunungan",
      "jalur kolam resor",
      "halaman homestay desa",
      "balkon penginapan",
      "koridor hotel terbuka",
      "gazebo resor",
      "jalan setapak vila",
      "pelataran penginapan tepi pantai"
    ]
  }
];
  const expandedTransitions = {
  "city": [
    "transit",
    "market",
    "food",
    "park",
    "culture",
    "office"
  ],
  "transit": [
    "food",
    "market",
    "city",
    "park",
    "office"
  ],
  "market": [
    "food",
    "city",
    "transit",
    "home"
  ],
  "food": [
    "park",
    "city",
    "market",
    "water",
    "culture"
  ],
  "park": [
    "water",
    "sport",
    "culture",
    "city",
    "home"
  ],
  "water": [
    "park",
    "harbor",
    "food",
    "beach",
    "city"
  ],
  "home": [
    "city",
    "food",
    "park",
    "village",
    "campus"
  ],
  "village": [
    "farm",
    "water",
    "home",
    "market",
    "forest"
  ],
  "farm": [
    "village",
    "hill",
    "forest",
    "home"
  ],
  "forest": [
    "water",
    "hill",
    "mountain",
    "village"
  ],
  "hill": [
    "mountain",
    "forest",
    "farm",
    "water"
  ],
  "mountain": [
    "hill",
    "forest",
    "village",
    "resort"
  ],
  "beach": [
    "harbor",
    "water",
    "food",
    "resort"
  ],
  "harbor": [
    "beach",
    "water",
    "market",
    "city"
  ],
  "campus": [
    "city",
    "park",
    "food",
    "sport"
  ],
  "office": [
    "city",
    "food",
    "park",
    "transit"
  ],
  "culture": [
    "city",
    "park",
    "food",
    "market"
  ],
  "sport": [
    "park",
    "campus",
    "city"
  ],
  "religious": [
    "home",
    "city",
    "park",
    "culture"
  ],
  "resort": [
    "beach",
    "water",
    "hill",
    "park"
  ]
};
  const previousGroup = expandedLocationGroups.find(group => new RegExp(group.pattern, "i").test(previousLocation));
  const expandedOptions = previousGroup
    ? (expandedTransitions[previousGroup.id] || []).flatMap(groupId => {
        const group = expandedLocationGroups.find(item => item.id === groupId);
        return group ? group.places.map(name => ({ name, time: group.time, detail: group.detail })) : [];
      }).filter(place => !previous.some(value => value.includes(place.name.toLowerCase())))
    : [];
  const priorNames = previous.map(value => (value.match(/LOKASI ADEGAN(?:\s+\d+)?\s*:\s*([^.]+)/i) || [,""])[1].trim().toLowerCase()).filter(Boolean);
  const previousTransition = transitions.find(item => item.from.test(previousLocation));
  const nextOptions = [
    ...(previousTransition ? previousTransition.to.filter(place => !priorNames.includes(place.name.toLowerCase())) : []),
    ...expandedOptions.filter(place => !previousTransition?.to.some(existing => existing.name.toLowerCase() === place.name.toLowerCase()))
  ];
  let chosen;
  if (index > 0 && nextOptions.length) {
    const next = nextOptions[(index + priorNames.length) % nextOptions.length];
    chosen = { ...next, detail: next.detail + "; perpindahan berlanjut secara wajar dari lokasi dan keadaan akhir klip sebelumnya" };
  } else if (explicit) chosen = explicit;
  else if (previousLocation) {
    chosen = { name: previousLocation, time: "waktu berlanjut secara wajar", detail: "lingkungan yang sama dengan adegan sebelumnya; lanjutkan dari posisi akhir klip sebelumnya" };
  } else chosen = fallback[Math.abs(Number(index) || 0) % fallback.length];
  const semantic = /tekad|kuat|tetep|tetap|ora nyerah|pantang|bertahan|sabar|rekasa|angel|susah|adhem|adem|mines|pait/.test(cue)
    ? "keteguhan hati menghadapi keadaan sulit"
    : /rindu|kangen|menunggu|menanti|ngenteni/.test(cue) ? "kerinduan dan penantian"
    : /pisah|berpisah|ditinggal|kehilangan|lungo/.test(cue) ? "perpisahan dan proses melepaskan"
    : /cinta|sayang|kekasih|bersama|berdua/.test(cue) ? "kedekatan dan hubungan antartokoh"
    : /perjalanan|kilometer|tempuh|melangkah|berjalan|menyusuri|pergi|jauh/.test(cue) ? "perjalanan dan usaha mencapai tujuan"
    : "perkembangan emosi tokoh";
  const extra = String(baseEnvironment || "").trim();
  const continuity = extra
    ? " PANDUAN KONTINUITAS: " + extra
    : " Perpindahan lokasi hanya dilakukan bila didukung konsep cerita.";
  return "LOKASI ADEGAN " + (index + 1) + ": " + chosen.name + ". WAKTU: " + chosen.time + ". CIRI VISUAL: " + chosen.detail + ". ARAH EMOSI: " + semantic + "." + continuity;
}

function alignSceneDirectionToEnvironment(direction) {
  // Aksi ditentukan oleh alur cerita. Lokasi hanya memberi konteks visual dan tidak boleh
  // mengganti kejadian menjadi aktivitas berjalan.
  return String(direction || "");
}

function validateStoryboardBatch(scenes) {
  const issues = [];
  const list = Array.isArray(scenes) ? scenes : [];
  if (!list.length) issues.push("Storyboard kosong.");
  const locationOf = scene => {
    const match = String(scene.environmentBible || "").match(/LOKASI ADEGAN(?:\s+\d+)?\s*:\s*([^.]+)/i);
    return match ? match[1].trim().toLowerCase() : "";
  };
  list.forEach((scene, index) => {
    const prompt = String(scene.prompt || "");
    const countLabel = label => (prompt.match(new RegExp(label, "gi")) || []).length;
    ["LOKASI ADEGAN:", "AKSI VISUAL KHUSUS ADEGAN:", "REFERENSI KARAKTER FLOW:", "ATURAN OBJEK:"].forEach(label => {
      if (countLabel(label) !== 1) issues.push("Adegan " + (index + 1) + ": label " + label + " harus muncul tepat satu kali.");
    });
    if (!prompt.trim()) issues.push("Adegan " + (index + 1) + ": prompt kosong.");
    if (/LIRIK LAGU\s*\/\s*SUMBER CERITA/i.test(prompt)) issues.push("Adegan " + (index + 1) + ": lirik mentah masih masuk ke prompt.");
    if (index > 0 && /^PEMBUKAAN:/i.test(String(scene.storyBeat || ""))) {
      issues.push("Adegan " + (index + 1) + ": babak pembukaan tidak boleh diulang setelah klip pertama.");
    }
    const direction = String(scene.sceneDirection || "");
    const env = String(scene.environmentBible || "").toLowerCase();
    if (/halaman luar bangunan publik|teras terbuka|pilar/.test(env) && /persimpangan|papan arah|halte|trotoar/i.test(direction)) {
      issues.push("Adegan " + (index + 1) + ": aksi belum sesuai dengan lokasi teras/pilar.");
    }
    if (index > 0) {
      const priorLocation = locationOf(list[index - 1]);
      const currentLocation = locationOf(scene);
      const cue = String(scene.conceptCue || "").toLowerCase();
      const hasPlaceCue = /kamar|ranjang|rumah|pulang|pantai|laut|ombak|pasir|stasiun|kereta|rel|peron|hujan|gerimis|payung|sawah|desa|kampung|ladang|gunung|bukit|lembah|sungai|jembatan|kafe|cafe|kopi|warung|kantor|kerja|sekolah|taman|bunga|jalan|dalan|trotoar|pedestrian|halte|terminal|pasar|masjid|gereja|pabrik/i.test(cue);
      if (priorLocation && currentLocation && priorLocation !== currentLocation && !hasPlaceCue) {
        issues.push("Adegan " + (index + 1) + ": lokasi berubah tanpa petunjuk tempat yang jelas pada konsep cerita.");
      }
      if (String(scene.sceneDirection || "").trim() && String(scene.sceneDirection || "").trim() === String(list[index - 1].sceneDirection || "").trim()) {
        issues.push("Adegan " + (index + 1) + ": aksi mengulang adegan sebelumnya.");
      }
    }
  });
  return issues;
}
// Story beat dibentuk dari potongan Konsep Cerita Visual, bukan lirik mentah.
function isRelationshipBreakupStory(text) {
  const cue = String(text || "").toLowerCase();
  return /seleramu|ra\s*maksane|ora\s*maksane|cerito\s*mustahil|cerita\s*mustahil|kelangan\s*awakmu|keputusanmu|mugo\s*lungo|nglegakne\s*atimu|merelakan|mengikhlaskan|berpisah|perpisahan|putus\s*cinta|hubungan\s*berakhir|ditinggalkan/.test(cue);
}

function buildStoryBeat(index, count, conceptText = "", fullLyrics = "") {
  const progress = index / Math.max(1, count - 1);
  const cue = (String(conceptText || "") + " " + String(fullLyrics || "")).toLowerCase();
  if (isRelationshipBreakupStory(cue)) {
    if (progress < 0.12) return "PEMBUKAAN: perkenalkan DUA TOKOH UTAMA yang memiliki hubungan dekat. Perlihatkan satu momen kebersamaan yang nyata, lalu sisipkan tanda awal bahwa salah satu mulai menjauh. Penonton harus memahami bahwa ini kisah hubungan dua orang, bukan potret seorang perempuan sendirian.";
    if (progress < 0.28) return "KONFLIK AWAL: pasangan menyampaikan bahwa hubungan ini sulit dilanjutkan atau bahwa tokoh utama bukan lagi pilihan hatinya. Tampilkan percakapan dua arah, reaksi, dan perubahan sikap yang dapat dibaca tanpa dialog atau teks.";
    if (progress < 0.48) return "PERKEMBANGAN KONFLIK: tokoh utama mencoba memahami dan mempertahankan hubungan, sementara pasangannya menjaga jarak. Tampilkan tindakan konkret dan respons pasangan, bukan montase berjalan atau ekspresi kosong.";
    if (progress < 0.68) return "KEPUTUSAN: kedua tokoh bertemu untuk membicarakan perpisahan. Tokoh utama menyadari bahwa ia tidak bisa memaksakan hubungan. Tampilkan momen saling menatap, jeda emosional, dan tindakan menerima keputusan.";
    if (progress < 0.82) return "PUNCAK EMOSI: lakukan perpisahan yang benar-benar terlihat. Pasangan mengambil keputusan untuk pergi; tokoh utama memberi ruang, tidak mengejar, dan membiarkan pasangan berangkat. Tampilkan sebab dan akibat yang jelas.";
    if (progress < 0.94) return "AKIBAT PERPISAHAN: tokoh utama menghadapi tempat dan kebiasaan yang kini terasa kosong. Tampilkan dukungan satu orang terdekat atau tindakan nyata untuk menyimpan kenangan, tanpa kembali ke pola berjalan sendirian.";
    return "PENUTUP: tokoh utama menerima bahwa hubungan itu tidak mungkin dipaksakan. Akhiri dengan tindakan yang menunjukkan keikhlasan dan awal baru, bukan sekadar tersenyum atau berjalan menjauh.";
  }
  const beatCue = /rindu|kangen|menunggu|menanti|ngenteni/.test(cue)
    ? "Tampilkan kerinduan melalui tindakan yang punya tujuan dan respons dari orang yang dirindukan."
    : /pisah|berpisah|ditinggal|kehilangan|lungo/.test(cue)
      ? "Tampilkan jarak atau perpisahan melalui kejadian yang terlihat dan berdampak pada tokoh."
      : /hujan|udan|rekasa|susah|angel|pait|adhem|adem|lelah|capek/.test(cue)
        ? "Hadirkan kesulitan nyata yang harus dihadapi tokoh, lalu tunjukkan akibat tindakannya."
        : /tekad|tetep|tetap|kuat|bertahan|ora nyerah|pantang|berjuang|perjuang/.test(cue)
          ? "Perlihatkan keteguhan tokoh melalui keputusan dan tindakan nyata."
          : /pulang|mulih|kembali|bali|tujuan|nyusul|menyusul|mencari|golek/.test(cue)
            ? "Gerakkan tokoh lebih dekat pada tujuan atau pertemuan yang dicari."
            : "Setiap adegan harus membawa satu kejadian baru yang mengubah keadaan cerita.";
  if (index === 0) return "PEMBUKAAN: perkenalkan tokoh, tujuan, dan keadaan awal. " + beatCue;
  if (progress < 0.2) return "KONFLIK AWAL: munculkan hambatan yang mendorong tokoh bertindak. " + beatCue;
  if (progress < 0.7) return "PERKEMBANGAN: lanjutkan akibat adegan sebelumnya dan tingkatkan tekanan. " + beatCue;
  if (progress < 0.9) return "PUNCAK EMOSI: tampilkan titik balik atau keputusan penting. " + beatCue;
  return "PENUTUP: tunjukkan akibat keputusan tokoh dan selesaikan perjalanan. " + beatCue;
}

function inferSongCharacterGender(title, storyConcept) {
  const text = (String(title || "") + " " + String(storyConcept || "")).toLowerCase();
  const couple = /kita|berdua|pasangan|kekasih|bersama|cinta kita|kau dan aku|aku dan kamu|suami|istri|pernikahan|menikah/.test(text);
  const female = /perempuan|wanita|gadis|ibu|bunda|dia (?:wanita|perempuan)|kekasihku|istriku|putriku|anak perempuanku/.test(text);
  const male = /lelaki|pria|laki-laki|ayah|bapak|paman|suamiku|putraku|anak laki-lakiku/.test(text);
  if (couple) return "Pasangan";
  if (female && !male) return "Wanita";
  return "Pria";
}

function buildAutomaticCharacter(title, storyConcept, selectedGender = "Pria") {
  // Gender dipilih langsung oleh pengguna, bukan ditebak dari tema atau lirik.
  const gender = ["Pria", "Wanita", "Pasangan"].includes(selectedGender) ? selectedGender : "Pria";
  if (gender === "Pasangan") {
    return {
      name: "Arga & Nara", age: "Pria 25 tahun, wanita 24 tahun", gender,
      face: "Pria berwajah oval dengan rahang tegas; wanita berwajah oval lembut dengan fitur wajah proporsional",
      hair: "Pria berambut hitam pendek sedikit bergelombang; wanita berambut hitam panjang bergelombang alami",
      skin: "Keduanya memiliki warna kulit sawo matang terang alami",
      body: "Pria bertubuh proporsional tinggi sedang; wanita bertubuh ramping proporsional",
      outfit: "Pria mengenakan kemeja kasual warna netral dan celana gelap; wanita mengenakan blus sederhana warna lembut dan bawahan elegan",
      notes: "Pertahankan dua pemeran yang sama di seluruh klip. Pria selalu Arga dan wanita selalu Nara. Gaya dewasa muda Indonesia, natural, tanpa perubahan wajah, usia, rambut, atau kostum."
    };
  }
  if (gender === "Wanita") {
    return {
      name: "Nara", age: "24 tahun", gender,
      face: "Wajah oval lembut, mata cokelat ekspresif, hidung proporsional, dan rahang halus",
      hair: "Rambut hitam panjang bergelombang alami, belahan tengah",
      skin: "Sawo matang terang dengan tekstur kulit realistis",
      body: "Tubuh ramping proporsional, tinggi sedang",
      outfit: "Blus sederhana warna krem dan celana atau rok warna netral",
      notes: "Karakter wanita Indonesia dewasa muda, penampilan natural dan elegan. Pertahankan wajah, usia, rambut, dan kostum yang sama di setiap klip."
    };
  }
  return {
    name: "Arga", age: "25 tahun", gender,
    face: "Wajah oval, rahang tegas, mata cokelat, hidung proporsional",
    hair: "Rambut hitam pendek sedikit bergelombang, tertata natural",
    skin: "Sawo matang sedang dengan tekstur kulit realistis",
    body: "Tubuh proporsional, tinggi sedang hingga tinggi",
    outfit: "Kemeja kasual warna netral dan celana panjang gelap",
    notes: "Karakter pria Indonesia dewasa muda, penampilan natural dan sederhana. Pertahankan wajah, usia, rambut, dan kostum yang sama di setiap klip."
  };
}

function getPortraitPrompt(character) {
  return character.portraitPrompt || [character.name, character.age, character.gender, character.face, character.hair, character.skin, character.notes].filter(Boolean).join(". ");
}
function getBodyPrompt(character) {
  return character.bodyPrompt || [character.body, character.outfit].filter(Boolean).join(". ");
}
const UNIVERSAL_PROMPT_RULE = "ATURAN UNIVERSAL ORIENTASI OBJEK: Semua benda yang digunakan karakter harus berada pada posisi, arah, dan perspektif yang wajar terhadap karakter. Kamera hanya mengamati; jangan memutar benda agar menghadap penonton. Jaga anatomi, posisi tangan, dan interaksi fisik tetap realistis.";

function buildSceneDirection(index, count, conceptText, storyConcept, variation = 0, previousDirections = [], sceneEnvironment = "", fullLyrics = "") {
  const cue = (String(conceptText || "") + " " + String(storyConcept || "") + " " + String(fullLyrics || "")).toLowerCase();
  const previous = new Set((Array.isArray(previousDirections) ? previousDirections : [])
    .map(value => String(value || "").toLowerCase().replace(/\s+/g, " ").trim()));
  if (isRelationshipBreakupStory(cue)) {
    const progress = index / Math.max(1, count - 1);
    const events = [
      ["Dua tokoh utama duduk berhadapan di warung kopi sederhana, berbagi minuman dan tertawa kecil seperti pasangan yang sudah akrab; tunjukkan kedekatan melalui respons timbal balik.", "Pasangan memperhatikan tokoh utama dengan hangat, lalu tiba-tiba terdiam dan mengalihkan pandangan; tokoh utama menyadari perubahan itu."],
      ["Pasangan menggeser kursinya sedikit menjauh dan menyampaikan keputusan serius melalui gestur tenang; tokoh utama berhenti mengaduk minuman dan mendengarkan.", "Tokoh utama bertanya dengan ekspresi tidak percaya; pasangannya menggeleng pelan dan tidak membalas genggaman tangannya."],
      ["Tokoh utama mencoba menggenggam tangan pasangannya di atas meja, tetapi pasangannya menarik tangan perlahan; keduanya menahan emosi dalam satu adegan kontinu.", "Pasangan berdiri dan merapikan kursinya, sementara tokoh utama tetap duduk, menatapnya dan mencoba memahami keputusan itu."],
      ["Kedua tokoh berjalan berdampingan hanya beberapa langkah menuju teras warung, tetapi jarak di antara mereka semakin jelas; pasangan berhenti lebih dulu.", "Tokoh utama dan pasangannya berdiri saling berhadapan di ambang pintu; pasangan menunduk meminta maaf melalui gestur, tokoh utama menahan air mata."],
      ["Kedua tokoh berdiri berhadapan di teras rumah; pasangan meminta maaf melalui gestur, sementara tokoh utama menahan emosi dan mendengarkan.", "Tokoh utama mengembalikan barang pribadi kecil milik pasangannya di teras; pasangan menerimanya dengan berat hati dan keduanya saling menatap."],
      ["Seorang sahabat datang menemui tokoh utama di teras; sahabat duduk di sampingnya dan memberi dukungan dengan menyentuh bahunya.", "Tokoh utama menunjukkan sesuatu kepada sahabatnya di ponsel tanpa teks terbaca; sahabat mendengarkan dan menggenggam tangannya sebentar."],
      ["Tokoh utama dan pasangannya duduk berhadapan di bangku peron stasiun untuk percakapan terakhir; keduanya sadar bahwa hubungan tidak bisa dipaksakan.", "Tokoh utama menyerahkan barang terakhir milik pasangannya; pasangan menerimanya dengan berat hati dan keduanya saling menatap sebelum berpisah."],
      ["Pasangan mengambil tas dan berjalan menuju pintu keberangkatan; tokoh utama tetap di bangku dan tidak mengejarnya.", "Kereta mulai bergerak; tokoh utama berdiri di peron dan melihat pasangannya pergi hingga tak terlihat."],
      ["Tokoh utama duduk di bangku peron yang kini kosong, lalu meletakkan benda kecil di sampingnya dan menarik napas panjang.", "Sahabat menghampiri dan mengajak tokoh utama meninggalkan peron; tokoh utama mengangguk dan berdiri untuk pulang."],
      ["Di rumah, tokoh utama meletakkan barang kenangan mereka di dalam laci, berhenti sejenak, lalu menutup laci dengan mantap.", "Tokoh utama melihat panggilan masuk dari mantan pasangan, membiarkan ponsel berdering, lalu membalik ponsel dan melanjutkan aktivitas."],
      ["Tokoh utama membaca pesan tanpa memperlihatkan tulisan, mempertimbangkan sejenak, lalu memilih tidak membalas dan meletakkan ponsel.", "Tokoh utama membuka jendela rumah dan membiarkan cahaya pagi masuk; ia merapikan meja dan memulai rutinitas baru."],
      ["Tokoh utama membantu sahabat atau anggota keluarga menyiapkan makanan di dapur; interaksi sederhana itu memperlihatkan hidupnya mulai bergerak lagi.", "Tokoh utama duduk tenang di teras bersama keluarga saat pagi; ia tersenyum kecil dengan ekspresi lega dan menerima keadaan."]
    ];
    const eventIndex = Math.min(events.length - 1, Math.floor(progress * events.length));
    const action = events[eventIndex][index % 2];
    const cameras = ["medium two-shot yang memperlihatkan reaksi kedua tokoh", "close-up bergantian pada ekspresi dan detail tangan", "wide shot statis dengan blocking kedua tokoh terbaca", "over-the-shoulder dari sudut pandang tokoh utama"];
    const camera = cameras[Math.abs(index + variation) % cameras.length];
    return "AKSI: " + action + " KAMERA: " + camera + ". Durasi 10 detik: satu kejadian utama dengan awal, perubahan, dan akhir yang jelas. Jangan mengganti kejadian dengan tokoh berjalan sendirian.";
  }
  const categories = [
    { key: "relationship", test: /cinta|sayang|kekasih|bersama|berdua|pasangan/, actions: [
      "Dua tokoh duduk berhadapan di meja, berbagi cerita dan saling merespons dengan ekspresi yang hangat.",
      "Tokoh utama membantu pasangan merapikan sesuatu, lalu keduanya bertukar senyum dan tatapan.",
      "Kedua tokoh berdansa perlahan di ruang yang sesuai, dengan gerakan sederhana dan emosional.",
      "Tokoh utama menyerahkan benda kecil kepada pasangan; pasangan menerimanya dengan reaksi emosional yang alami.",
      "Kedua tokoh berbincang serius, salah satu mencoba menggenggam tangan yang lain, lalu muncul jeda emosional."
    ] },
    { key: "longing", test: /rindu|kangen|menunggu|menanti|ngenteni/, actions: [
      "Tokoh utama menerima telepon, mendengarkan dengan ekspresi berubah, lalu menatap layar dalam diam.",
      "Tokoh utama berbincang dengan seorang teman di meja kafe; teman itu memberi dukungan dan menepuk bahunya.",
      "Tokoh utama melihat seseorang yang dikenal di seberang ruangan, bertukar tatapan, tetapi tidak langsung menghampiri.",
      "Tokoh utama duduk bersama karakter pendukung yang menghibur, lalu perlahan menunjukkan senyum kecil.",
      "Tokoh utama membuka pesan di ponsel, membacanya, lalu merespons dengan ekspresi rindu."
    ] },
    { key: "determination", test: /tekad|tekad-tekadke|ora nyerah|pantang|tetep|tetap|bertahan|kuat|rekasa|angel|susah|adhem|adem|mines|pait|sabar|ngadepi|nglakoni|ngelakoni/, actions: [
      "Tokoh utama menyusun kembali dokumen atau perlengkapan yang berantakan, lalu menyelesaikan tugas yang tertunda.",
      "Tokoh utama meminta bantuan seorang teman, menerima dukungan, lalu bersama-sama mengatasi masalah.",
      "Tokoh utama mencoba memperbaiki benda yang rusak; percobaan pertama gagal, kemudian ia mencoba cara lain.",
      "Tokoh utama menghadapi seseorang dalam percakapan tegas dan menyampaikan keputusan dengan tenang.",
      "Tokoh utama menyelesaikan pekerjaan sulit hingga tuntas, lalu memperlihatkan kelegaan yang tertahan.",
      "Tokoh utama membantu anggota keluarga atau tetangga meski sedang menghadapi kesulitannya sendiri."
    ] },
    { key: "journey", test: /kilometer|tempuh|perjalanan|melangkah|berjalan|menyusuri|pergi|jauh|dalan/, actions: [
      "Tokoh utama meminta petunjuk kepada warga setempat dan memperhatikan arahan yang diberikan.",
      "Tokoh utama berhenti di tempat tujuan, memeriksa barang atau pesan penting, lalu mengambil keputusan.",
      "Tokoh utama bertemu orang yang dicari dan memulai percakapan yang mengubah arah cerita.",
      "Tokoh utama meminta bantuan karakter pendukung untuk menyelesaikan hambatan yang dihadapi.",
      "Tokoh utama duduk beristirahat bersama teman seperjalanan dan membicarakan tujuan mereka.",
      "Tokoh utama menerima kabar melalui telepon, menunjukkan reaksi, lalu mengubah rencana.",
      "Tokoh utama menyerahkan barang penting kepada seseorang dan menunggu responsnya.",
      "Tokoh utama menghadapi hambatan konkret di lokasi dan menyelesaikannya melalui tindakan."
    ] },
    { key: "search", test: /nyusul|menyusul|mengejar|nguber|mencari|nggoleki|golek/, actions: [
      "Tokoh mempercepat langkah sambil memeriksa arah di persimpangan, lalu memilih jalan yang benar.",
      "Tokoh melihat sekeliling dari tepi jalur, mengenali arah tujuan, lalu bergerak cepat.",
      "Tokoh melewati kerumunan dengan hati-hati sambil tetap mengarahkan pandangan ke depan."
    ] },
    { key: "return", test: /janji|mulih|pulang|bali|kembali/, actions: [
      "Tokoh mendekati gerbang permukiman, memperlambat langkah, lalu masuk ke halaman.",
      "Tokoh mengenali bangunan yang familiar, berhenti sesaat, lalu melangkah mendekat.",
      "Tokoh menyusuri gang menuju rumah dan berhenti di depan pintu."
    ] },
    { key: "rain", test: /hujan|udan|gerimis|payung|basah/, actions: [
      "Tokoh melangkah hati-hati menghindari genangan, lalu melewati trotoar yang lebih kering.",
      "Tokoh berteduh di bawah kanopi, memperhatikan hujan, lalu kembali ke jalur pedestrian.",
      "Tokoh menutup jaket, menunduk menghadapi gerimis, lalu meneruskan perjalanan."
    ] },
    { key: "separation", test: /pisah|berpisah|ditinggal|kehilangan|lungo/, actions: [
      "Tokoh berhenti di batas area pertemuan, memandang ke belakang sesaat, lalu berbalik pergi.",
      "Tokoh berjalan menjauh dari tempat pertemuan hingga sosoknya semakin kecil di kejauhan.",
      "Tokoh melewati bangku kosong, memperlambat langkah, lalu meneruskan perjalanan sendirian."
    ] },
    { key: "grief", test: /air mata|nangis|menangis|luka|kecewa|sedih/, actions: [
      "Tokoh menundukkan kepala, menyeka sudut mata sekali, lalu mengangkat pandangan.",
      "Tokoh duduk diam dengan kedua tangan bertaut, menarik napas, lalu berdiri kembali.",
      "Tokoh berhenti di tepi jalan, memejamkan mata sejenak, lalu melanjutkan langkah."
    ] }
  ];
  const matched = categories.find(category => category.test.test(cue));
  const defaultActions = [
    "Tokoh utama berbincang dengan karakter pendukung yang ditemui di lokasi; percakapan singkat memunculkan reaksi emosional yang jelas.",
    "Tokoh utama melakukan aktivitas nyata yang sesuai lokasi, seperti memesan makanan, memilih barang, membaca, atau membantu seseorang.",
    "Tokoh utama duduk bersama karakter pendukung, saling bertukar pandang dan merespons kejadian kecil secara alami.",
    "Tokoh utama mengamati sebuah peristiwa di sekitarnya lalu mengambil tindakan yang relevan, bukan sekadar melihat.",
    "Tokoh utama berinteraksi dengan benda penting dalam cerita, memperlihatkan detail tangan dan ekspresi wajah.",
    "Tokoh utama bertemu seseorang, menyapa, lalu terlibat percakapan atau gestur yang bermakna."
  ];
  const environmentCue = String(sceneEnvironment || "").toLowerCase();
  const variedActions = [
    "Tokoh duduk santai di bangku atau kursi yang memang tersedia, mengamati suasana sekitar tanpa berpindah tempat.",
    "Tokoh berdiri tenang di dekat area yang sesuai, menikmati pemandangan dan menunjukkan ekspresi yang selaras dengan cerita.",
    "Tokoh bersandar secara wajar pada pagar atau dinding yang tersedia, terdiam sejenak sambil memandang kejauhan.",
    "Tokoh berbincang singkat dan alami dengan karakter pendukung yang relevan, tanpa menjadikan interaksi sebagai adegan berlebihan.",
    "Tokoh melakukan aktivitas kecil yang sesuai tempat, seperti melihat etalase, membaca papan informasi, atau memperhatikan lingkungan.",
    "Tokoh berhenti untuk menikmati minuman atau makanan jika tersedia secara wajar di lokasi, lalu menunjukkan reaksi yang natural.",
    "Tokoh duduk di dekat jendela atau area teduh, memandang keluar dan larut dalam pikirannya.",
    "Tokoh mengamati aktivitas orang-orang di sekitarnya dari posisi diam, dengan perubahan ekspresi dan gestur yang halus."
  ];
  if (/halte|terminal|stasiun|peron|kereta|bandara|pelabuhan|kendaraan/.test(environmentCue)) {
    variedActions.push(
      "Tokoh duduk menunggu di bangku area transportasi sambil memperhatikan papan informasi.",
      "Tokoh naik atau turun dari transportasi yang memang terlihat di lokasi dengan gerakan yang wajar."
    );
  }
  if (/kafe|cafe|kedai|warung|restoran|kuliner|meja makan/.test(environmentCue)) {
    variedActions.push(
      "Tokoh duduk di meja kafe, mengaduk minuman perlahan sambil memandang suasana di luar.",
      "Tokoh memesan atau menerima minuman dari pelayan dengan interaksi singkat yang alami."
    );
  }
  if (/taman|danau|sungai|pantai|dermaga|pesisir|bukit|gunung|hutan/.test(environmentCue)) {
    variedActions.push(
      "Tokoh duduk menikmati pemandangan alam dari tempat duduk atau tepian yang aman.",
      "Tokoh berdiri diam menikmati angin dan pemandangan, dengan gerakan rambut serta pakaian yang lembut."
    );
  }
  const cinematicActions = [
    "Karakter utama berinteraksi langsung dengan satu karakter pendukung: bertukar dialog, gestur, dan respons emosional yang terlihat jelas.",
    "Karakter utama melakukan aktivitas sosial yang sesuai tempat bersama dua atau tiga orang pendukung, dengan blocking alami dan fokus tetap pada tokoh utama.",
    "Tampilkan momen cerita yang spesifik: sebuah pertemuan, bantuan, penolakan, kejutan, perpisahan, atau rekonsiliasi yang sesuai emosi lagu.",
    "Karakter utama melakukan kegiatan yang benar-benar terkait lokasi, sementara karakter pendukung menjalankan aktivitas berbeda di latar.",
    "Bangun adegan melalui detail sinematik: close-up ekspresi, detail tangan atau benda, lalu medium shot yang memperlihatkan respons karakter lain."
  ];
  const actions = [...(matched ? matched.actions : defaultActions), ...cinematicActions, ...variedActions];
  const cameras = [
    "tracking tiga-perempat dari depan.",
    "follow shot stabil dari belakang.",
    "side tracking sejajar dengan gerak tokoh.",
    "wide shot statis dengan tokoh tetap atau bergerak seperlunya di dalam frame.",
    "medium profile dengan gerak kamera perlahan mendekat.",
    "low-angle tracking yang tetap natural.",
    "medium shot statis yang menangkap ekspresi dan gestur alami.",
    "wide shot statis yang memperlihatkan tokoh dan kehidupan lingkungan."
  ];
  const candidates = [];
  actions.forEach((action, actionIndex) => {
    cameras.forEach((camera, cameraIndex) => {
      candidates.push("AKSI: " + action + " KAMERA: " + camera);
    });
  });
  const offset = (Math.abs(Number(variation) || index) * cameras.length) % candidates.length;
  const ordered = candidates.slice(offset).concat(candidates.slice(0, offset));
  let selected = ordered.find(candidate => !previous.has(candidate.toLowerCase().replace(/\s+/g, " ").trim()));
  if (!selected) {
    const fallback = defaultActions.flatMap(action => cameras.map(camera => "AKSI: " + action + " KAMERA: " + camera));
    selected = fallback.find(candidate => !previous.has(candidate.toLowerCase().replace(/\s+/g, " ").trim())) || ordered[0];
  }
  const environment = String(sceneEnvironment || "").toLowerCase();
  if (/halaman luar bangunan publik|teras terbuka|pilar/.test(environment)) {
    const camera = (selected.match(/KAMERA:\s*.+$/i) || ["KAMERA: follow shot stabil dari belakang."])[0];
    const openingAction = /search|journey/.test(matched?.key || "")
      ? "Tokoh mempercepat langkah melintasi teras terbuka, melewati deretan pilar, lalu menuju jalur keluar bangunan."
      : "Tokoh melintasi teras terbuka, memperhatikan aktivitas sekitar, lalu bergerak menuju jalur keluar bangunan.";
    selected = "AKSI: " + openingAction + " " + camera;
  }
  const propRule = /foto|fotografi|gambar|potret|album foto/.test(cue)
    ? "Properti visual hanya muncul jika diperlukan oleh adegan."
    : "Jangan menambahkan foto, album, bingkai, atau properti simbolis yang tidak diperlukan."; 
  const repetitionRule = index > 0
    ? "Hindari pengulangan aksi, posisi tubuh, dan framing dominan dari klip sebelumnya."
    : "Ini klip pembuka: belum ada klip sebelumnya. Perkenalkan tokoh dan keadaan awal tanpa merujuk adegan terdahulu.";
  return selected + " " + propRule + " Durasi 10 detik: satu aksi utama dengan awal, perubahan, dan akhir yang terbaca. " + repetitionRule;
}
function auditAllScenePrompts(scenes, aspectRatio = "16:9") {
  const prompts = Array.isArray(scenes) ? scenes : [];
  const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const directions = prompts.map(scene => normalize(scene.sceneDirection || ""));
  return prompts.map((scene, index) => {
    const prompt = String(scene.prompt || "");
    const lower = prompt.toLowerCase();
    const cue = String(scene.conceptCue || "").toLowerCase();
    const checks = [];
    const add = (level, message) => checks.push({ level, message });
    if (!prompt.trim()) add("error", "Prompt masih kosong.");
    if (!/BUAT SATU KLIP VIDEO/i.test(prompt)) add("warning", "Instruksi pembuatan klip tidak ditemukan.");
    if (!new RegExp("RASIO ASPEK:\s*" + (aspectRatio === "9:16" ? "9:16" : "16:9"), "i").test(prompt)) add("warning", "Rasio " + aspectRatio + " belum tercantum.");
    if (!/RESOLUSI:\s*360p/i.test(prompt)) add("warning", "Resolusi 360p belum tercantum.");
    if (!/Omni 1\.2 Flash/i.test(prompt)) add("warning", "Model Omni 1.2 Flash belum tercantum.");
    if (!/REFERENSI KARAKTER FLOW:/i.test(prompt)) add("warning", "Instruksi penggunaan karakter referensi Flow belum tercantum.");
    if (!/ATURAN OBJEK:/i.test(prompt)) add("warning", "Aturan penggunaan objek belum tercantum.");
    if (index === 0 && !/KLIP PEMBUKA:/i.test(prompt)) add("warning", "Instruksi kebebasan Flow untuk menentukan adegan pembuka belum tercantum.");
    if (index > 0 && !/ARAHAN KLIP LANJUTAN:/i.test(prompt)) add("warning", "Instruksi kelanjutan berdasarkan video sebelumnya belum tercantum.");
    if (index > 0 && !/PENJELASAN VISUAL KLIP SEBELUMNYA/i.test(prompt)) add("warning", "Penjelasan video sebelumnya belum menjadi acuan prompt.");
    if (/KAMERA:\s*KAMERA:|AKSI VISUAL KHUSUS ADEGAN:\s*AKSI:/i.test(prompt)) add("error", "Terdapat label kamera atau aksi ganda.");
    if (prompt.toLowerCase().includes("lirik lagu / sumber cerita")) add("error", "Lirik mentah tidak boleh masuk ke prompt Flow.");
    if (/menghadap kamera|menatap langsung ke kamera|berpose ke arah kamera/i.test(lower)) add("warning", "Ada instruksi yang mungkin membuat karakter menghadap kamera.");
    const mentionsPhoto = /foto|fotografi|gambar|potret|album foto/.test(cue);
    const photoAllowed = /foto hanya boleh muncul/i.test(lower);
    if (!mentionsPhoto && photoAllowed) add("warning", "Prompt mengizinkan foto, padahal konsep adegan ini tidak menyebut foto.");
    if (!mentionsPhoto && /memegang foto|memegang sebuah foto|album foto|bingkai foto/i.test(lower) && !/JANGAN tampilkan foto/i.test(prompt)) add("warning", "Ada properti foto yang berpotensi tidak relevan dengan konsep adegan.");
    if (directions[index] && directions.slice(0, index).includes(directions[index])) add("warning", "Arah aksi adegan sama dengan adegan sebelumnya/yang lebih awal.");
    if (checks.length === 0) add("ok", "Pemeriksaan dasar lolos.");
    return { number: scene.number || index + 1, checks, status: checks.some(x => x.level === "error") ? "error" : checks.some(x => x.level === "warning") ? "warning" : "ok" };
  });
}

function createSceneSlots(duration, existing = []) {
  const count = duration > 0 ? Math.ceil(duration / 10) : 0;
  const scenes = Array.isArray(existing) ? existing.slice(0, count) : [];
  while (scenes.length < count) { const index = scenes.length; const start = index * 10; scenes.push({ number: index + 1, totalScenes: count, conceptCue: "", start_seconds: start, end_seconds: Math.min(duration, start + 10), seconds: Math.min(10, Math.max(0.001, duration - start)), storyBeat: "", sceneDirection: "", environmentBible: "", prompt: "", videoPath: "", videoName: "", previousPrompt: "", clipExplanation: "" }); }
  const normalized = scenes.map((scene, index) => ({ ...scene, number: index + 1, totalScenes: count, start_seconds: scene.start_seconds ?? index * 10, end_seconds: scene.end_seconds ?? Math.min(duration, (index + 1) * 10), seconds: scene.seconds ?? Math.min(10, Math.max(0.001, duration - index * 10)), prompt: scene.prompt || "", videoPath: scene.videoPath || scene.clip_storage_path || "", clipExplanation: scene.clipExplanation || "", clipExplanationSaved: Boolean((scene.clip_storage_path || scene.videoPath) && String(scene.clipExplanation || "").trim()) }));
  for (let index = 1; index < normalized.length; index++) {
    const previous = normalized[index - 1];
    const previousIsVerified = Boolean(String(previous.prompt || "").trim() && (previous.clip_storage_path || previous.videoPath) && String(previous.clipExplanation || "").trim() && previous.clipExplanationSaved === true);
    if (!previousIsVerified) normalized[index] = { ...normalized[index], prompt: "", previousPrompt: "", sceneDirection: "", environmentBible: "", storyBeat: "", previousSceneDirection: "", previousClipName: "", previousClipPath: "", previousClipExplanation: "" };
  }
  return normalized;
}

function removeLyricsFromPrompt(prompt) {
  return String(prompt || "").replace(
    /LIRIK LAGU \/ SUMBER CERITA:[\s\S]*?(?=\n\nIDENTITAS LINGKUNGAN VISUAL \(KUNCI WAJIB\):)/i,
    "LIRIK LAGU: tidak disertakan dalam prompt visual. Gunakan konsep dan arahan adegan sebagai panduan."
  );
}

function buildPreviousClipContinuity(explanation, sceneNumber) {
  const text = String(explanation || "").replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return [
    "PENJELASAN VISUAL KLIP SEBELUMNYA (ADEGAN " + (sceneNumber - 1) + ") — BACA SEBAGAI DATA KEADAAN AKTUAL, BUKAN SEBAGAI PROMPT BARU:",
    text,
    "CARA MENERAPKAN PENJELASAN:",
    "PENTING: Penjelasan setiap klip adalah laporan yang berbeda dan hanya berlaku untuk klip yang baru saja diunggah. Jangan menyalin isi, aksi, atau keadaan adegan sebelumnya sebagai isi adegan baru. Gunakan rincian klip sebelumnya hanya untuk menjaga kesinambungan, lalu ciptakan aksi berikutnya yang berbeda dan sesuai perkembangan cerita.",
    "1. Ambil fakta visual yang benar-benar terlihat: lokasi dan latar, waktu/cahaya/cuaca, properti, jumlah karakter, penampilan/pakaian, posisi masing-masing karakter, arah hadap, ekspresi, serta aksi yang sudah terjadi.",
    "2. Anggap keadaan pada detik terakhir klip sebelumnya sebagai titik awal adegan berikutnya. Pertahankan lokasi, suasana, karakter, pakaian, properti, dan posisi relatif yang masih relevan.",
    "3. Lanjutkan gerakan dari posisi akhir secara alami. Jangan mengulang aksi yang sudah selesai, jangan mengembalikan karakter ke posisi awal, dan jangan membuat lompatan posisi atau perubahan kostum tanpa alasan cerita.",
    "4. Jika penjelasan menyebut perubahan selama klip, gunakan keadaan TERAKHIR yang dijelaskan sebagai acuan utama. Rincian latar dan penampilan tetap menjadi acuan kesinambungan.",
    "5. Buat perkembangan aksi baru yang masuk akal untuk adegan ini. Lokasi hanya boleh berubah bila alur cerita memang mengharuskan perpindahan; jika berpindah, gambarkan transisi yang logis.",
    "6. Abaikan bagian AUDIO saat menentukan visual. Musik utama akan ditambahkan terpisah pada proses render; jangan membuat adegan baru hanya karena penjelasan menyebut musik atau suara.",
    "7. Jika ada rincian yang tidak dijelaskan, jangan mengarang perubahan besar. Pertahankan kondisi visual sebelumnya dan lanjutkan dengan gerakan sederhana yang konsisten."
  ].join("\n");
}

function getBrandAppearanceScenes(totalScenes, seedText) {
  const total = Math.max(0, Number(totalScenes) || 0);
  const count = Math.min(10, total);
  if (!count) return [];
  let seed = 2166136261;
  for (const char of String(seedText || "Getaran Virtual")) {
    seed ^= char.charCodeAt(0);
    seed = Math.imul(seed, 16777619);
  }
  const chosen = [];
  for (let slot = 0; slot < count; slot++) {
    const start = Math.floor(slot * total / count);
    const end = Math.max(start + 1, Math.floor((slot + 1) * total / count));
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    chosen.push(start + (seed % (end - start)));
  }
  return chosen.map(index => index + 1);
}

function makePrompt(scene, character, visualStyle, storyConcept, environmentBible, aspectRatio = "16:9", totalScenes = 1) {
  const identity = "REFERENSI KARAKTER FLOW: Gunakan karakter utama yang sudah dibuat dan dipilih pengguna langsung di Google Flow. Gambar referensi Flow adalah satu-satunya sumber identitas wajah, rambut, usia, bentuk tubuh, dan pakaian karakter utama. Jangan mengganti atau mengubah identitas karakter utama. Pertahankan karakter utama yang sama persis di seluruh klip.";
  const isOpening = Number(scene.number || 1) === 1;
  const environmentText = String(scene.environmentBible || environmentBible || "").trim();
  const locationMatch = environmentText.match(/LOKASI ADEGAN(?:\s+\d+)?\s*:\s*([^.]+)/i);
  const locationLabel = "LOKASI ADEGAN: " + (locationMatch ? locationMatch[1].trim() : "Lokasi sinematik yang sesuai dengan kesinambungan cerita.");
  const directionText = String(scene.sceneDirection || "").trim();
  const actionText = directionText.replace(/^AKSI:\s*/i, "").trim();
  const actionLabel = "AKSI VISUAL KHUSUS ADEGAN: " + (actionText || "Tokoh melakukan aksi alami yang sesuai dengan perkembangan cerita dan kondisi lokasi.");
  const storySource = String(scene.conceptCue || "").trim();
  const storyBeatText = String(scene.storyBeat || "").trim();
  const brandScenes = aspectRatio === "9:16" ? [] : getBrandAppearanceScenes(totalScenes, storyConcept + "|" + totalScenes);
  const showBrand = brandScenes.includes(Number(scene.number || 1));
  const brandInstruction = showBrand
    ? "PENEMPATAN IDENTITAS MEREK: Tampilkan tepat satu logo dengan tulisan yang terbaca persis \"Getaran Virtual\" sebagai bagian alami dari properti/latar adegan ini. Pilih secara kreatif dan acak satu media yang paling cocok dengan lokasi, misalnya banner acara kecil, baliho pinggir jalan, papan nama toko/kafe, stiker pada kaca atau benda, poster, papan informasi, atau media fisik lain yang wajar. Acak posisi dalam komposisi dan jenis medianya; jangan menutupi wajah, tubuh, aksi utama, atau momen emosional. Logo harus terlihat sekilas, proporsional, realistis, tidak menjadi fokus utama, dan bukan overlay digital."
    : "IDENTITAS MEREK: Jangan tampilkan tulisan atau logo Getaran Virtual pada klip ini.";
  const shared = [
    "BUAT SATU KLIP VIDEO " + scene.seconds + " DETIK.",
    "RASIO ASPEK: " + (aspectRatio === "9:16" ? "9:16 (vertikal)." : "16:9 (horizontal)."),
    "RESOLUSI: 360p.",
    "MODEL VIDEO: Omni 1.2 Flash.",
    "GAYA VISUAL: " + (visualStyle || "cinematic realistis") + ".",
    "",
    identity,
    locationLabel,
    ...(storySource ? ["MAKNA LIRIK DAN KARAKTER MUSIK ADEGAN INI (panduan cerita, bukan teks untuk ditampilkan): " + storySource] : []),
    ...(storyBeatText ? ["POSISI ADEGAN DALAM ALUR CERITA: " + storyBeatText] : []),
    actionLabel,
    "Jangan menampilkan, menulis, menyanyikan, atau melakukan lip-sync terhadap lirik lagu. Gunakan makna lirik dan karakter musik hanya untuk membentuk cerita visual.",
    ...(scene.isContinuationFromClip ? ["PRIORITAS KONTINUITAS WAJIB: Lokasi dan keadaan akhir yang diambil dari penjelasan video terakhir adalah sumber kebenaran utama. Jangan gunakan lokasi atau aksi otomatis dari konsep lagu untuk menggantinya. Mulai dari posisi akhir karakter; jika karakter sedang duduk atau baru mulai duduk, lanjutkan gerakan duduk itu. Pertahankan lokasi, waktu, pakaian, properti, dan arah gerak yang masih relevan. Jangan pindah lokasi hanya demi variasi."] : []),
    ...(scene.locationTransitionFromPrevious ? ["TRANSISI LOKASI TERENCANA: Adegan ini adalah titik perpindahan lokasi dalam alur video klip. Mulai dengan kesinambungan singkat dari keadaan akhir klip sebelumnya, lalu tampilkan transisi yang masuk akal menuju lokasi baru yang tertulis di atas (misalnya tokoh keluar dari tempat lama, perjalanan singkat, lalu tiba di tempat baru). Jangan membuat perpindahan mendadak. Setelah tiba, lakukan aksi utama baru yang sesuai lokasi dan emosi lagu."] : []),
    "",
    "ARAHAN VISUAL: Buat satu adegan sinematik realistis dengan kualitas penyutradaraan video klip musik profesional. Setiap klip harus memiliki peristiwa visual yang jelas, blocking karakter, perubahan emosi, dan payoff kecil; jangan hanya memperlihatkan tokoh berjalan atau berpose. Gunakan komposisi berlapis, foreground/background, close-up ekspresi, detail tangan atau properti, medium shot interaksi, dan wide shot lokasi secara bervariasi. Satu adegan kontinu, bukan montage. Karakter utama adalah pemeran cerita, bukan penyanyi. Jangan tampilkan bernyanyi, lip-sync, mikrofon, panggung, konser, karaoke, atau studio rekaman.",
    "STRUKTUR FILM PENDEK WAJIB: Perlakukan judul lagu, potongan lirik pada waktu ini, konsep cerita, dan story beat sebagai satu naskah film pendek yang berkesinambungan. Tokoh utama harus memiliki tujuan atau keinginan yang jelas; hadirkan penyebab masalah, respons tokoh lain, konsekuensi, titik balik, dan penyelesaian. Setiap klip 10 detik wajib memajukan sebab-akibat cerita atau mengubah hubungan/keadaan tokoh. Jangan membuat gambar cantik yang tidak menambah cerita. Jika lirik menyebut hubungan, kerinduan, janji, konflik, atau perpisahan, hadirkan tokoh terkait melalui interaksi dua arah yang terlihat. Jangan mengganti cerita dengan rangkaian shot solo. Berjalan hanya untuk perpindahan yang punya alasan cerita; jangan jadikan berjalan sebagai aksi utama pada dua klip berturut-turut.",
    "VARIASI AKTIVITAS KARAKTER: Karakter utama tidak harus selalu berjalan atau berpindah tempat. Pilih aktivitas yang paling sesuai dengan cerita dan lokasi pada klip ini. Variasikan secara alami antara duduk, berdiri, menunggu, mengamati pemandangan, bersandar, berbincang, berinteraksi dengan benda atau lingkungan, makan/minum, menggunakan transportasi, dan berjalan hanya ketika alur memang membutuhkannya. Jangan menjadikan berjalan sebagai aksi otomatis di setiap klip. Berikan jeda tenang dan momen diam yang tetap ekspresif; sesuaikan posisi tubuh dengan fasilitas yang benar-benar ada di lokasi. Hindari mengulang aktivitas dominan pada klip sebelumnya kecuali kesinambungan cerita memang mengharuskannya.",
    scene.storyCastRule || "KARAKTER PENDUKUNG DAN KEHIDUPAN LATAR: Hadirkan karakter pendukung secara aktif ketika masuk akal bagi cerita, bukan hanya sebagai kerumunan dekoratif. Pada adegan yang membutuhkan hubungan sosial, tampilkan interaksi dua arah yang terbaca: menyapa, berbicara, menyerahkan atau menerima benda, membantu, bertransaksi, menari, menghibur, berselisih, atau berpisah. Beri karakter pendukung reaksi dan tujuan kecil yang berbeda; karakter utama tetap fokus emosional. Pada adegan yang lebih personal, karakter pendukung boleh hanya satu orang atau tidak ada jika memang lebih kuat secara cerita. Sesuaikan jumlah orang dengan lokasi; hindari duplikasi wajah, gerakan seragam, tatapan ke kamera, dan interaksi yang tidak relevan.",
    "ATURAN OBJEK: Benda hanya muncul jika diperlukan oleh adegan. Jaga anatomi, posisi tangan, perspektif, dan hubungan fisik tetap masuk akal.",
    "KONTINUITAS: Pertahankan identitas karakter utama dari referensi Flow dan gaya visual yang sama. Karakter pendukung boleh berbeda antaradegan sesuai kebutuhan cerita; jaga kesinambungan hanya untuk karakter pendukung yang memang kembali muncul. Jangan menambahkan subtitle atau watermark.",
    brandInstruction
  ];
  if (isOpening) {
    return shared.concat([
      "",
      "KLIP PEMBUKA: Ini adalah klip pertama dan belum memiliki video sebelumnya. Tentukan sendiri lokasi, waktu, suasana, alur, serta aksi pembuka yang paling sesuai dengan tema musik. Bebaskan kreativitas visual tanpa mengikuti lokasi atau aksi yang ditentukan sistem. Perkenalkan cerita secara alami dalam satu adegan kontinu."
    ]).join("\n");
  }
  return shared.concat([
    "",
    buildPreviousClipContinuity(scene.previousClipExplanation, scene.number),
    "",
    "ARAHAN KLIP LANJUTAN: Jadikan video dan penjelasan klip sebelumnya sebagai acuan utama. Mulai dari keadaan terakhir yang benar-benar terlihat pada klip tersebut. Kembangkan cerita dengan aksi baru yang logis dan berbeda. Variasikan lokasi antarbagian cerita ketika alur memungkinkan; perpindahan harus terlihat wajar melalui perjalanan, keluar/masuk tempat, atau transisi kejadian, bukan berpindah mendadak. Jangan mengulang jenis tempat, aktivitas, blocking, atau framing secara berurutan. Pertahankan identitas karakter dan detail kontinuitas yang memang masih relevan.",
    "",
    "SETELAH VIDEO SELESAI DIBUAT, BERIKAN PENJELASAN SINGKAT TENTANG HASIL VIDEO YANG BENAR-BENAR DIHASILKAN. Jelaskan aksi, posisi akhir karakter, kondisi lokasi, gerakan kamera, dan perubahan penting yang terlihat."
  ]).join("\n");
}

export default function BuatVideo({ userId, initialMusicFile = null, initialProjectId = "", hideMusicPicker = false, renderAspectRatio = "16:9" }) {
  const [title, setTitle] = useState("");
  const [music, setMusic] = useState(null);
  const [duration, setDuration] = useState(0);
  const [trimBuffer, setTrimBuffer] = useState(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [trimStartText, setTrimStartText] = useState("00:00");
  const [trimEndText, setTrimEndText] = useState("00:00");
  const [trimBusy, setTrimBusy] = useState(false);
  const [musicPreviewUrl, setMusicPreviewUrl] = useState("");
  const [trimPreviewUrl, setTrimPreviewUrl] = useState("");
  const [trimmedMusicFile, setTrimmedMusicFile] = useState(null);
  const [trimSourceFile, setTrimSourceFile] = useState(null);

  const [storyConcept, setStoryConcept] = useState("");
  const [characterRecommendations, setCharacterRecommendations] = useState([]);
  const [charactersConfirmed, setCharactersConfirmed] = useState(false);
  const [analysisData, setAnalysisData] = useState({});
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [lyricsText, setLyricsText] = useState("");
  const [lyricsEdited, setLyricsEdited] = useState(false);
  const [lyricsSaving, setLyricsSaving] = useState(false);
  const [environmentBible, setEnvironmentBible] = useState("");
  const [visualStyle, setVisualStyle] = useState("cinematic realistis");
    const [character, setCharacter] = useState({ name: "", age: "", gender: "Pria", face: "", hair: "", skin: "", body: "", outfit: "", notes: "", portraitPrompt: "", bodyPrompt: "" });
  const [projectId, setProjectId] = useState("");
  const flowInputRefs = useRef({});
  const [musicPath, setMusicPath] = useState("");
  const [scenes, setScenes] = useState([]);
  const [storyboardRevision, setStoryboardRevision] = useState(0);
  const [storyboardOrigin, setStoryboardOrigin] = useState("");
  const [promptAudit, setPromptAudit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savedProjects, setSavedProjects] = useState([]);
  const [renderInfo, setRenderInfo] = useState({ status: "not_started", progress: 0, outputUrl: "", error: "" });

  useEffect(() => {
    let active = true;
    supabase.from("gv_music_story_projects").select("id,title,duration_seconds,status,render_status,render_progress,render_output_bucket,render_output_path,render_error,created_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(20)
      .then(({ data, error: e }) => { if (active && !e) setSavedProjects(data || []); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    let active = true;
    const refreshSavedProjects = async () => {
      const { data, error: listError } = await supabase.from("gv_music_story_projects")
        .select("id,title,duration_seconds,status,render_status,render_progress,render_output_bucket,render_output_path,render_error,created_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
      if (active && !listError) setSavedProjects(data || []);
    };
    const timer = setInterval(refreshSavedProjects, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [userId]);

  useEffect(() => {
    if (!projectId || !["queued", "processing"].includes(renderInfo.status)) return;
    let active = true;
    let inFlight = false;
    const pollStatus = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        await refreshRenderStatus();
      } finally {
        inFlight = false;
      }
    };
    pollStatus();
    const timer = setInterval(pollStatus, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [projectId, renderInfo.status, userId]);

  useEffect(() => {
    if (!trimSourceFile) { setMusicPreviewUrl(""); return; }
    const url = URL.createObjectURL(trimSourceFile);
    setMusicPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [trimSourceFile]);

  useEffect(() => {
    if (!trimmedMusicFile) { setTrimPreviewUrl(""); return; }
    const url = URL.createObjectURL(trimmedMusicFile);
    setTrimPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [trimmedMusicFile]);

  const sceneCount = duration > 0 ? Math.ceil(duration / 10) : 0;
  const readyToPlan = Boolean((music || musicPath) && duration > 0);
  const readyToRender = scenes.length === sceneCount && sceneCount > 0 && scenes.every(scene => Boolean(scene.clip_storage_path || scene.videoPath));

  async function chooseMusic(file) {
    setMusic(file || null); setTrimSourceFile(file || null); setTrimmedMusicFile(null); setDuration(0); setScenes([]); setProjectId(""); setMusicPath(""); setEnvironmentBible(""); setStoryConcept("");
    setTrimBuffer(null); setTrimStart(0); setTrimEnd(0); setTrimStartText("00:00"); setTrimEndText("00:00");
    setStoryboardRevision(0); setStoryboardOrigin(""); setPromptAudit(null); setAnalysisData({}); setLyricsText(""); setLyricsEdited(false); setCharacterRecommendations([]); setCharactersConfirmed(false);
    setRenderInfo({ status: "not_started", progress: 0, outputUrl: "", error: "" }); setError(""); setNotice("");
    if (!file) return;
    try {
      const seconds = await readAudioDuration(file);
      setDuration(seconds);
      const suggestedTitle = file.name.replace(/\\.[^.]+$/, "");
      setTitle(suggestedTitle);
      if (renderAspectRatio === "9:16") setStoryConcept(buildAutomaticStory(suggestedTitle));
      if (!hideMusicPicker) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          const context = new AudioContextClass();
          try {
            const decoded = await context.decodeAudioData(await file.arrayBuffer());
            setTrimBuffer(decoded); setTrimStart(0); setTrimEnd(decoded.duration);
            setTrimStartText("00:00"); setTrimEndText(clock(decoded.duration));
          } finally { await context.close(); }
        }
      }
    } catch (e) { setError("Durasi musik gagal dibaca: " + e.message); }
  }

  function invalidateSongTrim() {
    if (!trimmedMusicFile) return;
    setTrimmedMusicFile(null);
    setMusic(trimSourceFile);
    setDuration(trimBuffer?.duration || 0);
    setTitle(trimSourceFile?.name?.replace(/\.[^.]+$/, "") || "");
    setScenes([]);
    setProjectId("");
    setMusicPath("");
    setLyricsText(""); setLyricsEdited(false); setAnalysisData({});
    setPromptAudit(null);
    setRenderInfo({ status: "not_started", progress: 0, outputUrl: "", error: "" });
    setNotice("");
  }

  async function applySongTrim() {
    if (trimBusy) return;
    setError("");
    setNotice("");
    if (!trimSourceFile || !trimBuffer) {
      setError("File musik belum siap dipotong. Coba unggah ulang file musik.");
      return;
    }
    if (!Number.isFinite(trimStart) || !Number.isFinite(trimEnd) || trimStart < 0 || trimEnd > trimBuffer.duration || trimEnd - trimStart < 1) {
      setError("Rentang potongan tidak valid. Pastikan durasi potongan minimal 1 detik.");
      return;
    }
    setTrimBusy(true);
    setNotice("Sedang memproses potongan lagu...");
    try {
      await new Promise(resolve => window.requestAnimationFrame(resolve));
      const blob = wavBlob(trimBuffer, trimStart, trimEnd);
      const base = trimSourceFile.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
      const trimmed = new File([blob], (base || "musik") + "-potongan.wav", { type: "audio/wav" });
      setTrimmedMusicFile(trimmed);
      setMusic(trimmed);
      setDuration(trimEnd - trimStart);
      setTitle((base || "musik") + " (Potongan)");
      setScenes([]);
      setProjectId("");
      setMusicPath("");
      setLyricsText(""); setLyricsEdited(false); setAnalysisData({});
      setPromptAudit(null);
      setRenderInfo({ status: "not_started", progress: 0, outputUrl: "", error: "" });
      setNotice("Potongan lagu berhasil diterapkan. Hanya bagian terpilih yang akan disimpan ke proyek.");
    } catch (e) {
      setNotice("");
      setError(e?.message || "Gagal memotong lagu. Coba unggah ulang file musik.");
    } finally {
      setTrimBusy(false);
    }
  }
  useEffect(() => { if (initialMusicFile) chooseMusic(initialMusicFile); }, [initialMusicFile]);

  async function getDriveAccessToken() {
    const { data, error } = await supabase.functions.invoke("music-story-drive-worker-token", { body: { action: "access_token" } });
    if (error) throw error;
    if (!data?.access_token) throw new Error(data?.error || "Gagal mendapatkan akses Google Drive.");
    return data.access_token;
  }

  async function driveApi(url, token, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: "Bearer " + token, ...(options.headers || {}) }
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error("Google Drive: " + response.status + " " + detail.slice(0, 500));
    }
    return response;
  }

  async function ensureDriveFolder(name, parentId, token) {
    let query = "name = '" + name.replace(/\\\\/g, "\\\\\\\\").replace(/'/g, "\\\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
    if (parentId) query += " and '" + parentId + "' in parents";
    const searchUrl = "https://www.googleapis.com/drive/v3/files?" + new URLSearchParams({ q: query, fields: "files(id,name)", pageSize: "20" });
    const search = await driveApi(searchUrl, token);
    const found = await search.json();
    if (found.files?.length) return found.files[0].id;
    const metadata = { name, mimeType: "application/vnd.google-apps.folder", ...(parentId ? { parents: [parentId] } : {}) };
    const created = await driveApi("https://www.googleapis.com/drive/v3/files?fields=id,name", token, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(metadata)
    });
    const folder = await created.json();
    if (!folder.id) throw new Error("Folder Google Drive gagal dibuat.");
    return folder.id;
  }

  async function uploadFile(file, folder, id) {
    if (!file) throw new Error("File tidak ditemukan.");
    const token = await getDriveAccessToken();
    const root = await ensureDriveFolder("GETARAN VIRTUAL", null, token);
    const videoFolder = await ensureDriveFolder("Buat Video", root, token);
    const projectFolder = await ensureDriveFolder(id, videoFolder, token);
    const targetFolder = await ensureDriveFolder(folder === "audio" ? "Musik" : "Klip Flow", projectFolder, token);
    const filename = Date.now() + "-" + safeName(file.name);
    const metadata = { name: filename, mimeType: file.type || "application/octet-stream", parents: [targetFolder] };
    const session = await driveApi("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink", token, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": file.type || "application/octet-stream",
        "X-Upload-Content-Length": String(file.size)
      },
      body: JSON.stringify(metadata)
    });
    const uploadUrl = session.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive tidak memberikan alamat upload.");
    const uploaded = await driveApi(uploadUrl, token, {
      method: "PUT",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file
    });
    const result = await uploaded.json();
    if (!result.id) throw new Error("Google Drive tidak mengonfirmasi file tersimpan.");
    return "drive:" + result.id;
  }

  async function createProject() {
    if ((!music && !musicPath) || !duration) { setError("Unggah file musik terlebih dahulu."); return; }
    setBusy(true); setError(""); setNotice("Menyimpan musik dan proyek...");
    const id = projectId || crypto.randomUUID();
    try {
      const audioPath = musicPath || await uploadFile(music, "audio", id);
      setMusicPath(audioPath);
      const profile = null;
      const payload = {
        id, user_id: userId, title: title.trim() || music?.name || "Proyek Video", audio_storage_path: audioPath,
        audio_file_name: music?.name || title || "audio", audio_mime_type: music?.type || "audio/mpeg", audio_size_bytes: music?.size || null,
        duration_seconds: duration, lyrics_text: lyricsText.trim(), story_concept: storyConcept.trim() || (renderAspectRatio === "9:16" ? "Video musik Short 9:16 dengan klip Flow maksimal 10 detik." : "Video musik 16:9 dengan klip Flow maksimal 10 detik."),
        analysis_data: { ...analysisData, ...(lyricsText.trim() ? { lyrics_source: "manual" } : {}), visual_style: visualStyle, environment_bible: environmentBible, clip_limit_seconds: 10, visual_aspect_ratio: renderAspectRatio },
        storyboard_data: scenes, status: scenes.length === Math.ceil(duration / 10) && scenes.length > 0 && scenes.every(scene => Boolean(scene.clip_storage_path || scene.videoPath)) ? "approved" : scenes.length ? "storyboard_ready" : "uploaded"
      };
      const { data: savedRow, error: dbError } = await supabase.from("gv_music_story_projects")
        .upsert(payload, { onConflict: "id" }).select("id").single();
      if (dbError) throw dbError;
      if (!savedRow?.id) throw new Error("Supabase belum mengonfirmasi metadata proyek tersimpan.");
      setProjectId(id); setMusicPath(audioPath);
      setNotice("Proyek tersimpan. File musik aman di Google Drive.");
      const { data } = await supabase.from("gv_music_story_projects").select("id,title,duration_seconds,status,render_status,render_progress,render_output_bucket,render_output_path,render_error,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
      setSavedProjects(data || []);
    } catch (e) { setError("Gagal menyimpan proyek: " + e.message); setNotice(""); }
    finally { setBusy(false); }
  }

  async function requestSongAnalysis() {
    if (!projectId) { setError("Simpan Proyek & Musik terlebih dahulu sebelum menganalisis lagu."); setNotice(""); return; }
    if (analysisBusy) return;
    setAnalysisBusy(true); setError(""); setNotice("Mengirim lagu ke GitHub Worker untuk dianalisis...");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("dispatch-music-story-analysis", { body: { project_id: projectId } });
      if (invokeError) throw invokeError;
      if (!data?.success) throw new Error(data?.error || "GitHub Worker belum menerima permintaan analisis.");
      setAnalysisData(current => ({ ...current, audio_analysis: { status: "queued", engine: "faster-whisper+librosa-local-v1" } }));
      setNotice("Analisis lagu masuk antrean GitHub Worker. Lirik dan karakter musik sedang diproses.");
    } catch (e) {
      setError("Gagal memulai analisis lagu: " + (e?.message || String(e)));
      setNotice("");
    } finally {
      setAnalysisBusy(false);
    }
  }

  async function confirmLyricsAndPrepareStory() {
    if (!projectId) { setError("Simpan Proyek & Musik terlebih dahulu."); setNotice(""); return; }
    const confirmedLyrics = String(lyricsText || "").trim();
    if (!confirmedLyrics) { setError("Lirik belum tersedia. Tunggu transkripsi otomatis atau tempelkan lirik secara manual."); setNotice(""); return; }
    if (lyricsSaving || analysisBusy) return;
    setLyricsSaving(true); setError(""); setNotice("Menyimpan dan mengonfirmasi lirik...");
    try {
      const currentStatus = analysisData?.audio_analysis?.status;
      const useManualLyrics = lyricsEdited || currentStatus !== "completed" || analysisData?.lyrics_source === "manual" || analysisData?.audio_analysis?.lyrics_source === "manual" || !analysisData?.audio_analysis?.transcript_segments?.length;
      const nextAnalysis = {
        ...analysisData,
        lyrics_source: useManualLyrics ? "manual" : (analysisData.lyrics_source || "automatic"),
        lyrics_confirmed: true
      };
      const { data, error: saveError } = await supabase.from("gv_music_story_projects")
        .update({ lyrics_text: confirmedLyrics, analysis_data: nextAnalysis, updated_at: new Date().toISOString() })
        .eq("id", projectId).eq("user_id", userId).select("id");
      if (saveError) throw saveError;
      if (!data?.length) throw new Error("Lirik tidak tersimpan ke proyek.");
      setAnalysisData(nextAnalysis);
      setLyricsEdited(false);
      if (currentStatus !== "completed" || useManualLyrics && lyricsEdited) {
        setNotice("Lirik manual tersimpan. Analisis musik dan pembagian lirik per adegan sedang dijalankan...");
        await requestSongAnalysis();
      } else {
        setNotice("Lirik berhasil dikonfirmasi. Cerita drama sekarang dapat dibuat berdasarkan lirik ini.");
      }
    } catch (e) {
      setError("Gagal menyimpan lirik: " + (e?.message || String(e)));
      setNotice("");
    } finally {
      setLyricsSaving(false);
    }
  }

  function generateStoryConcept() {
    const generated = buildAutomaticStory(title, lyricsText);
    setStoryConcept(generated);
    setCharacterRecommendations(buildCharacterRecommendations(title, lyricsText, generated));
    setCharactersConfirmed(false);
    setNotice("Sinopsis drama dan rekomendasi karakter dibuat berdasarkan lirik. Periksa serta konfirmasi karakter sebelum membuat prompt adegan.");
    setError("");
  }

  async function generateStoryboard(scenesOverride, allowBusy = false) {
    const currentScenes = Array.isArray(scenesOverride) ? (scenesOverride.length ? scenesOverride : createSceneSlots(duration)) : (scenes.length ? scenes : createSceneSlots(duration));
    if ((!readyToPlan && !allowBusy) || !(Number(duration) > 0)) { setError("Data musik atau durasi proyek belum siap. Buka kembali proyek yang sama lalu coba lagi."); setNotice(""); return; }
    if (busy && !allowBusy) { setError("Proses lain masih berjalan. Tunggu sampai selesai lalu coba lagi."); setNotice(""); return; }
    const nextIndex = currentScenes.findIndex(scene => !String(scene.prompt || "").trim());
    if (nextIndex < 0) { setNotice("Semua prompt adegan sudah dibuat. Tidak ada adegan berikutnya."); return; }
    const previousScene = nextIndex > 0 ? currentScenes[nextIndex - 1] : null;
    if (previousScene && !(previousScene.clip_storage_path || previousScene.videoPath)) {
      setError("Unggah hasil Flow Adegan " + previousScene.number + " terlebih dahulu.");
      setNotice("");
      return;
    }
    if (previousScene && !String(previousScene.clipExplanation || "").trim()) {
      setError("Isi penjelasan hasil video Adegan " + previousScene.number + " terlebih dahulu. Prompt berikutnya baru akan dibuka setelah penjelasan disimpan.");
      setNotice("");
      return;
    }
    if (previousScene && previousScene.clipExplanationSaved !== true) {
      setError("Simpan penjelasan Adegan " + previousScene.number + " terlebih dahulu. Prompt berikutnya belum boleh dibuat dari penjelasan yang belum tersimpan.");
      setNotice("");
      return;
    }
    setBusy(true);
    setError("");
    const nextNumber = nextIndex + 1;
    setNotice("Membuat Prompt Adegan " + nextNumber + "...");
    try {
      const audioAnalysis = analysisData?.audio_analysis;
      if (audioAnalysis?.status !== "completed") throw new Error("Analisis lagu belum selesai. Jalankan Analisis Lagu terlebih dahulu agar storyboard mengikuti lirik dan musik.");
      if (analysisData?.lyrics_confirmed !== true) throw new Error("Periksa dan konfirmasi lirik terlebih dahulu sebelum membuat drama.");
      if (!charactersConfirmed || !characterRecommendations.length) throw new Error("Periksa dan konfirmasi rekomendasi karakter terlebih dahulu sebelum membuat prompt adegan.");
      const savedStory = storyConcept.trim();
      const isGenericAutoStory = !savedStory || /^video musik 16:9 dengan klip flow maksimal 10 detik\\.?$/i.test(savedStory) || /^bangun cerita visual yang selaras dengan tema lagu\\.?$/i.test(savedStory) || /mengangkat tema perjalanan emosional kehidupan\\./i.test(savedStory);
      const fullLyrics = String(lyricsText || audioAnalysis?.transcript_segments?.map(item => item?.text || "").join(" ") || "").trim();
      const relationshipBreakup = isRelationshipBreakupStory(fullLyrics);
      const storyBase = !savedStory || isGenericAutoStory ? (audioAnalysis.story_concept || buildAutomaticStory(title, fullLyrics)) : savedStory;
      const activeStory = relationshipBreakup && (!savedStory || isGenericAutoStory || /^Konsep visual GV mengangkat tema/i.test(savedStory))
        ? 'Drama pendek tentang dua orang yang saling menyayangi, tetapi hubungan mereka tidak mungkin dipaksakan. Tokoh utama menghadapi keputusan pasangannya, mencoba memahami, menjalani percakapan terakhir, membiarkan pasangannya pergi, lalu belajar mengikhlaskan. Cerita harus memperlihatkan kejadian dan interaksi dua tokoh, bukan rangkaian gambar tokoh berjalan sendirian.'
        : storyBase;
      const castInstruction = "DAFTAR PEMERAN YANG SUDAH DIKONFIRMASI: " + characterRecommendations.map((item, i) => (i + 1) + ". " + item.gender + " — " + item.role).join(" ") + " Gunakan jumlah dan gender pemeran ini secara konsisten. Jangan menambah atau mengganti pemeran utama tanpa alasan cerita. Setiap karakter pendukung harus melakukan interaksi yang relevan, bukan hanya menjadi latar.";
      const activeStoryWithCast = activeStory + "\n\n" + castInstruction;
      const activeEnvironment = environmentBible.trim() || buildAutomaticEnvironment(title, activeStoryWithCast);
      const index = nextIndex;
      const start = index * 10;
      const seconds = Math.min(10, Math.max(0.001, duration - start));
      const analyzedScene = Array.isArray(audioAnalysis.scene_analysis) ? audioAnalysis.scene_analysis[index] : null;
      const sceneConcept = analyzedScene
        ? [
            "Fase cerita: " + (analyzedScene.story_phase || "perkembangan") + ".",
            analyzedScene.lyric_excerpt ? "Potongan lirik pada waktu ini: " + analyzedScene.lyric_excerpt : "Bagian ini merupakan jeda instrumental atau lirik tidak terdeteksi.",
            "Emosi lirik: " + (analyzedScene.lyric_emotion || "reflektif") + ".",
            "Karakter musik: tempo " + (analyzedScene.tempo || "tidak diketahui") + ", energi " + (analyzedScene.energy || "sedang") + ", tekstur " + (analyzedScene.texture || "netral") + ".",
            "Arahan visual dari analisis audio: " + (analyzedScene.visual_direction || "")
          ].join(" ")
        : getConceptForScene(index, sceneCount, activeStoryWithCast);
      const storyBeat = buildStoryBeat(index, sceneCount, sceneConcept, fullLyrics);
      const previousLocations = currentScenes.map(item => item.environmentBible).filter(Boolean);
      const previousDirections = currentScenes.map(item => item.sceneDirection);
      // Pindah lokasi mengikuti babak cerita, bukan setiap tiga klip secara acak.
      const locationTransitionFromPrevious = Boolean(previousScene && index > 0 && index % 7 === 0);
      const continuation = previousScene && !locationTransitionFromPrevious
        ? buildContinuationFromPreviousClip(previousScene.clipExplanation, index + 1)
        : null;
      const sceneEnvironment = continuation?.environment
        || buildSceneEnvironment(index, sceneCount, sceneConcept, activeStoryWithCast, activeEnvironment, previousLocations, fullLyrics);
      // Fakta posisi akhir klip sebelumnya tetap dipakai, tetapi tidak boleh menggantikan aksi baru dalam alur cerita.
      const rawSceneDirection = buildSceneDirection(index, sceneCount, sceneConcept, activeStoryWithCast, storyboardRevision + index, previousDirections, sceneEnvironment, fullLyrics);
      const sceneDirection = rawSceneDirection;
      const scene = {
        number: index + 1, totalScenes: sceneCount, conceptCue: sceneConcept, start_seconds: start,
        end_seconds: Math.min(duration, start + 10), seconds, storyBeat,
        sceneDirection, environmentBible: sceneEnvironment, isContinuationFromClip: Boolean(continuation),
        storyCastRule: relationshipBreakup
          ? "PEMERAN HUBUNGAN WAJIB: Pertahankan karakter utama persis sesuai referensi Flow. Tambahkan satu pasangan yang sama dan konsisten sebagai tokoh pendukung berulang di sepanjang cerita (jika tokoh utama perempuan, pasangan pria; jika tokoh utama pria, pasangan wanita). Pertahankan wajah, rambut, usia, dan pakaian pasangan pada setiap kemunculan. Pasangan harus benar-benar berinteraksi dua arah dengan tokoh utama pada adegan hubungan: saling merespons, duduk berhadapan, menyampaikan keputusan melalui gestur, mencoba menggenggam atau menarik tangan, menyerahkan barang, meminta maaf, dan berpisah. Jangan jadikan pasangan sekadar orang buram di latar. Hanya adegan setelah perpisahan yang boleh berfokus pada tokoh utama seorang diri, dan adegan solo itu harus menunjukkan akibat atau keputusan baru. DILARANG mengganti cerita menjadi rangkaian perempuan berjalan, berdiri, tersenyum, atau melihat ponsel sendirian."
          : "",
        locationTransitionFromPrevious, prompt: "", videoPath: "", videoName: "",
        previousPrompt: "", previousSceneDirection: previousScene?.sceneDirection || "",
        previousClipName: previousScene?.videoName || "",
        previousClipPath: previousScene?.clip_storage_path || previousScene?.videoPath || "",
        previousClipExplanation: previousScene?.clipExplanation || ""
      };
      const inferredCharacter = buildAutomaticCharacter(title, activeStoryWithCast, characterRecommendations[0]?.gender || inferSongCharacterGender(title, activeStory));
      scene.prompt = makePrompt(scene, inferredCharacter, visualStyle, activeStoryWithCast, activeEnvironment, renderAspectRatio, currentScenes.length);
      if (!scene.prompt || !scene.prompt.trim()) throw new Error("Prompt adegan " + (index + 1) + " kosong.");
      const next = currentScenes.map((item, itemIndex) => itemIndex === index ? scene : item);
      const batchIssues = validateStoryboardBatch([scene]);
      if (batchIssues.length) throw new Error("Validasi Prompt Adegan " + (index + 1) + " gagal: " + batchIssues.slice(0, 5).join(" "));
      if (!projectId) throw new Error("Simpan Proyek & Musik terlebih dahulu sebelum membuat prompt.");
      const { data: savedPromptRows, error: saveError } = await supabase.from("gv_music_story_projects").update({
        story_concept: activeStory,
        analysis_data: { ...analysisData, visual_style: visualStyle, environment_bible: activeEnvironment, character_recommendations: characterRecommendations, characters_confirmed: true, clip_limit_seconds: 10, visual_aspect_ratio: renderAspectRatio },
        storyboard_data: next, status: "storyboard_ready"
      }).eq("id", projectId).eq("user_id", userId).select("id");
      if (saveError) throw saveError;
      if (!savedPromptRows || savedPromptRows.length === 0) throw new Error("Prompt Adegan " + (index + 1) + " tidak tersimpan ke proyek. Periksa akses data proyek.");
      setEnvironmentBible(activeEnvironment);
      if (!storyConcept.trim() || isGenericAutoStory) setStoryConcept(activeStory);
      setScenes(next);
      setStoryboardRevision(current => current + 1);
      setStoryboardOrigin("generated");
      setPromptAudit(null);
      setNotice("Prompt Adegan " + (index + 1) + " siap. Buat videonya di Google Flow, lalu upload hasilnya agar prompt adegan berikutnya terbuka.");
    } catch (e) {
      setError("Gagal membuat Prompt Adegan " + nextNumber + ": " + (e?.message || String(e)));
      setNotice("");
    } finally {
      setBusy(false);
    }
  }


  async function saveExplanationAndGenerateNext(sceneIndex) {
    const currentScenes = scenes.map((scene, index) => index === sceneIndex
      ? { ...scene, clipExplanation: String(scene.clipExplanation || "").trim(), clipExplanationSaved: true }
      : scene);
    const previousScene = currentScenes[sceneIndex];
    if (!projectId) { setError("Proyek belum tersimpan. Simpan proyek terlebih dahulu."); setNotice(""); return; }
    if (!previousScene || !(previousScene.clip_storage_path || previousScene.videoPath)) {
      setError("Video hasil Flow Adegan " + (sceneIndex + 1) + " belum diunggah."); setNotice(""); return;
    }
    if (!previousScene.clipExplanation) {
      setError("Isi penjelasan hasil video Adegan " + (sceneIndex + 1) + " terlebih dahulu."); setNotice(""); return;
    }
    if (sceneIndex >= sceneCount - 1) {
      setError("Adegan ini adalah adegan terakhir. Tidak ada prompt berikutnya."); setNotice(""); return;
    }
    setBusy(true); setError(""); setNotice("Menyimpan penjelasan Adegan " + (sceneIndex + 1) + "...");
    try {
      const { data: savedRows, error: saveError } = await supabase.from("gv_music_story_projects")
        .update({ storyboard_data: currentScenes, status: "producing" })
        .eq("id", projectId).eq("user_id", userId).select("id");
      if (saveError) throw saveError;
      if (!savedRows || savedRows.length === 0) throw new Error("Penjelasan Adegan " + (sceneIndex + 1) + " tidak berhasil disimpan ke proyek.");
      setScenes(currentScenes);
      const nextScene = currentScenes[sceneIndex + 1];
      if (nextScene && String(nextScene.prompt || "").trim()) {
        setNotice("Penjelasan tersimpan. Adegan " + (sceneIndex + 2) + " dibuka.");
      } else {
        setNotice("Penjelasan tersimpan. Membuat Prompt Adegan " + (sceneIndex + 2) + "...");
        await generateStoryboard(currentScenes, true);
      }
    } catch (e) {
      setError("Gagal menyimpan penjelasan atau membuat prompt berikutnya: " + (e?.message || String(e)));
      setNotice("");
      setBusy(false);
    }
  }

  async function uploadSceneVideo(index, file) {
    if (!projectId) { setError("Simpan proyek terlebih dahulu sebelum mengunggah hasil Flow."); return; }
    if (!scenes[index] || !String(scenes[index].prompt || "").trim()) { setError("Prompt Adegan " + (index + 1) + " belum tersedia. Selesaikan adegan sebelumnya terlebih dahulu."); setNotice(""); return; }
    if (index > 0) {
      const previous = scenes[index - 1];
      if (!previous || !String(previous.prompt || "").trim() || !(previous.clip_storage_path || previous.videoPath) || !String(previous.clipExplanation || "").trim() || previous.clipExplanationSaved !== true) {
        setError("Adegan " + (index + 1) + " masih terkunci. Upload dan simpan penjelasan adegan sebelumnya terlebih dahulu."); setNotice(""); return;
      }
    }
    if (!file) return;
    setBusy(true); setError(""); setNotice("Mengunggah video adegan " + (index + 1) + "...");
    try {
      const path = await uploadFile(file, "flow-clips", projectId);
      const next = scenes.map((scene, i) => i === index ? { ...scene, videoPath: path, clip_storage_path: path, videoName: file.name, clipExplanationSaved: false } : scene);
      setScenes(next);
      const { error: dbError } = await supabase.from("gv_music_story_projects").update({ storyboard_data: next, status: next.length === sceneCount && next.length > 0 && next.every(scene => scene.clip_storage_path || scene.videoPath) ? "approved" : "producing", render_status: "not_started", render_progress: 0, render_error: null, render_output_bucket: null, render_output_path: null }).eq("id", projectId).eq("user_id", userId);
      if (dbError) throw dbError;
      setNotice("Video Adegan " + (index + 1) + " berhasil diunggah ke Google Drive. " + (index + 1 < sceneCount ? "Sekarang isi penjelasan isi video Adegan " + (index + 1) + " terlebih dahulu untuk membuka Prompt Adegan " + (index + 2) + "." : "Semua klip sesuai durasi musik sudah diunggah."));
    } catch (e) { setError("Gagal mengunggah video: " + e.message); }
    finally { setBusy(false); }
  }

  async function deleteProject(item) {
    if (!item?.id || busy) return;
    const confirmed = window.confirm("Hapus data proyek “" + (item.title || "Tanpa judul") + "”? File musik dan klip yang sudah tersimpan di Google Drive tetap aman dan tidak ikut dihapus.");
    if (!confirmed) return;
    setBusy(true); setError(""); setNotice("Menghapus metadata proyek...");
    try {
      const { data: project, error: readError } = await supabase.from("gv_music_story_projects")
        .select("id,render_status").eq("id", item.id).eq("user_id", userId).single();
      if (readError) throw readError;
      if (["queued", "processing"].includes(project.render_status)) {
        throw new Error("Proyek sedang dalam antrean atau proses render. Tunggu sampai render selesai sebelum menghapus.");
      }
      const { error: deleteError } = await supabase.from("gv_music_story_projects")
        .delete().eq("id", item.id).eq("user_id", userId);
      if (deleteError) throw deleteError;
      setSavedProjects(current => current.filter(projectItem => projectItem.id !== item.id));
      if (projectId === item.id) {
        setProjectId(""); setMusicPath(""); setMusic(null); setScenes([]); setLyricsText(""); setLyricsEdited(false); setAnalysisData({});
        setRenderInfo({ status: "not_started", progress: 0, outputUrl: "", error: "" });
      }
      setNotice("Metadata proyek dihapus. File sumber di Google Drive tetap tersimpan.");
    } catch (e) { setError("Gagal menghapus proyek: " + e.message); setNotice(""); }
    finally { setBusy(false); }
  }

  async function loadProject(id) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: dbError } = await supabase.from("gv_music_story_projects").select("*").eq("id", id).eq("user_id", userId).single();
      if (dbError) throw dbError;
      setProjectId(data.id); setTitle(data.title || ""); setDuration(Number(data.duration_seconds || 0)); setStoryConcept(data.story_concept || ""); setAnalysisData(data.analysis_data || {}); setLyricsText(data.lyrics_text || ""); setLyricsEdited(false); 
      setCharacterRecommendations(Array.isArray(data.analysis_data?.character_recommendations) ? data.analysis_data.character_recommendations : (data.lyrics_text?.trim() ? buildCharacterRecommendations(data.title, data.lyrics_text, data.story_concept, data.analysis_data?.audio_analysis) : [])); setCharactersConfirmed(data.analysis_data?.characters_confirmed === true); setMusicPath(data.audio_storage_path || ""); setMusic(null); setTrimSourceFile(null); setTrimmedMusicFile(null); setTrimBuffer(null);
      setEnvironmentBible(data.analysis_data?.environment_bible || "");
      const profile = data.analysis_data?.character || {};
      setCharacter({ name: profile.name || "", age: profile.age || "", gender: profile.gender || "Pria", face: profile.face || "", hair: profile.hair || "", skin: profile.skin || "", body: profile.body || "", outfit: profile.outfit || "", notes: profile.notes || "", portraitPrompt: profile.portraitPrompt || "", bodyPrompt: profile.bodyPrompt || "" });
      setVisualStyle(data.analysis_data?.visual_style || "cinematic realistis");
      setScenes(createSceneSlots(Number(data.duration_seconds || 0), (Array.isArray(data.storyboard_data) ? data.storyboard_data : []).map(scene => ({ ...scene, conceptCue: scene.conceptCue || "", prompt: (renderAspectRatio === "9:16" ? removeLyricsFromPrompt(scene.prompt).replace(/RASIO ASPEK:\s*16:9\s*\(horizontal\)\.?/i, "RASIO ASPEK: 9:16 (vertikal).") : removeLyricsFromPrompt(scene.prompt)), videoPath: scene.videoPath || scene.clip_storage_path || "", clipExplanation: scene.clipExplanation || "" }))));
      setStoryboardRevision(0);
      setStoryboardOrigin("saved");
      setPromptAudit(null);
      setRenderInfo({ status: data.render_status || "not_started", progress: Number(data.render_progress || 0), outputUrl: "", error: data.render_error || "" });
      setNotice("Proyek dimuat. Untuk melanjutkan unggah video, pilih adegan yang masih kosong.");
    } catch (e) { setError("Gagal memuat proyek: " + e.message); }
    finally { setBusy(false); }
  }

  useEffect(() => { if (initialProjectId) loadProject(initialProjectId); }, [initialProjectId]);

  useEffect(() => {
    const status = analysisData?.audio_analysis?.status;
    if (!projectId || !["queued", "processing"].includes(status)) return;
    let active = true;
    const poll = async () => {
      const { data, error: pollError } = await supabase.from("gv_music_story_projects")
        .select("analysis_data,story_concept,lyrics_text").eq("id", projectId).eq("user_id", userId).maybeSingle();
      if (!active || pollError || !data) return;
      const nextAnalysis = data.analysis_data || {};
      setAnalysisData(nextAnalysis);
      if (!lyricsEdited) setLyricsText(data.lyrics_text || "");
      if (data.story_concept) setStoryConcept(data.story_concept);
      if (nextAnalysis.audio_analysis?.status === "completed") {
        const currentLyrics = data.lyrics_text || "";
        if ((currentLyrics.trim() || nextAnalysis.audio_analysis?.theme) && !Array.isArray(nextAnalysis.character_recommendations)) {
          const recommendedCast = buildCharacterRecommendations(title, currentLyrics, data.story_concept || "", nextAnalysis.audio_analysis);
          const analysisWithCast = { ...nextAnalysis, character_recommendations: recommendedCast, characters_confirmed: false };
          const { error: castSaveError } = await supabase.from("gv_music_story_projects").update({ analysis_data: analysisWithCast, updated_at: new Date().toISOString() }).eq("id", projectId).eq("user_id", userId);
          if (!castSaveError) {
            setAnalysisData(analysisWithCast);
            setCharacterRecommendations(recommendedCast);
            setCharactersConfirmed(false);
          }
        }
        setVisualStyle(nextAnalysis.visual_style || "hybrid cinematic");
        setNotice("Analisis lagu selesai. Storyboard sekarang dapat dibuat berdasarkan lirik, musik, dan emosi.");
        setError("");
      } else if (nextAnalysis.audio_analysis?.status === "failed") {
        setError("Analisis lagu gagal: " + (nextAnalysis.audio_analysis.error || "Periksa log GitHub Actions."));
        setNotice("");
      }
    };
    const timer = window.setInterval(poll, 5000);
    poll();
    return () => { active = false; window.clearInterval(timer); };
  }, [projectId, userId, analysisData?.audio_analysis?.status, lyricsEdited]);

  async function refreshRenderStatus() {
    if (!projectId) return;
    const { data, error: statusError } = await supabase.from("gv_music_story_projects")
      .select("render_status,render_progress,render_output_bucket,render_output_path,render_error")
      .eq("id", projectId).eq("user_id", userId).single();
    if (statusError) { setError("Gagal membaca status render: " + statusError.message); return; }
    let outputUrl = "";
    if (data.render_output_bucket === "google-drive" && data.render_output_path) {
      outputUrl = data.render_output_path;
    } else if (data.render_output_bucket && data.render_output_path) {
      const { data: signed, error: signedError } = await supabase.storage.from(data.render_output_bucket)
        .createSignedUrl(data.render_output_path, 3600);
      if (!signedError) outputUrl = signed.signedUrl;
    }
    setRenderInfo({ status: data.render_status || "not_started", progress: Number(data.render_progress || 0), outputUrl, error: data.render_error || "" });
  }

  async function useCharacterFromProject(sourceProjectId) {
    if (!sourceProjectId) return;
    setBusy(true); setError(""); setNotice("Memuat karakter dari proyek sebelumnya...");
    try {
      const { data, error: loadError } = await supabase.from("gv_music_story_projects")
        .select("analysis_data").eq("id", sourceProjectId).eq("user_id", userId).single();
      if (loadError) throw loadError;
      const profile = data?.analysis_data?.character || {};
      setCharacter({
        name: profile.name || "", age: profile.age || "", gender: profile.gender || "Pria",
        face: profile.face || "", hair: profile.hair || "", skin: profile.skin || "",
        body: profile.body || "", outfit: profile.outfit || "", notes: profile.notes || "",
        portraitPrompt: profile.portraitPrompt || "", bodyPrompt: profile.bodyPrompt || ""
      });
      setNotice("Profil karakter dari proyek sebelumnya berhasil digunakan. Prompt adegan perlu dibuat ulang agar identitasnya ikut masuk.");
    } catch (e) { setError("Gagal memuat karakter: " + e.message); }
    finally { setBusy(false); }
  }

  async function requestRender(testMode = false) {
    const uploadedCount = scenes.filter(scene => Boolean(scene.clip_storage_path || scene.videoPath)).length;
    if (!projectId || (testMode ? uploadedCount === 0 : !readyToRender)) return;
    setBusy(true); setError(""); setNotice(testMode ? "Mengirim klip yang tersedia ke antrean tes render..." : "Mengirim proyek ke antrean render...");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("dispatch-music-story-render", { body: { project_id: projectId, test_mode: testMode } });
      if (invokeError) throw invokeError;
      if (!data?.success) throw new Error(data?.error || "Permintaan render tidak berhasil.");
      setRenderInfo(current => ({ ...current, status: "queued", progress: 0, error: "", outputUrl: "" }));
      setNotice(testMode ? "Tes render klip yang sudah diunggah berhasil masuk antrean. Progres akan diperbarui otomatis setiap beberapa detik." : "Render berhasil masuk antrean. Progres akan diperbarui otomatis setiap beberapa detik.");
    } catch (e) {
      setError("Gagal memulai render: " + e.message);
      await refreshRenderStatus();
    } finally { setBusy(false); }
  }

  const profileSummary = useMemo(() => [character.name, character.gender, character.age, character.portraitPrompt || character.face, character.bodyPrompt || character.outfit].filter(Boolean).join(" • "), [character]);
  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "11px 12px", border: "1px solid var(--border)", borderRadius: 9, background: "#ffffff", color: "#111111", WebkitTextFillColor: "#111111", marginTop: 6 };
  const panelStyle = { border: "1px solid var(--border)", borderRadius: 14, padding: 18, background: "var(--card, rgba(255,255,255,.025))" };
  const buttonStyle = { border: 0, borderRadius: 9, padding: "11px 15px", cursor: "pointer", fontWeight: 700, background: "#176b52", color: "#fff" };

  return <section className="content" style={{ maxWidth: 1180 }}>
    <div className="eyebrow">FLOW VIDEO • STORYBOARD • KARAKTER KONSISTEN</div>
    <h1>{renderAspectRatio === "9:16" ? "Buat Short" : "Buat Video"}</h1>
    <p className="login-intro">{hideMusicPicker ? "Potongan musik sudah dipilih otomatis. Konsep visual awal juga disiapkan dari nama file musik; simpan proyek, periksa konsep, lalu buat prompt adegan Flow 9:16." : "Unggah musik, susun konsep visual, buat prompt adegan maksimal 10 detik untuk Flow, lalu unggah hasil klip untuk disusun."}</p>
    {hideMusicPicker && <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 14, marginTop: 14, background: "rgba(22,163,74,.06)" }}><strong>Langkah berikutnya — Produksi Short</strong><ol style={{ margin: "8px 0 0", paddingLeft: 22, lineHeight: 1.7 }}><li>Judul proyek dan konsep visual awal terisi otomatis dari nama file musik.</li><li>Tekan <b>Simpan Proyek & Musik</b> agar file aman tersimpan.</li><li>Periksa atau edit konsep cerita visual.</li><li>Tekan <b>Buat Prompt Adegan 1</b>, lalu ikuti petunjuk upload klip dan penjelasan untuk adegan berikutnya.</li></ol></div>}

    {savedProjects.some(item => ["queued", "processing"].includes(item.render_status)) && <div style={{ ...panelStyle, marginTop: 18, borderColor: "#7f56d9" }}>
      <div className="card-kicker">RENDER BERJALAN</div>
      <h3 style={{ marginTop: 4 }}>Video sedang diproses</h3>
      <p style={{ fontSize: 13, opacity: .75, marginTop: 4 }}>Status render tetap tersimpan meskipun Mas keluar dari halaman ini. Buka proyek untuk melihat detail dan progres terbaru.</p>
      <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
        {savedProjects.filter(item => ["queued", "processing"].includes(item.render_status)).map(item => <div key={item.id} style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <strong>{item.title || "Proyek tanpa judul"}</strong>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#7f56d9" }}>{item.render_status === "queued" ? "MENUNGGU" : "SEDANG RENDER"}</span>
          </div>
          <p style={{ fontSize: 13, margin: "7px 0" }}>Progres: <b>{Number(item.render_progress || 0)}%</b></p>
          <div style={{ width: "100%", height: 9, overflow: "hidden", borderRadius: 999, background: "rgba(148,163,184,.22)" }}>
            <div style={{ width: Math.max(0, Math.min(100, Number(item.render_progress || 0))) + "%", height: "100%", borderRadius: 999, background: "#7f56d9" }} />
          </div>
          <button type="button" onClick={() => loadProject(item.id)} disabled={busy} style={{ ...buttonStyle, marginTop: 10, background: "#344054" }}>Buka Proyek & Pantau Render</button>
        </div>)}
      </div>
    </div>}

    {savedProjects.length > 0 && <div style={{ ...panelStyle, marginTop: 18 }}>
      <strong>Proyek tersimpan</strong>
      <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
        {savedProjects.map(item => <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: 9, border: "1px solid var(--border)", borderRadius: 10 }}>
          <button type="button" onClick={() => loadProject(item.id)} disabled={busy} style={{ ...buttonStyle, background: "#344054", textAlign: "left", flex: "1 1 220px" }}>{item.title} · {clock(Number(item.duration_seconds || 0))}</button>
          <button type="button" onClick={() => deleteProject(item)} disabled={busy} style={{ ...buttonStyle, background: "#b42318", padding: "9px 12px", opacity: busy ? .55 : 1 }}>Hapus</button>
        </div>)}
      </div>
      <p style={{ fontSize: 12, opacity: .7, marginTop: 8 }}>Hapus akan menghilangkan data proyek, musik, klip Flow, dan file render terkait. Tindakan ini tidak bisa dibatalkan.</p>
    </div>}

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(290px,1fr))", gap: 16, marginTop: 18 }}>
      <div style={panelStyle}>
        <div className="card-kicker">01 / MUSIK</div><h3>{hideMusicPicker ? "File musik terpilih" : "Upload file musik"}</h3>
        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul proyek video" style={inputStyle}/>
        {!hideMusicPicker && <input type="file" accept={ACCEPT_AUDIO} onChange={e => { chooseMusic(e.target.files?.[0]); e.target.value = ""; }} style={inputStyle}/>}
        {trimSourceFile && <div style={{ marginTop: 10 }}><strong>{trimSourceFile.name}</strong><p style={{ fontSize: 12, opacity: .7 }}>File musik asli · {trimBuffer ? clock(trimBuffer.duration) : clock(duration)}</p>{musicPreviewUrl && <audio key={musicPreviewUrl} controls preload="metadata" src={musicPreviewUrl} style={{ display: "block", width: "100%", marginTop: 8 }}>Browser tidak mendukung pemutar audio.</audio>}</div>}
        {trimmedMusicFile && <div style={{ marginTop: 14, padding: 14, border: "1px solid #16803d", borderRadius: 10 }}><strong style={{ color: "#16803d" }}>✓ Potongan lagu siap</strong><p style={{ margin: "6px 0 10px", fontSize: 13 }}>{trimmedMusicFile.name} · {clock(duration)}</p>{trimPreviewUrl && <audio key={trimPreviewUrl} controls preload="metadata" src={trimPreviewUrl} style={{ display: "block", width: "100%" }}>Browser tidak mendukung pemutar audio.</audio>}<p style={{ fontSize: 12, opacity: .72, margin: "8px 0 0" }}>File WAV ini yang akan disimpan dan digunakan dalam pembuatan video.</p></div>}
        {!trimSourceFile && !music && musicPath && <p style={{ fontSize: 12, color: "#16803d", marginTop: 8 }}>Musik proyek sudah tersimpan di Google Drive.</p>}
        {duration > 0 && <div style={{ marginTop: 12, padding: 12, borderRadius: 9, background: "rgba(22,163,74,.09)" }}><strong>Durasi lagu terpilih: {clock(duration)} ({duration.toFixed(1)} detik)</strong><div style={{ fontSize: 13, marginTop: 4 }}>Kebutuhan klip Flow: <b>{sceneCount} klip</b> · Maksimal 10 detik per klip.</div></div>}
        {!hideMusicPicker && trimBuffer && <div style={{ marginTop: 14, padding: 14, border: "1px solid var(--border)", borderRadius: 10 }}>
          <div className="card-kicker">02 / POTONG LAGU</div><h3 style={{ margin: "5px 0" }}>Pilih bagian lagu untuk video</h3>
          <p style={{ fontSize: 13, opacity: .75 }}>Dengarkan lagu, tentukan waktu mulai dan selesai, lalu terapkan potongan. Hanya bagian terpilih yang akan disimpan ke proyek.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginTop: 12 }}>
            <label>Waktu Mulai (MM:SS)<input type="text" inputMode="text" value={trimStartText} onChange={e => setTrimStartText(e.target.value)} onBlur={() => { const v=parseClock(trimStartText); if(v!==null){const n=Math.min(v,Math.max(0,trimBuffer.duration-1));invalidateSongTrim();setTrimStart(n);if(n>=trimEnd){const end=Math.min(trimBuffer.duration,n+1);setTrimEnd(end);setTrimEndText(clock(end));}setTrimStartText(clock(n));}else setTrimStartText(clock(trimStart)); }} style={inputStyle}/></label>
            <label>Waktu Selesai (MM:SS)<input type="text" inputMode="text" value={trimEndText} onChange={e => setTrimEndText(e.target.value)} onBlur={() => { const v=parseClock(trimEndText); if(v!==null){const n=Math.max(trimStart+1,Math.min(v,trimBuffer.duration));invalidateSongTrim();setTrimEnd(n);setTrimEndText(clock(n));}else setTrimEndText(clock(trimEnd)); }} style={inputStyle}/></label>
          </div>
          <label style={{ display: "block", marginTop: 12 }}>Geser titik mulai: {clock(trimStart)}<input aria-label="Geser titik mulai lagu" type="range" min="0" max={Math.max(0,trimBuffer.duration-1)} step="0.1" value={Math.min(trimStart,Math.max(0,trimBuffer.duration-1))} onChange={e=>{const n=Number(e.target.value);invalidateSongTrim();setTrimStart(n);setTrimStartText(clock(n));if(n>=trimEnd){const end=Math.min(trimBuffer.duration,n+1);setTrimEnd(end);setTrimEndText(clock(end));}}} style={{ width:"100%" }}/></label>
          <label style={{ display: "block", marginTop: 10 }}>Geser titik selesai: {clock(trimEnd)}<input aria-label="Geser titik selesai lagu" type="range" min={Math.min(trimBuffer.duration,trimStart+1)} max={trimBuffer.duration} step="0.1" value={trimEnd} onChange={e=>{const n=Number(e.target.value);invalidateSongTrim();setTrimEnd(n);setTrimEndText(clock(n));}} style={{ width:"100%" }}/></label>
          <p style={{ fontSize: 12, opacity: .7 }}>Durasi potongan: <strong>{Math.max(0,trimEnd-trimStart).toFixed(1)} detik</strong>. Gunakan pemutar audio di atas untuk mendengarkan lagu sebelum memotong.</p>
          <button type="button" onClick={event => { event.preventDefault(); event.stopPropagation(); applySongTrim(); }} disabled={busy || trimBusy || !trimSourceFile || !trimBuffer} style={{ ...buttonStyle, marginTop: 4, opacity: busy || trimBusy || !trimSourceFile || !trimBuffer ? .6 : 1 }}>{trimBusy ? "Memproses Potongan..." : "Gunakan Potongan Lagu"}</button>
        </div>}
        <button type="button" onClick={createProject} disabled={!music || busy} style={{ ...buttonStyle, marginTop: 12, opacity: !music || busy ? .55 : 1 }}>{busy ? "Menyimpan..." : projectId ? "Simpan Perubahan Proyek" : "Simpan Proyek & Musik"}</button>
        <p style={{ fontSize: 12, opacity: .7, marginTop: 12 }}>Karakter mengikuti isi lagu dan konsep cerita. Gunakan gambar karakter milik Mas sebagai referensi identitas di Google Flow.</p>
      </div>
    </div>

    <div style={{ ...panelStyle, marginTop: 16 }}>
      <div className="card-kicker">03 / ANALISIS LAGU</div>
      <h3>Analisis lirik, musik, dan emosi</h3>
      <p style={{ fontSize: 13, opacity: .75, margin: "0 0 10px" }}>GitHub Worker membaca lirik dari audio dengan Whisper dan mengukur tempo serta dinamika musik dengan librosa. Tidak memakai Gemini atau API AI berbayar.</p>
      <button type="button" onClick={requestSongAnalysis} disabled={!projectId || analysisBusy || ["queued", "processing"].includes(analysisData?.audio_analysis?.status)} style={{ ...buttonStyle, opacity: !projectId || analysisBusy || ["queued", "processing"].includes(analysisData?.audio_analysis?.status) ? .55 : 1 }}>
        {analysisBusy || ["queued", "processing"].includes(analysisData?.audio_analysis?.status) ? "Analisis Sedang Berjalan..." : analysisData?.audio_analysis?.status === "completed" ? "Analisis Ulang Lagu" : "Analisis Lagu"}
      </button>
      {!projectId && <p style={{ fontSize: 12, opacity: .7, margin: "8px 0 0" }}>Simpan proyek dan musik terlebih dahulu.</p>}
      {analysisData?.audio_analysis?.status && <div style={{ marginTop: 10, fontSize: 13 }}>
        <strong>Status: {analysisData.audio_analysis.status === "completed" ? "Selesai" : analysisData.audio_analysis.status === "failed" ? "Gagal" : analysisData.audio_analysis.status === "queued" ? "Dalam antrean" : "Memproses"}</strong>
        {analysisData.audio_analysis.status === "completed" && <div style={{ marginTop: 6 }}>
          <div>Bahasa: <b>{analysisData.audio_analysis.language || "tidak terdeteksi"}</b></div>
          <div>Tempo: <b>{analysisData.audio_analysis.tempo_bpm || 0} BPM</b></div>
          <div>Tema lirik: <b>{analysisData.audio_analysis.theme || "reflektif"}</b></div>
          <div>Bagian analisis: <b>{analysisData.audio_analysis.scene_analysis?.length || 0}</b></div>
          <p style={{ opacity: .72, fontSize: 11, marginTop: 6 }}>{analysisData.audio_analysis.limitations || "Hasil analisis otomatis."}</p>
        </div>}
        {analysisData.audio_analysis.status === "failed" && <p style={{ color: "#b42318", marginTop: 5 }}>{analysisData.audio_analysis.error || "Transkripsi otomatis gagal. Masukkan lirik secara manual di bawah."}</p>}
      </div>}
      <div style={{ marginTop: 14 }}>
        <label htmlFor="gv-song-lyrics" style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Lirik lagu · periksa atau tempel manual</label>
        <textarea id="gv-song-lyrics" rows={8} value={lyricsText} onChange={e => { setLyricsText(e.target.value); setLyricsEdited(true); setAnalysisData(current => ({ ...current, lyrics_confirmed: false })); }} placeholder={"Lirik otomatis akan muncul di sini setelah analisis selesai.\n\nJika tidak terbaca, tempelkan lirik lagu secara manual."} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.55 }} />
        <p style={{ fontSize: 11, opacity: .72, marginTop: 5 }}>Periksa ejaan dan urutan lirik. Jika Mas mengubah hasil otomatis atau memasukkan lirik sendiri, GV akan memakai teks ini sebagai sumber utama. Untuk lirik manual, pembagian waktu per baris adalah perkiraan merata sepanjang durasi lagu.</p>
        <button type="button" onClick={confirmLyricsAndPrepareStory} disabled={!projectId || !lyricsText.trim() || lyricsSaving || analysisBusy || ["queued", "processing"].includes(analysisData?.audio_analysis?.status)} style={{ ...buttonStyle, marginTop: 8, opacity: !projectId || !lyricsText.trim() || lyricsSaving || analysisBusy || ["queued", "processing"].includes(analysisData?.audio_analysis?.status) ? .55 : 1 }}>
          {lyricsSaving ? "Menyimpan Lirik..." : analysisData?.lyrics_confirmed ? "Simpan & Konfirmasi Perubahan Lirik" : "Konfirmasi Lirik & Siapkan Drama"}
        </button>
        {analysisData?.lyrics_confirmed && <p style={{ color: "#16803d", fontSize: 12, marginTop: 6 }}>✓ Lirik sudah dikonfirmasi untuk proyek ini.</p>}
      </div>
    </div>

    <div style={{ ...panelStyle, marginTop: 16 }}>
      <div className="card-kicker">04 / REKOMENDASI KARAKTER</div>
      <h3>Siapkan pemeran cerita</h3>
      <p style={{ fontSize: 13, opacity: .75 }}>Rekomendasi jumlah karakter, gender, dan peran akan muncul otomatis setelah analisis lagu selesai dan lirik tersedia. Mas dapat mengubahnya sebelum prompt adegan dibuat.</p>
      <button type="button" onClick={() => { setCharacterRecommendations(buildCharacterRecommendations(title, lyricsText, storyConcept || buildAutomaticStory(title, lyricsText))); setCharactersConfirmed(false); setNotice("Rekomendasi karakter diperbarui. Periksa lalu konfirmasi."); setError(""); }} disabled={!analysisData?.lyrics_confirmed || !lyricsText.trim()} style={{ ...buttonStyle, opacity: !analysisData?.lyrics_confirmed || !lyricsText.trim() ? .5 : 1 }}>Analisis & Rekomendasikan Karakter</button>
      {characterRecommendations.length > 0 && <div style={{ marginTop: 12 }}>
        <strong>Total karakter: {characterRecommendations.length}</strong>
        {characterRecommendations.map((item, index) => <div key={item.id || index} style={{ borderTop: "1px solid var(--border)", paddingTop: 10, marginTop: 10 }}>
          <strong>Karakter {index + 1}</strong>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 150px) 1fr", gap: 8, marginTop: 7 }}>
            <select aria-label={"Gender karakter " + (index + 1)} value={item.gender} onChange={e => { setCharacterRecommendations(current => current.map((row, i) => i === index ? { ...row, gender: e.target.value } : row)); setCharactersConfirmed(false); }} style={inputStyle}><option>Pria</option><option>Wanita</option></select>
            <input aria-label={"Peran karakter " + (index + 1)} value={item.role} onChange={e => { setCharacterRecommendations(current => current.map((row, i) => i === index ? { ...row, role: e.target.value } : row)); setCharactersConfirmed(false); }} style={inputStyle}/>
          </div>
          <button type="button" style={{ ...buttonStyle, marginTop: 7, background: "#667085" }} onClick={() => { setCharacterRecommendations(current => current.filter((_, i) => i !== index)); setCharactersConfirmed(false); }}>Hapus karakter</button>
        </div>)}
        <button type="button" style={{ ...buttonStyle, marginTop: 10, background: "#475467" }} onClick={() => { setCharacterRecommendations(current => [...current, { id: "extra-" + Date.now(), gender: "Wanita", role: "Karakter pendukung — tuliskan keterlibatan dalam cerita." }]); setCharactersConfirmed(false); }}>+ Tambah karakter</button>
        <button type="button" style={{ ...buttonStyle, marginTop: 10, marginLeft: 8, background: charactersConfirmed ? "#16803d" : "#7f56d9" }} disabled={!characterRecommendations.length || characterRecommendations.some(item => !item.role.trim())} onClick={async () => { const nextAnalysis = { ...analysisData, character_recommendations: characterRecommendations, characters_confirmed: true }; const { error: saveError } = await supabase.from("gv_music_story_projects").update({ analysis_data: nextAnalysis, updated_at: new Date().toISOString() }).eq("id", projectId).eq("user_id", userId); if (saveError) { setError("Gagal menyimpan rekomendasi karakter: " + saveError.message); return; } setAnalysisData(nextAnalysis); setCharactersConfirmed(true); setNotice("Rekomendasi " + characterRecommendations.length + " karakter berhasil dikonfirmasi dan disimpan."); setError(""); }}>Konfirmasi & Simpan Karakter</button>
        {charactersConfirmed && <p style={{ color: "#16803d", fontSize: 12 }}>✓ Pemeran sudah dikonfirmasi dan akan menjadi acuan prompt adegan.</p>}
      </div>}
    </div>

    <div style={{ ...panelStyle, marginTop: 16 }}>
      <div className="card-kicker">04 / PROMPT ADEGAN GOOGLE FLOW</div>
      <h3>Siapkan video latar</h3>
      <p style={{ fontSize: 13, opacity: .75, margin: "0 0 10px" }}>Setelah analisis lagu selesai, GV menyusun cerita visual dan prompt berdasarkan potongan lirik, emosi, tempo, dan dinamika musik. Identitas karakter mengikuti gambar referensi yang Mas gunakan langsung di Google Flow.</p>
      <p style={{ fontSize: 12, opacity: .72, margin: "0 0 12px" }}>Setelah analisis lagu dan rekomendasi karakter dikonfirmasi, buat Prompt Adegan 1. Buat klip 10 detik di Google Flow (Omni 1.2 Flash, {renderAspectRatio === "9:16" ? "9:16" : "16:9"}, 360p), lalu unggah hasilnya. Prompt adegan berikutnya terbuka bertahap setelah klip sebelumnya diunggah dan penjelasan hasilnya diisi.</p>
      <button type="button" onClick={generateStoryboard} disabled={!readyToPlan || !projectId || analysisData?.audio_analysis?.status !== "completed" || analysisData?.lyrics_confirmed !== true || !charactersConfirmed || busy || scenes.length > 0 && scenes.every(scene => String(scene.prompt || "").trim()) || (scenes.findIndex(scene => !String(scene.prompt || "").trim()) > 0 && (!(scenes[scenes.findIndex(scene => !String(scene.prompt || "").trim()) - 1].clip_storage_path || scenes[scenes.findIndex(scene => !String(scene.prompt || "").trim()) - 1].videoPath) || !String(scenes[scenes.findIndex(scene => !String(scene.prompt || "").trim()) - 1].clipExplanation || "").trim()))} style={{ ...buttonStyle, marginTop: 2, opacity: !readyToPlan || !projectId || analysisData?.lyrics_confirmed !== true || busy ? .55 : 1 }}>{busy ? "Membuat Prompt..." : scenes.length > 0 && scenes.every(scene => String(scene.prompt || "").trim()) ? "Semua Prompt Selesai" : scenes.findIndex(scene => !String(scene.prompt || "").trim()) === 0 ? "Buat Prompt Adegan 1" : "Buat Prompt Adegan " + (scenes.findIndex(scene => !String(scene.prompt || "").trim()) + 1)}</button>
      {!charactersConfirmed && <p style={{ fontSize: 12, color: "#b54708", margin: "8px 0 0" }}>Konfirmasi rekomendasi karakter terlebih dahulu untuk membuka pembuatan prompt.</p>}
      {!projectId && <p style={{ fontSize: 12, opacity: .7, margin: "8px 0 0" }}>Simpan Proyek & Musik terlebih dahulu untuk membuka pembuatan prompt.</p>}
    </div>

    {scenes.length > 0 && <div style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><div><div className="card-kicker">05 / STORYBOARD FLOW</div><h2>Daftar adegan ({sceneCount})</h2></div><span className="setup-tag">{scenes.filter(s => s.videoPath || s.clip_storage_path).length}/{sceneCount} klip terunggah</span></div>
      <div style={{ ...panelStyle, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div><strong>Pemeriksaan Semua Prompt</strong><p style={{ fontSize: 12, opacity: .72, margin: "5px 0 0" }}>Memeriksa kelengkapan format, identitas karakter, aturan objek, relevansi foto, dan pengulangan aksi secara otomatis di browser.</p></div>
          <button type="button" style={buttonStyle} onClick={() => { setPromptAudit(auditAllScenePrompts(scenes, renderAspectRatio)); setNotice("Pemeriksaan seluruh prompt selesai."); }}>Periksa Semua Prompt</button>
        </div>
        {promptAudit && <div style={{ marginTop: 12 }}>
          <p style={{ fontSize: 13, fontWeight: 700 }}>{promptAudit.filter(x => x.status === "ok").length} lolos · {promptAudit.filter(x => x.status === "warning").length} perlu ditinjau · {promptAudit.filter(x => x.status === "error").length} bermasalah dari {promptAudit.length} prompt.</p>
          {promptAudit.map(item => <div key={item.number} style={{ padding: "9px 0", borderTop: "1px solid var(--border)", fontSize: 13 }}>
            <strong>Adegan {String(item.number).padStart(2, "0")} · {item.status === "ok" ? "Lolos pemeriksaan dasar" : item.status === "error" ? "Perlu diperbaiki" : "Perlu ditinjau"}</strong>
            {item.checks.map((check, i) => <div key={i} style={{ marginTop: 4, color: check.level === "error" ? "#d92d20" : check.level === "warning" ? "#b54708" : "#16803d" }}>{check.level === "ok" ? "✓" : "•"} {check.message}</div>)}
          </div>)}
          <p style={{ fontSize: 11, opacity: .68, marginTop: 8 }}>Catatan: ini pemeriksaan otomatis berbasis aturan, bukan penilaian AI terhadap kualitas cerita atau hasil visual Flow. Prompt yang ditandai tetap bisa Mas edit secara manual.</p>
        </div>}
      </div>
      {scenes.filter((scene,index) => index < 4 || (index === 4 ? Boolean(scenes[3]?.prompt?.trim()) && Boolean(scenes[3]?.clip_storage_path || scenes[3]?.videoPath) && scenes[3]?.clipExplanationSaved === true : scenes.slice(3,index).every(previous => Boolean(String(previous.prompt || "").trim()) && Boolean(previous.clip_storage_path || previous.videoPath) && previous.clipExplanationSaved === true))).map(scene => { const index = scene.number - 1; return <article key={scene.number} style={{ ...panelStyle, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><strong>ADEGAN {String(scene.number).padStart(2,"0")}</strong><span>{clock(scene.start_seconds)} – {clock(scene.end_seconds)} · {scene.seconds} detik</span></div>
        <textarea rows={7} value={scene.prompt} disabled={!String(scene.prompt || "").trim()} placeholder="Prompt adegan ini akan tersedia setelah video dan penjelasan adegan sebelumnya tersimpan." onChange={e => { setPromptAudit(null); setScenes(current => current.map((s,i) => i === index ? { ...s, prompt: e.target.value } : s)); }} style={{ ...inputStyle, fontFamily: "inherit", lineHeight: 1.5, opacity: !String(scene.prompt || "").trim() ? .6 : 1 }}/>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 9 }}>
          <button type="button" style={buttonStyle} onClick={() => navigator.clipboard?.writeText(scene.prompt).then(() => setNotice("Prompt adegan " + scene.number + " disalin."))}>Salin Prompt Flow</button>
          <button type="button" disabled={!String(scene.prompt || "").trim() || (index > 0 && (!(scenes[index - 1]?.clip_storage_path || scenes[index - 1]?.videoPath) || !String(scenes[index - 1]?.clipExplanation || "").trim() || scenes[index - 1]?.clipExplanationSaved !== true)) || busy} style={{ ...buttonStyle, background: "#475467", opacity: !String(scene.prompt || "").trim() || (index > 0 && (!(scenes[index - 1]?.clip_storage_path || scenes[index - 1]?.videoPath) || !String(scenes[index - 1]?.clipExplanation || "").trim() || scenes[index - 1]?.clipExplanationSaved !== true)) ? .45 : 1 }} onClick={() => { const previous = index > 0 ? scenes[index - 1] : null; if (index > 0 && (!previous || !(previous.clip_storage_path || previous.videoPath) || !String(previous.clipExplanation || "").trim() || previous.clipExplanationSaved !== true)) { setError("Prompt hanya dapat dibuat ulang setelah video dan penjelasan adegan sebelumnya tersimpan."); setNotice(""); return; } setPromptAudit(null); setScenes(current => current.map((s,i) => { if (i !== index) return s; const promptRevision = (s.promptRevision || 0) + 1; const continuation = previous ? buildContinuationFromPreviousClip(previous.clipExplanation, i + 1) : null; const updated = { ...s, previousPrompt: s.prompt, promptRevision, previousClipExplanation: previous?.clipExplanation || "", environmentBible: continuation?.environment || s.environmentBible, sceneDirection: continuation?.direction || buildSceneDirection(i, current.length, s.conceptCue || getConceptForScene(i, current.length, storyConcept), storyConcept, promptRevision, current.slice(0, i).map(item => item.sceneDirection), s.environmentBible), isContinuationFromClip: Boolean(continuation) }; return { ...updated, prompt: makePrompt(updated, character, visualStyle, storyConcept, environmentBible, renderAspectRatio, current.length) }; })); }}>Buat Ulang Prompt</button>
          {scene.previousPrompt && <button type="button" style={{ ...buttonStyle, background: "#667085" }} onClick={() => { setPromptAudit(null); setScenes(current => current.map((s,i) => i === index ? { ...s, prompt: s.previousPrompt, previousPrompt: s.prompt } : s)); }}>Pulihkan Prompt Sebelumnya</button>}
          <label title={!projectId ? "Simpan Proyek & Musik terlebih dahulu." : "Pilih video hasil Flow"} style={{ ...buttonStyle, position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", background: scene.videoPath ? "#16803d" : "#344054", opacity: busy || !projectId || !String(scene.prompt || "").trim() ? .45 : 1, cursor: busy || !projectId || !String(scene.prompt || "").trim() ? "not-allowed" : "pointer", overflow: "hidden" }}>{scene.videoPath ? "Ganti Video Flow" : "Upload Hasil Flow"}<input ref={el => { flowInputRefs.current[index] = el; }} type="file" accept={ACCEPT_VIDEO} disabled={busy || !projectId || !String(scene.prompt || "").trim()} onChange={e => { const file = e.target.files?.[0]; if (file) uploadSceneVideo(index, file); e.target.value = ""; }} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: busy || !projectId || !String(scene.prompt || "").trim() ? "not-allowed" : "pointer" }} /></label>
        </div>
        {(scene.videoName || scene.clip_storage_path || scene.videoPath) && <p style={{ fontSize: 12, color: "#16803d", marginTop: 8 }}>✓ {scene.videoName || "Video berhasil diunggah"}</p>}{scene.number < sceneCount && Boolean(String(scene.prompt || "").trim()) && (scene.number === scenes.filter(item => String(item.prompt || "").trim()).slice(-1)[0]?.number || (Boolean(scene.clip_storage_path || scene.videoPath) && scene.clipExplanationSaved !== true)) && <div style={{ marginTop: 12 }}><label style={{ display: "block", fontSize: 13, fontWeight: 700 }}>Penjelasan isi video Adegan {scene.number}</label><div style={{ padding: 12, marginTop: 7, border: "1px solid var(--border)", borderRadius: 9, background: "rgba(148,163,184,.08)", fontSize: 12, lineHeight: 1.6 }}><strong>Gunakan format yang sama untuk setiap klip, tetapi tulis isi yang benar-benar berbeda sesuai video yang baru diunggah.</strong><div style={{ marginTop: 5 }}>• Latar & Suasana: lokasi, waktu, pencahayaan, cuaca, dan suasana yang terlihat.<br/>• Penampilan Subjek: jumlah karakter, pakaian, ciri penampilan, dan posisi mereka.<br/>• Gerakan & Kejadian: urutan aksi, ekspresi, interaksi, dan gerakan kamera.<br/>• Kondisi Akhir Adegan: posisi terakhir karakter dan keadaan lokasi pada akhir klip.<br/>• Audio (opsional): suara yang terdengar. Bagian audio tidak menjadi acuan visual prompt berikutnya.</div><div style={{ marginTop: 5, opacity: .8 }}>Jangan menyalin penjelasan klip sebelumnya. Jelaskan adegan ini berdasarkan apa yang benar-benar terlihat.</div></div><textarea value={scene.clipExplanation || ""} onChange={e => { const value = e.target.value; setScenes(current => current.map((item,i) => i === index ? { ...item, clipExplanation: value, clipExplanationSaved: false } : item)); }} rows={8} placeholder={"Latar & Suasana: ...\nPenampilan Subjek: ...\nGerakan & Kejadian: ...\nKondisi Akhir Adegan: ...\nAudio (opsional): ..."} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}/>{scene.number < sceneCount && (scene.clip_storage_path || scene.videoPath) && String(scene.clipExplanation || "").trim() && <button type="button" onClick={() => saveExplanationAndGenerateNext(index)} disabled={busy || !projectId} style={{ ...buttonStyle, marginTop: 9, opacity: busy || !projectId ? .55 : 1 }}>{busy ? "Membuat Prompt..." : "Simpan Penjelasan & Buat Prompt Adegan " + (scene.number + 1)}</button>}<p style={{ fontSize: 11, opacity: .7, marginTop: 5 }}>{scene.number < sceneCount ? "Isi penjelasan sesuai isi klip ini. Setelah disimpan, sistem memakai kondisi akhir klip ini untuk menyusun adegan berikutnya dengan aksi dan isi yang baru." : "Ini adegan terakhir. Tidak ada prompt adegan berikutnya."}</p></div>}
      </article>; })}
      <div style={{ ...panelStyle, marginTop: 14 }}>
        <h3>Status kelengkapan</h3><p>{scenes.filter(s => s.videoPath || s.clip_storage_path).length} dari {sceneCount} klip sesuai durasi musik sudah tersedia.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => requestRender(true)} style={{ ...buttonStyle, background: "#7f56d9", opacity: projectId && scenes.some(scene => scene.clip_storage_path || scene.videoPath) && !busy ? 1 : .5 }}>Tes Render ({scenes.filter(scene => scene.clip_storage_path || scene.videoPath).length} klip)</button>
          <button type="button" onClick={() => requestRender(false)} style={{ ...buttonStyle, opacity: readyToRender && !busy && projectId ? 1 : .5 }}>{busy ? "Mengirim..." : "Render Video Final"}</button>
        </div>
        <p style={{ fontSize: 13, marginTop: 12 }}>Status render: <b>{renderInfo.status}</b> · Progres: <b>{renderInfo.progress}%</b></p>
        <div role="progressbar" aria-label="Progres render video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, Number(renderInfo.progress) || 0))} style={{ width: "100%", height: 14, marginTop: 8, overflow: "hidden", borderRadius: 999, background: "rgba(148,163,184,.22)", border: "1px solid var(--border)" }}>
          <div style={{ width: Math.max(0, Math.min(100, Number(renderInfo.progress) || 0)) + "%", height: "100%", borderRadius: 999, background: renderInfo.status === "failed" ? "#d92d20" : renderInfo.status === "completed" ? "#16a34a" : "#7f56d9", transition: "width .35s ease" }} />
        </div>
        <p style={{ fontSize: 11, opacity: .7, marginTop: 5 }}>{renderInfo.status === "queued" ? "Menunggu giliran render... Status diperiksa otomatis." : renderInfo.status === "processing" ? "Video sedang diproses... Progres diperbarui otomatis setiap 4 detik." : renderInfo.status === "completed" ? "Render selesai." : renderInfo.status === "failed" ? "Render gagal. Periksa pesan kesalahan." : "Progres akan muncul setelah render dimulai."}</p>
        {renderInfo.error && <p role="alert" style={{ color: "#d92d20", fontSize: 13 }}>{renderInfo.error}</p>}
        {renderInfo.outputUrl && <p style={{ marginTop: 8 }}><a href={renderInfo.outputUrl} target="_blank" rel="noreferrer">Buka / unduh hasil video (tautan berlaku 1 jam)</a></p>}
        <p style={{ fontSize: 12, opacity: .7, marginTop: 8 }}>Tes render hanya memakai klip Flow yang sudah tersedia dan memotong musik pada durasi gabungan klip tersebut. Render final tetap membutuhkan seluruh klip Flow sesuai durasi musik.</p>
      </div>
    </div>}

    {(notice || error) && <div role={error ? "alert" : "status"} style={{ ...panelStyle, marginTop: 14, borderColor: error ? "#d92d20" : "#16803d" }}>{error || notice}</div>}
  </section>;
}