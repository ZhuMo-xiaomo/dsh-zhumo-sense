# dsh-zhumo-sense

<img src="docs/preview.png" alt="dsh-zhumo-sense" width="100%">

DSH 的**感知中枢**：把会话里值得感知的事件写成统一 JSONL 事件，追加到一条本地总线。

## 为什么

DSH 的会话事件——工具报错、上下文压缩、权限档位变化——平时只活在会话里，风一吹就没了。
这个插件只做一件事：订阅 `session/event`，把值得留痕的几类写成事件，追加到 `<dir>/<本地日期>.jsonl`。

它不读总线、不改会话、不发网络。文件超过 8MB 当天停写。

## 更新

- **2026-12-20**：感知中枢路由台收口——五感进线、数据/控制两出；`follow`、优先级队列、以及对 eye / hand / mouth 的 control 已通；耳接上后，路由台这一层可收尾。决策核心可从同一条总线**只读**消费，当前用灯态场景跑通；因果算法、决策核心用法和实例见 [docs/decision-core.md](docs/decision-core.md)。本插件仍只负责 DSH 会话事件这一半，**不打包**决策核心、因果算法或外接工具。
- **2026-12-14**：感知中枢加入**翻译层**（眼/耳事件自动带一句人话 `brief`，原文照留）；补两个小模型试验的结论（见下）。

## 翻译层（brief）

感知中枢的事件有两种消费者：大模型直接读原文，小模型读不了那么细。**翻译层**在脚本里把数据翻成一句人话 `brief`，原文（`boxes` / `segments` / `text`）原样保留——小模型读 `brief`、追问细节时再取原文。翻译器有开关（工作台「设置 → 外观」，或 `translator.json`），换大模型时可以关。

**为什么需要它**（0.8B 小模型上的两个试验）：

- **眼睛（YOLO → 0.8B）**：原始 JSON 里 `cls:0` 被读成「五只猫」；加上类别说明才数对人数；**中文 `brief`** 才把人数、位置、置信度 0.945 全答对。
- **耳朵（STT + 时间轴 → 0.8B）**：原始 JSON 读不动；`brief` 能拿到句数、分句和可信度/信噪比，**精确秒数读不出来**；自由复述还会改内容（5 只改成 1 只）。

结论：**原文负责准确，小模型负责翻译层。**

> 翻译层在 [zhumo-core](https://gitee.com/petal-by-petal/zhumo-core) 的 `core/sense-bus.mjs` 里；本插件只把 DSH 的会话事件写进同一条总线。

## 装

```powershell
# 在 DSH 里
plugin_manager install_bundle <这个目录>
```

或 **Plugins → Add plugin** 选这个目录。

## 配

`cordis.patch.yml`：

```yaml
- insert:
    - id: zhumo-sense
      name: 'dsh-zhumo-sense'
      config:
        dir: './logs/sense'   # 改成你的总线目录
```

`dir` 不配就退到 `process.cwd()/logs/sense`——常驻服务里 cwd 不可靠，**建议写绝对路径**。

## 写什么

| DSH 事件 | 总线事件 | 说明 |
|---|---|---|
| `tool/result` 且 `isError` | `hand/error` | 工具报错/被拒；`denied` 标记审批拒绝，优先级 2 |
| `compaction/*` | `touch/state` | 上下文被折叠一次 |
| `permission/preset`、`approval/policy`、`sandbox/mode` | `touch/state` | 权限档位变化 |

成功的工具返回一律不写。

## 事件格式

```json
{
  "event_id": "3857d8213ccd",
  "sense": "hand",
  "kind": "error",
  "timestamp": "2026-12-08T06:45:31.278Z",
  "payload": { "tool": "shell", "denied": false, "text": "..." },
  "tags": ["dsh", "tool"],
  "priority": 1,
  "source": "dsh"
}
```

- `sense`：`eye` / `ear` / `hand` / `mouth` / `touch`
- `kind`：`data` / `progress` / `alert` / `error` / `state`
- 眼/耳事件可能带 `payload.brief`（翻译层生成的一句话；原文照留）

schema 故意做得简单——别的插件、脚本、看板都能读同一份文件。

## 跟上下文管理插件联动

DSH 的上下文管理插件（自动换章、静默切换那一类）在压缩、换章时会发出 `compaction/*` 事件。
本插件订阅的是**同一个** `session/event`，所以：

- 上下文管理一压缩 → 感知中枢记一条 `touch/state`
- 换章被触发 → 同样落一条

**不用改任何代码，两个插件各自独立，靠会话事件天然联动。**
感知中枢因此看得见「上下文什么时候被折叠过」——排查「它怎么突然忘了前面」时很有用。

> 上下文管理插件不随本包发布；本包只含感知中枢。两者可以单独装，也可以一起装。

## 跟决策核心联动（配套，不随本插件发布）

感知中枢只负责把事件落进总线；决策核心在另一层读这条总线，**只出建议、不执行**。

- **因果算法**（因果规律事件算法）：规则世界模型，做事件推演、前置条件、阻断原因、反事实和 Sentinel 预演；不是统计模型，也不是运行时大模型。
- **决策核心**：读场景、状态、规则，产出候选动作能不能做、为什么、推荐哪个；`decision-bus` 从总线只读消费，当前只接了灯态 `011 / 100 / 101 / 010`。
- 完整用法、输出示例和边界：[docs/decision-core.md](docs/decision-core.md)。

边界没变：**看见 ≠ 能控制；决策只给建议，调度和执行另走权限闸。**

## 边界

- 只写不读、不改会话、不发网络
- 只写浅层字段（文本截 300 字），不把整段对话写进总线
- 文件超 8MB 当天停写，不会把磁盘写爆
