# Atlas Gizi NTT

Percobaan lokal Laravel 13, PHP 8.3+, Inertia 2, React 19, TypeScript, IBM Carbon dan MapLibre GL JS. Gunakan Node.js 22.20+ dan browser dengan WebGL 2. Aplikasi ini berjalan di komputer pengguna. Akses hanya melalui loopback karena aplikasi belum memiliki login atau pembatasan akses antarpengguna.

## Membuka aplikasi

Jalankan **Buka Atlas Gizi.cmd** di folder aplikasi setelah penyiapan awal. Peluncur membuka http://127.0.0.1:8127/peta dan memakai server yang ada bila sudah aktif. Jika port 8127 tidak tersedia, peluncur mencoba port 8128 dan 8129. Untuk menjalankan server manual dan menghentikannya dengan Ctrl+C, gunakan `php artisan serve --host=127.0.0.1 --port=8127` dari direktori ini.

## Keputusan ekonomi (network-v8)

Sesudah alokasi v7, Atlas membandingkan biaya untuk NPSN yang sama. Di **Pengaturan optimasi** isi biaya tetap tambahan per SPPG baru, ongkos antar per km dan diskonto efektif tahunan. Nilai awal nol mengecualikan komponen tanpa tarif. Biaya pembangunan SPPG eksisting dianggap sudah dikeluarkan. Bahan makanan, biaya variabel produksi, perjalanan pulang, inflasi dan nilai sisa belum dimodelkan.

Nilai kini dalam rupiah = investasi + biaya bulanan × F. Untuk diskonto tahunan d dalam desimal, F = jumlah (1 + d)^(-t/12) dari t = 1 sampai 60. F = 60 jika d = 0. Biaya bulanan mencakup logistik dan pemeliharaan satelit sesuai tarif wilayah, biaya tetap SPPG baru, serta satu pengantaran per SD per hari layanan pada jarak berkendara satu arah. Hari layanan untuk distribusi dan porsi mengikuti pengaturan umum (awal 20 per bulan). Akses kaki dan proyeksi dikecualikan dari kilometer berkendara.

Biaya lokasi per porsi memakai nilai kini biaya lokasi dibagi (porsi harian × hari layanan bulanan × F). SPPG menghitung semua porsi yang diproduksi, termasuk pasokan ke satelit. Biaya lokasi satelit hanya untuk tahap satelit. Titik impas biaya tetap SPPG = biaya tetap saat ini + (nilai kini pengalihan − nilai kini mempertahankan) / F, untuk kombinasi pengganti yang ditampilkan.

Atlas menguji pengalihan per SD utuh, memindahkan pasokan satelit utuh, menggabungkan satelit melalui lokasi anggota dan menguji ulang kebutuhan SPPG. Kapasitas produksi dihitung bersama untuk layanan langsung dan pasokan. Perubahan hanya diterima bila seluruh beban tertampung dan penghematan sedikitnya Rp1. Rute proyeksi tetap. Pencarian lokal membatasi pengganti satu SPPG hingga tiga satelit baru, 12.000 langkah per uji pengalihan dan 512 kombinasi per calon lokasi dan jenis penggabungan. Tidak ada jaminan optimum global. Alokasi awal, termasuk skenario penyeberangan, masih memakai aturan v7. Tahap ekonomi tidak menambah penyeberangan.

Di **Data**, pilih **Unduh riwayat pengalihan (CSV)** untuk melihat perubahan berurutan. Gunakan `analysis.projection.economy` untuk membandingkan nilai kini. Anggaran investasi dan perbandingan skenario awal memakai nilai nominal.

### Parameter dan prioritas rencana otomatis

Pengaturan baru mengikuti `planner/network-policy.json`. Kapasitas total 2.500 atau 3.000 porsi per hari menyisakan 2.000 atau 2.500 porsi sekolah setelah cadangan 500 porsi. Radius langsung dan satelit masing-masing maksimal 6 km. Batas pasokan bawaan 40 km dan maksimal 60 km. Mesin jaringan tidak memakai target jarak antarpusat. Tarif mengikuti rute darat atau penyeberangan yang tersedia. Tarif drone untuk perbandingan Semau.

Editor tarif mencocokkan wilayah dengan data rencana. Nama kecamatan yang tidak dikenali atau ambigu perlu dikonfirmasi sebelum tarif bisa diubah. Pratinjau memakai lokasi saat ini. Penerapan perubahan membuat rencana baru dan menghitung ulang alokasi di server.

Prioritas menggunakan jarak lurus ke SPPG eksisting terdekat di pulau yang sama. Lokasi tanpa acuan tetap masuk anggaran dengan status perlu verifikasi dan tanpa skor atau peringkat. Jalur kendaraan berakhir di titik sambung akses kaki bila tersedia. Peta membedakan segmen jalan kaki dari jalur kendaraan. CSV sekolah mengikuti status alokasi meskipun arsip menyimpan kode klaster sementara.

## Rencana berbasis jaringan jalan dan proyeksi akses (network-v7)

**Analisis → Ringkasan** menampilkan seluruh sasaran menurut wilayah asal sekolah. Anggaran menghitung lokasi pembangunan sesuai filter, termasuk anggota lintas wilayah. Di **Peta → Sekolah**, gunakan filter **Proyeksi garis lurus** atau **Belum dialokasikan** dan ekspor CSV untuk menelusuri setiap NPSN. Cari **Semau** di Analisis untuk membandingkan dua kecamatan sekaligus.

Network-v7 menguji pemindahan seluruh anggota satelit ke dapur lain melalui rute model. Perpindahan hanya diterima bila kapasitas cukup dan total biaya turun. `analysis.projection.before` dan `mapped` membandingkan kebutuhan pembangunan dan logistik pada cakupan awal yang sama.

Setelah itu, sekolah yang tertunda hanya karena akses jalan dapat memakai sisa kapasitas di pulau yang sama. Garis lurus disaring terhadap batas daratan setiap 100 m. Asumsi simulasi memakai 1,5 kali jarak lurus pada 15 km/jam, dengan batas 20 menit. Gunakan waktu yang lebih lama bila ada indikasi jalur memutar. Sekolah dengan `estimatedAccess` tetap perlu survei. Alokasi ini tidak membuat dapur baru, tidak menambahkan jalan ke jaringan, dan tidak mengisi jarak jalan atau jarak jalan kaki. Semua sekolah aktif tetap menjadi sasaran, termasuk yang belum mendapat alokasi.

1. Cocokkan wilayah terdaftar dengan poligon desa [HDX-BPS-2020](https://github.com/JfrAziz/indonesia-district). Data batas historis, status yang belum pasti, koordinat berimpit, angka murid estimasi, dan akses jalan di luar 250 m perlu diperiksa. Sekolah tertunda tidak dibebankan ke anggaran. Tidak ada perpindahan titik otomatis.
2. Utamakan SPPG yang sudah ada dan tempatkan sekolah utuh, mulai dari sekolah dengan pilihan terbatas. Jarak lurus maksimum bawaan 6 km dan waktu pengantaran tunggal maksimum 20 menit memberi cadangan 10 menit. [Pedoman BGN hlm. 24](https://cdn-web.bgn.go.id/juknis/01KFZQGR85YKY1HRMNDK4RRM1P.pdf#page=24) membedakan kapasitas umum dan bersyarat. Simulasi memakai 2.000 porsi sekolah atau 2.500 jika kapasitas 3.000 dipilih. Sisa untuk kelompok lain tidak dialokasikan di sini. Murid SD saja masuk data. Pastikan kapasitas aktual, beban kelompok lain dan sertifikasi saat survei.
3. Untuk sisa kebutuhan, coba dua cara mengelompokkan SD dalam batas waktu dengan kapasitas satelit 600. Periksa rute pasokan darat (bawaan 40 km, indeks maksimum 60 km) dan kelayakan SPPG baru yang juga dapat memasok satelit. Coba batalkan tiap usulan SPPG jika seluruh beban dapat dialihkan dengan biaya lebih rendah. Hindari mengusulkan satu SPPG hanya untuk satu kelompok terisolasi dengan paling banyak 600 murid. Prioritaskan cakupan murid, jumlah SD, kemudian biaya pembangunan ditambah 60 bulan logistik satelit. Ini heuristik, tanpa jaminan optimum global. Biaya operasi SPPG, distribusi makanan matang, perubahan harga dan modal kerja belum dihitung. Pemeliharaan satelit mengikuti isian tarif bila ada.
4. Pasokan antarpulau dibatasi pada koridor [Bolok–Hansisi](https://www.asdp.id/siaran-pers/resmi-berlaku-asdp-terapkan-e-ticketing-pada-5-pelabuhan-di-nusa-tenggara-timur) dengan sambungan darat kedua sisi. Garis laut menghubungkan titik pelabuhan dan tidak menunjukkan lintasan navigasi. Penentuan moda otomatis memakai tarif per wilayah sesuai rute fisik. Estimasi drone memakai [muatan 30 kg](https://www.dji.com/flycart-30/specs) per penerbangan per satelit dengan jumlah pengiriman yang sama. Ketersediaan armada, biaya nyata, jadwal, kelayakan terbang dan rantai dingin belum terkonfirmasi.

Jalankan `node planner/prepare-boundaries.cjs <folder-330-id53-geojson>` bila koordinat atau batas berubah. Jalankan `node planner/prepare-routes.cjs` setelah perubahan jaringan jalan atau koordinat. Kedua indeks sudah disertakan. Setelah mengubah algoritma jaringan, jalankan `node planner/generate.cjs` dan `node planner/project.cjs --automatic-only`. Proyeksi disimpan berdasarkan hash tanpa mengubah SQLite. Arsip dengan pengalihan manual tetap memakai network-v3. Untuk memproses arsip juga, jalankan `node planner/project.cjs`.

### Audit akses SD

Network-v6 mempertahankan sekolah yang sudah terlayani, lalu mencoba menambah SD dengan sisa kapasitas, mengalihkan pasokan satelit secara utuh dan membandingkan lokasi baru. Urutan keputusan mengikuti cakupan murid, jumlah sekolah, lalu biaya simulasi lima tahun. Sebuah SPPG tambahan harus melayani setidaknya dua SD yang tertunda dan membawa beban total di atas kapasitas satelit. Perpindahan satelit ke SPPG tambahan harus memperpendek jalur pasokan tanpa menaikkan ongkos bulanan. Lihat `analysis.comparisons[].extension` untuk alternatif yang cakupannya berbeda.

Untuk bagian akhir perjalanan, [Rupabumi Indonesia, ruas jalan](https://geoservices.big.go.id/rbi/rest/services/BASEMAP/Rupabumi_Indonesia/MapServer/547) memberi opsi jalan kaki bagi SD yang desa resminya cocok dengan poligon unik. Celah dari titik SD ke jalur maksimal 250 m, ujung atau simpang jalur ke jalan kendaraan maksimal 5 m. Semua celah ikut dalam batas 500 m jalan kaki dan 20 menit perjalanan. Titik seperti ini tetap memerlukan konfirmasi lapangan. Atlas tidak menempatkan dapur di titik yang hanya terhubung lewat jalur kaki.

Audit citra berjalan terpisah. [OpenAerialMap](https://openaerialmap.org/legal/) menyediakan katalog citra. Skrip memilih citra satelit CC BY 4.0, memeriksa ketersediaan piksel dan mencari pita terang sepanjang sekitar 60 m. Sedikitnya 16 dari 21 sampel harus menunjukkan kontras terhadap kedua sisi. Hasil dibandingkan dengan ruas BIG dalam 12 m dan dua garis pembanding yang bergeser 40 m. Pematang, atap dan jalan beraspal bisa memunculkan sinyal serupa. Ketiadaan sinyal juga tidak membuktikan ketiadaan jalan. Citra dan posisi arsip hanya menentukan urutan survei.

Untuk mengulang audit lokal gunakan direktori privat yang berisi `network-v5.json` (rencana pembanding), `before.json` (arsip sebelum koreksi ODS) dan `locations.jsonl`. Gunakan direktori terpisah untuk setiap snapshot. Python memerlukan NumPy, SciPy, rasterio, affine 3 dan Shapely 2. Perintah pertama memerlukan jaringan bila cache belum lengkap. Setelah data jalan atau daftar koordinat berubah, perbarui sambungan BIG sebelum menyiapkan matriks rute.

```powershell
$dir = 'storage/app/private/school-check/2027-01-01'
python planner/fetch_access.py $dir
node planner/rbi-access.cjs $dir
node planner/prepare-routes.cjs
node planner/generate.cjs
node planner/project.cjs
python planner/check_old_positions.py $dir ../outputs/ntt-boundaries
python planner/satellite_audit.py $dir
python planner/report_access.py $dir storage/app/default.json ../outputs
python planner/test_satellite_audit.py
```

## Mengukur jarak di peta

Pilih **Ukur** di sebelah **Tabel**. Klik titik awal A dan tujuan B pada peta, penanda, atau daftar lokasi. Klik berikutnya mengganti B. Gunakan tombol panah dua arah untuk membalik perjalanan, bidik untuk melihat kedua titik, dan Esc untuk keluar. Pengukuran bersifat sementara dan tidak mengubah rencana.

- Garis putus-putus menunjukkan jarak lurus antarkoordinat. Garis biru mengikuti rute kendaraan terpendek pada jaringan jalan OpenStreetMap lokal. Penanda **Acuan desa** menunjukkan posisi perkiraan SPPG.
- Jarak lewat jalan hanya mencakup bagian berkendara. Estimasi waktu menjumlahkan perjalanan kendaraan pada 20 km/jam dan akses lurus dari kedua titik ke jalan terdekat pada 4 km/jam, dibulatkan ke atas ke menit penuh. Akses kaki perlu diperiksa di lapangan.
- Alat ukur mengasumsikan mobil berbobot total 2 ton. Bila rute melewati ruas dengan batas bobot numerik, panel menampilkan batas terendah yang tercatat. Perhitungan untuk truk logistik tetap terpisah. Periksa kondisi dan rambu di lapangan.
- Atlas mengikuti arah ruas dan pembatasan akses yang tercatat. Perhitungan belum mencakup larangan belok, lalu lintas langsung, dan penyeberangan. Jika satu titik berjarak lebih dari 250 m dari ruas yang memenuhi syarat atau tidak ada jalur terhubung, hanya jarak lurus yang ditampilkan.

`npm run build` membuat jaringan terkompresi di `public/studies/measure-ntt.bin` beserta manifesnya. Browser memuatnya saat pasangan titik pertama dipilih dan menghitung rute di Web Worker. Jalankan `npm test` untuk uji algoritma dan `node tests/measure.cjs` untuk uji interaksi di browser dengan Playwright.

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

Gunakan SQLite dengan ekstensi pdo_sqlite. Untuk mengubah UI, jalankan `npm run dev` di terminal terpisah saat Laravel berjalan. Setelah selesai, jalankan `npm run build` dan `npm test`.

Pengujian lokal berikut memerlukan Playwright dan Chromium, aset yang sudah dibangun serta SQLite berisi rencana otomatis 1 dan arsip 2. Setiap perintah memakai salinan database pada server loopback sementara.

- `node tests/roundtrip.cjs` menguji simpan, muat ulang, pratinjau bobot dan tarif daerah.
- `node tests/roundtrip.cjs --review` memeriksa validasi, Loaholu, CSV, arsip dan akses kaki.
- `node tests/roundtrip.cjs --browser-suite` memeriksa peta, antarmuka responsif, anggaran dan pengukuran.

## Data dan alur

- `planner/source` berisi salinan fungsi, koordinat, data peserta didik, dan data jalan versi Atlas lokal. Pembaruan sumber dilakukan terpisah dari proyek HTML.
- `planner/map.cjs` membuat ubin vektor, batas wilayah, label dan relief lokal. Jalan dan sungai berasal dari OpenStreetMap melalui Geofabrik (ODbL), wilayah dari geoBoundaries dan BPS/WFP/OCHA (CC BY 3.0 IGO), relief dari Mapzen.
- `planner/generate.cjs` menghitung alokasi, klaster, investasi dan audit se-NTT menggunakan mesin Atlas. Tanpa argumen hasilnya untuk data awal. Opsi `--json` menerima parameter melalui stdin dan mengeluarkan hasil untuk Laravel.
- `AtlasController` memvalidasi parameter dan memanggil Node.js secara sinkron. **Terapkan & hitung ulang** menyimpan versi baru di `atlas_plans`. Pratinjau biaya memakai jumlah dan lokasi dapur saat ini serta mempertahankan tarif wilayah.
- `/peta` membuka hasil terbaru tanpa pengalihan manual. Tautan `?plan=...` tetap bisa membuka arsip. **Buka hasil utama** kembali ke hasil terbaru dengan wilayah yang sama. Simulasi B3 dan B5 melewati batas dasar 3 km dan 20 menit. Titik desa, rute, pengiriman bersamaan, jumlah murid estimasi, kapasitas dan biaya perlu diverifikasi.

## Peta dan alat perencanaan

Peta utama memakai React, Inertia, dan MapLibre. Lapisan SPPG eksisting aktif sejak awal. Cokelat menunjukkan SPPG eksisting dan ungu menunjukkan usulan. Angka kecil berwarna cokelat adalah kelompok unit. Tanda +1 pada kode menandai unit lain di koordinat acuan yang sama. Klik titik untuk membukanya. Garis putus-putus menunjukkan hubungan pasok dan garis penuh menunjukkan layanan ke SD. SPPG di luar kabupaten atau kecamatan bisa ikut tampil bila melayani wilayah terpilih.

Gunakan tombol **Perluas peta** untuk menyembunyikan direktori. Tekan `/` untuk mencari lokasi. Geser pemisah direktori di layar lebar, atau fokuskan pemisah dan gunakan tombol panah kiri dan kanan. Klik dua kali atau tekan Enter untuk mengembalikan lebar awal. Browser menyimpan lebar pilihan di perangkat ini. Mengubah lebar panel tidak menggeser pusat, skala, atau penanda peta. Saat memilih sebuah lokasi, Atlas memperhitungkan ruang yang terlihat untuk menampilkan titik dan jaringannya.

Tombol **Tabel** di samping **Lapisan** atau tombol `T` membuka hasil filter dari bawah, termasuk ketika direktori disembunyikan. Gunakan **Perbesar tabel** untuk tampilan penuh. Pencarian mengikuti direktori. Tombol bidik memfokuskan peta dan tombol CSV mengunduh semua halaman hasil. Tekan `Esc` untuk menutup.

Pilih satelit atau SPPG dan buka tab **Jaringan** untuk melihat hubungan layanannya di peta. Pilih baris sekolah atau kode satelit untuk menelusuri lokasi terkait. Tombol kembali di panel mengembalikan pilihan sebelumnya. Pada ponsel, panel dapat diperbesar dari bawah. Jarak lurus menghubungkan koordinat acuan dan tidak memperhitungkan jalur jalan.

Arahkan kursor ke daftar untuk melihat posisi lokasi tanpa menggeser peta. Pilih **Semua layanan** untuk meninjau jenis layanan, klaster gabungan, dan rute pasok. Jumlah di setiap opsi mengikuti wilayah, fase dan pencarian. Satu lokasi dapat muncul di beberapa kelompok. **Detail lengkap**, tarif, dan analisis lanjutan terbuka di panel samping. Saat panel ditutup, peta utama, pencarian dan filter tetap aktif. Alat khusus di dalam panel menggunakan Blade dan Leaflet. Untuk perangkat tanpa WebGL, [peta alternatif](http://127.0.0.1:8127/kajian/peta) tetap tersedia secara terpisah.

- Peta dilengkapi direktori sekolah, satelit dan SPPG, titik survei bersama, prioritas, dan ekspor.
- Analisis memuat pemeriksaan irisan, pasangan pusat berdekatan, parameter klaster, bobot prioritas, rute 3T dan akses jalan.
- Anggaran memuat fase, alokasi per wilayah, biaya satuan, tarif logistik dan usulan lintas pulau.
- Ikhtisar wilayah memuat direktori administratif dari 22 kabupaten/kota. Ada 268 entri SPPG pada data asal. Hanya 266 unit memiliki titik acuan. Dua entri lain tetap tersedia di direktori administratif.
- Saat perubahan tarif atau parameter diterapkan, gunakan **Terapkan & hitung ulang** di panel. Laravel menghitung ulang satu provinsi dan menyimpan hasil di SQLite. Perubahan di Pengaturan utama dan di panel lanjutan disimpan secara terpisah.

## Analisis lokasi dan Anggaran

Pilih **Anggaran → Logistik** untuk melihat biaya bulanan pengiriman ke dapur satelit dan perawatan jika tarifnya terisi. Subtotal hanya mencakup satelit dengan estimasi. Berat bahan baku juga mencakup satelit yang aksesnya belum diperiksa. Gunakan **Cek akses** untuk menampilkan satelit tanpa tarif terhitung di peta, daftar dan CSV. Di **Ikhtisar NTT**, pilih nilai logistik kabupaten untuk membuka rincian di peta.

**Tarif wilayah** dan **Rincian wilayah dan lintas pulau** berlaku untuk semua fase di wilayah terpilih. Usulan penyeberangan ditampilkan terpisah dari subtotal rencana. Untuk membandingkan hasilnya dengan rencana lama, buka **Pengaturan → Rencana aktif**.

Gunakan **Peta**, **Analisis**, dan **Anggaran** untuk berganti mode pada peta yang sama. Penanda terpilih, posisi, lapisan dan jaringan tetap aktif. Di layar kecil, pilih mode dari menu navigasi, lalu tekan ikon pencarian untuk menampilkan filter. Pilih **Lapisan** untuk mengubah peta dasar menjadi terang atau gelap. Klik SPPG eksisting atau SD di legenda untuk mengatur visibilitasnya saat tersedia.

Pilih **Ringkasan** untuk melihat indikator dan **Daftar** untuk menelusuri lokasi di panel kiri. Daftar Analisis menampilkan skor. Daftar Anggaran menampilkan investasi dan total kumulatif, atau berat dan ongkir bulanan di Logistik. Klik nama untuk membuka detail di kanan atau gunakan tombol bidik untuk melihat jaringan. Tombol `Esc` menutup panel aktif.

### Titik survei bersama

Di Peta → Klaster, pilih **Semua layanan → Satelit gabungan**. Cari salah satu kode asal, nama SD atau NPSN. Misalnya `/peta?cari=K1321` membuka rute gabungan Wundut dan Loku Lalang pada data awal. Tab Jaringan memperbesar rute sekolah. Tombol Fokus di peta menyertakan pemasok.

Setelah penempatan awal, Atlas memeriksa kelompok dua dan tiga klaster siap di pulau yang sama. Pencarian dibatasi pada simpul jalan yang dipetakan dalam radius setiap SD. Perhitungan menghormati arah jalan dan memperkirakan waktu dari simpul ke tiap sekolah secara terpisah, dengan kecepatan 20 km/jam di jalan dan 4 km/jam pada akses akhir sampai 250 m. Batas model 20 menit menyisakan cadangan 10 menit. Waktu ini tidak mencakup tur beberapa sekolah, bongkar muat, atau gangguan aktual. Rute hanya digambar mengikuti jalan untuk titik survei baru. Garis pasok putus-putus menunjukkan hubungan ke SPPG.

Satu gabungan dibatasi 600 porsi dan batas jarak pasok. Untuk memindahkan beban ke salah satu SPPG asal, harus ada jalur darat terhubung di data jalan dan kapasitas awal yang cukup. Kapasitas yang dilepas oleh gabungan lain tidak digunakan kembali pada putaran yang sama. Kelompok dengan data murid estimasi, status tertunda atau koordinat meragukan dikecualikan. Wilayah dan tarif mengikuti titik asal terdekat sampai ada hasil survei lahan.

Atlas memilih kombinasi dengan penghematan investasi terbesar di antara kandidat yang diuji. Jika penghematan sama, sistem mengutamakan perpindahan porsi yang lebih sedikit, lalu jumlah waktu rute terlama yang lebih pendek. Tiap kelompok kandidat yang saling bersaing dibatasi 50.000 langkah pencarian. Hasil metode pasangan lama menjadi batas bawah penghematan. Gabungan dengan biaya logistik lengkap tidak boleh menaikkan jumlah biaya bulanan. Ongkir yang belum diketahui tetap perlu diperiksa tersendiri. Hasil ini adalah simulasi terbatas pada data jalan dan kandidat yang tersedia.

### Optimasi dan pemeriksaan lapangan

Di **Peta → Klaster → Semua layanan**, pilih satelit gabungan, perubahan pemasok, atau rute pasok yang perlu diperiksa. Di tab **Sekolah**, pilih **Belum dialokasikan** untuk memeriksa cakupan layanan. Gunakan **Ekspor** untuk mengunduh hasil filter. Status tersebut tidak membuktikan apakah suatu sekolah sudah menerima MBG.

Perhitungan berjalan saat rencana baru disimpan. Untuk rencana lama, jalankan `node planner/project.cjs` setelah memperbarui mesin, lalu `npm run build`. Proyeksi `network-v3` disimpan terpisah menurut hash rekaman SQLite. Data asli tetap tersedia melalui `/plans/{id}?original=1`. Pengujian peramban untuk fitur ini ada di `tests/optimization.cjs`.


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
