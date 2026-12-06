# Grade Conversion Engine

Mesin konversi deterministik untuk nilai akademik antarnegara. Konfigurasi negara
disimpan dalam YAML; mesin Python menghitung hasil dan mengembalikan jejak formula.

> **Penting:** hasil berstatus `estimasi` adalah estimasi matematis, bukan keputusan
> penyetaraan resmi. Label `resmi` hanya boleh digunakan setelah sumber primer,
> cakupan jenjang, formula, dan otoritas penerbit diverifikasi. Keberadaan nama
> lembaga pada kolom sumber saja tidak membuktikan pengesahan formula.

## Prinsip arsitektur

1. AI/OCR hanya mengekstrak data transkrip (negara, jenjang, mata pelajaran, nilai).
2. Python adalah satu-satunya komponen yang menghitung ekuivalensi.
3. YAML menyimpan skala, batas, metode, sumber, dan status metodologi.
4. Hasil menyertakan formula, versi metodologi, serta status kelulusan.
5. Jika aturan kelulusan tidak tersedia, mesin mengembalikan
   `lulus: null` / `status_kelulusan: tidak_ditetapkan`, bukan menebak.

## Isi paket

- `configs/`: konfigurasi 12 negara.
- `converter.py`: mesin konversi.
- `input_contoh.csv`: contoh input batch.
- `hasil_konversi.csv`: contoh output historis; jalankan ulang untuk menghasilkan
  output sesuai versi mesin saat ini.
- `tests/`: pengujian unit.

## Instalasi

```bash
python -m pip install -r requirements.txt
```

## Penggunaan

Satu nilai:

```bash
python converter.py --country CN --level SD --value 85
python converter.py --country DE --level SMA --value 2.0
python converter.py --country GB --level SMA --value A
```

Batch CSV (kolom wajib: `negara,jenjang,nilai`):

```bash
python converter.py --batch input_contoh.csv --out hasil_konversi.csv
```

Setiap baris batch diproses secara independen. Kesalahan pada satu baris dicatat
pada kolom `error` dan tidak menghentikan baris lainnya. Exit code 1 menandakan
ada baris yang gagal.

Jalankan pengujian:

```bash
python -m unittest discover -s tests -v
```

## Metode yang tersedia

- `anchored`: pemetaan dengan titik jangkar batas lulus.
- `proportional`: pemetaan linear seluruh rentang.
- `german_to`: pemetaan skala Jerman berdasarkan batas lulus yang dikonfigurasi.
- `bavarian`: formula konversi ke skala Jerman 1–4.
- `band`: pemetaan kategori/huruf ke angka target.

## Kontrak konfigurasi

Setiap file YAML memiliki `country` dan `levels`. Setiap jenjang menetapkan
`method`, `scale`, `target` (sesuai metode), `status`, dan `source`.
Jenjang dapat menggunakan `extends` untuk mewarisi konfigurasi induk.

Untuk metode `band`, gunakan `bands` untuk pemetaan nilai. Gunakan
`pass_bands` atau `fail_bands` hanya jika kriteria kelulusan benar-benar
didukung sumber. Tanpa keduanya, status kelulusan dibiarkan tidak ditetapkan.

## Batasan dan tata kelola metodologi

- Rentang input numerik divalidasi; nilai di luar skala ditolak, bukan diekstrapolasi.
- Formula matematis tidak dengan sendirinya menjadi bukti ekuivalensi akademik.
- Skala dan batas lulus dapat berbeda menurut institusi, wilayah, mata pelajaran,
  program, dan tahun akademik.
- Sebelum menambah atau menaikkan status suatu metodologi menjadi `resmi`,
  dokumentasikan URL sumber primer, nama dokumen, tahun/versi, halaman atau
  bagian yang relevan, jenjang yang dicakup, dan tanggal verifikasi.
- Output adalah bahan bantu evaluasi; keputusan akhir memerlukan verifikasi
  manusia dan kebijakan otoritas pendidikan yang berwenang.

## Status rilis

Versi ini memperkuat validasi input, pewarisan konfigurasi, penanganan error
batch, dan transparansi status kelulusan. Integrasi antarmuka web dengan mesin
Python masih merupakan tahap berikutnya: sampai integrasi tersebut selesai,
jangan menganggap hasil AI pada `index.html` menggunakan formula YAML.
