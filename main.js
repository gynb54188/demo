// guoapp 站源模块骨架
// 改两个地方就能跑：① SITE 配置  ② RE 正则（照抄真实页面的 HTML 结构）
// 记住三条硬约束：函数必须同步返回、没有 fetch/URL/Buffer、只能请求 manifest 里 hosts 的域名。

// ===== ① 站点配置 =====
const SITE = {
  baseUrl: "https://demo.com",
  name: "示例站",
  userAgent:
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  pageSize: 24,
};

const CATEGORIES = [
  { id: "1", name: "短剧" },
  { id: "2", name: "悬疑" },
];

// ===== ② 页面结构正则（打开真实页面源码，照着自己的 DOM 改）=====
const RE = {
  // 列表里的一张卡片：分组 1 = 站点内的剧 ID，分组 2 = 标题，分组 3 = 卡片剩余 HTML（抠封面用）
  card: /<a class="card" href="\/d\/(\d+)\.html"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g,
  cover: /data-src="([^"]+)"/,
  // 详情页
  title: /<h1[^>]*>([\s\S]*?)<\/h1>/,
  intro: /<div class="intro">([\s\S]*?)<\/div>/,
  total: /共\s*(\d+)\s*集/,
  // 选集链接：分组 1 = 播放页路径，分组 2 = 标题
  play: /<a href="(\/play\/[\w-]+\.html)"[^>]*>([^<]*)<\/a>/g,
  // 播放页里的真实地址
  now: /var\s+now\s*=\s*["']([^"']+)["']/,
  media: /https?:\/\/[^"'\s<>\\]+\.(?:m3u8|mp4)/,
};

const ENTITY = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

// ===== 工具 =====
function clean(text) {
  if (!text) {
    return "";
  }
  return text
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITY[entity])
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fixUrl(raw) {
  raw = (raw || "").trim();
  if (raw === "") {
    return "";
  }
  if (raw.indexOf("//") === 0) {
    raw = "https:" + raw;
  } else if (raw.charAt(0) === "/") {
    raw = SITE.baseUrl + raw;
  }
  let parsed = null;
  try {
    parsed = host.parseUrl(raw);
  } catch (failure) {
    return "";
  }
  const scheme = parsed.scheme === "https" || parsed.scheme === "http";
  return scheme && parsed.hostname && !parsed.userInfo ? parsed.href : "";
}

function get(path) {
  const url = path.indexOf("http") === 0 ? path : SITE.baseUrl + path;
  return host.fetchText({ url: url, referer: SITE.baseUrl + "/", userAgent: SITE.userAgent }).body;
}

function numericId(value) {
  const trimmed = (value || "").trim();
  return /^\d{1,12}$/.test(trimmed) && parseInt(trimmed, 10) > 0;
}

// 剧对象：字段白名单见模板 README，id/source/sourceId 必须按下面这样填
function toDrama(sourceId, title, extra) {
  return Object.assign(
    {
      id: host.dramaId(sourceId),
      source: host.source,
      sourceId: sourceId,
      title: title,
      name: title,
    },
    extra
  );
}

function parseCards(body) {
  const items = [];
  const seen = {};
  for (const match of body.matchAll(RE.card)) {
    const id = match[1];
    const title = clean(match[2]);
    if (!numericId(id) || title === "" || seen[id]) {
      continue;
    }
    seen[id] = true;
    const coverMatch = match[3].match(RE.cover);
    const cover = coverMatch ? fixUrl(coverMatch[1]) : "";
    items.push(toDrama(id, title, { cover: cover }));
    if (items.length >= SITE.pageSize) {
      break;
    }
  }
  return items;
}

// ===== 接口 1：分类 =====
function validCategory(category) {
  if (category === "") {
    return true;
  }
  return CATEGORIES.some((entry) => entry.id === category);
}

function categories() {
  return CATEGORIES;
}

// ===== 接口 2：分类分页 =====
function catalogPage(page, category) {
  if (page < 1 || page > 100000) {
    throw new Error(SITE.name + "目录页码无效");
  }
  if (!validCategory(category)) {
    throw new Error(SITE.name + "分类无效");
  }
  category = category || CATEGORIES[0].id;
  const path = page > 1 ? "/list/" + category + "_" + page + ".html" : "/list/" + category + ".html";
  const items = parseCards(get(path));
  return { items: items, hasMore: items.length >= SITE.pageSize };
}

// ===== 接口 3：搜索（manifest 里声明 search 才会被调用）=====
function search(page, query) {
  query = (query || "").trim();
  if (query === "" || query.length > 128) {
    throw new Error(SITE.name + "搜索关键词无效");
  }
  const path = "/search?wd=" + encodeURIComponent(query) + "&page=" + page;
  const items = parseCards(get(path));
  return { items: items, hasMore: items.length >= SITE.pageSize };
}

// ===== 接口 4：详情 + 选集 =====
function detail(sourceId) {
  if (!numericId(sourceId)) {
    throw new Error(SITE.name + "剧集 ID 无效");
  }
  const body = get("/d/" + sourceId + ".html");
  const titleMatch = body.match(RE.title);
  const title = titleMatch ? clean(titleMatch[1]) : "";
  if (title === "") {
    throw new Error(SITE.name + "详情页缺少剧名");
  }
  const introMatch = body.match(RE.intro);
  const intro = introMatch ? clean(introMatch[1]).slice(0, 12000) : "";
  const coverMatch = body.match(RE.cover);
  const totalMatch = body.match(RE.total);

  const chapters = [];
  const seen = {};
  let order = 0;
  for (const match of body.matchAll(RE.play)) {
    order++;
    const pageUrl = match[1];
    if (seen[pageUrl]) {
      continue;
    }
    seen[pageUrl] = true;
    // 关键：key 里存播放页路径，resolveMedia 时能原样取回；chapterId 格式发布后不能改
    chapters.push({
      id: host.chapterId(sourceId, pageUrl),
      source: host.source,
      title: clean(match[2]) || "第 " + order + " 集",
      currentEpisode: order,
      pageUrl: pageUrl,
      referer: SITE.baseUrl + "/",
    });
  }
  if (chapters.length === 0) {
    throw new Error(SITE.name + "未找到可用分集");
  }

  return {
    drama: toDrama(sourceId, title, {
      cover: coverMatch ? fixUrl(coverMatch[1]) : "",
      intro: intro,
      desc: intro,
      totalEpisode: totalMatch ? parseInt(totalMatch[1], 10) : chapters.length,
    }),
    chapters: chapters,
  };
}

// ===== 接口 5：解析播放地址 =====
function resolveMedia(task) {
  const chapter = task.chapter || {};
  const prefix = host.chapterId("", "");
  let pageUrl = "";
  if (chapter.id && chapter.id.indexOf(prefix) === 0) {
    pageUrl = chapter.id.slice(prefix.length);
  }
  if (pageUrl === "") {
    pageUrl = chapter.pageUrl || "";
  }
  if (pageUrl === "") {
    throw new Error(SITE.name + "分集信息无效，请刷新详情");
  }

  const body = get(pageUrl);
  const nowMatch = body.match(RE.now);
  let address = nowMatch ? nowMatch[1].trim() : "";
  if (address === "") {
    const anyMatch = body.match(RE.media);
    address = anyMatch ? anyMatch[0] : "";
  }
  if (address === "") {
    throw new Error(SITE.name + "该集暂无可用播放地址");
  }
  if (address.indexOf("//") === 0) {
    address = "https:" + address;
  }

  const media = { url: address, referer: SITE.baseUrl + "/" };
  // m3u8 交给宿主重写播放列表（解密 EXT-X-KEY、改相对路径），mp4 直接返回
  return address.toLowerCase().indexOf(".m3u8") >= 0
    ? host.prepareWebMedia(media, SITE.name)
    : media;
}

module.exports = {
  validCategory: validCategory,
  categories: categories,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
