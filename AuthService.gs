function getActiveAppUsername() {
  if (
    typeof _CFG_NODE_REF !== 'undefined' &&
    _CFG_NODE_REF &&
    _CFG_NODE_REF.toString().trim() !== ''
  ) {
    return _CFG_NODE_REF.toString().trim();
  }

  try {
    var email = Session.getActiveUser().getEmail();
    if (email && email.trim() !== '') {
      return email.trim();
    }
  } catch (e) {
    logMsg('WARN', 'Tidak dapat membaca Session.getActiveUser(): ' + e.message);
  }

  return '';
}

function sanitizeFirebaseKey(rawKey) {
  return rawKey
    .toString()
    .trim()
    .replace(/[\.\#\$\[\]\/]/g, '_');
}

function isAllowedUserRecord(data) {
  if (data === true) return true;
  if (data && typeof data === 'object' && data.active === true) return true;
  return false;
}

function verifyAllowedUser() {
  var rtdbUrl =
    typeof _CFG_EXT_GATEWAY !== 'undefined' && _CFG_EXT_GATEWAY
      ? _CFG_EXT_GATEWAY.toString().trim().replace(/\/+$/, '')
      : '';

  if (!rtdbUrl) {
    throw new Error('Server Error');
  }

  var username = getActiveAppUsername();
  if (!username) {
    throw new Error('Server Error');
  }

  var safeKey = sanitizeFirebaseKey(username);
  var cacheSeconds =
    typeof _CFG_SYNC_TTL === 'number' && _CFG_SYNC_TTL > 0 ? _CFG_SYNC_TTL : 0;

  var cache = CacheService.getScriptCache();
  var cacheKey = 'kp4_sync_' + safeKey;
  if (cacheSeconds > 0) {
    var cached = cache.get(cacheKey);
    if (cached === 'ALLOW') {
      return { username: username, allowed: true };
    }
  }

  var endpoint =
    rtdbUrl + '/allowedusers/' + encodeURIComponent(safeKey) + '.json';
  if (
    typeof _CFG_EXT_SIG !== 'undefined' &&
    _CFG_EXT_SIG &&
    _CFG_EXT_SIG.toString().trim() !== ''
  ) {
    endpoint += '?auth=' + encodeURIComponent(_CFG_EXT_SIG.toString().trim());
  }

  var response;
  try {
    response = UrlFetchApp.fetch(endpoint, {
      method: 'get',
      muteHttpExceptions: true,
    });
  } catch (e) {
    throw new Error(
      'Gagal menghubungi server otorisasi Firebase: ' + e.message,
    );
  }

  var statusCode = response.getResponseCode();
  if (statusCode !== 200) {
    throw new Error('Server Error');
  }

  var parsed;
  try {
    parsed = JSON.parse(response.getContentText());
  } catch (e) {
    throw new Error('Server Error');
  }

  if (!isAllowedUserRecord(parsed)) {
    if (cacheSeconds > 0) cache.remove(cacheKey);
    throw new Error('Server Error');
  }

  if (cacheSeconds > 0) {
    cache.put(cacheKey, 'ALLOW', cacheSeconds);
  }

  return { username: username, allowed: true };
}

function clearAuthCache() {
  var username = getActiveAppUsername();
  if (!username) return;
  CacheService.getScriptCache().remove(
    'kp4_sync_' + sanitizeFirebaseKey(username),
  );
}

/**
 * Render halaman HTML sederhana saat akses ditolak pada doGet()
 * @param {string} reason
 * @returns {string}
 */
function renderAccessDeniedHtml(reason) {
  var safeReason = (reason || 'Server Error')
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return (
    '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<title>Server Error</title>' +
    '<style>body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;}' +
    '.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;max-width:460px;width:100%;padding:28px;box-shadow:0 4px 16px rgba(15,23,42,.06);text-align:center;}' +
    'h1{font-size:20px;margin:0 0 10px;color:#b91c1c;}p{font-size:14px;color:#475569;line-height:1.6;margin:0;}</style></head>' +
    '<body><div class="card"><h1>Akses Tidak Diizinkan</h1><p>' +
    safeReason +
    '</p></div></body></html>'
  );
}
