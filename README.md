# chat-translator — 英雄联盟客户端聊天自动翻译

**中文** | [English](./README.en.md)

[![GitHub release](https://img.shields.io/github/v/release/KKCAT-77/lol-chat-translator)](https://github.com/KKCAT-77/lol-chat-translator/releases)
[![GitHub license](https://img.shields.io/github/license/KKCAT-77/lol-chat-translator)](https://github.com/KKCAT-77/lol-chat-translator/blob/main/LICENSE)

把客户端聊天里**别人发来的外语消息**自动翻译成你选择的语言（默认简体中文），译文后带 **⚙ 翻译 / ⚙ 原文** 按钮，点击即可来回切换。

**同时兼容 Pengu Loader 1.1.x（含 1.1.6）和 1.2+。**

## 目录
- [功能一览](#功能一览)
- [安装](#安装)
- [设置](#设置)
- [使用](#使用)
- [常见问题](#常见问题)
- [打赏支持](#打赏支持)

## 功能一览
- 自动翻译：好友私聊、群聊、大厅 / 英雄选择（选人）房间聊天、赛后聊天窗口里的他人消息。
- **目标语言可选**：简体中文（默认）、繁體中文、日本語、English 等 15 种语言。
- **多 AI 服务商**：支持千问、DeepSeek、OpenAI、Gemini、Claude、Sakura AI 及自定义 OpenAI 兼容接口。
- **好友私聊翻译记录持久保存**：重新登录后，历史私聊消息仍可查看译文并切换原文。
- **智能过滤**：自动跳过自己发送的消息、短句（≤3 字符）、纯符号/链接及已经是目标语言的消息。

## 安装
1. 安装 **Pengu Loader** 插件助手。
2. 将 `chat-translator` 文件夹放入 `Pengu Loader/plugins/` 目录。
3. 重启英雄联盟客户端。
4. 按 `Ctrl+Shift+T` 打开设置面板，填入 API Key 即可使用。

## 设置
### 方式 A：快捷键 `Ctrl+Shift+T`
可配置启用状态、目标语言、AI 服务商、API Key、接口地址和模型，并支持一键测试接口。

### 方式 B：直接编辑 `config.json`
```
{
  "enabled": true,
  "provider": "qwen",
  "apiKey": "sk-你的Key",
  "endpoint": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
  "model": "qwen-turbo",
  "targetLang": "zh-CN"
}
```
## 使用
收到外语消息后，聊天气泡直接显示译文，后面跟着 ⚙ 翻译 按钮：
- 点一下 → 切回原文，按钮变为 ⚙ 原文。
- 再点一下 → 切回译文，按钮变回 ⚙ 翻译。

## 常见问题
现象|排查
- 按 Ctrl+Shift+T 没反应|确认插件已加载（Console 有 [chat-translator] 日志）。
- 收到新消息没翻译|检查 Console 日志：可能是短句、纯符号或已是目标语言。
- 提示 HTTP 401/403|API Key 无效或无权限，请重新填写。
- 提示 HTTP 400|多为模型名不存在或无权限。
- 提示 HTTP 404|接口地址写错，或与 Key 不匹配。

## 打赏支持
如果觉得这个项目对你有帮助，欢迎请我喝杯咖啡 ☕️
微信赞赏码	PayPal / Ko-fi
<img src="assets/wechat_qr.png" width="180">	https://img.shields.io/badge/Donate-PayPal-blue.svg
