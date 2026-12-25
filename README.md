# dsh-copy-txt

把粘贴进 DeepSeek Harness 的长文本转换为 `.txt` 附件，点击已发送的 TXT 卡片可在右侧预览原文。

Paste long text as a TXT attachment and click the sent card to preview it in the right sidebar.

## 安装

在 **设置 → 插件 → 添加插件** 中输入 `https://github.com/docker10086/dsh-copy-txt.git`。更新时替换旧安装并完全退出、重新打开 DSH。插件设置保存在包外，替换安装不会清空设置。开发时也可从同一入口选择本地仓库目录。

## 使用

- 默认文本达到 **400 字符**或 **8 行**时转换为 `粘贴的文本 (YYYYMMDD-HHmmss).txt`；短文本、图片和文件粘贴维持原行为。
- 在 **设置 → 长文本粘贴** 可开启或关闭转换、调整阈值。默认可以用 **Shift + 粘贴**让长文本直接进输入框。
- 点击聊天里**已发送**的粘贴文件卡片可打开右侧原文，保留换行和缩进。原附件仍在时，历史卡片也可用。侧栏支持的上限是 2 MiB，不影响附件发送或存储。

### 预览兼容说明（`0.2.2-rc.3` / `0.3.0-rc.5`）

插件优先使用 `conversation.chat.user.file` 插槽打开右侧预览；对于缺少该插槽的版本（如 `0.2.2-rc.3`、`0.3.0-rc.5` 或未解包的 `app.asar` 桌面版），现已内置无补丁兜底点击逻辑，直接安装即可使用。

如需在**解包安装**中手动补回原生 `conversation.chat.user.file` 插槽，可按对应版本执行兼容工具，传入 `@deepseek-ai/dsh-client-ui-chat` 包目录：

```powershell
# DSH 0.3.0-rc.5
node compat/dsh-chat-0.3.0-rc.5.mjs --check '<dsh-client-ui-chat 包目录>'
node compat/dsh-chat-0.3.0-rc.5.mjs --apply '<dsh-client-ui-chat 包目录>'

# DSH 0.2.2-rc.3
node compat/dsh-chat-0.2.2-rc.3.mjs --check '<dsh-client-ui-chat 包目录>'
node compat/dsh-chat-0.2.2-rc.3.mjs --apply '<dsh-client-ui-chat 包目录>'
```

仅在工具报告兼容时应用，随后完全退出并重新打开 DSH。工具核对版本和文件指纹，只修改聊天前端的文件卡片插槽，并在同目录备份原件。用同一命令的 `--revert` 恢复；升级 DSH 后先重新核对版本。安装时不会自动运行此工具。

## 实现与测试

粘贴复用 composer 的标准附件上传和发送流程。预览使用 DSH 的右侧标签页；Host 核对当前会话内已提交的用户消息及附件引用后，才读取原文件并返回纯文本。设置保存在 `<DSH_HOME>/plugin-data/<profile>/dsh-copy-txt/config.json`，客户端在 `localStorage` 缓存最近值。

运行 `npm test` 可检查预览读取、文本完整性、附件归属和大小上限。

MIT
