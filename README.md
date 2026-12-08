# dsh-zhumo-sense

<img src="docs/preview.png" alt="dsh-zhumo-sense" width="100%">

DSH 的**感知中枢**：把会话里值得感知的事件写成统一 JSONL 事件，追加到一条本地总线。

## 为什么

DSH 的会话事件——工具报错、上下文压缩、权限档位变化——平时只活在会话里，风一吹就没了。
这个插件只做一件事：订阅 `session/event`，把值得留痕的几类写成事件，追加到 `<dir>/<本地日期>.jsonl`。

它不读总线、不改会话、不发网络。文件超过 8MB 当天停写。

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

schema 故意做得简单——别的插件、脚本、看板都能读同一份文件。

## 跟上下文管理插件联动

DSH 的上下文管理插件（自动换章、静默切换那一类）在压缩、换章时会发出 `compaction/*` 事件。
本插件订阅的是**同一个** `session/event`，所以：

- 上下文管理一压缩 → 感知中枢记一条 `touch/state`
- 换章被触发 → 同样落一条

**不用改任何代码，两个插件各自独立，靠会话事件天然联动。**
感知中枢因此看得见「上下文什么时候被折叠过」——排查「它怎么突然忘了前面」时很有用。

> 上下文管理插件不随本包发布；本包只含感知中枢。两者可以单独装，也可以一起装。

## 边界

- 只写不读、不改会话、不发网络
- 只写浅层字段（文本截 300 字），不把整段对话写进总线
- 文件超 8MB 当天停写，不会把磁盘写爆
