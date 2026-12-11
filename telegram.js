import { config, reloadConfig, saveTelegramChatId } from "./config.js";
import { log } from "./logger.js";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || null;
const BASE = TOKEN ? `https://api.telegram.org/bot${TOKEN}` : null;
const ALLOWED_USER_IDS = new Set(
  String(process.env.TELEGRAM_ALLOWED_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);

let chatId = null;
let _offset = 0;
let _polling = false;
let _warnedMissingChatId = false;
let _warnedMissingAllowedUsers = false;

function nonEmptyChatId(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function resolveChatId() {
  reloadConfig();
  const fromConfig = nonEmptyChatId(config.telegramChatId);
  const fromEnv = nonEmptyChatId(process.env.TELEGRAM_CHAT_ID);
  const resolved = fromConfig || fromEnv || null;
  return resolved != null ? String(resolved) : null;
}

function loadChatId() {
  chatId = resolveChatId();
}

export function setChatId(id) {
  chatId = nonEmptyChatId(id);
  if (chatId) {
    saveTelegramChatId(chatId);
  }
}

loadChatId();

function isAuthorizedIncomingMessage(msg) {
  const incomingChatId = String(msg.chat?.id || "");
  const senderUserId = msg.from?.id != null ? String(msg.from.id) : null;
  const chatType = msg.chat?.type || "unknown";

  if (!chatId) {
    if (!_warnedMissingChatId) {
      log(
        "telegram_warn",
        "Ignoring inbound Telegram messages because TELEGRAM_CHAT_ID / preset.json telegramChatId is not configured."
      );
      _warnedMissingChatId = true;
    }
    return false;
  }

  if (incomingChatId !== String(chatId)) return false;

  if (chatType !== "private" && ALLOWED_USER_IDS.size === 0) {
    if (!_warnedMissingAllowedUsers) {
      log(
        "telegram_warn",
        "Ignoring group Telegram messages because TELEGRAM_ALLOWED_USER_IDS is not configured."
      );
      _warnedMissingAllowedUsers = true;
    }
    return false;
  }

  if (ALLOWED_USER_IDS.size > 0) {
    if (!senderUserId || !ALLOWED_USER_IDS.has(senderUserId)) return false;
  }

  return true;
}

export function isEnabled() {
  return !!TOKEN && !!chatId;
}

export function hasBotToken() {
  return !!TOKEN;
}

async function postTelegram(method, body) {
  if (!TOKEN || !chatId) return null;
  try {
    const res = await fetch(`${BASE}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, ...body }),
    });
    if (!res.ok) {
      const err = await res.text();
      if (res.status === 401) {
        log("telegram_error", `${method} 401 Unauthorized — check TELEGRAM_BOT_TOKEN in .env`);
      } else {
        log("telegram_error", `${method} ${res.status}: ${err.slice(0, 200)}`);
      }
      return null;
    }
    return await res.json();
  } catch (e) {
    log("telegram_error", `${method} failed: ${e.message}`);
    return null;
  }
}

async function postTelegramRaw(method, body) {
  if (!TOKEN) return null;
  try {
    const res = await fetch(`${BASE}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.text();
      log("telegram_error", `${method} ${res.status}: ${err.slice(0, 200)}`);
      return null;
    }
    return await res.json();
  } catch (e) {
    log("telegram_error", `${method} failed: ${e.message}`);
    return null;
  }
}

export async function sendMessage(text) {
  if (!TOKEN || !chatId) return null;
  return postTelegram("sendMessage", {
    text: String(text).slice(0, 4096),
    disable_web_page_preview: true,
  });
}

export async function sendHTML(html) {
  if (!TOKEN || !chatId) return null;
  return postTelegram("sendMessage", {
    text: String(html).slice(0, 4096),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}

export async function sendMessageWithButtons(text, inlineKeyboard, parseMode = "HTML") {
  if (!TOKEN || !chatId) return null;
  return postTelegram("sendMessage", {
    text: String(text).slice(0, 4096),
    ...(parseMode ? { parse_mode: parseMode } : {}),
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: inlineKeyboard },
  });
}

export async function editMessageWithButtons(text, messageId, inlineKeyboard, parseMode = "HTML") {
  if (!TOKEN || !chatId || !messageId) return null;
  return postTelegram("editMessageText", {
    message_id: messageId,
    text: String(text).slice(0, 4096),
    ...(parseMode ? { parse_mode: parseMode } : {}),
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: inlineKeyboard },
  });
}

export async function answerCallbackQuery(callbackQueryId, text = "") {
  if (!TOKEN || !callbackQueryId) return null;
  return postTelegramRaw("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text: String(text).slice(0, 200) } : {}),
  });
}

const BOT_COMMANDS = [
  { command: "help", description: "Show screening commands" },
  { command: "top", description: "Run TopCandidate screening [preset]" },
  { command: "opp", description: "Run OpportunityPool screening [preset]" },
  { command: "presets", description: "List & switch presets" },
  { command: "preset", description: "Show or set active preset" },
  { command: "status", description: "Show scheduler & preset status" },
  { command: "pause", description: "Pause 10-minute screening" },
  { command: "resume", description: "Resume 10-minute screening" },
];

async function registerCommands() {
  if (!BASE) return;
  try {
    await fetch(`${BASE}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: BOT_COMMANDS }),
    });
    log("telegram", "Bot commands registered");
  } catch (e) {
    log("telegram_warn", `Failed to register bot commands: ${e.message}`);
  }
}

async function poll(onUpdate) {
  while (_polling) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);
      const res = await fetch(`${BASE}/getUpdates?offset=${_offset}&timeout=30`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        await sleep(3000);
        continue;
      }

      const data = await res.json();
      if (!data.ok || !data.result?.length) continue;

      for (const update of data.result) {
        _offset = update.update_id + 1;

        if (update.callback_query) {
          const cb = update.callback_query;
          const msg = cb.message;
          if (!msg || !isAuthorizedIncomingMessage({ chat: msg.chat, from: cb.from })) {
            continue;
          }
          await onUpdate({ type: "callback", callback: cb, message: msg });
          continue;
        }

        const msg = update.message;
        if (!msg?.text) continue;
        if (!isAuthorizedIncomingMessage(msg)) continue;
        await onUpdate({ type: "message", message: msg });
      }
    } catch (e) {
      if (!e.message?.includes("aborted")) {
        log("telegram_error", `Poll error: ${e.message}`);
      }
      await sleep(5000);
    }
  }
}

export function startPolling(onUpdate) {
  if (!TOKEN) return;
  loadChatId();
  if (!chatId) {
    log(
      "telegram_warn",
      "TELEGRAM_CHAT_ID not set in .env or preset.json — outbound notifications and inbound control disabled until configured."
    );
  }
  _polling = true;
  poll(onUpdate);
  registerCommands();
  log("telegram", "Bot polling started");
}

export function stopPolling() {
  _polling = false;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
