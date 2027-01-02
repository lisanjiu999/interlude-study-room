import {$, node} from '../core/dom.js';
import {
  AI_PRESETS,
  buildVoiceDelivery,
  chatWithCompanion,
  checkTTSHealth,
  dailyBookmark,
  defaultAIConfig,
  describeAIError,
  enrollDashScopeVoice,
  extractMemoryHints,
  isAIConfigured,
  normalizeMemory,
  synthesizeCloudSpeech,
  testAIConnection,
  validateAIConfig
} from '../core/ai-companion.js';
import {read, write} from '../session.js';

const CONFIG_KEY = 'ai-config';
const CHAT_KEY = 'ai-chat';
const MEMORY_KEY = 'ai-memory';
const MAX_HISTORY = 12;

export function createAIChatPanel({
  getState,
  getIsNight,
  getRoomContext = () => ({}),
  onBeforeSend = () => {},
  onListeningChange = () => {},
  onCompanionReply,
  onPreviewAudio = async () => {},
  toast
}) {
  let config = validateAIConfig(read(CONFIG_KEY, defaultAIConfig()));
  let history = Array.isArray(read(CHAT_KEY, [])) ? read(CHAT_KEY, []).slice(-MAX_HISTORY) : [];
  let memory = normalizeMemory(read(MEMORY_KEY, []));
  let pending = false;
  let recognition = null;
  let listening = false;

  function renderBookmark() {
    const el = $('daily-bookmark');
    if (!el) return;
    el.textContent = dailyBookmark({
      history: getState().history,
      isNight: getIsNight(),
      memory
    });
  }

  function persistMemory(next) {
    memory = normalizeMemory(next);
    write(MEMORY_KEY, memory);
    renderMemory();
    renderBookmark();
  }

  function renderMemory() {
    const list = $('ai-memory-list');
    const count = $('ai-memory-count');
    const clearBtn = $('ai-memory-clear');
    if (count) count.textContent = memory.length ? `已记 ${memory.length} 条` : '空';
    if (clearBtn) clearBtn.hidden = memory.length === 0;
    if (!list) return;
    list.replaceChildren(...memory.map((item, idx) => {
      const li = node('li', undefined, 'memory-chip');
      const remove = node('button', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `删除记忆：${item}`);
      remove.onclick = () => persistMemory(memory.filter((_, i) => i !== idx));
      li.append(node('span', item), remove);
      return li;
    }));
  }

  function syncTTSFieldVisibility(mode = $('ai-tts-mode').value) {
    $('ai-tts-cloud-fields').hidden = mode !== 'cloud-qwen';
    $('ai-tts-local-fields').hidden = mode !== 'local-qwen';
  }

  function readDraftConfig() {
    return validateAIConfig({
      preset: $('ai-preset').value,
      baseUrl: $('ai-base-url').value,
      apiKey: $('ai-api-key').value,
      model: $('ai-model').value,
      ttsMode: $('ai-tts-mode').value,
      ttsUrl: $('ai-tts-url').value,
      dashscopeKey: $('ai-dashscope-key').value,
      dashscopeBaseUrl: $('ai-dashscope-base').value,
      dashscopeVoice: $('ai-dashscope-voice').value,
      dashscopeModel: config.dashscopeModel
    });
  }

  function renderConfig() {
    $('ai-preset').value = config.preset;
    $('ai-base-url').value = config.baseUrl;
    $('ai-api-key').value = config.apiKey;
    $('ai-model').value = config.model;
    $('ai-tts-mode').value = config.ttsMode;
    $('ai-tts-url').value = config.ttsUrl;
    $('ai-dashscope-key').value = config.dashscopeKey;
    $('ai-dashscope-base').value = config.dashscopeBaseUrl;
    $('ai-dashscope-voice').value = config.dashscopeVoice;
    syncTTSFieldVisibility(config.ttsMode);
    const configured = isAIConfigured(config);
    const badge = $('ai-mode-badge');
    if (badge) {
      badge.hidden = !configured;
      badge.textContent = configured ? `已连接 · ${config.model}` : '';
    }
    $('ai-clear-config').hidden = !config.apiKey && !config.dashscopeKey && config.preset === 'deepseek';
    refreshTTSStatus();
  }

  async function refreshTTSStatus() {
    const el = $('ai-tts-status');
    if (!el) return;
    const mode = $('ai-tts-mode').value;
    if (mode === 'off') {
      el.textContent = '当前仅显示字幕与口型动画。';
      return;
    }
    if (mode === 'browser') {
      el.textContent = 'speechSynthesis' in window ? '已启用浏览器内置中文朗读。' : '当前浏览器不支持内置朗读。';
      return;
    }
    if (mode === 'cloud-qwen') {
      const hasKey = Boolean(config.dashscopeKey || $('ai-dashscope-key').value.trim());
      const voice = config.dashscopeVoice || 'Cherry';
      const voiceTag = /^(qwen-audio-3\.\d+-tts-|qwen3?-tts-vc)/i.test(voice) ? '小深原声复刻' : voice;
      el.textContent = hasKey
        ? `云端高速 Qwen3-TTS 已就绪（音色：${voiceTag}）。`
        : '填入阿里云百炼 Key 后，可点「一键复刻小深原声」或直接用 Cherry 试听。';
      return;
    }
    const status = await checkTTSHealth(config.ttsUrl);
    if (status.ready) {
      el.textContent = `本机 Qwen3-TTS 原声已就绪（${status.device}）。`;
    } else if (status.online && status.loading) {
      el.textContent = '本机 Qwen3-TTS 模型正在加载中，请稍候几秒…';
    } else {
      el.textContent = '未检测到本机语音服务，可双击「启动小深语音.cmd」开启。';
    }
  }

  function renderHistory() {
    const list = $('companion-chat-log');
    if (!list) return;
    list.hidden = history.length === 0;
    list.replaceChildren(...history.slice(-6).map(item => {
      const row = node('li', undefined, item.role === 'user' ? 'chat-user' : 'chat-bot');
      row.append(node('span', item.role === 'user' ? '你' : '小深', 'chat-who'), node('p', item.text));
      return row;
    }));
    list.scrollTop = list.scrollHeight;
  }

  function persistConfig(next) {
    config = validateAIConfig(next);
    if (!write(CONFIG_KEY, config)) toast('配置仅保存在当前页，请检查浏览器存储权限。');
    renderConfig();
  }

  $('ai-preset').onchange = () => {
    const key = $('ai-preset').value;
    const preset = AI_PRESETS[key];
    if (preset && key !== 'custom') {
      $('ai-base-url').value = preset.baseUrl;
      $('ai-model').value = preset.model;
    }
  };

  $('ai-tts-mode').onchange = () => {
    syncTTSFieldVisibility();
    refreshTTSStatus();
  };

  $('ai-config-form').onsubmit = event => {
    event.preventDefault();
    persistConfig(readDraftConfig());
    toast(isAIConfigured(config) ? '轻智能与语音配置已保存在本机。' : '语音与偏好配置已保存在本机。');
  };

  $('ai-clear-config').onclick = () => {
    persistConfig(defaultAIConfig());
    toast('已清空本地密钥，恢复默认配置。');
  };

  $('ai-enroll-voice').onclick = async () => {
    const draft = readDraftConfig();
    if (!draft.dashscopeKey) {
      toast('请先填写阿里云百炼 API Key。');
      $('ai-dashscope-key').focus();
      return;
    }
    const btn = $('ai-enroll-voice');
    btn.disabled = true;
    const prevText = btn.textContent;
    btn.textContent = '正在复刻小深原声…';
    try {
      const result = await enrollDashScopeVoice({apiKey: draft.dashscopeKey, baseUrl: draft.dashscopeBaseUrl});
      persistConfig({
        ...draft,
        ttsMode: 'cloud-qwen',
        dashscopeVoice: result.voice,
        dashscopeModel: result.targetModel || ''
      });
      $('ai-tts-status').textContent = `复刻成功！音色已绑定到 ${result.targetModel}。`;
      toast('小深原声复刻成功！已自动保存专属音色，点「试听一句」听听看。');
    } catch (error) {
      const msg = error?.message || '请检查百炼 Key 和地域端点';
      $('ai-tts-status').textContent = `复刻失败详情：${msg}`;
      toast(`复刻未成功：${msg}`);
    } finally {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  };

  $('ai-preview-tts').onclick = async () => {
    onBeforeSend();
    const draft = readDraftConfig();
    if (!draft.dashscopeKey) {
      toast('请先填写阿里云百炼 API Key。');
      $('ai-dashscope-key').focus();
      return;
    }
    const btn = $('ai-preview-tts');
    btn.disabled = true;
    const prevText = btn.textContent;
    btn.textContent = '合成试听中…';
    try {
      const sampleText = '我在呢，云端语音已经接通啦，今天也要慢慢来哦。';
      const delivery = buildVoiceDelivery({mood: 'wave', isNight: getIsNight()});
      const wav = await synthesizeCloudSpeech({
        text: sampleText,
        apiKey: draft.dashscopeKey,
        baseUrl: draft.dashscopeBaseUrl,
        voice: draft.dashscopeVoice,
        model: /^(qwen-audio-3\.\d+-tts-|qwen3?-tts-vc)/i.test(draft.dashscopeVoice)
          ? (draft.dashscopeModel || 'qwen-audio-3.1-tts-flash')
          : 'qwen-audio-3.1-tts-flash',
        instruction: delivery.instruction,
        rate: delivery.rate
      });
      persistConfig({...draft, ttsMode: 'cloud-qwen'});
      await onPreviewAudio(wav, sampleText);
    } catch (error) {
      toast(`试听失败：${error?.message || '请检查百炼 Key 和端点'}`);
    } finally {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  };

  $('ai-test-config').onclick = async () => {
    const draft = readDraftConfig();
    if (!isAIConfigured(draft)) {
      toast('请先填写接口地址、模型名称和 API Key。');
      return;
    }
    const btn = $('ai-test-config');
    btn.disabled = true;
    btn.textContent = '测试中…';
    try {
      await testAIConnection(draft);
      persistConfig(draft);
      toast(`已连通 ${draft.model} 并保存配置。`);
    } catch (error) {
      toast(describeAIError(error));
    } finally {
      btn.disabled = false;
      btn.textContent = '测试连接';
    }
  };

  function setVoiceActivity(text = '') {
    const el = $('companion-voice-state');
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  }

  function setListeningState(active) {
    listening = active;
    const micBtn = $('companion-chat-mic');
    if (micBtn) {
      micBtn.classList.toggle('listening', active);
      micBtn.setAttribute('aria-pressed', String(active));
    }
    onListeningChange(active);
  }

  function stopVoiceInput() {
    if (!recognition) return;
    try { recognition.stop(); } catch {}
    recognition = null;
    if (listening) {
      setListeningState(false);
      setVoiceActivity('');
    }
  }

  const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const micBtn = $('companion-chat-mic');
  if (micBtn) {
    if (!SpeechRec) {
      micBtn.hidden = true;
    } else {
      micBtn.onclick = () => {
        if (listening) {
          stopVoiceInput();
          return;
        }
        if (pending) return;
        onBeforeSend();
        const input = $('companion-chat-input');
        let captured = '';
        let submitted = false;
        const rec = new SpeechRec();
        rec.lang = 'zh-CN';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        recognition = rec;
        setListeningState(true);
        setVoiceActivity('正在听你说话，说完自动发给小深…');

        rec.onresult = event => {
          let transcript = '';
          let hasFinal = false;
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0]?.transcript || '';
            if (event.results[i].isFinal) hasFinal = true;
          }
          captured = transcript.trim();
          if (input && captured) input.value = captured;
          if (hasFinal && captured && !submitted) {
            submitted = true;
            stopVoiceInput();
            sendUserMessage(captured);
          }
        };

        rec.onerror = event => {
          const code = event?.error;
          stopVoiceInput();
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            toast('浏览器未允许麦克风权限，请在地址栏授权后再试。');
          } else if (code === 'no-speech') {
            toast('刚才没听清声音，可以再点一次麦克风试试。');
          } else if (code && code !== 'aborted') {
            toast(`语音识别暂不可用（${code}），可以直接打字聊。`);
          }
        };

        rec.onend = () => {
          const textToSend = captured;
          recognition = null;
          if (listening) setListeningState(false);
          if (textToSend && !submitted) {
            submitted = true;
            sendUserMessage(textToSend);
          } else if (!submitted) {
            setVoiceActivity('');
          }
        };

        try {
          rec.start();
        } catch {
          stopVoiceInput();
          toast('无法启动语音识别，请确认浏览器支持麦克风输入。');
        }
      };
    }
  }

  const memoryForm = $('ai-memory-form');
  if (memoryForm) {
    memoryForm.onsubmit = event => {
      event.preventDefault();
      const input = $('ai-memory-input');
      const val = input?.value.trim();
      if (!val) return;
      const before = memory.length;
      persistMemory([val, ...memory]);
      if (input) input.value = '';
      if (memory.length === before) {
        toast('这条记忆已存在或包含敏感信息，未重复保存。');
      } else {
        toast('小深记在小本本里啦。');
      }
    };
  }

  const memoryClearBtn = $('ai-memory-clear');
  if (memoryClearBtn) {
    memoryClearBtn.onclick = () => {
      persistMemory([]);
      toast('已清空小深的本机记事本。');
    };
  }

  async function sendUserMessage(rawMessage) {
    if (pending) return;
    const input = $('companion-chat-input');
    const message = String(rawMessage ?? '').trim();
    if (!message) return;

    // Unlock Web Audio synchronously inside the user gesture!
    onBeforeSend();

    if (input) input.value = '';
    pending = true;
    const submitBtn = $('companion-chat-send');
    submitBtn.disabled = true;
    setVoiceActivity('小深正在想怎么回你…');

    const memUpdate = extractMemoryHints(message, memory);
    if (memUpdate.added.length) {
      persistMemory(memUpdate.memory);
    }

    history = [...history, {role: 'user', text: message}].slice(-MAX_HISTORY);
    renderHistory();

    const liveContext = {
      ...(getRoomContext?.() ?? {}),
      note: getState().active?.note || $('note')?.value?.trim() || '',
      isNight: getIsNight()
    };

    try {
      const reply = await chatWithCompanion({
        message,
        history: history.slice(0, -1),
        config,
        context: liveContext,
        memory
      });
      history = [...history, {role: 'assistant', text: reply.text}].slice(-MAX_HISTORY);
      write(CHAT_KEY, history);
      renderHistory();
      onCompanionReply(reply);
    } catch (error) {
      const fallback = await chatWithCompanion({
        message,
        config: defaultAIConfig(),
        context: liveContext,
        memory
      });
      history = [...history, {role: 'assistant', text: fallback.text}].slice(-MAX_HISTORY);
      write(CHAT_KEY, history);
      renderHistory();
      onCompanionReply(fallback);
      toast(describeAIError(error) + ' 已由小深本地轻声回应。');
    } finally {
      pending = false;
      submitBtn.disabled = false;
      input?.focus();
    }
  }

  $('companion-chat-form').onsubmit = event => {
    event.preventDefault();
    stopVoiceInput();
    sendUserMessage($('companion-chat-input')?.value);
  };

  renderBookmark();
  renderMemory();
  renderConfig();
  renderHistory();

  function rememberItem(text) {
    const clean = String(text ?? '').trim();
    if (!clean) return;
    persistMemory([clean, ...memory]);
  }

  return {
    get config() { return config; },
    get memory() { return memory; },
    rememberItem,
    renderBookmark,
    renderHistory,
    renderMemory,
    refreshTTSStatus,
    setVoiceActivity,
    stopVoiceInput
  };
}
