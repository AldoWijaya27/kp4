var BATCH_SIZE = 2;
function generateDocumentForEmployee(nip, year, mode) {
  mode = mode || 'skip';
  var result = { success: false, docUrl: '', docxUrl: '', error: '' };

  try {
    verifyAllowedUser();
    var cfg = getConfig();
    var processDate = cfg.processDate;

    if (!cfg.templateId) {
      throw new Error('Template Google Docs ID belum diatur di CONFIG!B3');
    }
    if (!cfg.outputFolderId) {
      throw new Error('Folder Output ID belum diatur di CONFIG!B4');
    }

    var employeeData = getEmployeeByNIP(nip);
    if (!employeeData) {
      throw new Error('Pegawai dengan NIP ' + nip + ' tidak ditemukan.');
    }

    var emp = employeeData.employee;
    var nama = emp.namaLengkap;
    var nipClean = emp.nip.replace(/\s+/g, '');

    logMsg('INFO', 'Generate dokumen untuk: ' + nama + ' (' + nipClean + ')');

    var yearFolder = getOrCreateYearFolder(cfg.outputFolderId, year);
    var empFolder = getOrCreateEmployeeFolder(yearFolder, nipClean, nama);

    var docFileName = 'Surat Tunjangan Keluarga - ' + year;

    var existing = checkDocumentExists(empFolder, docFileName);

    if (existing.exists && mode === 'skip') {
      var skipDocUrl = existing.docFile ? existing.docFile.getUrl() : '';
      var skipDocxUrl = existing.docxFile ? existing.docxFile.getUrl() : '';

      writeLog({
        tahun: year,
        nip: nipClean,
        nama: nama,
        status: 'SKIPPED',
        googleDocUrl: skipDocUrl,
        docxUrl: skipDocxUrl,
        errorMessage: 'Dokumen sudah ada, di-skip.',
      });

      return {
        success: true,
        docUrl: skipDocUrl,
        docxUrl: skipDocxUrl,
        error: '',
        status: 'SKIPPED',
      };
    }

    if (existing.exists && (mode === 'replace' || mode === 'regenerate')) {
      deleteFileByName(empFolder, docFileName);
      deleteFileByName(empFolder, docFileName + '.docx');
    }

    var childResult = selectEligibleChildren(employeeData.anak, processDate, 2);
    var allEval = childResult.all;

    var validChildren = allEval.filter(function (e) {
      return e.child && e.child.exists;
    });
    var childrenInGaji = [];
    var childrenNotGaji = [];

    validChildren.forEach(function (e) {
      if (e.masukDaftarGaji && childrenInGaji.length < 2) {
        childrenInGaji.push(e);
      } else {
        childrenNotGaji.push(e);
      }
    });

    var newDocFile = copyTemplateToFolder(
      cfg.templateId,
      empFolder,
      docFileName,
    );
    var docId = newDocFile.getId();
    var doc = DocumentApp.openById(docId);

    var replacements = buildReplacementMap(
      employeeData,
      childrenInGaji,
      allEval,
      processDate,
      year,
    );

    replacePlaceholdersInDoc(doc, replacements);

    populateSpouseTable(doc.getBody(), employeeData.pasangan, processDate);

    populateChildTables(
      doc.getBody(),
      childrenInGaji,
      childrenNotGaji,
      employeeData,
      processDate,
    );

    doc.saveAndClose();

    var docUrl = newDocFile.getUrl();

    var docxFile = exportDocxToFolder(docId, empFolder, docFileName);
    var docxUrl = docxFile ? docxFile.getUrl() : '';

    writeLog({
      tahun: year,
      nip: nipClean,
      nama: nama,
      status: 'SUCCESS',
      googleDocUrl: docUrl,
      docxUrl: docxUrl,
      errorMessage: '',
    });

    result = {
      success: true,
      docUrl: docUrl,
      docxUrl: docxUrl,
      error: '',
      status: 'SUCCESS',
    };
    logMsg('INFO', 'Dokumen berhasil: ' + nama);
  } catch (e) {
    var errMsg = e.message || e.toString();
    logMsg('ERROR', 'Gagal generate dokumen NIP ' + nip + ': ' + errMsg);

    try {
      var empData = getEmployeeByNIP(nip);
      writeLog({
        tahun: year,
        nip: nip,
        nama: empData ? empData.employee.namaLengkap : nip,
        status: 'ERROR',
        googleDocUrl: '',
        docxUrl: '',
        errorMessage: errMsg,
      });
    } catch (logErr) {
      logMsg('ERROR', 'Gagal tulis log error: ' + logErr.message);
    }

    result = {
      success: false,
      docUrl: '',
      docxUrl: '',
      error: errMsg,
      status: 'ERROR',
    };
  }

  return result;
}

function generateBatch(nips, year, mode) {
  mode = mode || 'skip';
  var results = [];
  var totalSuccess = 0;
  var totalError = 0;

  for (var i = 0; i < nips.length; i++) {
    var nip = nips[i];
    try {
      var res = generateDocumentForEmployee(nip, year, mode);
      results.push({ nip: nip, result: res });
      if (res.success) totalSuccess++;
      else totalError++;
    } catch (e) {
      results.push({
        nip: nip,
        result: { success: false, error: e.message, status: 'ERROR' },
      });
      totalError++;
    }
  }

  return {
    results: results,
    totalProcessed: nips.length,
    totalSuccess: totalSuccess,
    totalError: totalError,
  };
}

function generateSingle(nip, mode) {
  try {
    var cfg = getConfig();
    return generateDocumentForEmployee(nip, cfg.year, mode || 'skip');
  } catch (e) {
    return { success: false, error: e.message, status: 'ERROR' };
  }
}

function getEmployeeListWithStatus(year) {
  try {
    var employees = getAllEmployees();
    var logMap = getLogStatusMapByYear(year);
    var cfg = getConfig();
    var processDate = cfg.processDate;

    return employees.map(function (empData) {
      var emp = empData.employee;
      var nipClean = emp.nip ? emp.nip.replace(/\s+/g, '') : '';
      var logEntry = logMap[nipClean] || null;

      var childResult = selectEligibleChildren(empData.anak, processDate, 2);
      var eligibleCount = childResult.selected.length;

      return {
        no: emp.no,
        nip: emp.nip,
        namaLengkap: emp.namaLengkap,
        jabatan: emp.jabatan,
        jumlahAnak: empData.jumlahAnak,
        eligibleAnak: eligibleCount,
        status: logEntry ? logEntry.status : 'BELUM',
        googleDocUrl: logEntry ? logEntry.googleDocUrl : '',
        docxUrl: logEntry ? logEntry.docxUrl : '',
        timestamp: logEntry ? logEntry.timestamp : '',
        errorMessage: logEntry ? logEntry.errorMessage : '',
      };
    });
  } catch (e) {
    logMsg('ERROR', 'Gagal ambil employee list: ' + e.message);
    return [];
  }
}

function updateProcessDate(dateStr) {
  try {
    updateConfig('TANGGAL_PROSES', dateStr);
    var cfg = getConfig();
    return {
      success: true,
      year: cfg.year,
      processDate: formatDateDMY(cfg.processDate),
    };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function searchEmployeesWithStatus(query, year) {
  try {
    var employees = searchEmployees(query);
    var logMap = getLogStatusMapByYear(year);
    var cfg = getConfig();
    var processDate = cfg.processDate;

    return employees.map(function (empData) {
      var emp = empData.employee;
      var nipClean = emp.nip ? emp.nip.replace(/\s+/g, '') : '';
      var logEntry = logMap[nipClean] || null;

      return {
        nip: emp.nip,
        namaLengkap: emp.namaLengkap,
        jabatan: emp.jabatan,
        status: logEntry ? logEntry.status : 'BELUM',
        googleDocUrl: logEntry ? logEntry.googleDocUrl : '',
        docxUrl: logEntry ? logEntry.docxUrl : '',
      };
    });
  } catch (e) {
    return [];
  }
}
