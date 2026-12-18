# QQTK 通用安装与依赖

组件版本以 [versions.json](../versions.json) 为准，配套宿主与验收范围见 [双仓状态](https://github.com/EJYDOvO/character-agent-v1/blob/main/docs/STATUS.md)。普通 QQ 可独立于 Character 和 Remote Ops 装配。保留恢复错误分类、唯一当前路由和关闭生命周期，普通日志不输出原始路由值。路由接口见 [独立插件说明](../plugin-sources/dsh-conversation-manager/README.md)。

QQ 补丁要求 I/O 自 test.8 提供的 `conversation.reply`。所有具名通道的输入和目标都带 platform/adapter/account；不得把省略 adapter 的旧低层请求混入具名通道。模型、platformData、昵称和相同消息 ID 不能授予身份。去重仅进程内、有界；不同真实账号及不同 Adapter 默认隔离，不改变旧 QQ Session Key。

每个 Gateway 独立拥有被动回复 ID 缓存并在卸载时清空；文本、媒体、互动回答使用同一实例，不读取其他账号的候选。已被 HITL Bridge 替代的内部 ApprovalChannel/QuestionChannel 保留明确拒绝入口，不能重新挂载旧的直发通道。

Character 专用集成通过 QQ 插件自有 `apply(ctx, config, integration)` 的 Host-only `qqGatewayLifecycle@1` 参数，在 SDK 启动前附加准入/通知回调；不是配置表单、工具或 RPC。普通 QQ 不传该参数，Remote Ops 仍可选。兼容补丁导出 `gatewayLifecycleContractVersion:1`，旧原版包不能冒充支持该接口。

命令回复与已进入 I/O 的 Session 获取错误改用短期输入回复授权；SDK 默认错误中间件不再直发异常。在 I/O 前失败时保留固定 Host 告警并传播原异常，没有未经授权的备用 Sender。Typing/ACK 仍为协议控制，审批权威仍属于原生 Approval。详细诊断是可选观察，见 [字段规范](DIAGNOSTICS.md)。

QQTK 继续是独立插件与维护组件集合，不迁入 Character 仓库、不合并单体。Character 通过固定版本的 QQTK 接口和补丁使用它。

### Iteration 08 复审边界

Remote Ops 命令和通知器在 Gateway 启动时挂接，不支持单独热插拔后自动重装。卸载 Remote Ops 后旧命令必须拒绝、旧 Bot 监听器释放；重新加载 Remote Ops 后须显式重载 QQ Gateway，才能注册一次新命令并附着新通知器。已进入后端的在途操作不能撤回；卸载不授权自动重试。

`openConversation.onInput` 是同步准入/证据钩子，不得自行调用 followup/intervene/revise。钩子抛错返回 `not-delivered/entry-error`，I/O 分类为 `failed/before-handoff` 并释放该入站去重项。原生交接调用抛错仍为 unknown，不自动重放。上游 SDK 自身的预去重不由此回滚，不能据此宣称 QQ 会自动重投；必要时用户重新发送新消息。

输入回复授权从 I/O 认领/收到输入起仅有效 300 秒（单调时钟，每片检查），独立于 QQ msgId 的协议窗口。长命令仍可执行完成，但到期或排队跨过期限时回复被拒绝，命令返回 `handled,replied:false`；相同消息不会重新执行。应先返回任务 ID，再通过现有任务/结果查询和独立授权通知通道报告完成，不能延长输入授权或自动改用主动推送。

## 依赖变化

| 功能 | 旧前提 | 当前前提 |
|---|---|---|
| QQ 接入/Session/Sender/审批/问答 | 基础 QQ 强依赖 qqRemoteOps | 原生 Agent/Preset + Conversation Manager + Agent I/O + QQ 0.5.2 配套补丁 |
| `/ops` | 安装目录中私人维护脚本 | 独立插件，显式 Owner/stateDirectory；可选 qqMaintenance 服务 |
| 旧 Windows 部署/恢复/守护 | 固定部署约定 | 保留在显式 root 后端，未改成跨平台工具 |
| Character QQ | QQTK + Character 集成 | 不变；通用 QQ 不加载 Character |
| 会话偏好 | QQ 私有路径推导 | Manager 显式绝对 stateFile；默认项目隔离 |

普通项目安装 QQ Bot、独立 `dsh-agent-io` 和 `dsh-conversation-manager`，不需要 Remote Ops、旧项目记忆或任何 Character 包。Agent I/O 的接口与语义见 [独立插件说明](../plugin-sources/dsh-agent-io/README.md)；Iteration 07 的 QQ 补丁要求 `dsh-agent-io@0.1.0-test.7` 或更新（`openCommands()`、附件、`openHITL()` 与 `openNotifications()`），旧包会让 Gateway 启动即报错。两份补丁须配套：

Profile 保留原生 base/web-app Bundle，`autoInstallPeers: false`，不要重复安装本体的服务包。将 `maintenance/patches/dsh-qqbot@0.5.2.patch` 放到 Profile 的 patches，配置：

```yaml
# pnpm-workspace.yaml
packages: [ . ]
nodeLinker: hoisted
autoInstallPeers: false
patchedDependencies:
  '@tencent-connect/dsh-qqbot@0.5.2': patches/dsh-qqbot@0.5.2.patch
  '@tencent-connect/qqbot-nodejs@1.0.5': patches/qqbot-nodejs@1.0.5.patch
overrides:
  '@tencent-connect/qqbot-nodejs': 1.0.5
```

```yaml
# cordis.patch.yml；占位符必须换成本机安全配置
- insert:
    - id: agent-io
      name: dsh-agent-io
      config: {}
    - id: conversation-manager
      name: dsh-conversation-manager
      config:
        stateFile: '<ABSOLUTE_PROJECT_DATA>/conversations.json'
    - id: ordinary-qq
      name: '@tencent-connect/dsh-qqbot'
      config:
        appId: '<LOCAL_APP_ID>'
        appSecret: '<LOCAL_APP_SECRET>'
        preset: cordis
        cwd: '<ABSOLUTE_PROJECT>'
        access:
          c2cMode: allowlist
          c2cAllow: ['<LOCAL_OWNER_OPENID>']
          groupMode: disabled
          groupAllow: []
```

可选 Identity & Access（I1）：先装配 `dsh-identity-access`（见其 [README](../plugin-sources/dsh-identity-access/README.md)），再在 QQ 配置 `identityAccess: { enabled: true }`。白名单仍是平台准入；通过准入的私聊按 Owner/Contact/Guest 选择 Preset，Owner 用 `/role` 管理。开启时 `groupMode` 必须为 `disabled`，需要 `dsh-agent-io@0.1.0-test.9`、`dsh-conversation-manager@0.1.0-test.4`；默认关闭，行为不变。

包管理器正常安装并应用补丁；不手改 DSH app.asar 或安装后的 node_modules 文件。每个项目设置独立的绝对 DSH_HOME。不要同时启用 QQ 官方 Bundle 和另一个手动 QQ 条目。

需要 `/ops` 时，另行安装 已审查并固定哈希的 `dsh-remote-ops-local` 包（或审查源码后 pack）。按 [独立模式与维护后端](../plugin-sources/dsh-remote-ops/README.md) 在 QQ 前加载。没有维护后端时基本任务观察可用，部署/重启等明确拒绝；不会猜测其他安装目录。

## 单例、权限与生命周期

- 基础 QQ 注入 agents/conversationManager/agentIO；未安装 Remote Ops 时审批/问答仍可用。停用 Manager 或 Agent I/O 会使依赖它们的 QQ 停用，不另开旧 Session Manager，也不退回旧的直接发送路径。
- 所有 QQ 聊天输出经 Agent I/O 的 `sendMessage()` 发送（Iteration 04 起含 Interaction 气泡与等待提示，见 [Agent I/O](../plugin-sources/dsh-agent-io/README.md) 的“QQ Official 出站：Interaction 气泡”）；未绑定 Interaction 时普通回复、工具错误与轮次错误提示：逻辑消息 ID 取自原生 Session ID 与事件 seq（重复事件只发一次）；每个分片前复核对端仍被访问配置准入、来源 Session 仍是 Manager `isCurrentSession` 认可的当前 Session；`/stop` 与 `aborted`/`interrupted` 结束的 Turn 取消尚未交给 QQ 的输出。明确拒绝、结果未知与部分发送分别记录且不重发；进程内去重不跨重启。旧配置项 `streaming` 已停用，QQ 聊天不再使用 SDK 流式消息。
- 斜杠命令（Iteration 05）：仍在并发合并之前处理，但识别、解析、一次性认领与路由由 Agent I/O 命令路由完成；命令的执行与授权（例如 Remote Ops `/ops` 的所有者检查）不变，未知命令仍作为普通聊天进入 Agent，命令消息不会再成为 Agent 输入。不再自动注册 SDK `/help`（`/bot-help` 保留）。
- 审批与 `ask_user_question`（Iteration 06）：Agent I/O 的 HITL Bridge 经原生 `approval/request`/`user-questions/request` waterfall 接收本应用当前 Session 的请求，提示与按钮经 `sendMessage()` 发送；只接受同一 Conversation 预期作答者的按钮或文本回应（文本作答在并发合并之前，经 I/O 入站去重认领）。原生审批策略与结果语义不变。`hitl.enabled: false`（默认 `true`）时这些请求交回原生 Web/Desktop。需要 `dsh-agent-io@0.1.0-test.6` 或更新，旧包会让 Gateway 启动即报错。
- 主动通知（Iteration 07）：Gateway 从 Agent I/O 打开通知器。Character 经 `qqGatewayLifecycle` 挂接 Identity，Remote Ops 可选，接入时通过已提供的 `notifyEvent` 委托通知。通知发往稳定 Conversation，不要求当前 Session，由访问配置与通知方自己的授权在每个分片前复核；普通聊天与 HITL 的当前 Session 检查不变。独立运行时 Remote Ops 先持久记录事件键再经通知器发送；与 Character 集成时只由 Character Outbox 发送。`notifications.enabled: false`（默认 `true`）时不发送。需要 `dsh-agent-io@0.1.0-test.7`。
- `qqbot_send_file`（Iteration 05）：只发往调用者 Agent 的当前会话，经 Agent I/O 作为附件消息发送；`target` 参数仅在与当前会话一致时接受。`sendFile.restrictPaths`/`extraRoots` 白名单不变并在发送时复核。
- 普通聊天入站（Iteration 02 起）：SDK 中间件链（白名单、群聊禁用、@ 门控、命令、问答、更正、合并、附件下载）位置不变，附件与引用自 Iteration 05 起以标准附件描述随消息进入 I/O，走到消息处理器的消息经 Agent I/O 入站通道去重后交给 QQ 会话入口，入口按同一访问配置复核，再经 Conversation Manager 创建原生输入；I/O 不授予任何权限。去重为进程内、有界，详见 [Agent I/O](../plugin-sources/dsh-agent-io/README.md)。
- 进程共享 appId 租约拒绝重复 Gateway，卸载等待停止后释放；只构造一套 Sender 与一个 HITL Bridge。
- 多进程使用同一凭据需外部单活管理；本机维护锁不能代表跨机器分布式锁。
- 无效 Preset 不再退回其他 Agent 组合；已有 Session 继续按其原 Preset 恢复，缺失时拒绝。
- Remote Ops 安装/卸载后重载 QQ 或重启 Profile。热插拔能力发现未实现。
- QQ 白名单、审批 nonce、Owner 校验、取消/超时、路径边界修复保留。只验收单 Owner 私聊；未开放群聊或主动闲聊。

## 历史验证

2026-11-02 的迭代 08 使用 Manager test.3 和 Agent I/O test.8。下列更早的记录仅适用于当时环境。

在已安装 DSH 0.2.0-rc.2 上，以单独 DSH_HOME/Profile、仅 QQ 一个第三方依赖启动真实 QQ SDK；无 Character/Remote Ops 服务。已通过连接、普通 Creator Preset、Session 创建/恢复、缺失 Preset 拒绝及单 Gateway 检查。

15 项自动回归通过：审批4、访问/问答/文件边界6、Remote Ops及偏好隔离5。按钮 nonce/拒绝/允许属于自动交互测试；本轮没有用户手机点击验收，不能算手机投递已验证。

完整 Character test.7 使用 Remote Ops 1.1.0：Core-only、Core+Extras 各启动一次且各只有一个 QQ ready；实际恢复 test.6 后再部署 test.7 成功。Windows 以外宿主兼容性未验证，不能据此宣称两台 Mac 已可直接迁移。

## 更新维护

维护源码包含 QQ Bot 15 文件和 SDK 3 文件的审查快照（含未改动的 IdleEvictor 供回归验证）；原文件哈希分别在 qqbot-upstream-0.5.2/manifest.json 和 sdk-upstream-1.0.5/manifest.json。修改后分别构建并检查两份补丁（SDK 使用 `--sdk`），安装示例见 STATUS。升级上游版本时重新比对，不能跨版本盲目应用。

原 templates/profile 是旧安装快照；新项目优先使用本文件的最小装配，不直接复制旧绝对路径/可选插件清单。更新配置与状态目录时先备份；不要删除通知账本来“重试”不确定投递。
# Interaction 可选接入

QQ 可对接 Agent 层 Interaction 服务，详见 [接口与验证边界](INTERACTION.md)。QQ 基础接入仍不依赖它，不增加 Gateway、数据库或额外模型。安装包、在 Preset 中声明并隔离服务、应用 QQ 补丁和部署是不同步骤；部署状态见 README；是否实际启用由各实例配置决定。

## 可选主 Session 生命周期

基于 DSH 0.2.1-rc.2 / QQ Bot 0.5.2 配套补丁，在 QQ 配置中显式启用：

```yaml
sessionLifecycle:
  enabled: true                  # 默认 false，保持旧路由/恢复行为
  freshOnHostRestart: true        # 真实 Host 进程重启；HMR 不算重启
  inactivityMs: 43200000          # 距上次可信用户入站 12 小时
```

只对 c2c 生效。用户消息通过访问/mention 校验后记录活动，包括命令与问答输入；模型回复、Schedule、后台任务和 Agent 状态不延长用户活动时间。Remote Ops 启动预热等不带 QQ messageId 的恢复调用不更新用户计时，也不触发或消费待执行轮换。下一次实际用户输入取得聊天 Agent 时，创建无 parent/seed 的新根 Session，保留模型/目标 Preset 偏好；不 Fork、复制或删除旧历史。换新 Session 与 Agent 内存空闲回收分开：回收后仍可恢复同一 Session。

运行中的 Agent、待处理 Inbox、待审批/问答、持久未完成轮次均会延后轮换，下一次安全交互重试，不自动 cancel。记录在 `getStatus().lifecycle` 中包含 lastUserAt、pendingReason、blockedBy、generation。并发 get、手动重置/模型切换/压缩采用每 Conversation 串行边界；路由和生命周期使用同一个偏好文件原子提交，失败不发布新路由。异常或外部更改的偏好文件拒绝覆盖；仍要求单活 Host，不提供跨机器锁。

已有原生 Schedule 仍绑定旧 Session，**不迁移提醒**。通用 QQ 没有可信旧根桥接时，轮换因 `existing_schedule` 延后，避免丢提醒。DSH 0.2.2 起该判断读取 `schedule.catalog()`：任何未结束（active 或 paused）、`target` 为固定 Session 且等于旧根的任务都会延后轮换。Character Identity 提供 Host-only `manager.preserveScheduledSession(oldId)`，只接受已持久绑定的 Owner/项目/角色旧根，经原 Outbox 通知稳定 Conversation，不能改写当前主路由。历史部署 test.13 冷恢复曾重授完整身份；test.14 改为仅提醒绑定，拒绝历史根的模型、工具、Memory 与长期任务创建。其他项目若需要相同行为，须提供自己经过审查的桥接；不要简单返回 true。

当前补丁的 `manager.isCurrentSession(record)` 检查真实 record 对象、manager 路由与 Agent 注册表；集成层必须在异步 admission 后重查，不能凭 Session ID/QQ 身份参数授权。QQTK 不决定具体 Identity 策略，普通 Agent 无须安装 Character。当前 rc.2 切模型使用原生 `snapshotEvents/buildForkSeed` 构建精确前缀，避免旧 `.events` API 和额外的临时活跃 fork；新根持久化成功后通过 `PrefsStore.commitSession` 一次提交模型偏好及路由。磁盘写入/外部修改/关闭失败时撤销候选，不发布新路由。自动空白轮换仍不 Fork。

生命周期状态在 Manager 的显式 `stateFile`。旧版 `$DSH_HOME/qqbot/model-prefs.json` 不再隐式读取；离线审查后可选用原文件，或完整复制到新路径。备份同时保留原生 Session/Schedule 和 Identity/通知状态。停用开关保留最新路由；未完成副作用仍会阻塞轮换，不能删除记录强迫重置。

验证：`node --test maintenance/session-lifecycle.test.mjs`；配套 Character `scripts/run-lifecycle.ps1` 在两个真实 rc.2 Host 进程中验证空白根、Memory 连续性、停机逾期、原提醒冷恢复和独立任务。模型/Sender 为合成替身，不启动 QQBot、不证明实机收件；已随 Character test.14 在 Windows 实例部署，保留 test.13 生命周期配置；真实 QQ 收件与手机审批仍待验收。

## DSH 0.2.2-rc.1

0.2.2 的 Schedule `list()` 改为 Host 范围分页结果，不再按 Session 过滤；Conversation Manager 改读 catalog 的 `target`，否则存在提醒时的轮换延后会静默失效。宿主写入 Schedule 后存储升级为 v2，0.2.1 无法再加载，宿主与本仓库插件需一起切换。隔离验证使用官方签名安装包解包后的运行时、合成模型与 Sender；QQ Bot/SDK 版本和两份补丁未变，补丁重建通过。

**离线装配**（`node maintenance/offline-gateway.mjs --runtime <宿主> --home <新空目录>`）：portable 流程在新 Home 安装固定版本并按 `patchedDependencies` 打补丁、逐文件核验，然后以 `QQBOT_BASE_URL`/`QQBOT_TOKEN_BASE_URL` 指向本机回环 mock 启动宿主（Gateway 只使用这两个可覆盖的地址），模型指向回环 OpenAI 兼容流。0.2.2-rc.1 上已验证：取 token、`/gateway`、WebSocket IDENTIFY/READY；非白名单私聊不产生 Session 轮次和模型调用；Owner 私聊 → 原生 Session → 模型流 → `session/event` 出站 → 带原 `msg_id` 的被动回复；宿主无未激活条目。这证明补丁 Gateway 的装配与事件链路，**不是**真实 QQ 服务器联网或手机收件验证；账号、凭据均为合成值。2026-12-10 在 macOS arm64 的 DSH 0.2.3-alpha.2 上同样通过（`--runtime` 可取 `DeepSeek Harness.app` 或其 `Contents`，由 `maintenance/runtime.cjs` 的 `hostLayout` 解析；`--home` 的上级目录须已存在）；Windows 上的 alpha.2 尚未复核。

**版本锁定**（`node maintenance/pin-check.mjs --runtime <宿主> --profile <Profile> [--updater <更新缓存>]`，只读）：宿主 DSH 版本须等于 `versions.json`；`dsh-qqbot`/`qqbot-nodejs` 须精确固定（版本范围会让更新绕过按版本绑定的补丁）；`patchedDependencies` 键与补丁文件、已安装补丁后文件须与本仓库一致；存在 `plugin-policy.json` 时 `testedRuntime` 须等于宿主版本。0.2.1-rc.3 与 0.2.2-rc.1 的 Desktop 更新都只在用户确认后下载和安装（`autoDownload`、`autoInstallOnAppQuit` 均关闭），插件管理页也只在用户操作时更新；但服务端可下发强制更新策略，使 Desktop 界面在更新前不可用（进行中的任务继续运行）。本仓库不修改官方文件来关闭它，切换窗口内不确认任何 Desktop 或插件更新。

## DSH 0.2.1-rc.3

已在安装目录与数据目录分离的实际 rc.3 中验证 QQ 适配、Interaction、Session 生命周期及提醒/任务恢复，QQ Bot/SDK 版本及两份补丁未变。通用 QQ 仍不依赖 Character。自有 Windows 维护入口增加可信宿主目录选择；这是维护脚本能力，不是 QQ 运行插件的依赖。测试使用合成模型和 Sender，没有手机收件证明。
