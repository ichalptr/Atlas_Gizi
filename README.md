# Atlas Gizi NTT

Percobaan lokal Laravel 13, PHP 8.3+, Inertia 2, React 19, TypeScript, IBM Carbon dan MapLibre GL JS. Gunakan Node.js 22.20+ dan browser dengan WebGL 2. Aplikasi ini berjalan di komputer pengguna. Akses hanya melalui loopback karena aplikasi belum memiliki login atau pembatasan akses antarpengguna.

## Membuka aplikasi

Jalankan **Buka Atlas Gizi.cmd** di folder aplikasi setelah penyiapan awal. Peluncur membuka http://127.0.0.1:8127/peta dan memakai server yang ada bila sudah aktif. Jika port 8127 tidak tersedia, peluncur mencoba port 8128 dan 8129. Untuk menjalankan server manual dan menghentikannya dengan Ctrl+C, gunakan `php artisan serve --host=127.0.0.1 --port=8127` dari direktori ini.

## Menyiapkan salinan baru

Gunakan perintah berikut di PowerShell pada folder aplikasi kosong dari hasil build dan basis data. Jangan mengganti kunci atau basis data pada salinan kerja.

```powershell
composer install --no-dev
npm ci
Copy-Item .env.example .env
php artisan key:generate
New-Item database/database.sqlite -ItemType File
node planner/map.cjs
node planner/generate.cjs
php artisan migrate --seed
npm run build
php artisan serve --host=127.0.0.1 --port=8127
```

Gunakan SQLite dengan ekstensi pdo_sqlite. Untuk mengubah UI, jalankan `npm run dev` di terminal terpisah ketika Laravel berjalan. Setelah selesai, jalankan `npm run build`. Uji dengan `node --test planner/check.test.cjs`.

## Data dan alur

- `planner/source` berisi salinan fungsi, koordinat, data peserta didik, dan data jalan versi Atlas lokal. Pembaruan sumber dilakukan terpisah dari proyek HTML.
- `planner/map.cjs` membuat ubin vektor, batas wilayah, label dan relief lokal. Jalan dan sungai berasal dari OpenStreetMap melalui Geofabrik (ODbL), wilayah dari geoBoundaries dan BPS/WFP/OCHA (CC BY 3.0 IGO), relief dari Mapzen.
- `planner/generate.cjs` menghitung alokasi, klaster, investasi dan audit se-NTT menggunakan mesin Atlas. Tanpa argumen hasilnya untuk data awal. Opsi `--json` menerima parameter melalui stdin dan mengeluarkan hasil untuk Laravel.
- `AtlasController` memvalidasi parameter dan memanggil Node.js secara sinkron. Perubahan tersimpan sebagai rekaman baru di tabel `atlas_plans`. Laravel memberikan daftar rencana lewat Inertia dan data rencana aktif lewat endpoint lokal. Data tiap rencana berupa satu snapshot JSON. Tidak ada migrasi data ke PostgreSQL/PostGIS.
- Angka di peta menggambarkan simulasi. Titik desa, rute, pengiriman bersamaan, jumlah murid estimasi, kapasitas dan biaya perlu diverifikasi. Pengalihan B3 dan B5 di luar batas dasar 3 km dan 20 menit. Penghematan hanya pada pembangunan. Rencana awal dapat dipilih kembali di bawah direktori atau di Pengaturan.

## Peta dan alat perencanaan

Peta utama memakai React, Inertia, dan MapLibre. Lapisan SPPG eksisting aktif sejak awal. Cokelat menunjukkan SPPG eksisting dan ungu menunjukkan usulan. Angka kecil berwarna cokelat adalah kelompok unit. Tanda +1 pada kode menandai unit lain di koordinat acuan yang sama. Klik titik untuk membukanya. Garis putus-putus menunjukkan hubungan pasok dan garis penuh menunjukkan layanan ke SD. SPPG di luar kabupaten atau kecamatan bisa ikut tampil bila melayani wilayah terpilih.

Gunakan tombol **Perluas peta** untuk menyembunyikan direktori. Tekan `/` untuk mencari lokasi. Geser pemisah direktori di layar lebar, atau fokuskan pemisah dan gunakan tombol panah kiri dan kanan. Klik dua kali atau tekan Enter untuk mengembalikan lebar awal. Browser menyimpan lebar pilihan di perangkat ini. Mengubah lebar panel tidak menggeser pusat, skala, atau penanda peta. Saat memilih sebuah lokasi, Atlas memperhitungkan ruang yang terlihat untuk menampilkan titik dan jaringannya.

Tombol **Tabel** di samping **Lapisan** atau tombol `T` membuka hasil filter dari bawah, termasuk ketika direktori disembunyikan. Gunakan **Perbesar tabel** untuk tampilan penuh. Pencarian mengikuti direktori. Tombol bidik memfokuskan peta dan tombol CSV mengunduh semua halaman hasil. Tekan `Esc` untuk menutup.

Pilih satelit atau SPPG dan buka tab **Jaringan** untuk melihat hubungan layanannya di peta. Pilih baris sekolah atau kode satelit untuk menelusuri lokasi terkait. Tombol kembali di panel mengembalikan pilihan sebelumnya. Pada ponsel, panel dapat diperbesar dari bawah. Jarak lurus menghubungkan koordinat acuan dan tidak memperhitungkan jalur jalan.

Gunakan **Pengaturan → Rencana aktif** untuk beralih antarhasil simulasi. **Detail lengkap**, tarif, dan analisis lanjutan terbuka di panel samping. Saat panel ditutup, peta utama, pencarian dan filter tetap aktif. Alat khusus di dalam panel menggunakan Blade dan Leaflet. Untuk perangkat tanpa WebGL, [peta alternatif](http://127.0.0.1:8127/kajian/peta) tetap tersedia secara terpisah.

- Peta dilengkapi direktori sekolah, satelit dan SPPG, titik survei bersama, prioritas, dan ekspor.
- Analisis memuat pemeriksaan irisan, pasangan pusat berdekatan, parameter klaster, bobot prioritas, rute 3T dan akses jalan.
- Anggaran memuat fase, alokasi per wilayah, biaya satuan, tarif logistik dan usulan lintas pulau.
- Ikhtisar wilayah memuat direktori administratif dari 22 kabupaten/kota. Ada 268 entri SPPG pada data asal. Hanya 266 unit memiliki titik acuan. Dua entri lain tetap tersedia di direktori administratif.
- Saat perubahan tarif atau parameter diterapkan, gunakan **Simpan salinan** di panel. Laravel menghitung ulang satu provinsi dan menyimpan hasil di SQLite. Perubahan di Pengaturan utama dan di panel lanjutan disimpan secara terpisah.

## Analisis lokasi dan Anggaran

Pilih **Anggaran → Logistik** untuk melihat biaya bulanan pengiriman ke dapur satelit dan perawatan jika tarifnya terisi. Subtotal hanya mencakup satelit dengan estimasi. Berat bahan baku juga mencakup satelit yang aksesnya belum diperiksa. Gunakan **Cek akses** untuk menampilkan satelit tanpa tarif terhitung di peta, daftar dan CSV. Di **Ikhtisar NTT**, pilih nilai logistik kabupaten untuk membuka rincian di peta.

**Tarif wilayah** dan **Rincian wilayah dan lintas pulau** berlaku untuk semua fase di wilayah terpilih. Usulan penyeberangan ditampilkan terpisah dari subtotal rencana. Untuk membandingkan hasilnya dengan rencana lama, buka **Pengaturan → Rencana aktif**.

Gunakan **Peta**, **Analisis**, dan **Anggaran** untuk berganti mode pada peta yang sama. Penanda terpilih, posisi, lapisan dan jaringan tetap aktif. Di layar kecil, pilih mode dari menu navigasi, lalu tekan ikon pencarian untuk menampilkan filter. Pilih **Lapisan** untuk mengubah peta dasar menjadi terang atau gelap. Klik SPPG eksisting atau SD di legenda untuk mengatur visibilitasnya saat tersedia.

Pilih **Ringkasan** untuk melihat indikator dan **Daftar** untuk menelusuri lokasi di panel kiri. Daftar Analisis menampilkan skor. Daftar Anggaran menampilkan investasi dan total kumulatif, atau berat dan ongkir bulanan di Logistik. Klik nama untuk membuka detail di kanan atau gunakan tombol bidik untuk melihat jaringan. Tombol `Esc` menutup panel aktif.

### Titik survei bersama

Di Peta → Klaster, pilih **Semua dapur → Satelit bersama**. Cari salah satu kode asal, nama SD atau NPSN. Misalnya `/peta?plan=2&cari=K1321` membuka rute gabungan Wundut dan Loku Lalang pada salinan lokal dengan rencana 2. Tab Jaringan memperbesar rute sekolah. Tombol Fokus di peta menyertakan pemasok.

Setelah penempatan awal, Atlas memeriksa pasangan klaster siap dengan satu pemasok di pulau yang sama. Pencarian dibatasi pada simpul jalan yang dipetakan dalam radius setiap SD. Perhitungan menghormati arah jalan dan memperkirakan waktu dari simpul ke tiap sekolah secara terpisah, dengan kecepatan 20 km/jam di jalan dan 4 km/jam pada akses akhir sampai 250 m. Batas model 20 menit menyisakan cadangan 10 menit. Waktu ini tidak mencakup tur beberapa sekolah, bongkar muat, atau gangguan aktual. Rute hanya digambar mengikuti jalan untuk titik survei baru. Garis pasok putus-putus menunjukkan hubungan ke SPPG.

Satu pasangan tidak boleh melebihi 600 porsi, memindahkan beban SPPG, atau melanggar batas jarak pasok. Pasangan harus memangkas investasi. Jika ongkir sudah diketahui untuk kedua titik, jumlahnya tidak boleh naik. Sekolah dengan data murid estimasi, status tertunda atau koordinat meragukan tidak dipindahkan pada tahap ini. Anggaran dan filter wilayah mengikuti acuan asal yang lebih dekat sampai titik calon dikonfirmasi. Lokasi ini adalah area pencarian lahan, sehingga perlu survei lahan, akses pasokan dan waktu pengiriman. Belum ada optimasi lintas pemasok maupun validasi ketersediaan lahan.


Kedua laporan berbagi wilayah, pencarian, jenis layanan, fase dan lokasi terpilih. Pilihan per tingkat atau per fase menampilkan satu kelompok. **Kumulatif** memasukkan semua fase sampai kelompok terpilih. Klik **Semua** untuk melihat seluruh fase. Total dan ekspor CSV mencakup semua hasil filter dalam urutan rencana. Biaya kumulatif dimulai dari baris pertama hasil filter. Ongkir bulanan terpisah dari investasi.

Filter wilayah mengikuti titik dapur. Jika pencarian cocok dengan satu SD atau kode SPPG pemasok, sekolah lain di dapur yang sama tetap ikut dihitung. SPPG eksisting berwarna cokelat berfungsi sebagai acuan pasokan. Jumlah lokasinya tidak menambah anggaran pembangunan.

## Status sekolah

**Sumber data → Status sekolah** menyediakan hasil verifikasi NPSN dalam CSV. Pada tab **Sekolah**, pencarian NPSN yang tidak aktif menampilkan alasannya dan tautan profil Kemendikdasmen tanpa menambah titik, porsi atau biaya.

Atlas menggunakan dua kolom pada [profil resmi](https://referensi.data.kemendikdasmen.go.id/satpen/detail/50300438), yaitu status satuan pendidikan ODS dan indikator keaktifan ODS. Keduanya harus aktif. Catatan merger atau NPSN ganda tidak membuktikan gedung tutup. Murid pada catatan nonaktif tidak dijumlahkan kembali ke sekolah lain agar tidak terhitung dua kali. Status administrasi dan lokasi fisik diperiksa terpisah. Dua NPSN aktif dengan koordinat yang sama tetap memiliki catatan masing-masing dan memerlukan konfirmasi lokasi.

Untuk memperbarui batch lokal, jalankan berurutan dengan Node.js 22.

```powershell
node planner/verify-schools.cjs
node planner/check-ods.cjs
node planner/compile-status.cjs
node planner/generate.cjs
node planner/project.cjs
node planner/build-studies.cjs
```

Dua langkah pertama memerlukan akses ke direktori Dikdas, [residu](https://referensi.data.kemendikdasmen.go.id/pustaka/residu_sp) dan profil resmi. Hasil per hari UTC disimpan di `storage/app/private/school-check`. Jika koneksi terputus, jalankan ulang pemeriksaan yang terhenti pada hari yang sama. Pada respons 403 atau 429, hentikan pemeriksaan dan tunggu sampai layanan mengizinkan akses. Langkah ketiga memerlukan batch lengkap dan menerbitkan `planner/source/status.json` serta `public/verifikasi-sd-ntt.csv`. Periksa jika suatu NPSN berubah status. Jika perubahan memengaruhi pengalihan yang sudah dipilih, proyeksi harus lolos pemeriksaan sebelum digunakan. Kode klaster asli dipertahankan menurut NPSN lokasi acuan melalui `planner/source/cluster-ids.json`.

## Pemeliharaan

Sumber modul kajian berada di `resources/studies`, halaman Blade di `resources/views/studies`. Jalankan `npm run studies` setelah mengubah modul, gaya atau data kajian. Perintah `npm run build` mencakup langkah itu. Kedua antarmuka memakai fungsi perencanaan dari `planner/source`. Lisensi aset tersedia di [atribusi](http://127.0.0.1:8127/studies/licenses.txt).
Sesudah memperbarui aplikasi lama, jalankan `node planner/project.cjs` dengan Node.js 22 yang menyediakan node:sqlite. Argumen opsional berupa jalur berkas SQLite. Perintah membaca rencana lama tanpa mengubah tabel, memeriksa alokasi dan beban SPPG, lalu menulis proyeksi menurut sidik berkas rencana di `storage/app/private/verified-v2`. Jalankan kembali setelah perubahan algoritma. Rencana baru telah memuat hasil optimasi. Data tersimpan semula masih bisa diperiksa melalui `/plans/{id}?original=1`.

Uji aplikasi dengan Playwright dan Chromium yang tersedia di lingkungan pengembangan. Atur `$env:ATLAS_TEST_PORT` sesuai port server. Jalankan `node tests/layout.cjs` untuk menguji kestabilan penanda, tabel opsional dan pencarian sekolah tidak aktif. Jalankan `node tests/reports.cjs` untuk memeriksa hubungan peta dengan daftar, fase, ekspor dan tampilan ponsel pada rencana awal di port 8127. `node tests/map.cjs` memeriksa penanda SPPG, panel jaringan, pintasan keyboard dan pemulihan pencarian di peta lokal port 8127. `node tests/roundtrip.cjs` menjalankan server terpisah pada salinan SQLite sementara, menyimpan simulasi, dan membandingkan setiap lokasi, fase, jumlah murid, investasi dan logistik dengan hasil Laravel.
