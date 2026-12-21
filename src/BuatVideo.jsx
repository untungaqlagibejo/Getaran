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

function buildAutomaticStory(title) {
  const text = String(title || "").toLowerCase();
  const themes = [
    { test: /perpisah|berpisah|kehilangan|ditinggal|mantan|tak bersama|berakhir/, name: "perpisahan dan kehilangan", start: "Kisah dibuka dengan kenangan kebersamaan yang masih terasa dekat.", middle: "Tokoh utama menghadapi kenyataan bahwa hubungan telah berubah dan harus menjalani hari tanpa orang yang dicintai.", end: "Cerita bergerak menuju penerimaan, melepaskan masa lalu, dan melanjutkan hidup." },
    { test: /rindu|merindu|menunggu|jarak|kembali|pulang/, name: "kerinduan dan penantian", start: "Kisah dimulai dengan tokoh utama yang teringat seseorang dari kejauhan.", middle: "Kerinduan tumbuh melalui tempat, benda, dan momen yang mengingatkan pada orang tersebut.", end: "Cerita ditutup dengan harapan untuk bertemu kembali atau ketegaran menerima jarak." },
    { test: /cinta|sayang|kasih|kekasih|bersama|bahagia|janji/, name: "cinta dan kebersamaan", start: "Kisah dibuka dengan pertemuan atau momen sederhana yang mendekatkan dua tokoh.", middle: "Kebersamaan berkembang melalui perhatian kecil dan momen hangat dalam hubungan.", end: "Cerita mencapai puncak pada komitmen untuk menjaga cinta dan kenangan bersama." },
    { test: /luka|kecewa|bohong|palsu|khianat|air mata|terluka/, name: "luka dan pengkhianatan", start: "Kisah dimulai dari hubungan yang tampak dekat, tetapi menyimpan kegelisahan.", middle: "Petunjuk kekecewaan terungkap dan tokoh utama bergulat dengan rasa sakit serta kepercayaan yang runtuh.", end: "Cerita berakhir dengan keputusan untuk menghargai diri sendiri dan bangkit dari luka." },
    { test: /mimpi|harapan|berjuang|perjuang|jatuh|bangkit|usaha|masa depan/, name: "perjuangan dan harapan", start: "Kisah dibuka dengan tokoh utama yang memiliki tujuan dan harapan.", middle: "Rintangan datang, tokoh utama mengalami keraguan tetapi terus berusaha.", end: "Cerita ditutup dengan langkah maju, keberanian, dan harapan terhadap masa depan." }
  ];
  const theme = themes.find(item => item.test.test(text)) || {
    name: "perjalanan emosional kehidupan",
    start: "Kisah dibuka dengan suasana yang memperkenalkan tokoh utama dan keadaan hidupnya.",
    middle: "Peristiwa dan kenangan berkembang mengikuti tema judul lagu, memperlihatkan perubahan perasaan tokoh utama.",
    end: "Cerita ditutup dengan kesimpulan emosional yang selaras dengan tema lagu."
  };
  const song = String(title || "").trim();
  return (song ? 'Video musik "' + song + '" mengangkat tema ' + theme.name + ". " : "Video musik mengangkat tema " + theme.name + ". ") +
    theme.start + " " + theme.middle + " " + theme.end +
    " Gunakan alur sinematik yang runtut: pembukaan, perkembangan konflik atau emosi, puncak perasaan, lalu penutup. Jaga kesinambungan lokasi, waktu, properti, dan karakter antar-klip.";
}


function buildAutomaticEnvironment(title, storyConcept) {
  const text = (String(title || "") + " " + String(storyConcept || "")).toLowerCase();
  const environments = [
    {
      test: /mimpi|harapan|berjuang|perjuang|jatuh|bangkit|usaha|masa depan|berhasil|sukses/,
      value: "LOKASI UTAMA: plaza pejalan kaki di kawasan kota yang tenang. TATA LETAK TETAP: jalur pedestrian membentang dari depan ke belakang; deretan pohon peneduh berada di sisi kiri; bangku besi berada di bawah pohon besar pertama; lampu jalan hitam berada di sisi kanan; gedung-gedung kota terlihat jauh di belakang. PENANDA WAJIB: jalur pedestrian, pohon besar di kiri, bangku besi, lampu jalan, dan gedung jauh harus tetap berada pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: pagi cerah setelah matahari terbit."
    },
    {
      test: /rindu|merindu|menunggu|menanti|jarak|kembali|pulang|teringat|kenangan/,
      value: "LOKASI UTAMA: peron stasiun kereta kecil di Jawa pada sore hari. TATA LETAK TETAP: rel berada di sisi kanan; bangku besi berada di sisi kiri; tiang jam terlihat di tengah belakang; kanopi stasiun membentang di atas peron; lampu peron berjajar dengan jarak teratur. PENANDA WAJIB: rel, bangku, jam, kanopi, dan lampu harus tetap berada pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: sore mendung terang, cahaya alami lembut."
    },
    {
      test: /perpisah|berpisah|kehilangan|ditinggal|mantan|tak bersama|berakhir|patah hati|air mata|menangis/,
      value: "LOKASI UTAMA: promenade tepi pantai di pesisir Jawa saat senja. TATA LETAK TETAP: laut berada di latar belakang; jalur batu membentang di depan; satu bangku kayu berada di kiri; satu lampu jalan berada di kanan; garis pantai terlihat jauh di belakang. PENANDA WAJIB: laut, jalur batu, bangku kayu, lampu jalan, dan garis pantai tetap pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: senja berawan tipis dengan cahaya redup."
    },
    {
      test: /luka|kecewa|bohong|palsu|khianat|pengkhianat|terluka/,
      value: "LOKASI UTAMA: jalan kecil kawasan kota tua setelah hujan. TATA LETAK TETAP: deretan bangunan lama berada di latar belakang; trotoar batu membentang di depan; satu halte kecil berada di kiri; satu lampu jalan berada di kanan; permukaan jalan tampak basah. PENANDA WAJIB: bangunan lama, trotoar, halte, lampu jalan, dan jalan basah tetap pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: malam awal setelah hujan ringan, pantulan cahaya lampu alami."
    },
    {
      test: /cinta|sayang|kasih|kekasih|bersama|bahagia|janji|romantis|pelukan/,
      value: "LOKASI UTAMA: halaman taman rumah tradisional Jawa yang asri. TATA LETAK TETAP: rumah joglo berada di latar belakang; pohon berbunga berada di kiri; bangku kayu berada di bawah pohon; jalan batu membentang di tengah menuju teras; lampu taman kecil berada di kanan. PENANDA WAJIB: rumah joglo, pohon berbunga, bangku, jalan batu, dan lampu taman tetap pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: sore cerah dengan cahaya keemasan hangat."
    },
    {
      test: /perjalanan|pergi|berangkat|jalan|petualang|merantau/,
      value: "LOKASI UTAMA: terminal bus antarkota kecil di Jawa. TATA LETAK TETAP: area keberangkatan membentang di depan; satu bangku panjang berada di kiri; bus-bus terparkir jauh di kanan; papan jadwal tanpa tulisan terbaca berada di belakang; atap terminal menaungi seluruh area. PENANDA WAJIB: bangku, bus, papan jadwal, atap, dan jalur keberangkatan tetap pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: pagi hari dengan cahaya alami."
    }
  ];
  const match = environments.find(item => item.test.test(text));
  return match ? match.value : "LOKASI UTAMA: jalan pedestrian di kawasan kota lama Indonesia pada pagi hari. TATA LETAK TETAP: deretan bangunan berarsitektur kolonial berada di latar belakang; trotoar batu membentang dari depan ke belakang; satu pohon peneduh besar berada di kiri; bangku besi berada di bawah pohon; lampu jalan klasik berada di kanan. PENANDA WAJIB: bangunan kota lama, trotoar batu, pohon besar, bangku besi, dan lampu jalan tetap berada pada posisi relatif yang sama di semua klip. WAKTU DAN CUACA: pagi cerah dengan cahaya lembut.";
}

function getLyricsForScene(index, count, lyricsText) {
  const lines = String(lyricsText || "").split(/\\r?\\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) return "";
  const start = Math.floor(index * lines.length / Math.max(1, count));
  const end = Math.max(start + 1, Math.floor((index + 1) * lines.length / Math.max(1, count)));
  return lines.slice(start, end).join(" ").toLowerCase();
}

function buildSceneEnvironment(index, count, lyricsText, storyConcept, baseEnvironment) {
  const lyric = getLyricsForScene(index, count, lyricsText);
  const text = (lyric + " " + String(storyConcept || "")).toLowerCase();
  const places = [
    { test: /kamar|ranjang|tidur|bantal|selimut|rumah|pulang|pintu|jendela/, name: "interior rumah sederhana yang hangat", time: "cahaya pagi atau sore yang lembut", detail: "ruang keluarga dan jendela rumah dengan tata ruang realistis" },
    { test: /pantai|laut|ombak|pasir|pesisir|perahu/, name: "pantai terbuka di pesisir Jawa", time: "senja dengan cahaya keemasan dan angin laut", detail: "garis ombak, pasir, dan cakrawala laut" },
    { test: /stasiun|kereta|rel|peron|tiket/, name: "peron stasiun kereta di Jawa", time: "sore mendung dengan cahaya alami", detail: "rel, bangku peron, dan kanopi stasiun" },
    { test: /hujan|gerimis|payung|basah|mendung/, name: "jalan kota setelah hujan", time: "sore atau malam dengan pantulan cahaya di jalan basah", detail: "trotoar basah, genangan kecil, dan bangunan kota" },
    { test: /jalan|melangkah|pergi|berjalan|perjalanan|kendara|motor|mobil/, name: "jalan pedestrian kawasan kota Indonesia", time: "pagi hari dengan cahaya alami", detail: "trotoar, pepohonan, dan bangunan di sepanjang jalan" },
    { test: /sawah|desa|kampung|ladang|petani|padi/, name: "jalan kecil di pedesaan Jawa dekat persawahan", time: "pagi cerah dengan kabut tipis", detail: "hamparan sawah, pematang, dan rumah desa" },
    { test: /gunung|bukit|lembah|kabut|pendaki/, name: "jalur perbukitan dengan pemandangan alam", time: "pagi berkabut dengan cahaya lembut", detail: "lereng hijau, pepohonan, dan cakrawala pegunungan" },
    { test: /sungai|jembatan|air mengalir|tepi air/, name: "jembatan kecil di tepi sungai", time: "sore teduh", detail: "aliran sungai, pagar jembatan, dan pepohonan tepi air" },
    { test: /kafe|cafe|kopi|meja|kursi|minum/, name: "kafe kecil bernuansa hangat", time: "sore menjelang malam", detail: "meja kayu, jendela besar, dan pencahayaan hangat" },
    { test: /kantor|kerja|pekerjaan|sekolah|kelas|belajar/, name: "lingkungan aktivitas sehari-hari di kawasan kota", time: "siang hari dengan cahaya natural", detail: "ruang aktivitas sederhana dan area luar gedung" },
    { test: /taman|bunga|pohon|bangku|daun/, name: "taman kota yang rindang", time: "sore dengan cahaya matahari menembus pepohonan", detail: "jalur taman, pepohonan, dan bangku taman" }
  ];
  const match = places.find(place => place.test.test(text));
  const fallbackOptions = [
    { name: "interior rumah sederhana", time: "pagi dengan cahaya lembut", detail: "ruang keluarga dan jendela rumah" },
    { name: "jalan pedestrian kawasan kota", time: "siang dengan cahaya alami", detail: "trotoar dan deretan bangunan kota" },
    { name: "kafe kecil dengan jendela menghadap jalan", time: "sore menjelang malam", detail: "meja kayu dan jendela besar" },
    { name: "taman kota yang rindang", time: "senja dengan cahaya keemasan", detail: "jalur taman dan pepohonan" },
    { name: "halte atau area keberangkatan transportasi umum", time: "sore mendung terang", detail: "bangku tunggu dan area kendaraan di kejauhan" }
  ];
  const fallback = fallbackOptions[Math.min(fallbackOptions.length - 1, Math.floor(index * fallbackOptions.length / Math.max(1, count)))];
  const chosen = match || fallback;
  const continuity = String(baseEnvironment || "").trim();
  return "LOKASI ADEGAN " + (index + 1) + ": " + chosen.name + ". WAKTU/CUACA: " + chosen.time + ". CIRI VISUAL: " + chosen.detail + ". " +
    (lyric ? "PETUNJUK LIRIK ADEGAN: " + lyric + ". " : "") +
    (continuity ? "PANDUAN TAMBAHAN PENGGUNA: " + continuity + ". Gunakan hanya sebagai panduan kesinambungan, bukan perintah untuk memaksa semua adegan berada di satu tempat." : "Pilih detail lokasi yang paling sesuai dengan potongan lirik dan perkembangan cerita.");
}

function inferSongCharacterGender(title, storyConcept, lyricsText) {
  const text = (String(title || "") + " " + String(storyConcept || "") + " " + String(lyricsText || "")).toLowerCase();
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
const UNIVERSAL_PROMPT_RULE = "ATURAN UNIVERSAL ORIENTASI OBJEK: Untuk setiap adegan dan semua jenis prompt visual, arahkan setiap objek/properti secara alami kepada karakter yang sedang melihat atau menggunakannya, bukan kepada kamera atau penonton. Foto yang dipegang harus menghadap karakter; kamera boleh melihat sisi belakang atau samping foto. Layar laptop, ponsel, tablet, dan monitor harus menghadap karakter yang mengoperasikannya; kamera mengamati dari sudut samping atau belakang bahu, bukan dengan memutar layar ke kamera. Buku, surat, cermin, kamera, alat kerja, kemudi, gagang pintu, serta benda lainnya harus memiliki sisi aktif, halaman, layar, tombol, pegangan, dan posisi yang benar terhadap karakter. Jaga anatomi, posisi tangan, arah pandang, perspektif, dan hubungan fisik tetap masuk akal. Jangan membalik atau memutar objek secara tidak wajar demi memperlihatkan isi atau bagian depannya kepada kamera. Kamera adalah pengamat, bukan alasan untuk mengubah cara karakter menggunakan benda.";

function buildSceneDirection(index, count, lyricText, storyConcept, variation = 0) {
  const directions = [
    "Establishing shot lokasi cerita. Karakter berjalan perlahan memasuki ruang, memperlihatkan suasana dan tujuan adegan.",
    "Medium shot karakter berhenti sejenak, mengamati lingkungan sekitar dengan ekspresi yang sesuai lirik.",
    "Side tracking shot karakter berjalan menyusuri lokasi; gerakan tubuh natural, tanpa membawa atau memegang benda yang tidak disebutkan.",
    "Karakter duduk sendiri dan menunduk sejenak, lalu menarik napas dalam. Fokus pada bahasa tubuh, bukan properti.",
    "Close-up ekspresi wajah saat karakter mengingat sesuatu; tangan tetap rileks dan tidak memegang foto atau benda.",
    "Over-shoulder shot karakter memandang keluar jendela, dengan latar lingkungan terlihat alami.",
    "Karakter melakukan aktivitas sederhana yang sesuai lokasi, misalnya merapikan meja atau membuka tirai; jangan menambahkan properti simbolis tanpa alasan cerita.",
    "Wide shot karakter berada di ruang terbuka, berjalan melewati area dan berhenti untuk mengamati pemandangan.",
    "Karakter menyentuh permukaan lingkungan seperti pagar atau dinding sambil berjalan, bukan memegang foto.",
    "Medium close-up karakter menoleh perlahan ke arah sumber suara atau cahaya di dalam adegan.",
    "Karakter berdiri di dekat kursi kosong atau ruang yang menyiratkan ketidakhadiran seseorang; jangan menambahkan foto.",
    "Tracking shot dari belakang saat karakter melangkah menjauh menyusuri jalan atau koridor.",
    "Karakter duduk di tepi tempat tidur atau bangku, menatap ke bawah lalu mengangkat pandangan dengan emosi tertahan.",
    "Detail shot tangan karakter melakukan gerakan alami pada lingkungan, misalnya menggenggam ujung pakaian atau menyentuh pagar; tanpa properti tambahan.",
    "Karakter berjalan melewati tempat yang memiliki makna dalam cerita, memperlihatkan perubahan ekspresi secara bertahap.",
    "Wide shot memperlihatkan karakter berhenti di bawah cahaya alami, dengan komposisi ruang yang berbeda dari adegan sebelumnya.",
    "Karakter membuka pintu atau melangkah ke area lain secara wajar, sebagai perpindahan cerita yang halus.",
    "Side profile karakter memandang kejauhan; kamera bergerak perlahan untuk menangkap ekspresi dan suasana.",
    "Karakter melakukan tindakan kecil yang menunjukkan keputusan baru, seperti berdiri dari duduk lalu mulai berjalan.",
    "Karakter berjalan dengan langkah lebih mantap melewati lokasi, menunjukkan perubahan emosi dibanding bagian awal.",
    "Close-up wajah karakter yang mulai tenang; tidak ada gestur memegang benda kecuali diminta lirik.",
    "Karakter berhenti, memejamkan mata sebentar, lalu membuka mata dan menghela napas secara natural.",
    "Wide shot karakter melanjutkan perjalanan menuju area yang lebih terang atau terbuka, memberi kesan resolusi cerita.",
    "Final shot karakter menjauh atau berdiri tenang dalam komposisi penutup; akhiri dengan visual yang terasa tuntas."
  ];
  const lyric = String(lyricText || "").toLowerCase();
  const explicitlyRequestsPhoto = /foto|fotografi|gambar|potret|album foto/.test(lyric);
  const directionIndex = ((index + variation) % directions.length + directions.length) % directions.length;
  const direction = directions[directionIndex] || directions[directions.length - 1];
  const propRule = explicitlyRequestsPhoto
    ? "Foto hanya boleh muncul bila memang relevan dengan lirik adegan ini; jika muncul, sisi bergambar wajib menghadap karakter yang melihatnya."
    : "JANGAN tampilkan foto, album, bingkai foto, atau karakter memegang foto. Jangan menjadikan foto sebagai properti default. Gunakan aksi tubuh dan lingkungan sebagai penceritaan.";
  return "VARIASI AKSI ADEGAN " + (index + 1) + " DARI " + count + ": " + direction + " " + propRule +
    " Aksi, komposisi kamera, dan aktivitas harus berbeda dari adegan sebelumnya; jangan mengulang pose atau properti yang sama.";
}

function auditAllScenePrompts(scenes) {
  const prompts = Array.isArray(scenes) ? scenes : [];
  const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const directions = prompts.map(scene => normalize(scene.sceneDirection || ""));
  return prompts.map((scene, index) => {
    const prompt = String(scene.prompt || "");
    const lower = prompt.toLowerCase();
    const lyric = String(scene.lyric || "").toLowerCase();
    const checks = [];
    const add = (level, message) => checks.push({ level, message });
    if (!prompt.trim()) add("error", "Prompt masih kosong.");
    if (!/BUAT SATU KLIP VIDEO/i.test(prompt)) add("warning", "Instruksi pembuatan klip tidak ditemukan.");
    if (!/RASIO ASPEK:\s*16:9/i.test(prompt)) add("warning", "Rasio 16:9 belum tercantum.");
    if (!/RESOLUSI:\s*360p/i.test(prompt)) add("warning", "Resolusi 360p belum tercantum.");
    if (!/Omni 1\.2 Flash/i.test(prompt)) add("warning", "Model Omni 1.2 Flash belum tercantum.");
    if (!/PROMPT POTRET:/i.test(prompt) || !/PROMPT BADAN:/i.test(prompt)) add("warning", "Identitas Potret dan Badan belum lengkap.");
    if (!/ATURAN UNIVERSAL ORIENTASI OBJEK/i.test(prompt)) add("warning", "Aturan orientasi objek universal belum masuk.");
    if (!/AKSI VISUAL KHUSUS ADEGAN:/i.test(prompt)) add("warning", "Aksi khusus adegan belum tercantum.");
    if (/menghadap kamera|menatap langsung ke kamera|berpose ke arah kamera/i.test(lower)) add("warning", "Ada instruksi yang mungkin membuat karakter menghadap kamera.");
    const mentionsPhoto = /foto|fotografi|gambar|potret|album foto/.test(lyric);
    const photoAllowed = /foto hanya boleh muncul/i.test(lower);
    if (!mentionsPhoto && photoAllowed) add("warning", "Prompt mengizinkan foto, padahal potongan lirik adegan ini tidak menyebut foto.");
    if (!mentionsPhoto && /memegang foto|memegang sebuah foto|album foto|bingkai foto/i.test(lower) && !/JANGAN tampilkan foto/i.test(prompt)) add("warning", "Ada properti foto yang berpotensi tidak relevan dengan lirik adegan.");
    if (directions[index] && directions.slice(0, index).includes(directions[index])) add("warning", "Arah aksi adegan sama dengan adegan sebelumnya/yang lebih awal.");
    if (checks.length === 0) add("ok", "Pemeriksaan dasar lolos.");
    return { number: scene.number || index + 1, checks, status: checks.some(x => x.level === "error") ? "error" : checks.some(x => x.level === "warning") ? "warning" : "ok" };
  });
}

function removeLyricsFromPrompt(prompt) {
  return String(prompt || "").replace(
    /LIRIK LAGU \/ SUMBER CERITA:[\s\S]*?(?=\n\nIDENTITAS LINGKUNGAN VISUAL \(KUNCI WAJIB\):)/i,
    "LIRIK LAGU: tidak disertakan dalam prompt visual. Gunakan konsep dan arahan adegan sebagai panduan."
  );
}

function makePrompt(scene, character, visualStyle, lyricText, storyConcept, environmentBible) {
  const portraitIdentity = [character.face, character.hair, character.skin].filter(Boolean).join(". ") || "Gunakan wajah, rambut, usia, dan warna kulit persis dari gambar referensi potret yang dilampirkan pengguna.";
  const bodyIdentity = [character.body, character.outfit].filter(Boolean).join(". ") || "Gunakan bentuk tubuh, proporsi, dan penampilan pakaian persis dari gambar referensi badan yang dilampirkan pengguna.";
  const identity = "TOKOH CERITA BERDASARKAN LAGU: " + (character.gender === "Pasangan" ? "tampilkan sepasang tokoh pria dan wanita sebagai pasangan bila sesuai alur cerita." : character.gender === "Wanita" ? "tokoh utama adalah seorang wanita dewasa." : "tokoh utama adalah seorang pria dewasa.") + " Jumlah dan peran tokoh mengikuti peristiwa cerita; jangan menambahkan pemeran tanpa alasan. WAJIB gunakan gambar referensi karakter yang dilampirkan pengguna di Google Flow sebagai satu-satunya sumber identitas visual. Jangan mengganti atau menciptakan identitas wajah baru; pertahankan karakter referensi yang sama di semua klip.\\nPROMPT POTRET: " + portraitIdentity + "\\nPROMPT BADAN: " + bodyIdentity;
  return "BUAT SATU KLIP VIDEO " + scene.seconds + " DETIK.\n" +
    "RASIO ASPEK: 16:9 (horizontal).\n" +
    "RESOLUSI: 360p.\n" +
    "MODEL VIDEO: Omni 1.2 Flash (model default).\n" +
    "GAYA VISUAL: " + (visualStyle || "cinematic realistis") + ".\n\n" +
    "KONSEP CERITA UTAMA: " + (storyConcept || "Buat alur visual yang berkembang dari tema judul lagu.") + "\n\n" +
    "KONTEKS CERITA / MAKNA ADEGAN: " + (storyConcept || "Bangun visual yang sesuai dengan tema judul lagu dan kesinambungan cerita.") + "\n\n" +
    "LOKASI DAN SUASANA KHUSUS ADEGAN INI: " + (scene.environmentBible || environmentBible || "Tentukan lokasi dari potongan lirik dan peristiwa adegan ini.") + "\n\n" +
    "ATURAN LOKASI: lokasi boleh dan harus berubah ketika lirik, peristiwa, atau perkembangan cerita membutuhkan tempat berbeda. Jangan mengunci seluruh klip pada satu lokasi. Jaga kesinambungan hanya untuk adegan yang memang berlangsung di tempat dan waktu yang sama; perpindahan lokasi harus terasa wajar dan sesuai alur. Jangan membuat perpindahan acak tanpa alasan cerita.\n\n" +
    identity + "\n\n" +
    "ARAH ALUR ADEGAN: " + (scene.storyBeat || "Lanjutkan alur cerita secara runtut dari klip sebelumnya.") + "\n\n" +
    "AKSI VISUAL KHUSUS ADEGAN: " + (scene.sceneDirection || buildSceneDirection(scene.number - 1, scene.totalScenes || 1, "", storyConcept)) + "\n\n" +
    UNIVERSAL_PROMPT_RULE + "\n\n" +
    "ATURAN UTAMA VIDEO LATAR GETARAN VIRTUAL: BUAT VIDEO CERITA NARATIF YANG MEMVISUALKAN ISI, MAKNA, DAN PERISTIWA DALAM LIRIK. KARAKTER ADALAH PEMERAN DALAM CERITA, BUKAN PENYANYI. DILARANG menampilkan karakter sedang menyanyikan lagu, menggerakkan bibir mengikuti musik/lirik (lip-sync), memegang mikrofon, tampil di panggung, konser, karaoke, atau studio rekaman. Jangan membuat adegan performa musik. Jika ada karakter, tampilkan mereka sedang mengalami dan melakukan tindakan nyata sesuai konsep cerita: berinteraksi, berjalan, bekerja, bertemu, berpisah, menunggu, mengingat, atau aktivitas lain yang relevan dengan cerita. Jika adegan lebih kuat tanpa manusia, tampilkan lokasi, suasana, dan objek yang bermakna. Musik hanya menjadi audio latar; visual harus menceritakan lagu, bukan memperlihatkan orang menyanyikannya.\n\n" +
    "ARAHAN PERILAKU KARAKTER: karakter berinteraksi secara natural dengan benda dan lingkungan dalam cerita, tidak berpose untuk kamera. Arah pandangan mengikuti aktivitas yang sedang dilakukan.\n\n" +
    "ADEGAN: gambarkan konsep cerita secara visual, emosional, dan natural. Tampilkan satu aksi cerita utama yang sederhana dan dapat selesai dalam " + scene.seconds + " detik. Gerakan tubuh dan ekspresi realistis, kamera bergerak halus, pencahayaan sinematik. Jangan mengganti aksi cerita dengan adegan bernyanyi atau performa musik.\n\n" +
    "KONTINUITAS: pertahankan identitas karakter, gaya visual, dan kesinambungan alur dari klip sebelumnya. Lokasi, waktu, dan suasana boleh berubah mengikuti lirik dan perkembangan cerita; buat transisi yang masuk akal, bukan perpindahan mendadak tanpa sebab. Jangan menambahkan teks, subtitle, logo, watermark, atau karakter baru yang tidak diperlukan. Satu adegan kontinu, tanpa montage.";
}

export default function BuatVideo({ userId }) {
  const [title, setTitle] = useState("");
  const [music, setMusic] = useState(null);
  const [duration, setDuration] = useState(0);

  const [storyConcept, setStoryConcept] = useState("");
  const [environmentBible, setEnvironmentBible] = useState("");
  const [visualStyle, setVisualStyle] = useState("cinematic realistis");
  const [lyricsText, setLyricsText] = useState("");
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

  const sceneCount = duration > 0 ? Math.ceil(duration / 10) : 0;
  const readyToPlan = Boolean((music || musicPath) && duration > 0);
  const readyToRender = scenes.length > 0 && scenes.every(scene => Boolean(scene.clip_storage_path || scene.videoPath));

  async function chooseMusic(file) {
    setMusic(file || null); setDuration(0); setScenes([]); setProjectId(""); setMusicPath(""); setEnvironmentBible(""); setStoryConcept("");
    setStoryboardRevision(0); setStoryboardOrigin(""); setPromptAudit(null);
    setRenderInfo({ status: "not_started", progress: 0, outputUrl: "", error: "" }); setError(""); setNotice("");
    if (!file) return;
    try {
      const seconds = await readAudioDuration(file);
      setDuration(seconds);
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      setError("Durasi musik gagal dibaca: " + e.message);
    }
  }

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
        duration_seconds: duration, lyrics_text: lyricsText.trim(), story_concept: storyConcept.trim() || "Video musik 16:9 dengan klip Flow maksimal 10 detik.",
        analysis_data: { visual_style: visualStyle, environment_bible: environmentBible, clip_limit_seconds: 10 },
        storyboard_data: scenes, status: scenes.length && scenes.every(scene => Boolean(scene.clip_storage_path || scene.videoPath)) ? "approved" : scenes.length ? "storyboard_ready" : "uploaded"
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

  function generateStoryConcept() {
    const generated = buildAutomaticStory(title);
    setStoryConcept(generated);
    setNotice("Konsep cerita otomatis dibuat dari judul lagu. Lokasi tiap adegan akan ditentukan lagi dari potongan liriknya.");
    setError("");
  }

  async function generateStoryboard() {
    if (!readyToPlan || busy) return;
    const activeStory = storyConcept.trim() || buildAutomaticStory(title);
    const activeEnvironment = environmentBible.trim() || buildAutomaticEnvironment(title, activeStory);
    setEnvironmentBible(activeEnvironment);
    const count = Math.ceil(duration / 10);
    const revision = scenes.length ? storyboardRevision + 1 : 0;
    const next = Array.from({ length: count }, (_, index) => {
      const start = index * 10;
      const seconds = Math.min(10, Math.max(0.001, duration - start));
      const progress = count <= 1 ? 1 : index / (count - 1);
      const storyBeat = progress < 0.2 ? "PEMBUKAAN: perkenalkan suasana, lokasi, dan keadaan tokoh secara jelas." : progress < 0.75 ? "PERKEMBANGAN: lanjutkan peristiwa dan emosi dari adegan sebelumnya; tunjukkan perubahan secara bertahap." : "PENUTUP: arahkan cerita menuju puncak emosi dan akhir yang terasa tuntas.";
      const sceneLyrics = getLyricsForScene(index, count, lyricsText);\n      const sceneEnvironment = buildSceneEnvironment(index, count, lyricsText, activeStory, activeEnvironment);\n      const sceneDirection = buildSceneDirection(index, count, sceneLyrics, activeStory, revision);
      const previous = scenes[index];
      const scene = {
        number: index + 1, totalScenes: count, start_seconds: start,
        end_seconds: Math.min(duration, start + 10), seconds, storyBeat,
        sceneDirection, environmentBible: sceneEnvironment, prompt: "", videoPath: "", videoName: "",
        previousPrompt: previous?.prompt || previous?.previousPrompt || "",
        previousSceneDirection: previous?.sceneDirection || ""
      };
      const inferredCharacter = buildAutomaticCharacter(title, activeStory, inferSongCharacterGender(title, activeStory, lyricsText));
      scene.prompt = makePrompt(scene, inferredCharacter, visualStyle, lyricsText, activeStory, activeEnvironment);

      return scene;
    });
    setBusy(true); setError(""); setNotice("Membuat variasi storyboard baru...");
    try {
      if (projectId) {
        const profile = null;
        const { error: saveError } = await supabase.from("gv_music_story_projects").update({
          lyrics_text: lyricsText.trim(), story_concept: activeStory,
          analysis_data: { visual_style: visualStyle, environment_bible: activeEnvironment, clip_limit_seconds: 10 },
          storyboard_data: next, status: "storyboard_ready"
        }).eq("id", projectId).eq("user_id", userId);
        if (saveError) throw saveError;
      }
      if (!storyConcept.trim()) setStoryConcept(activeStory);
      setScenes(next);
      setStoryboardRevision(revision);
      setStoryboardOrigin("generated");
      setPromptAudit(null);
      setNotice("Storyboard baru berhasil dibuat: " + count + " adegan. Variasi aksi diperbarui; prompt sebelumnya tetap disimpan pada setiap adegan.");
    } catch (e) {
      setError("Storyboard baru gagal disimpan. Prompt lama tetap dipertahankan: " + e.message);
      setNotice("");
    } finally {
      setBusy(false);
    }
  }

  async function uploadSceneVideo(index, file) {
    if (!projectId) { setError("Simpan proyek terlebih dahulu sebelum mengunggah hasil Flow."); return; }
    if (!file) return;
    setBusy(true); setError(""); setNotice("Mengunggah video adegan " + (index + 1) + "...");
    try {
      const path = await uploadFile(file, "flow-clips", projectId);
      const next = scenes.map((scene, i) => i === index ? { ...scene, videoPath: path, clip_storage_path: path, videoName: file.name } : scene);
      setScenes(next);
      const { error: dbError } = await supabase.from("gv_music_story_projects").update({ storyboard_data: next, status: next.every(scene => scene.clip_storage_path || scene.videoPath) ? "approved" : "producing", render_status: "not_started", render_progress: 0, render_error: null, render_output_bucket: null, render_output_path: null }).eq("id", projectId).eq("user_id", userId);
      if (dbError) throw dbError;
      setNotice("Video adegan " + (index + 1) + " berhasil diunggah.");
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
        setProjectId(""); setMusicPath(""); setMusic(null); setScenes([]);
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
      setProjectId(data.id); setTitle(data.title || ""); setDuration(Number(data.duration_seconds || 0)); setStoryConcept(data.story_concept || ""); setLyricsText(data.lyrics_text || ""); 
      setMusicPath(data.audio_storage_path || ""); setMusic(null);
      setEnvironmentBible(data.analysis_data?.environment_bible || data.storyboard_data?.[0]?.environmentBible || "");
      const profile = data.analysis_data?.character || {};
      setCharacter({ name: profile.name || "", age: profile.age || "", gender: profile.gender || "Pria", face: profile.face || "", hair: profile.hair || "", skin: profile.skin || "", body: profile.body || "", outfit: profile.outfit || "", notes: profile.notes || "", portraitPrompt: profile.portraitPrompt || "", bodyPrompt: profile.bodyPrompt || "" });
      setVisualStyle(data.analysis_data?.visual_style || "cinematic realistis");
      setScenes(Array.isArray(data.storyboard_data) ? data.storyboard_data.map(scene => ({ ...scene, prompt: removeLyricsFromPrompt(scene.prompt), videoPath: scene.videoPath || scene.clip_storage_path || "" })) : []);
      setStoryboardRevision(0);
      setStoryboardOrigin("saved");
      setPromptAudit(null);
      setRenderInfo({ status: data.render_status || "not_started", progress: Number(data.render_progress || 0), outputUrl: "", error: data.render_error || "" });
      setNotice("Proyek dimuat. Untuk melanjutkan unggah video, pilih adegan yang masih kosong.");
    } catch (e) { setError("Gagal memuat proyek: " + e.message); }
    finally { setBusy(false); }
  }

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
    <h1>Buat Video</h1>
    <p className="login-intro">Unggah musik, masukkan lirik, buat prompt adegan maksimal 10 detik untuk Flow dengan karakter yang mengikuti isi lagu, lalu unggah hasil klip untuk disusun.</p>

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
        <div className="card-kicker">01 / MUSIK</div><h3>Upload file musik</h3>
        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul proyek video" style={inputStyle}/>
        <input type="file" accept={ACCEPT_AUDIO} onChange={e => chooseMusic(e.target.files?.[0])} style={inputStyle}/>
        {music && <div style={{ marginTop: 10 }}><strong>{music.name}</strong><p style={{ fontSize: 12, opacity: .7 }}>File musik terpilih dan siap disimpan.</p></div>}{!music && musicPath && <p style={{ fontSize: 12, color: "#16803d", marginTop: 8 }}>Musik proyek sudah tersimpan di Google Drive.</p>}
        {duration > 0 && <div style={{ marginTop: 12, padding: 12, borderRadius: 9, background: "rgba(22,163,74,.09)" }}><strong>Durasi: {clock(duration)} ({duration.toFixed(1)} detik)</strong><div style={{ fontSize: 13, marginTop: 4 }}>Kebutuhan klip Flow: <b>{sceneCount} klip</b> · Maksimal 10 detik per klip.</div></div>}
        <button type="button" onClick={createProject} disabled={!music || busy} style={{ ...buttonStyle, marginTop: 12, opacity: !music || busy ? .55 : 1 }}>{busy ? "Menyimpan..." : projectId ? "Simpan Perubahan Proyek" : "Simpan Proyek & Musik"}</button>
        <p style={{ fontSize: 12, opacity: .7, marginTop: 12 }}>Karakter mengikuti isi lagu dan konsep cerita. Gunakan gambar karakter milik Mas sebagai referensi identitas di Google Flow.</p>
      </div>
    </div>

    <div style={{ ...panelStyle, marginTop: 16 }}>
      <div className="card-kicker">03 / CERITA VISUAL</div><h3>Dasar pembuatan adegan</h3>
      <p style={{ fontSize: 13, opacity: .75 }}>Sistem menyusun konsep, pemeran, dan alur adegan berdasarkan judul serta lirik lagu. Identitas wajah dan penampilan mengikuti gambar karakter yang Mas lampirkan sendiri di Google Flow.</p>
      <label>Konsep cerita visual<textarea value={storyConcept} onChange={e => setStoryConcept(e.target.value)} rows={4} placeholder="Konsep cerita akan dibuat otomatis dari judul lagu, atau bisa ditulis sendiri." style={{ ...inputStyle, resize: "vertical" }}/></label>
      <label style={{ display: "block", marginTop: 10 }}>Lirik lagu<textarea value={lyricsText} onChange={e => setLyricsText(e.target.value)} rows={6} placeholder="Tempel lirik lagu agar pemeran dan adegan mengikuti isi lagu." style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}/></label>
      <button type="button" onClick={generateStoryConcept} disabled={!title.trim()} style={{ ...buttonStyle, marginTop: 8, opacity: title.trim() ? 1 : .5 }}>Buat Cerita Otomatis</button>
       <label style={{ display: "block", marginTop: 10 }}>Panduan kesinambungan lokasi (opsional)<textarea value={environmentBible} onChange={e => setEnvironmentBible(e.target.value)} rows={6} placeholder="Akan dibuat otomatis saat storyboard dibuat. Jelaskan lokasi, posisi danau/pohon/bangku/jalan, bangunan, waktu, dan cuaca." style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}/></label>
       <p style={{ fontSize: 12, opacity: .72, marginTop: 6 }}>Deskripsi latar yang sama akan dimasukkan ke setiap prompt Flow. Elemen seperti danau, pohon, bangku, jalan, dan bangunan harus tetap ada dan tidak berpindah. Mas bisa mengeditnya sebelum membuat storyboard.</p>
      <label style={{ display: "block", marginTop: 10 }}>Gaya visual<select value={visualStyle} onChange={e => setVisualStyle(e.target.value)} style={{ ...inputStyle, maxWidth: 320 }}><option>cinematic realistis</option><option>romantic cinematic</option><option>dramatic film look</option><option>acoustic warm natural</option><option>urban night cinematic</option></select></label>
      <button type="button" onClick={generateStoryboard} disabled={!readyToPlan || busy} style={{ ...buttonStyle, marginTop: 14, opacity: readyToPlan && !busy ? 1 : .5 }}>{busy ? "Membuat Prompt..." : scenes.length ? "Buat Ulang " + sceneCount + " Prompt Adegan Flow" : "Buat " + (sceneCount || 0) + " Prompt Adegan Flow"}</button>
      {scenes.length > 0 && <p style={{ fontSize: 12, opacity: .72, marginTop: 7 }}>Status storyboard: {storyboardOrigin === "saved" ? "memuat hasil tersimpan dari proyek" : "hasil terbaru dibuat pada sesi ini"}. Klik tombol di atas untuk membuat variasi aksi adegan baru. Identitas latar tetap dipakai pada semua klip.</p>}
      <p style={{ fontSize: 12, opacity: .7, marginTop: 8 }}>Prompt disusun otomatis dari konsep cerita, identitas karakter, dan gaya visual. AI berbayar tidak digunakan pada tahap ini.</p>
    </div>

    {scenes.length > 0 && <div style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><div><div className="card-kicker">04 / STORYBOARD FLOW</div><h2>Daftar adegan ({scenes.length})</h2></div><span className="setup-tag">{scenes.filter(s => s.videoPath).length}/{scenes.length} klip terunggah</span></div>
      <div style={{ ...panelStyle, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div><strong>Pemeriksaan Semua Prompt</strong><p style={{ fontSize: 12, opacity: .72, margin: "5px 0 0" }}>Memeriksa kelengkapan format, identitas karakter, aturan objek, relevansi foto, dan pengulangan aksi secara otomatis di browser.</p></div>
          <button type="button" style={buttonStyle} onClick={() => { setPromptAudit(auditAllScenePrompts(scenes)); setNotice("Pemeriksaan seluruh prompt selesai."); }}>Periksa Semua Prompt</button>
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
      {scenes.map((scene,index) => <article key={scene.number} style={{ ...panelStyle, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><strong>ADEGAN {String(scene.number).padStart(2,"0")}</strong><span>{clock(scene.start_seconds)} – {clock(scene.end_seconds)} · {scene.seconds} detik</span></div>
        <textarea rows={7} value={scene.prompt} onChange={e => { setPromptAudit(null); setScenes(current => current.map((s,i) => i === index ? { ...s, prompt: e.target.value } : s)); }} style={{ ...inputStyle, fontFamily: "inherit", lineHeight: 1.5 }}/>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 9 }}>
          <button type="button" style={buttonStyle} onClick={() => navigator.clipboard?.writeText(scene.prompt).then(() => setNotice("Prompt adegan " + scene.number + " disalin."))}>Salin Prompt Flow</button>
          <button type="button" style={{ ...buttonStyle, background: "#475467" }} onClick={() => { setPromptAudit(null); setScenes(current => current.map((s,i) => { if (i !== index) return s; const promptRevision = (s.promptRevision || 0) + 1; const updated = { ...s, previousPrompt: s.prompt, promptRevision, sceneDirection: buildSceneDirection(i, current.length, "", storyConcept, promptRevision) }; return { ...updated, prompt: makePrompt(updated, character, visualStyle, "", storyConcept) }; })); }}>Buat Ulang Prompt</button>
          {scene.previousPrompt && <button type="button" style={{ ...buttonStyle, background: "#667085" }} onClick={() => { setPromptAudit(null); setScenes(current => current.map((s,i) => i === index ? { ...s, prompt: s.previousPrompt, previousPrompt: s.prompt } : s)); }}>Pulihkan Prompt Sebelumnya</button>}
          <label title={!projectId ? "Simpan Proyek & Musik terlebih dahulu." : "Pilih video hasil Flow"} style={{ ...buttonStyle, position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", background: scene.videoPath ? "#16803d" : "#344054", opacity: busy || !projectId ? .55 : 1, cursor: busy || !projectId ? "not-allowed" : "pointer", overflow: "hidden" }}>{scene.videoPath ? "Ganti Video Flow" : "Upload Hasil Flow"}<input ref={el => { flowInputRefs.current[index] = el; }} type="file" accept={ACCEPT_VIDEO} disabled={busy || !projectId} onChange={e => { const file = e.target.files?.[0]; if (file) uploadSceneVideo(index, file); e.target.value = ""; }} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} /></label>
        </div>
        {scene.videoName && <p style={{ fontSize: 12, color: "#16803d", marginTop: 8 }}>✓ {scene.videoName} berhasil diunggah</p>}
      </article>)}
      <div style={{ ...panelStyle, marginTop: 14 }}>
        <h3>Status kelengkapan</h3><p>{scenes.filter(s => s.videoPath).length} dari {scenes.length} klip sudah tersedia.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={!projectId || !scenes.some(scene => scene.clip_storage_path || scene.videoPath) || busy || renderInfo.status === "queued" || renderInfo.status === "processing"} onClick={() => requestRender(true)} style={{ ...buttonStyle, background: "#7f56d9", opacity: projectId && scenes.some(scene => scene.clip_storage_path || scene.videoPath) && !busy ? 1 : .5 }}>Tes Render ({scenes.filter(scene => scene.clip_storage_path || scene.videoPath).length} klip)</button>
          <button type="button" disabled={!readyToRender || busy || !projectId || renderInfo.status === "queued" || renderInfo.status === "processing"} onClick={() => requestRender(false)} style={{ ...buttonStyle, opacity: readyToRender && !busy && projectId ? 1 : .5 }}>{busy ? "Mengirim..." : "Render Video Final"}</button>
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