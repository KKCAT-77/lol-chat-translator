markdown
# LoL Chat Translator (Pengu Loader Plugin)

A lightweight chat auto-translation plugin for the League of Legends client, built for **Pengu Loader**. It automatically translates incoming foreign-language chat messages into your chosen target language (default: Simplified Chinese) and adds a clickable `⚙` toggle to switch between translation and original text.

Compatible with **Pengu Loader v1.1.x (including v1.1.6)** and **v1.2+**.

## Features

- Auto-translates incoming chat messages from:
  - Friend private chats
  - Group chats
  - Lobby / Champion Select room chat
  - Post-game chat
- Target language selector:
  - Simplified Chinese (default), Traditional Chinese, Japanese, English, Korean, Russian, French, German, Spanish, Portuguese, Vietnamese, Thai, Indonesian, Arabic, Turkish.
- Multiple AI provider presets:
  - Qwen (Alibaba Cloud DashScope)
  - DeepSeek
  - OpenAI
  - Google Gemini (OpenAI-compatible endpoint)
  - Anthropic Claude
  - Sakura AI Engine (Japan)
  - Custom OpenAI-compatible endpoint
- Private chat translation persistence:
  - Friend 1-on-1 private chat translations are saved locally via Pengu DataStore (up to 800 entries).
  - After restarting the client, previously translated private messages still display the translation with the toggle button.
- Smart filtering:
  - Skips your own messages
  - Skips short phrases (`gg`, `otw`, `1`, etc., length ≤ 3)
  - Skips pure numbers / punctuation / emoji / links
  - Skips system and celebration messages
  - Skips pre-plugin historical messages
  - Skips messages already in the target language where detectable

## Installation

1. Install **Pengu Loader** (v1.1.6 stable is tested and recommended if v1.2 dev has WebView2 detection issues).
2. Copy the `chat-translator` folder into:
   ```text
   Pengu Loader/
     plugins/
       chat-translator/
         index.js
         config.json
         README.md
3.Start or restart the League of Legends client.

4.Press Ctrl+Shift+T in the client to open the plugin settings panel.

Configuration
Option A: Hotkey Settings Panel (Ctrl+Shift+T)
You can configure:

Enable / disable auto-translation

Target language

AI provider

API Key

Endpoint URL

Model name

Test API / Close / Save

Settings are saved to Pengu Loader DataStore on v1.1.x.

Option B: Edit config.json
json
{
  "apiKey": "",
  "model": "",
  "enabled": true
}
For legacy/simple configuration, the plugin also reads defaults from the built-in provider presets.

provider: qwen / deepseek / openai / gemini / anthropic / sakura / custom

targetLang: zh-CN (default) / zh-TW / ja / en / ko / ru / fr / de / es / pt / vi / th / id / ar / tr

endpoint: Optional. Leave blank to use the provider default.

model: Optional. Leave blank to use the provider default.

Restart the client after editing config.json.

Usage
When another player sends a foreign-language message:

The chat bubble displays the translated text followed by ⚙ 翻译 / ⚙ Trans.

Click the button to switch back to the original text; the label becomes ⚙ 原文 / ⚙ Orig.

Click again to switch back to the translation.

Private friend chat translations are stored locally and remain viewable after relogging.

Security Notes
Never commit your real API key to GitHub.

Keep config.json empty ("apiKey": "") in public repositories.

API keys are stored locally only.