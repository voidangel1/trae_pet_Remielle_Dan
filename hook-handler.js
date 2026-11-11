// hook-handler.js — Trae Hook 事件 → 桌面宠物状态桥接
// 不输出 stdout，避免污染 Hook 协议
// v2.1.1: 原生悬浮窗的状态服务器由 trae-pet-bridge 扩展内置（27416），
// hook-handler 只负责落盘状态（writeLastPush），不再向已废弃的 27315 端口推送
// （原生模式下桥不存在，每次推送只会写一行 ECONNREFUSED，日志无限增长）。
const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'hook-debug.log');
// 最近一次推送的状态（每次 Hook 都是独立进程，需要落盘跨进程共享；
// 原生悬浮窗模式：扩展内置服务器每次请求实时读取此文件）
const STATE_FILE = path.join(__dirname, 'hook-state.json');

// 日志超过 256KB 就滚动一次（hook-debug.log.1），避免长期运行时无限增长
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    if (fs.statSync(LOG_FILE).size > 256 * 1024) {
      try { fs.unlinkSync(LOG_FILE + '.1'); } catch {}
      fs.renameSync(LOG_FILE, LOG_FILE + '.1');
    }
  } catch {}
  try { fs.appendFileSync(LOG_FILE, line); } catch {}
}

function readLastPush() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeLastPush(state) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ state, ts: Date.now() }));
  } catch {}
}

function detectError(data, stopReason) {
  const values = [];
  // v2.0 修复：text_content / last_assistant_message 是完整的助手回复文本，
  // 里面出现「错误/失败」等字样（如日志、排障总结）会被误判成 error 态，
  // 必须跳过；错误判定只看结构化字段（stopReason、error 对象等）。
  const TEXT_KEYS = new Set(['text_content', 'last_assistant_message']);
  const collect = (value, key = '', depth = 0) => {
    if (depth > 6 || values.length > 200) return;
    if (typeof value === 'string') {
      if (!TEXT_KEYS.has(key.trim())) values.push(`${key} ${value.substring(0, 2000)}`);
    } else if (Array.isArray(value)) {
      value.slice(0, 50).forEach((item) => collect(item, key, depth + 1));
    } else if (value && typeof value === 'object') {
      Object.entries(value).slice(0, 100).forEach(([childKey, childValue]) => {
        collect(childValue, `${key} ${childKey}`, depth + 1);
      });
    }
  };
  collect(data);
  collect(stopReason, 'stopReason');
  const text = values.join(' ').toLowerCase();
  return /error|fail(?:ed|ure)?|exception|abort(?:ed)?|cancel(?:led)?|interrupt(?:ed)?|crash(?:ed)?|timeout|timed.?out|websocket|http status 5\d\d|模型异常|模型错误|模型中断|中断|失败|异常|错误/.test(text);
}

// v2.0：判定 Stop 时模型是否在向用户提问（notification 态的新语义）。
// 看 last_assistant_message 的结尾：问题通常出现在消息末尾；
// 先剔除代码块（代码里的 ?/吗 是误报源），再匹配问句特征。
function detectQuestion(data) {
  const text = `${data.last_assistant_message || ''}\n${data.text_content || ''}`.trim();
  if (!text) return false;
  const stripped = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const tail = stripped.trimEnd().slice(-400);
  return /[？?]\s*$/.test(tail)
    || /(吗|呢)[？?；;。]?\s*$/.test(tail)
    || /(?:请确认|请选择|是否需要|需要我|告诉我)/.test(tail.slice(-120));
}

// Trae 3.4.17 的 PostToolUse 会带 tool_response.status:"failed" 等结构化失败信息，
// 之前一律映射成 thinking，工具失败在宠物上永远看不到 error。
// 只查结构化字段（不看工具输出正文），避免工具日志里出现 "error" 字样就误判。
function toolFailed(data) {
  const r = data.tool_response || data.toolResponse;
  if (!r || typeof r !== 'object') return false;
  if (r.is_error === true || r.isError === true || r.success === false) return true;
  const status = typeof r.status === 'string' ? r.status.toLowerCase() : '';
  if (/fail|error|timeout|timed.?out/.test(status)) return true;
  if (r.error || r.error_message || r.errorMessage) return true;
  return false;
}

function pushState(state) {
  // 落盘即可：原生悬浮窗的扩展内置服务器（27416）每次请求实时读取此文件
  writeLastPush(state);
  process.exit(0);
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  let event = '';
  let stopReason = '';
  let data = {};
  try {
    data = JSON.parse(input);
    event = data.hook_event_name || '';
    stopReason = data.stopReason || data.stop_reason || '';
    log(`收到事件: ${event} | stopReason: ${stopReason}`);
    // Notification / Stop 的 payload 内容对排查状态误判最有价值，截断记录
    if (event === 'Notification' || event === 'Stop') {
      log(`payload: ${JSON.stringify(data).substring(0, 1500)}`);
    }
  } catch {
    log(`JSON 解析失败: ${input.substring(0, 200)}`);
    // 即使解析失败，也尝试从原始文本判断异常并兜底恢复
    if (/error|fail|exception|abort|interrupt|模型异常|异常|失败|错误/i.test(input)) {
      pushState('error');
    } else {
      pushState('idle');
    }
    return;
  }

  let state = 'idle';
  try {
    switch (event) {
      case 'UserPromptSubmit': state = 'thinking'; break;
      case 'PreToolUse':       state = 'editing'; break;
      case 'PostToolUse':      state = toolFailed(data) ? 'error' : 'thinking'; break;
      case 'Notification': {
        // Stop 判定为 error 后约 300ms，Trae 会紧接着弹「任务已中断」系统通知，
        // 其 payload 不含错误关键词，会把宠物刚展示的 error 覆盖成 notification。
        // 15 秒窗口内直接忽略这类通知，保证 error 表情可见。
        const last = readLastPush();
        if (last && last.state === 'error' && Date.now() - last.ts < 15000) {
          log('error 后 15s 内的 Notification，忽略（避免覆盖错误状态）');
          process.exit(0);
        }
        // Trae 3.4.17 的 Notification 带 notification_type：
        //   idle_prompt       任务已完成 → 应该回 idle（原先误映射为 notification，
        //                     而 notification 在轮询脚本里常驻，宠物会一直停在通知图）
        //   permission_prompt / ask_user_question 等 仍需用户处理 → notification（等待态）
        const ntype = data.notification_type || data.notificationType || '';
        if (ntype === 'idle_prompt') {
          state = 'idle';
          log('Notification idle_prompt（任务已完成）→ idle');
        } else {
          state = detectError(data, stopReason) ? 'error' : 'notification';
        }
        break;
      }
      case 'Stop':
        if (detectError(data, stopReason)) {
          state = 'error';
        } else if (detectQuestion(data)) {
          // v2.0 新语义：notification = 模型向用户提问、等待回答
          state = 'notification';
          log('Stop 判定为模型提问 → notification');
        } else {
          state = 'idle';
        }
        break;
      default:                 state = 'idle'; break;
    }
  } catch (e) {
    log(`状态映射异常: ${e.message}，回退到 error`);
    state = 'error';
  }

  log(`映射: ${event} → ${state} | stopReason: ${stopReason}`);
  pushState(state);
});

// 兜底：3 秒后强制退出，避免阻塞 Agent
setTimeout(() => { log('stdin 超时，强制退出'); process.exit(0); }, 3000);
