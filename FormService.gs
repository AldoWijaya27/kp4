// ============================================================
// FormService.gs — Auto-Sync Google Form ke DATABASE
// KP4 Tunjangan Keluarga Automation System
// ============================================================

/**
 * Fungsi ini akan otomatis berjalan setiap kali ada yang klik "Submit" di Google Form
 * Pastikan judul pertanyaan di Google Form SAMA PERSIS dengan key di dalam `mapping` di bawah ini.
 */
function onFormSubmitTrigger(e) {
  try {
    var ss = getSpreadsheet();
    var dbSheet = ss.getSheetByName(DATABASE_SHEET_NAME);
    if (!dbSheet) return;

    // e.namedValues berisi jawaban dari form berdasarkan judul pertanyaan
    if (!e || !e.namedValues) {
      Logger.log('Fungsi ini tidak boleh dijalankan manual (Run). Fungsi ini berjalan otomatis saat form disubmit.');
      return;
    }
    
    var responses = e.namedValues;

    // Mapping Cerdas (Fuzzy Match)
    // Mencari kata kunci di dalam judul pertanyaan form agar lebih fleksibel
    function getColumnIndex(titleStr) {
      var t = titleStr.toLowerCase();
      
      // Data Pegawai
      if (t.indexOf('nip') >= 0) return COL.NIP;
      if (t.indexOf('nama lengkap') >= 0) return COL.NAMA_LENGKAP;
      if (t.indexOf('tempat') >= 0 && t.indexOf('lahir') >= 0) return COL.TEMPAT_TGL_LAHIR;
      if (t.indexOf('jenis kelamin') >= 0) return COL.JENIS_KELAMIN;
      if (t.indexOf('agama') >= 0) return COL.AGAMA;
      if (t.indexOf('kebangsaan') >= 0) return COL.KEBANGSAAN;
      if (t.indexOf('pangkat') >= 0 || t.indexOf('golongan') >= 0 && t.indexOf('masa') < 0) return COL.PANGKAT_GOL;
      if (t.indexOf('jabatan') >= 0 && t.indexOf('sampingan') < 0) return COL.JABATAN;
      if (t.indexOf('instansi') >= 0 || t.indexOf('unit kerja') >= 0) return COL.INSTANSI;
      if (t.indexOf('masa kerja') >= 0) return COL.MASA_KERJA;
      if (t.indexOf('gaji') >= 0 || t.indexOf('digaji') >= 0) return COL.DIGAJI_MENURUT;
      if (t.indexOf('alamat') >= 0) return COL.ALAMAT;
      if (t.indexOf('jabatan sampingan') >= 0) return COL.JABATAN_SAMPINGAN;
      if (t.indexOf('penghasilan sampingan') >= 0) return COL.PENGHASILAN_SAMPINGAN;
      
      // Data Pasangan
      if ((t.indexOf('nama suami') >= 0 || t.indexOf('nama istri') >= 0 || t.indexOf('nama pasangan') >= 0) && t.indexOf('anak') < 0) return COL.NAMA_PASANGAN;
      if (t.indexOf('lahir') >= 0 && (t.indexOf('pasangan') >= 0 || t.indexOf('suami') >= 0 || t.indexOf('istri') >= 0)) return COL.TGL_LAHIR_PASANGAN;
      if (t.indexOf('perkawinan') >= 0 || (t.indexOf('menikah') >= 0 && t.indexOf('anak') < 0)) return COL.TGL_PERKAWINAN;
      if (t.indexOf('pekerjaan') >= 0 && (t.indexOf('pasangan') >= 0 || t.indexOf('suami') >= 0 || t.indexOf('istri') >= 0)) return COL.PEKERJAAN_PASANGAN;
      if (t.indexOf('penghasilan') >= 0 && (t.indexOf('pasangan') >= 0 || t.indexOf('suami') >= 0 || t.indexOf('istri') >= 0)) return COL.PENGHASILAN_PASANGAN;
      if (t.indexOf('keterangan pasangan') >= 0) return COL.KETERANGAN_PASANGAN;
      
      // Jumlah Anak
      if (t.indexOf('jumlah anak') >= 0) return COL.JUMLAH_ANAK;
      
      // Data Anak
      var anakMatch = t.match(/anak ke-(\d)|anak (\d)/);
      if (anakMatch) {
        var aIndex = parseInt(anakMatch[1] || anakMatch[2]);
        var baseCol = 0;
        if (aIndex === 1) baseCol = 20; // Mulai dari U (A1_NO)
        if (aIndex === 2) baseCol = 28;
        if (aIndex === 3) baseCol = 36;
        if (aIndex === 4) baseCol = 42;
        if (aIndex === 5) baseCol = 48;
        if (aIndex === 6) baseCol = 54;
        
        if (baseCol > 0) {
          if (t.indexOf('nama ayah') >= 0) return baseCol + 6;
          if (t.indexOf('nama ibu') >= 0) return baseCol + 7;
          if (t.indexOf('nama') >= 0) return baseCol + 1;
          if (t.indexOf('status anak') >= 0 || (t.indexOf('status') >= 0 && t.indexOf('kandung') >= 0)) return baseCol + 2;
          if (t.indexOf('lahir') >= 0) return baseCol + 3;
          if (t.indexOf('kawin') >= 0 || t.indexOf('menikah') >= 0) return baseCol + 4;
          if (t.indexOf('pendidikan') >= 0 || t.indexOf('sekolah') >= 0 || t.indexOf('pekerjaan') >= 0) return baseCol + 5;
        }
      }
      
      return -1;
    }

    // Siapkan baris kosong baru (65 kolom)
    var newRow = new Array(65).fill('');

    // Cocokkan jawaban Form ke kolom DATABASE dengan sistem cerdas
    for (var questionTitle in responses) {
      if (responses[questionTitle] && responses[questionTitle][0]) {
        var colIndex = getColumnIndex(questionTitle);
        if (colIndex >= 0) {
          newRow[colIndex] = responses[questionTitle][0];
        }
      }
    }

    // Auto-Generate Nomor Urut (NO)
    var lastRow = dbSheet.getLastRow();
    var lastNo = 0;
    if (lastRow > 4) { // Asumsi data dimulai dari baris ke-5
      lastNo = parseInt(dbSheet.getRange(lastRow, 1).getValue()) || 0;
    }
    newRow[COL.NO] = lastNo + 1;

    // Masukkan baris baru ke bagian paling bawah sheet DATABASE
    dbSheet.appendRow(newRow);
    logMsg('INFO', 'Data Form otomatis masuk ke DATABASE untuk NIP: ' + responses['NIP (Tanpa spasi)']);

  } catch(err) {
    logMsg('ERROR', 'Gagal memproses Form Submit: ' + err.message);
  }
}

/**
 * Fungsi untuk memasang Trigger secara otomatis.
 * Cukup jalankan fungsi ini SATU KALI SAJA dari Editor Apps Script.
 */
function installFormSyncTrigger() {
  var ss = getSpreadsheet();
  
  // Cek apakah trigger sudah ada agar tidak ganda
  var triggers = ScriptApp.getUserTriggers(ss);
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'onFormSubmitTrigger') {
      Logger.log('Trigger sudah terpasang. Aman.');
      return;
    }
  }

  // Pasang trigger baru
  ScriptApp.newTrigger('onFormSubmitTrigger')
    .forSpreadsheet(ss)
    .onFormSubmit()
    .create();
    
  Logger.log('Trigger berhasil dipasang! Sekarang Form akan otomatis masuk ke DATABASE.');
}
