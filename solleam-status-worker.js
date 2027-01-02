// Solleam Public Services Uptime & Latency Monitor (Cloudflare Workers + KV + Cron)
// Only monitors PUBLIC Solleam domains; private Access-protected services are intentionally excluded.

const MONITORS = [
  { id: "main", name: "Solleam 主站", nameEn: "Solleam Main", url: "https://solleam.com/tools/", group: "core" },
  { id: "img", name: "Squoosh 图片压缩", nameEn: "Squoosh Image", url: "https://img.solleam.com/", group: "efficiency" },
  { id: "pdf", name: "BentoPDF", nameEn: "BentoPDF", url: "https://pdf.solleam.com/", group: "efficiency" },
  { id: "draw", name: "Excalidraw 白板", nameEn: "Excalidraw", url: "https://draw.solleam.com/", group: "efficiency" },
  { id: "md", name: "Markdown 排版", nameEn: "Markdown Editor", url: "https://md.solleam.com/", group: "efficiency" },
  { id: "shot", name: "代码截图美化", nameEn: "Shot Studio", url: "https://shot.solleam.com/", group: "efficiency" },
  { id: "tools", name: "IT-Tools", nameEn: "IT-Tools", url: "https://tools.solleam.com/", group: "dev" },
  { id: "chef", name: "CyberChef", nameEn: "CyberChef", url: "https://chef.solleam.com/", group: "dev" },
  { id: "ip", name: "IP 自测", nameEn: "IP Check", url: "https://ip.solleam.com/", group: "dev" },
  { id: "radio", name: "专注雨夜电台", nameEn: "Lo-Fi Radio", url: "https://radio.solleam.com/", group: "focus" },
  { id: "play", name: "极简游戏盒子", nameEn: "Play Hub", url: "https://play.solleam.com/", group: "focus" },
  { id: "note", name: "阅后即焚笔记", nameEn: "Burn Note", url: "https://note.solleam.com/", group: "collab" },
];

const KV_KEY = "solleam_status_v1";
const MAX_HISTORY = 288; // 288 × 5 min = 24 hours
let inflightCheck = null;

async function checkOne(m) {
  const start = Date.now();
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(m.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "Solleam-Status-Monitor/1.0" },
    });
    const latency = Date.now() - start;
    const up = resp.status >= 200 && resp.status < 400;
    await resp.body?.cancel().catch(() => {});
    return { id: m.id, up, status: resp.status, latency, ts: Date.now() };
  } catch {
    return { id: m.id, up: false, status: 0, latency: Date.now() - start, ts: Date.now() };
  } finally {
    clearTimeout(t);
  }
}

async function runChecksOnce(env) {
  if (inflightCheck) return inflightCheck;
  inflightCheck = runChecks(env).finally(() => {
    inflightCheck = null;
  });
  return inflightCheck;
}

async function runChecks(env) {
  let state = { updatedAt: 0, history: {} };
  try {
    const raw = await env.STATUS_KV.get(KV_KEY, "json");
    if (raw && raw.history) state = raw;
  } catch {}

  const results = await Promise.all(MONITORS.map(checkOne));
  for (const r of results) {
    const list = Array.isArray(state.history[r.id]) ? state.history[r.id] : [];
    list.push({ u: r.up ? 1 : 0, l: r.latency, s: r.status, t: r.ts });
    if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY);
    state.history[r.id] = list;
  }
  state.updatedAt = Date.now();
  await env.STATUS_KV.put(KV_KEY, JSON.stringify(state));
  return state;
}

function renderHtml(state) {
  const payload = JSON.stringify({ monitors: MONITORS, state }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Status · Solleam</title>
  <meta name="description" content="Real-time uptime and edge latency status for Solleam public services." />
  <meta name="color-scheme" content="light dark" />
  <script>
    (function () {
      try {
        var t = localStorage.getItem("solleam-theme");
        if (t !== "dark" && t !== "light") {
          t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
        document.documentElement.dataset.theme = t;
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      --bg: #fdfdfd; --surface: #ffffff; --surface-2: #f4f5f7;
      --fg: #1f2328; --muted: #656d76; --border: #e5e7eb;
      --accent: #006cac; --up: #16a34a; --up-soft: rgba(22,163,74,.12);
      --down: #dc2626; --down-soft: rgba(220,38,38,.12);
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #161b26; --surface: #1e2536; --surface-2: #252e44;
        --fg: #eaedf3; --muted: #9aa5b8; --border: #2e3852;
        --accent: #ff7b1c; --up: #22c55e; --up-soft: rgba(34,197,94,.16);
        --down: #f87171; --down-soft: rgba(248,113,113,.16);
      }
    }
    [data-theme="dark"] {
      --bg: #161b26; --surface: #1e2536; --surface-2: #252e44;
      --fg: #eaedf3; --muted: #9aa5b8; --border: #2e3852;
      --accent: #ff7b1c; --up: #22c55e; --up-soft: rgba(34,197,94,.16);
      --down: #f87171; --down-soft: rgba(248,113,113,.16);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--bg); color: var(--fg); line-height: 1.5; min-height: 100vh;
      display: flex; flex-direction: column;
    }
    .wrap { width: 100%; max-width: 920px; margin: 0 auto; padding: 20px 16px 48px; flex: 1; }
    header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid var(--border);
    }
    .hdr-left, .hdr-right { display: flex; align-items: center; gap: 8px; }
    .back {
      display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500;
      color: var(--muted); text-decoration: none; padding: 6px 12px; border-radius: 999px;
      border: 1px solid var(--border);
    }
    .back:hover { color: var(--accent); border-color: var(--accent); }
    .brand { font-size: 15px; font-weight: 600; }
    .pill-btn {
      border: 1px solid var(--border); background: var(--surface); color: var(--fg);
      border-radius: 999px; padding: 5px 11px; font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .banner {
      border-radius: 16px; padding: 20px 22px; margin-bottom: 22px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      border: 1px solid var(--border); background: var(--surface);
    }
    .banner.all-up { border-color: color-mix(in srgb, var(--up) 45%, var(--border)); background: var(--up-soft); }
    .banner.degraded { border-color: color-mix(in srgb, var(--down) 45%, var(--border)); background: var(--down-soft); }
    .banner h1 { font-size: 18px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--up); display: inline-block; }
    .degraded .dot { background: var(--down); }
    .updated { font-size: 12px; color: var(--muted); }
    .list { display: grid; grid-template-columns: 1fr; gap: 12px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px;
    }
    .row-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; flex-wrap: wrap; }
    .m-title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 15px; }
    .m-title a { color: var(--fg); text-decoration: none; }
    .m-title a:hover { color: var(--accent); }
    .m-url { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); }
    .m-meta { display: flex; align-items: center; gap: 10px; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge { padding: 2px 9px; border-radius: 999px; font-weight: 600; font-size: 11px; }
    .badge.up { background: var(--up-soft); color: var(--up); }
    .badge.down { background: var(--down-soft); color: var(--down); }
    .bars { display: grid; grid-template-columns: repeat(288, 1fr); gap: 1px; height: 26px; }
    .bar { border-radius: 1px; background: var(--surface-2); }
    .bar.up { background: var(--up); opacity: .85; }
    .bar.down { background: var(--down); }
    @media (max-width: 640px) {
      .bars { grid-template-columns: repeat(48, 1fr); gap: 2px; }
      .bars .bar:nth-child(-n+240) { display: none; }
      .bar { border-radius: 2px; }
    }
    footer { text-align: center; font-size: 12px; color: var(--muted); padding: 16px; }
    footer a { color: var(--accent); text-decoration: none; }
  
    #lang-btn { display: inline-flex; align-items: center; justify-content: center; height: 32px; line-height: 1; font-weight: 600; }
    #theme-btn { display: inline-flex; align-items: center; justify-content: center; position: relative; width: 32px; height: 32px; padding: 0; line-height: 1; }
    #theme-btn svg { position: absolute; width: 16px; height: 16px; transition: transform .2s ease, opacity .2s ease; }
    #theme-btn .icon-moon { opacity: 1; transform: scale(1) rotate(0deg); }
    #theme-btn .icon-sun { opacity: 0; transform: scale(0) rotate(90deg); }
    #theme-btn[data-resolved="dark"] .icon-moon { opacity: 0; transform: scale(0) rotate(-90deg); }
    #theme-btn[data-resolved="dark"] .icon-sun { opacity: 1; transform: scale(1) rotate(0deg); }
    @media (prefers-reduced-motion: no-preference) {
      html[data-theme-transition] *,
      html[data-theme-transition] *::before,
      html[data-theme-transition] *::after {
        view-transition-name: none !important;
      }
      html[data-theme-transition]::view-transition-old(root),
      html[data-theme-transition]::view-transition-new(root) {
        animation: none;
        mix-blend-mode: normal;
      }
      html[data-theme-transition="to-light"]::view-transition-old(root) { z-index: 1; }
      html[data-theme-transition="to-light"]::view-transition-new(root) { z-index: 9999; }
      html[data-theme-transition="to-dark"]::view-transition-old(root) { z-index: 9999; }
      html[data-theme-transition="to-dark"]::view-transition-new(root) { z-index: 1; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="hdr-left">
        <a class="back" href="https://solleam.com/tools">← Solleam</a>
        <span class="brand">status.solleam.com</span>
      </div>
      <div class="hdr-right">
        <button class="pill-btn" id="lang-btn" type="button">EN</button>
        <button class="pill-btn" id="theme-btn" type="button" aria-label="Toggle theme"><svg class="icon-moon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/></svg><svg class="icon-sun" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M14.828 14.828a4 4 0 1 0 -5.656 -5.656a4 4 0 0 0 5.656 5.656z"/><path d="M6.343 17.657l-1.414 1.414"/><path d="M6.343 6.343l-1.414 -1.414"/><path d="M17.657 6.343l1.414 -1.414"/><path d="M17.657 17.657l1.414 1.414"/><path d="M4 12h-2"/><path d="M12 4v-2"/><path d="M20 12h2"/><path d="M12 20v2"/></svg></button>
      </div>
    </header>

    <div class="banner" id="banner">
      <h1><span class="dot"></span><span id="banner-text"></span></h1>
      <span class="updated" id="updated"></span>
    </div>

    <div class="list" id="list"></div>
  </div>
  <footer><span id="footer-prefix">由 </span><a href="https://solleam.com">Solleam</a><span id="footer-suffix"> 制作 · 过去 24 小时 · 每 5 分钟自动检测</span></footer>

  <script>
    const DATA = ${payload};
    const MAX_BARS = ${MAX_HISTORY};
    const safeGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
    const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    const I18N = {
      zh: { allUp: "全部公开服务运行正常", degraded: "部分服务存在异常", up: "正常", down: "异常", updated: "最近检测：", footerPrefix: "由 ", footerSuffix: " 制作 · 过去 24 小时 · 每 5 分钟自动检测" },
      en: { allUp: "All Public Systems Operational", degraded: "Some Systems Degraded", up: "Operational", down: "Down", updated: "Last checked: ", footerPrefix: "Made by ", footerSuffix: " · 24h history · Checked every 5 min" }
    };
    let lang = safeGet("solleam-lang") || (navigator.language.startsWith("zh") ? "zh" : "en");
    let theme = safeGet("solleam-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const $ = id => document.getElementById(id);

    function render() {
      const hist = DATA.state.history || {};
      let anyDown = false;
      const html = DATA.monitors.map(m => {
        const items = (hist[m.id] || []).slice(-MAX_BARS);
        const last = items[items.length - 1];
        const isUp = last ? last.u === 1 : true;
        if (!isUp) anyDown = true;
        const upCount = items.filter(x => x.u === 1).length;
        const pct = items.length ? ((upCount / items.length) * 100).toFixed(1) + "%" : "100%";
        const latency = last ? last.l + "ms" : "-";
        const pad = Math.max(0, MAX_BARS - items.length);
        const bars = Array(pad).fill('<span class="bar"></span>').concat(
          items.map(x => '<span class="bar ' + (x.u ? 'up' : 'down') + '" title="' + new Date(x.t).toLocaleTimeString() + ' · ' + x.l + 'ms (HTTP ' + x.s + ')"></span>')
        ).join("");
        const title = lang === "zh" ? m.name : m.nameEn;
        return '<div class="card">' +
          '<div class="row-top">' +
            '<div class="m-title">' +
              '<a href="' + m.url + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' +
              '<span class="m-url">' + new URL(m.url).host + '</span>' +
            '</div>' +
            '<div class="m-meta">' +
              '<span>' + latency + '</span>' +
              '<span>' + pct + '</span>' +
              '<span class="badge ' + (isUp ? 'up' : 'down') + '">' + (isUp ? I18N[lang].up : I18N[lang].down) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="bars">' + bars + '</div>' +
        '</div>';
      }).join("");
      $("list").innerHTML = html;
      $("banner").className = "banner " + (anyDown ? "degraded" : "all-up");
      $("banner-text").textContent = anyDown ? I18N[lang].degraded : I18N[lang].allUp;
      $("updated").textContent = I18N[lang].updated + (DATA.state.updatedAt ? new Date(DATA.state.updatedAt).toLocaleString() : "-");
      $("footer-prefix").textContent = I18N[lang].footerPrefix;
      $("footer-suffix").textContent = I18N[lang].footerSuffix;
    }

    const applyTheme = () => { document.documentElement.dataset.theme = theme; $("theme-btn").setAttribute("data-resolved", theme === "dark" ? "dark" : "light"); $("theme-btn").setAttribute("aria-label", theme === "dark" ? "light" : "dark"); };
    const applyLang = () => { document.documentElement.lang = lang === "zh" ? "zh-CN" : "en"; $("lang-btn").textContent = lang === "zh" ? "EN" : "中"; render(); };
    
    let __vtId = 0, __vtAnim = null;
    const __cancelVt = () => { if (__vtAnim) { __vtAnim.cancel(); __vtAnim = null; } };
    const toggleThemeVT = (btn, goingLight, updateFn) => {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const startVT = document.startViewTransition;
      if (reduced || typeof startVT !== "function") { __cancelVt(); updateFn(); return; }
      const root = document.documentElement;
      const id = ++__vtId;
      __cancelVt();
      const r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const endR = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.dataset.themeTransition = goingLight ? "to-light" : "to-dark";
      const vt = startVT.call(document, updateFn);
      vt.ready.then(() => {
        if (id !== __vtId) return;
        const cp = ["circle(0px at " + x + "px " + y + "px)", "circle(" + endR + "px at " + x + "px " + y + "px)"];
        __vtAnim = root.animate(
          { clipPath: goingLight ? cp : cp.slice().reverse() },
          { duration: 460, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards", pseudoElement: goingLight ? "::view-transition-new(root)" : "::view-transition-old(root)" }
        );
      }).catch(() => {});
      vt.finished.finally(() => {
        if (id === __vtId) { __cancelVt(); delete root.dataset.themeTransition; }
      });
    };
    $("theme-btn").onclick = () => { const next = theme === "dark" ? "light" : "dark"; toggleThemeVT($("theme-btn"), next === "light", () => { theme = next; safeSet("solleam-theme", theme); applyTheme(); }); };
    $("lang-btn").onclick = () => { lang = lang === "zh" ? "en" : "zh"; safeSet("solleam-lang", lang); applyLang(); };
    applyTheme(); applyLang();
  </script>
</body>
</html>`;
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runChecksOnce(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }
    if (url.pathname !== "/" && url.pathname !== "/index.html" && url.pathname !== "/api/status") {
      return new Response("Not Found", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    let state = await env.STATUS_KV.get(KV_KEY, "json");
    if (!state || !state.updatedAt) {
      state = await runChecksOnce(env);
    }
    if (url.pathname === "/api/status") {
      return new Response(JSON.stringify({ monitors: MONITORS, state }, null, 2), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" },
      });
    }
    return new Response(renderHtml(state), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" },
    });
  },
};
