/* ================= Gemini-like Chat App ================= */
(function () {
  'use strict';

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
    model: $('model'),
    systemPrompt: $('systemPrompt'),
    toggleKey: $('toggleKey'),
    testBtn: $('testBtn'),
    saveSettingsBtn: $('saveSettingsBtn'),
    settingsStatus: $('settingsStatus'),
    modelPillLabel: $('modelPillLabel'),
    modelPill: $('modelPill'),
  };

  // ---------- 存储 ----------
  function loadSettings() {
    try {
      const raw = localStorage.getItem('geminiChat.settings');
      if (raw) return Object.assign({ apiUrl: '', apiKey: '', model: '', systemPrompt: '' }, JSON.parse(raw));
    } catch (e) {}
    return { apiUrl: '', apiKey: '', model: '', systemPrompt: '' };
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
  function showWelcome() {
    els.welcomeView.classList.remove('hidden');
    els.chatView.classList.add('hidden');
    els.topbarTitle.textContent = '新对话';
  }

  function showChat() {
    els.welcomeView.classList.add('hidden');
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
    showWelcome();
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
    d.innerHTML = '<svg viewBox="0 0 32 32" width="26" height="26"><defs><linearGradient id="gAv" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4285F4"/><stop offset="45%" stop-color="#9B72CB"/><stop offset="100%" stop-color="#D96570"/></linearGradient></defs><path d="M16 3c1.5 5.2 4.8 8.5 10 10-5.2 1.5-8.5 4.8-10 10-1.5-5.2-4.8-8.5-10-10 5.2-1.5 8.5-4.8 10-10z" fill="url(#gAv)"/></svg>';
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
    if (state.settings.model) payload.model = state.settings.model;
    if (state.settings.systemPrompt) {
      payload.messages.unshift({ role: 'system', content: state.settings.systemPrompt });
    }
    return payload;
  }

  async function sendMessage(text) {
    if (!isConfigured()) {
      openSettings();
      setStatus('请先在「设置」中填写 API URL 和 API 密钥。', 'err');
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
    const url = normalizeUrl(state.settings.apiUrl);
    const ctrl = new AbortController();
    state.abortCtrl = ctrl;

    let acc = '';
    let errMsg = '';

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + state.settings.apiKey.trim(),
        },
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
          '<div class="error-strip"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="flex-shrink:0;margin-top:2px"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg><div></div></div>';
        body.querySelector('.error-strip div').textContent = '请求失败：' + errMsg;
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

  // ---------- 输入框 ----------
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
    els.model.value = state.settings.model;
    els.systemPrompt.value = state.settings.systemPrompt;
    els.settingsStatus.textContent = '';
    els.settingsStatus.className = 'settings-status';
    els.settingsModal.classList.remove('hidden');
  }

  function closeSettings() {
    els.settingsModal.classList.add('hidden');
  }

  function readSettingsForm() {
    state.settings.apiUrl = els.apiUrl.value.trim();
    state.settings.apiKey = els.apiKey.value.trim();
    state.settings.model = els.model.value.trim();
    state.settings.systemPrompt = els.systemPrompt.value.trim();
    saveSettings();
  }

  function setStatus(msg, type) {
    els.settingsStatus.textContent = msg;
    els.settingsStatus.className = 'settings-status ' + (type || '');
  }

  function updateConfigUI() {
    const ok = isConfigured();
    els.configHintBtn.classList.toggle('hidden', ok);
    const m = (state.settings.model || '').trim();
    els.modelPillLabel.textContent = m || 'Gemini Auto';
  }

  // 测试连接
  async function testConnection() {
    const url = normalizeUrl(els.apiUrl.value);
    const key = els.apiKey.value.trim();
    if (!url || !key) {
      setStatus('请先填写 API URL 和 API 密钥。', 'err');
      return;
    }
    setStatus('正在测试…');
    const btn = els.testBtn;
    btn.disabled = true;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + key,
        },
        body: JSON.stringify({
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
        setStatus('✓ 连接成功，模型：' + model, 'ok');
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
      if (e.key === 'Escape' && !els.settingsModal.classList.contains('hidden')) {
        closeSettings();
      }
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

    // 建议卡片
    document.querySelectorAll('.prompt-card').forEach(card => {
      card.addEventListener('click', () => {
        const hint = card.dataset.hint;
        if (!hint) return;
        if (!isConfigured()) {
          openSettings();
          setStatus('先在设置中填写 API URL 和 API 密钥，就能开始聊天。', 'err');
          return;
        }
        els.input.value = hint;
        autoResize();
        sendMessage(hint);
      });
    });

    // 侧栏导航项：未实现的功能给出轻提示，不做假页面
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => {
        const label = item.textContent.trim();
        showToast(label + ' 功能尚未接入');
      });
    });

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
  }

  init();
})();