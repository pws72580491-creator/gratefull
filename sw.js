// ─────────────────────────────────────────
// 버전을 올리면 install 이벤트가 재실행되어
// 모든 캐시가 교체됩니다. 코드 배포 후 반드시
// APP_VER를 올려주세요.
// ─────────────────────────────────────────
const APP_VER    = '3.25.2';
const CACHE_NAME = `grateful-v${APP_VER}`;

// 오프라인용 정적 자산 (아이콘·폰트 제외한 코어 + 앱 코드/스타일)
const CACHE_FILES = [
  './',
  './index.html',
  './app.js',
  './app.css',
  './firebase-init.js',
  './manifest.json',
  './apple-touch-icon.png',
  './favicon.png',
  './icons/icon-192x192.png',
  './icons/icon-512x512.png',
];

// Network-First 로 처리할 앱 파일 (항상 최신 코드 사용)
const NETWORK_FIRST = [
  '/app.js',
  '/app.css',
  '/firebase-init.js',
  '/sw.js',
];

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      // cache: 'reload' → HTTP 캐시 무시하고 서버에서 직접 받아옴
      .then(cache => Promise.all(
        CACHE_FILES.map(url =>
          fetch(url, { cache: 'reload' })
            .then(res => { if (res.ok) cache.put(url, res); })
            .catch(() => {})
        )
      ))
      .then(() => self.skipWaiting())
  );
});

const META_CACHE = 'grateful-meta'; // 알림 판단용 기록 날짜 메타(버전과 무관하게 유지)

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME && k !== META_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // ── app.js / app.css / firebase-init.js → Network-First ──
  // 항상 서버에서 최신 코드를 받고, 오프라인일 때만 캐시 폴백
  if (NETWORK_FIRST.some(p => url.pathname.endsWith(p))) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then(res => {
          if (res && res.ok) {
            // ⚠️ res.clone()은 반드시 여기서(respondWith가 응답을 소비하기 전에) 호출해야 함
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // ── 페이지 자신(index.html) → Network-First + 캐시 폴백 ──
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // ── 폰트 → Cache-First (용량 크고 변경 없음) ──
  if (url.hostname.includes('fonts.gstatic.com') || url.hostname.includes('fonts.googleapis.com')) {
    e.respondWith(
      caches.match(e.request).then(cached => cached ||
        // ⚠️ 요청 모드를 바꾸면 안 된다. @font-face 의 글꼴 요청(fonts.gstatic.com)은 CORS 모드인데
        //    { mode: 'no-cors' } 로 다시 받으면 opaque 응답이 되어 브라우저가 네트워크 오류로 처리 → 웹폰트가 로드되지 않는다.
        //    원래 요청 그대로 보내고, 정상(또는 opaque 스타일시트) 응답만 캐시한다.
        fetch(e.request).then(res => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        }).catch(() => new Response('', { status: 408 }))
      )
    );
    return;
  }
  // Firebase, gstatic (SDK) → 기본 네트워크
});

let _swTimer = null, _swSchedule = null;

// ── 마지막 기록 날짜 메타(앱 창이 닫혀 있을 때도 오늘 기록 여부 판단) ──
const META_LAST_RECORD_URL = './__last-record-date';
function _metaRecordUrl() { return new URL(META_LAST_RECORD_URL, self.registration.scope).href; }

function _todayStrSW() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
async function _setLastRecordDate(dateStr) {
  try {
    const c = await caches.open(META_CACHE);
    await c.put(_metaRecordUrl(), new Response(String(dateStr || ''), { headers: { 'Content-Type': 'text/plain' } }));
  } catch (_) {}
}
async function _getLastRecordDate() {
  try {
    const c = await caches.open(META_CACHE);
    const r = await c.match(_metaRecordUrl());
    return r ? (await r.text()).trim() : '';
  } catch (_) { return ''; }
}

function _msUntil(h, m) {
  const now = new Date(), t = new Date(now);
  t.setHours(h, m, 0, 0);
  if (t <= now) t.setDate(t.getDate() + 1);
  return t - now;
}

async function _fireReminder() {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  let hasRecord = false;
  if (clients.length > 0) {
    hasRecord = await new Promise(res => {
      const mc = new MessageChannel();
      mc.port1.onmessage = e => res(!!e.data?.hasRecord);
      clients[0].postMessage({ type: 'CHECK_TODAY' }, [mc.port2]);
      setTimeout(() => res(false), 2000);
    });
  } else {
    // 앱 창이 닫혀 있으면 페이지에 물어볼 수 없으므로 마지막 기록 날짜 메타로 판단
    hasRecord = (await _getLastRecordDate()) === _todayStrSW();
  }
  if (!hasRecord) {
    await self.registration.showNotification('오늘의 감사를 기록해 보세요 🌿', {
      body: '하루의 따뜻한 순간들을 기억해요 ✦',
      icon: 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 192 192%27%3E%3Crect width=%27192%27 height=%27192%27 rx=%2744%27 fill=%27%23f9f5ef%27/%3E%3Ctext x=%2796%27 y=%27136%27 text-anchor=%27middle%27 font-size=%27110%27%3E%F0%9F%8C%BF%3C/text%3E%3C/svg%3E',
      badge: 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 96 96%27%3E%3Crect width=%2796%27 height=%2796%27 rx=%2722%27 fill=%27%23c17a52%27/%3E%3Ctext x=%2748%27 y=%2768%27 text-anchor=%27middle%27 font-size=%2756%27 fill=%27white%27%3E%E2%9C%A6%3C/text%3E%3C/svg%3E',
      tag: 'grateful-reminder',
      vibrate: [200, 100, 200],
    });
  }
  _scheduleSW(_swSchedule);
}

function _scheduleSW(s) {
  clearTimeout(_swTimer); _swTimer = null; _swSchedule = s;
  if (!s || !s.on || !s.time) return;
  const parts = s.time.split(':').map(Number);
  _swTimer = setTimeout(() => _fireReminder(), _msUntil(parts[0], parts[1]));
}

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'SET_REMINDER')    _scheduleSW(d.schedule);
  if (d.type === 'CANCEL_REMINDER') { clearTimeout(_swTimer); _swTimer = null; }
  if (d.type === 'FIRE_REMINDER')   _fireReminder();  // 실제 운영 리마인더 (scheduleReminder 폴백)
  if (d.type === 'TEST_REMINDER') {
    self.registration.showNotification('테스트 알림 🌿', {
      body: '백그라운드 알림이 정상 작동해요 ✦', tag: 'grateful-test',
    });
  }
  if (d.type === 'TODAY_RECORDED') { _setLastRecordDate(d.date || ''); }
  if (d.type === 'CACHE_URL' && d.url) {
    caches.open(CACHE_NAME).then(cache =>
      fetch(d.url).then(res => { if (res.ok) cache.put(d.url, res); }).catch(() => {})
    );
  }
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? (e.data.json ? e.data.json() : {}) : {}; } catch (_) { d = {}; }
  e.waitUntil(self.registration.showNotification(
    d.title || '오늘의 감사를 기록해 보세요 🌿',
    { body: d.body || '하루의 따뜻한 순간들을 기억해요 ✦', tag: 'grateful-push' }
  ));
});

self.addEventListener('periodicsync', e => {
  if (e.tag === 'grateful-daily-reminder') e.waitUntil(_fireReminder());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const w = list.find(c => 'focus' in c);
      return w ? w.focus() : self.clients.openWindow(self.registration.scope);
    })
  );
});