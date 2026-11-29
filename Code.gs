// ============================================================
// Code.gs — Web App Entry Point & API Handlers
// KP4 Tunjangan Keluarga Automation System
// ============================================================

/**
 * Entry point Web App — Serve HTML
 */
function doGet(e) {
  try {
    verifyAllowedUser();
  } catch (err) {
    return HtmlService.createHtmlOutput(renderAccessDeniedHtml(err.message))
      .setTitle('Akses Ditolak — KP4')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  initializeSheets(); // Pastikan sheets ada saat pertama kali dibuka

  var template = HtmlService.createTemplateFromFile('index');
  return template.evaluate()
    .setTitle('Sistem Tunjangan Keluarga — KP4')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Include helper untuk HtmlService
 * @param {string} filename
 * @returns {string}
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ─── API FUNCTIONS (dipanggil dari client via google.script.run) ────────────

/**
 * API: Ambil data awal untuk dashboard
 * @returns {Object}
 */
function apiGetDashboardData(year) {
  try {
    verifyAllowedUser();
    var cfg      = getConfig();
    var yearToUse = year || cfg.year;
    var employees = getEmployeeListWithStatus(yearToUse);
    var logs      = getLogsByYear(yearToUse);

    var totalSuccess = logs.filter(function(l) { return l.status === 'SUCCESS'; }).length;
    var totalError   = logs.filter(function(l) { return l.status === 'ERROR'; }).length;
    var totalSkipped = logs.filter(function(l) { return l.status === 'SKIPPED'; }).length;

    return {
      success     : true,
      processDate : formatDateDMY(cfg.processDate),
      year        : yearToUse,
      employees   : employees,
      stats: {
        total        : employees.length,
        success      : totalSuccess,
        error        : totalError,
        skipped      : totalSkipped,
        belum        : employees.length - (totalSuccess + totalError + totalSkipped)
      }
    };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API untuk menyimpan data pegawai (Add/Edit) dari Web App
 * @param {Object} employeeData - Data pegawai dari form
 * @returns {Object} {success: boolean, error?: string}
 */
function apiSaveEmployee(employeeData) {
  try {
    verifyAllowedUser();
    var result = saveEmployeeData(employeeData);
    return result;
  } catch (e) {
    writeLog({ error: 'Save Error: ' + e.message });
    return { success: false, error: e.message };
  }
}

/**
 * API: Ambil URL folder output untuk tahun tertentu
 * @param {string} year
 * @returns {string} URL folder atau string kosong
 */
function apiGetOutputFolderUrl(year) {
  try {
    verifyAllowedUser();
    var cfg = getConfig();
    if (!cfg.outputFolderId) return '';
    var yearFolder = getOrCreateYearFolder(cfg.outputFolderId, year || cfg.year);
    return yearFolder ? yearFolder.getUrl() : '';
  } catch (e) {
    return '';
  }
}

/**
 * API: Cari pegawai
 * @param {string} query
 * @param {string} year
 * @returns {Object}
 */
function apiSearchEmployees(query, year) {
  try {
    verifyAllowedUser();
    var cfg      = getConfig();
    var yearToUse = year || cfg.year;
    var results   = searchEmployeesWithStatus(query, yearToUse);
    return { success: true, results: results };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Generate satu pegawai
 * @param {string} nip
 * @param {string} mode - 'skip' | 'replace' | 'regenerate'
 * @returns {Object}
 */
function apiGenerateSingle(nip, mode) {
  try {
    verifyAllowedUser();
    return generateSingle(nip, mode || 'skip');
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Generate batch pegawai
 * @param {string[]} nips
 * @param {string} year
 * @param {string} mode
 * @returns {Object}
 */
function apiGenerateBatch(nips, year, mode) {
  try {
    verifyAllowedUser();
    if (!nips || nips.length === 0) {
      return { success: false, error: 'Tidak ada NIP yang diberikan.' };
    }
    var result = generateBatch(nips, year, mode || 'skip');
    return { success: true, data: result };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Ambil semua NIP untuk generate massal (dibagi batch)
 * @param {string} year
 * @returns {Object}
 */
function apiGetAllNIPs(year) {
  try {
    verifyAllowedUser();
    var employees = getAllEmployees();
    var nips = employees.map(function(e) { return e.employee.nip; });
    return { success: true, nips: nips, total: nips.length };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Update tanggal proses
 * @param {string} dateStr - DD/MM/YYYY
 * @returns {Object}
 */
function apiUpdateProcessDate(dateStr) {
  try {
    verifyAllowedUser();
    return updateProcessDate(dateStr);
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Inisialisasi sistem (buat sheet CONFIG & LOG)
 * @returns {Object}
 */
function apiInitialize() {
  try {
    verifyAllowedUser();
    return initializeSheets();
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Ambil config (hanya data aman untuk client)
 * @returns {Object}
 */
function apiGetConfig() {
  try {
    verifyAllowedUser();
    var cfg = getConfig();
    return {
      success     : true,
      processDate : formatDateDMY(cfg.processDate),
      year        : cfg.year,
      hasTemplate : cfg.templateId !== '',
      hasFolder   : cfg.outputFolderId !== ''
    };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Ambil log untuk pegawai tertentu
 * @param {string} nip
 * @param {string} year
 * @returns {Object}
 */
function apiGetEmployeeLog(nip, year) {
  try {
    verifyAllowedUser();
    var cfg       = getConfig();
    var yearToUse = year || cfg.year;
    var log       = getLatestLogByNIP(nip, yearToUse);
    return { success: true, log: log };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Ambil detail lengkap pegawai untuk form edit
 * @param {string} nip
 * @returns {Object}
 */
function apiGetEmployeeDetails(nip) {
  try {
    verifyAllowedUser();
    var empData = getEmployeeByNIP(nip);
    if (!empData) return { success: false, error: 'Pegawai tidak ditemukan.' };
    
    // SANITIZE: google.script.run tidak bisa mengirim object Date ke Client (akan menyebabkan res.data menjadi null)
    // Jika ada raw date yang ternyata Date object (karena format cell), ubah jadi string.
    if (empData.pasangan) {
      if (empData.pasangan.tglLahirRaw instanceof Date) empData.pasangan.tglLahirRaw = formatDateDMY(empData.pasangan.tglLahirRaw);
      if (empData.pasangan.tglPerkawinanRaw instanceof Date) empData.pasangan.tglPerkawinanRaw = formatDateDMY(empData.pasangan.tglPerkawinanRaw);
      delete empData.pasangan.tglLahir;
      delete empData.pasangan.tglPerkawinan;
    }
    if (empData.anak && empData.anak.length > 0) {
      empData.anak.forEach(function(a) {
        if (a.tglLahirRaw instanceof Date) a.tglLahirRaw = formatDateDMY(a.tglLahirRaw);
        delete a.tglLahir;
      });
    }

    return { success: true, data: empData };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

/**
 * API: Import data Excel
 * @param {Array[]} data2D
 * @returns {Object}
 */
function apiImportExcel(data2D) {
  try {
    verifyAllowedUser();
    return importExcelData(data2D);
  } catch (e) {
    return { success: false, error: e.message };
  }
}
