# ALTECH MINI SERVER

Server lokal dan dasbor pemantauan sistem berbasis Node.js. Proyek ini dapat dijalankan di Android melalui Termux atau pada lingkungan Linux yang menyediakan alat sistem yang diperlukan.

## Fitur

- Pemakaian CPU dan jumlah inti prosesor.
- Pemakaian serta ketersediaan RAM dan penyimpanan.
- Waktu aktif sistem.
- Antarmuka jaringan aktif, alamat IPv4, jumlah data masuk/keluar, dan perkiraan kecepatannya.
- Pemeriksaan dasar layanan Nginx, SSH, Node.js, dan Cloudflare Tunnel.
- Dasbor responsif dengan grafik CPU, RAM, penyimpanan, dan jaringan.
- Dasbor diperbarui setiap tiga detik dan menyimpan hingga 40 pembacaan terakhir di memori peramban.

## Struktur repositori

```text
.
├── server.js
├── dashboard.html
├── package.json
├── LICENSE
├── .gitignore
├── nginx/
│   └── altech-api-location.conf
└── examples/
    └── public-test.js
Arsitektur
Peramban
  |
  v
Nginx :8080
  |                  |
  | /                | /api/*
  v                  v
dashboard.html    Node.js API :3000
                     |
                     v
          /proc dan alat sistem
API Node.js hanya mendengarkan pada 127.0.0.1:3000. Nginx menyajikan dasbor pada port 8080 dan meneruskan permintaan /api/ ke API lokal.

Persyaratan
Untuk Android/Termux, pasang paket berikut:

pkg update && pkg upgrade
pkg install nodejs-lts nginx curl iproute2 procps
Di lingkungan Linux lain, siapkan Node.js, npm, Nginx, curl, iproute2, dan procps. API membaca informasi sistem dari /proc dan menggunakan perintah top, nproc, serta pgrep.

Pastikan alat tersedia:

node --version
npm --version
nginx -v
curl --version
Menjalankan API
Dari direktori proyek, periksa sintaks lalu mulai server:

node --check server.js
npm start
API tersedia secara lokal di http://127.0.0.1:3000. Uji dari sesi terminal lain:

curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/metrics
Endpoint yang tersedia:

GET /api/health — status dasar layanan.
GET /api/metrics — informasi perangkat, CPU, memori, penyimpanan, waktu aktif, jaringan, dan status layanan.
Menyesuaikan identitas perangkat
Nama perangkat pada respons metrik dapat dikonfigurasi dengan variabel lingkungan DEVICE_MODEL. Nilai bawaan bersifat umum, sehingga jangan menganggap contoh atau nama bawaan adalah identitas perangkat Anda.

DEVICE_MODEL="Nama perangkat Anda" npm start
Untuk mempertahankan pengaturan pada sesi terminal saat ini:

export DEVICE_MODEL="Nama perangkat Anda"
npm start
Anda juga dapat mengubah konstanta DEVICE_MODEL atau logika deteksi perangkat di server.js agar sesuai dengan perangkat Anda. Ganti semua nama perangkat, nama layanan, alamat, atau contoh konfigurasi lain dengan nilai milik Anda bila diperlukan.

Mengonfigurasi Nginx
nginx/altech-api-location.conf adalah cuplikan konfigurasi rujukan. Tambahkan blok location /api/ dari berkas tersebut ke dalam blok server { ... } Nginx yang melayani port 8080. Jangan mengganti seluruh konfigurasi Nginx dengan cuplikan ini.

Pastikan document root Nginx menunjuk ke direktori yang berisi dashboard.html. Setelah konfigurasi, uji dan muat ulang Nginx:

nginx -t
nginx -s reload
Buka dasbor di:

http://127.0.0.1:8080/dashboard.html
Chart.js dimuat dari jsDelivr, sehingga peramban memerlukan akses internet untuk menampilkan grafik.

Uji coba Cloudflare Tunnel (opsional)
examples/public-test.js menjalankan endpoint teks biasa terpisah pada 127.0.0.1:8081. Berkas ini bukan dasbor pemantauan dan tidak menyediakan endpoint metrik.

Jika diperlukan, gunakan Cloudflare Quick Tunnel hanya untuk endpoint uji coba ini. Alamat Quick Tunnel bersifat sementara dan berubah saat tunnel dimulai ulang. Jangan gunakan contoh ini untuk menerbitkan API metrik ke internet.

Keamanan
Biarkan API Node.js terikat pada loopback (127.0.0.1).
Jangan membuka port 3000 atau dasbor ke internet sebelum kontrol akses dan autentikasi dirancang serta diuji.
Endpoint metrik dapat mengungkap detail perangkat dan jaringan lokal.
Jangan memasukkan kata sandi, kunci API, token akses, kunci privat, atau berkas .env berisi rahasia ke repositori.
Jika konfigurasi atau kode berisi informasi pribadi atau sensitif, hapus informasi tersebut sebelum membagikan repositori.
Batasan platform
Ketersediaan dan kinerja bergantung pada platform, manajemen daya, suhu, tekanan memori, dan koneksi jaringan. Pada Android, pengelolaan daya dapat menghentikan proses latar belakang. Kecepatan jaringan dihitung dari selisih penghitung byte; nilainya dapat nol pada pembacaan pertama atau setelah antarmuka jaringan berubah.

Lisensi
Proyek ini dilisensikan di bawah lisensi MIT. Lihat berkas LICENSE untuk teks lisensi lengkap. Anda bebas menyesuaikan kode dan panduan ini untuk kebutuhan Anda sendiri sesuai ketentuan lisensi tersebut.

Steer this session. Type / for commands, @ to add references.
