# Paket Konversi Nilai Akademik Antarnegara

Paket berisi konfigurasi YAML untuk 12 negara dan mesin konversi Python yang
membaca konfigurasi secara otomatis. Menambah negara baru cukup dengan
menambah satu berkas YAML, tanpa mengubah kode inti.

## Isi Paket
- configs/            : 12 berkas YAML (CN, JP, KR, DE, NL, GB, US, IN, MY, SA, FR, AU)
- converter.py        : mesin konversi
- input_contoh.csv    : contoh masukan batch
- hasil_konversi.csv  : contoh keluaran hasil uji coba
- requirements.txt    : dependensi

## Instalasi
    pip install -r requirements.txt

## Cara Pakai
Konversi satu nilai:
    python converter.py --country CN --level SD --value 85
    python converter.py --country DE --level SMA --value 2.0
    python converter.py --country GB --level SMA --value A

Konversi batch (kolom CSV: negara, jenjang, nilai):
    python converter.py --batch input_contoh.csv --out hasil_konversi.csv

## Metode
- anchored     : berjangkar batas lulus (China ke Indonesia)
- proportional : proporsional penuh
- bavarian     : Modified Bavarian Formula (asing ke skala Jerman)
- german_to    : skala Jerman ke 0-100 Indonesia
- band         : pemetaan huruf/peringkat (A-F, 1-9, A*-U)

## Status
- resmi    : hanya Modified Bavarian (KMK Jerman)
- estimasi : metode proporsional/berjangkar dari skala resmi
Setiap keluaran memuat status dan sumber.

## Menambah Negara Baru
1. Salin berkas di configs/, ubah kode negara, skala, dan formula.
2. Tandai status dan cantumkan sumber.
3. Jalankan converter.py untuk menguji. Kode inti tidak perlu diubah.

## Catatan
Hasil bersifat rujukan, bukan keputusan final penempatan. Batas lulus dapat
berbeda antarsekolah dan antarjenjang.
