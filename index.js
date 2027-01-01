/**
 * @name 聊天翻译
 * @version 1.0.0
 * @description 英雄联盟客户端聊天自动翻译插件
 * @author kkcat-77
 * @link https://github.com/KKCAT-77
 */
// chat-translator — Pengu Loader 插件（兼容 Pengu 1.1.x 与 1.2+）
// 功能：英雄联盟客户端聊天（好友私聊 / 群聊 / 大厅与选人房间聊天）自动把非目标语言消息翻译成所选语言，
//       译文后方带「⚙ 翻译 / ⚙ 原文」切换按钮；好友私聊的翻译记录会持久保存，重新登录后仍可查看。
// 兼容：
//   - Pengu 1.1.x：配置读取 config.json（可被 DataStore 覆盖），按 Ctrl+Shift+T 打开内置设置窗口；
//   - Pengu 1.2+ ：额外支持 Settings 设置面板（Ctrl+Shift+T）与 context.fs 写回 config.json。
// 支持服务商：通义千问（百炼）、DeepSeek、OpenAI、Google Gemini、Anthropic Claude、さくらのAI Engine（日本）、自定义 OpenAI 兼容接口。
// 编码：UTF-8（无 BOM）。

import fileConfig from './config.json';

const PLUGIN_ID = 'chat-translator';
const LOG = '[chat-translator]';
const CONFIG_FILE = 'config.json';
const WIDGET_CLASS = 'sona-translator-widget';
const TRANSLATIONS_KEY = 'chat-translator/translations/v1';
const MAX_STORED_TRANSLATIONS = 800;

// 翻译服务商预设（endpoint 为完整请求地址；OpenAI 兼容或 Anthropic 原生）
const PROVIDERS = {
  qwen: {
    label: '通义千问 · 阿里云百炼',
    type: 'openai',
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    model: 'qwen-turbo',
    modelsHint: 'Common：qwen-turbo / qwen-plus / qwen-max',
  },
  deepseek: {
    label: 'DeepSeek · 深度求索',
    type: 'openai',
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    model: 'deepseek-chat',
    modelsHint: '常用：deepseek-chat / deepseek-reasoner',
  },
  openai: {
    label: 'OpenAI',
    type: 'openai',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    modelsHint: '例如：gpt-4o-mini / gpt-4.1-mini（以控制台可用模型为准）',
  },
  gemini: {
    label: 'Google Gemini',
    type: 'openai',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-2.5-flash',
    modelsHint: '例如：gemini-2.5-flash（使用 Gemini 的 OpenAI 兼容端点）',
  },
  anthropic: {
    label: 'Anthropic Claude',
    type: 'anthropic',
    endpoint: 'https://api.anthropic.com/v1/messages',
    model: 'claude-3-5-haiku-latest',
    modelsHint: '例如：claude-3-5-haiku-latest（以控制台可用模型为准）',
  },
  sakura: {
    label: 'さくらのAI Engine · 日本',
    type: 'openai',
    endpoint: 'https://api.ai.sakura.ad.jp/v1/chat/completions',
    model: 'gpt-oss-120b',
    modelsHint: '例如：gpt-oss-120b / llm-jp-3.1-8x13b-instruct4',
  },
  custom: {
    label: '自定义 · OpenAI 兼容接口',
    type: 'openai',
    endpoint: '',
    model: '',
    modelsHint: '填写服务商提供的完整 chat/completions 地址和模型名（如 Sakana Namazu、PLaMo、Ollama、OpenRouter 等）',
  },
};

const LANGUAGES = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' },
  { value: 'ko', label: '한국어' },
  { value: 'ru', label: 'Русский' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'pt', label: 'Português' },
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'th', label: 'ไทย' },
  { value: 'id', label: 'Bahasa Indonesia' },
  { value: 'ar', label: 'العربية' },
  { value: 'tr', label: 'Türkçe' },
];
const LANG_NAMES = {};
for (const item of LANGUAGES) LANG_NAMES[item.value] = item.label;

const DEFAULT_CONFIG = {
  enabled: true,
  provider: 'qwen',
  apiKey: '',
  endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  model: 'qwen-turbo',
  targetLang: 'zh-CN',
};

// ---------------------------------------------------------------------------
// 全局状态
// ---------------------------------------------------------------------------
let ctx = null;
const config = { ...DEFAULT_CONFIG };
let started = false;
let pluginStartTime = Date.now();
let settingsModal = null;
let settingsHandle = null;
let lastSettingsProvider = null;

const me = { id: null, pid: null, summonerId: null };
let mePromise = null;

const seenMessages = new Set();      // 已处理过的消息 key，防重复
const recById = new Map();           // message.id -> 翻译记录（聊天窗口气泡用，含已持久化的）
const recsByNorm = new Map();        // 规范化原文 -> [翻译记录]（房间聊天按原文匹配用）
const boundContent = new WeakMap();  // .message 内容元素 -> 绑定状态

const convLastMessageId = new Map(); // conversationId -> 上次看到的 lastMessage.id
const convTypeById = new Map();      // conversationId -> 会话类型（chat / groupchat / lobby / championSelect / postGame ...）
const convTimers = new Map();        // conversationId -> 防抖定时器
const observedDocs = new WeakSet();  // 已挂 MutationObserver 的 document
let scanTimer = null;
let pollTimer = null;

// 私聊翻译持久化：msgId -> { c: conversationId, o: 原文, t: 译文, s: 保存时间戳 }
const persisted = new Map();
let saveTranslationsTimer = null;

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------
export async function init(context) {
  ctx = context;
  pluginStartTime = Date.now();
  loadConfig();
  loadStoredTranslations();

  // 1.2+ 使用官方 Settings 面板；1.1.x 使用内置设置窗口（Ctrl+Shift+T）
  if (hasSettingsApi()) {
    registerSettings();
  } else {
    registerFallbackHotkey();
    console.info(LOG, '检测到 Pengu 1.1.x（无 Settings API）：按 Ctrl+Shift+T 打开内置设置窗口；配置读取自 config.json');
  }

  console.info(LOG, '已加载配置：', {
    enabled: config.enabled,
    provider: config.provider,
    endpoint: resolveEndpoint(),
    model: String(config.model || '') || (PROVIDERS[config.provider] && PROVIDERS[config.provider].model) || '',
    targetLang: config.targetLang,
    apiKey: config.apiKey ? '已填写(' + String(config.apiKey).slice(0, 6) + '…)' : '未填写',
  });

  // 监听 LCU 事件。Pengu 的 socket.observe 不支持通配符，
  // 所以订阅 'all'（OnJsonApiEvent），再在回调里按 uri 过滤。
  try {
    if (context.socket && typeof context.socket.observe === 'function') {
      context.socket.observe('all', onSocketEvent);
    } else {
      console.warn(LOG, 'context.socket 不可用，无法订阅聊天事件，将只依赖轮询兜底');
    }
  } catch (err) {
    console.warn(LOG, 'socket 订阅失败，将只依赖轮询兜底', err);
  }

  // 先挂载一次 DOM 观察器并扫描（不必等 load()，这样历史私聊译文在打开聊天时就能尽快注入）
  try {
    installDocumentObserver();
    scheduleScan();
  } catch (err) { /* ignore */ }

  // 不阻塞客户端启动，延后启动后台任务
  setTimeout(() => start(), 0);
}

export function load() {
  // DOM 已解析：挂载观察器并做一次扫描（聊天 iframe 可能稍后才创建，扫描会周期性补挂）
  installDocumentObserver();
  scheduleScan();
  start();
}

function loadConfig() {
  // 1) index.js 同目录的 config.json（静态导入，1.1.x / 1.2+ 都支持）
  if (fileConfig && typeof fileConfig === 'object') {
    assignConfig(fileConfig);
  }
  // 2) 设置窗口保存的值（DataStore）；有则覆盖 config.json
  try {
    if (typeof DataStore !== 'undefined' && typeof DataStore.get === 'function') {
      const saved = DataStore.get(PLUGIN_ID + '/config');
      if (saved && typeof saved === 'object') assignConfig(saved);
    }
  } catch (err) {
    console.warn(LOG, '读取 DataStore 配置失败', err);
  }
  config.enabled = config.enabled !== false;
  if (!PROVIDERS[config.provider]) config.provider = 'qwen';
  if (!LANG_NAMES[config.targetLang]) config.targetLang = 'zh-CN';
}

function assignConfig(source) {
  if (!source || typeof source !== 'object') return;
  if (typeof source.enabled === 'boolean') config.enabled = source.enabled;
  if (typeof source.provider === 'string' && PROVIDERS[source.provider]) config.provider = source.provider;
  if (typeof source.apiKey === 'string') config.apiKey = source.apiKey.trim();
  if (typeof source.endpoint === 'string') config.endpoint = source.endpoint.trim();
  if (typeof source.model === 'string') config.model = source.model.trim();
  if (typeof source.targetLang === 'string' && LANG_NAMES[source.targetLang]) config.targetLang = source.targetLang;
  // 兼容旧配置：没有 provider 但有自定义 endpoint 的老用户仍按 qwen 走
  if (!config.endpoint && PROVIDERS[config.provider]) config.endpoint = PROVIDERS[config.provider].endpoint || '';
  if (!config.model && PROVIDERS[config.provider]) config.model = PROVIDERS[config.provider].model || '';
}

function getConfigSnapshot() {
  return {
    enabled: config.enabled,
    provider: config.provider,
    apiKey: config.apiKey,
    endpoint: config.endpoint,
    model: config.model,
    targetLang: config.targetLang,
  };
}

let saveTimer = null;
function persistConfig() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      // 1.2+ 有 context.fs 时写回 config.json；1.1.x 写 DataStore
      if (ctx && ctx.fs && typeof ctx.fs.write === 'function') {
        const ok = await ctx.fs.write(CONFIG_FILE, JSON.stringify(getConfigSnapshot(), null, 2));
        if (!ok) console.warn(LOG, '写入 config.json 失败');
      } else if (typeof DataStore !== 'undefined' && typeof DataStore.set === 'function') {
        DataStore.set(PLUGIN_ID + '/config', getConfigSnapshot());
      }
      // 即使有 fs，也同步一份到 DataStore，便于降级时兜底
      if (typeof DataStore !== 'undefined' && typeof DataStore.set === 'function' && ctx && ctx.fs) {
        DataStore.set(PLUGIN_ID + '/config', getConfigSnapshot());
      }
    } catch (err) {
      console.warn(LOG, '保存配置失败', err);
    }
  }, 150);
}

// ---------------------------------------------------------------------------
// 私聊翻译记录持久化（DataStore；1.1.x / 1.2+ 都有）
// ---------------------------------------------------------------------------
function loadStoredTranslations() {
  try {
    if (typeof DataStore === 'undefined' || typeof DataStore.get !== 'function') return;
    const raw = DataStore.get(TRANSLATIONS_KEY);
    const entries = raw && typeof raw === 'object' ? raw.entries : null;
    if (!entries || typeof entries !== 'object') return;
    let count = 0;
    for (const id of Object.keys(entries)) {
      const e = entries[id];
      if (!e || typeof e.o !== 'string' || typeof e.t !== 'string') continue;
      const rec = { c: e.c || null, o: e.o, t: e.t, s: Number(e.s) || 0 };
      persisted.set(String(id), rec);
      recById.set(String(id), {
        id: String(id),
        conversationId: rec.c,
        original: rec.o,
        translated: rec.t,
        at: rec.s,
        persisted: true,
      });
      count++;
    }
    if (count > 0) console.info(LOG, '已载入历史翻译记录 ' + count + ' 条（私聊重新打开后仍可切换译文/原文）');
  } catch (err) {
    console.warn(LOG, '读取历史翻译记录失败', err);
  }
}

function prunePersisted() {
  if (persisted.size <= MAX_STORED_TRANSLATIONS) return;
  const list = Array.from(persisted.entries()).sort((a, b) => (a[1].s || 0) - (b[1].s || 0));
  const removeCount = persisted.size - MAX_STORED_TRANSLATIONS;
  for (let i = 0; i < removeCount; i++) {
    const id = list[i][0];
    persisted.delete(id);
    const existing = recById.get(id);
    if (existing) recById.delete(id);
  }
}

function scheduleSaveTranslations() {
  if (saveTranslationsTimer) clearTimeout(saveTranslationsTimer);
  saveTranslationsTimer = setTimeout(() => {
    saveTranslationsTimer = null;
    try {
      if (typeof DataStore === 'undefined' || typeof DataStore.set !== 'function') return;
      prunePersisted();
      const entries = {};
      for (const [id, e] of persisted) entries[id] = e;
      DataStore.set(TRANSLATIONS_KEY, { version: 1, entries });
    } catch (err) {
      console.warn(LOG, '保存翻译记录失败', err);
    }
  }, 600);
}

async function refreshConversationTypes() {
  try {
    const list = await lcuGet('/lol-chat/v1/conversations');
    if (!Array.isArray(list)) return;
    for (const conv of list) {
      if (conv && conv.id) convTypeById.set(conv.id, conv.type || null);
    }
  } catch (err) { /* ignore */ }
}

async function resolveConversationType(convId) {
  if (!convId) return null;
  if (convTypeById.has(convId)) return convTypeById.get(convId);
  await refreshConversationTypes();
  return convTypeById.has(convId) ? convTypeById.get(convId) : null;
}

// 仅好友私聊（conversation.type === 'chat'）持久化；群聊/房间/赛后不保存
async function persistTranslationIfNeeded(rec, convId) {
  if (!rec || !rec.id || !convId) return;
  try {
    const type = await resolveConversationType(convId);
    if (type !== 'chat') return;
    if (persisted.has(rec.id)) return;
    persisted.set(rec.id, { c: convId, o: rec.original, t: rec.translated, s: Date.now() });
    prunePersisted();
    scheduleSaveTranslations();
    console.log(LOG, '已记录私聊翻译（重启后可查看）', rec.id);
  } catch (err) {
    console.warn(LOG, '保存私聊翻译记录失败', err);
  }
}

// ---------------------------------------------------------------------------
// Pengu 1.2+：官方 Settings 面板
// ---------------------------------------------------------------------------
function hasSettingsApi() {
  return typeof Settings !== 'undefined' && Settings && typeof Settings.register === 'function';
}

function providerOptions() {
  return Object.keys(PROVIDERS).map((key) => ({ value: key, label: PROVIDERS[key].label }));
}

function registerSettings() {
  const schema = {
    enabled: {
      type: 'boolean',
      label: '启用自动翻译',
      default: true,
      description: '关闭后不再翻译新消息，已注入的译文不受影响。',
    },
    targetLang: {
      type: 'select',
      label: '翻译成什么语言',
      default: 'zh-CN',
      description: '别人发来的消息如果不是这个语言，就翻译成它。',
      options: LANGUAGES,
    },
    provider: {
      type: 'select',
      label: 'AI 服务商',
      default: 'qwen',
      description: '切换服务商时会自动填入对应的默认接口地址和模型（可再手动修改）。',
      options: providerOptions(),
    },
    apiKey: {
      type: 'string',
      label: 'API Key',
      default: '',
      placeholder: 'sk-...',
      description: '所选服务商的 API Key，仅保存在本地。',
    },
    endpoint: {
      type: 'string',
      label: '接口地址',
      default: DEFAULT_CONFIG.endpoint,
      description: '留空则使用所选服务商的默认地址；自定义服务商时填完整的 chat/completions 地址。',
    },
    model: {
      type: 'string',
      label: '模型',
      default: 'qwen-turbo',
      placeholder: 'qwen-turbo',
      description: '留空则使用所选服务商的默认模型。',
    },
    test: {
      type: 'action',
      label: '测试翻译接口',
      description: '用当前配置发一条测试消息，验证是否可用。',
      perform: () => testTranslation(),
    },
    note: {
      type: 'note',
      text: '只翻译别人发来的长消息（≤3 字短语、纯符号、已经是目标语言的会跳过）；自己发的和对局内聊天不翻译。好友私聊的译文会保存，重新登录后仍可切换查看。',
    },
  };

  try {
    lastSettingsProvider = config.provider;
    settingsHandle = Settings.register({
      id: PLUGIN_ID,
      name: '聊天翻译',
      description: '把客户端聊天自动翻译成所选语言',
      icon: '🌐',
      hotkey: 'Ctrl+Shift+T',
      schema,
      state: config,
      onChange: (values) => {
        if (values && typeof values === 'object') {
          if (typeof values.enabled === 'boolean') config.enabled = values.enabled;
          if (typeof values.targetLang === 'string' && LANG_NAMES[values.targetLang]) config.targetLang = values.targetLang;
          if (typeof values.provider === 'string' && PROVIDERS[values.provider]) config.provider = values.provider;
          if (typeof values.apiKey === 'string') config.apiKey = values.apiKey.trim();
          if (typeof values.endpoint === 'string') config.endpoint = values.endpoint.trim();
          if (typeof values.model === 'string') config.model = values.model.trim();
        }
        // 切换服务商时，自动换成该服务商的默认地址和模型
        if (config.provider !== lastSettingsProvider) {
          lastSettingsProvider = config.provider;
          const preset = PROVIDERS[config.provider];
          if (preset) {
            config.endpoint = preset.endpoint || '';
            config.model = preset.model || '';
            try {
              if (settingsHandle && typeof settingsHandle.set === 'function') {
                settingsHandle.set({ endpoint: config.endpoint, model: config.model });
              }
            } catch (err) { /* ignore */ }
          }
        }
        persistConfig();
      },
    });
  } catch (err) {
    console.warn(LOG, '注册设置面板失败，改用内置设置窗口', err);
    registerFallbackHotkey();
  }
}

async function testTranslation() {
  if (!String(config.apiKey || '').trim()) {
    notify('请先填写 API Key', 'warning', 'chat-translator-test');
    return null;
  }
  const out = await translateRaw('Hello, can you play jungle?');
  if (out) {
    notify('翻译接口可用：' + out, 'success', 'chat-translator-test');
    return out;
  }
  notify('翻译失败：请查看控制台 [chat-translator] 的报错（接口地址 / Key / 模型）', 'error', 'chat-translator-test');
  return null;
}

// ---------------------------------------------------------------------------
// Pengu 1.1.x：内置设置窗口（Ctrl+Shift+T）
// ---------------------------------------------------------------------------
let fallbackHotkeyBound = false;
function registerFallbackHotkey() {
  if (fallbackHotkeyBound) return;
  fallbackHotkeyBound = true;
  window.addEventListener('keydown', (e) => {
    const key = (e.key || '').toLowerCase();
    if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === 'KeyT' || key === 't')) {
      e.preventDefault();
      e.stopPropagation();
      toggleSettingsModal();
    } else if (e.key === 'Escape' && settingsModal) {
      closeSettingsModal();
    }
  }, true);
}

function toggleSettingsModal() {
  if (settingsModal) closeSettingsModal();
  else openSettingsModal();
}

function closeSettingsModal() {
  if (settingsModal && settingsModal.parentNode) settingsModal.parentNode.removeChild(settingsModal);
  settingsModal = null;
}

function openSettingsModal() {
  if (!document.body) return;
  closeSettingsModal();

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.72);font-family:"Microsoft YaHei","PingFang SC",sans-serif;';

  const panel = document.createElement('div');
  panel.style.cssText = 'width:680px;max-width:94vw;max-height:88vh;overflow-y:auto;background:#0a1428;border:1px solid #463714;border-radius:4px;padding:22px 26px 18px;color:#cdbe91;box-shadow:0 10px 50px rgba(0,0,0,.75);box-sizing:border-box;';

  const title = document.createElement('div');
  title.textContent = 'Chat Translator · Settings';
  title.style.cssText = 'font-size:18px;color:#f0e6d2;font-weight:600;margin-bottom:4px;';
  panel.appendChild(title);

  const sub = document.createElement('div');
  sub.textContent = 'Pengu Loader 1.1.x Compatible Mode · Hotkey Ctrl+Shift+T';
  sub.style.cssText = 'font-size:12px;color:#a09b8c;margin-bottom:16px;';
  panel.appendChild(sub);

  const inputCss = 'width:100%;box-sizing:border-box;background:#010a13;border:1px solid #3c3c41;color:#f0e6d2;padding:8px 10px;font-size:13px;border-radius:2px;outline:none;font-family:inherit;';
  const selectCss = inputCss + 'cursor:pointer;';

  const mkRow = (labelText, fieldEl, hintText) => {
    const row = document.createElement('div');
    row.style.cssText = 'margin-bottom:12px;';
    const label = document.createElement('div');
    label.textContent = labelText;
    label.style.cssText = 'font-size:13px;color:#f0e6d2;margin-bottom:4px;';
    row.appendChild(label);
    if (fieldEl.tagName === 'SELECT') {
      fieldEl.style.cssText = selectCss;
    } else if (fieldEl.type !== 'checkbox') {
      fieldEl.style.cssText = inputCss;
    }
    row.appendChild(fieldEl);
    if (hintText) {
      const hint = document.createElement('div');
      hint.textContent = hintText;
      hint.style.cssText = 'font-size:11px;color:#785a28;margin-top:3px;';
      row.appendChild(hint);
    }
    panel.appendChild(row);
    return fieldEl;
  };

  // 启用开关
  const enableWrap = document.createElement('label');
  enableWrap.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:14px;cursor:pointer;font-size:13px;color:#f0e6d2;';
  const enableInput = document.createElement('input');
  enableInput.type = 'checkbox';
  enableInput.checked = config.enabled !== false;
  enableInput.style.cssText = 'width:16px;height:16px;accent-color:#c8aa6e;';
  const enableText = document.createElement('span');
  enableText.textContent = 'Enable Auto-Translate';
  enableWrap.appendChild(enableInput);
  enableWrap.appendChild(enableText);
  panel.appendChild(enableWrap);

  // 翻译目标语言
  const langSelect = document.createElement('select');
  for (const item of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    langSelect.appendChild(opt);
  }
  langSelect.value = config.targetLang || 'zh-CN';
  mkRow('Translate Into', langSelect, 'Incoming messages not in this language will be translated into it (e.g. choose Japanese for JP friends');

  // AI 服务商
  const providerSelect = document.createElement('select');
  for (const key of Object.keys(PROVIDERS)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = PROVIDERS[key].label;
    providerSelect.appendChild(opt);
  }
  providerSelect.value = config.provider || 'qwen';
  mkRow('AI Provider', providerSelect, 'Switching provider auto-fills default endpoint and model (editable)');

  const apiKeyInput = document.createElement('input');
  apiKeyInput.type = 'text';
  apiKeyInput.value = config.apiKey || '';
  apiKeyInput.placeholder = 'sk-...';
  apiKeyInput.spellcheck = false;
  mkRow('API Key', apiKeyInput, 'API Key for the selected provider, stored locally only');

  const endpointInput = document.createElement('input');
  endpointInput.type = 'text';
  endpointInput.value = config.endpoint || '';
  endpointInput.spellcheck = false;
  mkRow('Endpoint URL', endpointInput, 'Leave blank to use provider default endpoint');

  const modelInput = document.createElement('input');
  modelInput.type = 'text';
  modelInput.value = config.model || '';
  modelInput.spellcheck = false;
  mkRow('Model', modelInput, 'Leave blank to use provider default model');

  const updateProviderHint = () => {
    const preset = PROVIDERS[providerSelect.value] || {};
    endpointInput.placeholder = preset.endpoint || 'https://example.com/v1/chat/completions';
    modelInput.placeholder = preset.model || '模型名';
    const row = modelInput.parentNode;
    const hint = row && row.querySelector('div:last-child');
    if (hint) hint.textContent = preset.modelsHint || '填写服务商提供的模型名';
  };
  updateProviderHint();

  providerSelect.addEventListener('change', () => {
    const preset = PROVIDERS[providerSelect.value];
    if (!preset) return;
    if (providerSelect.value === 'custom') {
      endpointInput.value = '';
      modelInput.value = '';
    } else {
      endpointInput.value = preset.endpoint || '';
      modelInput.value = preset.model || '';
    }
    updateProviderHint();
  });

  const statusEl = document.createElement('div');
  statusEl.style.cssText = 'min-height:18px;font-size:12px;color:#a09b8c;margin:2px 0 12px;word-break:break-all;';
  panel.appendChild(statusEl);

  const btnBar = document.createElement('div');
  btnBar.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;';

  const mkBtn = (text, primary) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.style.cssText = primary
      ? 'padding:8px 18px;background:#c8aa6e;border:1px solid #c8aa6e;color:#0a1428;font-size:13px;font-weight:600;border-radius:2px;cursor:pointer;font-family:inherit;'
      : 'padding:8px 18px;background:transparent;border:1px solid #785a28;color:#cdbe91;font-size:13px;border-radius:2px;cursor:pointer;font-family:inherit;';
    return btn;
  };

  const cancelBtn = mkBtn('Close', false);
  const testBtn = mkBtn('Test API', false);
  const saveBtn = mkBtn('Save', true);

  const applyInputs = () => {
    config.enabled = !!enableInput.checked;
    config.targetLang = LANG_NAMES[langSelect.value] ? langSelect.value : 'zh-CN';
    config.provider = PROVIDERS[providerSelect.value] ? providerSelect.value : 'qwen';
    config.apiKey = apiKeyInput.value.trim();
    const preset = PROVIDERS[config.provider] || {};
    const ep = endpointInput.value.trim();
    config.endpoint = ep || preset.endpoint || '';
    const md = modelInput.value.trim();
    config.model = md || preset.model || '';
  };

  saveBtn.addEventListener('click', () => {
    applyInputs();
    persistConfig();
    notify('聊天翻译设置已保存', 'success', 'chat-translator-save');
    closeSettingsModal();
  });

  testBtn.addEventListener('click', async () => {
    applyInputs();
    statusEl.textContent = '正在测试接口…';
    statusEl.style.color = '#a09b8c';
    testBtn.disabled = true;
    try {
      const out = await translateRaw('Hello, can you play jungle?');
      if (out) {
        statusEl.textContent = '测试成功：' + out;
        statusEl.style.color = '#6bcf7f';
      } else {
        statusEl.textContent = '测试失败：请看控制台 [chat-translator] 的报错（地址 / Key / 模型）';
        statusEl.style.color = '#ff6b6b';
      }
    } finally {
      testBtn.disabled = false;
    }
  });

  cancelBtn.addEventListener('click', closeSettingsModal);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) closeSettingsModal();
  });

  btnBar.appendChild(testBtn);
  btnBar.appendChild(cancelBtn);
  btnBar.appendChild(saveBtn);
  panel.appendChild(btnBar);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  settingsModal = overlay;
  setTimeout(() => { try { apiKeyInput.focus(); } catch (err) { /* ignore */ } }, 50);
}

// ---------------------------------------------------------------------------
// 启动：获取自己信息 + 轮询兜底
// ---------------------------------------------------------------------------
function start() {
  if (started) return;
  started = true;
  ensureMe().then(() => {
    // 等自己信息拿到后再开始轮询，避免把自己的消息当成别人的
    if (!pollTimer) pollTimer = setTimeout(pollConversations, 600);
  });
  try {
    setInterval(() => {
      // 周期性兜底扫描：处理 iframe 重建、虚拟列表重绘等情况
      installDocumentObserver();
      scheduleScan();
    }, 2500);
  } catch (err) {
    console.warn(LOG, err);
  }
}

function ensureMe() {
  if (!mePromise) mePromise = fetchMe();
  return mePromise;
}

async function fetchMe() {
  for (let i = 0; i < 60; i++) {
    try {
      const data = await lcuGet('/lol-chat/v1/me');
      if (data && (data.id || data.pid || data.summonerId)) {
        me.id = data.id || null;
        me.pid = data.pid || null;
        me.summonerId = data.summonerId != null ? Number(data.summonerId) : null;
        console.info(LOG, '当前玩家信息已获取', { id: me.id, pid: me.pid, summonerId: me.summonerId });
        return me;
      }
    } catch (err) {
      // 客户端可能尚未就绪，稍后重试
    }
    await sleep(1000);
  }
  console.warn(LOG, '未能获取当前玩家信息（/lol-chat/v1/me），将仅按 fromPid 过滤自己的消息');
  return me;
}

// ---------------------------------------------------------------------------
// LCU 请求与事件
// ---------------------------------------------------------------------------
async function lcuGet(path) {
  const res = await fetch(path, { method: 'GET' });
  if (!res.ok) throw new Error('LCU ' + res.status + ' ' + path);
  return res.json();
}

function onSocketEvent(event) {
  if (!event || typeof event.uri !== 'string') return;
  const uri = event.uri;
  if (!uri.toLowerCase().startsWith('/lol-chat/')) return;

  // 例：/lol-chat/v1/conversations/{conversationId}/messages
  const msgMatch = uri.match(/^\/lol-chat\/v1\/conversations\/([^/]+)\/messages(?:\/|$)/i);
  if (msgMatch) {
    let convId = msgMatch[1];
    try { convId = decodeURIComponent(convId); } catch (err) { /* 保留原样 */ }
    if (convId && convId !== 'active' && convId !== 'notify') {
      scheduleConversationSync(convId, 250);
    }
    return;
  }

  // 会话列表变化（新会话 / 新消息更新 lastMessage）→ 稍后统一轮询一次
  if (/^\/lol-chat\/v1\/conversations(?:\/active)?$/i.test(uri)) {
    schedulePollSoon(400);
  }
}

async function pollConversations() {
  pollTimer = null;
  try {
    const list = await lcuGet('/lol-chat/v1/conversations');
    if (Array.isArray(list)) {
      for (const conv of list) {
        if (!conv || !conv.id) continue;
        convTypeById.set(conv.id, conv.type || null);
        const lm = conv.lastMessage;
        if (!lm || !lm.id) continue;
        if (convLastMessageId.get(conv.id) === lm.id) continue;
        convLastMessageId.set(conv.id, lm.id);
        // 只要 lastMessage 变了，就拉取整个消息列表，避免同一轮询周期内连续多条消息被漏掉
        scheduleConversationSync(conv.id, 60);
      }
    }
  } catch (err) {
    // 客户端未就绪或切换阶段，忽略本次失败
  }
  pollTimer = setTimeout(pollConversations, 2000);
}

let pollSoonTimer = null;
function schedulePollSoon(delay) {
  if (pollSoonTimer) return;
  pollSoonTimer = setTimeout(() => {
    pollSoonTimer = null;
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    pollConversations();
  }, delay);
}

function scheduleConversationSync(convId, delay) {
  const old = convTimers.get(convId);
  if (old) clearTimeout(old);
  const timer = setTimeout(() => {
    convTimers.delete(convId);
    syncConversation(convId).catch((err) => console.warn(LOG, '同步会话消息失败', convId, err));
  }, delay);
  convTimers.set(convId, timer);
}

async function syncConversation(convId) {
  await ensureMe();
  let messages;
  try {
    messages = await lcuGet('/lol-chat/v1/conversations/' + encodeURIComponent(convId) + '/messages');
  } catch (err) {
    return;
  }
  if (!Array.isArray(messages)) return;

  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const key = messageKey(msg, convId);
    if (seenMessages.has(key)) continue;
    seenMessages.add(key);
    handleMessage(msg, convId);
  }
}

function messageKey(msg, convId) {
  if (msg.id) return 'id:' + msg.id;
  return ['x', convId || '', msg.fromPid || msg.fromId || '', msg.timestamp || '', msg.body || ''].join('|');
}

function isMessageMine(msg) {
  if (me.id && msg.fromId === me.id) return true;
  if (me.pid && msg.fromPid && msg.fromPid === me.pid) return true;
  if (me.summonerId != null && msg.fromSummonerId != null &&
      Number(msg.fromSummonerId) !== 0 && Number(msg.fromSummonerId) === me.summonerId) {
    return true;
  }
  return false;
}

function isHistoryMessage(msg) {
  const t = Date.parse(msg.timestamp);
  if (!Number.isFinite(t)) return true; // 没有合法时间戳的，一律当历史消息跳过
  // 留 10 秒容差，防止本机与服务器时钟偏差
  return t < pluginStartTime - 10000;
}

// ---------------------------------------------------------------------------
// 消息过滤
// ---------------------------------------------------------------------------
function handleMessage(msg, convId) {
  // 只处理普通聊天消息；system / celebration / pvpnet 等跳过
  if (msg.type !== 'chat' && msg.type !== 'groupchat') return;

  const body = typeof msg.body === 'string' ? msg.body : '';
  if (!body.trim()) return;

  const mine = isMessageMine(msg);
  const history = isHistoryMessage(msg);
  const pass = shouldTranslateText(body);

  if (mine) {
    console.log(LOG, '跳过自己的消息', msg.id || '', JSON.stringify(body.slice(0, 40)));
    return;
  }
  if (history) {
    console.log(LOG, '跳过历史消息', msg.id || '', JSON.stringify(body.slice(0, 40)));
    return;
  }
  if (!config.enabled) {
    console.log(LOG, '自动翻译已关闭，跳过', msg.id || '', JSON.stringify(body.slice(0, 40)));
    return;
  }
  if (!pass) {
    console.log(LOG, '不符合翻译条件（短句/已是目标语言/纯符号），跳过', msg.id || '', JSON.stringify(body.slice(0, 40)));
    return;
  }

  console.log(LOG, '开始翻译', msg.id || '', JSON.stringify(body.slice(0, 60)));
  translateQueued(body).then((translated) => {
    if (!translated) return;
    const cleaned = String(translated).trim();
    if (!cleaned) return;
    if (sameText(cleaned, body)) {
      console.log(LOG, '译文与原文相同，不注入', msg.id || '');
      return; // 模型原样返回（例如其实已经是目标语言）→ 不注入
    }

    console.info(LOG, '翻译完成', msg.id || '', JSON.stringify(body.slice(0, 30)), '=>', JSON.stringify(cleaned.slice(0, 40)));

    const rec = {
      id: msg.id != null ? String(msg.id) : null,
      conversationId: convId || null,
      original: body,
      translated: cleaned,
      at: Date.now(),
    };
    if (rec.id) recById.set(rec.id, rec);
    const norm = normText(body);
    if (norm) {
      let arr = recsByNorm.get(norm);
      if (!arr) {
        arr = [];
        recsByNorm.set(norm, arr);
      }
      arr.push(rec);
      if (arr.length > 30) arr.shift();
    }
    scheduleScan();
    // 好友私聊的译文持久化保存（重新登录后仍可查看）
    persistTranslationIfNeeded(rec, convId).catch(() => {});
  });
}

function sameText(a, b) {
  return normText(a) === normText(b);
}

function normText(s) {
  return String(s == null ? '' : s).replace(/\s+/g, '').trim();
}

// 文字体系检测
const KANA_RE = /[\u3040-\u30ff\u31f0-\u31ff]/;
const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff]/;
const OTHER_SCRIPT_RE = /[A-Za-z\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f\u0900-\u097f\uff21-\uff3a\uff41-\uff5a]/;
const HAN_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const ONLY_SYMBOL_RE = /^[\d\s\p{P}\p{S}]+$/u;

// 常见「仅繁体使用」的字（与简体字形不同）。用于判断纯汉字消息是不是繁体中文。
const TRADITIONAL_ONLY = new Set(Array.from(
  '們這說個為會來時對開關麼學國還讓點過現覺買賣車馬鳥魚龍風雲電話語讀寫聽問題謝請嗎兒兩從眾優傳傷價僅儀億黨網際線級給結夠頭臉腳體髮鬥戰擊殺選擇隊門間陽陰陣雙邊進遠運醫藥師統計認識誰課試驗證據資訊腦軟遊戲競鍵盤螢顯連斷閉於與樣灣臺萬專業務勝負員單獨練習賽贏輸幫歡臨遲準備後裡無論帶鐘飯麵隻雙幾歲縣鄉鎮處'
));

function shouldTranslateText(raw) {
  const target = LANG_NAMES[config.targetLang] ? config.targetLang : 'zh-CN';

  // 去掉链接再判断（纯链接消息不值得翻）
  let text = String(raw || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/www\.\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return false;
  if (text.length <= 3) return false;                 // 跳过 gg / otw / 1 之类的短语
  if (ONLY_SYMBOL_RE.test(text)) return false;        // 纯数字 / 标点 / 表情符号

  const hasHan = HAN_RE.test(text);
  const hasKana = KANA_RE.test(text);
  const hasHangul = HANGUL_RE.test(text);
  const hasOther = OTHER_SCRIPT_RE.test(text);

  if (target === 'zh-CN') {
    // 只要含假名/谚文/拉丁/西里尔等，或含繁体专用字 → 翻；纯简体汉字跳过
    if (hasKana || hasHangul || hasOther) return true;
    if (hasHan) return hasTraditionalOnly(text);
    return false;
  }
  if (target === 'zh-TW') {
    if (hasKana || hasHangul || hasOther) return true;
    if (hasHan) return !hasTraditionalOnly(text); // 纯繁体（已是目标）跳过；简体会被转成繁体
    return false;
  }
  if (target === 'ja') {
    if (hasKana) return false;                      // 已经带假名 → 基本是日文，跳过
    return hasHan || hasHangul || hasOther;
  }
  if (target === 'ko') {
    if (hasHangul) return false;                    // 已经带韩文 → 跳过
    return hasHan || hasKana || hasOther;
  }
  // 英语 / 俄语 / 法语 / 德语 / 西语 / 葡语 / 越语 / 泰语 / 印尼语 / 阿语 / 土语：
  // 同一文字体系内无法可靠按字符区分语言，交给模型判断；模型对已是目标语言的原文会原样返回，不会注入。
  return hasHan || hasKana || hasHangul || hasOther;
}

function hasTraditionalOnly(text) {
  for (const ch of text) {
    if (TRADITIONAL_ONLY.has(ch)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// AI 翻译（多服务商）
// ---------------------------------------------------------------------------
function buildSystemPrompt() {
  const lang = LANG_NAMES[config.targetLang] ? config.targetLang : 'zh-CN';
  const name = LANG_NAMES[lang];
  const extra = lang === 'zh-CN'
    ? '（繁体中文也要转成简体中文）'
    : (lang === 'zh-TW' ? '（简体中文也要转成繁体中文）' : '');
  return [
    `你是英雄联盟客户端的游戏聊天翻译器。把用户发来的聊天消息翻译成${name}${extra}。`,
    '要求：',
    `1. 只输出${name}译文，不要解释、不要加引号、不要加“译文：”之类的前缀。`,
    '2. 保留玩家 ID、英雄/装备/技能名、缩写和游戏黑话（如 gg、jg、mid、top、adc、sup、otp、afk 等可保留或使用目标语言的玩家习惯说法）。',
    '3. 语气口语化、简洁，符合游戏聊天语境。',
    '4. 原文有脏话或情绪化表达时如实翻译，不要美化、不要说教。',
    `5. 如果原文已经是${name}，请原样返回，不要改写。`,
  ].join('\n');
}

const translationCache = new Map(); // text -> Promise<string|null>
const queue = [];
let activeRequests = 0;
const MAX_CONCURRENT = 2;

function getProvider() {
  return PROVIDERS[config.provider] || PROVIDERS.qwen;
}

function resolveEndpoint() {
  const provider = getProvider();
  let ep = String(config.endpoint || '').trim();
  if (!ep) ep = provider.endpoint || DEFAULT_CONFIG.endpoint;
  if (!ep) return '';
  if (/\/(v1|compatible-mode\/v1|v1beta\/openai)$/i.test(ep)) {
    ep = ep.replace(/\/+$/, '') + '/chat/completions';
  } else if (provider.type === 'anthropic' && /\/v1$/i.test(ep)) {
    ep = ep.replace(/\/+$/, '') + '/messages';
  }
  return ep;
}

function resolveModel() {
  const provider = getProvider();
  return String(config.model || '').trim() || provider.model || 'qwen-turbo';
}

function translateQueued(text) {
  const targetLang = LANG_NAMES[config.targetLang] ? config.targetLang : 'zh-CN';
  const providerKey = PROVIDERS[config.provider] ? config.provider : 'qwen';
  const cacheKey = providerKey + '|' + resolveModel() + '|' + targetLang + '|' + text;
  if (translationCache.has(cacheKey)) return translationCache.get(cacheKey);
  const promise = new Promise((resolve) => {
    queue.push({ text, resolve });
    pumpQueue();
  });
  translationCache.set(cacheKey, promise);
  promise.then((value) => {
    if (!value) translationCache.delete(cacheKey); // 失败的不缓存，方便修好配置后重试
  });
  if (translationCache.size > 400) {
    const firstKey = translationCache.keys().next().value;
    translationCache.delete(firstKey);
  }
  return promise;
}

function pumpQueue() {
  while (activeRequests < MAX_CONCURRENT && queue.length > 0) {
    const job = queue.shift();
    activeRequests++;
    translateRaw(job.text)
      .then((value) => job.resolve(value))
      .catch(() => job.resolve(null))
      .finally(() => {
        activeRequests--;
        pumpQueue();
      });
  }
}

async function translateRaw(text) {
  const apiKey = String(config.apiKey || '').trim();
  if (!apiKey) {
    notifyOnce('nokey', '尚未填写 API Key：按 Ctrl+Shift+T 打开设置填写后才能自动翻译', 'warning');
    console.warn(LOG, '没有 API Key，跳过翻译');
    return null;
  }

  const provider = getProvider();
  const endpoint = resolveEndpoint();
  const model = resolveModel();
  const systemPrompt = buildSystemPrompt();

  if (!endpoint) {
    console.warn(LOG, '未配置接口地址（自定义服务商需要填写完整地址）');
    notifyOnce('noep', '未填写接口地址，请按 Ctrl+Shift+T 在设置里填写', 'error');
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  let headers;
  let body;
  if (provider.type === 'anthropic') {
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
    body = {
      model,
      max_tokens: 400,
      temperature: 0.2,
      system: systemPrompt,
      messages: [{ role: 'user', content: text }],
    };
  } else {
    headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
    };
    body = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
      temperature: 0.2,
      max_tokens: 300,
    };
  }

  try {
    console.log(LOG, '请求翻译接口', endpoint, 'provider=' + config.provider, 'model=' + model, 'target=' + config.targetLang);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch (err) { /* ignore */ }
      console.warn(LOG, '翻译接口返回错误 HTTP ' + res.status + ' ' + endpoint + ' model=' + model, detail.slice(0, 500));
      if (res.status === 401 || res.status === 403) {
        notifyOnce('auth', 'API Key 无效或无权限（HTTP ' + res.status + '），请按 Ctrl+Shift+T 检查', 'error');
      } else if (res.status === 429) {
        notifyOnce('rate', '翻译请求过于频繁或额度不足（HTTP 429），请稍后再试', 'warning');
      } else if (res.status === 404) {
        notifyOnce('notfound', '接口地址或模型不存在（HTTP 404），请按 Ctrl+Shift+T 检查地址和模型', 'error');
      } else if (res.status === 400) {
        notifyOnce('badreq', '翻译请求被拒绝（HTTP 400）：多为模型名不存在或无权限，请检查模型设置', 'error');
      }
      return null;
    }

    const data = await res.json();
    return extractTranslationText(provider, data);
  } catch (err) {
    const isAbort = err && (err.name === 'AbortError');
    console.warn(LOG, isAbort ? '请求翻译接口超时（25 秒）' : '请求翻译接口失败（网络/地址/跨域）', err);
    notifyOnce('neterr', isAbort ? '翻译请求超时，请检查网络或接口地址' : '翻译请求失败：接口地址不可达，请按 Ctrl+Shift+T 检查接口地址', 'error');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function extractTranslationText(provider, data) {
  if (!data || typeof data !== 'object') return null;

  if (provider.type === 'anthropic') {
    // { content: [{ type: 'text', text: '...' }, ...] }
    if (Array.isArray(data.content)) {
      const parts = data.content
        .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
        .map((item) => item.text);
      if (parts.length > 0) return parts.join('').trim() || null;
    }
    console.warn(LOG, '接口返回内容格式异常', JSON.stringify(data).slice(0, 300));
    return null;
  }

  const message = data.choices && data.choices[0] && data.choices[0].message;
  if (!message) {
    console.warn(LOG, '接口返回内容格式异常', JSON.stringify(data).slice(0, 300));
    return null;
  }
  const content = message.content;
  if (typeof content === 'string') return content.trim() || null;
  if (Array.isArray(content)) {
    const parts = content
      .map((item) => (typeof item === 'string' ? item : (item && typeof item.text === 'string' ? item.text : '')))
      .filter(Boolean);
    if (parts.length > 0) return parts.join('').trim() || null;
  }
  console.warn(LOG, '接口返回内容格式异常', JSON.stringify(data).slice(0, 300));
  return null;
}

// ---------------------------------------------------------------------------
// DOM 注入
// ---------------------------------------------------------------------------
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textToHtml(s) {
  return escapeHtml(s).replace(/\r?\n/g, '<br>');
}

function installDocumentObserver() {
  observeDoc(document);
  // 为每个可访问的 iframe 文档挂观察器
  collectDocuments();
}

function observeDoc(doc) {
  if (!doc || observedDocs.has(doc)) return;
  const target = doc.documentElement || doc;
  if (!target) return;
  try {
    const observer = new MutationObserver(() => scheduleScan());
    observer.observe(target, { childList: true, subtree: true, characterData: true });
    observedDocs.add(doc);
  } catch (err) {
    // 跨域或尚未加载完成的 iframe，忽略
  }
}

function collectDocuments() {
  const docs = [];
  const seen = new Set();
  const walk = (doc) => {
    if (!doc || seen.has(doc)) return;
    seen.add(doc);
    docs.push(doc);
    observeDoc(doc);
    let frames;
    try { frames = doc.querySelectorAll('iframe'); } catch (err) { return; }
    for (const frame of frames) {
      try {
        const childDoc = frame.contentDocument;
        if (childDoc) walk(childDoc);
      } catch (err) { /* 跨域 iframe，跳过 */ }
    }
  };
  try { walk(document); } catch (err) { /* ignore */ }
  return docs;
}

function scheduleScan() {
  if (scanTimer) return;
  scanTimer = setTimeout(() => {
    scanTimer = null;
    scanAll();
  }, 80);
}

function scanAll() {
  const docs = collectDocuments();
  for (const doc of docs) {
    try { scanDocument(doc); } catch (err) { /* 单个文档出错不影响其它 */ }
  }
}

function isEnhanced(content) {
  return !!content.querySelector('.' + WIDGET_CLASS);
}

function scanDocument(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function' || !doc.documentElement) return;

  // 1) 好友私聊 / 群聊 / 组队聊天窗口：<div class="chat-bubble their-bubble" data-message-id="...">
  //    （位于 #chat-messages-frame 等 iframe 文档内）
  let bubbles;
  try {
    bubbles = doc.querySelectorAll('.chat-bubble.their-bubble[data-message-id]');
  } catch (err) {
    bubbles = [];
  }
  for (const bubble of bubbles) {
    const id = bubble.getAttribute('data-message-id');
    if (!id) continue;
    const rec = recById.get(String(id));
    if (!rec) continue;
    const content = getDirectMessageElement(bubble);
    if (!content || isEnhanced(content)) continue;
    enhanceContent(content, rec);
  }

  // 2) 大厅 / 英雄选择房间聊天：<div class="message-box"> ... <div class="chat-message"> 名字 : 内容
  let rows;
  try {
    rows = doc.querySelectorAll('.message-box:not(.mine) .chat-message');
  } catch (err) {
    rows = [];
  }
  for (const row of rows) {
    let spans;
    try { spans = row.querySelectorAll('.message'); } catch (err) { spans = []; }
    if (!spans || spans.length === 0) continue;
    const content = spans[spans.length - 1]; // 最后一个 .message 是正文（前一个是分隔符“:”）
    if (!content || isEnhanced(content)) continue;
    const rawText = content.textContent || '';
    if (!rawText.trim() || rawText.trim() === ':') continue;
    const norm = normText(rawText);
    if (!norm) continue;
    const recs = recsByNorm.get(norm);
    if (!recs || recs.length === 0) continue;
    enhanceContent(content, recs[recs.length - 1]);
  }
}

function getDirectMessageElement(bubble) {
  for (const child of bubble.children) {
    if (child.classList && child.classList.contains('message')) return child;
  }
  return null;
}

function renderContent(content, state, html) {
  const doc = content.ownerDocument;
  const tmp = doc.createElement('div');
  tmp.innerHTML = html;
  content.textContent = '';
  while (tmp.firstChild) content.appendChild(tmp.firstChild);
  if (state.widget) content.appendChild(state.widget);
}

function createWidget(doc, state, content) {
  const widget = doc.createElement('span');
  widget.className = WIDGET_CLASS;
  widget.setAttribute('role', 'button');
  widget.title = '点击切换 译文 / 原文';
  widget.style.cssText = [
    'margin-left:6px',
    'cursor:pointer',
    'color:#7ec8e3',
    'font-size:0.85em',
    'user-select:none',
    'display:inline-flex',
    'align-items:center',
    'gap:2px',
    'white-space:nowrap',
    'vertical-align:baseline',
    'opacity:.9',
    'text-decoration:none',
  ].join(';') + ';';

  const icon = doc.createElement('span');
  icon.textContent = '⚙';
  const label = doc.createElement('span');
  label.className = 'sona-label';
  label.textContent = '翻译';
  widget.appendChild(icon);
  widget.appendChild(label);
  state.label = label;

  widget.addEventListener('mousedown', (e) => {
    e.stopPropagation();
  });
  widget.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleTranslation(content, state);
  });

  return widget;
}

function toggleTranslation(content, state) {
  if (!content || !state) return;
  if (state.showing === 'translated') {
    renderContent(content, state, state.originalHtml);
    state.showing = 'original';
    if (state.label) state.label.textContent = '原文';
  } else {
    renderContent(content, state, state.translatedHtml);
    state.showing = 'translated';
    if (state.label) state.label.textContent = '翻译';
  }
}

function enhanceContent(content, rec) {
  const doc = content.ownerDocument;
  if (!doc) return;

  // 再次确认：如果内容元素已经被客户端重绘，这里重新捕获“当前原文”
  const existing = boundContent.get(content);
  if (existing && isEnhanced(content)) return;

  const originalHtml = content.innerHTML;
  const state = {
    rec,
    showing: 'translated',
    originalHtml,
    translatedHtml: textToHtml(rec.translated),
    widget: null,
    label: null,
  };
  const widget = createWidget(doc, state, content);
  state.widget = widget;
  boundContent.set(content, state);
  content.setAttribute('data-sona-translated', '1');
  renderContent(content, state, state.translatedHtml);
}

// ---------------------------------------------------------------------------
// 小工具：提示（1.2+ 用 Toast，1.1.x 用自绘提示条）
// ---------------------------------------------------------------------------
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const fallbackToasts = new Map();

function notify(message, type, id) {
  try {
    if (typeof Toast !== 'undefined' && Toast && typeof Toast[type] === 'function') {
      Toast[type](message, { id: id || ('chat-translator-' + type), duration: 3500 });
      return;
    }
  } catch (err) { /* ignore */ }

  try {
    if (!document.body) {
      console.log(LOG, message);
      return;
    }
    const key = id || (type + ':' + message);
    const old = fallbackToasts.get(key);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    const color = type === 'error' ? '#ff6b6b'
      : type === 'warning' ? '#f0c36d'
      : type === 'success' ? '#6bcf7f'
      : '#7ec8e3';

    const div = document.createElement('div');
    div.style.cssText = 'position:fixed;right:20px;bottom:110px;z-index:2147483500;max-width:440px;padding:10px 14px;'
      + 'background:#0a1428;border:1px solid #463714;border-left:3px solid ' + color + ';color:#f0e6d2;'
      + 'font-size:13px;line-height:1.5;border-radius:3px;box-shadow:0 4px 18px rgba(0,0,0,.6);'
      + 'font-family:"Microsoft YaHei","PingFang SC",sans-serif;white-space:pre-wrap;';
    div.textContent = message;
    document.body.appendChild(div);
    fallbackToasts.set(key, div);
    setTimeout(() => {
      if (div.parentNode) div.parentNode.removeChild(div);
      if (fallbackToasts.get(key) === div) fallbackToasts.delete(key);
    }, 4000);
  } catch (err) {
    console.log(LOG, message);
  }
}

const notifiedKeys = new Set();
function notifyOnce(key, message, type) {
  if (notifiedKeys.has(key)) return;
  notifiedKeys.add(key);
  notify(message, type, 'chat-translator-' + key);
  // 用户改好配置后允许再次提示
  setTimeout(() => notifiedKeys.delete(key), 30000);
}
//（注：内容由AI生成）
