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

// 덩어리 표현: 문제 창·프리노트에선 골라 넣기, 직접 쓴 학습지(독해 풀이)에선 보여 주기만
const PHRASES_HINT = "phrases: 낱말 하나씩 나누면 뜻이 안 잡히는 덩어리 표현 가운데 이 글에 나온 것 0~5개 (성어·관용구·고정 구문·늘 같이 쓰는 짝, 예: 不得不, 对…感兴趣, 一举两得, 说不定). 낱말 하나짜리 쉬운 단어는 넣지 않는다. zh 글에 나온 모양 그대로 (떨어진 짝은 …로), py 성조 부호 병음, ko 한국어 뜻 짧게.";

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

// AI 도우미 (Gemini, 키를 넣은 사이트만): 글(?ai=ask)과 음성(?ai=tts). 키는 data/ai.php에만 두고 브라우저에는 보내지 않음.
$aiFile = $dir . '/ai.php';
$aiBase = getenv('HSK_AI_BASE') ?: 'https://generativelanguage.googleapis.com/v1beta'; // 로컬 시험용으로 바꿀 수 있음
function aiConf($aiFile) {
    clearstatcache(true, $aiFile);
    $c = is_file($aiFile) ? (include $aiFile) : null;
    return is_array($c) && is_string($c['key'] ?? null) && $c['key'] !== '' ? $c : null;
}
// → [HTTP 상태, 응답 배열 또는 null]
function aiCall($url, $key, $body = null, $wait = 110) {
    $headers = ['x-goog-api-key: ' . $key, 'Content-Type: application/json'];
    $json = $body === null ? null : json_encode($body, JSON_UNESCAPED_UNICODE);
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => $wait, CURLOPT_CONNECTTIMEOUT => 10]);
        if ($json !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, $json); }
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['method' => $json === null ? 'GET' : 'POST', 'header' => implode("\r\n", $headers),
            'content' => (string) $json, 'timeout' => $wait, 'ignore_errors' => true]]);
        $raw = @file_get_contents($url, false, $ctx);
        $status = preg_match('#^HTTP/\S+ (\d{3})#', $http_response_header[0] ?? '', $m) ? (int) $m[1] : 0;
    }
    return [$raw === false ? 0 : $status, is_string($raw) ? json_decode($raw, true) : null];
}
// 이 키로 쓸 수 있는 모델: 글 모델 · 음성(tts) 모델. 새 세대가 위로, 같은 세대면 Pro가 아래로
function aiModels($base, $key) {
    [$st, $res] = aiCall($base . '/models?pageSize=1000', $key, null, 20);
    if ($st !== 200 || !is_array($res['models'] ?? null)) return [$st, null];
    $out = [];
    $tts = [];
    foreach ($res['models'] as $m) {
        $id = preg_replace('#^models/#', '', (string) ($m['name'] ?? ''));
        if (!preg_match('/^gemini-[\w.-]+$/D', $id) || !in_array('generateContent', (array) ($m['supportedGenerationMethods'] ?? []), true)) continue;
        if (preg_match('/tts/i', $id)) { $tts[] = $id; continue; }
        if (preg_match('/image|audio|live|embed|robotics|computer|native/i', $id)) continue;
        $out[] = $id;
    }
    $sort = function ($a, $b) { return aiVer($b) <=> aiVer($a) ?: preg_match('/pro/', $a) <=> preg_match('/pro/', $b) ?: strnatcmp($b, $a); };
    usort($tts, $sort);
    usort($out, $sort);
    return [200, array_values(array_unique($out)), array_values(array_unique($tts))];
}
// 처음 고를 글 모델: 새 세대부터 실제로 짧게 불러 보아 처음 답한 것 (미리보기·lite·Pro는 뒤로: 느리고 비쌈)
function aiVer($m) { return preg_match('/^gemini-(\d+(?:\.\d+)?)/', $m, $x) ? (float) $x[1] : 0; }
function aiPickModel($base, $key, $models) {
    $order = $models;
    usort($order, function ($a, $b) {
        $pa = preg_match('/preview|exp|lite|pro/', $a); $pb = preg_match('/preview|exp|lite|pro/', $b);
        return aiVer($b) <=> aiVer($a) ?: $pa <=> $pb ?: strnatcmp($b, $a);
    });
    foreach (array_slice($order, 0, 6) as $m) {
        [$st] = aiCall($base . '/models/' . rawurlencode($m) . ':generateContent', $key,
            ['contents' => [['role' => 'user', 'parts' => [['text' => 'Reply with OK.']]]]], 25);
        if ($st === 200) return $m;
    }
    return $order[0] ?? '';
}
// 경량 모델 2개: 이름에 lite가 든 것 (새 세대부터), 모자라면 Pro 아닌 flash
function aiLite($models) {
    $lite = array_values(array_filter($models, function ($m) { return preg_match('/lite/i', $m); }));
    $flash = array_values(array_filter($models, function ($m) { return preg_match('/flash/i', $m) && !preg_match('/lite|pro/i', $m); }));
    return array_slice(array_merge($lite, $flash), 0, 2);
}
// 자동: 값싼 것부터 — lite → flash → 그 밖 → Pro(유료, 마지막). 같은 무리 안에서는 새 세대부터.
function aiAuto($models) {
    $rank = function ($m) { return preg_match('/lite/i', $m) ? 0 : (preg_match('/pro/i', $m) ? 3 : (preg_match('/flash/i', $m) ? 1 : 2)); };
    $out = array_values($models);
    usort($out, function ($a, $b) use ($rank) { return $rank($a) <=> $rank($b) ?: aiVer($b) <=> aiVer($a) ?: strnatcmp($b, $a); });
    return array_slice($out, 0, 5);
}
function aiSave($aiFile, $dir, $conf) {
    $php = "<?php\n// AI 도우미(Gemini) API 키. 앱 설정에서 바꾸거나 지웁니다. 저장소에 올리지 않습니다.\nreturn " . var_export($conf, true) . ";\n";
    $tmp = @tempnam($dir, '.ai-');
    if ($tmp === false || @file_put_contents($tmp, $php) !== strlen($php) || !@rename($tmp, $aiFile)) {
        if ($tmp !== false) @unlink($tmp);
        failRequest(500, 'Cannot save AI settings');
    }
    if (function_exists('opcache_invalidate')) @opcache_invalidate($aiFile, true);
}
// tts: 읽어 주기 엔진 ('' = 기기 음성 · 'qwen' · Gemini 음성 모델 이름)
function aiStatus($c, $q) {
    return ['set' => !!$c, 'model' => $c['model'] ?? '', 'models' => $c['models'] ?? [], 'hint' => $c ? substr($c['key'], -4) : '',
        'tts' => $q && !empty($q['on']) ? 'qwen' : ($c['tts'] ?? ''), 'ttsModels' => $c['ttsModels'] ?? [], 'voice' => $c['voice'] ?? 'Kore', 'lite' => $c ? aiLite($c['models'] ?? []) : [],
        'qwen' => ['set' => !!$q, 'hint' => $q ? substr($q['key'], -4) : '', 'voice' => $q['voice'] ?? 'Cherry', 'voices' => QWEN_VOICES]];
}
function pcmWav($pcm, $rate) {
    return 'RIFF' . pack('V', 36 + strlen($pcm)) . 'WAVEfmt ' . pack('VvvVVvv', 16, 1, 1, $rate, $rate * 2, 2, 16) . 'data' . pack('V', strlen($pcm)) . $pcm;
}
function wavPcm($wav) {
    $rate = strlen($wav) >= 28 ? unpack('V', substr($wav, 24, 4))[1] : 24000;
    $at = strpos($wav, 'data', 12);
    return [$at === false ? '' : substr($wav, $at + 8), $rate ?: 24000];
}
// 음성 받기 기록 (최근 30개): 실패 알림에 함께 보여 줌
function ttsLog($dir, $e) {
    $f = $dir . '/tts-log.json';
    $all = json_decode((string) @file_get_contents($f), true);
    $all = is_array($all) ? array_slice($all, -29) : [];
    $all[] = ['t' => time()] + $e;
    @file_put_contents($f, json_encode($all, JSON_UNESCAPED_UNICODE), LOCK_EX);
}
// 줄 앞 「@목소리@」: 듣기 대화의 남·여 목소리
function aiLineVoice($l, $default) {
    return preg_match('/^@([A-Za-z]{2,20})@(.*)$/su', $l, $m) ? [$m[1], $m[2]] : [$default, $l];
}
// 읽어 주기 엔진 Qwen3-TTS (Alibaba Cloud DashScope, 싱가포르). 키는 data/qwen.php에만 두고 브라우저에는 보내지 않음.
//  Gemini 키와 따로: Gemini 키 없이도 씀. on = 읽어 주기를 Qwen으로.
$qwenFile = $dir . '/qwen.php';
$qwenBase = getenv('HSK_QWEN_BASE') ?: 'https://dashscope-intl.aliyuncs.com/api/v1'; // 로컬 시험용으로 바꿀 수 있음
const QWEN_TTS = 'qwen3-tts-flash';
const QWEN_VOICES = ['Cherry', 'Serena', 'Ethan', 'Neil', 'Chelsie', 'Maia', 'Kai'];
const QWEN_MAX = 600; // 한 번에 읽을 수 있는 글자 수
function qwenConf($f) {
    clearstatcache(true, $f);
    $c = is_file($f) ? (include $f) : null;
    return is_array($c) && is_string($c['key'] ?? null) && $c['key'] !== '' ? $c : null;
}
function qwenSave($f, $dir, $c) {
    $php = "<?php\n// 읽어 주기 Qwen3-TTS(DashScope) API 키. 앱 설정에서 바꾸거나 지웁니다. 저장소에 올리지 않습니다.\nreturn " . var_export($c, true) . ";\n";
    $tmp = @tempnam($dir, '.qwen-');
    if ($tmp === false || @file_put_contents($tmp, $php) !== strlen($php) || !@rename($tmp, $f)) {
        if ($tmp !== false) @unlink($tmp);
        failRequest(500, 'Cannot save TTS settings');
    }
    if (function_exists('opcache_invalidate')) @opcache_invalidate($f, true);
}
// 듣기 대화의 Gemini 목소리 이름(@Charon@ 등)을 Qwen 목소리로
function qwenVoice($v) {
    return ['Charon' => 'Ethan', 'Kore' => 'Cherry', 'Puck' => 'Neil'][$v] ?? (in_array($v, QWEN_VOICES, true) ? $v : 'Cherry');
}
// 앱이 보낸 줄 목록 → 앞뒤 공백을 뺀 글 (빈 줄 뺌)
function ttsLines($v) {
    return array_values(array_filter(array_map(function ($l) { return is_string($l) ? trim($l) : ''; }, (array) $v), 'strlen'));
}
// 줄 하나를 모델 $m으로 읽은 음성 파일 이름 (data/tts/<이름>.mp3 또는 .wav). $qdv·$dv: Qwen·Gemini 기본 목소리
function ttsName($l, $m, $qdv, $dv) {
    if ($m === QWEN_TTS) { [$v, $t] = aiLineVoice($l, $qdv); $v = qwenVoice($v); } else [$v, $t] = aiLineVoice($l, $dv);
    return 'l_' . sha1($m . '|' . $v . '|' . $t);
}
// 줄들을 읽은 음성이 있을 수 있는 파일 이름 모두 (키가 있는 엔진마다, 지금 목소리로) → [이름 => true]
function ttsNamesFor($lines, $conf, $qconf) {
    $models = $conf ? array_unique(array_filter(array_merge([(string) ($conf['tts'] ?? '')], (array) ($conf['ttsModels'] ?? [])), 'strlen')) : [];
    if ($qconf) $models[] = QWEN_TTS;
    $qdv = $qconf['voice'] ?? 'Cherry';
    $dv = $conf['voice'] ?? 'Kore';
    $names = [];
    foreach (ttsLines($lines) as $l) foreach ($models as $m) $names[ttsName($l, $m, $qdv, $dv)] = true;
    return $names;
}
// 여러 HTTP 요청을 한꺼번에 (curl이 없으면 하나씩). $reqs: [[url, 헤더 배열, 본문 문자열 또는 null], ...] → [[상태, 응답 문자열], ...]
function httpMany($reqs, $wait) {
    $out = [];
    if (function_exists('curl_multi_init')) {
        $mh = curl_multi_init();
        $hs = [];
        foreach ($reqs as $k => [$url, $headers, $body]) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => $wait, CURLOPT_CONNECTTIMEOUT => 10]);
            if ($body !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, $body); }
            curl_multi_add_handle($mh, $ch);
            $hs[$k] = $ch;
        }
        do { $st = curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1); } while ($run && $st === CURLM_OK);
        foreach ($hs as $k => $ch) {
            $raw = curl_multi_getcontent($ch);
            $out[$k] = [(int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE), is_string($raw) ? $raw : ''];
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
        }
        curl_multi_close($mh);
        return $out;
    }
    foreach ($reqs as $k => [$url, $headers, $body]) {
        $ctx = stream_context_create(['http' => ['method' => $body === null ? 'GET' : 'POST', 'header' => implode("\r\n", $headers),
            'content' => (string) $body, 'timeout' => $wait, 'ignore_errors' => true]]);
        $raw = @file_get_contents($url, false, $ctx);
        $out[$k] = [preg_match('#^HTTP/\S+ (\d{3})#', $http_response_header[0] ?? '', $m) ? (int) $m[1] : 0, is_string($raw) ? $raw : ''];
    }
    return $out;
}
// 600자 넘는 글은 문장 끝에서 나눔
function qwenParts($t) {
    $parts = [];
    $cur = '';
    foreach (preg_split('/(?<=[。！？!?；;\n])/u', $t, -1, PREG_SPLIT_NO_EMPTY) ?: [$t] as $s) {
        while (mb_strlen($s, 'UTF-8') > QWEN_MAX) { $parts[] = mb_substr($s, 0, QWEN_MAX, 'UTF-8'); $s = mb_substr($s, QWEN_MAX, null, 'UTF-8'); }
        if ($cur !== '' && mb_strlen($cur . $s, 'UTF-8') > QWEN_MAX) { $parts[] = $cur; $cur = ''; }
        $cur .= $s;
    }
    if (trim($cur) !== '') $parts[] = $cur;
    return array_values(array_filter(array_map('trim', $parts), 'strlen'));
}
// 글 여러 개를 Qwen으로 (4개씩 함께). $jobs: [[글, 목소리], ...] → [['wav' => …] 또는 ['fail' => [...]], ...]
//  답의 output.audio.url(24시간만 열리는 wav)을 바로 받아 옴. 600자 넘는 글은 나눠 읽고 0.3초 쉼으로 이음.
function qwenSynth($base, $key, $jobs) {
    $calls = [];
    foreach ($jobs as $j => [$text, $voice]) foreach (qwenParts($text) as $p) $calls[] = [$j, $p, $voice];
    $res = [];
    $fail = [];
    foreach (array_chunk($calls, 4, true) as $group) {
        $reqs = [];
        foreach ($group as $c => [$j, $p, $voice]) $reqs[$c] = [$base . '/services/aigc/multimodal-generation/generation',
            ['Authorization: Bearer ' . $key, 'Content-Type: application/json'],
            json_encode(['model' => QWEN_TTS, 'input' => ['text' => $p, 'voice' => $voice, 'language_type' => 'Chinese']], JSON_UNESCAPED_UNICODE)];
        $got = httpMany($reqs, 60);
        $gets = [];
        foreach ($got as $c => [$st, $raw]) {
            $r = json_decode($raw, true);
            $url = is_array($r) ? (string) ($r['output']['audio']['url'] ?? '') : '';
            $data = is_array($r) ? (string) ($r['output']['audio']['data'] ?? '') : '';
            if ($st === 200 && $url !== '') $gets[$c] = [$url, [], null];
            elseif ($st === 200 && $data !== '') $res[$c] = base64_decode($data);
            else $fail[$calls[$c][0]] = ['error' => 'Qwen error', 'qwen' => $st === 200 ? 500 : $st,
                'detail' => substr(is_array($r) ? trim(($r['code'] ?? '') . ': ' . ($r['message'] ?? ''), ': ') : '', 0, 300)];
        }
        foreach (httpMany($gets, 60) as $c => [$st, $wav]) {
            if ($st === 200 && strlen($wav) > 44) $res[$c] = $wav;
            else $fail[$calls[$c][0]] = ['error' => 'Qwen error', 'qwen' => $st ?: 0, 'detail' => '음성 파일 받기 실패'];
        }
    }
    $out = [];
    foreach ($jobs as $j => $x) {
        if (isset($fail[$j])) { $out[$j] = ['fail' => $fail[$j]]; continue; }
        $pcm = [];
        $rate = 24000;
        foreach ($calls as $c => [$jj]) if ($jj === $j) {
            [$p, $rate] = substr($res[$c], 0, 4) === 'RIFF' ? wavPcm($res[$c]) : [$res[$c], 24000];
            $pcm[] = $p;
        }
        $out[$j] = ['wav' => pcmWav(implode(str_repeat("\0\0", (int) ($rate * 0.3)), $pcm), $rate)];
    }
    return $out;
}
// 듣기 대화의 「男：」 같은 표시는 읽지 않음
function ttsPlain($text) {
    return trim(preg_replace('/\s*(?<![\p{Han}A-Za-z])(?:男[一二12]?|女[一二12]?|问|答|旁白|[AB甲乙])\s*[:：]\s*/u', "\n", $text));
}
// 여러 줄을 이어 읽은 소리를 줄마다 나눔. 먼저 문장(。！？)마다 잘라 줄별로 다시 붙이고(문장 사이 0.4초),
// 안 맞으면 줄 경계만 찾아 자름 (자를 곳이 적어 더 잘 맞음). 둘 다 안 되면 null.
function pcmLines($pcm, $rate, $lines) {
    $pieces = [];
    $pc = [];
    foreach ($lines as $l) {
        $t = aiLineVoice($l, '')[1];
        $ss = preg_split('/(?<=[。！？!?])(?=.)/su', $t, -1, PREG_SPLIT_NO_EMPTY) ?: [$t];
        $pc[] = count($ss);
        foreach ($ss as $x) $pieces[] = max(1, function_exists('mb_strlen') ? mb_strlen($x, 'UTF-8') : strlen($x) / 3);
    }
    $parts = pcmSplit($pcm, $rate, $pieces);
    if (!$parts) {
        $w = [];
        foreach ($pc as $c) $w[] = array_sum(array_splice($pieces, 0, $c));
        return pcmSplit($pcm, $rate, $w);
    }
    $out = [];
    $at = 0;
    foreach ($pc as $c) { $out[] = implode(str_repeat("\0\0", (int) ($rate * 0.4)), array_slice($parts, $at, $c)); $at += $c; }
    return $out;
}
// 소리를 글자 수($w) 비율대로 나눔: 0.12초 넘는 쉼 가운데 길고 글자 비율로 본 자리에 가까운 곳을 고름(DP).
// 나눈 조각 길이가 글자 수와 너무 안 맞으면 null.
function pcmSplit($pcm, $rate, $w) {
    $n = count($w);
    $win = (int) ($rate / 100); // 10ms
    $frames = [];
    $peak = 0;
    $bytes = strlen($pcm);
    for ($o = 0; $o + $win * 2 <= $bytes; $o += $win * 2) {
        $e = 0;
        foreach (unpack('s*', substr($pcm, $o, $win * 2)) as $v) $e += $v * $v;
        $r = sqrt($e / $win) / 32768;
        $frames[] = $r;
        if ($r > $peak) $peak = $r;
    }
    if ($n < 2) return [$pcm];
    $quiet = max(0.003, $peak * 0.03);
    $gaps = [];
    $st = -1;
    $first = -1;
    $last = 0;
    foreach ($frames as $k => $v) {
        if ($v < $quiet) { if ($st < 0) $st = $k; }
        else { if ($first < 0) $first = $k; $last = $k; if ($st > 0 && $k - $st >= 12) $gaps[] = [$st, $k]; $st = -1; }
    }
    $G = count($gaps);
    if ($G < $n - 1 || $first < 0) return null;
    $tot = array_sum($w);
    $span = max(1, $last - $first);
    $want = [];
    $cum = 0;
    for ($j = 0; $j < $n - 1; $j++) { $cum += $w[$j]; $want[] = $first + $span * $cum / $tot; }
    // 점수 = 쉼 길이 - 0.5 × 기대 자리와의 거리 (10ms 단위)
    $sc = function ($j, $g) use ($gaps, $want) { return ($gaps[$g][1] - $gaps[$g][0]) - 0.5 * abs(($gaps[$g][0] + $gaps[$g][1]) / 2 - $want[$j]); };
    $best = [];
    $from = [];
    for ($g = 0; $g < $G; $g++) $best[0][$g] = $sc(0, $g);
    for ($j = 1; $j < $n - 1; $j++) {
        $runMax = -INF; $runAt = -1;
        for ($g = 0; $g < $G; $g++) {
            if ($g > 0 && $best[$j - 1][$g - 1] > $runMax) { $runMax = $best[$j - 1][$g - 1]; $runAt = $g - 1; }
            $best[$j][$g] = $runAt < 0 ? -INF : $runMax + $sc($j, $g);
            $from[$j][$g] = $runAt;
        }
    }
    $g = array_keys($best[$n - 2], max($best[$n - 2]))[0];
    if ($best[$n - 2][$g] === -INF) return null;
    $pick = [];
    for ($j = $n - 2; $j >= 0; $j--) { $pick[$j] = $gaps[$g]; if ($j > 0) $g = $from[$j][$g]; }
    ksort($pick);
    $edges = array_merge([[$first, $first]], $pick, [[$last + 1, $last + 1]]);
    $rates = [];
    for ($j = 0; $j < $n; $j++) $rates[] = max(1, $edges[$j + 1][0] - $edges[$j][1]) / $w[$j];
    $sorted = $rates; sort($sorted); $med = $sorted[intdiv($n, 2)];
    foreach ($rates as $k => $r) if ($w[$k] >= 2 && ($r < $med * 0.35 || $r > $med * 2.8)) return null;
    $out = [];
    $from0 = 0;
    foreach ($pick as $gp) {
        $out[] = substr($pcm, $from0 * $win * 2, (min(count($frames), $gp[0] + 8) - $from0) * $win * 2);
        $from0 = max(0, $gp[1] - 5);
    }
    $out[] = substr($pcm, $from0 * $win * 2);
    return $out;
}
if (isset($_GET['ai'])) {
    $phpLimit0 = (int) ini_get('max_execution_time');
    $what = (string) $_GET['ai'];
    $conf = aiConf($aiFile);
    $qconf = qwenConf($qwenFile);
    if ($what === 'log' && $method === 'GET') {
        echo json_encode(['log' => json_decode((string) @file_get_contents($dir . '/tts-log.json'), true) ?: []], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($what === 'status' && $method === 'GET') {
        echo json_encode(aiStatus($conf, $qconf), JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($method !== 'POST') failRequest(405, 'Method not allowed');
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type !== 'application/json') failRequest(415, 'Expected application/json');
    $body = json_decode((string) file_get_contents('php://input', false, null, 0, $what === 'tts-save' ? 16 * 1024 * 1024 : ($what === 'ask' ? 8 * 1024 * 1024 : 64 * 1024)));
    if (!is_object($body)) failRequest(400, 'Invalid JSON');

    if ($what === 'config') {
        if (!empty($body->remove)) {
            @unlink($aiFile);
            echo json_encode(aiStatus(null, $qconf), JSON_UNESCAPED_UNICODE);
            exit;
        }
        $key = is_string($body->key ?? null) ? trim($body->key) : '';
        if ($key === '' && !$conf) failRequest(400, 'No key');
        if ($key !== '' && !preg_match('/^[\w.-]{20,200}$/D', $key)) failRequest(400, 'Invalid key');
        $use = $key !== '' ? $key : $conf['key'];
        // 새 키면 모델 목록을 받아 보며 키가 맞는지도 확인
        $models = $conf['models'] ?? [];
        $ttsModels = $conf['ttsModels'] ?? [];
        if ($key !== '' || !$models || !isset($conf['ttsModels'])) {
            [$st, $list, $ttsList] = aiModels($aiBase, $use);
            if ($list === null) { http_response_code($st === 400 || $st === 401 || $st === 403 ? 422 : 502); echo json_encode(['error' => 'Key check failed', 'gemini' => $st]); exit; }
            $models = $list;
            $ttsModels = $ttsList;
        }
        $model = is_string($body->model ?? null) ? trim($body->model) : ($conf['model'] ?? '');
        if (!in_array($model, $models, true)) $model = aiPickModel($aiBase, $use, $models);
        // 읽어 주기: '' = 기기 음성, 모델 이름 = Gemini 음성 (켤 때 고른 게 없으면 목록 맨 위)
        $tts = is_string($body->tts ?? null) && $body->tts !== 'qwen' ? trim($body->tts) : ($conf['tts'] ?? '');
        if ($tts !== '' && !in_array($tts, $ttsModels, true)) $tts = $ttsModels[0] ?? '';
        $voice = is_string($body->voice ?? null) && preg_match('/^[A-Za-z]{2,20}$/D', $body->voice) ? $body->voice : ($conf['voice'] ?? 'Kore');
        $next = ['key' => $use, 'model' => $model, 'models' => $models, 'tts' => $tts, 'ttsModels' => $ttsModels, 'voice' => $voice];
        aiSave($aiFile, $dir, $next);
        // 읽어 주기를 Gemini·기기 음성으로 고르면 Qwen은 끔
        if ($qconf && is_string($body->tts ?? null) && $body->tts !== 'qwen' && !empty($qconf['on'])) { $qconf['on'] = 0; qwenSave($qwenFile, $dir, $qconf); }
        echo json_encode(aiStatus($next, $qconf), JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($what === 'qwen') {
        // {key?, voice?, on?} · {remove}. 새 키는 짧은 글 하나를 읽혀 보아 확인하고, 처음 넣을 때 읽어 주기를 Qwen으로 켬
        if (!empty($body->remove)) {
            @unlink($qwenFile);
            echo json_encode(aiStatus($conf, null), JSON_UNESCAPED_UNICODE);
            exit;
        }
        $key = is_string($body->key ?? null) ? trim($body->key) : '';
        if ($key === '' && !$qconf) failRequest(400, 'No key');
        if ($key !== '' && !preg_match('/^[\w.-]{20,200}$/D', $key)) failRequest(400, 'Invalid key');
        $next = $qconf ?: ['key' => '', 'voice' => 'Cherry', 'on' => 1];
        if (is_string($body->voice ?? null) && in_array($body->voice, QWEN_VOICES, true)) $next['voice'] = $body->voice;
        if (isset($body->on)) $next['on'] = $body->on ? 1 : 0;
        if ($key !== '') {
            $r = qwenSynth($qwenBase, $key, [['你好', $next['voice']]])[0];
            if (isset($r['fail'])) { echo json_encode(['error' => 'Key check failed', 'aiFail' => 1] + $r['fail'], JSON_UNESCAPED_UNICODE); exit; }
            $next['key'] = $key;
        }
        qwenSave($qwenFile, $dir, $next);
        echo json_encode(aiStatus($conf, $next), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 횟수 제한 (글·음성 따로)
    $aiLimit = function ($file, $perDay, $per10) use ($dir) {
        $fh = @fopen($dir . '/' . $file, 'c+');
        if (!$fh) return;
        flock($fh, LOCK_EX);
        $u = json_decode((string) stream_get_contents($fh), true);
        $day = (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))->format('Y-m-d');
        if (!is_array($u) || ($u['day'] ?? '') !== $day) $u = ['day' => $day, 'n' => 0, 'recent' => []];
        $now = time();
        $u['recent'] = array_values(array_filter((array) ($u['recent'] ?? []), function ($t) use ($now) { return is_int($t) && $t > $now - 600; }));
        $over = $u['n'] >= $perDay ? 'day' : (count($u['recent']) >= $per10 ? 'burst' : '');
        if (!$over) { $u['n']++; $u['recent'][] = $now; }
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($u));
        flock($fh, LOCK_UN);
        fclose($fh);
        if ($over) failRequest(429, $over === 'day' ? 'Daily limit' : 'Too many requests');
    };
    // 음성 파일: data/tts/l_<sha1(모델|목소리|글)>.mp3 (막 받은 것은 .wav, 앱이 mp3로 바꿔 ?ai=tts-save로 다시 올림)
    // 설정에서 음성 모델을 바꿔도 다른 모델로 받아 둔 소리를 그대로 씀.
    //  Qwen은 qwen3-tts-flash 이름으로 따로 저장. Qwen을 고르면 Qwen이 먼저, 못 받은 줄은 Gemini(키가 있으면)가 받음.
    $ttsDir = $dir . '/tts';
    $qwenOn = $qconf && !empty($qconf['on']);
    $gemTts = $conf ? (($conf['tts'] ?? '') ?: ($conf['ttsModels'][0] ?? '')) : ''; // Qwen 보조로 쓸 Gemini 음성 모델
    if (!$qwenOn && ($conf['tts'] ?? '') === '') $gemTts = '';
    $engine = $qwenOn ? 'qwen' : ($gemTts !== '' ? 'gemini' : '');
    $qdv = $qconf['voice'] ?? 'Cherry';
    $dv = $conf['voice'] ?? 'Kore';
    $ttsBase = function ($l, $m) use ($ttsDir, $qdv, $dv) { return $ttsDir . '/' . ttsName($l, $m, $qdv, $dv); };
    $ttsFile = function ($l) use ($conf, $qwenOn, $gemTts, $ttsBase) {
        $gem = $gemTts !== '' ? array_unique(array_merge([$gemTts], (array) ($conf['ttsModels'] ?? []))) : [];
        foreach ($qwenOn ? array_merge([QWEN_TTS], $gem) : $gem as $m) {
            $b = $ttsBase($l, $m);
            foreach (['mp3', 'wav'] as $x) { clearstatcache(true, "$b.$x"); if (is_file("$b.$x")) return "$b.$x"; }
        }
        return '';
    };
    if (in_array($what, ['tts', 'tts-save', 'tts-clear', 'tts-wavs'], true) && $engine === '') failRequest(409, 'TTS not configured');
    if ($what === 'tts-clear') {
        // {lines}: 그 줄 소리만 · 없으면 모두
        $n = 0;
        if (is_array($body->lines ?? null)) {
            foreach (ttsLines($body->lines) as $l) while (($f = $ttsFile($l)) !== '' && @unlink($f)) $n++;
        } else {
            foreach (array_merge(glob($ttsDir . '/*.mp3') ?: [], glob($ttsDir . '/*.wav') ?: []) as $f) if (@unlink($f)) $n++;
            @unlink($ttsDir . '/one.json');
        }
        echo json_encode(['removed' => $n]);
        exit;
    }
    if ($what === 'tts-wavs') {
        // 아직 mp3로 안 바뀐 wav (받는 도중 창을 닫았거나 오류). 앱이 열릴 때 조금씩 받아 mp3로 바꿔 올림
        clearstatcache();
        if ((int) @file_get_contents($ttsDir . '/busy.json') > time() - 330) { echo json_encode(['items' => [], 'left' => 0]); exit; }
        $wavs = array_values(array_filter(glob($ttsDir . '/l_*.wav') ?: [], function ($f) { return @filemtime($f) < time() - 180; }));
        usort($wavs, function ($a, $b) { return @filemtime($a) <=> @filemtime($b); });
        $items = [];
        foreach (array_slice($wavs, 0, 4) as $f) $items[] = ['h' => basename($f, '.wav'), 'd' => base64_encode((string) @file_get_contents($f))];
        echo json_encode(['items' => $items, 'left' => count($wavs)]);
        exit;
    }
    if ($what === 'tts-save') {
        // {items: [{line 또는 h(파일 이름), d(base64 mp3)}]}: 서버에 wav로 있는 줄만 mp3로 바꿈
        if (!is_array($body->items ?? null)) failRequest(400, 'Bad request');
        $n = 0;
        foreach ($body->items as $it) {
            $l = is_string($it->line ?? null) ? trim($it->line) : '';
            $h = is_string($it->h ?? null) && preg_match('/^l_[0-9a-f]{40}$/D', $it->h) ? $it->h : '';
            $mp3 = is_string($it->d ?? null) ? base64_decode($it->d, true) : false;
            if ($h !== '') { $f = "$ttsDir/$h.wav"; clearstatcache(true, $f); if (!is_file($f)) continue; }
            if (($l === '' && $h === '') || !$mp3 || strlen($mp3) < 100 || !(substr($mp3, 0, 3) === 'ID3' || (ord($mp3[0]) === 0xFF && (ord($mp3[1]) & 0xE0) === 0xE0))) continue;
            if ($h === '') $f = $ttsFile($l);
            if (substr($f, -4) !== '.wav') continue;
            $b = substr($f, 0, -4);
            if (@file_put_contents("$b.mp3.tmp", $mp3) === strlen($mp3) && @rename("$b.mp3.tmp", "$b.mp3")) { @unlink($f); $n++; }
            else @unlink("$b.mp3.tmp");
        }
        echo json_encode(['saved' => $n]);
        exit;
    }
    if ($what === 'tts') {
        // {lines: [...]}: 없는 줄은 한 묶음(500자, 한 목소리)씩 받아 202 {more}로 남은 수를 알리고, 다 있으면 줄마다 파일을 보냄.
        //  cachedOnly면 새로 받지 않음(없으면 404).
        $len = function ($t) { return function_exists('mb_strlen') ? mb_strlen($t, 'UTF-8') : strlen($t); };
        $lines = ttsLines($body->lines ?? null);
        if (!$lines || count($lines) > 300) failRequest(400, 'Lines empty or too many');
        foreach ($lines as $l) if ($len($l) > 1500) failRequest(400, 'Line too long');
        $missing = function () use ($lines, $ttsFile) { return array_values(array_unique(array_filter($lines, function ($l) use ($ttsFile) { return $ttsFile($l) === ''; }))); };
        $need = $missing();
        if ($need && !empty($body->cachedOnly)) failRequest(404, 'Not cached');
        if ($need) {
            // 호스팅이 연결을 먼저 끊어도 끝까지 만들어 저장함. 그동안 온 요청에는 기다리라고 답함 (busy.json, 모델을 부를 때마다 새로 적음).
            $busyFile = $ttsDir . '/busy.json';
            clearstatcache(true, $busyFile);
            if ((is_file($busyFile) ? (int) @file_get_contents($busyFile) : 0) > time() - 330) { http_response_code(202); echo json_encode(['more' => count($need), 'busy' => 1]); exit; }
            if (!is_dir($ttsDir)) @mkdir($ttsDir, 0750);
            // 남은 공간이 20MB 아래면 Gemini를 부르지 않음 (받아도 저장 못 함)
            $free = function_exists('disk_free_space') ? @disk_free_space($ttsDir) : false;
            if ($free !== false && $free < 20 * 1024 * 1024) { echo json_encode(['aiFail' => 1, 'error' => 'Disk full']); exit; }
            $busy = function () use ($busyFile) { @file_put_contents($busyFile, (string) time()); };
            $busy();
            register_shutdown_function(function () use ($busyFile) { @unlink($busyFile); });
            ignore_user_abort(true);
            @set_time_limit(900);
            $diskFail = false;
            $put = function ($path, $wav) use ($ttsDir, &$diskFail) {
                $tmp = @tempnam($ttsDir, '.tts-');
                if ($tmp !== false && @file_put_contents($tmp, $wav) === strlen($wav) && @rename($tmp, $path)) return;
                if ($tmp !== false) @unlink($tmp);
                $diskFail = true;
            };
            // Qwen 보조: Qwen이 못 읽은 줄(qwen-skip.json, 하루)과, 키·한도·연결 문제로 Qwen이 쉬는 동안(qwen-out.json, 10분)은 Gemini로
            $skipFile = $ttsDir . '/qwen-skip.json';
            $skip = (array) (json_decode((string) @file_get_contents($skipFile), true) ?: []);
            $qwenRest = (int) @file_get_contents($ttsDir . '/qwen-out.json') > time();
            $toGem = $engine === 'qwen' && $gemTts !== ''
                ? array_values(array_filter($need, function ($l) use ($skip, $qwenRest) { return $qwenRest || ($skip[sha1($l)] ?? 0) > time() - 86400; })) : [];
            if ($engine === 'qwen' && count($toGem) < count($need)) {
                // Qwen: 줄마다 따로 읽힘 (잘라 나눌 일이 없음). 한 번에 8줄까지, 4개씩 함께
                $chunk = array_slice(array_values(array_diff($need, $toGem)), 0, 8);
                $aiLimit('tts-usage.json', 3000, 300);
                $t0 = microtime(true);
                ttsLog($dir, ['s' => 'start', 'e' => 'Qwen', 'v' => $qdv, 'n' => array_sum(array_map($len, $chunk)), 'lim' => $phpLimit0]);
                $got = qwenSynth($qwenBase, $qconf['key'], array_map(function ($l) use ($qdv) { [$v, $t] = aiLineVoice($l, $qdv); return [ttsPlain($t) ?: '。', qwenVoice($v)]; }, $chunk));
                $fail = null;
                foreach ($chunk as $j => $l) {
                    if (isset($got[$j]['fail'])) { $fail = $fail ?: $got[$j]['fail']; $skip[sha1($l)] = time(); }
                    else $put($ttsBase($l, QWEN_TTS) . '.wav', $got[$j]['wav']);
                }
                ttsLog($dir, ['s' => 'done', 'e' => 'Qwen', 'g' => $fail ? $fail['qwen'] : 200, 'm' => QWEN_TTS, 'sec' => round(microtime(true) - $t0, 1)]);
                if ($fail && !$diskFail) {
                    if ($gemTts === '') { echo json_encode($fail + ['aiFail' => 1], JSON_UNESCAPED_UNICODE); exit; }
                    // Gemini가 있으면 알리지 않고 다음 요청에서 그 줄을 Gemini로
                    if (in_array($fail['qwen'], [0, 401, 403, 429], true)) @file_put_contents($ttsDir . '/qwen-out.json', (string) (time() + 600));
                    else @file_put_contents($skipFile, json_encode(array_filter($skip, function ($t) { return $t > time() - 86400; })));
                    ttsLog($dir, ['s' => 'fallback', 'n' => count($chunk)]);
                }
            } else {
                if ($toGem) $need = $toGem;
                // 여러 줄을 한 요청으로 (음성 모델은 하루 요청 수가 적음). 잘라지지 않은 줄은 one.json에 적어 다음부터 하나씩.
                $oneFile = $ttsDir . '/one.json';
                $one = (array) (json_decode((string) @file_get_contents($oneFile), true) ?: []);
                $chunk = [];
                $size = 0;
                $cv = aiLineVoice($need[0], $dv)[0];
                foreach ($need as $l) {
                    if (aiLineVoice($l, $dv)[0] !== $cv) continue;
                    if ($chunk && ($size + $len($l) > 500 || isset($one[sha1($l)]))) break;
                    $chunk[] = $l;
                    $size += $len($l) + 1;
                    if (isset($one[sha1($l)])) break;
                }
                $text = implode("\n", array_map(function ($l) use ($dv) { return aiLineVoice($l, $dv)[1]; }, $chunk));
                $text = ttsPlain($text);
                // 읽기 지시 + 학습지 병음(성조 참고). 지시문은 소리로 읽지 않게 하고, 글자 수 계산(잘라 나누기)에도 넣지 않음
                $hint = [];
                foreach ((array) ($body->py ?? []) as $h) {
                    $hz = trim((string) ($h[0] ?? '')); $py = trim((string) ($h[1] ?? ''));
                    if ($hz !== '' && $py !== '' && mb_strlen($hz) <= 12 && mb_strlen($py) <= 60 && mb_strpos($text, $hz) !== false) $hint[] = "$hz = $py";
                    if (count($hint) >= 40) break;
                }
                $say = "Read aloud in standard Mandarin at a natural, normal pace with accurate tones"
                    . ($hint ? " (pronunciation: " . implode('; ', $hint) . ")" : '') . ":\n" . $text;
                // 지시문을 소리로 말해 버리면(영어 설명 등) 글자 수보다 훨씬 김 → 지시문 없이 한 번 더
                $maxSec = 0.45 * preg_match_all('/[\p{Han}0-9A-Za-z]/u', $text) + 0.8 * substr_count($text, "\n") + 2.5;
                $plain = false;
                $t0 = microtime(true);
                register_shutdown_function(function () use ($dir, $t0) {
                    $e = error_get_last();
                    if ($e && in_array($e['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true))
                        ttsLog($dir, ['s' => 'fatal', 'sec' => round(microtime(true) - $t0), 'm' => substr($e['message'], 0, 160)]);
                });
                // 하루 한도(429 PerDay)에 걸린 모델은 1시간 건너뛰고 다음 음성 모델로 (고른 모델 → lite → flash → Pro는 마지막).
                //  1분 한도면 쉬지 않고 바로 다음 모델로 (그 모델은 1분만 건너뜀). 소리는 고른 모델 이름으로 저장.
                $outFile = $dir . '/tts-429.json';
                $out = (array) (json_decode((string) @file_get_contents($outFile), true) ?: []);
                $all = (array) ($conf['ttsModels'] ?? []);
                $models = array_values(array_unique(array_merge([$gemTts], aiAuto(array_diff($all, [$gemTts])))));
                $now = time();
                $try = array_values(array_filter($models, function ($m) use ($out, $now) { return ($out[$m] ?? 0) + 3600 <= $now; }));
                if (!$try) {
                    $retry = min(array_map(function ($m) use ($out) { return $out[$m] + 3600; }, $models)) - $now;
                    echo json_encode(['aiFail' => 1, 'gemini' => 429, 'error' => 'TTS cooldown', 'retryAfter' => $retry]); exit;
                }
                $aiLimit('tts-usage.json', 3000, 300);
                ttsLog($dir, ['s' => 'start', 'v' => $cv, 'n' => $len($text), 'lim' => $phpLimit0]);
                $pcm = null;
                $fail = null;
                for ($k = 0; $k < count($try) && $k < 6; $k++) {
                    $m = $try[$k];
                    $busy();
                    [$st, $res] = aiCall($aiBase . '/models/' . rawurlencode($m) . ':generateContent', $conf['key'], [
                        'contents' => [['role' => 'user', 'parts' => [['text' => $say]]]],
                        'generationConfig' => ['responseModalities' => ['AUDIO'], 'speechConfig' => ['voiceConfig' => ['prebuiltVoiceConfig' => ['voiceName' => $cv]]]],
                    ], 300);
                    ttsLog($dir, ['s' => 'done', 'g' => $st, 'm' => $m, 'sec' => round(microtime(true) - $t0, 1)]);
                    $part = null;
                    foreach ((array) ($res['candidates'][0]['content']['parts'] ?? []) as $p) if (isset($p['inlineData']['data'])) { $part = $p['inlineData']; break; }
                    if ($st === 200 && $part) {
                        $raw = base64_decode($part['data']);
                        $mime = (string) ($part['mimeType'] ?? '');
                        [$pcm, $rate] = stripos($mime, 'wav') !== false ? wavPcm($raw) : [$raw, preg_match('/rate=(\d+)/', $mime, $mm) ? (int) $mm[1] : 24000];
                        if (strlen($pcm) / 2 / max(1, $rate) > $maxSec && !$plain) {
                            ttsLog($dir, ['s' => 'long', 'sec' => round(strlen($pcm) / 2 / max(1, $rate), 1), 'max' => round($maxSec, 1)]);
                            $plain = true; $say = $text; $pcm = null; $k--; continue;
                        }
                        break;
                    }
                    $fail = ['error' => 'Gemini error', 'gemini' => $st === 200 ? 500 : $st, 'detail' => substr(is_array($res) ? (string) ($res['error']['message'] ?? '') : '', 0, 300)];
                    if ($st !== 429) break;
                    $day = preg_match('/per_?day|PerDay|daily/i', json_encode($res['error'] ?? ''));
                    $out[$m] = $day ? time() : time() - 3600 + 60;
                    @file_put_contents($outFile, json_encode($out));
                }
                if ($pcm === null) { echo json_encode(($fail ?: ['error' => 'Gemini error', 'gemini' => 0]) + ['aiFail' => 1], JSON_UNESCAPED_UNICODE); exit; }
                $parts = count($chunk) === 1 ? [$pcm] : pcmLines($pcm, $rate, $chunk);
                if ($parts) foreach ($parts as $j => $seg) $put($ttsBase($chunk[$j], $gemTts) . '.wav', pcmWav($seg, $rate));
                else {
                    foreach ($chunk as $l) $one[sha1($l)] = 1;
                    @file_put_contents($oneFile, json_encode($one));
                    ttsLog($dir, ['s' => 'split', 'n' => count($chunk)]);
                }
            }
            if ($diskFail) { echo json_encode(['aiFail' => 1, 'error' => 'Disk full']); exit; }
            $left = count($missing());
            if ($left) { http_response_code(202); echo json_encode(['more' => $left]); exit; }
        }
        $items = [];
        foreach ($lines as $l) {
            $f = $ttsFile($l);
            $items[] = ['t' => substr($f, -3), 'd' => base64_encode((string) @file_get_contents($f))];
            @touch($f); // 마지막으로 들은 때 (서버 파일 정리가 최근에 들은 음성은 남김)
        }
        echo json_encode(['items' => $items]);
        exit;
    }
    if ($what !== 'ask') failRequest(404, 'Unknown');
    if (!$conf || ($conf['model'] ?? '') === '') failRequest(409, 'AI not configured');
    $str = function ($v, $max) {
        $s = is_string($v) ? trim($v) : '';
        return function_exists('mb_substr') ? mb_substr($s, 0, $max, 'UTF-8') : substr($s, 0, $max);
    };
    $task = (string) ($body->task ?? '');
    $S = function ($props, $req = null) { return ['type' => 'OBJECT', 'properties' => $props, 'required' => $req ?? array_keys($props)]; };
    $T = ['type' => 'STRING'];
    $A = function ($item) { return ['type' => 'ARRAY', 'items' => $item]; };
    if ($task === 'write') {
        $mine = $str($body->mine ?? '', 3000);
        if ($mine === '') failRequest(400, 'Nothing written');
        $system = "너는 한국인 학습자의 HSK 5급(HSK 3.0) 쓰기를 봐 주는 중국어 선생님이다. 설명은 한국어로, 중국어는 간체로 쓴다.\n"
            . "학습자가 쓴 글의 뜻과 흐름은 살리고, 틀린 곳만 고친다. 학습자 수준에서 외워 쓸 수 있는 표현을 고른다. 짧고 분명하게 쓴다.";
        $user = "[문제 유형] " . $str($body->kind ?? '', 100) . "\n[분량] " . ((int) ($body->target ?? 0) ?: '제한 없음') . "자 이상\n"
            . "[문제] " . $str($body->prompt ?? '', 2000) . "\n[제시어] " . ($str($body->hints ?? '', 500) ?: '없음') . "\n\n[학습자 글]\n" . $mine . "\n\n"
            . "corrected: 고친 글 전체 (틀린 곳만 고침). fixes: 고친 곳마다 원래 부분(from)·고친 부분(to)·이유(why, 한국어 한 문장). 틀린 곳이 없으면 빈 배열.\n"
            . "better: 더 자연스럽거나 점수에 도움이 되는 표현 2~4개 (zh 중국어 문장, ko 한국어 뜻·쓰임 한 줄).\n"
            . "comment: 총평 2~3문장 (한국어). 분량·제시어 사용·문제 조건을 지켰는지도 짧게.";
        $schema = $S(['corrected' => $T, 'fixes' => $A($S(['from' => $T, 'to' => $T, 'why' => $T])), 'better' => $A($S(['zh' => $T, 'ko' => $T])), 'comment' => $T]);
    } elseif ($task === 'free') {
        // 프리노트: 내가 쓴 글이면 첨삭 (한국어는 옮기고 중국어만 고침), 옮겨 온 글(가사·기사·대화…)이면 고치지 않고 풀이
        $mine = $str($body->mine ?? '', 3000);
        if ($mine === '') failRequest(400, 'Nothing written');
        $mode = in_array($body->mode ?? '', ['mine', 'source'], true) ? $body->mode : 'auto';
        $chars = preg_match_all('/[\p{Han}\p{Hangul}A-Za-z0-9]/u', $mine);
        $want = max(3, min(20, (int) round($chars / 25))); // 외워 둘 표현: 글 길이에 맞춰 (약 25자에 하나)
        $system = "너는 한국인 HSK 5급 학습자의 자유 노트를 함께 봐 주는 다정한 중국어 선생님이다. 설명은 한국어로, 중국어는 간체로 쓴다. 짧고 분명하게 쓴다.\n"
            . "노트에는 학습자가 직접 쓴 글(일기·메모·작문)과 다른 데서 옮겨 온 글(노래 가사·기사·책·대화문·문제 지문 등)이 있다.\n"
            . "직접 쓴 글: 한국어 부분은 중국어로 옮기고 싶은 문장이니 꾸짖지 말고 자연스러운 중국어로 옮긴다. 중국어 부분은 틀린 곳만 고치고 뜻과 흐름은 살린다.\n"
            . "옮겨 온 글: 한 글자도 고치거나 다듬지 않는다. 원문 그대로 두고 해석과 풀이만 한다.";
        $kindHint = $mode === 'mine' ? "kind: mine (학습자가 직접 쓴 글이라고 했다. 노트 전체를 직접 쓴 글로 본다)."
            : ($mode === 'source' ? "kind: source (옮겨 온 글이라고 했다. 노트 전체를 옮겨 온 글로 보고 하나도 고치지 않는다)."
            : "kind: 노트가 무엇인지. mine = 학습자가 직접 쓴 글, source = 옮겨 온 글, mixed = 둘이 섞임. 원어민처럼 자연스러운 문장, 가사의 운율·반복되는 후렴, 기사·대화문 형식, 제목·출처가 있으면 옮겨 온 글로 보고, 한국어로 쓴 문장이나 서툰 중국어는 직접 쓴 글로 본다. 가사·기사·대화문은 예일 뿐, 학습자가 쓰지 않은 글은 모두 옮겨 온 글이다.");
        $user = "[노트]\n" . $mine . "\n\n" . $kindHint . "\n"
            . "lines: 노트 전체를 원래 순서대로 줄마다 빠짐없이. 가사·시는 원래 줄대로, 산문은 문장마다. 빈 줄은 넣지 않는다. 줄마다\n"
            . "  zh: 중국어 (옮겨 온 글은 원문 그대로, 직접 쓴 중국어는 고친 것, 한국어는 옮긴 것),\n"
            . "  seg: zh를 낱말마다 | 로 나눈 것 (글자·문장부호는 그대로, 예: 我|昨天|去|图书馆|借|书|。),\n"
            . "  ko: 자연스러운 한국어 해석,\n"
            . "  note: 5급 학습자에게 어려운 문법·표현·비유가 있으면 한국어 한 줄 풀이, 쉬우면 빈 문자열.\n"
            . "fixes: 직접 쓴 중국어에서 고친 곳만. 원래 부분(from)·고친 부분(to)·이유(why, 한국어 한 문장). 한국어 부분과 옮겨 온 글은 넣지 않는다. 없으면 빈 배열.\n"
            . "better: 이 노트에서 외워 둘 만한 표현 약 {$want}개 (글이 길수록 많이). 옮겨 온 글에서는 글에 나온 모양 그대로 뽑고, 직접 쓴 글에서는 고친 글에 쓴 표현 위주. "
            . "낱말 하나짜리 쉬운 단어보다 덩어리 표현·구문·성어·짝을 이루는 말. 글에 없는 것을 억지로 채우지 않는다. zh 중국어, py 성조 부호 병음, ko 한국어 뜻·쓰임 한 줄.\n"
            . "comment: 한국어 한두 문장. 직접 쓴 글이면 다정한 총평(꾸짖지 않음), 옮겨 온 글이면 무슨 내용·분위기인지.";
        $schema = $S(['kind' => ['type' => 'STRING', 'enum' => ['mine', 'source', 'mixed']], 'lines' => $A($S(['zh' => $T, 'seg' => $T, 'ko' => $T, 'note' => $T])),
            'fixes' => $A($S(['from' => $T, 'to' => $T, 'why' => $T])), 'better' => $A($S(['zh' => $T, 'py' => $T, 'ko' => $T])), 'comment' => $T]);
    } elseif ($task === 'read') {
        $passage = $str($body->passage ?? '', 6000);
        if ($passage === '') failRequest(400, 'No passage');
        $system = "너는 한국인 학습자에게 HSK 5급 독해 지문을 한 문장씩 풀어 주는 중국어 선생님이다. 설명은 한국어로, 중국어는 간체로 쓴다. 짧고 분명하게 쓴다.";
        $user = ($str($body->title ?? '', 200) !== '' ? "[제목] " . $str($body->title ?? '', 200) . "\n" : '') . "[지문]\n" . $passage . "\n\n"
            . "sentences: 지문을 문장 단위로 나누어 순서대로 빠짐없이. 각 문장마다 zh(원문 그대로), ko(자연스러운 한국어 해석), "
            . "structure(문장 뼈대·문법 포인트를 한국어로 한두 줄. 쉬운 문장은 짧게), words(5급 수준에서 어려울 단어·표현 0~4개: w 중국어, py 성조 부호 병음, ko 뜻).\n"
            . "gist: 지문 전체 요지 한두 문장 (한국어).\n" . PHRASES_HINT;
        $schema = $S(['sentences' => $A($S(['zh' => $T, 'ko' => $T, 'structure' => $T, 'words' => $A($S(['w' => $T, 'py' => $T, 'ko' => $T]))])), 'gist' => $T,
            'phrases' => $A($S(['zh' => $T, 'py' => $T, 'ko' => $T]))]);
    } elseif ($task === 'solve') {
        // 답지 없는 독해·듣기 문항 풀이: 정답 + 근거 + 해설 + 오답 이유
        $ox = ($body->type ?? '') === 'ox';
        $ctx = $str($body->ctx ?? '', 6000);
        $q = $str($body->question ?? '', 1000);
        $opts = array_values(array_map(function ($o) use ($str) { return $str($o, 300); }, array_slice((array) ($body->options ?? []), 0, 4)));
        if ($q === '' && $ctx === '') failRequest(400, 'No question');
        $optText = $ox ? "O (맞다) / X (틀리다)" : implode("\n", array_filter(array_map(function ($o, $k) { return $o === '' ? '' : 'ABCD'[$k] . '. ' . $o; }, $opts, array_keys($opts))));
        $system = "너는 한국인 학습자에게 HSK 5급(HSK 3.0) 문제를 풀어 주는 중국어 선생님이다. 설명은 한국어로, 중국어는 간체로 쓴다. 짧고 분명하게 쓴다. "
            . "지문·대본에 근거해서만 답을 고르고, 근거가 약하면 그렇다고 말한다.";
        $user = "[" . ($str($body->ctxKind ?? '', 20) ?: '지문') . "]\n" . ($ctx ?: '(없음)') . "\n\n[문제] " . ($q ?: '(지문을 보고 맞는 것 고르기)') . "\n[보기]\n" . $optText . "\n\n"
            . "evidence: 정답 근거가 되는 지문·대본 속 중국어 문장 그대로 (없으면 빈 문자열). explain: 근거를 바탕으로 왜 정답인지 한국어 두세 문장. "
            . "answer: 정답 기호 하나 (" . ($ox ? 'O 또는 X' : 'A·B·C·D 중 하나') . "). wrong: 정답이 아닌 보기마다 opt(기호)·why(틀린 이유 한국어 한 문장). OX면 빈 배열. sure: 확신 정도 high·mid·low.";
        $schema = $S(['evidence' => $T, 'explain' => $T, 'answer' => ['type' => 'STRING', 'enum' => $ox ? ['O', 'X'] : ['A', 'B', 'C', 'D']],
            'wrong' => $A($S(['opt' => $T, 'why' => $T])), 'sure' => ['type' => 'STRING', 'enum' => ['high', 'mid', 'low']]]);
    } elseif ($task === 'model') {
        // 쓰기 모범답안 만들기
        $target = (int) ($body->target ?? 0);
        $system = "너는 한국인 학습자를 위해 HSK 5급(HSK 3.0) 쓰기 모범답안을 쓰는 중국어 선생님이다. 중국어는 간체, 설명은 한국어로 쓴다. "
            . "5급 학습자가 외워 쓸 수 있는 자연스러운 문장으로, 문제 조건(분량·제시어)을 꼭 지킨다.";
        $user = "[문제 유형] " . $str($body->kind ?? '', 100) . "\n[분량] " . ($target ?: '제한 없음') . "자 이상\n[문제] " . $str($body->prompt ?? '', 2000)
            . "\n[제시어] " . ($str($body->hints ?? '', 500) ?: '없음') . "\n\n"
            . "answer: 모범답안 중국어 글 (" . ($target ? ($target . '~' . ($target + 40) . '자') : '알맞은 분량') . ", 제시어가 있으면 모두 사용, 문단은 줄바꿈). "
            . "ko: 한국어 해석. points: 외워 둘 만한 표현·구조 2~4개 (zh 중국어, ko 한국어 뜻·쓰임 한 줄).";
        $schema = $S(['answer' => $T, 'ko' => $T, 'points' => $A($S(['zh' => $T, 'ko' => $T]))]);
    } elseif ($task === 'gen') {
        // 문제 만들기 (연필 버튼): 분야마다 새 문제 하나
        $part = (string) ($body->part ?? '');
        $avoid = implode(', ', array_filter(array_map(function ($t) use ($str) { return $str($t, 20); }, array_slice((array) ($body->avoid ?? []), 0, 20))));
        $system = "너는 HSK 5급(HSK 3.0) 모의 문제를 새로 만드는 출제자다. 실제 시험과 같은 형식·난이도로, 5급 어휘 범위의 자연스러운 중국어(간체)로 쓴다. "
            . "기출 문제를 그대로 옮기지 않는다. 해석·해설은 한국어로 짧고 분명하게 쓴다.";
        $user = "[주제 분야] " . ($str($body->theme ?? '', 40) ?: '자유') . "\n" . ($avoid !== '' ? "[최근 주제 (겹치지 않게)] $avoid\n" : '')
            . "[번호] " . (int) ($body->seed ?? 0) . "\n\n";
        // 오답 변주: 학습자가 틀린 문제를 주고, 같은 유형·같은 함정을 다른 상황으로
        if (is_object($body->base ?? null)) {
            $b = $body->base;
            $bo = implode(' / ', array_map(function ($o) use ($str) { return $str($o, 100); }, array_slice((array) ($b->options ?? []), 0, 4)));
            $user .= "[학습자가 틀린 문제]\n" . ($str($b->script ?? '', 1500) !== '' ? "대본: " . $str($b->script, 1500) . "\n" : '')
                . ($str($b->passage ?? '', 1500) !== '' ? "지문: " . $str($b->passage, 1500) . "\n" : '')
                . ($str($b->question ?? '', 300) !== '' ? "문제: " . $str($b->question, 300) . "\n" : '') . ($bo !== '' ? "보기: $bo\n" : '')
                . ($str($b->answer ?? '', 4) !== '' ? "정답: " . $str($b->answer, 4) . "\n" : '')
                . ($str($b->prompt ?? '', 600) !== '' ? "쓰기 문제: " . $str($b->prompt, 600) . "\n" : '') . ($str($b->hints ?? '', 200) !== '' ? "제시어: " . $str($b->hints, 200) . "\n" : '')
                . "→ 이 문제의 변주를 만든다. 같은 유형·같은 함정(헷갈리기 쉬운 포인트·어휘·문법)을 다루되, 상황·주제·문장은 바꾼다. 원래 대본·지문·문장을 그대로 쓰지 않는다."
                . " explain에는 원래 문제에서 헷갈린 포인트가 무엇인지도 한 문장 넣는다.\n\n";
        }
        $Q = $S(['q' => $T, 'options' => $A($T), 'explain' => $T, 'answer' => ['type' => 'STRING', 'enum' => ['A', 'B', 'C', 'D']]]);
        $opt = "보기 규칙: 정답은 본문 표현을 다른 말로 바꿔 쓰고, 오답에는 본문에 나온 낱말을 섞어 헷갈리게 한다. 보기 4개는 길이·문장 형식을 비슷하게. 정답은 하나만.\n";
        $PH = $A($S(['zh' => $T, 'py' => $T, 'ko' => $T]));
        $topic = "topic: 이 문제의 주제 (한국어 2~6자).";
        $seg = function ($f) { return " seg: $f 글을 낱말마다 | 로 나눈 것 (글자·문장부호는 그대로, 예: 我|昨天|去|图书馆|借|书|。).\n" . PHRASES_HINT; };
        if ($part === 'listen') {
            $talk = ($body->form ?? '') !== 'mono';
            $user .= "듣기 문제 1개.\n"
                . ($talk ? "script: 남녀 대화. 줄마다 「男：」 또는 「女：」로 시작, 2~4번 주고받음 (모두 60~140자).\n"
                    : "script: 한 사람이 말하는 단문 (뉴스·안내·이야기·강연 등, 100~180자). 말하는 사람 표시 없이.\n")
                . "question: 질문 중국어 한 문장. options: 보기 4개 (중국어, 짧게, 기호 없이). "
                . "explain: 한국어 해설 두세 문장 (대본 속 근거 포함). answer: 정답 기호. type: detail(세부)·main(요지)·intent(의도)·inference(추론) 중 하나. cue: 상황 한국어 한 줄. $topic\n" . $opt . $seg('script');
            $qt = ['detail' => "세부정보: 누가·언제·어디서·무엇을·얼마 등 대본에 나온 사실을 묻는다 (예: 女的明天要去哪儿？). 숫자·시간·장소가 섞여 헷갈리게.",
                'main' => "주제·요지: 전체 중심 내용을 묻는다 (예: 这段话主要谈的是什么？/ 他们在谈什么？). 한 부분만 맞는 보기를 함정으로.",
                'intent' => "화자 의도: 말하는 사람의 뜻·태도·하려는 일을 묻는다 (예: 男的是什么意思？/ 说话人的态度是什么？). 겉말과 속뜻이 다르게.",
                'inference' => "추론·판단: 대본에 직접 나오지 않지만 미루어 알 수 있는 것을 묻는다 (예: 根据这段话，可以知道什么？/ 男的最可能是做什么的？)."];
            $q = (string) ($body->qtype ?? '');
            if (isset($qt[$q])) $user .= "\n[질문 유형 — 꼭 이것으로, type도 $q] " . $qt[$q];
            $schema = $S(['script' => $T, 'question' => $T, 'options' => $A($T), 'explain' => $T, 'answer' => ['type' => 'STRING', 'enum' => ['A', 'B', 'C', 'D']],
                'type' => ['type' => 'STRING', 'enum' => ['detail', 'main', 'intent', 'inference']], 'cue' => $T, 'topic' => $T, 'seg' => $T, 'phrases' => $PH]);
        } elseif ($part === 'read') {
            $rk = (string) ($body->rkind ?? '');
            $genre = ['설명문', '이야기', '논설문', '신문 기사'][((int) ($body->seed ?? 0)) % 4];
            if ($rk === 'blank') {
                $user .= "독해 빈칸 채우기: 짧은 글 1개 + 빈칸 3개.\ntitle: 중국어 제목. passage: $genre 180~280자. 빈칸 자리는 글 속에 （1）______ （2）______ （3）______ 처럼 번호와 밑줄로 비워 둔다 (문단은 줄바꿈).\n"
                    . "questions: 빈칸 순서대로 3개. 1·2번은 알맞은 낱말 고르기 (보기 4개는 같은 품사, 뜻이 비슷한 낱말·호응 짝으로 헷갈리게), 3번은 알맞은 문장 고르기 (보기는 짧은 문장). "
                    . "q는 「第（1）空应该填：」처럼, options 보기 4개 (기호 없이), explain 한국어 해설 한두 문장 (앞뒤 문맥 근거), answer 정답 기호.\n"
                    . "translation: questions의 정답으로 빈칸을 채운 글의 한국어 해석. $topic\n" . $opt . $seg('passage');
            } elseif ($rk === 'order') {
                $user .= "독해 순서 배열: 문장 묶음 3개.\ntitle: 「排列顺序」. passage: 묶음마다 「1.」「2.」「3.」 줄로 시작하고, 그 아래 ① ② ③ ④ 네 줄에 한 단락을 이루는 문장 네 개를 순서를 섞어 적는다 (줄바꿈, 묶음 사이 빈 줄). "
                    . "접속사·대명사·시간 순서로 차례를 알 수 있게.\n"
                    . "questions: 묶음마다 1개씩 3개. q는 「第1组正确的顺序是：」처럼, options는 ①②③④를 늘어놓은 순서 4개 (예: ②①④③, 정답 하나만 맞게), explain 한국어 해설 한두 문장 (어떤 낱말이 순서를 알려 주는지), answer 정답 기호.\n"
                    . "translation: 묶음마다 바른 순서로 이은 글의 한국어 해석. $topic" . $seg('passage');
            } else {
                $rqs = ['detail' => '세부 내용 (지문에 나온 사실)', 'main' => '주제·제목 (中心思想·最适合做标题的是)', 'inference' => '추론·글쓴이 태도', 'word' => '밑줄 친 낱말·문장의 뜻 (q에 그 말을 「」로 넣음)'];
                $want = array_values(array_filter(array_map(function ($k) use ($rqs) { return $rqs[(string) $k] ?? null; }, array_slice((array) ($body->rq ?? []), 0, 3))));
                $user .= "독해 문제: 지문 1개 + 문제 3개.\ntitle: 중국어 제목. passage: 지문 250~400자 ($genre, 문단은 줄바꿈). translation: 한국어 해석.\n"
                    . "questions: 문제 3개" . ($want ? " — 차례대로 " . implode(' / ', $want) . " 을 묻는다" : '') . ". q 중국어 질문, options 보기 4개 (기호 없이), explain 한국어 해설 한두 문장 (근거 문장 포함), answer 정답 기호. $topic\n" . $opt . $seg('passage');
            }
            $schema = $S(['title' => $T, 'passage' => $T, 'questions' => $A($Q), 'translation' => $T, 'topic' => $T, 'seg' => $T, 'phrases' => $PH]);
        } elseif ($part === 'write100') {
            $user .= "쓰기 100자 (그림 보고 쓰기). 실제 시험은 그림 4장이지만, 그림 대신 장면 4개를 한국어로 설명한다.\n"
                . "scenes: 이야기 순서대로 장면 4개 (한국어 한 문장씩). hints: 쓸 만한 중국어 낱말 5개 (쉼표로 구분). answer: hints 낱말을 모두 자연스럽게 넣은 모범답안 100~130자. $topic" . $seg('answer');
            $schema = $S(['scenes' => $A($T), 'hints' => $T, 'answer' => $T, 'topic' => $T, 'seg' => $T, 'phrases' => $PH]);
        } elseif ($part === 'write200') {
            $user .= "쓰기 200자 (주제 제시형).\nprompt: 주제를 주는 중국어 문제 문장 (예: 请以“……”为题，写一篇短文。). ko: 문제의 한국어 뜻. "
                . "hints: 써 볼 만한 중국어 표현 4~5개 (쉼표로 구분). answer: hints 표현을 모두 자연스럽게 넣은 모범답안 200~240자 (문단은 줄바꿈). $topic" . $seg('answer');
            $schema = $S(['prompt' => $T, 'ko' => $T, 'hints' => $T, 'answer' => $T, 'topic' => $T, 'seg' => $T, 'phrases' => $PH]);
        } else failRequest(400, 'Unknown part');
    } elseif ($task === 'words') {
        // 문제 창에서 고른 단어: 병음·품사·뜻
        $items = array_slice(array_values(array_filter(array_map(function ($w) use ($str) { return $str($w, 40); }, (array) ($body->words ?? [])))), 0, 40);
        if (!$items) failRequest(400, 'No words');
        $system = "너는 한국인 HSK 5급 학습자의 단어장을 채우는 중국어 선생님이다. 문맥 속 뜻을 고른다.";
        $user = "[문맥]\n" . $str($body->ctx ?? '', 3000) . "\n\n[단어] " . implode(', ', $items) . "\n\n"
            . "items: 단어마다 순서대로 w(단어 그대로), py(성조 부호 병음), pos(품사 한국어 한 글자: 명·동·형·부·양·대·수·개·접·조·감·성어 등), ko(문맥에 맞는 한국어 뜻, 짧게).";
        $schema = $S(['items' => $A($S(['w' => $T, 'py' => $T, 'pos' => $T, 'ko' => $T]))]);
    } elseif ($task === 'photo') {
        // 사진으로 풀기: 문제집 사진 → 문제 원문·정답·해설 (사진은 서버에 남기지 않음)
        $img = is_string($body->image ?? null) ? $body->image : '';
        if ($img === '' || !preg_match('#^[A-Za-z0-9+/]+=*$#D', $img)) failRequest(400, 'No image');
        $media = ['inlineData' => ['mimeType' => in_array($body->mime ?? '', ['image/png', 'image/webp'], true) ? $body->mime : 'image/jpeg', 'data' => $img]];
        $note = $str($body->note ?? '', 100);
        $system = "너는 한국인 학습자가 문제집을 찍어 보낸 HSK 5급(HSK 3.0) 문제를 풀어 주는 중국어 선생님이다. 설명은 한국어로, 중국어는 간체로 쓴다. 짧고 분명하게 쓴다. "
            . "사진에 보이는 글자만 옮기고, 안 보이거나 흐린 곳은 지어내지 않는다.";
        $user = ($note !== '' ? "[학습자 메모] $note → 이 문제만 푼다.\n" : "사진 속 문제를 모두 푼다 (6문제까지).\n")
            . "part: listen(듣기: 대본 없이 보기만 있음)·read(독해·빈칸·문장 고르기 등)·write(쓰기)·other 중 하나.\n"
            . "title: 지문 제목 (없으면 빈 문자열). passage: 사진 속 지문 원문 그대로 (문단은 줄바꿈, 없으면 빈 문자열). translation: passage의 한국어 해석 (없으면 빈 문자열).\n"
            . "questions: 문제마다 no(사진 속 번호, 없으면 빈 문자열), q(질문 원문, 없으면 빈 문자열), options(보기 원문, 기호 없이 사진 순서대로), "
            . "explain(왜 정답인지 한국어 두세 문장, 근거 문장 포함), answer(explain대로 정답 기호 A·B·C·D — 보기가 더 많으면 E·F도, 여러 문제가 같은 보기를 함께 쓰면 문제마다 그 보기 전부를 options에 넣음. 보기가 없는 문제면 정답 글), wrong(정답 아닌 보기마다 opt 기호·why 틀린 이유 한 문장), sure(high·mid·low). "
            . "듣기는 대본이 없으니 보기만 보고 고를 수 있는 만큼 고르고 sure는 low, explain에 그렇다고 쓴다.\n"
            . "쓰기면 questions는 빈 배열, prompt(문제 원문), ko(문제의 한국어 뜻), hints(제시어, 쉼표 구분), target(요구 글자 수, 모르면 0), answer(모범답안 중국어, 문단은 줄바꿈). 쓰기가 아니면 이 다섯은 빈 문자열·0.\n"
            . "seg: 지문·질문·보기·모범답안의 중국어를 낱말마다 | 로 나눈 것 (예: 我|昨天|去|图书馆|。). note: 사진이 흐리거나 잘린 곳이 있으면 한국어 한 줄 (없으면 빈 문자열).\n" . PHRASES_HINT;
        $schema = $S(['part' => ['type' => 'STRING', 'enum' => ['listen', 'read', 'write', 'other']], 'title' => $T, 'passage' => $T, 'translation' => $T,
            'questions' => $A($S(['no' => $T, 'q' => $T, 'options' => $A($T), 'explain' => $T, 'answer' => $T, 'wrong' => $A($S(['opt' => $T, 'why' => $T])),
                'sure' => ['type' => 'STRING', 'enum' => ['high', 'mid', 'low']]])),
            'prompt' => $T, 'ko' => $T, 'hints' => $T, 'target' => ['type' => 'INTEGER'], 'answer' => $T, 'seg' => $T, 'note' => $T, 'phrases' => $A($S(['zh' => $T, 'py' => $T, 'ko' => $T]))]);
    } else failRequest(400, 'Unknown task');
    // 문제 만들기·단어 채우기는 창에서 고른 모델. 'auto' = 값싼 모델부터, 한도·오류면 다음 모델로 (유료 Pro는 마지막)
    $model = $conf['model'];
    $tryModels = [$model];
    $pickable = ['gen', 'words', 'photo']; // 화면에서 모델을 고를 수 있는 요청
    $pickable = in_array($task, $pickable, true);
    if ($pickable && ($body->model ?? '') === 'auto') { $model = 'auto'; $tryModels = aiAuto($conf['models'] ?? []) ?: [$conf['model']]; }
    elseif ($pickable && is_string($body->model ?? null) && in_array($body->model, (array) ($conf['models'] ?? []), true)) $tryModels = [$model = $body->model];

    // 호스팅이 연결을 먼저 끊어도 끝까지 만들어 data/ai-jobs/에 둠 (2일). 다시 물으면 그 답을, 만드는 중이면 202 busy.
    //  {again: true}: 저장한 답을 버리고 새로 받음
    $jobDir = $dir . '/ai-jobs';
    if (!is_dir($jobDir)) @mkdir($jobDir, 0750);
    foreach ((array) @glob($jobDir . '/*') as $f) if (@filemtime($f) < time() - 2 * 86400) @unlink($f);
    $job = $jobDir . '/' . sha1($model . '|' . $system . '|' . $user . (isset($media) ? '|' . sha1($media['inlineData']['data']) : ''));
    clearstatcache();
    if (!empty($body->again) && !is_file("$job.lock")) @unlink("$job.json");
    if (is_file("$job.json")) { readfile("$job.json"); exit; }
    if (is_file("$job.lock") && @filemtime("$job.lock") > time() - 200) { http_response_code(202); echo json_encode(['busy' => 1]); exit; }
    $aiLimit('ai-usage.json', 1000, 100);
    @touch("$job.lock");
    register_shutdown_function(function () use ($job) { @unlink("$job.lock"); });
    ignore_user_abort(true);
    @set_time_limit(300 * count($tryModels));
    $data = null;
    foreach ($tryModels as $model) {
        @touch("$job.lock");
        [$st, $res] = aiCall($aiBase . '/models/' . rawurlencode($model) . ':generateContent', $conf['key'], [
            'systemInstruction' => ['parts' => [['text' => $system]]],
            'contents' => [['role' => 'user', 'parts' => isset($media) ? [$media, ['text' => $user]] : [['text' => $user]]]],
            'generationConfig' => ['responseMimeType' => 'application/json', 'responseSchema' => $schema],
        ], 280);
        if ($st === 200) {
            $text = '';
            foreach ((array) ($res['candidates'][0]['content']['parts'] ?? []) as $p) if (empty($p['thought']) && is_string($p['text'] ?? null)) $text .= $p['text'];
            $data = json_decode(trim(preg_replace('/^```(?:json)?|```$/m', '', $text)), true);
            if (is_array($data)) break;
            continue; // 비었거나 중간에 끊긴 답 → 다음 모델
        }
        if (!in_array($st, [0, 429, 500, 503, 504], true)) break;
    }
    if ($st !== 200) {
        // 5xx로 보내면 호스팅이 본문을 자기 오류 페이지로 바꿈 → 200 + aiFail
        $msg = is_array($res) ? (string) ($res['error']['message'] ?? '') : '';
        echo json_encode(['aiFail' => 1, 'error' => 'Gemini error', 'gemini' => $st, 'detail' => function_exists('mb_substr') ? mb_substr($msg, 0, 300, 'UTF-8') : substr($msg, 0, 300)], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if (!is_array($data)) { echo json_encode(['aiFail' => 1, 'error' => 'Empty answer']); exit; }
    $out = json_encode(['model' => $model, 'at' => gmdate('Y-m-d\TH:i:s\Z'), 'data' => $data], JSON_UNESCAPED_UNICODE);
    @file_put_contents("$job.json", $out);
    echo $out;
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

// 설정은 data/settings.json에 저장하며 POST에서 최신 버전을 다시 확인합니다.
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
$backupWarnFile = $dir . '/backup-warn.json'; // 마지막 자동 백업에 빠진 기록이 있었거나 실패했으면 남김
function readJsonFile($path, $assoc = false) {
    clearstatcache(true, $path);
    if (!file_exists($path)) return null;
    return json_decode((string) @file_get_contents($path), $assoc);
}
// $skip: 자동 백업용. 못 읽는 기록 하나 때문에 백업 전체를 건너뛰지 않고, 그 기록만 빼고 개수를 셉니다.
function backupLibrary($dir, $skip = false, &$skipped = 0) {
    $lock = @fopen($dir . '/archive.lock', 'c');
    if (!$lock) return null;
    try {
        if (!flock($lock, LOCK_SH)) return null;
        clearstatcache();
        $index = $dir . '/archive/index.json';
        $indexed = file_exists($index);
        $path = $indexed ? $index : $dir . '/archive.json';
        if (!$indexed && is_dir($dir . '/archive')) {
            $files = glob($dir . '/archive/arc_*.json');
            if ($files === false || $files) return null; // 목록 없는 개별 기록은 누락시키지 않음
        }
        if (!file_exists($path)) return [];
        $rows = readJsonFile($path);
        if (!is_array($rows)) return null;
        $library = [];
        foreach ($rows as $m) {
            $id = $m->id ?? null;
            $e = is_string($id) && preg_match('/^arc_[a-z0-9]+$/D', $id) && !isset($library[$id]) ? ($indexed ? readJsonFile($dir . '/archive/' . $id . '.json') : $m) : null;
            if (($e->id ?? null) !== $id || !is_object($e->lesson ?? null) || !is_string($e->savedAt ?? null) || $e->savedAt === '') {
                if (!$skip) return null;
                $skipped++;
                continue;
            }
            $library[$id] = $e;
        }
        return array_values($library);
    } finally {
        fclose($lock);
    }
}
function buildBackup($dir, $skip = false) {
    $skipped = 0;
    $library = backupLibrary($dir, $skip, $skipped);
    if ($library === null) return null;
    $note = readJsonFile($dir . '/lesson.json');
    $settings = readJsonFile($dir . '/settings.json');
    $marks = readJsonFile($dir . '/words.json');
    if ((file_exists($dir . '/lesson.json') && !is_object($note->lesson ?? null))
        || (file_exists($dir . '/settings.json') && !is_object($settings))
        || (file_exists($dir . '/words.json') && !is_object($marks))) return null;
    return [
        'app' => 'zh-notepad', 'version' => 2, 'kind' => 'full', 'from' => 'server',
        'skippedEntries' => $skipped, // 앞쪽에 둠: 목록(?backups)이 파일 앞부분만 읽고 부분 백업인지 압니다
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
    foreach (backupDates($backupDir) as $date => $size) {
        $head = (string) @file_get_contents("$backupDir/$date.json", false, null, 0, 200);
        $list[] = ['date' => $date, 'size' => $size, 'partial' => (bool) preg_match('/"skippedEntries":[1-9]/', $head)];
    }
    echo json_encode(['backups' => $list]);
    exit;
}
if (isset($_GET['backup']) && $method === 'GET') {
    $which = (string) $_GET['backup'];
    if ($which === 'now') {
        $backup = buildBackup($dir);
        if ($backup === null) failRequest(409, 'Incomplete backup');
        $json = json_encode($backup, JSON_UNESCAPED_UNICODE);
        if ($json === false) failRequest(500, 'Cannot build backup');
        echo $json;
        exit;
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $which) || !is_file("$backupDir/$which.json")) failRequest(404, 'No such backup');
    readfile("$backupDir/$which.json");
    exit;
}

// 쓰지 않는 파일 정리 (설정 「서버 파일 정리」): 지금 학습지·보관함·자동 백업 어디에도 없는 듣기 파일(하루 지난 것),
// 옛 방식(v32~v34)으로 받아 둔 음성. 듣기 파일은 지우거나 바꿔도 되돌리기(Ctrl+Z)가 되도록 바로 지우지 않음.
// 본문 {keep: [줄]}이 오면 AI 음성(l_…)도: 앱이 지금 학습지·보관함에서 모은 줄의 음성이 아니고, 자동 백업을 남기는 기간($backupKeep일) 동안
//  한 번도 듣지 않은 것(파일 시각 = 마지막으로 보낸 때)만 지움. 동기화 전인 다른 기기·되돌리기·백업에서 불러온 학습지의 음성을 지키려고.
//  줄은 앱이 학습지에서 뽑으므로(▶가 읽는 글) 서버는 받은 줄을 파일 이름으로 바꿔 맞춰 보기만 함.
if (isset($_GET['cleanup']) && $method === 'POST') {
    $stop = function () { failRequest(409, 'Incomplete cleanup scan'); };
    $cleanBody = json_decode((string) file_get_contents('php://input', false, null, 0, 8 * 1024 * 1024));
    $keepLines = is_array($cleanBody->keep ?? null) ? $cleanBody->keep : null;
    $locks = [];
    foreach (['backups', 'archive', 'lesson', 'shares'] as $name) {
        $h = @fopen("$dir/$name.lock", 'c');
        if (!$h || !flock($h, LOCK_SH | LOCK_NB)) $stop();
        $locks[] = $h;
    }
    if (backupLibrary($dir) === null) $stop();
    $files = [];
    foreach (['lesson.json', 'archive.json'] as $name) if (file_exists("$dir/$name")) $files[] = "$dir/$name";
    foreach (['archive', 'backups', 'shares'] as $name) {
        $folder = "$dir/$name";
        if (!file_exists($folder)) continue;
        $entries = @scandir($folder);
        if ($entries === false) $stop();
        foreach ($entries as $entry) if (substr($entry, -5) === '.json') $files[] = "$folder/$entry";
    }
    $used = [];
    foreach ($files as $f) {
        $record = readJsonFile($f);
        if (!is_object($record) && !is_array($record)) $stop();
        if ($f === "$dir/lesson.json" && !is_object($record->lesson ?? null)) $stop();
        if (dirname($f) === $backupDir && (($record->kind ?? '') !== 'full' || !is_array($record->library ?? null))) $stop();
        $raw = json_encode($record);
        if ($raw === false || preg_match_all('/a_[a-z0-9]{6,40}/', $raw, $matches) === false) $stop();
        foreach ($matches[0] as $id) $used[$id] = true;
    }
    $n = 0;
    $bytes = 0;
    foreach (glob($dir . '/audio/*.audio') ?: [] as $f) {
        $id = basename($f, '.audio');
        $mtime = @filemtime($f);
        if (!preg_match('/^a_[a-z0-9]{6,40}$/D', $id) || isset($used[$id]) || $mtime === false || $mtime > time() - 86400) continue;
        $sz = (int) @filesize($f);
        if (@unlink($f)) { @unlink("$dir/audio/$id.json"); $n++; $bytes += $sz; }
    }
    $aiConfNow = aiConf($aiFile);
    $qConfNow = qwenConf($qwenFile);
    $keepTts = $keepLines !== null && ($aiConfNow || $qConfNow) ? ttsNamesFor($keepLines, $aiConfNow, $qConfNow) : null; // 키가 없으면 어느 파일이 쓰이는지 알 수 없어 그대로 둠
    foreach (array_merge(glob($dir . '/tts/*.wav') ?: [], glob($dir . '/tts/*.mp3') ?: []) as $f) {
        $name = basename($f);
        if (strpos($name, 'l_') === 0) {
            $mtime = @filemtime($f);
            if ($keepTts === null || isset($keepTts[substr($name, 0, -4)]) || $mtime === false || $mtime > time() - $backupKeep * 86400) continue;
        }
        $sz = (int) @filesize($f);
        if (@unlink($f)) { $n++; $bytes += $sz; }
    }
    echo json_encode(['removed' => $n, 'bytes' => $bytes]);
    exit;
}

// 듣기 파일: 문항마다 하나, data/audio/<id>.audio + <id>.json(이름·크기·형식). 서버 백업(JSON)에는 없음.
// GET ?audio=<id> 받기 · POST ?audio=<id> 본문 그대로 올리기 · POST ?audio=<id>&remove=1 지우기
// 크기 제한은 호스팅의 post_max_size뿐 (넘으면 그 값을 알려 줌).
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
    $got = stream_copy_to_stream($in, $out);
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

// 홈 화면 쌓인 양·통계: 서버에 모인 기록의 단어(한자)·문장 수와 외움 상태 (읽기만 함)
// 홈은 기기에 남은 사본 대신 이것을 세므로 어느 기기에서 봐도 같은 수가 나옵니다.
if (isset($_GET['stats']) && $method === 'GET') {
    $note = readNote($file);
    $lesson = null;
    if ($note !== null) {
        $m = archiveMeta((object) ['id' => '', 'title' => '', 'date' => '', 'savedAt' => $note->savedAt, 'lesson' => $note->lesson]);
        $lid = $note->lesson->meta->lid ?? '';
        $lesson = ['savedAt' => $note->savedAt, 'lid' => is_string($lid) ? $lid : '', 'hz' => $m->hz, 'kn' => $m->kn, 'sents' => $m->sents];
    }
    $adir = $dir . '/archive';
    $index = readJsonFile($adir . '/index.json');
    $library = [];
    foreach (is_array($index) ? $index : [] as $m) {
        if (!is_object($m) || !is_string($m->id ?? null) || !preg_match('/^arc_[a-z0-9]+$/D', $m->id)) continue;
        if (!isset($m->sents, $m->hz, $m->kn)) { // 아직 채우지 않은 예전 목록
            $e = readJsonFile("$adir/{$m->id}.json");
            if (!is_object($e)) continue;
            $m = archiveMeta($e);
        }
        $library[] = ['id' => $m->id, 'savedAt' => $m->savedAt, 'kind' => $m->kind ?? '', 'lid' => $m->lid ?? '', 'hz' => $m->hz, 'kn' => $m->kn, 'sents' => $m->sents];
    }
    $marks = readJsonFile($dir . '/words.json');
    echo json_encode(['lesson' => $lesson, 'library' => $library, 'marks' => is_object($marks) ? $marks : (object) []], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'GET') {
    $note = readNote($file);
    if ($note === null) {
        http_response_code(204);
        exit;
    }
    $warn = readJsonFile($backupWarnFile);
    if (is_object($warn)) $note->backupWarn = $warn;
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
        $hasData = file_exists($file) || file_exists($dir . '/archive/index.json') || file_exists($dir . '/archive.json') || file_exists($dir . '/words.json') || file_exists($dir . '/settings.json');
        if (!file_exists($todayBackup) && $hasData) {
            $backup = buildBackup($dir, true);
            $ok = $backup !== null && writeJson($backupDir, $todayBackup, $backup);
            if ($ok) foreach (array_slice(array_keys(backupDates($backupDir)), $backupKeep) as $old) @unlink("$backupDir/$old.json");
            // 앱이 열릴 때 알리도록 남김 (빠진 기록이 있거나 백업을 못 만든 날만)
            $warn = !$ok ? ['date' => basename($todayBackup, '.json'), 'failed' => true]
                : ($backup['skippedEntries'] ? ['date' => basename($todayBackup, '.json'), 'skipped' => $backup['skippedEntries']] : null);
            if ($warn) writeJson($dir, $backupWarnFile, $warn); else @unlink($backupWarnFile);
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
    // 문장 수 (홈 화면 합계용: 내용 없이 목록만 받는 기기에서도 셀 수 있게)
    $n = 0;
    foreach ((array) ($e->lesson->sentences ?? []) as $s) if (is_object($s) && trim((string) ($s->zh ?? '')) !== '') $n++;
    $meta['sents'] = $n;
    // 적은 단어(한자) 목록: 단어 + 지난 회차 단어, 같은 단어는 하나 · kn: 그중 기록 안의 외움 칸이 체크된 한자
    // 기준은 js/words.js(lessonWords · wordKey · knownBy)와 같음: 바꿀 때 함께 바꿈
    $hz = []; $kn = [];
    foreach (array_merge((array) ($e->lesson->words ?? []), (array) ($e->lesson->review ?? [])) as $w) {
        if (!is_object($w) || ($h = trim((string) ($w->hanzi ?? ''))) === '') continue;
        $hz[$h] = 1;
        if (!empty($w->known)) $kn[$h] = 1;
    }
    $meta['hz'] = array_map('strval', array_keys($hz));
    $meta['kn'] = array_map('strval', array_keys($kn));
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
        // 잘못된 항목 하나 때문에 나머지 체크까지 못 올리지 않도록 그 항목만 건너뜀 (앱의 validMark·MARK_KEY_MAX와 같은 기준)
        if ($k === '' || strlen($k) > 1000 || !is_object($m) || !in_array($m->k ?? null, [0, 1], true)
            || !is_string($m->at ?? null) || $m->at === '' || strlen($m->at) > 64) continue;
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
    foreach ((array) ($body->lesson->writing ?? []) as $item) {
        if (is_object($item)) unset($item->mine, $item->ai);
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
    $lock = @fopen($dir . '/settings.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock settings');
    $current = readJsonFile($settingsFile);
    if (file_exists($settingsFile) && !is_object($current)) failRequest(500, 'Cannot read settings');
    $stamp = static function ($s) {
        if (!$s) return 0;
        return is_numeric($s->_at ?? null) && $s->_at > 0 ? (float)$s->_at : (count((array)$s) ? 1 : 0);
    };
    if (!$current || $stamp($body->settings) > $stamp($current)) {
        $current = $body->settings;
        if (!writeJson($dir, $settingsFile, $current)) failRequest(500, 'Cannot save settings');
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    echo json_encode(['ok' => true, 'settings' => $current], JSON_UNESCAPED_UNICODE);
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
    foreach ($get as $id) if (!$validId($id)) failRequest(400, 'Invalid archive id');
    foreach ($remove as $r) if (!$validId(is_object($r) ? ($r->id ?? null) : $r)) failRequest(400, 'Invalid archive id');

    $adir = $dir . '/archive';
    if (!is_dir($adir) && !@mkdir($adir, 0750)) failRequest(500, 'Cannot create archive directory');
    $indexFile = $adir . '/index.json';
    $lock = @fopen($dir . '/archive.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) failRequest(503, 'Cannot lock archive');

    clearstatcache();
    if (file_exists($indexFile)) {
        $index = json_decode((string) @file_get_contents($indexFile));
        if (!is_array($index)) failRequest(500, 'Cannot read archive');
        // 문장 수가 없는 예전 목록은 한 번만 채웁니다
        $fill = false;
        foreach ($index as $i => $m) {
            if (!is_object($m) || (isset($m->sents, $m->hz, $m->kn)) || !$validId($m->id ?? null)) continue;
            $e = readJsonFile("$adir/{$m->id}.json");
            if (is_object($e)) { $index[$i] = archiveMeta($e); $fill = true; }
        }
        if ($fill && !writeJson($adir, $indexFile, $index)) failRequest(500, 'Cannot save archive index');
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

    $conflicts = [];
    if ($add || $remove) {
        $byId = [];
        foreach ($index as $m) $byId[$m->id] = $m;
        foreach ($add as $e) {
            // base: 이 기기가 고치기 시작할 때 본 서버 버전 ('' = 서버에 없던 기록). 그 뒤 다른 기기가 바꿨으면 덮어쓰지 않고
            // conflicts로 돌려보내 앱이 서버 최신본에 다시 맞추게 합니다. base가 없는 예전 앱은 예전처럼 덮어씀.
            if (property_exists($e, 'base')) {
                $base = $e->base;
                unset($e->base);
                $now = isset($byId[$e->id]) ? $byId[$e->id]->savedAt : '';
                if (is_string($base) && $base !== $now) {
                    $conflicts[] = $e->id;
                    $get[] = $e->id;
                    continue;
                }
            }
            if (!writeJson($adir, "$adir/{$e->id}.json", $e)) failRequest(500, 'Cannot save archive entry');
            $byId[$e->id] = archiveMeta($e);
        }
        foreach ($remove as $r) {
            $id = is_object($r) ? $r->id : $r;
            if (!isset($byId[$id])) continue;
            // 이전 앱에서 보낸 버전 없는 삭제도 최신본을 보호합니다.
            if (!is_object($r) || !is_string($r->base ?? null) || $r->base !== $byId[$id]->savedAt) {
                $conflicts[] = $id;
                $get[] = $id;
                continue;
            }
            if (is_file("$adir/$id.json") && !unlink("$adir/$id.json")) failRequest(500, 'Cannot remove archive entry');
            unset($byId[$id]);
        }
        $index = array_values($byId);
        usort($index, function ($a, $b) { return strcmp($b->savedAt, $a->savedAt) ?: strcmp($b->id, $a->id); });
        if (!writeJson($adir, $indexFile, $index)) failRequest(500, 'Cannot save archive index');
    }

    $entries = [];
    $broken = []; // 목록에는 있는데 파일이 없거나 읽지 못하는 기록: 앱이 「받지 못함」과 구별해 그 기록만 빼고 씀
    $listed = [];
    foreach ($index as $m) if (is_object($m) && is_string($m->id ?? null)) $listed[$m->id] = true;
    foreach (array_unique($get) as $id) {
        $path = "$adir/$id.json";
        $e = file_exists($path) ? json_decode((string) @file_get_contents($path)) : null;
        if (is_object($e) && is_object($e->lesson ?? null)) $entries[] = $e;
        elseif (isset($listed[$id])) $broken[] = $id;
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    echo json_encode(['library' => $index, 'entries' => $entries, 'conflicts' => $conflicts, 'broken' => $broken], JSON_UNESCAPED_UNICODE);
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
