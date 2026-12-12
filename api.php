<?php
// 접속 질문과 답의 해시는 secret.php에 둡니다. 저장소에는 올리지 않습니다.
//  - 처음 접속할 때 사이트에서 질문과 답을 정하면 data/secret.php가 만들어집니다 (?setup=1).
//  - 예전 방식대로 api.php 옆에 둔 secret.php도, 예전 접속 문구도 그대로 쓰입니다.
// 답을 잊으면 FTP로 data/secret.php를 지우고 다시 접속해 새로 정합니다.
// 없거나 형식이 틀리면 읽기·쓰기를 모두 막습니다.
$keyFile = __DIR__ . '/secret.php';
$dataKeyFile = __DIR__ . '/data/secret.php';
$secret = is_file($keyFile) ? (include $keyFile) : (is_file($dataKeyFile) ? (include $dataKeyFile) : null);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Lesson-API: 1');

// 앱이 「이 사이트에 서버가 있나」를 확인하는 요청. 접속 문구 없이 200으로 답합니다.
// (401 응답은 호스팅이 자기 오류 페이지로 바꿔 버리는 곳이 있어서, 확인에는 쓰지 않음)
if (isset($_GET['ping'])) {
    echo json_encode(['api' => 1]);
    exit;
}

// 「나만의 사이트 만들기」가 zip에 넣을 수 있게 PHP 파일의 원본을 내줍니다. (비밀 값은 secret.php에 따로 있음)
// PHP 서버에서는 .php를 그냥 받으면 실행 결과가 오므로: ?source=1 → api.php, ?source=share → share.php
if (isset($_GET['source'])) {
    $src = ['1' => __FILE__, 'share' => __DIR__ . '/share.php'][(string) $_GET['source']] ?? '';
    if ($src === '' || !is_file($src)) {
        http_response_code(404);
        exit;
    }
    header('Content-Type: text/plain; charset=utf-8');
    readfile($src);
    exit;
}

function failRequest($status, $message) {
    http_response_code($status);
    echo json_encode(['error' => $message]);
    exit;
}

$dir = __DIR__ . '/data';
$file = $dir . '/lesson.json';
$method = $_SERVER['REQUEST_METHOD'];

function readNote($file) {
    clearstatcache(true, $file);
    if (!file_exists($file)) return null;

    $raw = @file_get_contents($file);
    $note = $raw === false ? null : json_decode($raw);
    if (!is_object($note) || !isset($note->savedAt, $note->lesson)
        || !is_string($note->savedAt) || !is_object($note->lesson)) {
        failRequest(500, 'Stored note cannot be read');
    }
    return $note;
}

if ($method !== 'GET' && $method !== 'POST') {
    header('Allow: GET, POST');
    failRequest(405, 'Method not allowed');
}
// data 폴더가 없으면 만들고, 웹에서 직접 열리지 않게 막아 둡니다.
if (!is_dir($dir)) @mkdir($dir, 0750);
if (is_dir($dir) && !file_exists($dir . '/.htaccess')) {
    @file_put_contents($dir . '/.htaccess', "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n");
}
if (!is_dir($dir) || !is_readable($dir)) {
    failRequest(500, 'Data directory unavailable');
}
$salt = base64_decode((string) ($secret['salt'] ?? ''), true);
$hash = base64_decode((string) ($secret['hash'] ?? ''), true);
$iter = (int) ($secret['iter'] ?? 0);
$configured = is_array($secret) && $salt && $hash && strlen($hash) === 32 && $iter >= 10000;
// 접속 질문: 질문은 그대로 저장해 접속 창에 보여 주고, 답은 해시만 둡니다.
// 질문 방식(norm = 1)이면 답의 띄어쓰기·대소문자를 따지지 않습니다. 예전 접속 문구는 글자 그대로 비교.
$question = is_array($secret) && is_string($secret['question'] ?? null) ? $secret['question'] : '';
$normKey = !empty($secret['norm']);
function normAnswer($s) {
    if (class_exists('Normalizer')) $s = (string) Normalizer::normalize($s, Normalizer::FORM_C);
    $s = preg_replace('/\s+/u', '', $s) ?? $s;
    return function_exists('mb_strtolower') ? mb_strtolower($s, 'UTF-8') : strtolower($s);
}
function ulen($s) { return function_exists('mb_strlen') ? mb_strlen($s, 'UTF-8') : strlen($s); }
// 새 질문·답을 받아 secret.php 내용을 만듭니다. 질문 1~100자, 답(정리한 뒤) 2자 이상.
function secretFromBody($body) {
    $q = is_object($body) && is_string($body->question ?? null) ? trim($body->question) : '';
    $a = is_object($body) && is_string($body->key ?? null) ? normAnswer($body->key) : '';
    if ($q === '' || ulen($q) > 100) failRequest(400, 'Question must be 1-100 characters');
    if (ulen($a) < 2 || strlen($a) > 1024) failRequest(400, 'Answer must be at least 2 characters');
    $newSalt = random_bytes(16);
    $newIter = 100000;
    $newHash = hash_pbkdf2('sha256', $a, $newSalt, $newIter, 32, true);
    return "<?php\n// 사이트에서 정한 접속 질문과 답의 해시. 답 자체는 들어 있지 않습니다.\n"
        . "return ['iter' => $newIter, 'salt' => '" . base64_encode($newSalt) . "', 'hash' => '" . base64_encode($newHash) . "', 'norm' => 1, 'question' => " . var_export($q, true) . "];\n";
}
function readBody() {
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type !== 'application/json') failRequest(415, 'Expected application/json');
    return json_decode((string) file_get_contents('php://input', false, null, 0, 4096));
}

// 처음 설정: 접속 질문이 아직 없을 때만 한 번 정할 수 있습니다.
// GET은 접속 창이 쓸 질문도 알려 줍니다 (질문은 비밀이 아님, 답만 비밀).
if (isset($_GET['setup'])) {
    if ($method === 'GET') {
        echo json_encode(['setup' => !$configured, 'question' => $configured ? $question : ''], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($configured || is_file($keyFile) || is_file($dataKeyFile)) failRequest(409, 'Already configured');
    $php = secretFromBody(readBody());
    if (!is_writable($dir)) failRequest(500, 'Data directory not writable');
    $fh = @fopen($dataKeyFile, 'x'); // 이미 있으면 실패 → 동시에 두 번 설정되지 않음
    if (!$fh) failRequest(409, 'Already configured');
    fwrite($fh, $php);
    fclose($fh);
    echo json_encode(['ok' => true]);
    exit;
}

$shareDir = $dir . '/shares';
$validCode = function ($c) { return is_string($c) && preg_match('/^[a-z0-9]{7}$/D', $c); };

// 읽기와 쓰기 모두 X-Lesson-Key 헤더(URL 인코딩된 답)를 확인합니다.
if (!$configured) {
    failRequest(503, 'Access key not configured');
}
// 틀린 답: 같은 곳(IP)에서 5번 틀리면 10분 동안 맞는 답도 받지 않습니다 (짧은 답을 마구 넣어 맞히지 못하게).
$failFile = $dir . '/auth-fails.json';
$failMax = 5;
$failLock = 600;
$who = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
function failState($failFile, $who, $update = null) {
    $fh = @fopen($failFile, 'c+');
    if (!$fh) return null;
    flock($fh, LOCK_EX);
    $all = json_decode((string) stream_get_contents($fh), true);
    if (!is_array($all)) $all = [];
    $now = time();
    foreach ($all as $k => $v) if (!is_array($v) || (($v['until'] ?? 0) < $now && ($v['at'] ?? 0) < $now - 3600)) unset($all[$k]); // 오래된 기록 정리
    $mine = $all[$who] ?? ['n' => 0, 'until' => 0, 'at' => 0];
    if ($update) {
        $mine = $update($mine, $now);
        if ($mine === null) unset($all[$who]); else $all[$who] = $mine;
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($all));
    }
    flock($fh, LOCK_UN);
    fclose($fh);
    return $mine;
}
$given = rawurldecode((string) ($_SERVER['HTTP_X_LESSON_KEY'] ?? ''));
if ($given === '') failRequest(401, 'Incorrect access key');
$state = failState($failFile, $who);
if ($state && ($state['until'] ?? 0) > time()) {
    header('Retry-After: ' . (($state['until'] ?? 0) - time()));
    failRequest(429, 'Too many wrong answers');
}
if (!hash_equals($hash, hash_pbkdf2('sha256', $normKey ? normAnswer($given) : $given, $salt, $iter, 32, true))) {
    $state = failState($failFile, $who, function ($m, $now) use ($failMax, $failLock) {
        $n = ($m['n'] ?? 0) + 1;
        return $n >= $failMax ? ['n' => 0, 'until' => $now + $failLock, 'at' => $now] : ['n' => $n, 'until' => 0, 'at' => $now];
    });
    if ($state && ($state['until'] ?? 0) > time()) {
        header('Retry-After: ' . ($state['until'] - time()));
        failRequest(429, 'Too many wrong answers');
    }
    header('X-Tries-Left: ' . max(0, $failMax - ($state['n'] ?? 0)));
    failRequest(401, 'Incorrect access key');
}
if ($state && ($state['n'] ?? 0) > 0) failState($failFile, $who, function () { return null; });

// 질문·답 바꾸기: 지금 답으로 들어온 상태에서 새 질문과 답을 보내면, 쓰고 있는 secret.php를 바꿉니다.
if (isset($_GET['rekey'])) {
    if ($method !== 'POST') failRequest(405, 'Method not allowed');
    $php = secretFromBody(readBody());
    $target = is_file($keyFile) ? $keyFile : $dataKeyFile; // 예전 방식(api.php 옆 secret.php)이면 그 파일을 바꿈
    $tdir = dirname($target);
    if (!is_writable($tdir) || (is_file($target) && !is_writable($target))) failRequest(500, 'Secret file not writable');
    $tmp = @tempnam($tdir, '.secret-');
    if ($tmp === false || realpath(dirname($tmp)) !== realpath($tdir)
        || @file_put_contents($tmp, $php) !== strlen($php) || !@rename($tmp, $target)) {
        if ($tmp !== false) @unlink($tmp);
        failRequest(500, 'Cannot save access phrase');
    }
    if (function_exists('opcache_invalidate')) @opcache_invalidate($target, true); // include한 옛 해시가 캐시에 남지 않게
    echo json_encode(['ok' => true]);
    exit;
}

// 공유 링크 목록 (만든 사람만)
if (isset($_GET['shares']) && $method === 'GET') {
    $list = [];
    foreach ((array) @glob($shareDir . '/*.json') as $path) {
        $sh = json_decode((string) @file_get_contents($path));
        if (!is_object($sh)) continue;
        $list[] = ['code' => basename($path, '.json'), 'lid' => $sh->lid ?? '', 'title' => $sh->title ?? '', 'date' => $sh->date ?? '', 'sharedAt' => $sh->sharedAt ?? ''];
    }
    usort($list, function ($a, $b) { return strcmp($b['sharedAt'], $a['sharedAt']); });
    echo json_encode(['shares' => $list], JSON_UNESCAPED_UNICODE);
    exit;
}

// 설정(테마·디데이·대사): data/settings.json 하나. 더 나중에 바꾼 쪽을 고르는 건 앱이 합니다.
$settingsFile = $dir . '/settings.json';
if (isset($_GET['settings']) && $method === 'GET') {
    clearstatcache(true, $settingsFile);
    $saved = file_exists($settingsFile) ? json_decode((string) @file_get_contents($settingsFile)) : null;
    if (!is_object($saved)) {
        http_response_code(204);
        exit;
    }
    echo json_encode(['settings' => $saved], JSON_UNESCAPED_UNICODE);
    exit;
}

// 서버 백업: 앱의 「전체 백업」 파일과 같은 형식 (지금 학습지 + 보관함 전체 + 설정 + 단어 외움 상태)
$backupDir = $dir . '/backups';
$backupKeep = 14; // 날짜별 자동 백업을 최근 며칠치 남길지
function readJsonFile($path, $assoc = false) {
    clearstatcache(true, $path);
    if (!file_exists($path)) return null;
    return json_decode((string) @file_get_contents($path), $assoc);
}
function buildBackup($dir) {
    $note = readJsonFile($dir . '/lesson.json');
    $library = [];
    $index = readJsonFile($dir . '/archive/index.json');
    if (is_array($index)) {
        foreach ($index as $m) {
            if (!is_object($m) || !is_string($m->id ?? null) || !preg_match('/^arc_[a-z0-9]+$/D', $m->id)) continue;
            $e = readJsonFile($dir . '/archive/' . $m->id . '.json');
            if (is_object($e)) $library[] = $e;
        }
    }
    $settings = readJsonFile($dir . '/settings.json');
    $marks = readJsonFile($dir . '/words.json');
    return [
        'app' => 'zh-notepad', 'version' => 2, 'kind' => 'full', 'from' => 'server',
        'savedAt' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z'),
        'lesson' => is_object($note) && is_object($note->lesson ?? null) ? $note->lesson : null,
        'library' => $library,
        'settings' => is_object($settings) ? $settings : null,
        'marks' => is_object($marks) ? $marks : (object) [],
    ];
}
function backupDates($backupDir) {
    $dates = [];
    foreach ((array) @glob($backupDir . '/*.json') as $path) {
        $name = basename($path, '.json');
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/D', $name)) $dates[$name] = filesize($path);
    }
    krsort($dates);
    return $dates;
}
if (isset($_GET['backups']) && $method === 'GET') {
    $list = [];
    foreach (backupDates($backupDir) as $date => $size) $list[] = ['date' => $date, 'size' => $size];
    echo json_encode(['backups' => $list]);
    exit;
}
if (isset($_GET['backup']) && $method === 'GET') {
    $which = (string) $_GET['backup'];
    if ($which === 'now') {
        $json = json_encode(buildBackup($dir), JSON_UNESCAPED_UNICODE);
        if ($json === false) failRequest(500, 'Cannot build backup');
        echo $json;
        exit;
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $which) || !is_file("$backupDir/$which.json")) failRequest(404, 'No such backup');
    readfile("$backupDir/$which.json");
    exit;
}

// 듣기 파일(mp3 등): 문항마다 하나. 앱이 붙인 id(a_…)로 data/audio/<id>.audio + <id>.json(이름·크기·형식)
// GET ?audio=<id> 파일 받기 · POST ?audio=<id> 파일 본문 그대로 올리기 · POST ?audio=<id>&remove=1 지우기
// 크기는 따로 막지 않습니다. 호스팅의 PHP 한도(post_max_size)를 넘으면 그 한도를 알려 줍니다.
// 서버 백업(JSON)에는 들어가지 않습니다.
if (isset($_GET['audio'])) {
    $aid = (string) $_GET['audio'];
    if (!preg_match('/^a_[a-z0-9]{6,40}$/D', $aid)) failRequest(400, 'Invalid audio id');
    $audioDir = $dir . '/audio';
    $audioFile = "$audioDir/$aid.audio";
    $audioMeta = "$audioDir/$aid.json";
    if ($method === 'GET') {
        clearstatcache(true, $audioFile);
        if (!is_file($audioFile)) failRequest(404, 'No audio');
        $m = readJsonFile($audioMeta, true);
        $mime = is_array($m) && is_string($m['type'] ?? null) && preg_match('#^audio/[\w.+-]{1,60}$#D', $m['type']) ? $m['type'] : 'audio/mpeg';
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($audioFile));
        readfile($audioFile);
        exit;
    }
    if (isset($_GET['remove'])) {
        @unlink($audioFile);
        @unlink($audioMeta);
        echo json_encode(['ok' => true]);
        exit;
    }
    $want = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    $toBytes = function ($v) {
        $v = trim((string) $v);
        $n = (float) $v;
        $u = strtolower(substr($v, -1));
        return (int) ($u === 'g' ? $n * 1073741824 : ($u === 'm' ? $n * 1048576 : ($u === 'k' ? $n * 1024 : $n)));
    };
    $max = $toBytes(ini_get('post_max_size'));
    if ($max > 0 && $want > $max) failRequest(413, 'Over server limit ' . ini_get('post_max_size'));
    if (!is_dir($audioDir) && !@mkdir($audioDir, 0750)) failRequest(500, 'Cannot create audio directory');
    $tmp = @tempnam($audioDir, '.up-');
    $in = @fopen('php://input', 'rb');
    $out = $tmp === false ? false : @fopen($tmp, 'wb');
    if (!$in || !$out) {
        if ($tmp !== false) @unlink($tmp);
        failRequest(500, 'Cannot save audio');
    }
    $got = stream_copy_to_stream($in, $out); // 한 번에 메모리에 올리지 않고 그대로 옮김
    fclose($in);
    fclose($out);
    if ($got === false || $got === 0 || ($want > 0 && $got !== $want)) {
        @unlink($tmp);
        failRequest($got === 0 && $want > 0 ? 413 : 400, $got === 0 && $want > 0 ? 'Over server limit ' . ini_get('post_max_size') : 'Upload incomplete');
    }
    $name = rawurldecode((string) ($_SERVER['HTTP_X_AUDIO_NAME'] ?? ''));
    if (!preg_match('//u', $name)) $name = '';
    $name = function_exists('mb_substr') ? mb_substr($name, 0, 120, 'UTF-8') : substr($name, 0, 120);
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    $meta = ['name' => $name, 'size' => $got, 'type' => preg_match('#^audio/[\w.+-]{1,60}$#D', $type) ? $type : 'audio/mpeg',
        'at' => gmdate('Y-m-d\TH:i:s\Z')];
    if (!@rename($tmp, $audioFile)) {
        @unlink($tmp);
        failRequest(500, 'Cannot save audio');
    }
    @file_put_contents($audioMeta, json_encode($meta, JSON_UNESCAPED_UNICODE));
    echo json_encode($meta, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'GET') {
    $note = readNote($file);
    if ($note === null) {
        http_response_code(204);
        exit;
    }
    echo json_encode($note, JSON_UNESCAPED_UNICODE);
    exit;
}

$type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if ($type !== 'application/json') failRequest(415, 'Expected application/json');

$limit = 4 * 1024 * 1024;
$raw = file_get_contents('php://input', false, null, 0, $limit + 1);
if ($raw === false) failRequest(400, 'Cannot read request');
if (strlen($raw) > $limit) failRequest(413, 'Note too large');
$body = json_decode($raw);
if (!is_object($body)) failRequest(400, 'Invalid JSON');

// 파일을 임시 파일에 쓴 뒤 한 번에 교체합니다.
function writeJson($dir, $path, $value) {
    $json = json_encode($value, JSON_UNESCAPED_UNICODE);
    $tmp = @tempnam($dir, '.tmp-');
    if ($tmp === false || $json === false || realpath(dirname($tmp)) !== realpath($dir)
        || @file_put_contents($tmp, $json) !== strlen($json) || !@rename($tmp, $path)) {
        if ($tmp !== false) @unlink($tmp);
        return false;
    }
    return true;
}
// 날짜별 자동 백업: 그날 처음 저장하기 직전에 지금 서버 기록 전체를 data/backups/<날짜>.json으로 남깁니다.
// 실수로 덮어쓰거나 지워도 앱의 「서버 백업」에서 그 날짜로 되돌릴 수 있습니다. 실패해도 저장은 계속합니다.
$todayBackup = $backupDir . '/' . (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))->format('Y-m-d') . '.json';
clearstatcache(true, $todayBackup);
if (!file_exists($todayBackup) && (is_dir($backupDir) || @mkdir($backupDir, 0750))) {
    $block = @fopen($dir . '/backups.lock', 'c');
    if ($block && flock($block, LOCK_EX)) {
        clearstatcache(true, $todayBackup);
        $hasData = file_exists($file) || file_exists($dir . '/archive/index.json') || file_exists($dir . '/words.json');
        if (!file_exists($todayBackup) && $hasData && writeJson($backupDir, $todayBackup, buildBackup($dir))) {
            foreach (array_slice(array_keys(backupDates($backupDir)), $backupKeep) as $old) @unlink("$backupDir/$old.json");
        }
        flock($block, LOCK_UN);
    }
    if ($block) fclose($block);
}
function archiveMeta($e) {
    $meta = ['id' => $e->id, 'title' => $e->title, 'date' => $e->date, 'savedAt' => $e->savedAt];
    // 단어 학습지 등 기록 종류 (보관함 목록에서 내용 없이도 구분)
    if (isset($e->kind) && is_string($e->kind) && preg_match('/^[a-z]{1,16}$/D', $e->kind)) $meta['kind'] = $e->kind;
    // 같은 학습지를 기기마다 따로 보관해도 한 기록으로 모이게 하는 학습지 id
    if (isset($e->lid) && is_string($e->lid) && preg_match('/^l_[a-z0-9]{4,40}$/D', $e->lid)) $meta['lid'] = $e->lid;
    return (object) $meta;
}

// 단어 외움 상태: data/words.json 하나에 { 한자: {k: 1|0, at: 바꾼 시각} }.
// 보낸 단어마다 더 나중에 바꾼 쪽(at)을 남기고, 합친 전체를 돌려줍니다 (기기끼리 덮어쓰지 않음).
if (isset($_GET['words'])) {
    $put = $body->put ?? null;
    if (!is_object($put)) failRequest(400, 'Expected put');
    $wfile = $dir . '/words.json';
    $lock = @fopen($dir . '/words.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock words');
    clearstatcache(true, $wfile);
    $all = [];
    if (file_exists($wfile)) {
        $all = json_decode((string) @file_get_contents($wfile), true);
        if (!is_array($all)) failRequest(500, 'Cannot read words');
    }
    $changed = false;
    foreach (get_object_vars($put) as $k => $m) {
        $k = (string) $k;
        if ($k === '' || strlen($k) > 100 || !is_object($m) || !in_array($m->k ?? null, [0, 1], true)
            || !is_string($m->at ?? null) || $m->at === '' || strlen($m->at) > 64) failRequest(400, 'Invalid word mark');
        $cur = $all[$k] ?? null;
        if (!is_array($cur) || !is_string($cur['at'] ?? null) || strcmp($m->at, $cur['at']) > 0) {
            $all[$k] = ['k' => $m->k, 'at' => $m->at];
            $changed = true;
        }
    }
    if ($changed && !writeJson($dir, $wfile, (object) $all)) failRequest(500, 'Cannot save words');
    flock($lock, LOCK_UN);
    fclose($lock);
    echo json_encode(['marks' => (object) $all], JSON_UNESCAPED_UNICODE);
    exit;
}

// 공유 링크 만들기 {lid, title, date, lesson} · 지우기 {remove: 코드}
// 학습지마다(lid) 링크 하나. 다시 공유해도 같은 링크이고, 보는 쪽(share.php)은 늘 최신 내용을 보여 줍니다.
// lesson은 학습지를 서버에서 찾지 못할 때만 쓰는 예비 사본입니다.
if (isset($_GET['share'])) {
    if (isset($body->remove)) {
        if (!$validCode($body->remove)) failRequest(400, 'Invalid code');
        @unlink("$shareDir/{$body->remove}.json");
        echo json_encode(['ok' => true]);
        exit;
    }
    $lid = $body->lid ?? null;
    if (!is_string($lid) || !preg_match('/^l_[a-z0-9]{4,40}$/D', $lid) || !is_object($body->lesson ?? null)
        || !is_string($body->title ?? null) || !is_string($body->date ?? null)
        || strlen($body->title) > 200 || strlen($body->date) > 20) failRequest(400, 'Expected lid, lesson, title and date');
    if (!is_dir($shareDir) && !@mkdir($shareDir, 0750)) failRequest(500, 'Cannot create share directory');
    $lock = @fopen($dir . '/shares.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock shares');
    $code = '';
    foreach ((array) @glob($shareDir . '/*.json') as $path) {
        $sh = json_decode((string) @file_get_contents($path));
        if (is_object($sh) && ($sh->lid ?? '') === $lid) { $code = basename($path, '.json'); break; }
    }
    if ($code === '') {
        $abc = 'abcdefghijkmnpqrstuvwxyz23456789'; // 헷갈리는 글자(l, o, 0, 1) 뺌
        do {
            $code = '';
            for ($i = 0; $i < 7; $i++) $code .= $abc[random_int(0, strlen($abc) - 1)];
        } while (file_exists("$shareDir/$code.json"));
    }
    $share = ['lid' => $lid, 'title' => $body->title, 'date' => $body->date, 'sharedAt' => gmdate('Y-m-d\TH:i:s\Z'), 'lesson' => $body->lesson];
    if (!writeJson($shareDir, "$shareDir/$code.json", $share)) failRequest(500, 'Cannot save share');
    flock($lock, LOCK_UN);
    fclose($lock);
    echo json_encode(['code' => $code]);
    exit;
}

if (isset($_GET['settings'])) {
    if (!is_object($body->settings ?? null)) failRequest(400, 'Expected settings');
    if (strlen(json_encode($body->settings)) > 256 * 1024) failRequest(413, 'Settings too large');
    if (!writeJson($dir, $settingsFile, $body->settings)) failRequest(500, 'Cannot save settings');
    echo json_encode(['ok' => true]);
    exit;
}

if (isset($_GET['archive'])) {
    // 보관함: 기록마다 data/archive/<id>.json, 목록은 data/archive/index.json (개수 제한 없음)
    $add = $body->add ?? [];
    $remove = $body->remove ?? [];
    $get = $body->get ?? [];
    if (!is_array($add) || !is_array($remove) || !is_array($get) || count($get) > 50) failRequest(400, 'Invalid archive changes');
    $validId = function ($id) { return is_string($id) && preg_match('/^arc_[a-z0-9]+$/D', $id); };
    foreach ($add as $e) {
        if (!is_object($e) || !$validId($e->id ?? null) || !is_string($e->title ?? null) || !is_string($e->date ?? null)
            || !is_string($e->savedAt ?? null) || !is_array($e->lesson->words ?? null)) failRequest(400, 'Invalid archive entry');
    }
    foreach (array_merge($remove, $get) as $id) if (!$validId($id)) failRequest(400, 'Invalid archive id');

    $adir = $dir . '/archive';
    if (!is_dir($adir) && !@mkdir($adir, 0750)) failRequest(500, 'Cannot create archive directory');
    $indexFile = $adir . '/index.json';
    $lock = @fopen($dir . '/archive.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock archive');

    clearstatcache();
    if (file_exists($indexFile)) {
        $index = json_decode((string) @file_get_contents($indexFile));
        if (!is_array($index)) failRequest(500, 'Cannot read archive');
    } else {
        // 예전 형식(archive.json 한 파일)을 기록별 파일로 옮깁니다. 원본은 지우지 않습니다.
        $index = [];
        $old = $dir . '/archive.json';
        if (file_exists($old)) {
            $entries = json_decode((string) @file_get_contents($old));
            if (!is_array($entries)) failRequest(500, 'Cannot read old archive');
            foreach ($entries as $e) {
                if (!is_object($e) || !$validId($e->id ?? null)) continue;
                if (!writeJson($adir, "$adir/{$e->id}.json", $e)) failRequest(500, 'Cannot migrate archive');
                $index[] = archiveMeta($e);
            }
        }
        if (!writeJson($adir, $indexFile, $index)) failRequest(500, 'Cannot save archive index');
    }

    if ($add || $remove) {
        $byId = [];
        foreach ($index as $m) $byId[$m->id] = $m;
        foreach ($add as $e) {
            if (!writeJson($adir, "$adir/{$e->id}.json", $e)) failRequest(500, 'Cannot save archive entry');
            $byId[$e->id] = archiveMeta($e);
        }
        foreach ($remove as $id) {
            unset($byId[$id]);
            @unlink("$adir/$id.json");
        }
        $index = array_values($byId);
        usort($index, function ($a, $b) { return strcmp($b->savedAt, $a->savedAt) ?: strcmp($b->id, $a->id); });
        if (!writeJson($adir, $indexFile, $index)) failRequest(500, 'Cannot save archive index');
    }

    $entries = [];
    foreach ($get as $id) {
        $path = "$adir/$id.json";
        if (!file_exists($path)) continue;
        $e = json_decode((string) @file_get_contents($path));
        if (is_object($e)) $entries[] = $e;
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    echo json_encode(['library' => $index, 'entries' => $entries], JSON_UNESCAPED_UNICODE);
    exit;
}
if (!property_exists($body, 'baseAt')
    || ($body->baseAt !== null && !is_string($body->baseAt))
    || !is_object($body->lesson ?? null)
    || !is_array($body->lesson->words ?? null)) {
    failRequest(400, 'Expected baseAt and lesson');
}

// 교체되는 JSON 자체가 아니라 고정된 잠금 파일을 사용합니다.
$lock = @fopen($dir . '/lesson.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock note');

$current = readNote($file);
$previous = $current->savedAt ?? null;
if ($body->baseAt !== $previous) failRequest(409, 'Server version changed');

$utc = new DateTimeZone('UTC');
$now = new DateTimeImmutable('now', $utc);
$format = 'Y-m-d\TH:i:s.v\Z';
$savedAt = $now->format($format);
// 같은 밀리초에 저장되거나 서버 시계가 뒤로 가도 버전 값은 증가합니다.
if ($previous !== null && strcmp($savedAt, $previous) <= 0) {
    $last = DateTimeImmutable::createFromFormat($format, $previous, $utc);
    if (!$last) failRequest(500, 'Invalid stored timestamp');
    $savedAt = $last->modify('+1000 microseconds')->format($format);
}

$json = json_encode(['savedAt' => $savedAt, 'lesson' => $body->lesson], JSON_UNESCAPED_UNICODE);
if ($json === false) failRequest(400, 'Invalid lesson');

$tmp = @tempnam($dir, '.lesson-');
if ($tmp === false) failRequest(500, 'Cannot create temporary file');
if (realpath(dirname($tmp)) !== realpath($dir)
    || @file_put_contents($tmp, $json) !== strlen($json)
    || !@rename($tmp, $file)) {
    @unlink($tmp);
    failRequest(500, 'Cannot replace note');
}
flock($lock, LOCK_UN);
fclose($lock);
echo json_encode(['savedAt' => $savedAt]);