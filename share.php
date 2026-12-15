<?php
// 공유 링크 보기: hsk5ji.study/s/코드 (.htaccess) 또는 share.php?t=코드
// 접속 문구 없이 읽기만 됩니다. 학습지마다 링크가 하나이고, 서버에 있는 최신 내용을 보여 줍니다.
// 내 답·회독 기록·외움 표시·메모는 보여 주지 않습니다.
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');
$dir = __DIR__ . '/data';
$code = (string) ($_GET['t'] ?? '');
function readJson($path) {
    clearstatcache(true, $path);
    return is_file($path) ? json_decode((string) @file_get_contents($path)) : null;
}
// 같은 학습지(lid)의 최신본: 지금 학습지 → 보관함(가장 최근 저장) → 공유할 때 떠 둔 사본
function findLesson($dir, $share) {
    $lid = $share->lid ?? '';
    $note = readJson($dir . '/lesson.json');
    if ($lid !== '' && is_object($note) && is_object($note->lesson ?? null) && ($note->lesson->meta->lid ?? '') === $lid) return $note->lesson;
    $index = readJson($dir . '/archive/index.json');
    if ($lid !== '' && is_array($index)) {
        $best = null;
        foreach ($index as $m) {
            if (is_object($m) && ($m->lid ?? '') === $lid && preg_match('/^arc_[a-z0-9]+$/D', (string) ($m->id ?? ''))
                && (!$best || strcmp((string) $m->savedAt, (string) $best->savedAt) > 0)) $best = $m;
        }
        $e = $best ? readJson($dir . '/archive/' . $best->id . '.json') : null;
        if (is_object($e) && is_object($e->lesson ?? null)) return $e->lesson;
    }
    return is_object($share->lesson ?? null) ? $share->lesson : null;
}
function stripOwn($x) {
    if (is_array($x)) return array_map('stripOwn', $x);
    if (!is_object($x)) return $x;
    $out = new stdClass();
    foreach (get_object_vars($x) as $k => $v) {
        if (in_array($k, ['mine', 'attempts', 'lastResult', 'checked', 'wrong', 'grade', 'revealed', 'known', 'from', 'memo', 'lid', 'fileName'], true)) continue;
        $out->$k = stripOwn($v);
    }
    return $out;
}
$share = preg_match('/^[a-z0-9]{7}$/D', $code) ? readJson("$dir/shares/$code.json") : null;
$lesson = is_object($share) ? findLesson($dir, $share) : null;
foreach ((array) ($lesson->writing ?? []) as $item) {
    if (is_object($item)) unset($item->ai); // 첨삭에는 내 답 원문과 교정 내용이 들어 있습니다.
}
if (!$lesson) http_response_code(404);
$title = $lesson ? (trim((string) ($lesson->meta->title ?? '')) ?: (string) ($share->title ?? '학습지')) : '없는 학습지';
$date = $lesson ? (string) ($lesson->meta->date ?? $share->date ?? '') : '';
$count = function ($arr, $field) { $n = 0; foreach ((array) $arr as $x) if (is_object($x) && trim((string) ($x->$field ?? '')) !== '') $n++; return $n; };
$desc = $lesson ? implode(' · ', array_filter([
    ($n = $count($lesson->words ?? [], 'hanzi')) ? "단어 {$n}개" : '',
    ($n = $count($lesson->sentences ?? [], 'zh')) ? "문장 {$n}개" : '',
    ($n = $count($lesson->listening ?? [], 'script')) ? "듣기 {$n}개" : '',
    trim((string) ($lesson->reading->passage ?? '')) !== '' ? '독해' : '',
])) : '';
$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$host = preg_match('/^[a-z0-9.:-]+$/i', $_SERVER['HTTP_HOST'] ?? '') ? $_SERVER['HTTP_HOST'] : '';
$base = $host ? ($https ? 'https://' : 'http://') . $host . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/') . '/' : '';
$h = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); };
// 앱의 학습지 화면(note.html)을 그대로 쓰고, 공유할 학습지와 「읽기 전용」 표시만 넣습니다 → 앱에서 보는 학습지와 같은 모양
$settings = readJson($dir . '/settings.json');
$theme = is_object($settings) ? array_intersect_key(get_object_vars($settings), ['theme' => 1, 'color' => 1, 'tone' => 1]) : [];
$data = json_encode(['lesson' => $lesson ? stripOwn($lesson) : null, 'settings' => (object) $theme], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
$page = (string) @file_get_contents(__DIR__ . '/note.html');
if (!$lesson || $page === '' || $data === false) {
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>없는 학습지</title>'
        . '<p style="font-family:sans-serif;text-align:center;margin-top:20vh;color:#666">지워졌거나 없는 공유 링크입니다.</p>';
    exit;
}
$meta = '<base href="' . $h($base) . '">' . "\n"
    . '<script>window.SHARE_TONE = ' . json_encode((($theme['tone'] ?? '') === 'light') ? 'light' : '') . ';</script>' . "\n"
    . '<meta name="robots" content="noindex">' . "\n"
    . '<meta property="og:type" content="article">' . "\n"
    . '<meta property="og:site_name" content="我的中文本">' . "\n"
    . '<meta property="og:title" content="' . $h($title) . '">' . "\n"
    . '<meta property="og:description" content="' . $h(implode(' · ', array_filter([str_replace('-', '.', $date), $desc]))) . '">' . "\n"
    . ($base ? '<meta property="og:image" content="' . $h($base) . 'icon-512.png">' . "\n" : '');
$page = preg_replace('/<head>/', "<head>\n" . $meta, $page, 1);
$page = preg_replace('#<title>.*?</title>#s', '<title>' . $h($title) . ' · 我的中文本</title>', $page, 1);
$page = str_replace('<script src="config.js"></script>', '<script>window.SHARE_VIEW = ' . $data . ';</script>' . "\n" . '<script src="config.js"></script>', $page);
header('Content-Type: text/html; charset=utf-8');
echo $page;
