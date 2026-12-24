// Solleam Public Services Uptime & Latency Monitor (Cloudflare Workers + KV + Cron)
// Only monitors PUBLIC Solleam domains; private Access-protected services are intentionally excluded.

const MONITORS = [
  { id: "main", name: "Solleam 主站", nameEn: "Solleam Main", url: "https://solleam.com/tools/", group: "core" },
  { id: "tools", name: "IT-Tools", nameEn: "IT-Tools", url: "https://tools.solleam.com/", group: "dev" },
  { id: "img", name: "Squoosh 图片压缩", nameEn: "Squoosh Image", url: "https://img.solleam.com/", group: "efficiency" },
  { id: "pdf", name: "BentoPDF", nameEn: "BentoPDF", url: "https://pdf.solleam.com/", group: "efficiency" },
  { id: "draw", name: "Excalidraw 白板", nameEn: "Excalidraw", url: "https://draw.solleam.com/", group: "efficiency" },
  { id: "md", name: "Markdown 排版", nameEn: "Markdown Editor", url: "https://md.solleam.com/", group: "efficiency" },
  { id: "qr", name: "美化二维码", nameEn: "QR Studio", url: "https://qr.solleam.com/", group: "efficiency" },
  { id: "shot", name: "代码截图美化", nameEn: "Shot Studio", url: "https://shot.solleam.com/", group: "efficiency" },
  { id: "audio", name: "音频波形剪辑", nameEn: "AudioMass", url: "https://audio.solleam.com/", group: "efficiency" },
  { id: "calc", name: "科学计算换算", nameEn: "Calc & Units", url: "https://calc.solleam.com/", group: "efficiency" },
  { id: "chef", name: "CyberChef", nameEn: "CyberChef", url: "https://chef.solleam.com/", group: "dev" },
  { id: "diff", name: "文本代码对比", nameEn: "Diff Checker", url: "https://diff.solleam.com/", group: "dev" },
  { id: "json", name: "JSON 节点图", nameEn: "JSON Graph", url: "https://json.solleam.com/", group: "dev" },
  { id: "term", name: "极客终端页", nameEn: "Web Terminal", url: "https://term.solleam.com/", group: "dev" },
  { id: "p", name: "占位图服务", nameEn: "Placeholder", url: "https://p.solleam.com/", group: "dev" },
  { id: "ip", name: "IP 自测", nameEn: "IP Check", url: "https://ip.solleam.com/", group: "dev" },
  { id: "note", name: "阅后即焚笔记", nameEn: "Burn Note", url: "https://note.solleam.com/", group: "collab" },
  { id: "focus", name: "专注白噪音", nameEn: "Focus Timer", url: "https://focus.solleam.com/", group: "focus" },
  { id: "type", name: "打字测速", nameEn: "Typing Test", url: "https://type.solleam.com/", group: "focus" },
  { id: "play", name: "极简小游戏", nameEn: "Mini Games", url: "https://play.solleam.com/", group: "focus" },
  { id: "fluid", name: "WebGL 流体", nameEn: "WebGL Fluid", url: "https://fluid.solleam.com/", group: "focus" },
  { id: "earth", name: "3D 交互地球", nameEn: "3D Globe", url: "https://earth.solleam.com/", group: "focus" },
  { id: "radio", name: "雨夜 Lo-Fi 电台", nameEn: "Lo-Fi Radio", url: "https://radio.solleam.com/", group: "focus" },
  { id: "garden", name: "数字花园画布", nameEn: "Digital Garden", url: "https://garden.solleam.com/", group: "focus" },
  { id: "clock", name: "极简艺术时钟", nameEn: "Art Clock", url: "https://clock.solleam.com/", group: "focus" },
  { id: "sand", name: "落沙物理沙盒", nameEn: "Falling Sand", url: "https://sand.solleam.com/", group: "focus" },
  { id: "life", name: "康威生命游戏", nameEn: "Game of Life", url: "https://life.solleam.com/", group: "focus" },
  { id: "maze", name: "算法迷宫寻路", nameEn: "Maze & A*", url: "https://maze.solleam.com/", group: "focus" },
  { id: "palette", name: "配色渐变生成", nameEn: "Palette Lab", url: "https://palette.solleam.com/", group: "efficiency" },
  { id: "favicon", name: "Favicon 生成器", nameEn: "Favicon Studio", url: "https://favicon.solleam.com/", group: "efficiency" },
  { id: "bpm", name: "节拍与呼吸", nameEn: "BPM & Breath", url: "https://bpm.solleam.com/", group: "focus" },
  { id: "egg404", name: "404 彩蛋跑酷", nameEn: "404 Arcade", url: "https://404.solleam.com/", group: "focus" },
];

const KV_KEY = "solleam_status_v1";
const MAX_HISTORY = 48;

async function checkOne(m) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(m.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "Solleam-Status-Monitor/1.0" },
    });
    clearTimeout(t);
    const latency = Date.now() - start;
    const up = resp.status >= 200 && resp.status < 400;
    return { id: m.id, up, status: resp.status, latency, ts: Date.now() };
  } catch {
    return { id: m.id, up: false, status: 0, latency: Date.now() - start, ts: Date.now() };
  }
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
  <style>
    :root {
      --bg: #fdfdfd; --surface: #ffffff; --surface-2: #f4f5f7;
      --fg: #1f2328; --muted: #656d76; --border: #e5e7eb;
      --accent: #006cac; --up: #16a34a; --up-soft: rgba(22,163,74,.12);
      --down: #dc2626; --down-soft: rgba(220,38,38,.12);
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
    .bars { display: grid; grid-template-columns: repeat(48, 1fr); gap: 3px; height: 26px; }
    .bar { border-radius: 3px; background: var(--surface-2); }
    .bar.up { background: var(--up); opacity: .85; }
    .bar.down { background: var(--down); }
    footer { text-align: center; font-size: 12px; color: var(--muted); padding: 16px; }
    footer a { color: var(--accent); text-decoration: none; }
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
        <button class="pill-btn" id="theme-btn" type="button">◐</button>
      </div>
    </header>

    <div class="banner" id="banner">
      <h1><span class="dot"></span><span id="banner-text"></span></h1>
      <span class="updated" id="updated"></span>
    </div>

    <div class="list" id="list"></div>
  </div>
  <footer>Powered by <a href="https://solleam.com">Solleam</a> · Checked every 5 min on Cloudflare Edge</footer>

  <script>
    const DATA = ${payload};
    const I18N = {
      zh: { allUp: "全部公开服务运行正常", degraded: "部分服务存在异常", up: "正常", down: "异常", updated: "最近检测：" },
      en: { allUp: "All Public Systems Operational", degraded: "Some Systems Degraded", up: "Operational", down: "Down", updated: "Last checked: " }
    };
    let lang = localStorage.getItem("solleam-lang") || (navigator.language.startsWith("zh") ? "zh" : "en");
    let theme = localStorage.getItem("solleam-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const $ = id => document.getElementById(id);

    function render() {
      const hist = DATA.state.history || {};
      let anyDown = false;
      const html = DATA.monitors.map(m => {
        const items = hist[m.id] || [];
        const last = items[items.length - 1];
        const isUp = last ? last.u === 1 : true;
        if (!isUp) anyDown = true;
        const upCount = items.filter(x => x.u === 1).length;
        const pct = items.length ? ((upCount / items.length) * 100).toFixed(1) + "%" : "100%";
        const latency = last ? last.l + "ms" : "-";
        const pad = Math.max(0, 48 - items.length);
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
    }

    const applyTheme = () => { document.documentElement.dataset.theme = theme; $("theme-btn").textContent = theme === "dark" ? "☀" : "☾"; };
    const applyLang = () => { $("lang-btn").textContent = lang === "zh" ? "EN" : "中"; render(); };
    $("theme-btn").onclick = () => { theme = theme === "dark" ? "light" : "dark"; localStorage.setItem("solleam-theme", theme); applyTheme(); };
    $("lang-btn").onclick = () => { lang = lang === "zh" ? "en" : "zh"; localStorage.setItem("solleam-lang", lang); applyLang(); };
    applyTheme(); applyLang();
  </script>
</body>
</html>`;
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runChecks(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    let state = await env.STATUS_KV.get(KV_KEY, "json");
    if (!state || !state.updatedAt) {
      state = await runChecks(env);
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
