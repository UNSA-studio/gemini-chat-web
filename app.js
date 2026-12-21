/* ================= Gemini-like Chat App ================= */
(function () {
  'use strict';

  // ---------- 默认配置（须在 state 之前定义，避免 TDZ 崩溃） ----------
  // 默认走服务端代理（/api/chat），密钥由 Cloudflare 环境变量提供；
  // 只有用户主动填写 apiUrl+apiKey 时才切换为浏览器直连。
  const DEFAULT_SETTINGS = {
    apiUrl: '',
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    systemPrompt: '',
  };

  // 对旧版 localStorage 做迁移：已下线的模型自动换成新默认
  const RETIRED_MODELS = [
    'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-pro',
    'gemini-1.5-flash', 'gemini-1.5-pro',
  ];

  // ==========================================================================
  // 问候语库（欢迎页大字）
  // 构成：① 官方 App 实测种子（用户手机截图）② Gemini 官方模型生成的官方风格文案
  // 机制：模仿官方「按小时选问候」——时段池加权随机，深夜抽深夜句概率更高
  // ==========================================================================
  const GREETINGS = [
    // —— 官方种子（手机 App 实测，永远保留）——
    '我们重点关注什么？',
    // —— 通用 / 时段问候（Gemini 生成）——
    '今天想聊点什么新鲜事？',
    '早安，今天的心情怎么样？',
    '中午好，吃过午饭了吗？',
    '晚上好，今天过得开心吗？',
    '随时来找我唠唠嗑！',
    '今天有什么好玩的发现吗？',
    '最近有什么烦恼吗？我来听听！',
    '下午好，来杯咖啡歇会儿吧！',
    '夜深了，今天辛苦啦！',
    '新的一天，有什么期待吗？',
    '今天的天气还不错吧？',
    '周末有什么好去处吗？',
    '有什么八卦想和我分享吗？',
    '今天过得顺利吗？',
    '随时准备听你倾诉！',
    '来聊聊你最近的爱好吧！',
    '今天看到什么有趣的电影了吗？',
    '有什么想去旅行的地方吗？',
    '聊聊你最喜欢的歌吧！',
    '今天又是充满活力的一天！',
    '午后阳光正好，聊会天吧！',
    '深夜了，还在忙什么呢？',
    '早起的一天，精神真不错！',
    '今天有什么开心的事吗？',
    '生活里总有小确幸，今天遇到了吗？',
    '来分享一下你的今日份快乐！',
    '听听音乐，放松一下吧！',
    '有什么拿手的好菜吗？',
    '最近在追什么剧呢？',
    '聊聊你的梦想吧！',
    '今天也别忘对自己好一点！',
    '有什么想吐槽的尽管说！',
    '生活需要一点幽默感！',
    '今天也是元气满满呢！',
    '闲着也是闲着，聊两句吧！',
    '你眼中的完美一天是什么样的？',
    '来跟我说说你的奇思妙想！',
    '今天过得有意义吗？',
    '累了就歇会儿，我陪你！',
    '随时欢迎来找我聊天！',
    '想到什么就说吧！',
    '好奇心是最好的开始！',
    // —— 效率 / 工作类（保留人工编写的通用句）——
    '让我们清掉一个待办事项吧！',
    '这个下午，我们从哪件事开始？',
    '今天要推进哪件事？',
    '把难题交给我吧！',
    '需要我帮你起草点什么？',
    '要写点代码吗？',
    '有什么 bug 要一起看看？',
  ];

  // 任务模式的问候语库（Gemini 生成，全部围绕待办/提醒/日程）
  const TASK_GREETINGS = [
    '让我们清掉一个待办事项吧！',
    '今天把重要日程都交给我吧！',
    '有什么需要我提醒你的吗？',
    '需要我帮你想想待办顺序吗？',
    '让我们把明天的日程安排好吧！',
    '今天有哪些待办想一起搞定？',
    '有什么定时任务交给我处理吗？',
    '需要我随时提醒你注意时间吗？',
    '让我们把琐碎的杂事都列出来吧！',
    '今天把闹钟和提醒都设置好吧！',
    '有什么重要的日子需要记下来吗？',
    '需要我帮你梳理今日日程吗？',
    '让我们开始规划美好的一天吧！',
    '今天把复杂的事情简化处理吧！',
  ];

  // —— 按时段分池（Gemini 生成，6 时段 × chat/task）——
  const GREETING_POOLS = {
    清晨: {
      chat: ["伴着晨光，今天想聊点什么新鲜事？", "早安！今天的第一杯咖啡喝了吗？", "清晨空气真好，来听首适合早晨的歌吧！", "新的一天，要不要试着写首晨间小诗？", "早起真棒！来复盘一下昨晚做了什么美梦？", "晨光正好，今天给自己定个有趣的小目标吧！", "早安！今天想了解哪个领域的冷知识？", "清晨脑洞大开，来构思一个科幻故事吧！", "早安！今天的心情是什么颜色的？", "新的一天开始了，有什么想和我说说吗？"],
      task: ["清晨第一步，把今天的日程安排好吧！", "早安！今天有哪些重要的待办事项？", "新的一天，先来勾掉第一个早晨计划吧！", "早起神清气爽，快把今天的任务列出来！", "晨光正好，让我们开始规划今天的高效时间！"],
    },
    上午: {
      chat: ["上午状态正佳，来探讨一下手头的工作灵感？", "工作间隙，来聊聊你最喜欢的休闲方式吧！", "上午好！有什么不懂的技术问题随时问我！", "阳光正好，来杯茶聊聊你的创意项目吧！", "上午思维最活跃，要不要尝试写段新代码？", "上午好！最近有什么让你觉得开心的事吗？", "抓住上午的黄金时间，我们来头脑风暴一下！", "工作累了吧，来和我随性聊聊天解解闷！", "上午好！想看看今天有什么热门话题吗？", "用一段对话开启你充实又美好的一上午吧！"],
      task: ["上午效率最高，抓紧推进一个重点任务吧！", "上午好！检查一下还有哪些待办没完成？", "趁着思路清晰，把上午的日程过一遍吧！", "上午过半，来清掉几个简单的待办事项！", "上午好！让我们集中精力攻克下一个目标！"],
    },
    中午: {
      chat: ["午饭吃了什么好吃的？快来和我分享一下！", "中午好！午休时间来听个有趣的故事吧！", "吃饱喝足，来聊聊你下午打算怎么度过？", "中午小憩一下，顺便了解一个冷门历史故事？", "午休时刻，不如探讨一下你最近在追的剧？", "中午好！今天有什么想八卦的轻松话题吗？", "惬意的午后，来构思一下周末去哪玩吧！", "中午好！让轻松的对话帮大脑彻底放个假！", "午饭后来杯茶，我们随便唠唠嗑吧！", "中午好！今天的心情有没有阳光般灿烂？"],
      task: ["午后小憩前，把下午的待办清单梳理好吧！", "中午好！下午有什么必须完成的日程吗？", "午休时间，顺手设置一个下午的开会提醒吧！", "中午整理一下，下午才能更高效地清空任务！", "午好！把下午要办的事项先列在备忘录里吧！"],
    },
    下午: {
      chat: ["下午茶时间到了，来杯咖啡聊聊天吧！", "下午好！有什么好玩的脑筋急转弯想试吗？", "工作有点困？来和我对一段英文日常对话吧！", "下午阳光正好，来规划一下周末的远行吧！", "下午好！最近有什么新学的技能想交流？", "困意袭来，来聊点提神醒脑的硬核知识吧！", "下午好！有什么创意方案需要我来帮忙润色？", "太阳快落山了，来聊聊你晚上的安排吧！", "下午好！要不要听我讲个冷笑话提提神？", "用一段愉快的对话冲散下午的疲惫感吧！"],
      task: ["下午状态回升，快把搁置的任务捡起来吧！", "下午好！查看一下接下来的日程提醒吧！", "距离下班还有多久？抓紧搞定一个待办事项！", "下午的冲刺开始了，清空剩余任务吧！", "下午好！把今天还没做完的事项推进一下！"],
    },
    晚上: {
      chat: ["夜幕降临，今天过得还算顺利吗？", "晚上好！卸下疲惫，来聊点治愈的话题吧！", "晚餐很丰盛吧？来分享一份你的私房菜谱！", "晚上时光属于自己，想看点什么好书推荐？", "晚上好！有什么新奇的想法我们来探讨一下？", "夜色渐浓，来听我给你讲个温馨的故事吧！", "晚上好！今天有什么让你感动的小瞬间吗？", "闲适的夜晚，来一场不着边际的宇宙漫游聊天？", "晚上好！最近在自学什么有趣的课程吗？", "静谧的夜晚，有什么心事都可以和我倾诉！"],
      task: ["晚上好！回顾一下今天哪些任务完美收官了？", "夜深前，把明天早上的重要日程先安排好吧！", "晚上好！检查一下有没有遗漏的深夜提醒？", "今晚的待办都清空了吗，准备迎接放松时刻吧！", "晚上好！花两分钟规划一下明天的待办清单吧！"],
    },
    深夜: {
      chat: ["夜深了，还不睡是在想什么心事吗？", "深夜好！万籁俱寂时，最适合聊聊梦想了！", "夜猫子你好！深夜脑洞在构思什么宏大世界？", "夜深人静，来听一首能伴你入眠的白噪音吧！", "深夜好！失眠的话，我陪你读一会儿诗吧！", "夜已深，放下手机，听听我讲的睡前故事吧？", "深夜还在努力吗？要注意保护眼睛早点休息呀！", "深夜好！繁星点点，你想对宇宙说些什么？", "夜深了，卸下防备，和我随意聊聊天吧！", "夜深人静，祝你今晚能做一个甜甜的好梦！"],
      task: ["夜深了，快设定一个明天早上的闹钟再睡吧！", "深夜好！把明天必须要做的事写在便签上吧！", "夜深了，别忘给明天的关键事项加个提醒！", "深夜抓紧时间休息，把待办留到明天再清吧！", "深夜好！检查一下明天的日程，然后安心睡吧！"],
    },
  };
  // 当前时段：5-9 清晨 / 9-12 上午 / 12-14 中午 / 14-18 下午 / 18-22 晚上 / 其余 深夜
  function currentBand(h) {
    h = (h == null ? new Date().getHours() : h);
    if (h >= 5 && h < 9) return '清晨';
    if (h >= 9 && h < 12) return '上午';
    if (h >= 12 && h < 14) return '中午';
    if (h >= 14 && h < 18) return '下午';
    if (h >= 18 && h < 22) return '晚上';
    return '深夜';
  }

  function pickGreeting(mode, h) {
    const band = currentBand(h);
    const pool = GREETING_POOLS[band] && GREETING_POOLS[band][mode === 'task' ? 'task' : 'chat'] || [];
    // 若该时段池空，回退到全局池
    const list = pool.length ? pool : (mode === 'task' ? TASK_GREETINGS : GREETINGS);
    let text = '';
    let guard = 0;
    do {
      text = list[Math.floor(Math.random() * list.length)];
      guard++;
    } while (list.length > 1 && text === pickGreeting.last && guard < 8);
    pickGreeting.last = text;
    return text;
  }
  // ---------- 状态 ----------
  const STORAGE_KEY = 'geminiChat.chats';
  const state = {
    settings: loadSettings(),
    chats: loadChats(),          // [{id, title, messages:[{role, content}]}]
    currentId: null,
    streaming: false,
    abortCtrl: null,
  };

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const els = {
    sidebar: $('sidebar'),
    overlay: $('sidebarOverlay'),
    chatList: $('chatList'),
    newChatBtn: $('newChatBtn'),
    settingsBtn: $('settingsBtn'),
    menuBtn: $('menuBtn'),
    topbarTitle: $('topbarTitle'),
    topSettingsBtn: $('topSettingsBtn'),
    topbar: document.querySelector('.topbar'),
    welcomeView: $('welcomeView'),
    chatView: $('chatView'),
    messages: $('messages'),
    input: $('input'),
    sendBtn: $('sendBtn'),
    stopBtn: $('stopBtn'),
    configHintBtn: $('configHintBtn'),
    composer: $('composer'),
    settingsModal: $('settingsModal'),
    apiUrl: $('apiUrl'),
    apiKey: $('apiKey'),
    modelSelectName: $('modelSelectName'),
    modelSelectMeta: $('modelSelectMeta'),
    modelPickerBtn: $('modelPickerBtn'),
    systemPrompt: $('systemPrompt'),
    toggleKey: $('toggleKey'),
    testBtn: $('testBtn'),
    saveSettingsBtn: $('saveSettingsBtn'),
    settingsStatus: $('settingsStatus'),
    modelPillLabel: $('modelPillLabel'),
    modelPill: $('modelPill'),
    themeBtn: $('themeBtn'),
    panelView: $('panelView'),
    panelTitle: $('panelTitle'),
    panelBody: $('panelBody'),
    panelBackBtn: $('panelBackBtn'),
    modelModal: $('modelModal'),
    modelCatTabs: $('modelCatTabs'),
    modelList: $('modelList'),
  };

  // ---------- 存储 ----------
  function loadSettings() {
    let merged = Object.assign({}, DEFAULT_SETTINGS);
    let dirty = false;
    try {
      const raw = localStorage.getItem('geminiChat.settings');
      if (raw) merged = Object.assign(merged, JSON.parse(raw));
    } catch (e) {}
    // 迁移旧模型：新 key 上 gemini-2.x 已下线，使用官方推荐模型；同时写回存储
    const m = (merged.model || '').trim();
    if (!m || RETIRED_MODELS.includes(m)) { merged.model = DEFAULT_SETTINGS.model; dirty = true; }
    if (dirty) { try { localStorage.setItem('geminiChat.settings', JSON.stringify(merged)); } catch (e) {} }
    return merged;
  }

  // 服务端代理状态：null=探测中/未知, true=已配置, 'nofn'=纯静态托管(无 /api), 'nokey'=有 Functions 但缺环境变量, false=其他
  let proxyState = null;

  async function probeProxy() {
    try {
      const resp = await fetch('/api/config', { method: 'GET' });
      if (!resp.ok) {
        // 纯静态服务器（如本地预览端口）：/api/config 返回 404 text/plain → 没有 Functions
        let body = '';
        try { body = await resp.text(); } catch (e) {}
        if (/API endpoint not found/i.test(body) || resp.headers.get('content-type')?.includes('text/plain')) {
          proxyState = 'nofn';
        } else {
          proxyState = 'nokey';
        }
        updateConfigUI();
        return;
      }
      const data = await resp.json().catch(() => ({}));
      if (data.configured) {
        proxyState = true;
        if (typeof data.model === 'string' && data.model) state.serverModel = data.model;
      } else {
        proxyState = 'nokey';
      }
    } catch (e) {
      proxyState = 'nofn';
    }
    updateConfigUI();
  }

  function saveSettings() {
    localStorage.setItem('geminiChat.settings', JSON.stringify(state.settings));
    updateConfigUI();
  }

  function loadChats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function saveChats() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.chats));
    renderChatList();
  }

  // ---------- 工具 ----------
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function isConfigured() {
    // 直连模式需要 apiUrl + apiKey；代理模式要求 /api/config 显示已配置
    if (state.settings.apiUrl && state.settings.apiKey) return true;
    return proxyState === true;
  }

  // 代理不可用时的准确提示
  function proxyBlockReason() {
    if (proxyState === 'nofn') {
      return '当前页面是静态托管，没有 /api 代理。请用部署在 Cloudflare Pages 的地址（带 Functions），或本地运行 `node dev-server.mjs`。';
    }
    if (proxyState === 'nokey') {
      return '服务端代理缺少密钥：请在 Cloudflare 环境变量添加 GEMINI_API_KEY 后重新部署。';
    }
    return '尚未探测到可用的代理，请稍后再试。';
  }

  // 是否走浏览器直连（用户主动填了 URL + Key）
  function isDirectMode() {
    return !!(state.settings.apiUrl && state.settings.apiKey);
  }

  function normalizeUrl(u) {
    u = (u || '').trim();
    if (!u) return '';
    // 拆出查询串/锚点，避免追加路径时破坏 ?key=… 之类的参数
    let tail = '';
    const cut = u.search(/[?#]/);
    if (cut >= 0) { tail = u.slice(cut); u = u.slice(0, cut); }
    u = u.replace(/\/+$/, '');
    // 若用户只给了 base（如 https://xxx.com/v1），自动补 chat/completions
    if (!/\/chat\/completions$/.test(u)) {
      if (/\/chat$/.test(u)) u = u.replace(/\/chat$/, '');
      u += '/chat/completions';
    }
    return u + tail;
  }

  function currentChat() {
    return state.chats.find(c => c.id === state.currentId) || null;
  }

  // ---------- 视图切换 ----------
  // 当前已展示问候对应的时段；跨时段时自动重抽刷新
  let shownBand = null;

  function refreshGreetingIfBandChanged(silent) {
    const band = currentBand();
    if (shownBand === null) { shownBand = band; return false; }
    if (band === shownBand) return false;
    shownBand = band;
    const onWelcome = !els.welcomeView.classList.contains('hidden');
    if (!onWelcome || state.streaming) return false;
    const mode = state.greetMode || 'chat';
    typeGreeting(pickGreeting(mode));
    if (!silent) showToast('进入「' + band + '」问候');
    return true;
  }

  // 欢迎页问候语：进入欢迎页时随机抽取（重载页面也重抽）；
  // 「新对话」按钮在欢迎页上不重抽（保持当前文字），从聊天返回欢迎页则重抽
  let welcomeShown = false; // 当前这条问候是否已在屏上

  function showWelcome(reshuffle = true) {
    els.welcomeView.classList.remove('hidden');
    els.chatView.classList.add('hidden');
    els.panelView.classList.add('hidden');
    document.body.classList.remove('panel-open');
    activateNav(null);
    els.topbarTitle.textContent = '新对话';

    const titleEl = document.querySelector('.welcome-title');
    if (!titleEl) return;

    if (reshuffle || !welcomeShown) {
      const mode = state.greetMode || 'chat';
      shownBand = currentBand();
      const text = pickGreeting(mode);
      welcomeShown = true;
      if (reshuffle) {
        typeGreeting(text);
      } else {
        titleEl.textContent = text;
      }
    }
  }

  function showChat() {
    els.welcomeView.classList.add('hidden');
    els.panelView.classList.add('hidden');
    document.body.classList.remove('panel-open');
    activateNav(null);
    els.chatView.classList.remove('hidden');
  }

  function switchChat(id) {
    if (state.streaming) return; // 生成中不切会话
    state.currentId = id;
    const chat = currentChat();
    if (chat) {
      els.topbarTitle.textContent = chat.title || '新对话';
      renderMessages(chat);
      showChat();
    } else {
      showWelcome();
    }
    renderChatList();
    closeSidebar();
  }

  function newChat() {
    if (state.streaming) return;
    state.currentId = null;
    els.input.value = '';
    // 「新对话」不影响当前问候语：welcomeShown=true 表示屏上文字保留，不重抽
    showWelcome(false);
    renderChatList();
    closeSidebar();
    els.input.focus();
  }

  function ensureChat() {
    let chat = currentChat();
    if (!chat) {
      chat = { id: uid(), title: '新对话', messages: [], createdAt: Date.now() };
      state.chats.push(chat);
      state.currentId = chat.id;
    }
    return chat;
  }

  function updateChatTitle(chat) {
    const firstUser = chat.messages.find(m => m.role === 'user');
    if (firstUser) {
      const t = firstUser.content.replace(/\s+/g, ' ').trim();
      chat.title = t.length > 30 ? t.slice(0, 30) + '…' : t;
    }
  }

  // ---------- 会话列表渲染 ----------
  function renderChatList() {
    els.chatList.innerHTML = '';
    [...state.chats].reverse().forEach(chat => {
      const item = document.createElement('div');
      item.className = 'chat-item' + (chat.id === state.currentId ? ' active' : '');
      item.innerHTML =
        '<span class="chat-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>' +
        '<span class="chat-title"></span>' +
        '<button class="chat-del" title="删除对话"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>';
      item.querySelector('.chat-title').textContent = chat.title || '新对话';
      item.querySelector('.chat-icon').addEventListener('click', () => switchChat(chat.id));
      item.addEventListener('click', (e) => {
        if (e.target.closest('.chat-del')) return;
        switchChat(chat.id);
      });
      item.querySelector('.chat-del').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteChat(chat.id);
      });
      els.chatList.appendChild(item);
    });
  }

  function deleteChat(id) {
    if (state.streaming) return;
    if (!confirm('删除这个对话？此操作不可恢复。')) return;
    state.chats = state.chats.filter(c => c.id !== id);
    if (state.currentId === id) {
      state.currentId = null;
      showWelcome();
    }
    saveChats();
  }

  // ---------- 消息渲染 ----------
  function userAvatar() {
    const d = document.createElement('div');
    d.className = 'avatar';
    d.textContent = '我';
    return d;
  }

  function botAvatar() {
    const d = document.createElement('div');
    d.className = 'avatar';
    d.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none">'
      + '<path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="#3186FF"/>'
      + '<path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gAvGreen)"/>'
      + '<path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gAvRed)"/>'
      + '<path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gAvYellow)"/>'
      + '<defs>'
      + '<linearGradient gradientUnits="userSpaceOnUse" id="gAvGreen" x1="7" x2="11" y1="15.5" y2="12"><stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/></linearGradient>'
      + '<linearGradient gradientUnits="userSpaceOnUse" id="gAvRed" x1="8" x2="11.5" y1="5.5" y2="11"><stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/></linearGradient>'
      + '<linearGradient gradientUnits="userSpaceOnUse" id="gAvYellow" x1="3.5" x2="17.5" y1="13.5" y2="12"><stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/></linearGradient>'
      + '</defs></svg>';
    return d;
  }

  function renderMessages(chat) {
    els.messages.innerHTML = '';
    chat.messages.forEach(m => appendMessage(m.role, m.content, false));
    scrollBottom(true);
  }

  function appendMessage(role, content, streaming = false) {
    const row = document.createElement('div');
    row.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
    row.appendChild(role === 'user' ? userAvatar() : botAvatar());
    const body = document.createElement('div');
    body.className = 'msg-body';
    row.appendChild(body);

    if (role === 'user') {
      body.textContent = content;
    } else {
      if (streaming) {
        body.innerHTML = '<span class="thinking-dots"><span></span><span></span><span></span></span>';
      } else {
        body.innerHTML = renderMarkdown(content);
        postProcess(body);
      }
    }
    els.messages.appendChild(row);
    return { row, body };
  }

  // ---------- Markdown 渲染 ----------
  const useMarked = window.marked && (window.marked.parse || window.marked.marked);

  if (useMarked) {
    if (window.marked.use) {
      window.marked.use({ breaks: true, gfm: true });
    } else if (window.marked.setOptions) {
      window.marked.setOptions({ breaks: true, gfm: true });
    }
  }

  function renderMarkdown(src) {
    let html = src;
    if (useMarked) {
      const parse = window.marked.parse || window.marked.marked;
      html = parse(src || '');
      // 清理不安全的超链接协议
      html = html.replace(/href="(javascript|vbscript|data):/gi, 'href="#not-allowed"');
    } else {
      html = '<pre>' + esc(src) + '</pre>';
    }
    if (window.DOMPurify) html = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
    return html;
  }

  // light=true 时跳过重量级处理（流式渲染用），完成后再全量处理
  function postProcess(el, light = false) {
    // 代码块补充语言标签 + 高亮（light 模式下跳过，完成时全量处理）
    el.querySelectorAll('pre code').forEach(block => {
      const lang = (block.className.match(/language-([\w+-]+)/) || [])[1] || '';
      const parent = block.closest('pre');
      const code = block.textContent;
      if (!light && window.hljs) {
        try { hljs.highlightElement(block); } catch (e) {}
      }
      if (parent && !parent.querySelector('.code-toolbar')) {
        const bar = document.createElement('div');
        bar.className = 'code-toolbar';
        bar.innerHTML = '<span>' + esc(lang || 'code') + '</span>' +
          '<button class="copy-btn">复制</button>';
        bar.querySelector('.copy-btn').addEventListener('click', () => {
          navigator.clipboard.writeText(code).then(() => {
            const b = bar.querySelector('.copy-btn');
            b.textContent = '已复制';
            setTimeout(() => { b.textContent = '复制'; }, 1500);
          }).catch(() => {});
        });
        parent.parentNode.insertBefore(bar, parent);
      }
    });

    if (light) return;

    // 链接新窗口打开
    el.querySelectorAll('a').forEach(a => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });

    // KaTeX 公式渲染（行内 $...$ 与块级 $$...$$，跳过代码块）
    if (window.renderMathInElement && window.katex) {
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true },
          ],
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
          throwOnError: false,
        });
      } catch (e) {}
    }
  }

  // ---------- 滚动 ----------
  function scrollBottom(force = false) {
    const el = els.chatView;
    requestAnimationFrame(() => {
      if (force || el.scrollTop + el.clientHeight > el.scrollHeight - 160) {
        el.scrollTop = el.scrollHeight;
      }
    });
  }

  // ---------- API 调用 ----------
  function buildPayload(messages) {
    const payload = {
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      stream: true,
    };
    // 直连模式：只在前端填了模型时带上，否则让服务端代理补默认模型
    if (state.settings.model) payload.model = state.settings.model;
    if (state.settings.systemPrompt) {
      payload.messages.unshift({ role: 'system', content: state.settings.systemPrompt });
    }
    return payload;
  }

  async function sendMessage(text) {
    if (!isConfigured()) {
      setStatus(proxyBlockReason(), 'err');
      openSettings();
      return;
    }
    if (state.streaming) return;

    const chat = ensureChat();
    const content = text.trim();
    chat.messages.push({ role: 'user', content });
    updateChatTitle(chat);

    showChat();
    renderMessages(chat);
    els.input.value = '';
    autoResize();
    scrollBottom(true);

    // 追加 AI 消息占位（thinking）
    const { body } = appendMessage('bot', '', true);
    state.streaming = true;
    els.sendBtn.classList.add('hidden');
    els.stopBtn.classList.remove('hidden');
    els.input.disabled = true;
    saveChats();

    const payload = buildPayload(chat.messages);
    // 直连模式：直接请求用户填的 URL；否则走服务端代理 /api/chat（密钥在服务端环境变量）
    const url = isDirectMode() ? normalizeUrl(state.settings.apiUrl) : '/api/chat';
    const isProxy = !isDirectMode();
    const ctrl = new AbortController();
    state.abortCtrl = ctrl;

    let acc = '';
    let errMsg = '';

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (!isProxy) {
        headers['Authorization'] = 'Bearer ' + state.settings.apiKey.trim();
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });

      if (!resp.ok) {
        let detail = '';
        try {
          const j = await resp.json();
          detail = j.error && (j.error.message || JSON.stringify(j.error)) || JSON.stringify(j).slice(0, 300);
        } catch (e) { detail = await resp.text().catch(() => ''); }
        throw new Error('HTTP ' + resp.status + (detail ? '：' + detail.slice(0, 300) : ''));
      }

      // 流式读取
      const ctype = (resp.headers.get('content-type') || '').toLowerCase();

      // 服务端忽略 stream:true、直接返回整份 JSON 的情况
      if (ctype.includes('application/json') && !ctype.includes('event-stream')) {
        const j = await resp.json();
        const msg = j.choices && j.choices[0] && (j.choices[0].message || j.choices[0].delta);
        acc = (msg && msg.content) || '';
        body.innerHTML = renderMarkdown(acc);
        postProcess(body);
        scrollBottom();
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';

      // rAF 节流：每帧最多渲染一次
      let rafPending = false;
      const renderTick = () => {
        rafPending = false;
        body.innerHTML = renderMarkdown(acc) + '<span class="typing-cursor"></span>';
        postProcess(body, true);
        scrollBottom();
      };
      const scheduleRender = () => {
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(renderTick);
        }
      };

      const consumeLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) return;
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        try {
          const j = JSON.parse(data);
          const delta = j.choices && j.choices[0] && j.choices[0].delta;
          const piece = (delta && (delta.content || delta.text)) || '';
          if (piece) {
            acc += piece;
            scheduleRender();
          }
        } catch (e) { /* 忽略非 JSON 行 */ }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });

        // 按行处理 SSE
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          consumeLine(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
        }
      }
      // 收尾：最后一行可能没有换行符；若整段只有一个 JSON 对象也在这里兜底
      if (buf.trim()) {
        if (buf.trim().startsWith('data:')) {
          consumeLine(buf);
        } else {
          try {
            const j = JSON.parse(buf);
            const msg = j.choices && j.choices[0] && (j.choices[0].message || j.choices[0].delta);
            if (msg && msg.content) acc += msg.content;
          } catch (e) {}
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        errMsg = '';
       } else {
        errMsg = e.message || String(e);
        body.innerHTML = renderMarkdown(acc) +
          '<div class="error-strip"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="flex-shrink:0;margin-top:2px"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg><div class="error-text"></div><div class="error-actions"><button class="err-retry" type="button">重试</button><button class="err-switch" type="button">换模型</button></div></div>';
        const errText = body.querySelector('.error-strip .error-text');
        errText.textContent = '请求失败：' + errMsg;
        // 503/429 等瞬时故障：提示可重试
        body.querySelector('.err-retry').addEventListener('click', () => {
          const ch = currentChat();
          if (!ch) return;
          // 去掉末尾的失败占位消息（保留用户上一条）
          if (ch.messages.length && ch.messages[ch.messages.length - 1].role === 'user') {
            const last = ch.messages.pop();
            sendMessage(last.content);
          }
        });
        body.querySelector('.err-switch').addEventListener('click', openModelModal);
      }
    } finally {
      state.streaming = false;
      state.abortCtrl = null;
      els.sendBtn.classList.remove('hidden');
      els.stopBtn.classList.add('hidden');
      els.input.disabled = false;
      els.input.focus();

      body.querySelector('.typing-cursor')?.remove();
      if (acc && !errMsg) {
        body.innerHTML = renderMarkdown(acc);
        postProcess(body);
      } else if (!acc && !errMsg) {
        // 中止且无内容
        body.innerHTML = '<div class="error-strip"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="flex-shrink:0;margin-top:2px"><rect x="3" y="3" width="18" height="18" rx="4"/></svg><div></div></div>';
        body.querySelector('.error-strip div').textContent = '已停止生成。';
      }

      if (acc) {
        chat.messages.push({ role: 'assistant', content: acc });
        saveChats();
        renderChatList();
      }
      scrollBottom(true);
    }
  }

  function stopStreaming() {
    // 只负责中断请求；按钮/输入状态的恢复统一交给 sendMessage 的 finally，避免与下一次发送竞态
    if (state.abortCtrl) {
      try { state.abortCtrl.abort(); } catch (e) {}
    }
  }

  // ---------- 主题（深/浅色） ----------
  const THEME_KEY = 'geminiChat.theme';

  function applyTheme(theme, persist) {
    // 默认（无 data-theme 属性）= 深色，贴合官方 Android App 默认深色
    if (theme !== 'dark' && theme !== 'light') theme = 'dark';
    if (theme === 'dark') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', 'light');
    if (persist !== false) {
      try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    }
    renderThemeBtn();
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function renderThemeBtn() {
    if (!els.themeBtn) return;
    const dark = currentTheme() === 'dark';
    els.themeBtn.innerHTML = dark
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    els.themeBtn.title = dark ? '切换到浅色' : '切换到深色';
  }

  function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }

  // ---------- 个性化设置（本地可调） ----------
  const PREFS_KEY = 'geminiChat.prefs';
  const defaultPrefs = { fontSize: 15.5, enterToSend: true, showSuggestions: true };
  const prefs = (function () {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return Object.assign({}, defaultPrefs, JSON.parse(raw));
    } catch (e) {}
    return Object.assign({}, defaultPrefs);
  })();

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
    applyPrefs();
  }

  function applyPrefs() {
    document.documentElement.style.setProperty('--msg-font-size', prefs.fontSize + 'px');
    const cardsEl = document.querySelector('.prompt-cards');
    if (cardsEl) cardsEl.classList.toggle('hidden', !prefs.showSuggestions);
  }

  // ---------- 侧栏功能页 ----------
  let activePanel = null;

  const PANEL_META = {
    library: { title: '内容库', render: renderLibraryPanel },
    images: { title: '图片', render: renderImagesPanel },
    scheduled: { title: '已排定', render: renderScheduledPanel },
    customize: { title: '自定义', render: renderCustomizePanel },
    videos: { title: '视频', render: renderVideosPanel },
    notebooks: { title: '笔记本', render: renderNotebooksPanel },
    'new-notebook': { title: '新建笔记本', render: renderNewNotebookPanel },
  };

  function openPanel(key) {
    const meta = PANEL_META[key];
    if (!meta) return;
    activePanel = key;
    document.body.classList.add('panel-open');
    els.welcomeView.classList.add('hidden');
    els.chatView.classList.add('hidden');
    els.panelView.classList.remove('hidden');
    els.panelTitle.textContent = meta.title;
    els.panelBody.innerHTML = '';
    els.panelBody.appendChild(meta.render());
    activateNav(key);
    closeSidebar();
  }

  function closePanel() {
    activePanel = null;
    document.body.classList.remove('panel-open');
    els.panelView.classList.add('hidden');
    activateNav(null);
    const chat = currentChat();
    if (chat) { showChat(); }
    else { showWelcome(); }
  }

  function activateNav(key) {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.nav === key);
    });
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function panelEmpty(iconSvg, text, sub) {
    const box = el('div', 'panel-empty');
    box.innerHTML = iconSvg;
    box.appendChild(el('div', '', text));
    if (sub) box.appendChild(el('div', 'panel-note', sub));
    return box;
  }

  function timeAgo(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + ' 小时前';
    const d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  // 资料库：展示全部历史对话
  function renderLibraryPanel() {
    const wrap = document.createDocumentFragment();
    const all = state.chats.slice().reverse();
    if (!all.length) {
      wrap.appendChild(panelEmpty(
        '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
        '还没有对话', '在聊天里发第一条消息，就会出现在这里。'));
      return wrap;
    }

    // 搜索框
    const search = el('div', 'panel-search');
    search.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>';
    const inp = el('input');
    inp.type = 'search';
    inp.placeholder = '搜索对话';
    search.appendChild(inp);
    wrap.appendChild(search);

    const listBox = el('div', 'panel-list');
    wrap.appendChild(listBox);

    function draw(filter) {
      listBox.innerHTML = '';
      const f = (filter || '').trim().toLowerCase();
      const list = all.filter(c => !f || (c.title || '').toLowerCase().includes(f) ||
        c.messages.some(m => (m.content || '').toLowerCase().includes(f)));
      if (!list.length) {
        listBox.appendChild(el('div', 'panel-note', '没有匹配的对话。'));
        return;
      }
      list.forEach(chat => {
        const card = el('div', 'panel-card');
        const main = el('div', 'panel-card-main');
        main.appendChild(el('div', 'panel-card-title', chat.title || '新对话'));
        main.appendChild(el('div', 'panel-card-sub', chat.messages.length + ' 条消息 · ' + timeAgo(chat.createdAt)));
        const actions = el('div', 'panel-card-actions');
        const openBtn = el('button', 'panel-btn primary', '打开');
        openBtn.addEventListener('click', () => {
          closePanel();
          switchChat(chat.id);
        });
        actions.appendChild(openBtn);
        card.appendChild(main);
        card.appendChild(actions);
        listBox.appendChild(card);
      });
    }

    inp.addEventListener('input', () => draw(inp.value));
    draw('');
    return wrap;
  }

  // 图片：汇总对话里 Markdown 图片语法
  function renderImagesPanel() {
    const wrap = document.createDocumentFragment();
    const imgs = [];
    state.chats.forEach(c => c.messages.forEach(m => {
      if (m.role !== 'assistant') return;
      const re = /!\[([^\]]*)\]\(([^)\s]+)/g;
      let hit;
      while ((hit = re.exec(m.content || ''))) imgs.push({ alt: hit[1] || '图片', url: hit[2], title: c.title });
    }));
    if (!imgs.length) {
      wrap.appendChild(panelEmpty(
        '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
        '还没有图片', '对话中出现的图片会收集在这里。'));
      return wrap;
    }
    const grid = el('div', 'panel-img-grid');
    imgs.slice(-24).reverse().forEach(it => {
      const box = el('div', 'panel-img');
      const img = document.createElement('img');
      img.src = it.url; img.alt = it.alt; img.loading = 'lazy';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:14px';
      img.onerror = () => { img.remove(); box.textContent = it.alt; };
      box.appendChild(img);
      grid.appendChild(box);
    });
    wrap.appendChild(grid);
    wrap.appendChild(el('div', 'panel-note', '共 ' + imgs.length + ' 张，来自对话内容。'));
    return wrap;
  }

  // 视频：汇总对话里的视频链接 / 可播放标签
  function renderVideosPanel() {
    const wrap = document.createDocumentFragment();
    const vids = [];
    state.chats.forEach(c => c.messages.forEach(m => {
      if (m.role !== 'assistant') return;
      const re = /(https?:\/\/[^\s)]+\.(?:mp4|webm|mov|m3u8)(?:\?[^\s)]*)?)/gi;
      let hit;
      while ((hit = re.exec(m.content || ''))) vids.push({ url: hit[1], title: c.title });
    }));
    if (!vids.length) {
      wrap.appendChild(panelEmpty(
        '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>',
        '还没有视频', '对话里出现的视频链接会列在这里。'));
      return wrap;
    }
    vids.forEach(v => {
      const card = el('div', 'panel-card');
      const main = el('div', 'panel-card-main');
      main.appendChild(el('div', 'panel-card-title', v.title || '视频'));
      const sub = el('div', 'panel-card-sub', v.url);
      sub.style.cssText = 'word-break:break-all';
      main.appendChild(sub);
      const actions = el('div', 'panel-card-actions');
      const a = el('a', 'panel-btn primary', '打开');
      a.href = v.url; a.target = '_blank'; a.rel = 'noopener';
      actions.appendChild(a);
      card.appendChild(main); card.appendChild(actions);
      wrap.appendChild(card);
    });
    return wrap;
  }

  // 定时任务：本地保存的提醒清单（无后台推送，仅记录与到期提示）
  const SCHED_KEY = 'geminiChat.scheduled';
  function loadScheduled() {
    try { return JSON.parse(localStorage.getItem(SCHED_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveScheduled(list) {
    try { localStorage.setItem(SCHED_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function renderScheduledPanel() {
    const wrap = document.createDocumentFragment();
    const list = loadScheduled();

    const addCard = el('div', 'panel-card');
    const addMain = el('div', 'panel-card-main');
    addMain.appendChild(el('div', 'panel-card-title', '添加提醒'));
    const row = el('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap';
    const txt = el('input');
    txt.placeholder = '要提醒的内容，例如：晚上 8 点开会';
    txt.style.cssText = 'flex:1;min-width:160px;border:1px solid var(--input-border);border-radius:12px;padding:8px 12px;font-family:inherit;font-size:13.5px;background:transparent;color:var(--text)';
    const time = el('input');
    time.type = 'datetime-local';
    time.style.cssText = 'border:1px solid var(--input-border);border-radius:12px;padding:8px 10px;font-family:inherit;font-size:13px;background:transparent;color:var(--text)';
    const btn = el('button', 'panel-btn primary', '添加');
    btn.addEventListener('click', () => {
      const v = txt.value.trim();
      if (!v) { showToast('请填写提醒内容'); return; }
      const arr = loadScheduled();
      arr.push({ id: uid(), text: v, at: time.value || '', createdAt: Date.now() });
      saveScheduled(arr);
      openPanel('scheduled');
    });
    row.appendChild(txt); row.appendChild(time); row.appendChild(btn);
    addMain.appendChild(row);
    addCard.appendChild(addMain);
    wrap.appendChild(addCard);

    if (!list.length) {
      wrap.appendChild(panelEmpty(
        '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        '暂无定时任务', '添加的提醒保存在本机，不会自动发送通知。'));
      return wrap;
    }

    list.slice().reverse().forEach(item => {
      const card = el('div', 'panel-card');
      const main = el('div', 'panel-card-main');
      main.appendChild(el('div', 'panel-card-title', item.text));
      main.appendChild(el('div', 'panel-card-sub', item.at ? ('时间：' + item.at.replace('T', ' ')) : '无具体时间'));
      const actions = el('div', 'panel-card-actions');
      const del = el('button', 'panel-btn', '删除');
      del.addEventListener('click', () => {
        saveScheduled(loadScheduled().filter(x => x.id !== item.id));
        openPanel('scheduled');
      });
      actions.appendChild(del);
      card.appendChild(main); card.appendChild(actions);
      wrap.appendChild(card);
    });
    return wrap;
  }

  // 个性化：真正生效的开关
  function renderCustomizePanel() {
    const wrap = document.createDocumentFragment();

    const card = el('div', 'panel-card');
    card.style.cssText = 'display:block';

    // 主题
    const themeRow = el('div', 'panel-row');
    const tText = el('div', 'panel-row-text');
    tText.appendChild(el('div', 'panel-row-title', '深色主题'));
    tText.appendChild(el('div', 'panel-row-sub', '跟随 Google Gemini 深色配色'));
    const tSwitch = el('button', 'panel-switch' + (currentTheme() === 'dark' ? ' on' : ''));
    tSwitch.setAttribute('aria-label', '切换深色主题');
    tSwitch.addEventListener('click', () => { toggleTheme(); openPanel('customize'); });
    themeRow.appendChild(tText); themeRow.appendChild(tSwitch);
    card.appendChild(themeRow);

    // 字号
    const fontRow = el('div', 'panel-row');
    fontRow.style.flexWrap = 'wrap';
    const fText = el('div', 'panel-row-text');
    fText.appendChild(el('div', 'panel-row-title', '字号'));
    fText.appendChild(el('div', 'panel-row-sub', '对话正文大小：' + prefs.fontSize + ' px'));
    const chips = el('div', 'panel-chips');
    [14, 15.5, 17, 19].forEach(size => {
      const c = el('button', 'panel-chip' + (prefs.fontSize === size ? ' active' : ''), size + 'px');
      c.addEventListener('click', () => { prefs.fontSize = size; savePrefs(); openPanel('customize'); });
      chips.appendChild(c);
    });
    fontRow.appendChild(fText);
    fontRow.appendChild(chips);
    card.appendChild(fontRow);

    // 回车发送
    const sendRow = el('div', 'panel-row');
    const sText = el('div', 'panel-row-text');
    sText.appendChild(el('div', 'panel-row-title', '按 Enter 发送'));
    sText.appendChild(el('div', 'panel-row-sub', '关闭后 Enter 换行，用按钮发送'));
    const sSwitch = el('button', 'panel-switch' + (prefs.enterToSend ? ' on' : ''));
    sSwitch.addEventListener('click', () => { prefs.enterToSend = !prefs.enterToSend; savePrefs(); openPanel('customize'); });
    sendRow.appendChild(sText); sendRow.appendChild(sSwitch);
    card.appendChild(sendRow);

    // 欢迎页建议卡片
    const sugRow = el('div', 'panel-row');
    const gText = el('div', 'panel-row-text');
    gText.appendChild(el('div', 'panel-row-title', '显示欢迎建议'));
    gText.appendChild(el('div', 'panel-row-sub', '新对话时显示 4 张建议卡片'));
    const gSwitch = el('button', 'panel-switch' + (prefs.showSuggestions ? ' on' : ''));
    gSwitch.addEventListener('click', () => { prefs.showSuggestions = !prefs.showSuggestions; savePrefs(); openPanel('customize'); });
    sugRow.appendChild(gText); sugRow.appendChild(gSwitch);
    card.appendChild(sugRow);

    wrap.appendChild(card);
    wrap.appendChild(el('div', 'panel-note', '以上设置保存在本机，立即生效。'));
    return wrap;
  }

  // 笔记本：本地保存
  const NB_KEY = 'geminiChat.notebooks';
  function loadNotebooks() {
    try { return JSON.parse(localStorage.getItem(NB_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveNotebooks(list) {
    try { localStorage.setItem(NB_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function renderNotebooksPanel() {
    const wrap = document.createDocumentFragment();
    const list = loadNotebooks();
    if (!list.length) {
      wrap.appendChild(panelEmpty(
        '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4a2 2 0 0 1 2-2h13v18H6a2 2 0 0 0-2 2z"/><path d="M4 20V4"/></svg>',
        '还没有笔记本', '点击左下「新建笔记本」创建。'));
      return wrap;
    }
    list.forEach(nb => {
      const card = el('div', 'panel-card');
      const main = el('div', 'panel-card-main');
      main.appendChild(el('div', 'panel-card-title', nb.name));
      main.appendChild(el('div', 'panel-card-sub', timeAgo(nb.createdAt) + '创建' + (nb.notes ? ' · ' + nb.notes.slice(0, 40) : '')));
      const actions = el('div', 'panel-card-actions');
      const del = el('button', 'panel-btn', '删除');
      del.addEventListener('click', () => {
        saveNotebooks(loadNotebooks().filter(x => x.id !== nb.id));
        openPanel('notebooks');
      });
      actions.appendChild(del);
      card.appendChild(main); card.appendChild(actions);
      wrap.appendChild(card);
    });
    return wrap;
  }

  function renderNewNotebookPanel() {
    const wrap = document.createDocumentFragment();
    const card = el('div', 'panel-card');
    card.style.cssText = 'display:block';
    card.appendChild(el('div', 'panel-card-title', '笔记本名称'));
    const inp = el('input');
    inp.placeholder = '例如：英语单词本';
    inp.style.cssText = 'width:100%;margin-top:8px;border:1px solid var(--input-border);border-radius:12px;padding:10px 12px;font-family:inherit;font-size:14px;background:transparent;color:var(--text)';
    card.appendChild(inp);
    const btn = el('button', 'panel-btn primary', '创建');
    btn.style.marginTop = '10px';
    btn.addEventListener('click', () => {
      const name = inp.value.trim();
      if (!name) { showToast('请填写名称'); return; }
      const arr = loadNotebooks();
      arr.push({ id: uid(), name, createdAt: Date.now() });
      saveNotebooks(arr);
      showToast('已创建笔记本');
      openPanel('notebooks');
    });
    card.appendChild(btn);
    wrap.appendChild(card);
    return wrap;
  }

  // ---------- 模型选择器（按用途分类 + 免费层用量 + 不可用禁选） ----------
  let activeModelCat = '全部';

  function modelCategories() {
    const list = window.GEMINI_MODELS || [];
    const cats = [];
    list.forEach(m => { if (!cats.includes(m.category)) cats.push(m.category); });
    return ['全部'].concat(cats);
  }

  function openModelModal() {
    activeModelCat = '全部';
    renderModelTabs();
    renderModelList();
    els.modelModal.classList.remove('hidden');
  }

  function closeModelModal() {
    els.modelModal.classList.add('hidden');
  }

  function renderModelTabs() {
    els.modelCatTabs.innerHTML = '';
    modelCategories().forEach(cat => {
      const b = document.createElement('button');
      b.className = 'model-cat-tab' + (cat === activeModelCat ? ' active' : '');
      const list = window.GEMINI_MODELS || [];
      const cnt = cat === '全部' ? list.length : list.filter(m => m.category === cat && m.available).length;
      b.textContent = cat + ' (' + cnt + ')';
      b.addEventListener('click', () => {
        activeModelCat = cat;
        renderModelTabs();
        renderModelList();
      });
      els.modelCatTabs.appendChild(b);
    });
  }

  function limitText(m) {
    const parts = [];
    if (m.rpd && m.rpd !== '-') parts.push('RPD ' + m.rpd);
    if (m.rpm && m.rpm !== '-') parts.push('RPM ' + m.rpm);
    if (m.tpm && m.tpm !== '-') parts.push('TPM ' + m.tpm);
    return parts.join(' · ');
  }

  function renderModelList() {
    els.modelList.innerHTML = '';
    const all = window.GEMINI_MODELS || [];
    const cur = (state.settings.model || '').trim() || DEFAULT_SETTINGS.model;

    const showCats = activeModelCat === '全部'
      ? modelCategories().slice(1)
      : [activeModelCat];

    showCats.forEach(cat => {
      const items = all.filter(m => m.category === cat);
      if (!items.length) return;

      const head = document.createElement('div');
      head.className = 'model-group-head';
      const avail = items.filter(m => m.available).length;
      head.textContent = cat + ' · ' + avail + ' 可用 / ' + items.length;
      els.modelList.appendChild(head);

      // 可用在前，不可用在后
      items.slice().sort((a, b) => (b.available ? 1 : 0) - (a.available ? 1 : 0)).forEach(m => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'model-item' + (m.id === cur ? ' current' : '') + (m.available ? '' : ' disabled');
        row.disabled = !m.available;
        row.setAttribute('aria-disabled', String(!m.available));

        const left = document.createElement('div');
        left.className = 'model-item-main';
        const nm = document.createElement('div');
        nm.className = 'model-item-name';
        nm.textContent = m.name || m.id;
        if (m.id !== m.name) {
          const idd = document.createElement('span');
          idd.className = 'model-item-id';
          idd.textContent = ' ' + m.id;
          nm.appendChild(idd);
        }
        left.appendChild(nm);
        const lim = limitText(m);
        const sub = document.createElement('div');
        sub.className = 'model-item-sub';
        sub.textContent = m.available ? (lim || '免费层可用') : ('✕ ' + (m.reason || '不可用'));
        left.appendChild(sub);
        if (m.available && m.warning) {
          const w = document.createElement('div');
          w.className = 'model-item-warn';
          w.textContent = '⚠ ' + m.warning + '（可重试）';
          left.appendChild(w);
        }

        const right = document.createElement('div');
        right.className = 'model-item-right';
        if (m.id === cur) right.textContent = '✓';
        else if (m.available) right.textContent = '选择';
        else right.textContent = '不可用';

        row.appendChild(left);
        row.appendChild(right);

        if (m.available) {
          row.addEventListener('click', () => {
            state.settings.model = m.id;
            saveSettings();
            renderModelSelectRow();
            updateConfigUI();
            closeModelModal();
            showToast('已选择 ' + m.name);
          });
        }
        els.modelList.appendChild(row);
      });
    });
  }

  // ---------- 输入框 ----------
  // ---------- 问候语打字机（打字机 + 退格效果，全局） ----------
  let typeTimer = null;

  // 打字机：先逐字退格删掉旧字，再逐字打出新字
  function typeGreeting(text) {
    const title = document.querySelector('.welcome-title');
    if (!title) return;
    if (typeTimer) { clearInterval(typeTimer); typeTimer = null; }

    const old = title.textContent || '';
    let i = old.length;   // 从末尾开始删
    let out = text;
    let j = 0;

    // 光标元素
    title.classList.add('typing');

    if (old.length === 0) {
      // 无旧内容：直接打出
      typeTimer = setInterval(() => {
        j++;
        title.textContent = out.slice(0, j);
        if (j >= out.length) {
          clearInterval(typeTimer); typeTimer = null;
          title.classList.remove('typing');
        }
      }, 55);
      return;
    }

    // 先退格
    typeTimer = setInterval(() => {
      i--;
      title.textContent = old.slice(0, Math.max(0, i));
      if (i <= 0) {
        clearInterval(typeTimer); typeTimer = null;
        // 再打出
        typeTimer = setInterval(() => {
          j++;
          title.textContent = out.slice(0, j);
          if (j >= out.length) {
            clearInterval(typeTimer); typeTimer = null;
            title.classList.remove('typing');
          }
        }, 55);
      }
    }, 28);
  }


  function autoResize() {
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 200) + 'px';
  }

  // ---------- 侧栏（移动端） ----------
  function openSidebar() {
    els.sidebar.classList.add('open');
    els.overlay.classList.add('show');
  }
  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.overlay.classList.remove('show');
  }

  // ---------- 设置 ----------
  function openSettings() {
    els.apiUrl.value = state.settings.apiUrl;
    els.apiKey.value = state.settings.apiKey;
    els.systemPrompt.value = state.settings.systemPrompt;
    els.settingsStatus.textContent = '';
    els.settingsStatus.className = 'settings-status';
    renderModelSelectRow();
    els.settingsModal.classList.remove('hidden');
  }

  function renderModelSelectRow() {
    const id = (state.settings.model || '').trim() || DEFAULT_SETTINGS.model;
    const models = window.GEMINI_MODELS || [];
    const mm = models.find(x => x.id === id);
    if (els.modelSelectName) els.modelSelectName.textContent = mm ? mm.name : id;
    if (els.modelSelectMeta) {
      if (!mm) { els.modelSelectMeta.textContent = id; return; }
      const lim = [mm.rpm && mm.rpm !== '-' ? 'RPM ' + mm.rpm : '', mm.rpd && mm.rpd !== '-' ? 'RPD ' + mm.rpd : ''].filter(Boolean).join(' · ');
      els.modelSelectMeta.textContent = mm.category + (lim ? ' · ' + lim : '') + (mm.available ? '' : ' · 不可用');
    }
  }

  function closeSettings() {
    // MD3 退出动画：先播收起动画，结束后再隐藏
    const modal = els.settingsModal;
    if (modal.classList.contains('hidden') || modal.classList.contains('closing')) return;
    modal.classList.add('closing');
    setTimeout(() => {
      modal.classList.add('hidden');
      modal.classList.remove('closing');
    }, 170);
  }

  function readSettingsForm() {
    state.settings.apiUrl = els.apiUrl.value.trim();
    state.settings.apiKey = els.apiKey.value.trim();
    state.settings.systemPrompt = els.systemPrompt.value.trim();
    saveSettings();
    renderModelSelectRow();
  }

  function setStatus(msg, type) {
    els.settingsStatus.textContent = msg;
    els.settingsStatus.className = 'settings-status ' + (type || '');
  }

  function updateConfigUI() {
    const ok = isConfigured();
    // 「+」按钮常驻（官方样式）；未配置时加高亮状态提示用户点
    els.configHintBtn.classList.toggle('warn', !ok);
    els.configHintBtn.title = ok ? '设置' : proxyBlockReason();
    const m = (state.settings.model || '').trim();
    els.modelPillLabel.textContent = m || 'Gemini Auto';
  }

  // 测试连接：代理模式下测 /api/chat（不接触密钥）；直连模式测用户填的 URL+Key
  async function testConnection() {
    const direct = !!(els.apiUrl.value.trim() && els.apiKey.value.trim());
    let url, key;
    if (direct) {
      url = normalizeUrl(els.apiUrl.value);
      key = els.apiKey.value.trim();
    } else {
      url = '/api/chat';
      key = '';
    }
    if (!direct && proxyState !== true) {
      setStatus(proxyBlockReason(), 'err');
      return;
    }
    setStatus('正在测试…');
    const btn = els.testBtn;
    btn.disabled = true;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const headers = { 'Content-Type': 'application/json' };
      if (direct) headers['Authorization'] = 'Bearer ' + key;
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: (state.settings.model || '').trim() || DEFAULT_SETTINGS.model,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 5,
          stream: false,
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const model = data.model || '（未返回）';
        setStatus('✓ ' + (direct ? '直连' : '代理') + '连接成功，模型：' + model, 'ok');
        if (!direct) proxyState = true;
      } else {
        let detail = '';
        try {
          const j = await resp.json();
          detail = (j.error && (j.error.message || j.error.code)) || JSON.stringify(j);
        } catch (e) { detail = await resp.text().catch(() => ''); }
        setStatus('✗ HTTP ' + resp.status + '：' + String(detail).slice(0, 200), 'err');
      }
    } catch (e) {
      setStatus('✗ 连接失败：' + (e.message || e), 'err');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- 事件绑定 ----------
  function bind() {
    els.newChatBtn.addEventListener('click', newChat);
    els.menuBtn.addEventListener('click', openSidebar);
    els.overlay.addEventListener('click', closeSidebar);

    els.settingsBtn.addEventListener('click', openSettings);
    els.topSettingsBtn.addEventListener('click', openSettings);
    els.configHintBtn.addEventListener('click', openSettings);

    // 关闭弹窗
    els.settingsModal.querySelectorAll('[data-close-modal]').forEach(el => {
      el.addEventListener('click', closeSettings);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!els.modelModal.classList.contains('hidden')) { closeModelModal(); return; }
        if (!els.settingsModal.classList.contains('hidden')) closeSettings();
      }
    });

    // 模型选择器：点「模型」行 / 底部 model pill 打开
    if (els.modelPickerBtn) els.modelPickerBtn.addEventListener('click', openModelModal);
    els.modelPill.addEventListener('click', openModelModal);
    els.modelModal.querySelectorAll('[data-close-model]').forEach(el => {
      el.addEventListener('click', closeModelModal);
    });

    els.toggleKey.addEventListener('click', () => {
      const input = els.apiKey;
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    els.saveSettingsBtn.addEventListener('click', () => {
      readSettingsForm();
      setStatus('✓ 已保存', 'ok');
      setTimeout(closeSettings, 700);
    });

    els.testBtn.addEventListener('click', testConnection);

    // 发送
    els.sendBtn.addEventListener('click', () => {
      const v = els.input.value.trim();
      if (v && !state.streaming) sendMessage(v);
    });
    els.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        if (!prefs.enterToSend) return;
        e.preventDefault();
        const v = els.input.value.trim();
        if (v && !state.streaming) sendMessage(v);
      }
    });
    els.input.addEventListener('input', autoResize);

    // 停止
    els.stopBtn.addEventListener('click', stopStreaming);

    // 顶栏滚动阴影
    els.chatView.addEventListener('scroll', () => {
      els.topbar.classList.toggle('scrolled', els.chatView.scrollTop > 4);
    });

  // 分段按钮（聊天 / 任务）：切换时重抽问候语并打字机呈现
    document.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn').forEach(b => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        const mode = btn.textContent.trim() === '任务' ? 'task' : 'chat';
        state.greetMode = mode;
        typeGreeting(pickGreeting(mode));
      });
    });

    // 侧栏导航项：打开真实功能页
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => {
        const key = item.dataset.nav;
        if (key) openPanel(key);
      });
    });

    // 主题切换 + 面板返回
    if (els.themeBtn) els.themeBtn.addEventListener('click', toggleTheme);
    els.panelBackBtn.addEventListener('click', closePanel);

    // 收起侧栏（桌面）
    const collapseBtn = $('collapseBtn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const collapsed = els.sidebar.classList.toggle('collapsed');
        try { localStorage.setItem('geminiChat.sidebarCollapsed', collapsed ? '1' : '0'); } catch (e) {}
      });
    }

    // 模型 pill：打开设置
    els.modelPill.addEventListener('click', openSettings);
  }

  // ---------- 轻提示 ----------
  let toastTimer = null;
  function showToast(msg) {
    let t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- 初始化 ----------
  function init() {
    bind();
    updateConfigUI();

    // 探测服务端代理是否已配置（决定能否直接发消息）
    probeProxy();

    // 恢复主题
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      applyTheme(savedTheme === 'light' ? 'light' : 'dark', false);
    } catch (e) { applyTheme('dark', false); }

    // 应用偏好
    applyPrefs();
    const cardsEl = document.querySelector('.prompt-cards');
    if (cardsEl) cardsEl.classList.toggle('hidden', !prefs.showSuggestions);

    try {
      if (localStorage.getItem('geminiChat.sidebarCollapsed') === '1') {
        els.sidebar.classList.add('collapsed');
      }
    } catch (e) {}
    if (state.chats.length) {
      state.currentId = state.chats[state.chats.length - 1].id;
      switchChat(state.currentId);
    } else {
      showWelcome();
    }
    renderChatList();
    els.input.focus();

    // 定时检查时段变化：每 60 秒一次；从后台回来也立即检查
    setInterval(() => refreshGreetingIfBandChanged(false), 60000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshGreetingIfBandChanged(false);
    });
  }

  init();
})();