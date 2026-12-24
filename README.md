# ALTECH MINI SERVER

Server lokal dan dasbor pemantauan sistem untuk Termux dan Linux. API kini memiliki implementasi Rust yang membaca data sistem langsung dari `/proc` dan libc. Dasbor tetap disajikan oleh Nginx.

## Fitur

- CPU, jumlah inti, memori, penyimpanan, dan waktu aktif.
- Trafik jaringan kumulatif dan antarmuka yang terdeteksi.
- Pemeriksaan dasar Nginx, SSH, Node.js, dan Cloudflare Tunnel.
- Dasbor responsif dengan grafik yang diperbarui setiap tiga detik.
- API loopback pada `127.0.0.1:3000`.

## Perbandingan sebelum dan sesudah Rust

| Aspek | Sebelum: Node.js | Sesudah: Rust |
| --- | --- | --- |
| Server API | Node.js | Binary hasil `cargo build --release` |
| CPU | Menjalankan `top` pada tiap permintaan | Membaca `/proc/stat` |
| Pemeriksaan proses | Menjalankan `pgrep`; Nginx memakai `curl` | Memeriksa `/proc`; koneksi TCP untuk Nginx |
| Jaringan | Menjalankan `ip`, lalu membaca `/proc/net/dev` | Membaca `/proc/net/dev` |
| Runtime | Node.js dan utilitas sistem | Binary Rust; akses `/proc`; libc untuk `statvfs` |
| Alamat dan kecepatan jaringan | Didukung | Belum dipindahkan: IP `null`, kecepatan `0` |
| Benchmark RAM/CPU | Belum diukur | Belum diukur |

Implementasi Rust menghindari peluncuran subprocess untuk pengumpulan metrik dan tidak membutuhkan runtime Node.js untuk server baru. Belum ada benchmark terkontrol, jadi tidak ada klaim angka penghematan resource. Struktur utama respons API tetap sama, tetapi `device.nodeVersion` bernilai `null` pada Rust. `server.js` masih ada sebagai implementasi lama.

## Struktur

```text
.
├── src/main.rs
├── Cargo.toml
├── server.js
├── dashboard.html
├── nginx/altech-api-location.conf
└── examples/public-test.js
```

## Persyaratan

Di Android/Termux:

```sh
pkg update && pkg upgrade
pkg install rust nginx
```

Di Linux, pasang Rust/Cargo dan Nginx. Build release menghasilkan `target/release/altech-mini-server`.

## Menjalankan API

Dari direktori repo:

```sh
cargo build --release
cargo run --release
```

API tersedia di `http://127.0.0.1:3000`. Endpoint:

- `GET /api/health`
- `GET /api/metrics`

Uji dari terminal lain:

```sh
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/metrics
```

Atur nama model perangkat dengan `DEVICE_MODEL`:

```sh
DEVICE_MODEL="Nama perangkat Anda" cargo run --release
```

## Nginx dan dasbor

Tambahkan blok `location /api/` dari `nginx/altech-api-location.conf` ke dalam `server { ... }` Nginx yang melayani port 8080. Arahkan document root ke direktori yang berisi `dashboard.html`, lalu cek dan reload:

```sh
nginx -t
nginx -s reload
```

Buka `http://127.0.0.1:8080/dashboard.html`. Chart.js dimuat dari jsDelivr, jadi browser memerlukan akses internet untuk grafik.

## Batasan implementasi Rust saat ini

- IP jaringan belum dibaca, sehingga `network.ip` adalah `null`.
- Kecepatan jaringan belum dihitung, sehingga `rxSpeedKBps` dan `txSpeedKBps` selalu `0`.
- Pembacaan CPU pertama setelah proses mulai menghasilkan `0` karena belum ada sampel sebelumnya.
- `device.nodeVersion` adalah `null`.
- Ketersediaan `/proc` dan perilaku layanan bergantung pada platform serta izin proses.

## Keamanan

Biarkan API terikat pada loopback. Jangan membuka port 3000 atau dasbor ke internet sebelum kontrol akses dan autentikasi dirancang. Endpoint metrik dapat mengungkap detail perangkat dan jaringan lokal. Jangan commit kata sandi, token, kunci privat, atau rahasia lain.

## Contoh Cloudflare Tunnel

`examples/public-test.js` adalah endpoint teks terpisah di `127.0.0.1:8081`, bukan API metrik. Jangan gunakan contoh ini untuk menerbitkan API metrik ke internet.

## Lisensi

MIT. Lihat `LICENSE` untuk teks lengkap.
