# Grade Conversion Engine

Mesin konversi deterministik untuk mengubah nilai akademik antarnegara. Metodologi negara disimpan sebagai file YAML, sedangkan perhitungan dilakukan oleh Python. Aplikasi web menggunakan konfigurasi yang sama agar aturan yang ditampilkan dan hasil hitung tidak dibuat secara terpisah.

> Prinsip utama: YAML mendefinisikan metodologi, Python menjalankan perhitungan, dan aplikasi menampilkan hasil beserta status serta sumbernya. Jangan menaruh rumus konversi terpisah di JavaScript.

## 1. Arsitektur dan alur aplikasi

### Mode aplikasi

- **Smart Document:** Gemini Vision digunakan untuk membaca dan mengekstrak informasi transkrip. AI tidak boleh menghitung nilai konversi atau menentukan predikat.
- **Manual Mode:** pengguna memasukkan mata pelajaran dan nilai sendiri. Mode ini dapat berjalan tanpa AI/API key.
- Jika konfigurasi negara/jenjang tidak tersedia, aplikasi dapat menawarkan aturan manual dan memberi label hasil sebagai `manual_tidak_terverifikasi`.

### Alur YAML negara

1. Pengguna memilih negara, jenjang, dan nilai pada aplikasi.
2. Aplikasi memuat konfigurasi negara dari `configs/{KODE}.yaml` atau katalog yang dibangun dari konfigurasi tersebut.
3. Python `converter.py` memvalidasi kode negara dan jenjang, menyelesaikan konfigurasi `extends`, lalu menjalankan metode konversi.
4. Python mengembalikan nilai konversi, rumus, status kelulusan, status metodologi, sumber, dan versi metodologi.
5. Aplikasi menampilkan hasil. Aplikasi tidak boleh mengganti hasil hitung Python dengan perhitungan lain.

### Dua mesin Python

| File | Kegunaan |
|---|---|
| `converter.py` | Mesin utama untuk konfigurasi negara berbasis YAML di folder `configs/`, serta fallback manual sederhana melalui `konversi_manual()`. |
| `manual_engine.py` | Mesin aturan Manual Mode yang lebih fleksibel: tabel, linear, anchored, multipoint, piecewise, formula, interval, dan weighted. |

Kedua mesin tersebut memiliki format konfigurasi berbeda. Jangan menyalin format `manual_engine.py` ke YAML negara tanpa mengadaptasi strukturnya ke skema `converter.py`.

## 2. Struktur folder

```text
Konversi/
├── README.md
├── converter.py
├── manual_engine.py
├── generate_country_library.py
├── requirements.txt
├── input_contoh.csv
├── configs/
│   ├── AU.yaml
│   ├── CN.yaml
│   ├── DE.yaml
│   └── ... (satu file per negara)
└── tests/
    ├── test_converter.py
    └── test_manual_engine.py
```

- `configs/`: sumber utama konfigurasi negara.
- `converter.py`: membaca YAML dan menghitung konversi negara.
- `manual_engine.py`: menjalankan aturan khusus yang dimasukkan pengguna pada Manual Mode.
- `generate_country_library.py`: membangun `data/country-library.json` untuk katalog negara pada aplikasi.
- `tests/`: pengujian mesin konversi.

## 3. Cara membuat atau mengubah YAML negara

### 3.1 Penamaan file dan kode negara

Buat satu file YAML untuk setiap negara di dalam folder `configs/`. Gunakan kode negara dua huruf sebagai nama file dan nilai `country`, misalnya:

- `CN.yaml` → `country: CN`
- `DE.yaml` → `country: DE`
- `US.yaml` → `country: US`

Kode pada YAML harus unik. `converter.py` menolak kode negara kosong atau duplikat.

### 3.2 Kerangka konfigurasi

Berikut kerangka umum. Ganti nilai contoh dengan metodologi yang sudah memiliki dasar dan sumber yang dapat diperiksa.

```yaml
metadata:
  methodology_name: "Nama Metodologi"
  version: "1.0"
  status: pending_approval
  prepared_by: "Nama instansi/tim penyusun"
  verified_by: null
  sources:
    - "Nama dokumen atau sumber resmi"

country: XX
name: Nama Negara

levels:
  SMA:
    scale:
      min: 0
      max: 100
      pass: 60
      direction: asc
    target:
      min: 0
      max: 100
      pass: 75
    method: anchored
    status: estimasi
    source: "Nama sumber metodologi"
    precision: 2
    version: "1.0"
```

### 3.3 Arti field metadata

| Field | Arti dan cara mengisi |
|---|---|
| `methodology_name` | Nama metodologi yang mudah dikenali. |
| `version` | Versi konfigurasi/metodologi, misalnya `1.0`. Naikkan ketika aturan berubah secara substantif. |
| `status` | Status tata kelola: `draft`, `pending_approval`, `verified`, `rejected`, atau `archived`. |
| `prepared_by` | Pihak yang menyiapkan konfigurasi. Wajib ada untuk generator katalog. |
| `verified_by` | Pihak yang benar-benar memverifikasi. Harus `null` kecuali statusnya `verified`. |
| `verification_date` | Tanggal verifikasi jika memang telah dilakukan. Gunakan format `YYYY-MM-DD`. |
| `sources` | Daftar sumber metodologi. Generator katalog mensyaratkan minimal satu entri. |

Status `metadata.status` berbeda dengan `status` pada masing-masing jenjang:

- `metadata.status` adalah status persetujuan/verifikasi konfigurasi untuk tata kelola dan katalog.
- `levels.<JENJANG>.status` adalah status metodologi yang diteruskan ke hasil konversi, misalnya `estimasi` atau `terverifikasi`.

Jangan mengubah konfigurasi menjadi `verified` hanya karena tes Python berhasil. Tes membuktikan kode berjalan, bukan membuktikan kesetaraan akademik. Status verifikasi harus didasarkan pada pemeriksaan metodologi oleh pihak berwenang.

## 4. Jenjang, pewarisan, dan rentang nilai

Setiap jenjang didefinisikan di bawah `levels`. Nama jenjang adalah identifier yang dipakai aplikasi dan Python. Contoh yang digunakan di konfigurasi saat ini antara lain `SD`, `SMP`, `SMA`, dan `PT`.

### Field `scale`

Dipakai untuk metode numerik:

- `min`: nilai minimum pada sistem asal.
- `max`: nilai maksimum pada sistem asal.
- `pass`: ambang lulus pada sistem asal. Opsional untuk metode yang tidak memerlukan status kelulusan.
- `direction`: `asc` jika angka lebih tinggi berarti hasil lebih baik; `desc` jika angka lebih rendah berarti hasil lebih baik.

### Field `target`

Menjelaskan skala hasil:

- `min`: nilai minimum pada skala tujuan.
- `max`: nilai maksimum pada skala tujuan.
- `pass`: batas lulus pada skala tujuan, digunakan oleh formula yang memerlukannya.
- `predicates`: opsional, berisi ambang label/predikat pada skala hasil. Predikat tidak akan ditebak jika field ini tidak tersedia.

### Pewarisan dengan `extends`

Gunakan `extends` jika jenjang lain memang menggunakan aturan yang sama. Contoh:

```yaml
levels:
  SMP:
    scale:
      min: 0
      max: 100
      pass: 60
      direction: asc
    target:
      min: 0
      max: 100
      pass: 75
    method: anchored
    status: estimasi
    source: "Sumber metodologi"

  SMA:
    extends: SMP

  PT:
    extends: SMP
    target:
      min: 0
      max: 100
      pass: 70
```

Konfigurasi `SMA` mewarisi semua field dari `SMP`. Konfigurasi `PT` mewarisi aturan `SMP`, lalu mengganti `target.pass` menjadi 70. Field lokal menimpa field yang diwarisi.

Gunakan pewarisan hanya jika aturan benar-benar sama. Jika skala, ambang lulus, atau metodologi berbeda, tulis konfigurasi lengkap untuk jenjang tersebut. Python menolak parent yang tidak ditemukan dan siklus pewarisan.

## 5. Metode konversi yang didukung converter.py

### 5.1 `anchored` — pemetaan berdasarkan batas lulus

Cocok untuk pemetaan dengan titik acuan batas lulus. Untuk skala ascending, nilai pada batas lulus sumber dipetakan ke batas lulus target, dan nilai maksimum sumber dipetakan ke maksimum target.

```yaml
levels:
  SMA:
    scale:
      min: 0
      max: 100
      pass: 60
      direction: asc
    target:
      min: 0
      max: 100
      pass: 75
    method: anchored
    status: estimasi
    source: "Sumber yang digunakan"
```

Untuk arah `asc`, rumusnya:

`T = target_pass + (A - source_pass) / (source_max - source_pass) × (target_max - target_pass)`

Untuk arah `desc`, nilai pada batas lulus sumber dipetakan ke batas lulus target, dan nilai minimum sumber menjadi maksimum target. Pastikan `source_pass` berada dalam rentang yang valid dan `direction` diatur dengan benar.

### 5.2 `proportional` — pemetaan linear seluruh rentang

Metode ini memetakan seluruh rentang sumber ke seluruh rentang tujuan. Metode ini tidak menggunakan ambang lulus untuk menghitung nilai konversi.

```yaml
levels:
  SMA:
    scale:
      min: 0
      max: 4
      direction: asc
    target:
      min: 0
      max: 100
    method: proportional
    status: estimasi
    source: "Sumber yang digunakan"
```

Untuk arah `desc`, atur `direction: desc`. Nilai minimum sumber akan dipetakan ke maksimum target, dan sebaliknya.

### 5.3 `german_to` — pemetaan skala Jerman descending

Metode ini mensyaratkan skala sumber descending, dengan `scale.min`, `scale.max`, dan `scale.pass`, serta `target.max` dan `target.pass`.

```yaml
levels:
  SMA:
    scale:
      min: 1
      max: 6
      pass: 4
      direction: desc
    target:
      min: 0
      max: 100
      pass: 75
    method: german_to
    status: terverifikasi
    source: "Dokumen metodologi yang digunakan"
```

### 5.4 `bavarian` — formula skala Jerman 1–4

Metode ini memakai skala sumber ascending dan batas lulus sumber. Hasilnya merupakan skala Jerman 1–4, bukan skala 0–100.

```yaml
levels:
  SMA:
    scale:
      min: 0
      max: 100
      pass: 50
      direction: asc
    method: bavarian
    status: estimasi
    source: "Dokumen metodologi yang digunakan"
```

### 5.5 `band` — pemetaan kategori atau huruf

Gunakan metode ini saat nilai asal berbentuk kategori seperti A, B, C atau grade lain yang tercantum pada tabel. Setiap key di `bands` harus sama dengan nilai yang mungkin diterima aplikasi.

```yaml
levels:
  SMA:
    method: band
    bands:
      A: 95
      B: 85
      C: 75
      D: 65
      E: 50
    fail_bands:
      - E
    pass_bands:
      - A
      - B
      - C
      - D
    status: estimasi
    source: "Dokumen tabel konversi"
```

- `bands` memetakan label sumber ke angka tujuan.
- `fail_bands` menandai kategori yang pasti tidak lulus.
- `pass_bands` menandai kategori yang pasti lulus.
- Jika sebuah kategori tidak ada di kedua daftar tersebut, status kelulusannya menjadi tidak ditetapkan.
- Nilai yang tidak ditemukan pada `bands` akan ditolak.

**Catatan:** metode `band` mengembalikan angka hasil dan tidak menghitung status lulus dari `scale.pass`. Gunakan `fail_bands` dan/atau `pass_bands` untuk menyatakan status kelulusan kategori secara eksplisit.

## 6. Predikat pada skala tujuan

Python tidak lagi menggunakan ambang A–E generik. Predikat hanya muncul jika konfigurasi YAML mendefinisikan ambangnya. Letakkan di `target.predicates` agar jelas bahwa ambang tersebut berlaku pada skala hasil:

```yaml
target:
  min: 0
  max: 100
  pass: 75
  predicates:
    A: 90
    B: 80
    C: 70
    D: 60
```

Dengan contoh di atas, hasil 85 mendapat predikat B, hasil 65 mendapat D, dan hasil di bawah ambang terendah tidak mendapat predikat. Angka tersebut hanya contoh struktur, bukan rekomendasi ambang resmi. Masukkan hanya ambang yang didukung kebijakan atau dokumen untuk negara dan jenjang terkait.

## 7. Presisi dan pembulatan

Field `precision` mengatur jumlah angka desimal hasil konversi. Jika tidak diisi, `converter.py` menggunakan 2 angka desimal.

```yaml
precision: 2
```

Mesin memakai pembulatan `ROUND_HALF_UP`. Contohnya, 2.345 dibulatkan menjadi 2.35 pada presisi dua angka desimal.

## 8. Contoh konfigurasi lengkap untuk negara baru

Contoh berikut menunjukkan bentuk file yang dapat dipakai sebagai titik awal. Angka dan sumber bersifat ilustratif dan harus diganti dengan data yang sudah diverifikasi.

```yaml
metadata:
  methodology_name: "XX Secondary Grade Mapping"
  version: "1.0"
  status: draft
  prepared_by: "Tim penyusun"
  verified_by: null
  sources:
    - "Cantumkan judul dokumen, penerbit, tahun, dan tautan atau referensi"

country: XX
name: Contoh Negara

levels:
  SMA:
    scale:
      min: 0
      max: 100
      pass: 60
      direction: asc
    target:
      min: 0
      max: 100
      pass: 75
      predicates:
        A: 90
        B: 80
        C: 70
        D: 60
    method: anchored
    status: estimasi
    source: "Nama dokumen sumber, tahun, halaman/bagian"
    precision: 2
    version: "1.0"

  SMP:
    extends: SMA
```

Sebelum menyalin konfigurasi untuk jenjang lain, pastikan aturan tersebut memang berlaku untuk jenjang itu. Jangan menganggap semua jenjang atau institusi dalam suatu negara mempunyai sistem nilai yang sama.

## 9. Manual Mode: format aturan berbeda

Jika YAML negara tidak tersedia, aplikasi dapat menyediakan aturan manual. Ada dua antarmuka Python yang perlu dibedakan.

### 9.1 Fallback sederhana di converter.py

Method `Konverter.konversi_manual(code, level, nilai, spec)` mendukung:

**Tabel:**

```json
{
  "method": "table",
  "table": {"A": 95, "B": 85, "C": 75}
}
```

**Proportional:**

```json
{
  "method": "proportional",
  "scale": {"min": 0, "max": 100, "direction": "asc"},
  "target": {"min": 0, "max": 100},
  "precision": 2
}
```

**Anchored:**

```json
{
  "method": "anchored",
  "scale": {"min": 0, "max": 100, "pass": 60, "direction": "asc"},
  "target": {"min": 0, "max": 100, "pass": 75},
  "precision": 2
}
```

Hasil metode ini diberi status `manual_tidak_terverifikasi`.

### 9.2 Mesin fleksibel manual_engine.py

Fungsi `convert(value, rule)` menggunakan field `kind`, bukan `method`. Jenis aturan yang tersedia di kode saat ini:

| `kind` | Struktur utama | Kegunaan |
|---|---|---|
| `table` | `table` | Pemetaan nilai/grade melalui tabel. |
| `linear` | `source_scale`, `target_scale` | Pemetaan linear seluruh rentang. |
| `anchored` | `anchors` | Interpolasi tepat dua titik acuan. |
| `multipoint` | `points` | Interpolasi tiga atau lebih titik acuan. |
| `piecewise` | `segments` | Aturan berbeda pada rentang nilai yang berbeda. |
| `formula` | `formula`, `source_scale`, `target_scale` | Rumus khusus yang diproses parser aman. |
| `interval` | `intervals` | Pemetaan rentang nilai ke angka hasil tetap. |
| `weighted` | `components` | Rata-rata tertimbang dari beberapa komponen. |

Contoh aturan `multipoint`:

```json
{
  "kind": "multipoint",
  "points": [
    {"source": 0, "target": 40},
    {"source": 60, "target": 70},
    {"source": 100, "target": 100}
  ],
  "precision": 2,
  "source": "Aturan pengguna"
}
```

Contoh formula:

```json
{
  "kind": "formula",
  "source_scale": {"min": 0, "max": 100, "pass": 60},
  "target_scale": {"min": 0, "max": 100},
  "formula": "75 + (A - pass) / (max - pass) * 25",
  "precision": 2
}
```

Parser formula hanya menerima operasi dan fungsi yang diizinkan. Jangan menggunakan `eval()` atau `exec()` untuk menjalankan input pengguna. Hasil aturan manual tetap berstatus `manual_tidak_terverifikasi`.

## 10. Menambahkan field baru: perhatikan dukungan Python dan aplikasi

Menambahkan field ke YAML saja belum tentu membuat field tersebut berpengaruh pada hasil.

- Field yang dipakai `converter.py` harus dibaca dan divalidasi oleh mesin Python.
- Field metadata katalog harus diproses juga oleh `generate_country_library.py` jika ingin ditampilkan pada katalog.
- Field yang ingin diedit atau dilihat pengguna perlu didukung UI aplikasi.
- Field baru yang memengaruhi perhitungan harus memiliki unit test dan contoh konfigurasi.
- Jangan mengubah nama field atau struktur YAML tanpa memperbarui kode, tes, dan dokumentasi yang bergantung padanya.

Contoh: `target.predicates` baru berpengaruh pada output setelah `converter.py` membaca ambang tersebut. Sebaliknya, `metadata.status` dipakai generator katalog untuk menampilkan status metodologi; field ini bukan rumus konversi.

## 11. Validasi YAML dan katalog aplikasi

Dari folder `Konversi/`, jalankan:

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python generate_country_library.py
```

Generator akan membaca semua file `configs/*.yaml`, memeriksa metadata dan pewarisan jenjang, lalu membuat:

```text
data/country-library.json
```

Jalankan generator dari direktori `Konversi/` atau gunakan path Python yang sesuai. Lokasi output dihitung relatif terhadap file generator.

### Uji satu konversi

```bash
python converter.py --country CN --level SD --value 85
python converter.py --country DE --level PT --value 4
python converter.py --country AU --level SD --value A
```

### Uji batch CSV

CSV harus mempunyai header `negara,jenjang,nilai`:

```csv
negara,jenjang,nilai
CN,SD,85
DE,PT,4
AU,SD,A
```

Jalankan:

```bash
python converter.py --batch input_contoh.csv --out hasil_konversi.csv
```

Setiap baris yang gagal akan disertai pesan error dalam CSV. Program mengembalikan exit code gagal jika ada baris yang bermasalah.

## 12. Checklist sebelum mengubah atau menambah metodologi

- [ ] Kode negara dan nama negara sudah benar.
- [ ] Jenjang sesuai identifier yang digunakan aplikasi.
- [ ] Skala minimum, maksimum, arah, dan batas lulus berasal dari sumber yang jelas.
- [ ] Metode dipilih sesuai struktur metodologi, bukan sekadar agar angka terlihat masuk akal.
- [ ] `bands`, `fail_bands`, dan `pass_bands` konsisten jika metode `band` digunakan.
- [ ] Ambang predikat hanya ditambahkan jika ada dasar resmi.
- [ ] `extends` hanya dipakai jika aturan antarjenjang benar-benar sama.
- [ ] Metadata status dan pihak verifikator sesuai keadaan sebenarnya.
- [ ] Sumber mencantumkan judul dokumen, institusi/penerbit, tahun, halaman/bagian, serta tautan bila tersedia.
- [ ] Tes unit, tes seluruh negara/jenjang, generator katalog, dan contoh CLI berhasil.
- [ ] Perubahan versi metodologi dan tanggal verifikasi dicatat ketika relevan.

## 13. Batasan dan tata kelola metodologi

Formula matematis tidak dengan sendirinya menjadi bukti ekuivalensi akademik. Skala dan batas lulus dapat berbeda menurut institusi, wilayah, mata pelajaran, program, jenis kualifikasi, dan tahun akademik. Satu negara tidak selalu mempunyai satu sistem nilai yang berlaku universal.

Dokumentasikan sumber primer, nama dokumen, tahun/versi, halaman/bagian, jenjang yang dicakup, dan tanggal verifikasi. Bedakan sumber yang menjadi dasar metodologi dari sumber yang hanya memberi konteks umum.

Status `verified` tidak boleh disimpulkan dari hasil unit test, keberadaan sumber sekunder, atau keberhasilan menjalankan rumus. Keputusan akhir memerlukan verifikasi manusia dan kebijakan otoritas berwenang.

## 14. Browser runtime dan keamanan

Website menggunakan Pyodide untuk menjalankan Python di browser serta memuat PyYAML dan file YAML. Pastikan file konfigurasi yang dipakai browser adalah versi yang sama dengan konfigurasi yang diuji pada Python lokal/CI.

Smart Document mengirim dokumen ke Gemini. Jangan mengunggah dokumen tanpa otorisasi. API key yang digunakan langsung di browser tetap dapat dilihat oleh pemilik browser. Untuk deployment publik, pindahkan panggilan Gemini ke backend yang terlindungi.

---

**Ringkasnya:** edit YAML untuk mengubah metodologi negara, edit Python jika ingin mengubah cara mesin memproses aturan, edit UI jika ingin mengubah cara pengguna mengatur atau melihat konfigurasi, lalu jalankan tes dan generator katalog. Ketiganya harus tetap konsisten.
