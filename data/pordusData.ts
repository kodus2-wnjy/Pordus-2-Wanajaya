export interface SportItem {
  id: string;
  name: string;
  category: string;
  description: string;
  image: string;
  rulesHighlight: string[];
  system: string;
  quotaPerRW: string;
  venue: string;
  iconType: 'badminton' | 'volleyball' | 'tabletennis' | 'futsal';
}

export interface MatchTeam {
  rw: string;
  name?: string;
  logo?: string;
  score?: number;
}

export interface BadmintonDoublePartai {
  partai: number;
  label: string;
  pairA?: string;
  pairB?: string;
  scoreA: number;
  scoreB: number;
}

export interface TableTennisPartai {
  partai: number;
  label: string;
  playerA?: string;
  playerB?: string;
  scoreA: number;
  scoreB: number;
}

export interface FutsalGoalScorer {
  id: string;
  team: 'A' | 'B';
  playerName: string;
  goals: number;
  minute?: string;
}

export interface MatchItem {
  id: string;
  sport: 'Bulu Tangkis' | 'Bola Voli' | 'Tenis Meja' | 'Futsal Anak';
  category: string;
  round: string;
  teamA: MatchTeam;
  teamB: MatchTeam;
  date: string;
  time: string;
  venue: string;
  status: 'Selesai' | 'Sedang Berlangsung' | 'Segera';
  winner?: string;
  sets?: { set: number; scoreA: number; scoreB: number }[];
  badmintonDoubles?: BadmintonDoublePartai[];
  tableTennisMatches?: TableTennisPartai[];
  futsalGoalScorers?: FutsalGoalScorer[];
  isCustom?: boolean;
}

export interface RWStanding {
  rw: string;
  rwName: string;
  logo?: string;
  gold: number;
  silver: number;
  bronze: number;
  points: number;
}

export interface TeamPhotoItem {
  id: string;
  sport: 'Bulu Tangkis' | 'Bola Voli' | 'Tenis Meja' | 'Futsal Anak';
  category: string;
  rw: string;
  teamName: string;
  caption: string;
  imageUrl: string;
  storagePath?: string;
  size?: number;
  createdAt?: number;
  rosterNote?: string;
  isCustom?: boolean;
}

export const RW_LOGOS: Record<string, { name: string; logo: string }> = {
  'RW 013': {
    name: 'Vila Mutiara Jaya',
    logo: '/assets/aistudio/RW_013_583b7ba0.png',
  },
  'RW 015': {
    name: 'Pesona Gading Cibitung',
    logo: '/assets/aistudio/KOMITE_OLAHRAGA_20261106_122814_0001_c16704bb.png',
  },
  'RW 016': {
    name: 'Pesona Gading Cibitung',
    logo: '/assets/aistudio/KOMITE_OLAHRAGA_20261106_122814_0002_a75017a9.png',
  },
  'RW 017': {
    name: 'Pesona Gading Cibitung',
    logo: '/assets/aistudio/KOMITE_OLAHRAGA_20261106_122814_0003_60fa63df.png',
  },
  'RW 021': {
    name: 'Griya Wanajaya Asri',
    logo: '/images/logos/rw-021.svg',
  },
  'RW 022': {
    name: 'Kirana Cibitung',
    logo: '/images/logos/rw-022.svg',
  },
  'RW 025': {
    name: 'Graha Persada',
    logo: '/images/logos/rw-025.svg',
  },
  'RW 030': {
    name: 'Golden Cibitung',
    logo: '/images/logos/rw-030.svg',
  },
};

export const SPORTS_LIST: SportItem[] = [
  {
    id: 'bulutangkis',
    name: 'Bulu Tangkis',
    category: 'Putra & Putri',
    description: 'Turnamen bulutangkis ganda beregu Putra dan Putri antar RW dengan format rally point 42 poin yang menguji kecepatan dan kekompakan tim.',
    image: '/assets/aistudio/Bulu_Tangkis_8b5943b8.png',
    rulesHighlight: [
      'Format beregu ganda Putra/Putri, masing-masing tim menurunkan 3 pasang pemain ganda',
      'Sistem skor rally point 42 poin tanpa deuce, pertukaran tempat pada poin 21',
      'Panitia menyediakan 2 pcs shuttlecock per partai; kelebihan dipotong dari deposit tim',
      'Wajib hadir 15 menit sebelum laga (terlambat >10 menit setelah 3x panggilan dinyatakan kalah)'
    ],
    system: 'Beregu (3 Ganda) · Rally 42 Poin',
    quotaPerRW: 'Maks. 12 atlet + 2 ofisial per kontingen',
    venue: 'SOR RW 017',
    iconType: 'badminton',
  },
  {
    id: 'bola-voli',
    name: 'Bola Voli',
    category: 'Putra & Putri',
    description: 'Ajang bola voli beregu Putra dan Putri antar RW dengan sistem rally point di SOR RW 017; Voli Putri memakai sistem bertemu tanpa babak final.',
    image: '/assets/aistudio/Voli_f08277b8.png',
    rulesHighlight: [
      'Sistem rally point: Set 1 dan Set 2 hingga 25 poin, Set 3 (penentuan) hingga 15 poin',
      'Voli Putri menggunakan sistem bertemu (semua tim saling bertemu) tanpa ada babak final; juara ditentukan dari klasemen poin',
      'Pergantian pemain, rotasi, servis, dan pelanggaran mengikuti peraturan bola voli berlaku',
      'Di pinggir lapangan hanya diperbolehkan ofisial resmi dan pemain cadangan (maks. 12 atlet + 2 ofisial)'
    ],
    system: 'Rally Point · Putri: Sistem Bertemu',
    quotaPerRW: 'Maks. 12 atlet + 2 ofisial per tim',
    venue: 'SOR RW 017',
    iconType: 'volleyball',
  },
  {
    id: 'tenis-meja',
    name: 'Tenis Meja',
    category: 'Putra',
    description: 'Pertandingan tenis meja khusus Beregu Putra antar RW dengan susunan partai tunggal dan ganda serta sistem 3 kemenangan per partai.',
    image: '/assets/aistudio/Tenis_Meja_b701d974.png',
    rulesHighlight: [
      'Pertandingan Tenis Meja hanya mempertandingkan kategori Beregu Putra antar RW',
      'Setiap tim terdiri dari 2 pemain tunggal dan 3 pasang pemain ganda putra (tidak boleh main 2x)',
      'Susunan partai pertandingan: Ganda – Tunggal – Ganda – Tunggal – Ganda',
      'Satu gim dimainkan hingga 11 poin dengan format 3 kemenangan per partai'
    ],
    system: 'Beregu Putra (G-T-G-T-G) · 11 Poin',
    quotaPerRW: '2 Tunggal + 3 Pasang Ganda Putra (maks. 12 atlet + 2 ofisial)',
    venue: 'SOR RW 017',
    iconType: 'tabletennis',
  },
  {
    id: 'futsal-anak',
    name: 'Futsal Anak',
    category: 'Eksibisi · U-12',
    description: 'Kompetisi eksibisi futsal kelompok usia anak antar RW menggunakan sistem bertemu tanpa babak final untuk menyalurkan bakat usia dini (tidak masuk hitungan medali RW).',
    image: '/assets/aistudio/Futsal_Anak_7903ac96.png',
    rulesHighlight: [
      'Bersifat eksibisi untuk pembinaan usia dini — juara Futsal Anak tidak masuk hitungan perolehan medali antar RW',
      'Menggunakan sistem bertemu (setiap tim saling bertemu) tanpa ada babak final; peringkat teratas klasemen menjadi juara eksibisi',
      'Usia peserta maksimal 12 tahun (dibuktikan dengan KK/Akta Kelahiran & domisili Dusun II Wanajaya)',
      'Pertandingan format 5 vs 5 (termasuk kiper) dengan durasi 2 x 10 menit (istirahat 3 menit)',
      'Wajib memakai sepatu futsal, kaos kaki panjang, dan pelindung tulang kering (shinguard)'
    ],
    system: 'Eksibisi · Sistem Bertemu',
    quotaPerRW: '1 Tim Putra U-12 (maks. 10 pemain) per RW',
    venue: 'SOR RW 017',
    iconType: 'futsal',
  },
];

export const INITIAL_STANDINGS: RWStanding[] = [
  { rw: 'RW 013', rwName: 'Vila Mutiara Jaya', logo: RW_LOGOS['RW 013'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 015', rwName: 'Pesona Gading Cibitung', logo: RW_LOGOS['RW 015'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 016', rwName: 'Pesona Gading Cibitung', logo: RW_LOGOS['RW 016'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 017', rwName: 'Pesona Gading Cibitung', logo: RW_LOGOS['RW 017'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 021', rwName: 'Griya Wanajaya Asri', logo: RW_LOGOS['RW 021'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 022', rwName: 'Kirana Cibitung', logo: RW_LOGOS['RW 022'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 025', rwName: 'Graha Persada', logo: RW_LOGOS['RW 025'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
  { rw: 'RW 030', rwName: 'Golden Cibitung', logo: RW_LOGOS['RW 030'].logo, gold: 0, silver: 0, bronze: 0, points: 0 },
];

export const MATCHES_SCHEDULE: MatchItem[] = [
  // Minggu, 15 November 2026
  {
    id: 'm1',
    sport: 'Bola Voli',
    category: 'Putra',
    round: 'Group A',
    teamA: {
      rw: 'RW 013',
      name: RW_LOGOS['RW 013'].name,
      logo: RW_LOGOS['RW 013'].logo,
    },
    teamB: {
      rw: 'RW 016',
      name: RW_LOGOS['RW 016'].name,
      logo: RW_LOGOS['RW 016'].logo,
    },
    date: '15/11/2026',
    time: '15.30 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    sets: [
      { set: 1, scoreA: 0, scoreB: 0 },
      { set: 2, scoreA: 0, scoreB: 0 },
      { set: 3, scoreA: 0, scoreB: 0 },
    ],
  },
  {
    id: 'm2',
    sport: 'Bola Voli',
    category: 'Putra',
    round: 'Group B',
    teamA: {
      rw: 'RW 015',
      name: RW_LOGOS['RW 015'].name,
      logo: RW_LOGOS['RW 015'].logo,
    },
    teamB: {
      rw: 'RW 017',
      name: RW_LOGOS['RW 017'].name,
      logo: RW_LOGOS['RW 017'].logo,
    },
    date: '15/11/2026',
    time: '16.30 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    sets: [
      { set: 1, scoreA: 0, scoreB: 0 },
      { set: 2, scoreA: 0, scoreB: 0 },
      { set: 3, scoreA: 0, scoreB: 0 },
    ],
  },
  // Sabtu, 21 November 2026 - Bola Voli Putri (Sistem Bertemu)
  {
    id: 'm3',
    sport: 'Bola Voli',
    category: 'Putri',
    round: 'Sistem Bertemu',
    teamA: {
      rw: 'RW 017',
      name: RW_LOGOS['RW 017'].name,
      logo: RW_LOGOS['RW 017'].logo,
    },
    teamB: {
      rw: 'RW 022',
      name: RW_LOGOS['RW 022'].name,
      logo: RW_LOGOS['RW 022'].logo,
    },
    date: '21/11/2026',
    time: '15.30 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    sets: [
      { set: 1, scoreA: 0, scoreB: 0 },
      { set: 2, scoreA: 0, scoreB: 0 },
      { set: 3, scoreA: 0, scoreB: 0 },
    ],
  },
  {
    id: 'm4',
    sport: 'Bola Voli',
    category: 'Putri',
    round: 'Sistem Bertemu',
    teamA: {
      rw: 'RW 013',
      name: RW_LOGOS['RW 013'].name,
      logo: RW_LOGOS['RW 013'].logo,
    },
    teamB: {
      rw: 'RW 015',
      name: RW_LOGOS['RW 015'].name,
      logo: RW_LOGOS['RW 015'].logo,
    },
    date: '21/11/2026',
    time: '16.30 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    sets: [
      { set: 1, scoreA: 0, scoreB: 0 },
      { set: 2, scoreA: 0, scoreB: 0 },
      { set: 3, scoreA: 0, scoreB: 0 },
    ],
  },
  // Sabtu, 21 November 2026 - Bulu Tangkis Putri
  {
    id: 'm5',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    round: 'Group A',
    teamA: {
      rw: 'RW 016',
      name: RW_LOGOS['RW 016'].name,
      logo: RW_LOGOS['RW 016'].logo,
    },
    teamB: {
      rw: 'RW 022',
      name: RW_LOGOS['RW 022'].name,
      logo: RW_LOGOS['RW 022'].logo,
    },
    date: '21/11/2026',
    time: '20.00 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    badmintonDoubles: [
      { partai: 1, label: 'Ganda 1', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 2, label: 'Ganda 2', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 3, label: 'Ganda 3', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
    ],
  },
  {
    id: 'm6',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    round: 'Group B',
    teamA: {
      rw: 'RW 013',
      name: RW_LOGOS['RW 013'].name,
      logo: RW_LOGOS['RW 013'].logo,
    },
    teamB: {
      rw: 'RW 015',
      name: RW_LOGOS['RW 015'].name,
      logo: RW_LOGOS['RW 015'].logo,
    },
    date: '21/11/2026',
    time: '20.00 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    badmintonDoubles: [
      { partai: 1, label: 'Ganda 1', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 2, label: 'Ganda 2', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 3, label: 'Ganda 3', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
    ],
  },
  // Sabtu, 21 November 2026 - Bulu Tangkis Putra
  {
    id: 'm7',
    sport: 'Bulu Tangkis',
    category: 'Putra',
    round: 'Group B',
    teamA: {
      rw: 'RW 016',
      name: RW_LOGOS['RW 016'].name,
      logo: RW_LOGOS['RW 016'].logo,
    },
    teamB: {
      rw: 'RW 025',
      name: RW_LOGOS['RW 025'].name,
      logo: RW_LOGOS['RW 025'].logo,
    },
    date: '21/11/2026',
    time: '21.00 WIB',
    venue: 'SOR RW 017',
    status: 'Segera',
    badmintonDoubles: [
      { partai: 1, label: 'Ganda 1', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 2, label: 'Ganda 2', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
      { partai: 3, label: 'Ganda 3', pairA: '', pairB: '', scoreA: 0, scoreB: 0 },
    ],
  },
];

export const OFFICIAL_RULES_SECTIONS = [
  {
    id: 'bab-1',
    title: 'BAB I · Peraturan Umum & Persyaratan Peserta (Pasal 1–5)',
    points: [
      'Pekan Olahraga Dusun II Wanajaya dilaksanakan berdasarkan asas kebersamaan, kejujuran, kedisiplinan, keamanan, dan sportivitas bagi seluruh peserta, ofisial, pelatih, pendamping, dan wasit/juri.',
      'Peserta adalah warga/perwakilan RW yang berdomisili di wilayah RW masing-masing dengan melampirkan KTP/KK/Kartu Pelajar dan foto terbaru (atau surat domisili yang disahkan pengurus RW setempat).',
      'Jumlah peserta tiap cabang olahraga maksimal 12 atlet ditambah 2 ofisial; daftar peserta yang telah disahkan panitia menjadi dasar keikutsertaan dan tidak dapat diubah melewati batas waktu.',
      'Peserta wajib hadir sesuai jadwal, memakai pakaian dan perlengkapan sesuai cabang, menjaga fasilitas pertandingan, serta dilarang melakukan kekerasan, perundungan, provokasi, manipulasi identitas, maupun persengkongkolan.',
      'Panitia berhak menunda, menghentikan, atau memindahkan pertandingan apabila cuaca, keamanan, kesehatan, atau keadaan lain membahayakan peserta.'
    ],
  },
  {
    id: 'bab-2',
    title: 'BAB II · Ketentuan Pelaksanaan & Teknis Cabang Olahraga (Pasal 6–9)',
    points: [
      'Ketentuan Pelaksanaan (Pasal 6): Peserta wajib hadir paling lambat 15 menit sebelum pertandingan dimulai. Keterlambatan lebih dari 10 menit setelah dipanggil 3 kali oleh panitia dapat dinyatakan kalah tanpa bertanding, kecuali ada alasan yang diterima panitia.',
      'Bulu Tangkis Putra & Putri (Pasal 7): Format beregu ganda (masing-masing tim menurunkan 3 pasang ganda) menggunakan sistem rally point 42 poin tanpa deuce dengan pertukaran tempat pada poin 21. Panitia menyiapkan 2 pcs shuttlecock per partai; kelebihan pemakaian dipotong dari deposit tim.',
      'Bola Voli Putra & Putri (Pasal 8): Menggunakan sistem rally point — Set 1 dan Set 2 sampai 25 poin, sedangkan Set 3 sampai 15 poin. Khusus Bola Voli Putri menggunakan sistem bertemu penuh tanpa ada babak final; peringkat ditentukan dari poin dan selisih set/skor.',
      'Tenis Meja Beregu Putra (Pasal 9): Hanya mempertandingkan nomor Beregu Putra. Setiap tim terdiri dari 2 pemain tunggal dan 3 pasang ganda putra (pemain tidak boleh bermain 2 kali) dengan susunan partai Ganda–Tunggal–Ganda–Tunggal–Ganda, 11 poin per gim dengan 3 kemenangan per partai.',
      'Futsal Anak U-12 (Eksibisi): Menggunakan format 5 vs 5 dengan sistem bertemu penuh tanpa babak final. Karena bersifat eksibisi, juara Futsal Anak tidak masuk hitungan perolehan medali antar RW.'
    ],
  },
  {
    id: 'bab-3',
    title: 'BAB III · Peringkat, Perolehan Poin, & Klasemen (Pasal 10–13)',
    points: [
      'Perolehan Poin Resmi (Pasal 11): Menang = 3 poin, Menang WO (walkover) = 3 poin, Kalah = 0 poin, dan Kalah WO (walkover) = 0 poin.',
      'Penentuan Peringkat (Pasal 12): Peringkat klasemen diurutkan berdasarkan (1) Jumlah poin tertinggi, (2) Jumlah set kemenangan tertinggi, dan (3) Jumlah skor tertinggi.',
      'Komponen Perhitungan Klasemen (Pasal 13): Main (P), Menang (W), Kalah (L), Poin (PT), Set Menang (SW), Set Kalah (SL), Selisih Set (SS), Skor Menang (GA), Skor Kalah (GF), dan Selisih Skor (GD).'
    ],
  },
  {
    id: 'bab-4',
    title: 'BAB IV · Protes & Penyelesaian Perselisihan (Pasal 14)',
    points: [
      'Protes hanya dapat diajukan oleh peserta yang bertanding atau kapten tim terdaftar kepada wasit dan/atau panitia.',
      'Protes administratif (seperti ketidaksesuaian data peserta atau dugaan pelanggaran persyaratan) wajib disampaikan sebelum pertandingan dimulai.',
      'Setiap protes harus disertai alasan yang jelas serta bukti pendukung bila tersedia; keputusan wasit mengenai kejadian faktual di lapangan wajib dihormati.',
      'Panitia membentuk tim atau menunjuk petugas khusus untuk memeriksa dan memutuskan setiap pengajuan protes.'
    ],
  },
  {
    id: 'bab-5',
    title: 'BAB V · Sanksi & Tindakan Disiplin (Pasal 15–18)',
    points: [
      'Tidak hadir tanpa alasan yang dapat diterima dikenakan sanksi kalah WO (walkover) dan denda Rp 250.000,-; terlambat hadir dikenakan peringatan atau dinyatakan kalah sesuai ketentuan keterlambatan.',
      'Protes tidak sopan, penghinaan, provokasi, atau intimidasi terhadap lawan/wasit dikenakan teguran resmi, peringatan, pengeluaran dari pertandingan, hingga skorsing.',
      'Pemalsuan identitas, penggunaan pemain tidak sah, kecurangan, atau persengkongkolan berakibat pembatalan hasil, diskualifikasi, hingga pencabutan hak pertandingan.',
      'Kekerasan fisik, ancaman serius, mengganggu laga, atau merusak fasilitas dengan sengaja berakibat penghentian laga, pengeluaran dari arena, diskualifikasi, skorsing, dan kewajiban ganti rugi.',
      'Tingkatan Sanksi (Pasal 16–18): Teguran lisan, peringatan tertulis, hukuman teknis (pengurangan poin/kehilangan servis/reli), kalah pertandingan, diskualifikasi, skorsing, dan ganti rugi. Sanksi berat wajib dicatat dalam berita acara setelah pemeriksaan fakta.'
    ],
  },
  {
    id: 'bab-6',
    title: 'BAB VI · Penghargaan & Ketentuan Penutup (Pasal 19–20)',
    points: [
      'Pemenang ditetapkan berdasarkan hasil pertandingan yang sah; Juara I, II, dan III pada cabang resmi (Bulu Tangkis, Bola Voli, Tenis Meja) masuk hitungan medali antar RW, sedangkan Futsal Anak U-12 bersifat eksibisi dan tidak masuk hitungan perolehan medali.',
      'Hal-hal yang belum diatur dalam peraturan ini ditetapkan melalui keputusan panitia sepanjang tidak bertentangan dengan aturan cabang olahraga yang berlaku.',
      'Perubahan peraturan wajib diumumkan kepada seluruh tim sebelum diberlakukan, dan seluruh peserta dianggap memahami serta menyetujui peraturan ini setelah mengikuti pertandingan.'
    ],
  },
];

export const INITIAL_TEAM_PHOTOS: TeamPhotoItem[] = [
  {
    id: 'tp-badminton-putra-1',
    sport: 'Bulu Tangkis',
    category: 'Putra',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Skuad ganda putra bulu tangkis RW 015 siap turun di nomor beregu 3 ganda.',
    imageUrl: '/assets/aistudio/RW_015_d2005df4.jpg',
    rosterNote: 'Group B · Beregu Putra',
  },
  {
    id: 'tp-badminton-putra-2',
    sport: 'Bulu Tangkis',
    category: 'Putra',
    rw: 'RW 016',
    teamName: RW_LOGOS['RW 016'].name,
    caption: 'Pasangan ganda putra RW 016 fokus mengejar poin rally 42 di lapangan utama.',
    imageUrl: '/assets/aistudio/RW_016_7faf265a.jpg',
    rosterNote: 'Group B · Beregu Putra',
  },
  {
    id: 'tp-badminton-putra-3',
    sport: 'Bulu Tangkis',
    category: 'Putra',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Kontingen ganda putra bulu tangkis RW 025 siap bertanding di fase grup.',
    imageUrl: '/assets/aistudio/RW_025_fd0e858c.jpg',
    rosterNote: 'Group B · Beregu Putra',
  },
  {
    id: 'tp-badminton-putri-1',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 013',
    teamName: RW_LOGOS['RW 013'].name,
    caption: 'Skuad ganda putri bulu tangkis RW 013 siap bersaing di Group B.',
    imageUrl: '/assets/aistudio/RW_013_899f40ed.jpg',
    rosterNote: 'Group B · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-2',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Tim ganda putri bulu tangkis RW 015 tampil solid di nomor beregu 3 ganda.',
    imageUrl: '/assets/aistudio/RW_015_d93925da.jpg',
    rosterNote: 'Group B · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-3',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 016',
    teamName: RW_LOGOS['RW 016'].name,
    caption: 'Kontingen ganda putri RW 016 siap bertanding di Group A Bulu Tangkis Putri.',
    imageUrl: '/assets/aistudio/RW_016_9624e1e4.jpg',
    rosterNote: 'Group A · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-4',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 017',
    teamName: RW_LOGOS['RW 017'].name,
    caption: 'Tim ganda putri tuan rumah SOR RW 017 penuh kekompakan jelang laga pembuka.',
    imageUrl: '/assets/aistudio/RW_017_d93a5f0f.jpg',
    rosterNote: 'Group B · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-5',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 022',
    teamName: RW_LOGOS['RW 022'].name,
    caption: 'Skuad ganda putri RW 022 siap bersaing di fase grup Bulu Tangkis Putri.',
    imageUrl: '/assets/aistudio/RW_022_9cd65ca1.jpg',
    rosterNote: 'Group A · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-6',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Kontingen ganda putri bulu tangkis RW 025 siap tampil sportif di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_025_15687350.jpg',
    rosterNote: 'Group B · Beregu Putri',
  },
  {
    id: 'tp-badminton-putri-7',
    sport: 'Bulu Tangkis',
    category: 'Putri',
    rw: 'RW 030',
    teamName: RW_LOGOS['RW 030'].name,
    caption: 'Skuad ganda putri bulu tangkis RW 030 penuh semangat menghadapi fase grup.',
    imageUrl: '/assets/aistudio/RW_030_d33f2377.jpg',
    rosterNote: 'Group A · Beregu Putri',
  },
  {
    id: 'tp-voli-putra-1',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 013',
    teamName: RW_LOGOS['RW 013'].name,
    caption: 'Skuad bola voli putra RW 013 siap tampil kompetitif di fase Group A.',
    imageUrl: '/assets/aistudio/RW_013_0a215a49.jpg',
    rosterNote: 'Group A · Voli Putra',
  },
  {
    id: 'tp-voli-putra-2',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Tim bola voli putra RW 015 mengandalkan kekompakan dan pertahanan solid di Group B.',
    imageUrl: '/assets/aistudio/RW_015_2027e3bd.jpg',
    rosterNote: 'Group B · Voli Putra',
  },
  {
    id: 'tp-voli-putra-3',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 016',
    teamName: RW_LOGOS['RW 016'].name,
    caption: 'Formasi inti tim bola voli putra RW 016 siap bersaing di pertandingan Group A.',
    imageUrl: '/assets/aistudio/RW_016_voli_putra.jpg',
    rosterNote: 'Group A · Voli Putra',
  },
  {
    id: 'tp-voli-putra-4',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 017',
    teamName: RW_LOGOS['RW 017'].name,
    caption: 'Kontingen bola voli putra tuan rumah SOR RW 017 penuh semangat menghadapi Group B.',
    imageUrl: '/assets/aistudio/RW_017_86ddba4f.jpg',
    rosterNote: 'Group B · Voli Putra',
  },
  {
    id: 'tp-voli-putra-5',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 021',
    teamName: RW_LOGOS['RW 021'].name,
    caption: 'Tim bola voli putra RW 021 tampil penuh determinasi di fase Group B.',
    imageUrl: '/assets/aistudio/RW_021_a1cfc1db.jpg',
    rosterNote: 'Group B · Voli Putra',
  },
  {
    id: 'tp-voli-putra-6',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 022',
    teamName: RW_LOGOS['RW 022'].name,
    caption: 'Skuad voli putra RW 022 mengandalkan blokade rapat dan variasi quick spike.',
    imageUrl: '/assets/aistudio/RW_022_85aba868.jpg',
    rosterNote: 'Group B · Voli Putra',
  },
  {
    id: 'tp-voli-putra-7',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Kontingen bola voli putra RW 025 siap bertanding sportif di fase Group A.',
    imageUrl: '/assets/aistudio/RW_025_884c7c6f',
    rosterNote: 'Group A · Voli Putra',
  },
  {
    id: 'tp-voli-putra-8',
    sport: 'Bola Voli',
    category: 'Putra',
    rw: 'RW 030',
    teamName: RW_LOGOS['RW 030'].name,
    caption: 'Skuad bola voli putra RW 030 tampil solid menghadapi lawan tangguh di Group A.',
    imageUrl: '/assets/aistudio/RW_030_0f560761.jpg',
    rosterNote: 'Group A · Voli Putra',
  },
  {
    id: 'tp-voli-putri-1',
    sport: 'Bola Voli',
    category: 'Putri',
    rw: 'RW 013',
    teamName: RW_LOGOS['RW 013'].name,
    caption: 'Tim bola voli putri RW 013 tampil solid menghadapi sistem bertemu penuh.',
    imageUrl: '/assets/aistudio/RW_013_bcbc6be7.jpg',
    rosterNote: 'Sistem Bertemu · Putri',
  },
  {
    id: 'tp-voli-putri-2',
    sport: 'Bola Voli',
    category: 'Putri',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Skuad bola voli putri RW 015 tampil kompak dan siap bersaing di sistem bertemu.',
    imageUrl: '/assets/aistudio/RW_015_29bba774.jpg',
    rosterNote: 'Sistem Bertemu · Putri',
  },
  {
    id: 'tp-voli-putri-3',
    sport: 'Bola Voli',
    category: 'Putri',
    rw: 'RW 017',
    teamName: RW_LOGOS['RW 017'].name,
    caption: 'Kontingen bola voli putri RW 017 siap tampil maksimal di lapangan utama.',
    imageUrl: '/assets/aistudio/RW_017_0379e9fe.jpg',
    rosterNote: 'Sistem Bertemu · Putri',
  },
  {
    id: 'tp-voli-putri-4',
    sport: 'Bola Voli',
    category: 'Putri',
    rw: 'RW 022',
    teamName: RW_LOGOS['RW 022'].name,
    caption: 'Tim bola voli putri RW 022 penuh semangat menghadapi laga sistem bertemu.',
    imageUrl: '/assets/aistudio/RW_022_59d32964.jpg',
    rosterNote: 'Sistem Bertemu · Putri',
  },
  {
    id: 'tp-voli-putri-5',
    sport: 'Bola Voli',
    category: 'Putri',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Kontingen bola voli putri RW 025 siap bertanding sportif di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_025_3876dc18.jpg',
    rosterNote: 'Sistem Bertemu · Putri',
  },
  {
    id: 'tp-tenis-putra-1',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 013',
    teamName: RW_LOGOS['RW 013'].name,
    caption: 'Skuad tenis meja beregu putra RW 013 siap tampil maksimal di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_013_6ab52f71.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-2',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Tim tenis meja beregu putra RW 015 solid menghadapi pertandingan antar RW.',
    imageUrl: '/assets/aistudio/RW_015_ce0d5493.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-3',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 016',
    teamName: RW_LOGOS['RW 016'].name,
    caption: 'Kontingen tenis meja beregu putra RW 016 siap bersaing di fase grup.',
    imageUrl: '/assets/aistudio/RW_016_2a38a129.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-4',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 017',
    teamName: RW_LOGOS['RW 017'].name,
    caption: 'Skuad tuan rumah tenis meja beregu putra RW 017 tampil penuh semangat.',
    imageUrl: '/assets/aistudio/RW_017_97ed005d.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-5',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 021',
    teamName: RW_LOGOS['RW 021'].name,
    caption: 'Tim tenis meja beregu putra RW 021 siap bertanding sportif di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_021_d4d23269.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-6',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 022',
    teamName: RW_LOGOS['RW 022'].name,
    caption: 'Kontingen tenis meja beregu putra RW 022 tampil kompak di nomor 5 partai.',
    imageUrl: '/assets/aistudio/RW_022_e807d588.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-7',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Line-up 5 partai tenis meja beregu putra RW 025 siap bertanding di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_025_cf080038.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-tenis-putra-8',
    sport: 'Tenis Meja',
    category: 'Putra',
    rw: 'RW 030',
    teamName: RW_LOGOS['RW 030'].name,
    caption: 'Atlet tenis meja putra RW 030 siap bertanding di laga perebutan poin grup.',
    imageUrl: '/assets/aistudio/RW_030_e5c42606.jpg',
    rosterNote: '2 Tunggal · 3 Ganda Putra',
  },
  {
    id: 'tp-futsal-putra-1',
    sport: 'Futsal Anak',
    category: 'Putra · U-12',
    rw: 'RW 017',
    teamName: RW_LOGOS['RW 017'].name,
    caption: 'Tim futsal anak U-12 tuan rumah RW 017 tampil penuh semangat di ajang eksibisi antar RW.',
    imageUrl: '/assets/aistudio/RW_017_cd766357.jpg',
    rosterNote: 'Sistem Bertemu · U-12',
  },
  {
    id: 'tp-futsal-putra-2',
    sport: 'Futsal Anak',
    category: 'Putra · U-12',
    rw: 'RW 021',
    teamName: RW_LOGOS['RW 021'].name,
    caption: 'Tim futsal anak putra U-12 RW 021 tampil penuh semangat di ajang eksibisi antar RW.',
    imageUrl: '/assets/aistudio/RW_021_a22493c4.jpg',
    rosterNote: 'Sistem Bertemu · U-12',
  },
  {
    id: 'tp-futsal-putra-3',
    sport: 'Futsal Anak',
    category: 'Putra · U-12',
    rw: 'RW 022',
    teamName: RW_LOGOS['RW 022'].name,
    caption: 'Skuad futsal anak U-12 RW 022 tampil kompak dan antusias di laga eksibisi 5 vs 5.',
    imageUrl: '/assets/aistudio/RW_022_b6c4a70c.jpg',
    rosterNote: 'Sistem Bertemu · U-12',
  },
  {
    id: 'tp-futsal-putra-4',
    sport: 'Futsal Anak',
    category: 'Putra · U-12',
    rw: 'RW 025',
    teamName: RW_LOGOS['RW 025'].name,
    caption: 'Kontingen futsal anak U-12 RW 025 siap bertanding sportif di SOR RW 017.',
    imageUrl: '/assets/aistudio/RW_025_c26b63ae.jpg',
    rosterNote: 'Sistem Bertemu · U-12',
  },
  {
    id: 'tp-futsal-putra-5',
    sport: 'Futsal Anak',
    category: 'Putra · U-12',
    rw: 'RW 015',
    teamName: RW_LOGOS['RW 015'].name,
    caption: 'Skuad cilik putra U-12 RW 015 siap meramaikan pertandingan eksibisi 5 vs 5.',
    imageUrl: '/images/futsal_anak_pordus_1794727648397.jpg',
    rosterNote: 'Skuad Muda RW 015',
  },
];
