// ══════════════════════════════════════════
// 앱 버전
// ══════════════════════════════════════════
const APP_VERSION = "3.25.5";
const APP_VER     = APP_VERSION; // sw.js APP_VER와 같은 표기 (호환용)
const APP_BUILD   = "2026.12.31";
const APP_CHANGELOG = [
  "v3.25.5 — 감사 내용·메모 입력칸 자동 높이 확장: 두 줄을 넘어도 내용이 잘리지 않고 전부 보이게 (오늘·기록 수정·읽기 화면)",
  "v3.25.4 — 검수 12건 수정: 새해 첫날 연간 리와인드·미저장 초안 보존·저장 칸 정렬·그룹 나가기 정리·주별 라벨 연도·캐시 헤더·피드 실시간 시계오차·오프라인 레거시 피드 정리·보조 글씨 대비·속성 이스케이프·죽은 코드 정리",
  "v3.25.3 — 그룹 피드 동기 수정·삭제: 공유한 날 감사일기를 고치거나 지우면 그룹 피드의 내 글도 함께 수정·삭제",
  "v3.25.2 — 전체 코드 검수: 기록 수정 덮어쓰기·공유 후 저장 불가·기도노트 유실·글꼴 차단·날짜 변경 등 버그 수정",
  "v3.25.1 — 헤더 ✦ 버튼을 🎨 꾸미기 모달 안으로 통합: '✨ 오늘 기분·기록에 맞는 테마 추천받기'",
  "v3.25.1 — 날짜·연속뱃지·꾸미기·설정·프로필을 한 흐름으로 정리해 헤더 빈칸 제거 (좁은 화면 2줄 / 넓은 화면 1줄)",
  "상단 헤더에 ⚙️ 설정 추가 — 오프라인·비로그인에서도 리마인더·알림·PIN·백업·그룹 나가기 이용",
  "✦ 스마트 테마 추천 — 최근 기록·기분·시간대·키워드를 분석해 테마와 이유를 추천 (네트워크 요청 없음)",
  "🎨 꾸미기 버튼 분리 — 테마·글꼴·배경 패턴을 바로 선택",
  "기록 탭에서 날짜별 감사일기 삭제 (확인 절차·클라우드 동기 삭제) · 빈 일기 저장 차단",
  "웹폰트를 index.html에서 preconnect로 먼저 연결 · 사용하지 않던 업데이트 배너 코드 정리",
];

// ══════════════════════════════════════════
// 서비스 워커 (Web Push + 백그라운드 알림)
// ─────────────────────────────────────────
// 단일 HTML 파일에서 SW를 등록하는 유일하게
// 작동하는 방법: 페이지 자신의 URL에 ?sw=1을
// 붙여 등록. 이 스크립트 맨 위(head script)에서
// SW 컨텍스트일 때 SW 코드 실행 후 종료.
// (head script에 SW 감지 코드 주입 필요 — 아래)
// ══════════════════════════════════════════
let swReg = null;

// 페이지네이션 쿨다운 (연속 로드 방지)

// ══════════════════════════════════════════
// 상수
// ══════════════════════════════════════════
const PROMPTS = [
  "오늘 가장 감사했던 순간은?",
  "오늘 감사한 사람이 있다면?",
  "오늘 나에게 일어난 좋은 일은?",
];

// ── 랜덤 힌트 문장 풀 ──
const HINT_POOL = [
  ["오늘 맛있는 걸 먹었나요? 🍚", "나를 위해 시간 써준 사람이 있나요?", "작은 행운이 있었나요?"],
  ["따뜻한 말 한 마디를 들었나요? 🌸", "도움받은 순간이 있었나요?", "오늘 몸이 건강했던 것에 감사해요"],
  ["좋아하는 걸 즐긴 순간이 있나요? ☕", "오늘 내가 잘 해낸 일은?", "주변에 있어줘서 고마운 사람은?"],
  ["날씨나 자연에서 느낀 아름다움은? 🌤", "오늘 배운 것이 있나요?", "나 자신에게 고마운 점이 있나요?"],
  ["오늘 웃었던 순간은? 😊", "힘든 일을 이겨낸 나 자신에게", "소소하지만 기분 좋았던 것은?"],
];

const MOODS = [
  { emoji: "😊", label: "좋음" },
  { emoji: "😌", label: "평온" },
  { emoji: "🥰", label: "행복" },
  { emoji: "😤", label: "힘듦" },
  { emoji: "😴", label: "피곤" },
];
const DAY_LABELS = ["일","월","화","수","목","금","토"];
const TAGS = [
  { key: "family", emoji: "👨‍👩‍👧", label: "가족" },
  { key: "health",  emoji: "💪", label: "건강" },
  { key: "work",    emoji: "💼", label: "일" },
  { key: "faith",   emoji: "🙏", label: "신앙" },
  { key: "people",  emoji: "🤝", label: "관계" },
  { key: "self",    emoji: "🌱", label: "나 자신" },
];
function normalizeTags(t) {
  return Array.isArray(t) ? t.filter(k => TAGS.some(tg => tg.key === k)) : [];
}

// ══════════════════════════════════════════
// 상태
// ══════════════════════════════════════════
let currentView = "write";
let state = { gratitude: [""], mood: null, note: "", tags: [] };
let saved = false;
let firebaseReady = false;

// 내 기록 탭 상태
let histMode = "day";
let histSelectedDate = "";
let histCalYear  = 0;
let histCalMonth = 0;
let histEditMode = false;
let histSearchQuery = "";
let rewindYear = new Date().getFullYear(); // 연간 리와인드 연도

// 🙏 기도노트 상태
let prayerFilter = "active";  // "active" | "answered"
let prayerEditId = null;       // 수정 중인 기도 ID
let prayerRef = null;          // Firebase ref: grateful-users/{nick}/prayers
let prayerListener = null;     // 실시간 리스너
// 기도 기간 필터
let prayerPeriodFilter = "week"; // "all" | "week" | "month" | "range"
let prayerRangeStart   = "";
let prayerRangeEnd     = "";
let prayerWeekOffset   = 0;     // 0=이번 주, -1=지난 주, ...
// 피드 전역 변수 (firebase-init.js의 var feedRef와 공유)
let feedListener     = null;
let feedRemovedListener = null; // child_removed 리스너 (개별 off를 위해 참조 보관)
let feedChangedListener = null; // child_changed 리스너 (리액션 등 변경 감지, 개별 off를 위해 참조 보관)
let feedAddedQuery   = null;    // child_added 가 등록된 query (off 는 등록한 query 에서 해야 해제된다)
let _feedToken       = 0;       // startFeedListener 중복 호출 시 늦게 도착한 콜백을 무시하기 위한 토큰
let feedEntries      = [];
let feedLoading      = false;
let sharedToday      = false;
// 피드 필터
let feedAuthorFilter = "all";   // "all" | 닉네임
let feedPeriodFilter = "week";   // "all" | "week" | "month" | "range"
let feedRangeStart   = "";
let feedRangeEnd     = "";
let feedWeekOffset   = 0;     // 0=이번 주, -1=지난 주, ...

// 오늘 사용할 힌트 세트
let todayHints = HINT_POOL[new Date().getDay() % HINT_POOL.length];

// ══════════════════════════════════════════
// 배열 정규화 — Firebase 숫자키 객체 → 배열
// (loadHistoryFromCloud, startUserHistoryListener, importData 공통 사용)
// ══════════════════════════════════════════
function normalizeGratitude(g) {
  if (Array.isArray(g)) return g.filter(Boolean);
  if (g && typeof g === "object")
    return Object.keys(g).sort((a,b)=>Number(a)-Number(b)).map(k=>g[k]).filter(Boolean);
  return [];
}

// ══════════════════════════════════════════
// 날짜 헬퍼 (로컬 기준)
// ══════════════════════════════════════════
function localDateStr(date) {
  const d = date || new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function todayKey() { return localDateStr(); }
function formatDate(str) {
  return new Date(str+"T00:00:00").toLocaleDateString("ko-KR",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
}
function formatDateShort(str) {
  return new Date(str+"T00:00:00").toLocaleDateString("ko-KR",{month:"long",day:"numeric"});
}
// 주별 기간 라벨 — 해가 바뀌는 주(예: 12/27~1/2)는 끝 날짜에 연도를 붙여 어느 해인지 분명히 한다
function formatWeekRangeLabel(startStr, endStr, withStartYear) {
  const [sy, sm, sd] = startStr.split("-").map(Number);
  const [ey, em, ed] = endStr.split("-").map(Number);
  const startPart = withStartYear ? `${sy}년 ${sm}월 ${sd}일` : `${sm}월 ${sd}일`;
  const endPart = (sy !== ey ? `${ey}년 ` : "") + `${em}월 ${ed}일`;
  return `${startPart} ~ ${endPart}`;
}


// ══════════════════════════════════════════
// 저장소
// ══════════════════════════════════════════
function getHistory() {
  try { return JSON.parse(localStorage.getItem("grateful-history") || "{}"); } catch { return {}; }
}
function saveHistory(h) {
  localStorage.setItem("grateful-history", JSON.stringify(h));
  _streakCache = null; // 기록이 바뀌면 연속일 캐시는 항상 무효화 (클라우드 병합·가져오기 포함)
}
function getNickname()   { return localStorage.getItem("grateful-nickname") || ""; }
function setNicknameLS(n){ localStorage.setItem("grateful-nickname", n); }

// ══════════════════════════════════════════
// Firebase 경로용 닉네임 인코딩
// ══════════════════════════════════════════
function encodeNick(nick) {
  return nick.replace(/[.#$\[\]\/]/g, "_").trim() || "user";
}

// ══════════════════════════════════════════
// 클라우드 동기화 — 내 기록
// ══════════════════════════════════════════
function isPermissionError(e) {
  if (!e) return false;
  const msg = (e.message || e.code || String(e)).toLowerCase();
  return msg.includes("permission") || msg.includes("denied") || e.code === "PERMISSION_DENIED";
}

function setSyncStatus(status) {
  syncStatus = status;
  const el = document.getElementById("syncBadge");
  if (!el) return;
  const map = {
    idle:    { text: "",            cls: "",        title: "" },
    syncing: { text: "☁ 동기화 중…", cls: "syncing", title: "" },
    synced:  { text: "✓ 동기화됨",  cls: "synced",  title: "" },
    // 권한 오류 — 눈에 띄지 않게, 클릭하면 안내
    rules:   { text: "☁ 규칙 설정 필요", cls: "rules", title: "Firebase 보안 규칙을 설정해야 동기화가 활성화돼요. 탭하면 안내를 볼 수 있어요." },
    // 네트워크 등 기타 오류 — 조용히 표시
    error:   { text: "☁ 오프라인",  cls: "offline", title: "네트워크 연결을 확인해주세요." },
  };
  const m = map[status] || map.idle;
  el.textContent = m.text;
  el.className   = "sync-badge " + m.cls;
  el.title       = m.title;
  el.onclick     = (status === "rules") ? showSyncRulesGuide : null;
  el.style.cursor = (status === "rules") ? "pointer" : "default";
  if (status === "synced") {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => setSyncStatus("idle"), 2500);
  }
}

function showSyncRulesGuide() {
  // ⚠️ 전체 .write:true 는 누구나 쓸 수 있어 위험 → 경로별 허용 권장
  // 권장 규칙: grateful-users/$nick 과 grateful-feed 경로만 허용
  // (README Firebase Rules 섹션 참고)
  showToast("Firebase Console → Realtime Database → 규칙 탭에서 경로별 read/write를 허용하세요. README의 Firebase Rules 예시를 참고하세요.", 7000);
}

function updateUserRef(nick) {
  if (userListener && userRef) { userRef.off("value", userListener); userListener = null; }
  if (prayerListener && prayerRef) { prayerRef.off("value", prayerListener); prayerListener = null; }
  if (!firebaseReady || !db || !nick) { userRef = null; prayerRef = null; return; }
  userRef   = db.ref(`grateful-users/${encodeNick(nick)}/history`);
  prayerRef = db.ref(`grateful-users/${encodeNick(nick)}/prayers`);
  // feedRef는 전역 공유 경로 (닉 무관)
  if (!feedRef && db) feedRef = db.ref("grateful-feed");
}

// 특정 날짜 기록 → 클라우드 업로드
async function syncDayToCloud(dateKey, entry) {
  const nick = getNickname();
  if (!nick) return; // 닉네임 없으면 클라우드 동기화 대상 아님
  // entry.updatedAt 그대로 사용 — 새 Date.now()를 쓰면 리스너가
  // "더 새 데이터"로 오인해 changed=true → 불필요한 re-render 발생
  const payload = {
    gratitude: entry.gratitude || [],
    mood:      entry.mood || null,
    note:      entry.note || "",
    tags:      entry.tags || [],
    updatedAt: entry.updatedAt || Date.now(),
  };
  const path = `grateful-users/${encodeNick(nick)}/history/${dateKey}`;
  if (!firebaseReady || !userRef) {
    enqueueSync(path, payload, "set");
    return;
  }
  setSyncStatus("syncing");
  try {
    await userRef.child(dateKey).set(payload);
    setSyncStatus("synced");
  } catch(e) {
    console.warn("클라우드 저장 실패:", e);
    setSyncStatus(isPermissionError(e) ? "rules" : "error");
    if (!isPermissionError(e)) enqueueSync(path, payload, "set");
  }
}

// ══════════════════════════════════════════
// 오프라인 쓰기 재시도 큐
// 네트워크 실패로 클라우드에 못 올린 항목을 로컬에 쌓아뒀다가
// 온라인 복귀/앱 재시작 시 자동으로 다시 시도한다.
// ══════════════════════════════════════════
const SYNC_QUEUE_KEY = "grateful-sync-queue";

function getSyncQueue() {
  try { return JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || "[]"); }
  catch(e) { return []; }
}
function saveSyncQueue(q) {
  try { localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(q)); } catch(e) {}
}
function enqueueSync(path, payload, op) {
  const q = getSyncQueue();
  const idx = q.findIndex(x => x.path === path);
  const item = { path, payload, op, ts: Date.now() };
  if (idx >= 0) q[idx] = item; else q.push(item);
  saveSyncQueue(q);
}

let _syncQueueRunning = false;
async function processSyncQueue() {
  if (_syncQueueRunning) return;
  if (!firebaseReady || !db) return;
  const q = getSyncQueue();
  if (q.length === 0) return;
  _syncQueueRunning = true;
  const remaining = [];
  try {
    for (const item of q) {
      try {
        if (item.op === "remove-feed-date") {
          // 오프라인이라 키를 몰랐던 예전 공유 글을 날짜·닉네임으로 찾아 지운다
          const p = item.payload || {};
          if (!p.date || !p.nick) continue;
          const rootFeed = db.ref("grateful-feed");
          const start = new Date(p.date + "T00:00:00").getTime();
          const end   = start + 86400000 - 1;
          const snap  = await rootFeed.orderByChild("timestamp").startAt(start).endAt(end).once("value");
          const targets = [];
          if (snap && typeof snap.forEach === "function") snap.forEach(ch => {
            const v = ch.val() || {};
            if (v.date === p.date && isMyFeedEntry(v, p.nick)) targets.push(ch.key);
          });
          for (const key of targets) await rootFeed.child(key).remove();
          continue;
        }
        const ref = db.ref(item.path);
        if (item.op === "remove") await ref.remove();
        else if (item.op === "update") await ref.update(item.payload); // 피드 글 수정 — 기존 필드·리액션 보존
        else await ref.set(item.payload);
      } catch(e) {
        remaining.push(item);
      }
    }
    // 처리하는 동안 새로 쌓인(또는 같은 경로로 갱신된) 항목은 덮어쓰지 않고 보존한다
    const handled = new Set(q.map(i => i.path + "|" + i.ts));
    const added = getSyncQueue().filter(i => !handled.has(i.path + "|" + i.ts));
    const addedPaths = new Set(added.map(i => i.path));
    saveSyncQueue(remaining.filter(i => !addedPaths.has(i.path)).concat(added));
  } finally {
    _syncQueueRunning = false;
  }
  if (remaining.length < q.length) {
    setSyncStatus("synced");
    if (remaining.length === 0) showToast("오프라인 중 저장한 기록을 동기화했어요 ☁️");
  }
}

window.addEventListener("online", () => { processSyncQueue(); });


// 클라우드 → 로컬 병합 (앱 시작 / 로그인 시)
async function loadHistoryFromCloud() {
  if (!firebaseReady || !userRef) return;
  setSyncStatus("syncing");
  try {
    const snap = await userRef.once("value");
    const cloudData = snap.exists() ? snap.val() : {};
    const local = getHistory();

    // 클라우드와 로컬을 updatedAt 기준으로 병합 (더 최신 우선)
    const merged = { ...local };
    const staleDeleted = [];
    Object.keys(cloudData).forEach(k => {
      const cTs = cloudData[k].updatedAt || 0;
      const lTs = (local[k] && local[k].updatedAt) || 0;
      // 이 기기에서 지운 기록(삭제 시각이 더 최신)은 클라우드에서 되살리지 않는다
      // (지운 뒤 같은 날 새로 쓴 기록이 있으면 지우지 않는다)
      if (isDeletedAfter(k, cTs) && lTs <= cTs) { staleDeleted.push(k); return; }
      if (cTs > lTs) merged[k] = { ...cloudData[k], gratitude: normalizeGratitude(cloudData[k].gratitude) };
    });
    saveHistory(merged);
    for (const k of staleDeleted) { await userRef.child(k).remove().catch(() => {}); }

    // 오늘 클라우드 기록이 있고 아직 미저장이면 state 반영
    const today = todayKey();
    const _untouched = state.gratitude.every(g => !g) && !state.note && !state.mood && state.tags.length === 0;
    if (merged[today] && !saved && _untouched) { // 지금 입력 중인 내용이 있으면 덮어쓰지 않는다
      const raw = merged[today];
      state = {
        gratitude: buildTodayGratitude(raw.gratitude),
        mood: raw.mood ?? null,
        note: raw.note ?? "",
        tags: normalizeTags(raw.tags),
      };
      _todayBase = snapshotEntry(raw);
      saved = true;
    }
    setSyncStatus("synced");
    updateStreak();
    syncChallengeWithHistory();
    if (currentView === "history" || currentView === "write") render();
    if (currentView === "write") setTimeout(updateShareBtn, 50); // 클라우드 로드 후 공유 버튼 갱신

    // 기도 데이터도 클라우드에서 로드
    await loadPrayersFromCloud();

    // 로컬에만 있는 날은 클라우드에 업로드 (양방향)
    const toUpload = Object.keys(local).filter(k =>
      !cloudData[k] || (local[k].updatedAt || 0) > (cloudData[k].updatedAt || 0)
    );
    for (const k of toUpload) {
      const e = local[k];
      if (e && Array.isArray(e.gratitude) && e.gratitude.some(Boolean)) {
        await userRef.child(k).set({ ...e, updatedAt: e.updatedAt || Date.now() }).catch(()=>{});
      }
    }
  } catch(e) {
    console.warn("클라우드 로드 실패:", e);
    setSyncStatus(isPermissionError(e) ? "rules" : "error");
  }
}

// 실시간 리스너 — 다른 기기에서 저장하면 자동 반영
function startUserHistoryListener() {
  if (!firebaseReady || !userRef) return;
  if (userListener) { userRef.off("value", userListener); userListener = null; }
  userListener = userRef.on("value", snap => {
    if (!snap.exists()) return;
    const cloudData = snap.val();
    const local = getHistory();
    let changed = false;
    Object.keys(cloudData).forEach(k => {
      const cTs = cloudData[k].updatedAt || 0;
      const lTs = (local[k] && local[k].updatedAt) || 0;
      // 이 기기에서 지운 기록은 실시간 동기화로도 되살리지 않는다 (클라우드 쪽도 정리)
      if (isDeletedAfter(k, cTs) && lTs <= cTs) { userRef.child(k).remove().catch(() => {}); return; }
      if (cTs > lTs) {
        local[k] = { ...cloudData[k], gratitude: normalizeGratitude(cloudData[k].gratitude) };
        changed = true;
      }
    });
    if (changed) {
      saveHistory(local);
      updateStreak();
      syncChallengeWithHistory();
      setSyncStatus("synced");
      if (currentView === "history") render();
      else if (currentView === "write") updateShareBtn(); // 공유 버튼 상태 보존
    }
  }, err => {
    console.warn("실시간 동기화 오류:", err);
    setSyncStatus(isPermissionError(err) ? "rules" : "error");
  });
}

// 연속일 캐시 (날짜가 바뀌거나 기록이 저장될 때 무효화)
let _streakCache = null;
let _streakCacheDate = "";

// ══════════════════════════════════════════
// 연속일
// ══════════════════════════════════════════
function calcStreak() {
  const todayStr = todayKey();
  if (_streakCache !== null && _streakCacheDate === todayStr) return _streakCache;
  const h = getHistory();
  let streak = 0;
  const todayDate = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(todayDate);
    d.setDate(d.getDate() - i);
    const k = localDateStr(d);
    if (h[k] && Array.isArray(h[k].gratitude) && h[k].gratitude.some(Boolean)) streak++;
    else if (i > 0) break;
  }
  _streakCache = streak;
  _streakCacheDate = todayStr;
  return streak;
}

// ══════════════════════════════════════════
// 테마 시스템 (라이트/다크/세피아/오로라/블루 나이트)
// ══════════════════════════════════════════
const THEME_META = {
  sepia:       { bgColor: "#f2e3c6", dark: false, icon: "🌅",  label: "웜 세피아" },
  "ios-white": { bgColor: "#f2f2f7", dark: false, icon: "☁️",  label: "iOS 화이트" },
  matcha:      { bgColor: "#e8ede0", dark: false, icon: "🍵",  label: "말차 그린" },
  sunset:      { bgColor: "#fae4cc", dark: false, icon: "🍊",  label: "선셋 오렌지" },
};
// THEMES 는 THEME_META 로 통합되어 제거됨

function getSystemDark() { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; }

function applyTheme(theme) {
  const html = document.documentElement;
  html.classList.remove("light","dark","theme-sepia","theme-aurora","theme-blue","theme-ios-white","theme-ios-dark","theme-matcha","theme-sunset"); // cleanup
  // 예전 버전의 light/dark 등 선택할 수 없는 테마 값이 남아 있으면 sepia로 정규화 (배경 class와 메타 색 불일치 방지)
  if (!["sepia","ios-white","matcha","sunset"].includes(theme)) theme = "sepia";
  const t = THEME_META[theme] || THEME_META["sepia"];
  if (theme === "ios-white")     html.classList.add("theme-ios-white");
  else if (theme === "matcha")   html.classList.add("theme-matcha");
  else if (theme === "sunset")   html.classList.add("theme-sunset");
  else                           html.classList.add("theme-sepia");
  const meta = document.getElementById("metaThemeColor");
  if (meta) meta.content = t.bgColor;
  updateThemeSwatches(theme);
}

function updateThemeSwatches(theme) {
  ["sepia","ios-white","matcha","sunset"].forEach(t => {
    const el = document.getElementById("swatch-" + t);
    if (el) el.classList.toggle("active", t === theme);
  });
}

function selectTheme(theme) {
  const valid = ["sepia","ios-white","matcha","sunset"];
  const t = valid.includes(theme) ? theme : "sepia";
  localStorage.setItem("grateful-theme", t);
  applyTheme(t);
  closeThemePicker();
}

function showThemePicker() {
  const modal = document.getElementById("themePickerModal");
  if (modal) { modal.style.display = "flex"; }
  // 현재 테마 표시
  const cur = localStorage.getItem("grateful-theme") || "sepia";
  updateThemeSwatches(cur);
  // 폰트·패턴 스와치도 최신 반영
  updateFontSwatches(localStorage.getItem("grateful-font") || "default");
  updatePatternSwatches(localStorage.getItem("grateful-pattern") || "none");
  // 항상 테마 탭으로 시작
  switchDecorTab("theme");
  // 이전 스마트 추천 결과·강조 초기화 (꾸미기 버튼으로 열었을 때)
  _smartRec = null;
  const res = document.getElementById("themeAiResult");
  if (res) { res.classList.remove("show"); }
  markRecommendedDecor(null);
}

function closeThemePicker() {
  const modal = document.getElementById("themePickerModal");
  if (modal) modal.style.display = "none";
}

function onThemeModalOverlayClick(e) {
  if (e.target.id === "themePickerModal") closeThemePicker();
}

function initTheme() {
  const pref = localStorage.getItem("grateful-theme") || "sepia";
  applyTheme(pref);
}

// ══════════════════════════════════════════
// 폰트 & 배경 패턴
// ══════════════════════════════════════════
const FONT_CLASSES = ["font-nanum-m","font-nanum-g","font-gowun-d","font-gowun-b","font-gaegu"];
const PATTERN_CLASSES = ["bg-floral","bg-stars","bg-dots","bg-grid","bg-wave"];

function applyFont(font) {
  const html = document.documentElement;
  html.classList.remove(...FONT_CLASSES);
  if (font && font !== "default") html.classList.add("font-" + font);
  updateFontSwatches(font || "default");
}

function applyPattern(pattern) {
  const html = document.documentElement;
  html.classList.remove(...PATTERN_CLASSES);
  if (pattern && pattern !== "none") html.classList.add("bg-" + pattern);
  updatePatternSwatches(pattern || "none");
}

function selectFont(font) {
  applyFont(font);
  localStorage.setItem("grateful-font", font);
  showToast(`✍️ 글꼴을 변경했어요`);
}

function selectPattern(pattern) {
  applyPattern(pattern);
  localStorage.setItem("grateful-pattern", pattern);
  const labels = { none:"기본", floral:"꽃잎", stars:"별빛", dots:"점선", grid:"격자", wave:"물결" };
  showToast(`🌸 ${labels[pattern]||pattern} 배경으로 꾸몄어요`);
}

function updateFontSwatches(font) {
  ["default","nanum-m","nanum-g","gowun-d","gowun-b","gaegu"].forEach(f => {
    const el = document.getElementById("fswatch-" + f);
    if (el) el.classList.toggle("active", f === font);
  });
}

function updatePatternSwatches(pattern) {
  ["none","floral","stars","dots","grid","wave"].forEach(p => {
    const el = document.getElementById("pswatch-" + p);
    if (el) el.classList.toggle("active", p === pattern);
  });
}

function initFontDecor() {
  const font    = localStorage.getItem("grateful-font")    || "default";
  const pattern = localStorage.getItem("grateful-pattern") || "none";
  applyFont(font);
  applyPattern(pattern);
}

// 탭 전환
function switchDecorTab(tab) {
  ["theme","font","bg"].forEach(t => {
    document.getElementById("dtab-" + t)?.classList.toggle("active", t === tab);
    document.getElementById("dpanel-" + t)?.classList.toggle("active", t === tab);
  });
  // 현재 선택 반영
  if (tab === "font") {
    updateFontSwatches(localStorage.getItem("grateful-font") || "default");
  } else if (tab === "bg") {
    updatePatternSwatches(localStorage.getItem("grateful-pattern") || "none");
  }
}

// ── 스마트 테마 추천 (로컬 분석 — 네트워크 요청 없음) ──
// 예전에는 api.anthropic.com을 키 없이 직접 호출해 항상 401/CORS 콘솔 오류를 냈다.
// 이제는 최근 기록·기분·시간대·작성 내용 키워드만으로 기기 안에서 추천한다.
const SMART_THEME_LABELS = {
  sepia:       "웜 세피아",
  "ios-white": "iOS 화이트",
  matcha:      "말차 그린",
  sunset:      "선셋 오렌지",
};
const SMART_FONT_LABELS = {
  default: "기본(노토세리프)", "nanum-m": "나눔명조", "nanum-g": "나눔고딕",
  "gowun-d": "고운돋움", "gowun-b": "고운바탕", gaegu: "개구체(손글씨)",
};
const SMART_PATTERN_LABELS = {
  none: "기본", floral: "꽃잎", stars: "별빛", dots: "점선", grid: "격자", wave: "물결",
};
// 테마별 어울리는 글꼴·배경 짝
const SMART_DECOR = {
  sepia:       { font: "default", pattern: "none" },
  "ios-white": { font: "gowun-d", pattern: "dots" },
  matcha:      { font: "gowun-d", pattern: "floral" },
  sunset:      { font: "gowun-b", pattern: "wave" },
};
// 작성 내용 키워드 → 테마 가중치 ('일' 한 글자는 다른 단어에 섞이기 쉬워 단어 조각으로 찾는다)
const SMART_KEYWORDS = [
  { label: "가족·함께한 순간", theme: "sunset", pts: 3, re: /(가족|아들|딸|엄마|아빠|부모|할머니|할아버지|형제|자매|친구|만남|함께|식사|저녁을 먹|밥|웃음)/ },
  { label: "자연·건강",       theme: "matcha", pts: 3, re: /(건강|산책|공원|햇살|꽃|나무|바람|하늘|날씨|자연|초록|맑|숲|바다)/ },
  { label: "일·시작·배움",    theme: "ios-white", pts: 3, re: /(출근|회사|업무|일을|일이|일도|일한|일했|납품|배달|운전|시작|목표|계획|정리|집중|성장|배움|공부|학교|시험)/ },
  { label: "쉼·마음의 평안",  theme: "sepia", pts: 3, re: /(감사|평안|편안|쉼|휴식|커피|차를|책|음악|기도|묵상|마음|조용|고요)/ },
];
let aiThemeLoading = false; // 중복 호출 방지
let _smartRec = null;       // 마지막 스마트 추천 결과

function getSmartThemeRecommendation(now) {
  const d = now || new Date();
  const hour = d.getHours();
  const history = getHistory();
  const recent = Object.keys(history)
    .filter(k => history[k] && Array.isArray(history[k].gratitude))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 14)
    .map(k => history[k]);
  const recent7 = recent.slice(0, 7);

  const scores = { sepia: 0, "ios-white": 0, matcha: 0, sunset: 0 };
  const why = { sepia: [], "ios-white": [], matcha: [], sunset: [] };
  const add = (theme, pts, line) => {
    scores[theme] += pts;
    if (line && !why[theme].includes(line)) why[theme].push(line);
  };

  // 1) 시간대
  const timeLabel = hour < 6 ? "새벽" : hour < 11 ? "아침" : hour < 14 ? "점심" : hour < 18 ? "오후" : hour < 22 ? "저녁" : "밤";
  let timeTheme;
  if (timeLabel === "밤" || timeLabel === "새벽") {
    timeTheme = "sepia";
    add("sepia", 4, `지금은 ${timeLabel}(${hour}시)이라 눈부심이 적고 포근한`);
    add("sunset", 1);
  } else if (timeLabel === "아침") {
    timeTheme = "ios-white";
    add("ios-white", 4, `지금은 ${timeLabel}(${hour}시)이라 하루를 깨우는 맑고 깨끗한`);
    add("matcha", 1);
  } else if (timeLabel === "점심" || timeLabel === "오후") {
    timeTheme = "matcha";
    add("matcha", 3, `지금은 ${timeLabel}(${hour}시)이라 싱그럽고 시원한`);
    add("ios-white", 2);
    add("sunset", 1);
  } else {
    timeTheme = "sunset";
    add("sunset", 4, `지금은 ${timeLabel}(${hour}시)이라 노을처럼 차분하고 따뜻한`);
    add("sepia", 2);
  }

  // 2) 최근 기분 (최근 7일)
  const moodCount = {};
  recent7.forEach(e => { if (e.mood) moodCount[e.mood] = (moodCount[e.mood] || 0) + 1; });
  const topMood = Object.entries(moodCount).sort((a, b) => b[1] - a[1])[0] || null;
  let moodLine = "";
  if (topMood) {
    const m = topMood[0];
    if (m === "피곤" || m === "힘듦") {
      add("sepia", 3, "요즘 피곤·힘듦이 많아 눈이 편한 색을 우선했어요");
      add("matcha", 1);
    } else if (m === "행복") {
      add("sunset", 2, "최근 '행복'한 날이 많아 마음까지 따뜻해지는 색을 담았어요");
      add("matcha", 1);
    } else if (m === "좋음") {
      add("sunset", 1);
      add("ios-white", 1);
    } else if (m === "평온") {
      add("matcha", 2, "최근 '평온'한 날이 많아 차분한 초록빛을 담았어요");
      add("sepia", 1);
    }
    moodLine = `최근 기분은 '${m}'인 날이 가장 많았어요.`;
  }

  // 3) 작성 내용 키워드 (최근 14일 감사 항목 + 메모)
  const text = recent.map(e => [...(e.gratitude || []), e.note || ""].join(" ")).join(" ").toLowerCase();
  const matchedLabels = [];
  SMART_KEYWORDS.forEach(rule => {
    if (rule.re.test(text)) {
      add(rule.theme, rule.pts, `기록에 담긴 ${rule.label} 이야기에 어울리는`);
      matchedLabels.push(rule.label);
    }
  });

  // 4) 연속 기록 — 꾸준히 쓰는 분께는 기분 좋은 노을빛 보너스
  const streak = calcStreak();
  if (streak >= 3) add("sunset", 1);

  // 최고점 테마 선택 (동점이면 시간대 테마 우선)
  const order = ["sepia", "ios-white", "matcha", "sunset"];
  let best = timeTheme;
  let bestScore = -1;
  order.forEach(t => {
    const s = scores[t] + (t === timeTheme ? 0.5 : 0);
    if (s > bestScore) { bestScore = s; best = t; }
  });

  const decor = SMART_DECOR[best];
  const label = SMART_THEME_LABELS[best] || best;

  // 추천 이유(2~3문장)
  const reasonParts = [];
  const first = why[best][0] || "지금 마음에 편안하게 머무는";
  reasonParts.push(`${first} ${label} 테마를 추천해요.`);
  if (moodLine) reasonParts.push(moodLine);
  const kw = matchedLabels.slice(0, 2).join(", ");
  if (kw) reasonParts.push(`요즘 기록에서 ${kw} 이야기가 보여서 더 잘 어울려요.`);
  if (!recent.length) reasonParts.push("아직 기록이 적어 시간대에 맞춘 기본 추천이에요. 기록을 쌓을수록 더 잘 맞는 테마를 골라드려요.");
  else if (streak >= 3) reasonParts.push(`${streak}일 연속으로 기록 중이에요 — 꾸준함에 어울리는 따뜻한 빛을 더했어요.`);

  return {
    theme: best,
    font: decor.font,
    pattern: decor.pattern,
    reason: reasonParts.join(" "),
    labels: { theme: label, font: SMART_FONT_LABELS[decor.font] || decor.font, pattern: SMART_PATTERN_LABELS[decor.pattern] || decor.pattern },
    mood: topMood ? topMood[0] : null,
    keywords: matchedLabels,
    timeLabel,
    scores,
  };
}

function markRecommendedDecor(rec) {
  ["sepia", "ios-white", "matcha", "sunset"].forEach(t => {
    const el = document.getElementById("swatch-" + t);
    if (el) el.classList.toggle("recommended", !!rec && rec.theme === t);
  });
  ["default", "nanum-m", "nanum-g", "gowun-d", "gowun-b", "gaegu"].forEach(f => {
    const el = document.getElementById("fswatch-" + f);
    if (el) el.classList.toggle("recommended", !!rec && rec.font === f);
  });
  ["none", "floral", "stars", "dots", "grid", "wave"].forEach(p => {
    const el = document.getElementById("pswatch-" + p);
    if (el) el.classList.toggle("recommended", !!rec && rec.pattern === p);
  });
}

function applySmartRecommendation() {
  if (!_smartRec) { showToast("먼저 ✨ 테마 추천을 받아보세요"); return; }
  const { theme, font, pattern } = _smartRec;
  localStorage.setItem("grateful-theme", theme);
  applyTheme(theme);
  localStorage.setItem("grateful-font", font);
  applyFont(font);
  localStorage.setItem("grateful-pattern", pattern);
  applyPattern(pattern);
  closeThemePicker();
  showToast(`✦ ${SMART_THEME_LABELS[theme] || theme} 테마로 꾸몄어요`);
}

function recommendTheme() {
  if (aiThemeLoading) return; // 중복 탭 방지
  aiThemeLoading = true;
  const btn = document.getElementById("themeAiRecommendBtn");
  if (btn) btn.classList.add("loading");

  try {
    // 꾸미기 모달 안에서 호출 — 닫혀 있으면 열고, 이미 열려 있으면 테마 탭으로 이동
    const modal = document.getElementById("themePickerModal");
    if (!modal || modal.style.display !== "flex") {
      showThemePicker();
    } else {
      switchDecorTab("theme");
    }

    const rec = getSmartThemeRecommendation(new Date());
    _smartRec = rec;

    // 추천 결과 표시
    const res = document.getElementById("themeAiResult");
    const txt = document.getElementById("themeAiResultText");
    if (res && txt) {
      txt.innerHTML = `${escHtml(rec.reason)}<br>
        <span style="font-size:11px;color:var(--ink-faint);margin-top:6px;display:block">
          ✦ 추천 테마: ${escHtml(rec.labels.theme)} &nbsp;·&nbsp; 폰트: ${escHtml(rec.labels.font)} &nbsp;·&nbsp; 배경: ${escHtml(rec.labels.pattern)}
        </span>`;
      res.classList.add("show");
    }
    // 추천 스와치 강조 (실제 적용은 사용자가 고를 때)
    updateThemeSwatches(localStorage.getItem("grateful-theme") || "sepia");
    updateFontSwatches(localStorage.getItem("grateful-font") || "default");
    updatePatternSwatches(localStorage.getItem("grateful-pattern") || "none");
    markRecommendedDecor(rec);
  } finally {
    aiThemeLoading = false;
    if (btn) btn.classList.remove("loading");
  }
}

// ══════════════════════════════════════════
// 닉네임 모달
// ══════════════════════════════════════════

// ══════════════════════════════════════════
// 프로필 (닉네임 변경)
// ══════════════════════════════════════════
function updateProfileBtn() {
  const nick = getNickname();
  const btn  = document.getElementById("profileBtn");
  const span = document.getElementById("profileInitial");
  if (!btn || !span) return;
  if (nick) {
    span.textContent = nick;
    btn.title = `${nick} · 탭하면 변경`;
  } else {
    span.textContent = "?";
    btn.title = "이름 설정";
  }
}

function openProfileModal() {
  const nick = getNickname();
  const titleEl = document.getElementById("nickModalTitle");
  const subEl   = document.getElementById("nickModalSub");
  const inputEl = document.getElementById("nicknameInput");

  if (nick) {
    if (titleEl) titleEl.textContent = "이름 변경";
    if (subEl)   subEl.textContent   = `현재 이름: ${nick}`;
    if (inputEl) { inputEl.value = nick; inputEl.select(); }
  } else {
    if (titleEl) titleEl.textContent = "Grateful에 오신 걸 환영해요";
    if (subEl)   subEl.innerHTML     = "앱에서 사용할 이름을 알려주세요.<br>나중에 설정에서 바꿀 수 있어요.";
    if (inputEl) inputEl.value = "";
  }
  document.getElementById("nicknameModal").style.display = "flex";
  setTimeout(() => inputEl && inputEl.focus(), 100);
}

function showNicknameModal() {
  document.getElementById("nicknameModal").style.display = "flex";
  setTimeout(() => document.getElementById("nicknameInput").focus(), 300);
}
function saveNickname() {
  const val = (document.getElementById("nicknameInput").value || "").trim();
  if (!val) { showToast("이름을 입력해주세요 😊"); return; }
  const prevNick = getNickname();
  setNicknameLS(val);
  document.getElementById("nicknameModal").style.display = "none";
  document.getElementById("nicknameInput").value = "";
  updateProfileBtn();
  // 이름 변경 vs 신규 가입 vs 동일 이름 구분 → 토스트 1번만
  if (prevNick && prevNick !== val) {
    feedAuthorFilter = "all";
    // 삭제 표식·기도 동기화 기록은 '이전 이름의 클라우드' 기준이므로 새 이름에서는 초기화
    localStorage.removeItem(DELETED_KEY);
    localStorage.removeItem(PRAYER_SEEN_KEY);
    showToast(`이름이 "${val}"(으)로 변경됐어요 ✦`);
  } else if (!prevNick) {
    showToast(`${val}님, 환영해요! 🌿`);
  }
  // userRef 갱신 후 클라우드 동기화
  updateUserRef(val);
  if (firebaseReady) {
    loadHistoryFromCloud().then(() => startUserHistoryListener());
    startPrayerListener(); // ← 기도노트 실시간 리스너도 새 닉네임 경로로 재시작
  }
  render();
}
// 엔터키로 닉네임 저장
document.getElementById("nicknameInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); saveNickname(); }
});

// 그룹 나가기 모달 — 바깥 클릭 시 닫기
document.getElementById("leaveGroupModal").addEventListener("click", function(e) {
  if (e.target === this) closeLeaveModal();
});

// ESC 키로 모달 닫기 + 수정 모드 취소
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeLeaveModal();
    closeReminderModal();
    closeThemePicker();
    closeSettingsModal();
    closeDeleteDayModal();
    closeShareModal();
    closePinSettingsModal();
    const _co = document.getElementById("challengeOverlay");
    if (_co) _co.remove();
    // 내 기록 수정 모드 취소
    if (histEditMode) cancelHistEdit();
  }
});


// 리마인더 모달 바깥 클릭 닫기
document.getElementById("reminderModal").addEventListener("click", function(e) {
  if (e.target === this) closeReminderModal();
});

// ══════════════════════════════════════════
// 토스트
// ══════════════════════════════════════════
let toastTimer = null;
let renderTimer = null; // render() 경쟁 조건 방지용 타이머

function showToast(msg, duration) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  if (msg.length > 20) t.classList.add("wrap");
  else t.classList.remove("wrap");
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), duration || 2800);
}

// ══════════════════════════════════════════
// 입력칸 자동 높이 확장 (v3.25.5)
// ══════════════════════════════════════════
// 감사 내용(.g-textarea)·메모(.note-textarea)·기도 내용(.prayer-textarea) 입력칸은
// rows 로 기본 높이가 고정돼 두 줄을 넘는 내용이 스크롤에 가려졌다.
// 내용 길이에 맞춰 높이를 다시 재어, 입력 중·저장 후 재렌더·기록 수정 열기·복원 어느 경우에도
// 전체 줄이 그대로 보이게 한다.
function autoResizeTextarea(el) {
  if (!el) return;
  try {
    el.style.height = "auto";
    const next = el.scrollHeight;
    if (next > 0) el.style.height = next + "px";
  } catch (_) {}
}

function autoResizeTextareas(root) {
  try {
    const scope = (root && typeof root.querySelectorAll === "function") ? root : document;
    scope.querySelectorAll("textarea.g-textarea, textarea.note-textarea, textarea.prayer-textarea")
      .forEach(autoResizeTextarea);
  } catch (_) {}
}

// ══════════════════════════════════════════
// ══════════════════════════════════════════
// Firebase 클라우드 동기화 시작 (firebaseReady=true 확인 후 호출)
function _startCloudSync() {
  const nick = getNickname();
  // feedRef 재확인
  if (!feedRef && db) feedRef = db.ref("grateful-feed");
  if (nick) {
    loadHistoryFromCloud().then(() => {
      startUserHistoryListener();
      startPrayerListener();
    });
  }
  // 오늘 공유 여부 복원
  sharedToday = getSharedKeys().includes(todayKey());
  startFeedListener();
  processSyncQueue(); // 오프라인 중 쌓인 항목 재시도
}

// 초기화
// ══════════════════════════════════════════
function init() {
  initPinLock(); // 잠금이 설정되어 있으면 잠금화면부터 표시
  // ── 버전 변경 시 구버전 SW 캐시 강제 제거 ──────────────
  const _storedVer = localStorage.getItem('grateful-app-ver');
  if (_storedVer !== APP_VERSION) {
    localStorage.setItem('grateful-app-ver', APP_VERSION);
    // 구버전 SW 캐시 전체 삭제 (백그라운드)
    if ('caches' in window) {
      caches.keys().then(keys =>
        Promise.all(keys.filter(k => k !== 'grateful-meta' && !k.includes(APP_VERSION)).map(k => caches.delete(k)))
      ).catch(() => {});
    }
  }
  // ────────────────────────────────────────────────────────
  initTheme();
  initFontDecor();
  firebaseReady = initFirebase();
  if (firebaseReady) {
    _startCloudSync();
  } else {
    // Firebase SDK가 아직 로드 중 → 최대 10초 대기 후 재시도
    let _retryCount = 0;
    const _retryInterval = setInterval(() => {
      _retryCount++;
      firebaseReady = initFirebase();
      if (firebaseReady) {
        clearInterval(_retryInterval);
        _startCloudSync();
        render(); // ✅ Firebase 연결 후 공유 버튼 상태 갱신
        updateShareBtn();
      }
      if (_retryCount >= 120) clearInterval(_retryInterval); // 60초 후 포기 (느린 네트워크에서 SDK가 늦게 도착할 수 있음)
    }, 500);
  }

  const today = todayKey();
  document.getElementById("headerDate").textContent = formatDate(today);
  const vBadge = document.getElementById("headerVersion");
  if (vBadge) vBadge.textContent = `v${APP_VERSION}`;

  if (!getNickname()) showNicknameModal();

  restoreTodayState();
  histSelectedDate = today;
  histCalYear  = new Date().getFullYear();
  histCalMonth = new Date().getMonth();

  // 데이터 가져오기 파일 선택 이벤트
  const importInput = document.getElementById("importFileInput");
  if (importInput) importInput.addEventListener("change", importData);

  // v3.25.5: 모든 텍스트 입력칸은 입력할 때마다 높이를 다시 잰다 (오늘·기록 수정·기도 입력 공통)
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t && t.tagName === "TEXTAREA") autoResizeTextarea(t);
  });
  // 화면 폭이 바뀌면(회전·창 크기) 줄바꿈이 달라지므로 다시 잰다
  window.addEventListener("resize", () => autoResizeTextareas());
  // 웹폰트가 늦게 도착해 줄 높이가 바뀌면 저장된 긴 내용도 다시 맞춘다
  try {
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
      document.fonts.ready.then(() => autoResizeTextareas()).catch(() => {});
    }
  } catch (_) {}

  updateStreak();
  ensureChallengeStarted(); // ← 챌린지 자동 시작 (7일부터)
  syncChallengeWithHistory(); // ← 기존 기록으로 챌린지 상태 동기화
  render();

  // PWA 설치 (Manifest 주입 + 설치 배너)
  initPwa();

  // 서비스 워커 초기화 (Web Push + 백그라운드 알림)
  initServiceWorker();

  // 매일 리마인더 스케줄 (SW 없을 때 폴백)
  scheduleReminder();
}

// 저장본 감사 항목 → 작성 화면 입력칸 배열 (빈 항목 제거, 끝에 빈 입력칸 1개, 최대 5칸)
function buildTodayGratitude(arr) {
  const items = (Array.isArray(arr) ? arr : [])
    .map(g => (g == null ? "" : String(g)).trim())
    .filter(Boolean);
  if (items.length === 0) return [""];
  if (items.length >= 5) return items.slice(0, 5);
  return [...items, ""];
}

// 기록 하나를 비교용 스냅샷(빈 항목 제거·정렬된 태그)으로 변환
const emptyTodaySnapshot = () => ({ gratitude: [], mood: null, note: "", tags: [] });
function snapshotEntry(e) {
  if (!e) return emptyTodaySnapshot();
  return {
    gratitude: (Array.isArray(e.gratitude) ? e.gratitude : []).map(g => (g == null ? "" : String(g)).trim()).filter(Boolean),
    mood: e.mood ?? null,
    note: (e.note || "").trim(),
    tags: [...normalizeTags(e.tags)].sort(),
  };
}
// 마지막으로 화면에 반영(또는 저장)된 오늘 기록 스냅샷 — 초안이 어느 필드를 고쳤는지 판단하는 기준
let _todayBase = null;
const todayStateSnapshot = () => snapshotEntry({ gratitude: state.gratitude, mood: state.mood, note: state.note, tags: state.tags });
function hasUnsavedDraft() {
  return !saved && !!(state.gratitude.some(g => (g || "").trim()) || (state.note || "").trim() || state.mood || (state.tags && state.tags.length));
}

// 오늘 날짜의 저장된 기록을 화면 상태(state)로 복원 (없으면 빈 상태)
function restoreTodayState() {
  const raw = getHistory()[todayKey()];
  if (raw) {
    state = {
      gratitude: buildTodayGratitude(raw.gratitude),
      mood: raw.mood ?? null,
      note: raw.note ?? "",
      tags: normalizeTags(raw.tags),
    };
    _todayBase = snapshotEntry(raw);
    saved = true;
  } else {
    state = { gratitude: [""], mood: null, note: "", tags: [] };
    _todayBase = null;
    saved = false;
  }
}

// 기록 탭에서 오늘 기록을 고친 뒤 작성 탭 상태 반영:
// 미저장 초안이 있으면 덮어쓰지 않고, 초안이 손대지 않은 필드만 기록 쪽 값으로 맞춘다 (초안 유실 방지)
function applyHistoryEditToTodayState() {
  if (!hasUnsavedDraft()) { restoreTodayState(); return; }
  const raw = getHistory()[todayKey()];
  if (!raw) return;
  const next = snapshotEntry(raw);
  const base = _todayBase || emptyTodaySnapshot();
  const cur = todayStateSnapshot();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (same(cur.note, base.note) && !same(cur.note, next.note)) state.note = next.note;
  if (same(cur.mood, base.mood) && !same(cur.mood, next.mood)) state.mood = next.mood;
  if (same(cur.tags, base.tags) && !same(cur.tags, next.tags)) state.tags = [...next.tags];
  if (same(cur.gratitude, base.gratitude) && !same(cur.gratitude, next.gratitude)) {
    state.gratitude = buildTodayGratitude(next.gratitude);
  }
  _todayBase = next;
  // 초안이 실제로는 아무것도 바꾸지 않았고 기록과 같아졌다면 저장된 상태로 본다
  if (same(todayStateSnapshot(), next)) saved = true;
}

// 앱을 켜 둔 채 자정이 지나면 어제 내용·날짜가 그대로 남던 문제 — 포그라운드 복귀 시 날짜 갱신
let _appDay = todayKey();
function refreshIfDayChanged() {
  const t = todayKey();
  if (t === _appDay) return;
  const prevDay = _appDay;
  _appDay = t;
  _streakCache = null;
  // 해가 바뀌면 연간 리와인드 기준 연도도 새 해로 갱신
  // (새 해 기록이 없으면 renderRewind가 기록이 있는 가장 최근 연도로 보여 준다)
  if (prevDay.slice(0, 4) !== t.slice(0, 4)) rewindYear = new Date().getFullYear();
  // 아직 저장하지 않은 작성 중 내용이 있으면 유지(새 날짜로 저장됨), 아니면 오늘 기록으로 교체
  const hasDraft = !saved && (state.gratitude.some(Boolean) || state.note || state.mood);
  if (!hasDraft) restoreTodayState(); else _todayBase = snapshotEntry(getHistory()[t]);
  sharedToday = getSharedKeys().includes(t);
  todayHints = HINT_POOL[new Date().getDay() % HINT_POOL.length];
  histEditMode = false;
  histSelectedDate = t;
  histCalYear  = new Date().getFullYear();
  histCalMonth = new Date().getMonth();
  const hd = document.getElementById("headerDate");
  if (hd) hd.textContent = formatDate(t);
  updateStreak();
  syncChallengeWithHistory();
  render();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshIfDayChanged(); });
window.addEventListener("pageshow", refreshIfDayChanged);

function updateStreak() {
  document.getElementById("streakBadge").textContent = `🔥 ${calcStreak()}일 연속`;
}

// ══════════════════════════════════════════
// 뷰 전환
// ══════════════════════════════════════════
function setView(v) {
  // 다른 탭으로 이동할 때 수정 모드 초기화
  if (v !== "history") histEditMode = false;
  // 피드 탭 진입 시 feedRef 재확인
  if (v === "feed" && firebaseReady && db && !feedLoading && feedEntries.length === 0) {
    startFeedListener();
  }
  currentView = v;
  document.querySelectorAll(".tab-btn").forEach((b, i) => {
    b.classList.toggle("active",
      (i===0 && v==="write") || (i===1 && v==="history") ||
      (i===2 && v==="prayer") || (i===3 && v==="feed")
    );
  });
  render();
}

function render() {
  const el = document.getElementById("mainContent");
  // CSS class 방식 전환 (JS 인라인 transition 제거 → 더 빠른 GPU 처리)
  el.classList.add("view-exit");
  el.classList.remove("view-enter");

  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
      if (currentView === "write")          el.innerHTML = renderWrite();
      else if (currentView === "history")   el.innerHTML = renderHistory();
      else if (currentView === "prayer")    el.innerHTML = renderPrayer();
      else if (currentView === "feed")      el.innerHTML = renderFeed();
      // 공통 하단 버전 푸터
      // innerHTML += 금지: 전체 DOM 재파싱으로 shareMainBtn 등 이벤트/노드가 깨짐
      const _footer = document.createElement("div");
      _footer.className = "app-footer";
      _footer.innerHTML = `Grateful <span>v${APP_VERSION}</span> · ${APP_BUILD}<br>Made with 🌿 for a more thankful day`;
      el.appendChild(_footer);
      attachListeners();
      autoResizeTextareas(el); // v3.25.5: 저장된 긴 감사 내용·메모가 처음부터 전부 보이게
      updateSwipeHints();
      if (currentView === 'write') updateShareBtn();
      if (currentView === 'history') drawMoodChart();
      renderNotifBtn();
  updateProfileBtn();
      // exit class 제거 후 enter → requestAnimationFrame으로 repaint 보장
      el.classList.remove("view-exit");
      requestAnimationFrame(() => {
        autoResizeTextareas(el);
        el.classList.add("view-enter");
      });
    }, 40);
}

// ══════════════════════════════════════════
// 스와이프 탭 전환
// ══════════════════════════════════════════
const VIEWS = ["write", "history", "prayer", "feed"];

function updateSwipeHints() {
  const idx = VIEWS.indexOf(currentView);
  const hintL = document.getElementById("swipeLeft");
  const hintR = document.getElementById("swipeRight");
  if (hintL) hintL.style.display = idx > 0 ? "block" : "none";
  if (hintR) hintR.style.display = idx < VIEWS.length - 1 ? "block" : "none";
}

(function initSwipe() {
  let startX = 0, startY = 0, startTime = 0;
  let tracking = false; // 스와이프 추적 중 여부
  let hintTimer = null;

  function showHint(dir) {
    const id = dir === "left" ? "swipeLeft" : "swipeRight";
    const el = document.getElementById(id);
    if (!el || el.style.display === "none") return;
    el.classList.add("show");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove("show"), 600);
  }

  document.addEventListener("touchstart", e => {
    // 모달이 열려있으면 스와이프 무시
    const modals = ["nicknameModal","leaveGroupModal","reminderModal","themePickerModal","shareOptionModal","pinSettingsModal","pinLockScreen","settingsModal","deleteDayModal"];
    if (modals.some(id => {
      const el = document.getElementById(id);
      return el && el.style.display !== "none";
    })) { tracking = false; return; }

    // 챌린지 전체화면이 열려 있으면 탭 전환 금지
    if (document.getElementById("challengeOverlay")) { tracking = false; return; }

    // SELECT는 완전 차단 (드롭다운 오작동 방지)
    if (e.target.tagName === "SELECT") { tracking = false; return; }

    // INPUT, TEXTAREA도 터치 시작 좌표는 기록 (수평 스와이프면 탭 전환)
    startX    = e.touches[0].clientX;
    startY    = e.touches[0].clientY;
    startTime = Date.now();
    tracking  = true;
  }, { passive: true });

  document.addEventListener("touchmove", e => {
    if (!tracking) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    // 수직 스크롤이 더 크면 스와이프 추적 중단
    if (Math.abs(dy) > Math.abs(dx) * 1.5) { tracking = false; return; }
    // 힌트 표시 (15px부터)
    if (Math.abs(dx) > 15) showHint(dx < 0 ? "right" : "left");
  }, { passive: true });

  document.addEventListener("touchend", e => {
    if (!tracking) return;
    tracking = false;

    const dx  = e.changedTouches[0].clientX - startX;
    const dy  = e.changedTouches[0].clientY - startY;
    const dt  = Date.now() - startTime;
    const tag = e.target.tagName;

    const fast = dt < 600;           // 600ms 이내 → 빠른 스와이프
    const far  = Math.abs(dx) > 40;  // 40px 이상 → 충분히 먼 스와이프

    // 수직 이동이 수평보다 1.5배 이상 크면 스크롤로 판단, 무시
    if (Math.abs(dy) > Math.abs(dx) * 1.5) return;
    if (!fast && !far) return;
    if (Math.abs(dx) < 25) return; // 절대 최소 25px

    // INPUT/TEXTAREA 위에서는 수평 이동이 확실할 때만 (50px 이상) 탭 전환
    // → 커서 이동과 스와이프 혼동 방지
    if ((tag === "INPUT" || tag === "TEXTAREA") && Math.abs(dx) < 50) return;

    const idx = VIEWS.indexOf(currentView);
    if (dx < 0 && idx < VIEWS.length - 1) {
      setView(VIEWS[idx + 1]); // 왼쪽 스와이프 → 다음 탭
    } else if (dx > 0 && idx > 0) {
      setView(VIEWS[idx - 1]); // 오른쪽 스와이프 → 이전 탭
    }
  }, { passive: true });

  // 터치 취소 시 추적 초기화
  document.addEventListener("touchcancel", () => { tracking = false; }, { passive: true });
})();

// ══════════════════════════════════════════
// 오늘 쓰기
// ══════════════════════════════════════════
function renderWrite() {
  const filled = state.gratitude.filter(Boolean).length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "오늘 하루도 따뜻하게 시작해요 ☀️"
                 : hour < 18 ? "오늘 하루 어땠나요? 🌿"
                 : "오늘 하루 수고 많았어요 🌙";

  const moodBtns = MOODS.map(m =>
    `<button class="mood-btn ${state.mood===m.label?"selected":""}" onclick="selectMood('${m.label}')">
      <span class="mood-emoji">${m.emoji}</span>
      <span class="mood-label">${m.label}</span>
    </button>`
  ).join("");

  // 동적 감사 항목 (1개 시작, +추가 버튼으로 최대 5개)
  const gItems = state.gratitude.map((val, i) => {
    const hint = todayHints[i] || PROMPTS[i % PROMPTS.length];
    return `<div class="g-item" id="gitem${i}" style="animation:fadeSlideIn 0.3s ease ${i*0.06}s both">
      <div class="g-num ${val?"filled":""}" id="gnum${i}">${i+1}</div>
      <textarea class="g-textarea" id="gtext${i}" rows="2" placeholder="${hint}">${escHtml(val)}</textarea>
    </div>`;
  }).join("");

  const canAdd = state.gratitude.length < 5;
  const addBtn = canAdd
    ? `<button class="add-item-btn" onclick="addGratitudeItem()">＋ 하나 더 추가하기</button>`
    : "";

  const totalSlots = state.gratitude.length;
  const dots = Array.from({length: totalSlots}, (_,i) =>
    `<div class="dot ${i<filled?"filled":""}"></div>`).join("");

  const tagChips = TAGS.map(t =>
    `<button class="tag-chip ${state.tags.includes(t.key)?"selected":""}" onclick="toggleTag('${t.key}')">
      <span>${t.emoji}</span><span>${t.label}</span>
    </button>`
  ).join("");

  return `
    <div style="text-align:center;font-size:12.5px;color:var(--brown-faint);margin:2px 0 14px;font-style:italic;letter-spacing:0.3px;animation:fadeSlideIn 0.4s ease">${greeting}</div>
    ${renderThrowback()}
    <div class="card">
      <div class="card-label">오늘 기분은?</div>
      <div class="mood-row">${moodBtns}</div>
    </div>
    <div class="card">
      <div class="card-label">오늘 감사한 것 <span style="color:var(--brown-faint);font-weight:400">(최대 5가지)</span></div>
      ${gItems}
      ${addBtn}
      <div class="dots" style="margin-top:16px">${dots}</div>
    </div>
    <div class="card">
      <div class="card-label">무엇에 대한 감사인가요? <span class="card-label-opt">(선택, 복수 가능)</span></div>
      <div class="tag-row">${tagChips}</div>
    </div>
    <div class="card">
      <div class="card-label">한 줄 메모 <span class="card-label-opt">(선택)</span></div>
      <textarea class="note-textarea" id="noteText" rows="2" placeholder="오늘 하루를 한 줄로...">${escHtml(state.note)}</textarea>
    </div>
    <div class="bottom-action-bar">
      <div class="bottom-action-wrap">
        <button class="action-main-btn" id="actionMainBtn" onclick="onActionBtnClick()">
          저장하기
        </button>
      </div>
    </div>
  `;
}

function toggleTag(key) {
  const i = state.tags.indexOf(key);
  if (i >= 0) state.tags.splice(i, 1); else state.tags.push(key);
  saved = false;
  document.querySelectorAll(".tag-chip").forEach(btn => {
    const label = btn.querySelector("span:last-child")?.textContent;
    const tag = TAGS.find(t => t.label === label);
    if (tag) btn.classList.toggle("selected", state.tags.includes(tag.key));
  });
  updateActionBtn();
}

// ══════════════════════════════════════════
// 내 기록 — 캘린더 + 일별/주별 뷰
// ══════════════════════════════════════════
function renderHistory() {
  const h       = getHistory();
  const today   = todayKey();
  const selDate = histSelectedDate || today;

  // ── 통계 ──
  const allDays = Object.keys(h).sort().reverse();
  const days    = allDays.filter(d => h[d] && Array.isArray(h[d].gratitude) && h[d].gratitude.some(Boolean));
  const total   = days.length;
  const streak  = calcStreak();
  const moodCounts = {};
  allDays.forEach(d => { if (h[d]?.mood) moodCounts[h[d].mood] = (moodCounts[h[d].mood]||0)+1; });
  const topMood = Object.entries(moodCounts).sort((a,b)=>b[1]-a[1])[0];
  const topMoodEmoji = topMood ? (MOODS.find(m=>m.label===topMood[0])?.emoji||"—") : "—";

  // 태그별 분포 (가장 많이 쓴 태그순)
  const tagCounts = {};
  allDays.forEach(d => normalizeTags(h[d]?.tags).forEach(k => { tagCounts[k] = (tagCounts[k]||0)+1; }));
  const tagStatsEntries = Object.entries(tagCounts).sort((a,b)=>b[1]-a[1]);
  const tagStatsHtml = tagStatsEntries.length ? `
    <div class="card tag-stats-card">
      <div class="card-label">무엇에 감사했나요?</div>
      <div class="tag-stats-row">
        ${tagStatsEntries.map(([key, cnt]) => {
          const t = TAGS.find(tg => tg.key === key);
          return t ? `<div class="tag-stat-item"><span class="tag-stat-emoji">${t.emoji}</span><span class="tag-stat-label">${t.label}</span><span class="tag-stat-count">${cnt}</span></div>` : "";
        }).join("")}
      </div>
    </div>` : "";

  // ── 데이터 이전 배너 (기록이 없을 때만 표시) ──
  const transferBanner = days.length === 0 ? `
    <div class="data-transfer-banner">
      <div class="data-transfer-title">📦 기존 기록을 가져오려면?</div>
      <div class="data-transfer-desc">
        브라우저/기기가 바뀌면 기록이 보이지 않아요.<br>
        이전 환경에서 <b>내보내기</b>로 저장 후,<br>여기서 <b>가져오기</b>로 불러오세요.
      </div>
      <div class="data-transfer-btns">
        <button class="data-export-btn" onclick="exportData()">⬇ 내보내기</button>
        <button class="data-import-btn" onclick="document.getElementById('importFileInput').click()">⬆ 가져오기</button>
      </div>
    </div>` : `
    <div style="display:flex;justify-content:flex-end;margin-bottom:8px;gap:6px">
      <button onclick="exportData()" style="background:transparent;border:1.5px solid var(--border);border-radius:10px;padding:5px 12px;font-size:11px;color:var(--brown-light);font-family:inherit;cursor:pointer;">⬇ 내보내기</button>
      <button onclick="document.getElementById('importFileInput').click()" style="background:transparent;border:1.5px solid var(--border);border-radius:10px;padding:5px 12px;font-size:11px;color:var(--brown-light);font-family:inherit;cursor:pointer;">⬆ 가져오기</button>
    </div>`;

  const statsHtml = `
    <div class="stats-row">
      <div class="stat-card"><div class="stat-num">${total}</div><div class="stat-label">총 기록일</div></div>
      <div class="stat-card"><div class="stat-num">${streak}</div><div class="stat-label">연속일</div></div>
      <div class="stat-card"><div class="stat-num">${topMoodEmoji}</div><div class="stat-label">자주 느끼는 기분</div></div>
    </div>`;

  // ── 검색 ──
  const searchHtml = `
    <div class="hist-search-box">
      <span class="hist-search-icon">🔍</span>
      <input type="text" id="histSearchInput" class="hist-search-input"
        placeholder="감사 기록 검색..." value="${escHtml(histSearchQuery)}"
        oninput="onHistSearchInput(this.value)">
      ${histSearchQuery ? `<button class="hist-search-clear" onclick="clearHistSearch()">✕</button>` : ""}
    </div>
    <div id="histSearchResults">${histSearchQuery.trim() ? renderHistSearchResults() : ""}</div>`;

  // ── 월 캘린더 (월 이동 가능) ──
  const year  = histCalYear;
  const month = histCalMonth;
  const firstDay    = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let calCells = "";
  DAY_LABELS.forEach(l => { calCells += `<div class="cal-day-label">${l}</div>`; });
  for (let i = 0; i < firstDay; i++) calCells += `<div class="cal-dot empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const k        = `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    const hasEntry = !!(h[k] && Array.isArray(h[k].gratitude) && h[k].gratitude.some(Boolean));
    const isToday  = k === today;
    const isSel    = k === selDate;
    calCells += `<div class="cal-dot ${hasEntry?"has-entry":""} ${isToday?"today":""} ${isSel?"selected":""}"
      onclick="selectHistDay('${k}')">${d}</div>`;
  }

  const calHtml = `
    <div class="card">
      <div class="cal-nav">
        <button class="cal-nav-btn" onclick="moveCalMonth(-1)">‹</button>
        <div class="card-label">${year}년 ${month+1}월</div>
        <button class="cal-nav-btn" onclick="moveCalMonth(1)">›</button>
      </div>
      <div class="cal-grid">${calCells}</div>
    </div>
    <div class="card">
      <div class="card-label">${month+1}월 감정 흐름</div>
      <canvas id="moodChartCanvas" class="mood-chart-canvas"></canvas>
    </div>`;

  // ── 모드 토글 ──
  const modeToggle = `
    <div class="hist-mode-row" id="histContent">
      <button class="hist-mode-btn ${histMode==="day"?"active":""}" onclick="setHistMode('day')">일별 보기</button>
      <button class="hist-mode-btn ${histMode==="week"?"active":""}" onclick="setHistMode('week')">주별 보기</button>
    </div>`;

  // ── 콘텐츠 ──
  const contentHtml = histMode === "day" ? renderDayDetail(h, selDate) : renderWeekView(h, selDate);

  return transferBanner + statsHtml + tagStatsHtml + searchHtml + renderRewind(h) + calHtml + modeToggle + contentHtml + `
    <div class="card" style="margin-top:14px">
      <div class="card-label" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center">
        <span>📅 챌린지 현황</span>
        <button onclick="setView('prayer')" style="font-size:11px;color:var(--terra);background:none;border:none;cursor:pointer;font-family:inherit;">🙏 기도노트 →</button>
      </div>
      ${renderChallengeCompact()}
    </div>
    <div style="margin-top:10px;text-align:center">
      <button onclick="hardResetSW()" style="background:none;border:none;font-size:11px;color:var(--ink-faint);cursor:pointer;font-family:inherit;text-decoration:underline;padding:8px 0;">⚙ 앱 업데이트 / 캐시 초기화</button>
    </div>`;
}

// ── 기록 검색 ──
function onHistSearchInput(v) {
  histSearchQuery = v;
  const box = document.getElementById("histSearchResults");
  if (box) box.innerHTML = histSearchQuery.trim() ? renderHistSearchResults() : "";
  // 검색어 유무에 따라 지우기 버튼(✕) 표시만 갱신 (전체 재렌더 방지)
  const wrap = document.querySelector(".hist-search-box");
  if (wrap) {
    let clearBtn = wrap.querySelector(".hist-search-clear");
    if (histSearchQuery && !clearBtn) {
      clearBtn = document.createElement("button");
      clearBtn.className = "hist-search-clear";
      clearBtn.textContent = "✕";
      clearBtn.onclick = clearHistSearch;
      wrap.appendChild(clearBtn);
    } else if (!histSearchQuery && clearBtn) {
      clearBtn.remove();
    }
  }
}

function clearHistSearch() {
  histSearchQuery = "";
  render();
}

function renderHistSearchResults() {
  const q = histSearchQuery.trim().toLowerCase();
  if (!q) return "";
  const h = getHistory();
  const matches = Object.keys(h)
    .filter(k => {
      const e = h[k];
      if (!e || !Array.isArray(e.gratitude)) return false;
      const inGratitude = e.gratitude.some(g => g && g.toLowerCase().includes(q));
      const inNote = e.note && e.note.toLowerCase().includes(q);
      return inGratitude || inNote;
    })
    .sort((a, b) => b.localeCompare(a));

  if (matches.length === 0) {
    return `<div class="hist-search-empty">"${escHtml(histSearchQuery)}"에 대한 검색 결과가 없어요.</div>`;
  }

  const rows = matches.map(k => {
    const e = h[k];
    const moodEmoji = e.mood ? (MOODS.find(m => m.label === e.mood)?.emoji || "") : "";
    const items = e.gratitude.filter(Boolean).map(g =>
      `<div class="h-g-item"><span class="h-bullet">✦</span><span class="h-text">${escHtml(g)}</span></div>`
    ).join("");
    const noteRow = e.note ? `<div class="h-note">"${escHtml(e.note)}"</div>` : "";
    return `<div class="card hist-search-card" data-date="${escHtml(k)}" onclick="jumpToDate(this.dataset.date)">
      <div class="day-detail-header">
        <div class="day-detail-date">${formatDate(k)}</div>
        <span class="day-detail-mood">${moodEmoji}</span>
      </div>
      ${items}${noteRow}
    </div>`;
  }).join("");

  return `<div class="hist-search-count">${matches.length}건 찾음</div>${rows}`;
}

function jumpToDate(dateKey) {
  histSearchQuery = "";
  histMode = "day";
  selectHistDay(dateKey);
}

// ── 월간 감정 흐름 차트 ──
const MOOD_SCORE = { "행복": 5, "좋음": 4, "평온": 3, "피곤": 2, "힘듦": 1 };

function drawMoodChart() {
  const canvas = document.getElementById("moodChartCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const h = getHistory();
  const year = histCalYear, month = histCalMonth;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth || canvas.parentElement.clientWidth || 300;
  const cssH = 84;
  canvas.width  = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  canvas.style.height = cssH + "px";
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  const styles = getComputedStyle(document.documentElement);
  const terra  = (styles.getPropertyValue("--terra") || "#c17a52").trim();
  const border = (styles.getPropertyValue("--border") || "#e4d4c0").trim();

  const barW = cssW / daysInMonth;
  const baseline = cssH - 12;
  const barMaxH  = cssH - 20;

  for (let d = 1; d <= daysInMonth; d++) {
    const k = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const entry = h[k];
    const score = (entry && entry.mood) ? (MOOD_SCORE[entry.mood] || 0) : 0;
    const x = (d - 1) * barW + barW * 0.18;
    const w = Math.max(1.5, barW * 0.64);
    if (score > 0) {
      const bh = (score / 5) * barMaxH;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = terra;
      const r = Math.min(2.5, w / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, baseline - bh);
      ctx.arcTo(x + w, baseline - bh, x + w, baseline, r);
      ctx.arcTo(x + w, baseline, x, baseline, r);
      ctx.arcTo(x, baseline, x, baseline - bh, r);
      ctx.arcTo(x, baseline - bh, x + w, baseline - bh, r);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = border;
      ctx.beginPath();
      ctx.arc(x + w / 2, baseline - 1.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ── 일별 상세 ──
function renderDayDetail(h, dateKey) {
  const e = h[dateKey];
  const hasEntry = e && Array.isArray(e.gratitude) && e.gratitude.some(Boolean);

  if (!hasEntry) {
    const isToday = dateKey === todayKey();
    return `
      <div class="card">
        <div class="day-detail-header">
          <div class="day-detail-date">${formatDate(dateKey)}</div>
        </div>
        <div class="day-empty">
          ${isToday ? "오늘 아직 기록이 없어요.<br>감사한 것을 적어보세요 ✦" : "이날은 기록이 없어요."}
        </div>
      </div>`;
  }

  const moodEmoji = e.mood ? (MOODS.find(m=>m.label===e.mood)?.emoji||"") : "";

  // ── 수정 모드 ──
  if (histEditMode && histSelectedDate === dateKey) {
    const moodBtns = MOODS.map(m =>
      `<button class="mood-btn ${e.mood === m.label ? "selected" : ""}" style="flex:1;padding:7px 2px"
        data-date="${escHtml(dateKey)}" data-mood="${escHtml(m.label)}"
        onclick="histEditMood(this.dataset.date, this.dataset.mood)">
        <span class="mood-emoji" style="font-size:18px">${m.emoji}</span>
        <span class="mood-label" style="font-size:9px">${m.label}</span>
      </button>`
    ).join("");
    const gTas = e.gratitude.filter(Boolean).map((g, i) =>
      `<div class="g-item">
        <div class="g-num filled">${i+1}</div>
        <textarea class="g-textarea hist-edit-ta" id="hedit_g${i}" rows="2">${escHtml(g)}</textarea>
      </div>`
    ).join("");
    const noteTa = `<textarea class="note-textarea" id="hedit_note" rows="2" placeholder="한 줄 메모...">${escHtml(e.note||"")}</textarea>`;
    const editTagChips = TAGS.map(t =>
      `<button class="tag-chip ${histEditTags.includes(t.key)?"selected":""}" onclick="toggleHistEditTag('${t.key}')">
        <span>${t.emoji}</span><span>${t.label}</span>
      </button>`
    ).join("");
    return `
      <div class="card" style="border-color:var(--terra)">
        <div class="day-detail-header">
          <div class="day-detail-date">${formatDate(dateKey)}</div>
          <button class="edit-btn" onclick="cancelHistEdit()">✕ 취소</button>
        </div>
        <div style="margin-bottom:8px">
          <div class="card-label" style="margin-bottom:8px">기분</div>
          <div style="display:flex;gap:6px">${moodBtns}</div>
        </div>
        <div class="card-label" style="margin:14px 0 0">감사한 것</div>
        ${gTas}
        <div class="card-label" style="margin:14px 0 8px">태그</div>
        <div class="tag-row hist-edit-tags">${editTagChips}</div>
        <div class="card-label" style="margin:14px 0 4px">메모</div>
        ${noteTa}
        <button class="edit-save-btn" data-date="${escHtml(dateKey)}" onclick="saveHistEdit(this.dataset.date)">✓ 수정 저장</button>
      </div>`;
  }

  // ── 읽기 모드 ──
  const gRows = e.gratitude.filter(Boolean).map(g =>
    `<div class="h-g-item"><span class="h-bullet">✦</span><span class="h-text">${escHtml(g)}</span></div>`
  ).join("");
  const noteRow = e.note ? `<div class="h-note">"${escHtml(e.note)}"</div>` : "";
  const dayTags = normalizeTags(e.tags);
  const tagBadges = dayTags.length ? `<div class="tag-badge-row">${dayTags.map(k => {
    const t = TAGS.find(tg => tg.key === k);
    return t ? `<span class="tag-badge">${t.emoji} ${t.label}</span>` : "";
  }).join("")}</div>` : "";

  return `
    <div class="card">
      <div class="day-detail-header">
        <div class="day-detail-date">${formatDate(dateKey)}</div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="day-detail-mood">${moodEmoji}</span>
          <button class="edit-btn" data-date="${escHtml(dateKey)}" onclick="shareGratitudeCard(this.dataset.date)" title="카드로 공유">🖼</button>
          <button class="edit-btn" data-date="${escHtml(dateKey)}" onclick="startHistEdit(this.dataset.date)">✏️ 수정</button>
          <button class="edit-btn edit-btn-danger" id="histDeleteBtn" data-date="${escHtml(dateKey)}" onclick="askDeleteHistDay(this.dataset.date)" title="이 날 기록 삭제">🗑 삭제</button>
        </div>
      </div>
      ${gRows}${noteRow}${tagBadges}
    </div>`;
}

let histEditTags = [];
function startHistEdit(dateKey) {
  histEditMode = true;
  histSelectedDate = dateKey;
  const h = getHistory();
  histEditTags = normalizeTags(h[dateKey] && h[dateKey].tags);
  render();
}
function cancelHistEdit() {
  histEditMode = false;
  render();
}
function toggleHistEditTag(key) {
  const i = histEditTags.indexOf(key);
  if (i >= 0) histEditTags.splice(i, 1); else histEditTags.push(key);
  document.querySelectorAll(".hist-edit-tags .tag-chip").forEach(btn => {
    const label = btn.querySelector("span:last-child")?.textContent;
    const tag = TAGS.find(t => t.label === label);
    if (tag) btn.classList.toggle("selected", histEditTags.includes(tag.key));
  });
}
function histEditMood(dateKey, moodLabel) {
  const h = getHistory();
  if (!h[dateKey]) return;
  h[dateKey].mood = h[dateKey].mood === moodLabel ? null : moodLabel;
  h[dateKey].updatedAt = Date.now(); // ✅ 수정: updatedAt 갱신
  saveHistory(h);
  syncDayToCloud(dateKey, h[dateKey]); // ✅ 수정: 클라우드 동기화
  // ✦ 그룹에 공유한 날이면 피드 글의 기분도 함께 수정
  diaryToastWithFeed("기분을 바꿨어요 ✦", syncFeedFromDiary(dateKey, h[dateKey], { moodOnly: true }));
  if (dateKey === todayKey()) applyHistoryEditToTodayState(); // 작성 탭이 예전 값으로 덮어쓰지 않게(미저장 초안은 보존)
  // 버튼 UI만 갱신
  document.querySelectorAll(".mood-btn").forEach(btn => {
    btn.classList.toggle("selected", btn.querySelector(".mood-label")?.textContent === h[dateKey].mood);
  });
}
function saveHistEdit(dateKey) {
  const h = getHistory();
  if (!h[dateKey]) return;
  // 감사 항목
  const newG = [];
  document.querySelectorAll(".hist-edit-ta").forEach(ta => { if(ta.value.trim()) newG.push(ta.value.trim()); });
  if (newG.length === 0) { showToast("감사 항목을 하나 이상 입력해주세요 ✦"); return; }
  const noteEl = document.getElementById("hedit_note");
  h[dateKey].gratitude = newG;
  h[dateKey].note = noteEl ? noteEl.value.trim() : h[dateKey].note;
  h[dateKey].tags = [...histEditTags];
  h[dateKey].updatedAt = Date.now(); // ✅ 수정: updatedAt 갱신
  saveHistory(h);
  syncDayToCloud(dateKey, h[dateKey]); // ✅ 수정: 클라우드 동기화
  // ✦ 그룹에 공유한 날이면 피드의 내 글도 같은 내용으로 수정
  const feedSync = syncFeedFromDiary(dateKey, h[dateKey]);
  if (dateKey === todayKey()) applyHistoryEditToTodayState(); // 작성 탭이 예전 값으로 덮어쓰지 않게(미저장 초안은 보존)
  updateStreak();
  histEditMode = false;
  diaryToastWithFeed("수정했어요 ✦", feedSync);
  render();
}

// ══════════════════════════════════════════
// 감사 카드 이미지로 공유
// ══════════════════════════════════════════
function shareGratitudeCard(dateKey) {
  const h = getHistory();
  const e = h[dateKey];
  if (!e || !Array.isArray(e.gratitude) || !e.gratitude.some(Boolean)) {
    showToast("공유할 기록이 없어요."); return;
  }

  const W = 1080, H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");

  const styles = getComputedStyle(document.documentElement);
  const cS = name => (styles.getPropertyValue(name) || "").trim();
  const bgStart = cS("--bg-grad-start") || "#faf6f0";
  const bgEnd   = cS("--bg-grad-end")   || "#ede4d8";
  const terra   = cS("--terra")   || "#c17a52";
  const ink     = cS("--ink")     || "#2a1f14";
  const inkSoft = cS("--ink-soft")|| "#7a6050";

  // 배경 그라디언트
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(1, bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // 상단 라벨
  ctx.fillStyle = terra;
  ctx.font = "600 34px 'DM Sans', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("🌿 Grateful", 70, 120);

  ctx.fillStyle = inkSoft;
  ctx.font = "400 30px 'DM Sans', sans-serif";
  ctx.fillText(formatDate(dateKey), 70, 168);

  const moodEmoji = e.mood ? (MOODS.find(m => m.label === e.mood)?.emoji || "") : "";
  if (moodEmoji) {
    ctx.font = "80px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(moodEmoji, W - 70, 150);
    ctx.textAlign = "left";
  }

  // 구분선
  ctx.strokeStyle = terra;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 210);
  ctx.lineTo(W - 70, 210);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 감사 항목
  let y = 300;
  const maxWidth = W - 160;
  ctx.fillStyle = ink;
  e.gratitude.filter(Boolean).slice(0, 5).forEach(g => {
    if (y > H - 160) return; // 카드 아래로 넘치는 항목은 그리지 않는다
    ctx.font = "500 40px 'Noto Serif KR', serif";
    ctx.fillStyle = terra;
    ctx.fillText("✦", 70, y);
    ctx.fillStyle = ink;
    const lines = wrapCanvasText(ctx, g, maxWidth, "400 38px 'Noto Serif KR', serif");
    lines.forEach((line, i) => {
      ctx.font = "400 38px 'Noto Serif KR', serif";
      ctx.fillText(line, 110, y + i * 50);
    });
    y += lines.length * 50 + 36;
  });

  // 메모
  if (e.note && y < H - 200) {
    y += 20;
    ctx.font = "italic 400 32px 'DM Serif Display', serif";
    ctx.fillStyle = inkSoft;
    const noteLines = wrapCanvasText(ctx, `"${e.note}"`, maxWidth, "italic 400 32px 'DM Serif Display', serif");
    noteLines.forEach((line, i) => ctx.fillText(line, 70, y + i * 44));
  }

  // 하단 워터마크
  ctx.textAlign = "center";
  ctx.fillStyle = inkSoft;
  ctx.globalAlpha = 0.6;
  ctx.font = "400 24px 'DM Sans', sans-serif";
  ctx.fillText("Made with 🌿 Grateful", W / 2, H - 60);
  ctx.globalAlpha = 1;

  canvas.toBlob(blob => {
    if (!blob) { showToast("이미지 생성에 실패했어요."); return; }
    const file = new File([blob], `grateful-${dateKey}.png`, { type: "image/png" });
    const download = () => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `grateful-${dateKey}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      // 설치형 앱(네이티브 브리지 window.GFNative)에서는 bridge.js 가 카드 이미지 저장을 맡고,
      // 실제 저장이 끝난 뒤 네이티브가 토스트를 띄운다. 일반 브라우저에서만 여기서 알린다.
      if (!(window.GFNative && typeof window.GFNative.saveBase64File === "function")) {
        showToast("카드 이미지를 저장했어요 🖼");
      }
    };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: "Grateful", text: `${formatDate(dateKey)}의 감사 기록` })
        .catch(err => { if (!err || err.name !== "AbortError") download(); }); // 사용자가 닫은 경우가 아니면 저장으로 대체
    } else {
      download();
    }
  }, "image/png");
}

// 캔버스 텍스트 줄바꿈 헬퍼
function wrapCanvasText(ctx, text, maxWidth, font) {
  ctx.font = font;
  const words = text.split("");
  const lines = [];
  let line = "";
  words.forEach(ch => {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  return lines;
}

// ── 주별 뷰 ──
function renderWeekView(h, selDate) {
  // selDate가 속한 주의 일요일 구하기
  const sel  = new Date(selDate + "T00:00:00");
  const dow  = sel.getDay(); // 0=일
  const sun  = new Date(sel); sun.setDate(sel.getDate() - dow);
  const sat  = new Date(sun); sat.setDate(sun.getDate() + 6);
  const today = todayKey();

  const sunStr = localDateStr(sun);
  const satStr = localDateStr(sat);

  // 주간 날짜 7개
  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sun); d.setDate(sun.getDate() + i);
    weekDays.push(localDateStr(d));
  }

  const weekLabel = formatWeekRangeLabel(sunStr, satStr, false);

  // 7일 버튼 스트립
  const strip = weekDays.map(k => {
    const dayNum   = new Date(k+"T00:00:00").getDate();
    const dayLabel = DAY_LABELS[new Date(k+"T00:00:00").getDay()];
    const hasEntry = !!(h[k] && Array.isArray(h[k].gratitude) && h[k].gratitude.some(Boolean));
    const isSel    = k === selDate;
    const isTdy    = k === today;
    return `
      <button class="week-day-btn ${hasEntry?"has-entry":""} ${isSel?"selected":""} ${isTdy?"is-today":""}"
        onclick="selectHistDay('${k}')">
        <span class="wdb-label">${dayLabel}</span>
        <span class="wdb-num">${dayNum}</span>
        <span class="wdb-dot ${hasEntry?"":"hidden"}"></span>
      </button>`;
  }).join("");

  // 이 주의 기록된 날들 전부 표시
  const entries = weekDays
    .filter(k => h[k] && Array.isArray(h[k].gratitude) && h[k].gratitude.some(Boolean))
    .map(k => {
      const e = h[k];
      const moodEmoji = e.mood ? (MOODS.find(m=>m.label===e.mood)?.emoji||"") : "";
      const gRows = e.gratitude.filter(Boolean).map(g =>
        `<div class="h-g-item"><span class="h-bullet">✦</span><span class="h-text">${escHtml(g)}</span></div>`
      ).join("");
      const noteRow = e.note ? `<div class="h-note">"${escHtml(e.note)}"</div>` : "";
      const isSelDay = k === selDate;
      return `
        <div class="card hist-week-card" style="${isSelDay?"border-color:var(--terra);":""}" onclick="selectHistDay('${k}')">
          <div class="h-date">
            <span>${formatDate(k)}</span>
            <span style="display:flex;align-items:center;gap:8px">
              <span class="h-mood">${moodEmoji}</span>
              <button class="hist-card-del" data-date="${escHtml(k)}" onclick="event.stopPropagation();askDeleteHistDay(this.dataset.date)" title="이 날 기록 삭제" aria-label="이 날 기록 삭제">🗑</button>
            </span>
          </div>
          ${gRows}${noteRow}
        </div>`;
    });

  const entriesHtml = entries.length === 0
    ? `<div class="day-empty" style="padding:30px 0">이번 주에는 아직 기록이 없어요. ✦</div>`
    : entries.join("");

  return `
    <div class="week-nav">
      <button class="week-nav-btn" onclick="moveWeek(-1)">← 이전 주</button>
      <div class="week-label">${weekLabel}</div>
      <button class="week-nav-btn" onclick="moveWeek(1)">다음 주 →</button>
    </div>
    <div class="week-strip">${strip}</div>
    ${entriesHtml}`;
}

function selectHistDay(dateKey) {
  histEditMode = false; // 다른 날짜 클릭 시 수정 모드 초기화
  histSelectedDate = dateKey;
  // 캘린더 월도 선택된 날짜의 달로 이동
  const d = new Date(dateKey + "T00:00:00");
  histCalYear  = d.getFullYear();
  histCalMonth = d.getMonth();
  render();
  // 컨텐츠 영역으로 부드럽게 스크롤
  setTimeout(() => {
    const el = document.getElementById("histContent");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 50);
}

function setHistMode(mode) {
  histMode = mode;
  render();
}

function moveCalMonth(delta) {
  const now = new Date();
  // ✅ 수정: 연도 롤오버를 양방향으로 정확히 계산
  let nextYear  = histCalYear;
  let nextMonth = histCalMonth + delta;
  if (nextMonth > 11) { nextMonth = 0;  nextYear++; }
  if (nextMonth < 0)  { nextMonth = 11; nextYear--; }
  // 미래 달 이동 차단
  if (nextYear > now.getFullYear() || (nextYear === now.getFullYear() && nextMonth > now.getMonth())) return;
  histCalYear  = nextYear;
  histCalMonth = nextMonth;
  render();
}

function moveWeek(delta) {
  const d = new Date(histSelectedDate + "T00:00:00");
  d.setDate(d.getDate() + delta * 7);
  // 미래 주 이동 차단 — 요일이 아니라 '주' 단위로 비교 (오늘이 속한 주까지는 이동 가능)
  const todayDate = new Date(todayKey() + "T00:00:00");
  const weekStart = x => { const s = new Date(x); s.setDate(s.getDate() - s.getDay()); return s; };
  if (weekStart(d) > weekStart(todayDate)) return;
  if (d > todayDate) d.setTime(todayDate.getTime()); // 이번 주로 갈 때는 오늘 날짜로 맞춤
  histSelectedDate = localDateStr(d);
  histCalYear  = d.getFullYear();
  histCalMonth = d.getMonth();
  render();
}


function getWeekRange(offset) {
  const today = new Date();
  const dow = today.getDay();
  const sun = new Date(today);
  sun.setDate(today.getDate() - dow + offset * 7);
  const sat = new Date(sun);
  sat.setDate(sun.getDate() + 6);
  return { start: localDateStr(sun), end: localDateStr(sat) };
}// ══════════════════════════════════════════
// 이벤트
// ══════════════════════════════════════════
function attachListeners() {
  state.gratitude.forEach((_, i) => {
    const ta = document.getElementById(`gtext${i}`);
    if (!ta) return;
    ta.addEventListener("input", () => {
      autoResizeTextarea(ta); // v3.25.5: 두 줄을 넘어도 입력 중인 내용 전체가 보이게
      state.gratitude[i] = ta.value;
      saved = false;
      const num = document.getElementById(`gnum${i}`);
      if (num) num.className = `g-num ${ta.value?"filled":""}`;
      const filled = state.gratitude.filter(Boolean).length;
      document.querySelectorAll(".dot").forEach((d,idx) => d.classList.toggle("filled", idx<filled));
      // 저장 버튼 초기화
      updateActionBtn();
    });
  });
  const noteEl = document.getElementById("noteText");
  if (noteEl) noteEl.addEventListener("input", () => {
    autoResizeTextarea(noteEl); // v3.25.5
    state.note = noteEl.value.trim(); saved = false;
    updateActionBtn();
  });
  // v3.25.5: 렌더 직후(초기·탭 전환·저장 후·기록 수정 열기·복원) 모든 입력칸 높이를 내용에 맞춘다
  autoResizeTextareas();
}

// ══════════════════════════════════════════
function addGratitudeItem() {
  if (state.gratitude.length >= 5) return;
  state.gratitude.push("");

  // 저장 버튼은 미저장 상태로 표시하되, 공유 버튼의 sharedToday 상태는 보존
  saved = false;
  const el = document.getElementById("mainContent");
  if (el) {
    el.innerHTML = renderWrite();
    const _footer2 = document.createElement("div");
    _footer2.className = "app-footer";
    _footer2.innerHTML = `Grateful <span>v${APP_VERSION}</span> · ${APP_BUILD}<br>Made with 🌿 for a more thankful day`;
    el.appendChild(_footer2);
    attachListeners();
    updateShareBtn(); // sharedToday 기준으로 공유 버튼 상태 정확히 반영
    // 새로 추가된 마지막 textarea에 포커스
    const last = document.getElementById(`gtext${state.gratitude.length - 1}`);
    if (last) setTimeout(() => last.focus(), 50);
  }
}

function selectMood(label) {
  state.mood = state.mood === label ? null : label;
  saved = false;
  document.querySelectorAll(".mood-btn").forEach((btn,i) => {
    btn.classList.toggle("selected", MOODS[i].label === state.mood);
  });
  updateActionBtn();
}

function saveToday() {
  // ✅ 수정: 저장 직전 DOM에서 최신 값 동기화 (빠른 입력 후 즉시 저장 시 stale state 방지)
  const noteEl = document.getElementById("noteText");
  if (noteEl) state.note = noteEl.value.trim();
  const tas = [...document.querySelectorAll(".g-textarea")];
  if (tas.length === state.gratitude.length) {
    state.gratitude = tas.map(t => t.value);
  } else {
    state.gratitude.forEach((_, i) => {
      const ta = document.getElementById(`gtext${i}`);
      if (ta) state.gratitude[i] = ta.value;
    });
  }

  // 빈 일기 저장 방지 — 감사 항목이 하나도 없으면 저장하지 않는다
  // (메모만 있는 기록은 기록 탭·연속일·클라우드 어디에도 나타나지 않아 '사라진 기록'이 되므로 막는다)
  const hasGratitude = state.gratitude.some(g => g && g.trim());
  if (!hasGratitude) {
    showToast("감사한 내용을 한 가지 이상 적어 주세요");
    return;
  }

  // 공백만 있는 항목·중간에 비운 칸은 모두 제거하고 앞뒤 공백을 정리한다 (최대 5개)
  // → 저장본과 화면 인덱스가 어긋나지 않게 빈 칸을 남기지 않는다
  const trimmed = state.gratitude
    .map(g => (g || "").trim())
    .filter(Boolean)
    .slice(0, 5);

  const h = getHistory();
  h[todayKey()] = { gratitude: trimmed, mood: state.mood, note: state.note, tags: state.tags, updatedAt: Date.now() };
  saveHistory(h);
  // 저장 직후 화면도 재실행 직후와 같은 규칙(끝에 빈 입력칸 1개, 최대 5칸)으로 맞춘다
  state.gratitude = buildTodayGratitude(trimmed);
  _todayBase = snapshotEntry(h[todayKey()]);
  saved = true;
  updateStreak();
  syncChallengeWithHistory();

  // ☁ 클라우드 동기화
  syncDayToCloud(todayKey(), h[todayKey()]);
  // ✦ 그룹에 공유한 날이면 피드의 내 글도 같은 내용으로 수정 (응답이 오면 토스트에 함께 알림)
  const feedSync = syncFeedFromDiary(todayKey(), h[todayKey()]);
  notifyTodayRecorded(todayKey()); // SW 백그라운드 알림이 '오늘 기록함'을 알 수 있게 날짜 메타 전달
  // 버튼 상태는 updateActionBtn()에서 통합 처리

  // 입력칸·점 개수를 state와 일치시킨다 (저장 직후와 재실행 후 화면이 같도록)
  if (currentView === "write") render();
  spawnHearts();
  updateShareBtn(); // 저장 후 공유 버튼 즉시 갱신

  // 챌린지 체크인 완료 알림
  const cState = getChallengeState();
  const wasChecked = (cState.checkins||[]).includes(todayKey());
  if (wasChecked) {
    const cStage = getCurrentStage(cState);
    const doneCount = (cState.checkins||[]).length;
    diaryToastWithFeed(`저장됨 ✦  챌린지 ${doneCount}/${cStage.days}일 체크!`, feedSync);
  } else {
    diaryToastWithFeed("저장했어요 ✦", feedSync);
  }
}

// ── 하트 파티클 ──
function spawnHearts() {
  const btn = document.getElementById("actionMainBtn");
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  const emojis = ["🌸","✦","🌿","♡","✿"];
  for (let i = 0; i < 7; i++) {
    setTimeout(() => {
      const el = document.createElement("div");
      el.className = "heart-particle";
      el.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      const x = rect.left + Math.random() * rect.width;
      const y = rect.top + Math.random() * 20;
      el.style.left = x + "px";
      el.style.top  = y + "px";
      el.style.animationDelay = (Math.random() * 0.3) + "s";
      el.style.fontSize = (14 + Math.random() * 12) + "px";
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1000);
    }, i * 70);
  }
}

// ══════════════════════════════════════════
// 그룹 나가기
// ══════════════════════════════════════════
function closeLeaveModal() {
  const m = document.getElementById("leaveGroupModal");
  if (m) m.style.display = "none";
}

function showLeaveGroupModal() {
  const myNick = getNickname();
  if (!myNick) { showToast("그룹에 참여 중이 아니에요."); return; }
  const nickEl = document.getElementById("leaveNickDisplay");
  if (nickEl) nickEl.textContent = myNick;
  document.getElementById("leaveGroupModal").style.display = "flex";
}

async function confirmLeaveGroup() {
  const btn = document.querySelector("#leaveGroupModal .modal-btn-danger");
  if (btn) { btn.disabled = true; btn.textContent = "처리 중…"; }
  try {
    // Firebase 클라우드 데이터 삭제 (내 기록 + 기도노트)
    // 연결된 상태에서 삭제에 실패하면 로컬만 지우고 '삭제했다'고 안내하지 않고 중단한다
    if (firebaseReady) {
      const nick = getNickname();
      if (nick && db) {
        const enc = encodeNick(nick);
        try { await db.ref(`grateful-users/${enc}`).remove(); }
        catch(e) {
          console.warn("클라우드 데이터 삭제 실패:", e);
          if (btn) { btn.disabled = false; btn.textContent = "나가기"; }
          showToast("클라우드 기록을 지우지 못했어요. 연결을 확인하고 다시 시도해주세요.", 4000);
          return;
        }
      }
    }
    // Firebase 실시간 리스너 및 ref 정리
    if (userListener && userRef) { userRef.off("value", userListener); userListener = null; }
    if (prayerListener && prayerRef) { prayerRef.off("value", prayerListener); prayerListener = null; }
    if (feedListener && feedAddedQuery) { feedAddedQuery.off("child_added", feedListener); }
    feedListener = null; feedAddedQuery = null;
    if (feedRemovedListener && feedRef) { feedRef.off("child_removed", feedRemovedListener); feedRemovedListener = null; }
    if (feedChangedListener && feedRef) { feedRef.off("child_changed", feedChangedListener); feedChangedListener = null; }
    userRef = null; prayerRef = null;
    localStorage.removeItem("grateful-shared");
    localStorage.removeItem(SHARED_FEED_KEYS_KEY);
    sharedToday = false;
    feedEntries = [];

    // 로컬 데이터 초기화
    localStorage.removeItem("grateful-nickname");
    localStorage.removeItem("grateful-history");
    localStorage.removeItem("grateful-prayer");
    // 이전 이름 기준의 재전송 큐·삭제 표식·기도 동기화 기록도 함께 비운다
    // (남겨 두면 나간 뒤에 예전 기록이 클라우드에 다시 올라가거나, 다른 이름으로 다시 들어왔을 때 기록이 지워질 수 있다)
    localStorage.removeItem(SYNC_QUEUE_KEY);
    localStorage.removeItem(DELETED_KEY);
    localStorage.removeItem(PRAYER_SEEN_KEY);
    // 챌린지 진행(체크인·단계 이력)도 함께 비우고 오늘부터 새로 시작한다
    // (남겨 두면 새 이름으로 다시 시작해도 이전 체크인·이력이 이어진다)
    localStorage.removeItem("grateful-challenge");
    ensureChallengeStarted();

    // 메모리에 남아 있던 오늘 기록·화면 상태도 초기화 (나간 뒤 예전 내용이 다시 보이거나 저장되지 않게)
    state = { gratitude: [""], mood: null, note: "", tags: [] };
    saved = false;
    _todayBase = null;
    histEditMode = false;
    histSearchQuery = "";
    histSelectedDate = todayKey();
    _streakCache = null;
    rewindYear = new Date().getFullYear();
    updateStreak(); // 헤더 연속일 배지 즉시 갱신
    syncChallengeWithHistory();
    notifyTodayRecorded("");
    if (btn) { btn.disabled = false; btn.textContent = "나가기"; } // 다음에 모달을 열 때 '처리 중…'으로 굳어 있지 않게
    closeLeaveModal();
    showToast("기록을 삭제하고 그룹을 나왔어요.");
    setView("write");
    setTimeout(() => showNicknameModal(), 600);
  } catch (err) {
    console.error("그룹 나가기 실패:", err);
    if (btn) { btn.disabled = false; btn.textContent = "나가기"; }
    showToast("삭제 중 오류가 발생했어요. 다시 시도해주세요.");
  }
}

// ══════════════════════════════════════════
function getNotifPref()    { return localStorage.getItem("grateful-notif") || "default"; }
function setNotifPref(val) { localStorage.setItem("grateful-notif", val); }

function isNotifSupported() {
  return "Notification" in window;
}

// content:// 또는 file:// 에서는 알림 불가 — 안내 메시지용
function isNotifBlocked() {
  const proto = location.protocol;
  return proto === "file:" || proto === "content:" || proto === "blob:";
}

function notifPermission() {
  if (!isNotifSupported()) return "denied";
  return Notification.permission;
}

// 알림 토글 버튼 클릭
async function toggleNotification() {
  if (!isNotifSupported()) {
    showToast("이 브라우저는 알림을 지원하지 않아요.");
    return;
  }

  // content:// / file:// 환경 — 배포 안내
  if (isNotifBlocked()) {
    showToast("🌐 알림은 웹서버 배포 후 사용 가능해요", 4000);
    return;
  }

  const perm = notifPermission();

  if (perm === "granted" && getNotifPref() === "on") {
    setNotifPref("off");
    showToast("알림을 껐어요.");
    renderNotifBtn();
    return;
  }

  if (perm === "denied") {
    showToast("브라우저 설정 → 사이트 권한에서 알림을 허용해주세요.", 4000);
    return;
  }

  try {
    const result = await Notification.requestPermission();
    if (result === "granted") {
      setNotifPref("on");
      showToast("🔔 새 공유 글 알림이 켜졌어요!");
      renderNotifBtn();
    } else {
      setNotifPref("off");
      showToast("알림 권한이 거부됐어요.");
      renderNotifBtn();
    }
  } catch(e) {
    console.error("알림 권한 요청 실패:", e);
  }
}

function renderNotifBtn() {
  const btn = document.getElementById("notifBtn");
  if (!btn) return;
  const on = notifPermission() === "granted" && getNotifPref() === "on";
  btn.classList.toggle("on", on);
  btn.title = on ? "알림 켜짐 (탭하면 끄기)" : "알림 받기";
  // 선 표시: off 상태에서만
  const line = btn.querySelector(".notif-off-line");
  if (line) line.style.display = on ? "none" : "block";
  const st = document.getElementById("settingsNotifState");
  if (st) st.textContent = on ? "켜짐" : "꺼짐";
}// ══════════════════════════════════════════
// PWA 홈 화면 추가 배너
// ══════════════════════════════════════════
// ══════════════════════════════════════════
// PWA — Manifest 동적 주입 + 설치 흐름
// ══════════════════════════════════════════
let _deferredInstallPrompt = null; // Android beforeinstallprompt 이벤트
let _isPwaInstalled = false;

function injectPwaManifest() {
  // 정적 manifest.json 사용 (GitHub Pages PWA 설치 호환)
  // head의 <link rel="manifest" href="./manifest.json"> 가 이미 존재함
}

function initPwa() {
  // Manifest 주입
  injectPwaManifest();

  // Standalone 감지
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
  _isPwaInstalled = isStandalone;

  if (isStandalone) {
    // 설치된 앱 모드 — 상태바 색상 테마에 맞게 조정
    _updatePwaThemeColor();
    return; // 설치 배너 불필요
  }

  // Android Chrome: beforeinstallprompt 대기
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    _deferredInstallPrompt = e;
    const dismissed = localStorage.getItem('grateful-pwa-dismissed');
    const isDismissed = dismissed && Date.now() < Number(dismissed);
    if (!isDismissed) {
      setTimeout(() => _showInstallBanner('android'), 3000);
    }
  });

  // 설치 완료 감지
  window.addEventListener('appinstalled', () => {
    _isPwaInstalled = true;
    _deferredInstallPrompt = null;
    _hideInstallBanner();
    showToast('🌿 Grateful이 홈 화면에 설치됐어요!');
    // SW에 알림 발송 요청
    if (swReg?.active) swReg.active.postMessage({ type: 'PWA_INSTALLED' });
    localStorage.removeItem('grateful-pwa-dismissed');
  });

  // iOS Safari 감지 (standalone 아님)
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const dismissedVal = localStorage.getItem('grateful-pwa-dismissed');
  const isDismissed = dismissedVal && Date.now() < Number(dismissedVal);
  if (isIos && !isDismissed) {
    setTimeout(() => _showInstallBanner('ios'), 3500);
  }
}

function _showInstallBanner(platform) {
  const dismissed = localStorage.getItem('grateful-pwa-dismissed');
  if (dismissed && Date.now() < Number(dismissed)) return; // 7일 이내 닫은 경우 재표시 안 함
  const banner  = document.getElementById('pwaInstallBanner');
  const title   = document.getElementById('pwaBannerTitle');
  const desc    = document.getElementById('pwaBannerDesc');
  const btn     = document.getElementById('pwaInstallBtn');
  if (!banner) return;

  if (platform === 'ios') {
    if (title) title.textContent = '홈 화면에 추가하기';
    if (desc)  desc.textContent  = '하단 공유 버튼 → "홈 화면에 추가" 탭하세요';
    if (btn)   btn.textContent   = '방법 보기';
  } else {
    if (title) title.textContent = '앱으로 설치하기';
    if (desc)  desc.textContent  = '홈 화면에 추가하면 더 빠르고 오프라인도 돼요';
    if (btn)   btn.textContent   = '설치';
  }
  banner.style.display = 'block';
}

function _hideInstallBanner() {
  const banner = document.getElementById('pwaInstallBanner');
  if (!banner) return;
  const inner = banner.querySelector('.pwa-install-banner');
  if (inner) {
    inner.style.opacity = '0';
    inner.style.transform = 'translateX(-50%) translateY(24px)';
    inner.style.transition = 'all 0.28s ease';
  }
  setTimeout(() => { banner.style.display = 'none'; }, 300);
}

async function triggerPwaInstall() {
  if (_deferredInstallPrompt) {
    _deferredInstallPrompt.prompt();
    const { outcome } = await _deferredInstallPrompt.userChoice;
    _deferredInstallPrompt = null;
    if (outcome === 'accepted') _hideInstallBanner();
    return;
  }
  // iOS 는 설치 프롬프트가 없으므로 안내만 (몇 번을 눌러도 다시 보이도록)
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) _showIosGuide();
}

function dismissPwaBanner() {
  _hideInstallBanner();
  // 7일 후 만료되는 타임스탬프 저장 (앱 재시작 후에도 유지)
  const expiry = Date.now() + 7 * 24 * 60 * 60 * 1000;
  localStorage.setItem('grateful-pwa-dismissed', String(expiry));
}

// 구버전 SW·캐시 강제 제거 후 리로드 (설치 문제 해결용)
async function hardResetSW() {
  if (!confirm('앱 캐시를 초기화하고 최신 버전으로 재시작합니다.\n(데이터는 삭제되지 않아요)')) return;
  try {
    // 1. 모든 캐시 삭제
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    // 2. SW 전체 해제
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    // 3. 버전 키 초기화 (다음 로드 시 재설치 유도)
    localStorage.removeItem('grateful-app-ver');
    localStorage.removeItem('grateful-pwa-dismissed');
    // 4. 강제 리로드 (캐시 무시)
    location.reload(true);
  } catch(e) {
    showToast('초기화 중 오류가 발생했어요. 직접 브라우저 캐시를 삭제해주세요.');
  }
}

function _showIosGuide() {
  showToast('하단 □↑ 공유 버튼 → "홈 화면에 추가" 탭하세요', 5000);
}

// 테마에 맞춰 theme-color 메타 업데이트
function _updatePwaThemeColor() {
  // 현재 선택 가능한 테마는 sepia · ios-white · matcha · sunset (그 외 값은 sepia로 정규화)
  const raw = localStorage.getItem('grateful-theme') || 'sepia';
  const cur = THEME_META[raw] ? raw : 'sepia';
  const color = THEME_META[cur].bgColor;
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.content = color;
  // apple-touch-icon 아이콘 배경 (선택 가능한 테마는 모두 밝은 테마)
  const iconSvg = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 180 180'%3E%3Crect width='180' height='180' rx='40' fill='%23f9f5ef'/%3E%3Ctext x='90' y='125' text-anchor='middle' font-size='100'%3E🌿%3C/text%3E%3C/svg%3E`;
  const appleIcon = document.getElementById('appleTouchIcon');
  if (appleIcon) appleIcon.href = iconSvg;
}

// ══════════════════════════════════════════
// 서비스 워커 등록 + Web Push
// ══════════════════════════════════════════
async function initServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  try {
    swReg = await navigator.serviceWorker.register('./sw.js', {
      scope: './',
      type: 'classic',
    });
    console.log('[SW] sw.js 등록됨:', swReg.scope);

    // 새 SW는 sw.js의 install에서 skipWaiting()을 호출하므로
    // controllerchange가 오면 새 코드로 조용히 리로드한다
    // 첫 방문(제어하던 SW 없음)에서는 claim() 때문에 controllerchange 가 한 번 오는데, 이때 리로드하면
    // 입력 중인 화면이 불필요하게 새로고침되므로 '업데이트'일 때만 리로드한다.
    const _hadController = !!navigator.serviceWorker.controller;
    let _reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!_hadController || _reloading) return;
      _reloading = true;
      window.location.reload();
    });

    // 주기적 업데이트 체크 (앱이 오래 열려 있을 때 대비)
    setInterval(() => { swReg.update().catch(() => {}); }, 60 * 60 * 1000); // 1시간마다

    // 현재 페이지 URL을 SW에 캐시하도록 요청
    const sw = swReg.active || swReg.installing || swReg.waiting;
    if (sw) sw.postMessage({ type: 'CACHE_URL', url: location.href });

    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data?.type === 'CHECK_TODAY') {
        const today = todayKey();
        const h = getHistory();
        const hasRecord = !!(h[today]?.gratitude?.some(Boolean));
        e.ports[0]?.postMessage({ hasRecord });
      }
    });

    // Periodic Background Sync (Chrome Android)
    if ('periodicSync' in swReg) {
      try {
        const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
        if (status.state === 'granted') {
          await swReg.periodicSync.register('grateful-daily-reminder', {
            minInterval: 23 * 60 * 60 * 1000,
          });
        }
      } catch (_) { /* 미지원 무시 */ }
    }

    const pref = getReminderPref();
    if (pref.on) _postReminderToSW(pref);

    // 앱 시작 시 오늘 기록이 이미 있으면 SW에 기록 날짜 메타 전달
    navigator.serviceWorker.ready.then(reg => {
      const hT = getHistory()[todayKey()];
      if (reg.active && hT && Array.isArray(hT.gratitude) && hT.gratitude.some(Boolean)) {
        reg.active.postMessage({ type: 'TODAY_RECORDED', date: todayKey() });
      }
    }).catch(() => {});

    updateSwStatusBadge();
  } catch(e) {
    console.warn('[SW] 등록 실패, setTimeout 폴백 사용:', e.message);
    swReg = null;
    updateSwStatusBadge();
  }
}

// SW가 활성화될 때까지 대기 후 메시지 전송
function _getSWTarget() {
  if (!swReg) return null;
  return swReg.active || swReg.installing || swReg.waiting;
}

function _postReminderToSW(schedule) {
  const sw = _getSWTarget();
  if (!sw) return false;
  sw.postMessage({ type: schedule?.on ? 'SET_REMINDER' : 'CANCEL_REMINDER', schedule });
  return true;
}

// 오늘 기록 저장 여부를 서비스워커에 알림 (앱이 닫혀 있어도 기록한 날엔 알림을 띄우지 않기 위함)
function notifyTodayRecorded(dateStr) {
  try {
    const sw = _getSWTarget();
    if (sw) sw.postMessage({ type: 'TODAY_RECORDED', date: dateStr || '' });
  } catch (_) {}
}

async function testReminderNotif() {
  // 먼저 권한 확인
  if (!isNotifSupported()) { showToast("이 브라우저는 알림을 지원하지 않아요."); return; }
  if (notifPermission() !== 'granted') { showToast("알림 권한을 먼저 허용해주세요."); return; }

  // SW로 테스트 알림 전송
  const sw = _getSWTarget();
  if (sw) {
    sw.postMessage({ type: 'TEST_REMINDER' });
    showToast("🔔 테스트 알림을 보냈어요!");
  } else {
    // SW 없으면 Notification API 직접 사용
    try {
      new Notification('테스트 알림 🌿', { body: '알림이 정상 작동해요 ✦', tag: 'grateful-test' });
      showToast("🔔 테스트 알림을 보냈어요!");
    } catch(e) { showToast("알림 전송에 실패했어요."); }
  }
}

function updateSwStatusBadge() {
  const badge = document.getElementById('swStatusBadge');
  if (!badge) return;
  const active = !!(swReg?.active);
  badge.className = `sw-status-badge ${active ? 'active' : 'inactive'}`;
  badge.innerHTML = `<span class="sw-status-dot"></span>${
    active ? '백그라운드 알림 활성' : '백그라운드 알림 비활성'
  }`;
}

// ══════════════════════════════════════════
// 매일 리마인더
// ══════════════════════════════════════════
function getReminderPref() {
  try {
    const p = JSON.parse(localStorage.getItem("grateful-reminder") || "{}");
    if (!p || typeof p !== "object") return {};
    if (!p.time) p.time = "21:00"; // 시간을 따로 바꾸지 않아도 기본 시간으로 예약되게
    return p;
  } catch { return {}; }
}
function saveReminderPref(obj) { localStorage.setItem("grateful-reminder", JSON.stringify(obj)); }

function showReminderModal() {
  const pref = getReminderPref();
  const toggle = document.getElementById("reminderToggle");
  const timeInput = document.getElementById("reminderTime");
  const timeRow = document.getElementById("reminderTimeRow");
  const testRow = document.getElementById("reminderTestRow");
  const blockedNotice = document.getElementById("notifBlockedNotice");
  if (toggle) toggle.checked = !!pref.on;
  if (timeInput) timeInput.value = pref.time || "21:00";
  if (timeRow) {
    timeRow.style.opacity = pref.on ? "1" : "0.4";
    timeRow.style.pointerEvents = pref.on ? "auto" : "none";
  }
  if (testRow) testRow.style.display = pref.on ? "block" : "none";
  if (blockedNotice) blockedNotice.style.display = isNotifBlocked() ? "block" : "none";
  updateSwStatusBadge();
  document.getElementById("reminderModal").style.display = "flex";
}

function closeReminderModal() {
  document.getElementById("reminderModal").style.display = "none";
  scheduleReminder();
}

function onReminderToggle(checked) {
  const pref = getReminderPref();
  pref.on = checked;
  saveReminderPref(pref);
  const timeRow = document.getElementById("reminderTimeRow");
  const testRow = document.getElementById("reminderTestRow");
  if (timeRow) {
    timeRow.style.opacity = checked ? "1" : "0.4";
    timeRow.style.pointerEvents = checked ? "auto" : "none";
  }
  if (testRow) testRow.style.display = checked ? "block" : "none";

  if (checked) {
    // content:// / file:// 환경 — 알림 불가 안내
    if (isNotifBlocked()) {
      showToast("🌐 알림은 웹서버 배포 후 사용 가능해요", 4000);
      document.getElementById("reminderToggle").checked = false;
      pref.on = false; saveReminderPref(pref);
      if (testRow) testRow.style.display = "none";
      if (timeRow) { timeRow.style.opacity = "0.4"; timeRow.style.pointerEvents = "none"; }
      return;
    }

    if (isNotifSupported() && notifPermission() !== "granted") {
      Notification.requestPermission().then(async result => {
        if (result !== "granted") {
          showToast("알림 권한을 허용해주세요");
          document.getElementById("reminderToggle").checked = false;
          pref.on = false; saveReminderPref(pref);
          if (testRow) testRow.style.display = "none";
          return;
        }
        if (!swReg) await initServiceWorker();
        _postReminderToSW(getReminderPref());
        scheduleReminder();
        updateSwStatusBadge();
      });
    } else {
      if (swReg) _postReminderToSW(pref);
      else initServiceWorker().then(() => _postReminderToSW(getReminderPref()));
      scheduleReminder();
    }
  } else {
    _postReminderToSW({ on: false });
    scheduleReminder();
  }
}

function saveReminderTime(val) {
  const pref = getReminderPref();
  pref.time = val;
  saveReminderPref(pref);
  // SW에 업데이트된 스케줄 전달
  if (pref.on) _postReminderToSW(pref);
  scheduleReminder();
}

let reminderTimer = null;
function scheduleReminder() {
  clearTimeout(reminderTimer);
  const pref = getReminderPref();
  if (!pref.on || !pref.time) return;
  if (!isNotifSupported() || notifPermission() !== "granted") return;

  // SW가 활성화된 경우 — SW에 스케줄 위임 (이미 _postReminderToSW에서 전달됨)
  // setTimeout 폴백은 항상 실행 (SW가 있어도 앱 열려있을 때 추가 보장)
  const [h, m] = (pref.time || "21:00").split(":").map(Number);
  const now = new Date();
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);

  reminderTimer = setTimeout(() => {
    const todayEntry = getHistory()[todayKey()];
    const hasRecord = todayEntry && Array.isArray(todayEntry.gratitude) && todayEntry.gratitude.some(Boolean);
    if (!hasRecord) {
      try {
        // SW가 있으면 SW로 알림 (더 신뢰성 있음)
        if (swReg?.active) {
          swReg.active.postMessage({ type: 'FIRE_REMINDER' }); // 실제 운영 알림
        } else {
          new Notification("오늘 감사 기록을 남겨보세요 🌿", {
            body: "하루의 따뜻한 순간들을 기억해요 ✦",
            icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><text y='26' font-size='28'>🌿</text></svg>",
            tag: "grateful-reminder",
          });
        }
      } catch(e) { console.error("리마인더 전송 실패:", e); }
    }
    scheduleReminder();
  }, target - now);
}

// ══════════════════════════════════════════
// 과거 회상 (Throwback)
// ══════════════════════════════════════════
function renderThrowback() {
  const h = getHistory();
  const today = new Date();
  const results = [];

  // 1년 전, 2년 전, 3년 전 체크
  [1, 2, 3].forEach(yearsAgo => {
    const d = new Date(today);
    d.setFullYear(d.getFullYear() - yearsAgo);
    const key = localDateStr(d);
    const e = h[key];
    if (e && Array.isArray(e.gratitude) && e.gratitude.some(Boolean)) {
      results.push({ key, entry: e, yearsAgo });
    }
  });

  if (results.length === 0) return "";

  const { key, entry, yearsAgo } = results[0]; // 가장 가까운 회상만 표시
  const moodEmoji = entry.mood ? (MOODS.find(m => m.label === entry.mood)?.emoji || "") : "";
  const items = entry.gratitude.filter(Boolean).slice(0, 3).map(g =>
    `<div class="throwback-item"><span class="throwback-dot">✦</span><span>${escHtml(g)}</span></div>`
  ).join("");
  const noteHtml = entry.note
    ? `<div class="throwback-note">"${escHtml(entry.note)}"</div>` : "";

  return `
    <div class="throwback-card">
      <div class="throwback-label">📅 ${yearsAgo}년 전 오늘 ${moodEmoji}</div>
      <div class="throwback-date">${formatDate(key)}</div>
      ${items}
      ${noteHtml}
    </div>`;
}

// ══════════════════════════════════════════
// 챌린지 데이터 (7일 → 21일 → 30일 순차 진행)
// ══════════════════════════════════════════
const CHALLENGE_STAGES = [
  {
    id: "week7",
    icon: "🌱",
    name: "7일 감사 씨앗",
    days: 7,
    desc: "일주일 동안 매일 감사를 기록해요",
    themes: [
      { title: "하나님께 감사", desc: "오늘 하나님께서 주신 은혜와 축복에 감사해요" },
      { title: "몸과 건강", desc: "건강하게 숨쉬고 움직일 수 있는 내 몸에 감사해요" },
      { title: "작은 기쁨", desc: "오늘 느낀 소소한 행복과 미소 짓게 한 순간을 찾아요" },
      { title: "배움과 성장", desc: "오늘 배운 것, 깨달은 것, 조금 더 나아진 나를 기록해요" },
      { title: "자연과 환경", desc: "바람, 햇살, 계절… 오늘 자연이 준 선물에 감사해요" },
      { title: "나 자신", desc: "오늘 잘 해낸 나, 노력한 나, 존재하는 나에게 감사해요" },
      { title: "7일 총정리", desc: "일주일 동안 가장 기억에 남는 감사 3가지를 돌아봐요" },
    ]
  },
  {
    id: "season21",
    icon: "🍂",
    name: "21일 습관 챌린지",
    days: 21,
    desc: "21일이면 습관이 만들어져요",
    themes: Array.from({length: 21}, (_, i) => ({
      title: `${i+1}일차 감사`,
      desc: ["가족", "친구", "건강", "음식", "날씨", "배움", "일/공부", "취미", "집", "자연",
             "과거", "현재", "미래", "나 자신", "선물", "웃음", "시간", "용기", "친절", "회복", "완주"][i] + "에 감사해요"
    }))
  },
  {
    id: "month30",
    icon: "🌸",
    name: "30일 감사 꽃길",
    days: 30,
    desc: "한 달 동안 감사 습관을 완성해요",
    themes: Array.from({length: 30}, (_, i) => {
      const t = [
        "첫날, 오늘 가장 감사한 것", "나를 웃게 만든 것",
        "내가 가진 것에 감사", "힘든 일에서 배운 것",
        "좋아하는 음식/공간", "소중한 사람 한 명",
        "내 몸이 해준 것", "작은 사치와 여유",
        "날씨/계절", "오늘의 우연한 행운",
        "예상치 못한 친절", "나의 강점",
        "좋아하는 취미", "가족",
        "지금 이 순간", "안전한 집",
        "배움의 기회", "오래된 추억",
        "내가 이겨낸 어려움", "친구",
        "무료로 누리는 것들", "꿈과 희망",
        "웃음을 준 것", "포용받은 경험",
        "자연의 아름다움", "나의 노력",
        "지금 건강", "용기 낸 순간",
        "영감을 준 것", "30일 완주! 나에게"
      ];
      return { title: `Day ${i+1}: ${t[i]}`, desc: "오늘의 테마로 감사를 기록해요 🌸" };
    })
  }
];

function getChallengeState() {
  try { return JSON.parse(localStorage.getItem("grateful-challenge") || "{}"); } catch { return {}; }
}
function saveChallengeState(s) { localStorage.setItem("grateful-challenge", JSON.stringify(s)); }

// 현재 진행 중인 스테이지 객체 반환
function getCurrentStage(s) {
  return CHALLENGE_STAGES.find(c => c.id === s.id) || CHALLENGE_STAGES[0];
}

// 챌린지 자동 시작 (앱 최초 실행 시)
function ensureChallengeStarted() {
  const s = getChallengeState();
  if (!s.id) {
    // 7일부터 자동 시작
    saveChallengeState({ id: "week7", startDate: todayKey(), checkins: [], stageHistory: [] });
  }
}

// 하루 빠짐 감지 및 리셋 로직
// 감사 기록 저장 시 및 앱 로드 시 호출
function syncChallengeWithHistory() {
  let s = getChallengeState();
  if (!s.id) return;

  const h = getHistory();
  const today = todayKey();
  const startDate = new Date(s.startDate + "T00:00:00");
  const todayDate = new Date(today + "T00:00:00");
  const daysPassed = Math.round((todayDate - startDate) / 86400000); // 시작일부터 오늘까지 경과일수 (일광절약시간 대비 round)

  // ── 오늘 감사 기록이 있으면 자동 체크인 ──
  const e = h[today];
  const hasToday = e && Array.isArray(e.gratitude) && e.gratitude.some(Boolean);
  if (hasToday && !(s.checkins || []).includes(today)) {
    s.checkins = [...(s.checkins || []), today];
    saveChallengeState(s);
    s = getChallengeState();
  }

  // ── 빠진 날 감지: 시작일 ~ 어제 사이에 기록 없는 날이 있으면 리셋 ──
  if (daysPassed > 0) {
    // lastCheckedDay: 이미 연속일 검증이 완료된 시작일 기준 경과일 수
    // → 이미 검증한 구간은 재스캔하지 않음 (앱이 오래될수록 성능 절약)
    const fromDay = s.lastCheckedDay || 0;
    for (let d = fromDay; d < daysPassed; d++) {
      const checkDate = new Date(startDate);
      checkDate.setDate(startDate.getDate() + d);
      const k = localDateStr(checkDate);
      const entry = h[k];
      const hasRecord = entry && Array.isArray(entry.gratitude) && entry.gratitude.some(Boolean);
      if (!hasRecord) {
        // 빠진 날 발견 → 7일부터 재시작
        const stageHistory = s.stageHistory || [];
        stageHistory.push({ id: s.id, startDate: s.startDate, checkins: s.checkins, resetAt: today, reason: "missed:" + k });
        saveChallengeState({ id: "week7", startDate: today, checkins: [], stageHistory });
        return; // 리셋 후 종료
      }
    }
    // 오늘 이전까지 모두 확인됨 → lastCheckedDay 갱신
    s = getChallengeState();
    if ((s.lastCheckedDay || 0) < daysPassed) {
      s.lastCheckedDay = daysPassed;
      saveChallengeState(s);
    }
  }

  // ── 현재 스테이지 완료 시 다음 스테이지로 ──
  s = getChallengeState();
  const stage = getCurrentStage(s);
  const checkins = s.checkins || [];
  if (checkins.length >= stage.days) {
    const stageIdx = CHALLENGE_STAGES.findIndex(c => c.id === s.id);
    const nextStage = CHALLENGE_STAGES[stageIdx + 1];
    if (nextStage) {
      const stageHistory = s.stageHistory || [];
      stageHistory.push({ id: s.id, startDate: s.startDate, checkins: s.checkins, completedAt: today });
      saveChallengeState({ id: nextStage.id, startDate: today, checkins: [], stageHistory });
    }
    // 30일도 완주하면 그냥 유지 (완주 상태 표시)
  }
}

function resetChallenge() {
  if (!confirm("챌린지를 초기화할까요? 7일부터 다시 시작돼요.")) return;
  localStorage.removeItem("grateful-challenge");
  ensureChallengeStarted();
  showToast("챌린지를 초기화했어요. 7일부터 다시 시작해요 🌱");
  render();
  if (document.getElementById("challengeOverlay")) showChallengeModal(); // 열려 있던 챌린지 화면도 새 상태로 갱신
}

// ══════════════════════════════════════════
// 챌린지 렌더 (7일→21일→30일 순차 자동 진행)
// ══════════════════════════════════════════
function renderChallenge() {
  syncChallengeWithHistory(); // 저장 기록 반영 & 빠진 날 감지
  const s = getChallengeState();
  const stage = getCurrentStage(s);

  const checkins  = s.checkins || [];
  const startDate = new Date(s.startDate + "T00:00:00");
  const today     = todayKey();
  const todayDate = new Date(today + "T00:00:00");
  const daysPassed = Math.max(0, Math.round((todayDate - startDate) / 86400000));
  const currentDay = Math.min(daysPassed + 1, stage.days);
  const doneCount  = checkins.length;
  const isDoneToday = checkins.includes(today);
  const isComplete  = doneCount >= stage.days;

  // ── 전체 여정 스테이지 표시 ──
  const stageLabels = CHALLENGE_STAGES.map((c, i) => {
    const currentStageIdx = CHALLENGE_STAGES.findIndex(x => x.id === s.id);
    const stageHistory = s.stageHistory || [];
    const isDone = stageHistory.some(h => h.id === c.id && h.completedAt);
    const isCur  = i === currentStageIdx;
    const locked = i > currentStageIdx;
    const bg = isDone ? "background:var(--terra);color:#fff;"
             : isCur  ? "background:var(--terra-dark);color:#fff;border:2px solid rgba(255,255,255,0.4);"
             : "background:rgba(255,255,255,0.15);color:rgba(255,255,255,0.5);";
    return `<div style="flex:1;text-align:center;padding:7px 4px;border-radius:12px;font-size:11px;font-weight:700;${bg}">
      ${isDone?"✓ ":""}${c.icon} ${c.days}일${isDone?" 완료":isCur?" 진행중":""}
    </div>`;
  }).join(`<div style="align-self:center;color:rgba(255,255,255,0.4);font-size:13px;padding:0 2px">›</div>`);

  // ── 히어로 카드 ──
  const pct = Math.round((doneCount / stage.days) * 100);

  const heroHtml = `
    <div class="challenge-hero">
      <div style="display:flex;gap:5px;margin-bottom:14px;">${stageLabels}</div>
      <div class="challenge-hero-label">${stage.icon} ${stage.name}</div>
      <div style="display:flex;align-items:baseline;gap:8px">
        <div class="challenge-hero-day">${doneCount}<span style="font-size:18px;opacity:0.7">/${stage.days}</span></div>
        <div style="font-size:13px;opacity:0.75">일 완료</div>
      </div>
      <div class="challenge-hero-title">${isComplete ? "🎉 단계 완주!" : (stage.themes[currentDay-1]?.title || "오늘의 감사")}</div>
      <div class="challenge-hero-desc">${
        isComplete
          ? (CHALLENGE_STAGES.findIndex(c=>c.id===s.id) < CHALLENGE_STAGES.length-1
              ? "대단해요! 다음 단계로 자동으로 넘어가요 🚀"
              : "🏆 모든 챌린지를 완주했어요!")
          : isDoneToday
            ? "✓ 오늘 감사 기록 완료! 내일도 기록해요"
            : (stage.themes[currentDay-1]?.desc || "오늘 감사 노트를 작성하면 자동으로 체크돼요")
      }</div>
      <div class="challenge-progress-bar"><div class="challenge-progress-fill" style="width:${pct}%"></div></div>
      <div class="challenge-progress-text">${pct}% 완료 · ${isComplete ? "완주!" : stage.days - doneCount + "일 남음"}</div>
    </div>`;

  // ── 오늘 상태 안내 ──
  const todayBanner = isDoneToday
    ? `<div style="display:flex;align-items:center;gap:10px;background:var(--green-bg);border:1.5px solid var(--green);border-radius:16px;padding:13px 16px;margin-bottom:13px;animation:fadeSlideUp 0.3s ease">
        <span style="font-size:22px">✅</span>
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--green)">오늘 기록 완료!</div>
          <div style="font-size:11.5px;color:var(--brown-light);margin-top:2px">감사 노트 저장과 동시에 자동으로 체크됐어요 ✦</div>
        </div>
      </div>`
    : `<div style="display:flex;align-items:center;gap:10px;background:var(--mood-bg);border:1.5px dashed var(--border);border-radius:16px;padding:13px 16px;margin-bottom:13px;cursor:pointer" onclick="document.getElementById('challengeOverlay')?.remove();setView('write')">
        <span style="font-size:22px">📝</span>
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--brown)">오늘 아직 기록 전이에요</div>
          <div style="font-size:11.5px;color:var(--brown-light);margin-top:2px">감사 노트를 저장하면 자동으로 체크돼요 → 탭해서 작성하기</div>
        </div>
      </div>`;

  // ── 도트 그리드 ──
  const gridDots = Array.from({length: stage.days}, (_, i) => {
    const d = new Date(startDate); d.setDate(startDate.getDate() + i);
    const k = localDateStr(d);
    const done = checkins.includes(k);
    const isToday = k === today;
    return `<div class="challenge-dot ${done?"done":""} ${isToday&&!done?"today-ch":""}" title="${i+1}일차">${i+1}</div>`;
  }).join("");

  const gridHtml = `
    <div class="card">
      <div class="card-label" style="margin-bottom:12px">진행 현황</div>
      <div class="challenge-grid">${gridDots}</div>
    </div>`;

  // ── 최근 5일 목록 ──
  const listItems = stage.themes.slice(0, Math.min(currentDay, stage.days)).reverse().slice(0, 5).map((theme, ri) => {
    const idx = Math.min(currentDay, stage.days) - 1 - ri;
    const d = new Date(startDate); d.setDate(startDate.getDate() + idx);
    const k = localDateStr(d);
    const done = checkins.includes(k);
    const isToday = k === today;
    return `
      <div class="challenge-list-item ${isToday?"active-day":""} ${idx > daysPassed?"locked":""}">
        <div class="challenge-list-num ${done?"done":""} ${isToday&&!done?"today-num":""}">${idx+1}</div>
        <div class="challenge-list-content">
          <div class="challenge-list-title">${theme.title}</div>
          <div class="challenge-list-desc">${done?"✅ 완료 (감사 노트 연동)":"📝 "+theme.desc}</div>
        </div>
      </div>`;
  }).join("");

  // ── 리셋 이력 ──
  const resets = (s.stageHistory||[]).filter(h=>h.reason && h.reason.startsWith("missed"));
  const resetHistHtml = resets.length > 0
    ? `<div style="text-align:center;margin-top:4px;margin-bottom:2px">
        <div style="font-size:11px;color:var(--brown-faint)">※ 빠진 날이 있어 총 ${resets.length}번 7일부터 재시작했어요</div>
      </div>` : "";

  const resetBtn = `
    <div style="text-align:center;margin-top:8px">
      <button onclick="resetChallenge()" style="background:transparent;border:none;font-size:12px;color:var(--brown-faint);cursor:pointer;font-family:inherit;text-decoration:underline">챌린지 초기화 (7일부터 다시 시작)</button>
    </div>`;

  return heroHtml + todayBanner + gridHtml + `<div class="card"><div class="card-label" style="margin-bottom:12px">일별 기록</div>${listItems}</div>` + resetHistHtml + resetBtn;
}

// ══════════════════════════════════════════
// 연간 리와인드
// ══════════════════════════════════════════
// 기록이 있는 연도 목록 (최신순)
function getRewindYears(h) {
  const ys = new Set();
  Object.keys(h || {}).forEach(k => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && h[k]?.gratitude?.some(Boolean)) ys.add(Number(k.slice(0, 4)));
  });
  return [...ys].sort((a, b) => b - a);
}
// 화면에 보여 줄 연도: 선택한 연도에 기록이 있으면 그 해, 없으면 기록이 있는 가장 최근 연도
// (새해 첫날 올해 기록이 아직 없어도 전년도 리와인드를 보여 준다)
function currentRewindYear(h) {
  const years = getRewindYears(h);
  if (years.includes(rewindYear)) return rewindYear;
  return years.length ? years[0] : new Date().getFullYear();
}
function renderRewind(h) {
  const years = getRewindYears(h);
  const yr = currentRewindYear(h);
  const yearStr = `${yr}-`;
  const yearDays = Object.keys(h).filter(k => k.startsWith(yearStr) && h[k]?.gratitude?.some(Boolean));

  if (yearDays.length === 0) return "";

  // 통계 계산
  const totalCount = yearDays.length;
  const totalGratitude = yearDays.reduce((sum, d) => sum + (h[d].gratitude?.filter(Boolean).length || 0), 0);

  // 월별 기록 수
  const monthCounts = Array(12).fill(0);
  yearDays.forEach(d => { const m = parseInt(d.split("-")[1]) - 1; monthCounts[m]++; });
  const maxMonth = Math.max(...monthCounts, 1);

  // 기분 통계
  const moodC = {};
  yearDays.forEach(d => { if (h[d].mood) moodC[h[d].mood] = (moodC[h[d].mood]||0)+1; });
  const topMoodEntry = Object.entries(moodC).sort((a,b) => b[1]-a[1])[0];
  const topMoodEmoji = topMoodEntry ? (MOODS.find(m => m.label === topMoodEntry[0])?.emoji || "—") : "—";

  // 가장 많이 기록한 달
  const bestMonthIdx = monthCounts.indexOf(Math.max(...monthCounts));
  const MONTHS = ["1월","2월","3월","4월","5월","6월","7월","8월","9월","10월","11월","12월"];

  // 월별 막대 차트
  const bars = monthCounts.map((cnt, i) => {
    const barH = cnt === 0 ? 3 : Math.round((cnt / maxMonth) * 44);
    return `<div class="rewind-bar-wrap">
      <div class="rewind-bar" style="height:${barH}px"></div>
      <div class="rewind-bar-label">${i+1}월</div>
    </div>`;
  }).join("");

  // 연도 선택 (기록이 있는 해로만 이동 — 버튼은 항상 보이게 두고 갈 곳이 없으면 비활성)
  const prevYear = years.find(y => y < yr);
  const nextYear = [...years].reverse().find(y => y > yr);
  const navStyle = 'style="opacity:0.3;pointer-events:none"';
  const yearNav = `
    <div class="rewind-header">
      <div class="rewind-title">✦ ${yr}년 리와인드</div>
      <div style="display:flex;gap:5px">
        <button class="rewind-year-btn" ${prevYear===undefined?"disabled "+navStyle:`onclick="moveRewindYear(-1)"`}>‹ ${prevYear ?? yr-1}</button>
        <button class="rewind-year-btn" ${nextYear===undefined?"disabled "+navStyle:`onclick="moveRewindYear(1)"`}>${nextYear ?? yr+1} ›</button>
      </div>
    </div>`;

  return `
    <div class="rewind-section">
      ${yearNav}
      <div class="rewind-cards">
        <div class="rewind-card">
          <div class="rewind-card-icon">📓</div>
          <div class="rewind-card-num">${totalCount}</div>
          <div class="rewind-card-label">기록한 날</div>
        </div>
        <div class="rewind-card">
          <div class="rewind-card-icon">✦</div>
          <div class="rewind-card-num">${totalGratitude}</div>
          <div class="rewind-card-label">총 감사 문장</div>
        </div>
        <div class="rewind-card">
          <div class="rewind-card-icon">${topMoodEmoji}</div>
          <div class="rewind-card-num">${topMoodEntry?.[1] || 0}</div>
          <div class="rewind-card-label">가장 많은 기분<br>${topMoodEntry?.[0] || "—"}</div>
        </div>
        <div class="rewind-card">
          <div class="rewind-card-icon">📅</div>
          <div class="rewind-card-num">${monthCounts[bestMonthIdx]}</div>
          <div class="rewind-card-label">최다 기록월<br>${MONTHS[bestMonthIdx]}</div>
        </div>
      </div>
      <div class="card" style="margin-top:9px">
        <div class="card-label" style="margin-bottom:10px">월별 기록</div>
        <div class="rewind-month-chart">${bars}</div>
      </div>
    </div>`;
}

function moveRewindYear(delta) {
  const h = getHistory();
  const years = getRewindYears(h);
  if (!years.length) return;
  const cur = currentRewindYear(h);
  // 기록이 있는 가장 가까운 해로만 이동한다 (기록 없는 해로 가서 섹션이 사라지는 것 방지)
  const target = delta < 0
    ? years.find(y => y < cur)
    : [...years].reverse().find(y => y > cur);
  if (target === undefined) return;
  rewindYear = target;
  render();
}

// ══════════════════════════════════════════
// 데이터 내보내기 / 가져오기
// ══════════════════════════════════════════
function exportData() {
  const data = {
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    history:   localStorage.getItem("grateful-history")   || "{}",
    challenge: localStorage.getItem("grateful-challenge") || "{}",
    nickname:  localStorage.getItem("grateful-nickname")  || "",
    reminder:  localStorage.getItem("grateful-reminder")  || "{}",
    theme:     localStorage.getItem("grateful-theme")     || "",
    font:      localStorage.getItem("grateful-font")      || "default",
    pattern:   localStorage.getItem("grateful-pattern")   || "none",
    prayer:    localStorage.getItem("grateful-prayer")    || "{}",
    shared:    localStorage.getItem("grateful-shared")   || "[]",
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  const date = localDateStr();
  a.href     = url;
  a.download = `grateful-backup-${date}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  // 설치형 앱(네이티브 브리지 window.GFNative)에서는 bridge.js 가 클릭을 가로채 파일로 저장하고,
  // 실제 저장이 끝난 뒤 네이티브가 토스트를 띄운다. 일반 브라우저에서만 여기서 알린다.
  if (!(window.GFNative && typeof window.GFNative.saveTextFile === "function")) {
    showToast("📦 기록을 내보냈어요!");
  }
}

function importData() {
  const input = document.getElementById("importFileInput");
  if (!input || !input.files || !input.files[0]) return;

  const file = input.files[0];
  const reader = new FileReader();

  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);

      // ── 형식 감지 ──
      let imported = {};

      if (data["grateful-users"]) {
        // Firebase 내보내기 형식: { "grateful-users": { "닉네임": { history: {...} } } }
        const usersNode = data["grateful-users"];
        const nick = localStorage.getItem("grateful-nickname") || "";
        const encNick = nick.replace(/[.#$[\]\/]/g, "_").trim() || "user";
        const userNode = usersNode[encNick] || usersNode[Object.keys(usersNode)[0]];
        if (!userNode || !userNode.history) throw new Error("Firebase 내보내기에 history가 없어요.");
        for (const [date, entry] of Object.entries(userNode.history)) {
          if (!isValidDateKey(date) || !entry || typeof entry !== "object") continue; // 날짜 형식이 아닌 키는 무시
          imported[date] = { ...entry, gratitude: normalizeGratitude(entry.gratitude) };
        }
      } else if (data.history) {
        // 앱 백업 형식: { history: "...(stringified)..." }
        const raw = JSON.parse(data.history);
        for (const [date, entry] of Object.entries(raw)) {
          if (!isValidDateKey(date) || !entry || typeof entry !== "object") continue; // 날짜 형식이 아닌 키는 무시
          imported[date] = { ...entry, gratitude: normalizeGratitude(entry.gratitude) };
        }
      } else {
        throw new Error("올바른 백업 파일이 아니에요.");
      }

      // 기존 기록과 합치기 (덮어쓰지 않고 병합)
      const existing = JSON.parse(localStorage.getItem("grateful-history") || "{}");
      // 같은 날짜가 양쪽에 있으면 updatedAt 이 더 최신인 쪽을 유지 (같거나 알 수 없으면 현재 기기 기록 우선)
      const merged   = { ...imported };
      Object.keys(existing).forEach(k => {
        const cur = existing[k], inc = imported[k];
        if (!inc || ((cur && cur.updatedAt) || 0) >= ((inc && inc.updatedAt) || 0)) merged[k] = cur;
      });

      const importedCount = Object.keys(imported).length;
      const mergedCount   = Object.keys(merged).length;

      localStorage.setItem("grateful-history", JSON.stringify(merged));

      // 챌린지·닉네임은 현재 값이 없을 때만 가져오기
      if (!localStorage.getItem("grateful-challenge") && data.challenge)
        localStorage.setItem("grateful-challenge", data.challenge);
      if (!localStorage.getItem("grateful-nickname") && data.nickname)
        localStorage.setItem("grateful-nickname", data.nickname);
      if (!localStorage.getItem("grateful-reminder") && data.reminder)
        localStorage.setItem("grateful-reminder", data.reminder);
      // 테마·폰트·패턴: 현재 값이 없을 때만 복원
      if (!localStorage.getItem("grateful-theme") && data.theme)
        localStorage.setItem("grateful-theme", data.theme);
      if (data.font && data.font !== "default") {
        localStorage.setItem("grateful-font", data.font);
        applyFont(data.font);
      }
      if (data.pattern && data.pattern !== "none") {
        localStorage.setItem("grateful-pattern", data.pattern);
        applyPattern(data.pattern);
      }
      // 기도노트 복원
      if (data.prayer) {
        try {
          const existingPrayer = JSON.parse(localStorage.getItem("grateful-prayer") || "{}");
          const importedPrayer = JSON.parse(data.prayer);
          // 안전한 id 형식의 기도만 가져온다 (DOM id·onclick 인자로 쓰이므로)
          const safeImported = {};
          if (importedPrayer && typeof importedPrayer === "object") {
            for (const [id, p] of Object.entries(importedPrayer)) {
              if (!isSafePrayerId(id) || !p || typeof p !== "object") continue;
              safeImported[id] = { ...p, id };
            }
          }
          const mergedPrayer = { ...safeImported, ...existingPrayer };
          localStorage.setItem("grateful-prayer", JSON.stringify(mergedPrayer));
        } catch(e) { /* 무시 */ }
      }

      // shared 복원
      if (data.shared) {
        try {
          const existShared = getSharedKeys();
          const impShared   = JSON.parse(data.shared);
          const merged = [...new Set([...existShared, ...impShared])];
          localStorage.setItem("grateful-shared", JSON.stringify(merged));
          sharedToday = merged.includes(todayKey());
        } catch(e) { /* 무시 */ }
      }
      // input 초기화
      input.value = "";

      showToast(`✅ ${importedCount}일 가져옴 → 총 ${mergedCount}일`);

      // 상태 재초기화 후 렌더
      histCalYear  = new Date().getFullYear();
      histCalMonth = new Date().getMonth();
      histSelectedDate = todayKey();
      _streakCache = null; // 가져온 기록 반영 위해 캐시 무효화
      updateStreak();
      syncChallengeWithHistory();
      render();

      // ✅ 수정: 가져온 기록을 Firebase에도 업로드 (닉네임 있을 때)
      if (firebaseReady && userRef) {
        loadHistoryFromCloud().then(() => startUserHistoryListener());
      }

    } catch(err) {
      input.value = "";
      showToast("❌ 파일을 읽지 못했어요: " + err.message);
    }
  };

  reader.onerror = () => {
    input.value = "";
    showToast("❌ 파일 읽기 실패");
  };

  reader.readAsText(file);
}

// ══════════════════════════════════════════
// XSS 방지
// ══════════════════════════════════════════
function escHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;").replace(/'/g,"&#039;");
}

// 백업·외부 데이터의 날짜 키는 YYYY-MM-DD(실재 날짜)만 받는다 — 속성·핸들러에도 쓰이는 값이라 검증한다
function isValidDateKey(k) {
  if (typeof k !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = k.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
// 기도 id — DOM id·핸들러 인자에 쓰이므로 안전한 문자만 허용
function isSafePrayerId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}


// ══════════════════════════════════════════
// 🙏 기도노트 — 데이터
// ══════════════════════════════════════════
const PRAYER_CATS = ["개인","가족","교회","감사","중보기도"];

function getPrayers() {
  try { return JSON.parse(localStorage.getItem("grateful-prayer") || "{}"); } catch { return {}; }
}
function savePrayers(p) {
  localStorage.setItem("grateful-prayer", JSON.stringify(p));
}

// ── 기도 클라우드 동기화 ──
// 클라우드에서 한 번이라도 확인(또는 업로드)된 기도 ID.
// '클라우드에 없는 로컬 기도'가 (다른 기기에서 지워진 것)인지 (아직 올라가지 않은 것)인지 구분하는 기준이다.
const PRAYER_SEEN_KEY = "grateful-prayer-cloudids";
function getPrayerSeen() {
  try { return new Set(JSON.parse(localStorage.getItem(PRAYER_SEEN_KEY) || "[]")); } catch { return new Set(); }
}
function savePrayerSeen(set) {
  try { localStorage.setItem(PRAYER_SEEN_KEY, JSON.stringify([...set])); } catch (_) {}
}

async function syncPrayerToCloud(id, prayer) {
  const nick = getNickname();
  if (!nick) return;
  const path = `grateful-users/${encodeNick(nick)}/prayers/${id}`;
  if (!firebaseReady || !prayerRef) { enqueueSync(path, prayer, "set"); return; }
  try {
    await prayerRef.child(id).set(prayer);
    const seen = getPrayerSeen(); seen.add(id); savePrayerSeen(seen);
  } catch(e) {
    console.warn("기도 클라우드 저장 실패:", e);
    enqueueSync(path, prayer, "set");
  }
}

async function deletePrayerFromCloud(id) {
  const nick = getNickname();
  if (!nick) return;
  const path = `grateful-users/${encodeNick(nick)}/prayers/${id}`;
  if (!firebaseReady || !prayerRef) { enqueueSync(path, null, "remove"); return; }
  try {
    await prayerRef.child(id).remove();
  } catch(e) {
    console.warn("기도 클라우드 삭제 실패:", e);
    enqueueSync(path, null, "remove");
  }
}

// 방금 로컬에서 생성된 항목(아직 클라우드 업로드 중일 수 있음)은 이 시간(ms) 동안
// 클라우드에 없어도 삭제로 간주하지 않고 보존한다.
const PRAYER_DELETE_GRACE_MS = 15000;

async function loadPrayersFromCloud() {
  if (!firebaseReady || !prayerRef) return;
  try {
    const snap = await prayerRef.once("value");
    const cloudPrayers = snap.exists() ? snap.val() : {};
    const local = getPrayers();
    const seen = getPrayerSeen();
    // 클라우드 우선 병합 (updatedAt, 없으면 createdAt 기준)
    const vTs = p => (p && (p.updatedAt || p.createdAt)) || 0;
    const merged = {};
    Object.keys(cloudPrayers).forEach(id => {
      const cp = cloudPrayers[id];
      if (!isSafePrayerId(id) || !cp || typeof cp !== "object") return; // 안전하지 않은 id는 무시
      seen.add(id);
      merged[id] = (local[id] && vTs(local[id]) > vTs(cp)) ? local[id] : cp;
    });
    // 클라우드에 없는 로컬 기도:
    //  - 이전에 클라우드에서 확인된 적 있으면 → 다른 기기에서 지운 것이므로 로컬에서도 제거 (방금 만든 항목은 유예)
    //  - 한 번도 올라간 적 없으면(가져오기·이름 변경·오프라인 작성) → 지우지 말고 클라우드로 업로드
    const toUpload = [];
    Object.keys(local).forEach(id => {
      if (!cloudPrayers[id] && !merged[id]) {
        const age = Date.now() - (local[id].createdAt || 0);
        if (!seen.has(id)) { merged[id] = local[id]; toUpload.push(id); }
        else if (age < PRAYER_DELETE_GRACE_MS) merged[id] = local[id];
      }
    });
    savePrayers(merged);
    for (const id of toUpload) {
      try { await prayerRef.child(id).set(merged[id]); seen.add(id); } catch(_) {}
    }
    savePrayerSeen(seen);
    if (currentView === "prayer") render();
  } catch(e) { console.warn("기도 클라우드 로드 실패:", e); }
}

function startPrayerListener() {
  if (!firebaseReady || !prayerRef) return;
  if (prayerListener) { prayerRef.off("value", prayerListener); prayerListener = null; }
  prayerListener = prayerRef.on("value", snap => {
    const cloudPrayers = snap.exists() ? snap.val() : {};
    const local = getPrayers();
    const seen = getPrayerSeen();
    let changed = false;
    const merged = {};
    const vTs = p => (p && (p.updatedAt || p.createdAt)) || 0;
    Object.keys(cloudPrayers).forEach(id => {
      const cp = cloudPrayers[id];
      if (!isSafePrayerId(id) || !cp || typeof cp !== "object") return; // 안전하지 않은 id는 무시
      seen.add(id);
      if (!local[id] || vTs(cp) > vTs(local[id])) {
        merged[id] = cp; changed = true;
      } else {
        merged[id] = local[id];
      }
    });
    // 클라우드에서 삭제된 항목은 로컬에서도 제거 (방금 만든 항목은 유예).
    // 클라우드에 올라간 적 없는 로컬 기도는 지우지 않고 업로드한다.
    Object.keys(local).forEach(id => {
      if (!cloudPrayers[id]) {
        const age = Date.now() - (local[id].createdAt || 0);
        if (!seen.has(id)) {
          merged[id] = local[id];
          prayerRef.child(id).set(local[id]).then(() => { const s2 = getPrayerSeen(); s2.add(id); savePrayerSeen(s2); }).catch(() => {});
        }
        else if (age < PRAYER_DELETE_GRACE_MS) merged[id] = local[id];
        else changed = true;
      }
    });
    savePrayerSeen(seen);
    if (changed) {
      savePrayers(merged);
      if (currentView === "prayer") render();
    }
  });
}

function genPrayerId() {
  return "p" + Date.now() + Math.random().toString(36).slice(2,6);
}


// ══════════════════════════════════════════
// 🙏 기도 수정
// ══════════════════════════════════════════
function editPrayer(id) {
  prayerEditId = id;
  render(); // 수정 모드로 재렌더
}

function cancelPrayerEdit() {
  prayerEditId = null;
  render();
}

async function savePrayerEdit(id) {
  // 수정 중인 카드 안에서만 값을 읽는다 (id를 DOM id로 쓰지 않아 안전)
  const card      = document.querySelector(".prayer-card.editing");
  const titleEl   = card ? card.querySelector(".pedit-title") : null;
  const contentEl = card ? card.querySelector(".pedit-content") : null;
  const catBtns   = card ? card.querySelectorAll(".prayer-edit-cats .prayer-cat-btn") : [];

  const title   = (titleEl?.value || "").trim();
  const content = (contentEl?.value || "").trim();
  if (!title) { showToast("기도 제목을 입력해주세요 🙏"); return; }

  let cat = "개인";
  catBtns.forEach(b => { if (b.classList.contains("sel")) cat = b.dataset.cat; });

  const prayers = getPrayers();
  if (!prayers[id]) return;
  prayers[id] = { ...prayers[id], title, content, category: cat, updatedAt: Date.now() };
  savePrayers(prayers);
  await syncPrayerToCloud(id, prayers[id]);

  prayerEditId = null;
  showToast("기도 제목을 수정했어요 ✦");
  render();
}

function addPrayer() {
  const titleEl   = document.getElementById("prayerTitle");
  const contentEl = document.getElementById("prayerContent");
  const title   = (titleEl?.value || "").trim();
  const content = (contentEl?.value || "").trim();
  if (!title) { showToast("기도 제목을 입력해주세요 🙏"); return; }

  // 선택된 카테고리
  const catBtns = document.querySelectorAll(".prayer-cat-btn");
  let cat = "개인";
  catBtns.forEach(b => { if (b.classList.contains("sel")) cat = b.dataset.cat; });

  const prayers = getPrayers();
  const id = genPrayerId();
  prayers[id] = { id, title, content, category: cat,
                  answered: false, answeredAt: null,
                  date: todayKey(), createdAt: Date.now(), updatedAt: Date.now() };
  savePrayers(prayers);
  syncPrayerToCloud(id, prayers[id]);  // ← 클라우드 업로드
  if (titleEl) titleEl.value = "";
  if (contentEl) contentEl.value = "";
  // 카테고리 기본으로 리셋
  catBtns.forEach(b => { b.classList.toggle("sel", b.dataset.cat === "개인"); });
  showToast("기도 제목을 기록했어요 🙏");
  render();
}

function markAnswered(id) {
  const prayers = getPrayers();
  if (!prayers[id]) return;
  prayers[id].answered = true;
  prayers[id].answeredAt = Date.now();
  prayers[id].updatedAt = Date.now();
  savePrayers(prayers);
  syncPrayerToCloud(id, prayers[id]);  // ← 클라우드 업데이트
  showToast("✅ 응답받은 기도로 표시했어요!");
  render();
}

function deletePrayer(id) {
  const prayers = getPrayers();
  if (!prayers[id]) return;
  if (!confirm("이 기도 기록을 삭제할까요?")) return;
  delete prayers[id];
  savePrayers(prayers);
  deletePrayerFromCloud(id);  // ← 클라우드 삭제
  showToast("삭제했어요.");
  render();
}

function setPrayerFilter(f) {
  prayerFilter = f;
  render();
}

function setPrayerPeriodFilter(period) {
  if (period === "week") prayerWeekOffset = 0; // 주별 탭 진입 시 이번 주로 리셋
  prayerPeriodFilter = period;
  render();
}

function getPrayerWeekRange(offset) {
  const today = new Date();
  const dow = today.getDay(); // 0=일
  const sun = new Date(today);
  sun.setDate(today.getDate() - dow + offset * 7);
  sun.setHours(0, 0, 0, 0);
  const sat = new Date(sun);
  sat.setDate(sun.getDate() + 6);
  return { start: localDateStr(sun), end: localDateStr(sat) };
}

function movePrayerWeek(delta) {
  // 미래 주 이동 차단
  if (delta > 0 && prayerWeekOffset >= 0) return;
  prayerWeekOffset += delta;
  render();
}

function applyPrayerRange() {
  const s = document.getElementById("prayerRangeStart");
  const e = document.getElementById("prayerRangeEnd");
  if (s) prayerRangeStart = s.value;
  if (e) prayerRangeEnd   = e.value;
  render();
}

function selectPrayerCat(cat) {
  document.querySelectorAll(".prayer-cat-btn").forEach(b => {
    b.classList.toggle("sel", b.dataset.cat === cat);
  });
}

// ── 챌린지 컴팩트 (기록 탭용) ──
function renderChallengeCompact() {
  const s = getChallengeState();
  const stage = getCurrentStage(s);
  const checkins = s.checkins || [];
  const pct = Math.round((checkins.length / stage.days) * 100);
  const isDoneToday = checkins.includes(todayKey());
  return `
    <div class="challenge-compact-bar" onclick="showChallengeModal()">
      <div>
        <div class="challenge-compact-label">${stage.icon} ${stage.name}</div>
        <div class="challenge-compact-sub">${isDoneToday?"✓ 오늘 체크 완료!":checkins.length+"/"+stage.days+"일 완료"}</div>
      </div>
      <div class="challenge-compact-pct">${pct}%</div>
    </div>`;
}

// 챌린지 상세 모달 (간단)
function showChallengeModal() {
  // 기존 오버레이 제거 (중복 방지)
  const existing = document.getElementById("challengeOverlay");
  if (existing) existing.remove();
  const overlay = document.createElement("div");
  overlay.id = "challengeOverlay";
  overlay.style.cssText = "position:fixed;inset:0;z-index:200;background:var(--overlay-bg);display:flex;flex-direction:column;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:max(20px,env(safe-area-inset-top)) 0 40px;";
  overlay.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:0 20px 14px;position:sticky;top:0;background:var(--header-bg);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--border);z-index:1">
      <div style="font-family:'DM Serif Display',serif;font-size:17px;color:var(--ink)">📅 챌린지</div>
      <button onclick="document.getElementById('challengeOverlay').remove()" style="background:var(--surface);border:1.5px solid var(--border);border-radius:50%;width:36px;height:36px;font-size:18px;cursor:pointer;color:var(--ink-soft);">✕</button>
    </div>
    <div style="padding:16px 16px 0">${renderChallenge()}</div>`;
  document.body.appendChild(overlay);
}

// ══════════════════════════════════════════
// 🙏 기도노트 — 렌더
// ══════════════════════════════════════════
function renderPrayer() {
  const prayers = getPrayers();
  const all = Object.values(prayers).sort((a,b) => b.createdAt - a.createdAt);
  const active   = all.filter(p => !p.answered);
  const answered = all.filter(p => p.answered);
  let display  = prayerFilter === "answered" ? answered : active;

  // 기간 필터 적용 (date 필드 기준: "YYYY-MM-DD")
  if (prayerPeriodFilter === "week") {
    const range = getPrayerWeekRange(prayerWeekOffset);
    display = display.filter(p => (p.date || "") >= range.start && (p.date || "") <= range.end);
  } else if (prayerPeriodFilter === "month") {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
    display = display.filter(p => (p.date || "").startsWith(ym));
  } else if (prayerPeriodFilter === "range" && prayerRangeStart && prayerRangeEnd) {
    display = display.filter(p => (p.date||"") >= prayerRangeStart && (p.date||"") <= prayerRangeEnd);
  }

  const stats = `
    <div class="prayer-hero">
      <span class="prayer-hero-emoji">🙏</span>
      <div class="prayer-hero-title">기도노트</div>
      <div class="prayer-hero-sub">하나님께 올려드리는<br>기도 제목을 기록해요</div>
      <div class="prayer-hero-stats">
        <div class="prayer-stat">
          <div class="prayer-stat-num">${active.length}</div>
          <div class="prayer-stat-label">기도 중</div>
        </div>
        <div class="prayer-stat">
          <div class="prayer-stat-num">${answered.length}</div>
          <div class="prayer-stat-label">응답받음</div>
        </div>
        <div class="prayer-stat">
          <div class="prayer-stat-num">${all.length}</div>
          <div class="prayer-stat-label">전체</div>
        </div>
      </div>
    </div>`;

  // 입력 폼
  const form = `
    <div class="prayer-form-card">
      <div class="prayer-form-label">새 기도 제목</div>
      <div class="prayer-cat-row">
        ${PRAYER_CATS.map(c =>
          '<button class="prayer-cat-btn ' + (c==="개인"?"sel":"") + '" data-cat="' + c + '" onclick="selectPrayerCat(\'' + c + '\')">' + c + '</button>'
        ).join("")}
      </div>
      <input class="prayer-input" id="prayerTitle" type="text" placeholder="기도 제목을 적어요" maxlength="60" />
      <textarea class="prayer-textarea" id="prayerContent" rows="3" placeholder="구체적인 기도 내용 (선택)"></textarea>
      <button class="prayer-add-btn" onclick="addPrayer()">🙏 기도 제목 올리기</button>
    </div>`;

  // 기도중/응답받음 탭
  const filterRow = `
    <div class="prayer-filter-row">
      <button class="prayer-filter-btn ${prayerFilter==="active"?"active":""}" onclick="setPrayerFilter('active')">🙏 기도 중 (${active.length})</button>
      <button class="prayer-filter-btn ${prayerFilter==="answered"?"active":""}" onclick="setPrayerFilter('answered')">✅ 응답받음 (${answered.length})</button>
    </div>`;

  // 기간 필터
  // 기간 필터
  const periodBtns = ["week","month","range","all"].map((p,i) => {
    const labels = ["주별","월별","기간","전체"];
    return `<button class="prayer-period-btn ${prayerPeriodFilter===p?"active":""}" onclick="setPrayerPeriodFilter('${p}')">${labels[i]}</button>`;
  }).join("");

  // 주별 네비게이션 UI
  let weekNavHtml = "";
  if (prayerPeriodFilter === "week") {
    const range = getPrayerWeekRange(prayerWeekOffset);
    const weekLabel = formatWeekRangeLabel(range.start, range.end, true);
    const canNext = prayerWeekOffset < 0;
    weekNavHtml = `
      <div class="prayer-week-nav">
        <button class="prayer-week-btn" onclick="movePrayerWeek(-1)">‹ 이전</button>
        <span class="prayer-week-label">${weekLabel}</span>
        <button class="prayer-week-btn ${canNext?"":"disabled"}" onclick="movePrayerWeek(1)" ${canNext?"":"disabled"}>다음 ›</button>
      </div>`;
  }

  const rangeInputs = prayerPeriodFilter === "range" ? `
    <div class="prayer-range-row">
      <input type="date" id="prayerRangeStart" class="feed-date-input" value="${prayerRangeStart}">
      <span style="color:var(--ink-faint);font-size:13px">~</span>
      <input type="date" id="prayerRangeEnd" class="feed-date-input" value="${prayerRangeEnd}">
      <button class="feed-range-apply" onclick="applyPrayerRange()">적용</button>
    </div>` : "";

  const periodFilter = `
    <div class="prayer-period-section">
      <div class="prayer-period-label">📅 기간</div>
      <div class="prayer-period-row">${periodBtns}</div>
      ${weekNavHtml}
      ${rangeInputs}
    </div>`;

  // 카드 목록
  let cards = "";
  if (display.length === 0) {
    cards = `<div class="prayer-empty">
      ${prayerFilter === "answered"
        ? "아직 응답받은 기도가 없어요.<br>기도하고 응답받으면 여기 표시돼요 🌿"
        : "등록된 기도 제목이 없어요.<br>위에서 기도 제목을 적어 올려보세요 🙏"}
    </div>`;
  } else {
    cards = display.map(p => {
      const dateStr = formatDateShort(p.date);
      const isEditing = (prayerEditId === p.id);

      // ── 수정 모드 ──
      if (isEditing) {
        const catRow = PRAYER_CATS.map(c =>
          '<button class="prayer-cat-btn ' + (c === p.category ? 'sel' : '') + '" data-cat="' + c + '" ' +
          'onclick="this.closest(\'.prayer-edit-cats\').querySelectorAll(\'.prayer-cat-btn\').forEach(b=>b.classList.remove(\'sel\')); this.classList.add(\'sel\')">' + c + '</button>'
        ).join("");
        return `
          <div class="prayer-card editing" data-id="${escHtml(p.id)}">
            <div class="prayer-form-label" style="margin-bottom:8px">기도 제목 수정</div>
            <div class="prayer-edit-cats prayer-cat-row" style="margin-bottom:10px">
              ${catRow}
            </div>
            <input class="prayer-input pedit-title" type="text"
              value="${escHtml(p.title)}" maxlength="60" placeholder="기도 제목" />
            <textarea class="prayer-textarea pedit-content" rows="3"
              placeholder="구체적인 기도 내용 (선택)">${escHtml(p.content || "")}</textarea>
            <div style="display:flex;gap:8px;margin-top:4px">
              <button class="prayer-add-btn" style="flex:1" data-id="${escHtml(p.id)}" onclick="savePrayerEdit(this.dataset.id)">✓ 저장</button>
              <button class="prayer-del-btn" style="padding:12px 18px;border-radius:14px" onclick="cancelPrayerEdit()">취소</button>
            </div>
          </div>`;
      }

      // ── 일반 보기 모드 ──
      const contentHtml = p.content
        ? `<div class="prayer-card-content">${escHtml(p.content)}</div>` : "";
      const pidAttr = escHtml(p.id);
      const footer = p.answered
        ? `<div class="prayer-card-footer">
            <span class="prayer-answered-tag">✅ 응답받음 · ${p.answeredAt ? formatDateShort(localDateStr(new Date(p.answeredAt))) : ""}</span>
            <button class="prayer-del-btn" data-id="${pidAttr}" onclick="deletePrayer(this.dataset.id)">삭제</button>
          </div>`
        : `<div class="prayer-card-footer">
            <button class="prayer-answered-btn" data-id="${pidAttr}" onclick="markAnswered(this.dataset.id)">✅ 응답됨</button>
            <button class="prayer-del-btn" data-id="${pidAttr}" onclick="editPrayer(this.dataset.id)">✏️ 수정</button>
            <button class="prayer-del-btn" data-id="${pidAttr}" onclick="deletePrayer(this.dataset.id)">삭제</button>
          </div>`;
      return `
        <div class="prayer-card ${p.answered?"answered":""}" data-id="${pidAttr}">
          <div class="prayer-card-top">
            <span class="prayer-card-cat">${escHtml(p.category)}</span>
            <span class="prayer-card-date">${dateStr}</span>
          </div>
          <div class="prayer-card-title">${escHtml(p.title)}</div>
          ${contentHtml}
          ${footer}
        </div>`;
    }).join("");
  }

  return stats + form + filterRow + periodFilter + cards;
}


// ══════════════════════════════════════════
// 공유 버튼 상태 갱신 (DOM 직접 업데이트)
// render()와 독립적으로 항상 정확한 상태 유지
// ══════════════════════════════════════════
function updateShareBtn() { updateActionBtn(); } // 하위 호환
function updateActionBtn() {
  const btn = document.getElementById("actionMainBtn");
  if (!btn) return;
  const alreadyShared = sharedToday || getSharedKeys().includes(todayKey());
  if (!saved) {
    // 수정한 내용이 있으면 공유한 날이어도 먼저 저장할 수 있어야 한다
    btn.textContent = "저장하기";
    btn.className = "action-main-btn state-save";
    btn.disabled = false;
  } else if (alreadyShared) {
    btn.textContent = "✦ 오늘 그룹에 공유됨";
    btn.className = "action-main-btn state-shared";
    btn.disabled = true;
  } else {
    btn.textContent = "🌿 그룹에 공유하기";
    btn.className = "action-main-btn state-share";
    btn.disabled = false;
  }
}

// 통합 액션 버튼 클릭
function onActionBtnClick() {
  const alreadyShared = sharedToday || getSharedKeys().includes(todayKey());

  if (!saved) {
    // 저장하기 모드 (공유한 날 수정한 내용도 저장 가능)
    saveToday();
    return;
  }
  if (alreadyShared) { showToast("오늘은 이미 공유했어요 ✦"); return; }

  // 공유하기 모드
  state.gratitude.forEach((_, i) => {
    const ta = document.getElementById(`gtext${i}`);
    if (ta) state.gratitude[i] = ta.value;
  });
  const noteEl = document.getElementById("noteText");
  if (noteEl) state.note = noteEl.value.trim();

  const hasContent = state.gratitude.some(g => g && g.trim());
  if (!hasContent) { showToast("감사한 내용을 먼저 입력해주세요 ✦"); return; }

  if (!firebaseReady) { showToast("Firebase 연결 중이에요. 잠시 후 다시 시도해주세요 🌿"); return; }

  openShareModal();
}

// 하위 호환
function onShareBtnClick() { onActionBtnClick(); }

// ══════════════════════════════════════════
// 그룹 공유 — localStorage 키 관리
// ══════════════════════════════════════════
function getSharedKeys() {
  try { return JSON.parse(localStorage.getItem("grateful-shared") || "[]"); } catch { return []; }
}
function addSharedKey(dateKey) {
  const keys = getSharedKeys();
  if (!keys.includes(dateKey)) {
    keys.push(dateKey);
    localStorage.setItem("grateful-shared", JSON.stringify(keys));
  }
}
function removeSharedKey(dateKey) {
  const keys = getSharedKeys();
  if (keys.includes(dateKey)) {
    localStorage.setItem("grateful-shared", JSON.stringify(keys.filter(k => k !== dateKey)));
  }
}

// ══════════════════════════════════════════
// 그룹 피드 동기 수정·삭제 — 날짜 ↔ 내 피드 글 키(feedKey)
// 공유할 때 feedRef.push()가 돌려준 key를 날짜별로 저장해 두었다가,
// 그 날 일기를 고치거나 지우면 같은 피드 글도 함께 고치거나 지운다.
// ══════════════════════════════════════════
const SHARED_FEED_KEYS_KEY = "grateful-shared-keys"; // { "YYYY-MM-DD": "feedKey" }

function getSharedFeedKeys() {
  try {
    const m = JSON.parse(localStorage.getItem(SHARED_FEED_KEYS_KEY) || "{}");
    return (m && typeof m === "object" && !Array.isArray(m)) ? m : {};
  } catch { return {}; }
}
function saveSharedFeedKeys(m) {
  try { localStorage.setItem(SHARED_FEED_KEYS_KEY, JSON.stringify(m)); } catch (_) {}
}
function getSharedFeedKey(dateKey) { return getSharedFeedKeys()[dateKey] || ""; }
function setSharedFeedKey(dateKey, feedKey) {
  if (!dateKey || !feedKey) return;
  const m = getSharedFeedKeys();
  if (m[dateKey] === feedKey) return;
  m[dateKey] = feedKey;
  saveSharedFeedKeys(m);
}
function removeSharedFeedKey(dateKey) {
  const m = getSharedFeedKeys();
  if (Object.prototype.hasOwnProperty.call(m, dateKey)) { delete m[dateKey]; saveSharedFeedKeys(m); }
}

// 이 피드 항목이 내 글인지 — 익명 공유도 origNick에는 늘 내 실명이 남는다
function isMyFeedEntry(e, myNick) {
  if (!e || !myNick) return false;
  return e.origNick === myNick || (!e.anon && e.nickname === myNick);
}

// 메모리의 피드 목록에서 그 날짜의 내 글 중 가장 최근 것
function findMyFeedKeyInMemory(dateKey, myNick) {
  const cands = (feedEntries || []).filter(e => e && e.id && e.date === dateKey && isMyFeedEntry(e, myNick));
  if (!cands.length) return "";
  cands.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return cands[0].id;
}

// 서버에서 그 날짜(timestamp 색인 범위)의 내 글을 찾는다 — 예전 버전에서 공유해 feedKey를 모를 때
async function findMyFeedKeyOnServer(dateKey, myNick) {
  if (!feedRef) return "";
  try {
    const start = new Date(dateKey + "T00:00:00").getTime();
    const end   = start + 86400000 - 1;
    const snap  = await feedRef.orderByChild("timestamp").startAt(start).endAt(end).once("value");
    let best = "", bestTs = -1;
    snap.forEach(child => {
      const v = child.val() || {};
      const ts = v.timestamp || 0;
      if (v.date === dateKey && isMyFeedEntry(v, myNick) && ts >= bestTs) { bestTs = ts; best = child.key; }
    });
    return best;
  } catch (err) {
    console.warn("피드 글 찾기 실패:", err);
    return "";
  }
}

// 날짜에 연결된 내 피드 글 키 — 저장된 키 → 메모리 → 서버 순으로 찾고, 찾으면 저장해 둔다
async function resolveFeedKeyForDate(dateKey) {
  const myNick = getNickname();
  if (!dateKey || !myNick) return "";
  const known = getSharedFeedKey(dateKey);
  if (known) return known;
  let key = findMyFeedKeyInMemory(dateKey, myNick);
  if (!key) key = await findMyFeedKeyOnServer(dateKey, myNick);
  if (key) setSharedFeedKey(dateKey, key);
  return key;
}

// 일기 저장/수정 → 공유한 날이면 그룹 피드의 내 글도 같은 내용으로 고친다
async function syncFeedFromDiary(dateKey, entry, opts) {
  const o = opts || {};
  try {
    if (!dateKey || !entry) return { status: "none" };
    if (!getNickname()) return { status: "none" };
    // 그룹에 공유한 적 있는 날짜만 (예전 버전에서 공유한 날도 grateful-shared에 남아 있다)
    if (!getSharedKeys().includes(dateKey) && !getSharedFeedKey(dateKey)) return { status: "none" };

    const items = (entry.gratitude || []).map(g => (g || "").trim()).filter(Boolean);
    if (!items.length && !o.moodOnly) return { status: "none" }; // 감사 항목이 없으면 피드 글을 비우지 않는다

    const feedKey = await resolveFeedKeyForDate(dateKey);
    if (!feedKey) return { status: "none" };

    const payload = {};
    if (!o.moodOnly) {
      payload.gratitude = items;
      payload.note      = entry.note || "";
      payload.tags      = normalizeTags(entry.tags); // 카테고리(태그)
    }
    payload.mood      = entry.mood ?? null;
    payload.updatedAt = Date.now();

    // 다른 기기에서 이미 지운 피드 글이면 update()가 일부 필드만 있는 유령 글을 만들 수 있으니 확인 후 그만둔다
    if (firebaseReady && feedRef) {
      try {
        const snap = await feedRef.child(feedKey).once("value");
        if (snap && typeof snap.exists === "function" && !snap.exists()) {
          removeSharedFeedKey(dateKey);
          removeSharedKey(dateKey);
          if (dateKey === todayKey()) { sharedToday = false; updateShareBtn(); }
          return { status: "gone", feedKey };
        }
      } catch (_) { /* 확인 실패 시 그대로 진행 */ }
    }

    const path = "grateful-feed/" + feedKey;
    if (!firebaseReady || !feedRef) {
      enqueueSync(path, payload, "update"); // 오프라인이면 재시도 큐에 (전체 set이 아닌 update — 남의 글/리액션 보존)
      return { status: "queued", feedKey };
    }
    try {
      await feedRef.child(feedKey).update(payload);
      // 리스너 응답을 기다리지 않고 메모리 목록에도 바로 반영
      const idx = feedEntries.findIndex(e => e.id === feedKey);
      if (idx >= 0) {
        feedEntries[idx] = { ...feedEntries[idx], ...payload };
        if (currentView === "feed") render();
      }
      return { status: "updated", feedKey };
    } catch (err) {
      console.warn("피드 글 수정 실패:", err);
      if (!isPermissionError(err)) {
        enqueueSync(path, payload, "update");
        return { status: "queued", feedKey };
      }
      return { status: "failed", feedKey };
    }
  } catch (err) {
    console.warn("피드 동기 수정 오류:", err);
    return { status: "none" };
  }
}

// 날짜별 일기를 지우면 → 그 날짜에 내가 올린 피드 글도 함께 지운다 (오프라인이면 재시도 큐에)
async function removeFeedPostsForDate(dateKey) {
  const myNick = getNickname();
  const keys = new Set();
  const wasShared = !!(dateKey && getSharedKeys().includes(dateKey));
  if (dateKey) {
    const known = getSharedFeedKey(dateKey);
    if (known) keys.add(known);
    if (myNick) {
      (feedEntries || []).forEach(e => { if (e && e.id && e.date === dateKey && isMyFeedEntry(e, myNick)) keys.add(e.id); });
      if (keys.size === 0) {
        const found = await resolveFeedKeyForDate(dateKey); // 예전 버전에서 공유한 날
        if (found) keys.add(found);
      }
    }
  }
  // 이 날짜의 공유 표시는 지운다 (같은 날 다시 써서 공유할 수 있게)
  if (dateKey) {
    removeSharedFeedKey(dateKey);
    removeSharedKey(dateKey);
    if (dateKey === todayKey()) sharedToday = false;
  }
  // 공유했던 날인데 키를 찾지 못했다면(오프라인 등) 온라인 복귀 시 날짜로 찾아 지우도록 큐에 남긴다
  // → 예전 방식으로 공유한 날을 오프라인에서 지워도 피드 글만 버려지는 일이 없다
  let queuedByDate = false;
  if (keys.size === 0 && wasShared && dateKey && myNick) {
    enqueueSync("grateful-feed-date/" + dateKey, { date: dateKey, nick: myNick }, "remove-feed-date");
    queuedByDate = true;
  }
  const removed = [];
  for (const key of keys) {
    const path = "grateful-feed/" + key;
    if (firebaseReady && feedRef) {
      try {
        await feedRef.child(key).remove();
        removed.push(key);
      } catch (err) {
        console.warn("피드 글 삭제 실패:", err);
        if (!isPermissionError(err)) enqueueSync(path, null, "remove");
      }
    } else {
      enqueueSync(path, null, "remove");
    }
  }
  if (keys.size) {
    feedEntries = feedEntries.filter(e => !keys.has(e.id));
    if (currentView === "feed") render();
  }
  return { status: removed.length ? "removed" : ((keys.size || queuedByDate) ? "queued" : "none"), removed: removed };
}

// 저장/수정 토스트에 피드 반영 결과를 자연스럽게 덧붙인다
let _diaryToastSeq = 0;
function diaryToastWithFeed(baseMsg, promise) {
  const seq = ++_diaryToastSeq;
  showToast(baseMsg); // 기본 토스트는 바로 보여 주고, 피드에 반영되면 같은 문구에 덧붙여 다시 알린다
  Promise.resolve(promise).then(res => {
    if (seq !== _diaryToastSeq || !res) return;
    if (res.status === "updated") showToast(`${baseMsg} · 그룹 피드도 함께 수정됐어요`);
    else if (res.status === "queued") showToast(`${baseMsg} · 그룹 피드 수정은 연결되면 반영돼요`);
  }).catch(() => {});
}

// ══════════════════════════════════════════
// 피드 실시간 리스너
// ══════════════════════════════════════════
function startFeedListener() {
  if (!firebaseReady || !db) return;
  if (!feedRef) feedRef = db.ref("grateful-feed");

  // 기존 리스너 정리 (child_added 는 query 에 등록했으므로 그 query 에서 해제해야 한다)
  const myToken = ++_feedToken;
  if (feedAddedQuery && feedListener) { try { feedAddedQuery.off("child_added", feedListener); } catch (_) {} }
  feedAddedQuery = null;
  if (feedRef) {
    feedRef.off("child_added");
    feedRef.off("child_removed");
    feedRef.off("child_changed");
    feedRef.off("value");
  }
  feedListener = null;
  feedRemovedListener = null;
  feedChangedListener = null;
  feedEntries  = [];
  feedLoading  = true;

  // value 이벤트로 전체 초기 로드 (1회)
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const query = feedRef.orderByChild("timestamp").startAt(since).limitToLast(50);

  query.once("value", snap => {
    if (myToken !== _feedToken) return; // 그 사이 다시 시작됐다면 이 콜백은 무시
    feedEntries = [];
    snap.forEach(child => {
      feedEntries.push({ id: child.key, ...child.val() });
    });
    // 최신순 정렬
    feedEntries.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    feedLoading = false;
    // 피드 탭이면 즉시 렌더
    if (currentView === "feed") render();

    // 이후 실시간 신규 항목 감지 (child_added) — once 완료 후 등록해야 중복 방지
    // 초기 로드와 같은 기간·건수 창으로 구독한다. Date.now()-1000처럼 기기 시계로 자르면
    // 기기 시계가 느릴 때 그만큼 새 글을 놓치므로, 이미 받은 글은 id 중복 검사로 건너뛴다.
    feedAddedQuery = feedRef.orderByChild("timestamp").startAt(since).limitToLast(50);
    feedListener = feedAddedQuery.on("child_added", snap => {
      const entry = { id: snap.key, ...snap.val() };
      if (feedEntries.find(e => e.id === entry.id)) return; // 중복 스킵
      feedEntries.unshift(entry);
      feedEntries.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      // 새 항목 알림 (내 글 제외)
      const myNick = getNickname();
      const isMyPost = entry.origNick === myNick || (!entry.anon && entry.nickname === myNick);
      if (!isMyPost) {
        const dot = document.getElementById("feedDot");
        if (dot) dot.style.display = "inline-block";
      }
      if (currentView === "feed") render();
    });
  }).catch(err => {
    console.error("피드 로드 실패:", err);
    feedLoading = false;
    if (currentView === "feed") render();
  });

  // 삭제 감지
  feedRemovedListener = feedRef.on("child_removed", snap => {
    feedEntries = feedEntries.filter(e => e.id !== snap.key);
    if (currentView === "feed") render();
  });

  // 변경 감지 — 상대(또는 내 다른 기기)에서 피드 글을 고치거나 리액션하면 화면에 바로 반영
  feedChangedListener = feedRef.on("child_changed", snap => {
    const idx = feedEntries.findIndex(e => e.id === snap.key);
    if (idx === -1) return;
    feedEntries[idx] = { id: snap.key, ...snap.val() };
    if (currentView === "feed") render();
  });
}

// ══════════════════════════════════════════
// 그룹 공유 — 공유 모달 열기
// ══════════════════════════════════════════
function openShareModal() {
  // 내용 동기화 (미저장 상태 포함)
  const noteEl = document.getElementById("noteText");
  if (noteEl) state.note = noteEl.value.trim();
  state.gratitude.forEach((_, i) => {
    const ta = document.getElementById(`gtext${i}`);
    if (ta) state.gratitude[i] = ta.value;
  });

  const hasContent = state.gratitude.some(g => g && g.trim());
  if (!hasContent) { showToast("감사한 내용을 먼저 입력해주세요 ✦"); return; }
  if (!firebaseReady) { showToast("Firebase 연결 중이에요. 잠시 후 다시 시도해주세요 🌿"); return; }
  if (sharedToday || getSharedKeys().includes(todayKey())) {
    showToast("오늘은 이미 공유했어요 ✦"); return;
  }
  const nick = getNickname();
  if (!nick) { showNicknameModal(); return; }

  // 미저장이면 자동 저장
  if (!saved) saveToday();

  // 항목 선택 목록 렌더
  const items = state.gratitude.filter(g => g && g.trim());
  const itemListEl = document.getElementById("shareItemList");
  if (itemListEl) {
    itemListEl.innerHTML = items.map((g, i) => `
      <div class="share-item-row selected" id="shareRow${i}" onclick="toggleShareItem(${i})">
        <div class="share-item-check" id="shareChk${i}">✓</div>
        <div class="share-item-text">${escHtml(g)}</div>
      </div>`).join("");
  }
  // 닉네임 표시 + 버튼 레이블에 실명 반영
  const nickLabel = document.getElementById("shareNickLabel");
  if (nickLabel) nickLabel.textContent = `${nick}님으로 공유`;
  const nameShareBtn = document.getElementById("shareNameBtn");
  if (nameShareBtn) nameShareBtn.textContent = `${nick}님으로 공유`;

  const modal = document.getElementById("shareOptionModal");
  if (modal) modal.style.display = "flex";
}

function closeShareModal() {
  const modal = document.getElementById("shareOptionModal");
  if (modal) modal.style.display = "none";
}

function toggleShareItem(idx) {
  const row = document.getElementById(`shareRow${idx}`);
  const chk = document.getElementById(`shareChk${idx}`);
  if (!row) return;
  const sel = row.classList.toggle("selected");
  if (chk) chk.textContent = sel ? "✓" : "";
}

function doShareToFeed(isAnon) {
  const items = state.gratitude.filter(g => g && g.trim());
  const selectedGratitude = items.filter((_, i) => {
    const row = document.getElementById(`shareRow${i}`);
    return row && row.classList.contains("selected");
  });
  if (selectedGratitude.length === 0) {
    showToast("공유할 항목을 하나 이상 선택해주세요 ✦"); return;
  }

  closeShareModal();

  const nick = getNickname();
  const today = todayKey();
  const entry = {
    nickname:  isAnon ? "익명" : nick,
    date:      today,
    gratitude: selectedGratitude,
    mood:      state.mood,
    note:      state.note || "",
    timestamp: Date.now(),
    anon:      isAnon,
    origNick:  nick,  // 항상 실명 저장 (중복 방지용)
  };

  if (!feedRef) { showToast("Firebase 연결 오류예요 🔥"); return; }

  const pushed = feedRef.push(entry);
  const pushedKey = (pushed && pushed.key) || "";
  pushed.then(ref => {
    const feedKey = (ref && ref.key) || pushedKey;
    if (feedKey) setSharedFeedKey(today, feedKey); // 수정·삭제 때 같은 피드 글을 찾는 연결고리
    addSharedKey(today);
    sharedToday = true;
    showToast("그룹에 공유됐어요 🌿");
    updateShareBtn(); // 공유 버튼 즉시 갱신
  })
    .catch(err => {
      console.error("공유 실패:", err);
      showToast("공유에 실패했어요. Firebase 규칙을 확인해주세요 🔥");
    });
}

// ══════════════════════════════════════════
// 피드 렌더
// ══════════════════════════════════════════

// ══════════════════════════════════════════
// 피드 필터 함수
// ══════════════════════════════════════════
function setFeedAuthorFilter(nick) {
  feedAuthorFilter = nick;
  render();
}
function setFeedPeriodFilter(period) {
  feedPeriodFilter = period;
  if (period === "week") feedWeekOffset = 0; // 주별 탭 진입 시 이번 주로 리셋
  render();
}

function getFeedWeekRange(offset) {
  const today = new Date();
  const dow = today.getDay(); // 0=일
  const sun = new Date(today);
  sun.setDate(today.getDate() - dow + offset * 7);
  sun.setHours(0, 0, 0, 0);
  const sat = new Date(sun);
  sat.setDate(sun.getDate() + 6);
  return { start: localDateStr(sun), end: localDateStr(sat) };
}

function moveFeedWeek(delta) {
  if (delta > 0 && feedWeekOffset >= 0) return; // 미래 주 이동 차단
  feedWeekOffset += delta;
  render();
}
function applyFeedRange() {
  const s = document.getElementById("feedRangeStart");
  const e = document.getElementById("feedRangeEnd");
  if (s) feedRangeStart = s.value;
  if (e) feedRangeEnd   = e.value;
  render();
}

// 시간 표시 (n분 전 / n시간 전 / n일 전)
function timeAgo(ts) {
  if (!ts) return "";
  const diff = Date.now() - ts;
  const min  = Math.floor(diff / 60000);
  if (min < 1)  return "방금 전";
  if (min < 60) return min + "분 전";
  const hr = Math.floor(min / 60);
  if (hr < 24)  return hr + "시간 전";
  const day = Math.floor(hr / 24);
  if (day < 7)  return day + "일 전";
  return formatDateShort(localDateStr(new Date(ts)));
}

// 날짜 구분선 레이블 (2026년 5월 20일 수요일)
function dateSeparatorLabel(dateStr) {
  const days = ["일요일","월요일","화요일","수요일","목요일","금요일","토요일"];
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m-1, d);
    return `${y}년 ${m}월 ${d}일 ${days[dt.getDay()]}`;
  } catch { return dateStr; }
}

const MOOD_EMOJI = { "좋음":"😊","평온":"😌","행복":"🥰","힘듦":"😤","피곤":"😴" };

function renderFeed() {
  // 빨간 점 제거
  const dot = document.getElementById("feedDot");
  if (dot) dot.style.display = "none";

  if (!firebaseReady) return `
    <div class="card" style="text-align:center;padding:40px 20px">
      <div style="font-size:32px;margin-bottom:12px">🔥</div>
      <div style="font-size:14px;color:var(--ink-soft);line-height:1.8">
        Firebase가 연결되지 않았어요.<br>인터넷 연결을 확인해주세요.
      </div>
    </div>`;

  if (feedLoading) return `
    <div style="text-align:center;padding:60px 20px">
      <div class="feed-spinner"></div>
      <div style="color:var(--ink-faint);font-size:13px">피드 불러오는 중...</div>
    </div>`;

  const myNick = getNickname();

  // ── 작성자 목록 (필터용) ──
  const authorMap = {};
  feedEntries.forEach(e => {
    const key = e.anon ? "익명" : (e.origNick || e.nickname || "?");
    authorMap[key] = (authorMap[key] || 0) + 1;
  });
  const authorKeys = Object.keys(authorMap).filter(k => k !== "익명");
  const anonCount  = authorMap["익명"] || 0;

  // ── 필터 적용 ──
  let display = [...feedEntries];

  // 작성자 필터
  if (feedAuthorFilter !== "all") {
    if (feedAuthorFilter === "anon") {
      display = display.filter(e => e.anon);
    } else {
      display = display.filter(e =>
        !e.anon && (e.origNick === feedAuthorFilter || e.nickname === feedAuthorFilter)
      );
    }
  }

  // 기간 필터
  if (feedPeriodFilter === "week") {
    const range = getFeedWeekRange(feedWeekOffset);
    // "YYYY-MM-DD"는 UTC 자정으로 해석되므로 로컬 자정 기준으로 명시 파싱 (KST 09시 경계 어긋남 방지)
    const s = new Date(range.start + "T00:00:00").getTime();
    const e2 = new Date(range.end + "T00:00:00").getTime() + 86400000 - 1;
    display = display.filter(e => (e.timestamp||0) >= s && (e.timestamp||0) <= e2);
  } else if (feedPeriodFilter === "month") {
    const now = new Date(); const m = now.getMonth(); const y = now.getFullYear();
    display = display.filter(e => {
      const d = new Date(e.timestamp || 0);
      return d.getFullYear() === y && d.getMonth() === m;
    });
  } else if (feedPeriodFilter === "range" && feedRangeStart && feedRangeEnd) {
    const s = new Date(feedRangeStart + "T00:00:00").getTime();
    const e2 = new Date(feedRangeEnd + "T00:00:00").getTime() + 86400000 - 1;
    display = display.filter(e => (e.timestamp||0) >= s && (e.timestamp||0) <= e2);
  }

  // 참여 인원 수
  const participantSet = new Set(feedEntries.map(e => e.origNick || e.nickname).filter(Boolean));
  const participantCount = participantSet.size;

  // ── 헤더 ──
  const header = `
    <div class="feed-top-header">
      <div class="feed-top-title">✦ 그룹 감사 피드</div>
      <div class="feed-participant-badge">👥 ${participantCount}명 참여 중</div>
    </div>`;

  // ── 나 / 알림 / 나가기 행 ──
  const myInitial = myNick ? myNick.charAt(0) : "?";
  const toolbar = `
    <div class="feed-toolbar">
      <button class="feed-my-btn" data-nick="${escHtml(myNick)}" onclick="setFeedAuthorFilter(this.dataset.nick)">${escHtml(myNick || "나")}</button>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="feed-icon-btn" onclick="openPinSettingsModal()" title="잠금 설정">🔒</button>
        <button class="feed-icon-btn" onclick="showReminderModal()" title="리마인더 설정">⏰</button>
        <button class="feed-icon-btn notif-btn-wrap" id="notifBtn" onclick="toggleNotification()" title="알림"><span class="notif-bell-icon">🔔</span><span class="notif-badge"></span><span class="notif-slash"></span></button>
        <button class="feed-leave-btn" onclick="showLeaveGroupModal()">📋 나가기</button>
      </div>
    </div>`;

  // ── 작성자 필터 버튼 ──
  const totalCount = feedEntries.length;
  let authorBtns = `<button class="feed-author-btn ${feedAuthorFilter==='all'?'active':''}" onclick="setFeedAuthorFilter('all')">전체 ${totalCount}</button>`;
  authorKeys.forEach(nick => {
    const cnt = authorMap[nick];
    const isActive = feedAuthorFilter === nick;
    authorBtns += `<button class="feed-author-btn ${isActive?'active':''}" data-nick="${escHtml(nick)}" onclick="setFeedAuthorFilter(this.dataset.nick)">${escHtml(nick)} ${cnt}</button>`;
  });
  if (anonCount > 0) {
    authorBtns += `<button class="feed-author-btn ${feedAuthorFilter==='anon'?'active':''}" onclick="setFeedAuthorFilter('anon')">🌸 익명 ${anonCount}</button>`;
  }

  const authorFilter = `
    <div class="feed-section-label">✦ 작성자</div>
    <div class="feed-author-row">${authorBtns}</div>`;

  // ── 기간 필터 ──
  const periods = [
    { key:"week",  label:"주별" },
    { key:"month", label:"월별" },
    { key:"range", label:"기간" },
    { key:"all",   label:"전체" },
  ];
  const periodBtns = periods.map(p =>
    `<button class="feed-period-btn ${feedPeriodFilter===p.key?'active':''}" onclick="setFeedPeriodFilter('${p.key}')">${p.label}</button>`
  ).join("");

  // 주별 네비게이션 UI
  let feedWeekNavHtml = "";
  if (feedPeriodFilter === "week") {
    const range = getFeedWeekRange(feedWeekOffset);
    const weekLabel = formatWeekRangeLabel(range.start, range.end, true);
    const canNext = feedWeekOffset < 0;
    feedWeekNavHtml = `
      <div class="prayer-week-nav">
        <button class="prayer-week-btn" onclick="moveFeedWeek(-1)">‹ 이전</button>
        <span class="prayer-week-label">${weekLabel}</span>
        <button class="prayer-week-btn ${canNext?"":"disabled"}" onclick="moveFeedWeek(1)" ${canNext?"":"disabled"}>다음 ›</button>
      </div>`;
  }

  const rangeInputs = feedPeriodFilter === "range" ? `
    <div class="feed-range-row">
      <input type="date" id="feedRangeStart" class="feed-date-input" value="${feedRangeStart}">
      <span style="color:var(--ink-faint);font-size:13px">~</span>
      <input type="date" id="feedRangeEnd" class="feed-date-input" value="${feedRangeEnd}">
      <button class="feed-range-apply" onclick="applyFeedRange()">적용</button>
    </div>` : "";

  const periodFilter = `
    <div class="feed-section-label" style="margin-top:12px">📅 기간</div>
    <div class="feed-period-row">${periodBtns}</div>
    ${feedWeekNavHtml}
    ${rangeInputs}`;

  // ── 카드 목록 (날짜 구분선 포함) ──
  let lastDate = "";
  let cards = "";

  if (display.length === 0) {
    cards = `<div class="feed-empty">
      <div style="font-size:36px;margin-bottom:10px">🌿</div>
      <div>아직 공유된 감사 기록이 없어요.<br>오늘 탭에서 감사를 기록하고<br>그룹에 공유해보세요!</div>
    </div>`;
  } else {
    display.forEach(entry => {
      // 날짜 구분선
      const entryDate = entry.date || localDateStr(new Date(entry.timestamp || 0));
      if (entryDate !== lastDate) {
        cards += `<div class="feed-date-sep"><span>${dateSeparatorLabel(entryDate)}</span></div>`;
        lastDate = entryDate;
      }

      const isMe = entry.origNick === myNick || (!entry.anon && entry.nickname === myNick);
      const moodEmoji = MOOD_EMOJI[entry.mood] || "";
      const editedMark = entry.updatedAt && entry.timestamp && entry.updatedAt > entry.timestamp + 999 ? " · 수정됨" : "";
      const ago = timeAgo(entry.timestamp) + editedMark;
      const initial = (entry.anon ? "익" : (entry.nickname || "?").charAt(0));
      const items = (entry.gratitude || []).map(g =>
        `<div class="feed-item-new">✦ ${escHtml(g)}</div>`).join("");
      const noteHtml = entry.note
        ? `<div class="feed-note">"${escHtml(entry.note)}"</div>` : "";
      const meBadge = isMe ? `<span class="feed-me-badge">나</span>` : "";
      const deleteBtn = isMe
        ? `<button class="feed-delete-btn" data-id="${escHtml(entry.id)}" onclick="deleteFeedEntry(this.dataset.id)">삭제</button>` : "";

      const reactions  = entry.reactions || {};
      const encMe      = myNick ? encodeNick(myNick) : "";
      const iReacted   = !!reactions[encMe];
      const reactCount = Object.keys(reactions).length;
      const reactBtn = `
        <button class="feed-react-btn ${iReacted ? "reacted" : ""}" data-id="${escHtml(entry.id)}" onclick="toggleFeedReaction(this.dataset.id)">
          <span>${iReacted ? "❤️" : "🤍"}</span>${reactCount > 0 ? `<span class="feed-react-count">${reactCount}</span>` : ""}
        </button>`;

      cards += `
        <div class="feed-card-new ${isMe ? "feed-card-new-mine" : ""}">
          <div class="feed-card-new-header">
            <div style="display:flex;align-items:center;gap:10px">
              <div class="feed-avatar ${isMe?'feed-avatar-mine':''}">${initial}</div>
              <div>
                <div class="feed-nick-row">
                  <span class="feed-nick-name">${escHtml(entry.nickname)}</span>
                  ${meBadge}
                  ${moodEmoji ? `<span style="font-size:14px">${moodEmoji}</span>` : ""}
                </div>
                <div class="feed-ago">${ago}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              ${deleteBtn}
            </div>
          </div>
          <div class="feed-items-new">${items}</div>
          ${noteHtml}
          <div class="feed-card-footer-row">${reactBtn}</div>
        </div>`;
    });
  }

  return header + toolbar + authorFilter + periodFilter +
    `<div style="margin-top:16px">${cards}</div>`;
}

// ══════════════════════════════════════════
// 피드 삭제 (내 글만)
// ══════════════════════════════════════════
async function deleteFeedEntry(id) {
  if (!confirm("이 피드를 삭제할까요?")) return;
  if (!feedRef || !firebaseReady) { showToast("Firebase 연결 오류예요 🔥"); return; }
  try {
    await feedRef.child(id).remove();
    feedEntries = feedEntries.filter(e => e.id !== id);
    // 이 글이 어떤 날짜의 공유 글이었는지 알면 그 날짜의 공유 표시도 정리 (다시 공유할 수 있게)
    const map = getSharedFeedKeys();
    const dk = Object.keys(map).find(k => map[k] === id);
    if (dk) {
      removeSharedFeedKey(dk);
      removeSharedKey(dk);
      if (dk === todayKey()) { sharedToday = false; updateShareBtn(); }
    }
    showToast("삭제했어요.");
    render();
  } catch(err) {
    console.error("피드 삭제 실패:", err);
    showToast("삭제에 실패했어요. 다시 시도해주세요.");
  }
}

// ══════════════════════════════════════════
// 피드 리액션 (하트)
// ══════════════════════════════════════════
function toggleFeedReaction(id) {
  if (!feedRef || !firebaseReady) { showToast("Firebase 연결 오류예요 🔥"); return; }
  const nick = getNickname();
  if (!nick) { showToast("이름을 먼저 설정해주세요 😊"); return; }
  const entry = feedEntries.find(e => e.id === id);
  if (!entry) return;
  const enc = encodeNick(nick);
  const reactions = { ...(entry.reactions || {}) };
  const wasReacted = !!reactions[enc];

  // 낙관적 UI 업데이트
  if (wasReacted) delete reactions[enc]; else reactions[enc] = true;
  entry.reactions = reactions;
  render();

  const ref = feedRef.child(id).child("reactions").child(enc);
  const op = wasReacted ? ref.remove() : ref.set(true);
  op.catch(err => {
    console.warn("리액션 반영 실패:", err);
    // 롤백
    const cur = { ...(entry.reactions || {}) };
    if (wasReacted) cur[enc] = true; else delete cur[enc];
    entry.reactions = cur;
    if (currentView === "feed") render();
  });
}

// ══════════════════════════════════════════
// ⚙️ 설정 모달 (헤더 ⚙️ — 오프라인·비로그인에서도 항상 열린다)
// ══════════════════════════════════════════
function openSettingsModal() {
  refreshSettingsModal();
  const modal = document.getElementById("settingsModal");
  if (modal) modal.style.display = "flex";
}

function closeSettingsModal() {
  const modal = document.getElementById("settingsModal");
  if (modal) modal.style.display = "none";
}

function refreshSettingsModal() {
  const rem = getReminderPref();
  const remState = document.getElementById("settingsReminderState");
  if (remState) remState.textContent = rem.on ? `켜짐 ${rem.time || "21:00"}` : "꺼짐";

  const notifOn = notifPermission() === "granted" && getNotifPref() === "on";
  const notifState = document.getElementById("settingsNotifState");
  if (notifState) notifState.textContent = notifOn ? "켜짐" : "꺼짐";

  const pinState = document.getElementById("settingsPinState");
  if (pinState) pinState.textContent = localStorage.getItem(PIN_KEY) ? "설정됨" : "사용 안 함";

  // 그룹 참여 중(앱에서 이름을 정한 사용자)일 때만 '그룹 나가기' 항목 표시
  const leaveBtn = document.getElementById("settingsLeaveBtn");
  if (leaveBtn) leaveBtn.style.display = getNickname() ? "flex" : "none";

  const ver = document.getElementById("settingsVersion");
  if (ver) ver.textContent = `v${APP_VERSION}`;
}

function settingsOpenTheme()    { closeSettingsModal(); showThemePicker(); }
function settingsOpenReminder() { closeSettingsModal(); showReminderModal(); }
function settingsOpenPin()      { closeSettingsModal(); openPinSettingsModal(); }
function settingsOpenLeave()    { closeSettingsModal(); showLeaveGroupModal(); }

// ══════════════════════════════════════════
// 날짜별 감사일기 삭제 (기록 탭 — 달력·주별 목록·상세)
// ══════════════════════════════════════════
const DELETED_KEY = "grateful-deleted";
let deleteDayTarget = "";

function getDeletedMarks() {
  try { return JSON.parse(localStorage.getItem(DELETED_KEY) || "{}"); } catch { return {}; }
}
function saveDeletedMarks(m) {
  try { localStorage.setItem(DELETED_KEY, JSON.stringify(m)); } catch (_) {}
}
// 이 날짜가 ts(클라우드 updatedAt)보다 뒤에 삭제됐다면 예전 클라우드 값을 되살리지 않는다
function isDeletedAfter(dateKey, ts) {
  const m = getDeletedMarks();
  return !!(m[dateKey] && m[dateKey] >= (ts || 0));
}

function askDeleteHistDay(dateKey) {
  const h = getHistory();
  if (!h[dateKey]) { showToast("삭제할 기록이 없어요."); return; }
  deleteDayTarget = dateKey;
  const msg = document.getElementById("deleteDayMsg");
  if (msg) msg.innerHTML = `<strong>${escHtml(formatDate(dateKey))}</strong>의<br>감사일기를 지울까요?<br><span style="font-size:11px;opacity:0.7">이 기기와 클라우드에서 삭제되며 되돌릴 수 없어요.</span>`;
  const modal = document.getElementById("deleteDayModal");
  if (modal) modal.style.display = "flex";
}

function closeDeleteDayModal() {
  deleteDayTarget = "";
  const modal = document.getElementById("deleteDayModal");
  if (modal) modal.style.display = "none";
}

async function confirmDeleteHistDay() {
  const dateKey = deleteDayTarget;
  if (!dateKey) return;
  const btn = document.getElementById("deleteDayConfirmBtn");
  if (btn) { btn.disabled = true; btn.textContent = "삭제 중…"; }
  try {
    const marks = getDeletedMarks();
    marks[dateKey] = Date.now();
    saveDeletedMarks(marks);

    const h = getHistory();
    delete h[dateKey];
    saveHistory(h);

    // 오늘 기록을 지웠다면 화면 상태·챌린지 체크인·SW 메타도 비운다
    if (dateKey === todayKey()) {
      state = { gratitude: [""], mood: null, note: "", tags: [] };
      _todayBase = null;
      saved = false;
      notifyTodayRecorded("");
      const cs = getChallengeState();
      if (cs && Array.isArray(cs.checkins)) {
        cs.checkins = cs.checkins.filter(d => d !== dateKey);
        saveChallengeState(cs);
      }
    }
    histEditMode = false;
    _streakCache = null;
    updateStreak();
    syncChallengeWithHistory();

    // 클라우드 동기 삭제 (오프라인이면 재시도 큐에 쌓아 나중에 지운다)
    const nick = getNickname();
    if (nick) {
      const path = `grateful-users/${encodeNick(nick)}/history/${dateKey}`;
      if (firebaseReady && userRef) {
        setSyncStatus("syncing");
        try {
          await userRef.child(dateKey).remove();
          setSyncStatus("synced");
        } catch (err) {
          console.warn("클라우드 삭제 실패:", err);
          setSyncStatus(isPermissionError(err) ? "rules" : "error");
          if (!isPermissionError(err)) enqueueSync(path, null, "remove");
        }
      } else {
        enqueueSync(path, null, "remove");
      }
    }

    // ✦ 그룹에 공유한 날이면 그룹 피드의 내 글도 함께 삭제 (오프라인이면 재시도 큐에)
    const feedDel = await removeFeedPostsForDate(dateKey);

    closeDeleteDayModal();
    showToast((feedDel && feedDel.status === "removed")
      ? "감사일기를 지웠어요 · 그룹 피드 글도 함께 지웠어요"
      : "감사일기를 지웠어요");
    if (currentView === "history") render();
    else if (currentView === "write") updateShareBtn();
  } catch (err) {
    console.error("감사일기 삭제 실패:", err);
    showToast("삭제에 실패했어요. 다시 시도해주세요.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "삭제"; }
  }
}

// ══════════════════════════════════════════
// PIN 잠금
// 기기를 다른 사람과 함께 쓸 때를 위한 가벼운 로컬 잠금.
// 서버 인증이 아닌 localStorage 기반 단순 잠금이라, 브라우저 데이터를
// 직접 지우면 우회될 수 있음 — 강한 보안이 아닌 "프라이버시 커튼" 용도.
// ══════════════════════════════════════════
const PIN_KEY = "grateful-pin";

function initPinLock() {
  const pin = localStorage.getItem(PIN_KEY);
  if (!pin) return;
  const overlay = document.getElementById("pinLockScreen");
  if (!overlay) return;
  overlay.style.display = "flex";
  const input = document.getElementById("pinLockInput");
  const err = document.getElementById("pinLockError");
  if (err) err.style.display = "none";
  if (input) { input.value = ""; setTimeout(() => input.focus(), 200); }
}

function submitPinUnlock() {
  const input = document.getElementById("pinLockInput");
  const err = document.getElementById("pinLockError");
  const v = (input && input.value || "").trim();
  const cur = localStorage.getItem(PIN_KEY);
  if (v && v === cur) {
    const overlay = document.getElementById("pinLockScreen");
    if (overlay) overlay.style.display = "none";
  } else {
    if (err) err.style.display = "block";
    const box = document.querySelector(".pin-lock-box");
    if (box) { box.classList.add("shake"); setTimeout(() => box.classList.remove("shake"), 400); }
    if (input) { input.value = ""; input.focus(); }
  }
}

function openPinSettingsModal() {
  const hasPin = !!localStorage.getItem(PIN_KEY);
  const modal = document.getElementById("pinSettingsModal");
  const title = document.getElementById("pinSettingsTitle");
  const sub   = document.getElementById("pinSettingsSub");
  const input = document.getElementById("pinSettingsInput");
  const btn   = document.getElementById("pinSettingsBtn");
  if (!modal) return;
  if (input) input.value = "";
  if (hasPin) {
    if (title) title.textContent = "🔒 잠금 해제";
    if (sub)   sub.textContent   = "해제하려면 현재 PIN(4자리)을 입력하세요.";
    if (btn)   { btn.textContent = "잠금 해제"; btn.onclick = disablePinLock; }
  } else {
    if (title) title.textContent = "🔒 잠금 설정";
    if (sub)   sub.textContent   = "앱을 열 때 사용할 4자리 숫자를 정해주세요.";
    if (btn)   { btn.textContent = "설정하기"; btn.onclick = enablePinLock; }
  }
  modal.style.display = "flex";
  setTimeout(() => input && input.focus(), 100);
}

function closePinSettingsModal() {
  const modal = document.getElementById("pinSettingsModal");
  if (modal) modal.style.display = "none";
}

function enablePinLock() {
  const input = document.getElementById("pinSettingsInput");
  const v = (input && input.value || "").trim();
  if (!/^\d{4}$/.test(v)) { showToast("4자리 숫자를 입력해주세요"); return; }
  localStorage.setItem(PIN_KEY, v);
  closePinSettingsModal();
  showToast("🔒 잠금이 설정됐어요");
}

function disablePinLock() {
  const input = document.getElementById("pinSettingsInput");
  const v = (input && input.value || "").trim();
  const cur = localStorage.getItem(PIN_KEY);
  if (!cur || v !== cur) { showToast("PIN이 일치하지 않아요"); return; }
  localStorage.removeItem(PIN_KEY);
  closePinSettingsModal();
  showToast("잠금이 해제됐어요");
}

// init()은 Firebase SDK 로드 완료 후 자동 호출됨 (head의 DOMContentLoaded 참고)