# chat-translator — League of Legends Client Chat Auto-Translator

[中文](./README.md) | **English**

Automatically translates incoming foreign-language chat messages in the League of Legends client into your chosen target language (default: Simplified Chinese), with a clickable **🔄 翻译 / 📄 原文** toggle between the translation and the original text.

**Pengu Loader v1.1.6**

---

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [EffectPreview](#EffectPreview)
- [Configuration](#configuration)
- [Usage](#usage)
- [FAQ](#faq)
- [Support](#support)

---

## Features

- **Auto-translation**: translates other players' messages in private chats, group chats, lobby / champion select, and post-game chat.
- **Target language selector**: 15 languages including Simplified Chinese (default), Traditional Chinese, Japanese, English, etc.
- **Multiple AI providers**: Qwen, DeepSeek, OpenAI, Gemini, Claude, Sakura AI, and custom OpenAI-compatible endpoints.
- **Private chat persistence**: translations are saved locally and remain viewable after restarting the client.
- **Smart filtering**: skips your own messages, short phrases (≤3 characters), pure symbols / links, and messages already in the target language.

---

## Installation

1. Install **Pengu Loader(https://pengu.lol/)**.
2. Place the `chat-translator` folder into `Pengu Loader/plugins/`.
3. Restart the League of Legends client.
4. Press `Ctrl+Shift+T` to open the settings panel and enter your API Key.

---

## EffectPreview
 <img src="assets/chat-1.png" width="1080" alt="翻译效果"> 
 <img src="assets/chat-ui.png" width="1080" alt="UI界面"> 
---

## Configuration

### Option A: Hotkey Settings Panel (`Ctrl+Shift+T`)

Configure enable / disable, target language, AI provider, API Key, endpoint URL and model name. Includes a one-click API test button.

### Option B: Edit `config.json`

```json
{
  "enabled": true,
  "provider": "qwen",
  "apiKey": "sk-your-key",
  "endpoint": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
  "model": "qwen-turbo",
  "targetLang": "zh-CN"
}
```

---

## Usage

When a foreign-language message arrives, the chat bubble displays the translation followed by the **🔄 翻译** button:

- Click once → switches back to the original text, label becomes **📄 原文**.
- Click again → switches back to the translation, label becomes **🔄 翻译**.

---

## FAQ

| Symptom | Troubleshooting |
| :--- | :--- |
| `Ctrl+Shift+T` does nothing | Ensure the plugin is loaded (check Console for `[chat-translator]` logs) |
| New messages are not translated | Check Console logs: the message may be too short, pure symbols, or already in the target language |
| HTTP 401 / 403 error | Invalid API Key or insufficient permissions — please re-enter it |
| HTTP 400 error | Model name not found or no permission |
| HTTP 404 error | Incorrect endpoint URL or mismatched API Key |

---

## Support

If you find this project helpful, consider buying me a coffee ☕

| WeChat QR (CN) | PayPal / Ko-fi |
| :--- | :--- |
| <img src="assets/wechat_qr.png" width="180" alt="WeChat QR"> | [Donate](https://ko-fi.com/kkcat77) |

