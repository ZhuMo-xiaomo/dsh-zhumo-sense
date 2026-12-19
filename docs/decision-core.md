# 感知中枢 → 决策核心

> **范围说明**：本页是配套说明，**决策核心、因果算法和它的工具都不随 `dsh-zhumo-sense` 这个插件包发布**。本插件只把 DSH 会话事件写进感知总线；下面这些是总线另一侧怎么用。

## 一条线

```
五感 / DSH 事件
      ↓
 感知总线（logs/sense/*.jsonl）
      ↓  只读
 决策核心（先做因果推演，再检查候选动作）
      ↓
 建议 / 推荐（不执行）
      ↓
 执行另走独立调度与权限闸
```

- 感知中枢只回答：看到了什么、状态怎么变、要不要记录。
- 决策核心只回答：接下来可能发生什么、某个动作能不能做、为什么、推荐哪个。
- **决策核心不执行动作**；看到 ≠ 能控制，建议 ≠ 执行。

## 因果算法（因果规律事件算法）

因果算法是一个轻量的**规则世界模型**，不是统计模型，也不是运行时大模型：

- 场景里有实体、初始状态和规则；
- 规则可带 `requires`（前置条件）、`effects`（效果）、`blocked`（被哪条条件挡住、缺什么）；
- `simulate` 做前向推演，`explain` 沿因果链往上追，`counterfactual` 改一个条件重跑；
- `sentinel` 用前向模拟做 ALLOW / BLOCK 预演：缺哪条前置条件会指名。

当前运行时走**确定性规则推演**。此前的小模型实验是研究支线，不随包发布。边界：事件推演只作参考，真实结果以实际发生为准。

真实输出（`glass-cup` 场景）：

```
[描述 descriptive] 物体数=3；杯子材质=glass；杯子最终状态=shattered
[解释 explanatory] 原因链：杯子离桌下落 → 杯口撞地 → 玻璃碎裂
[预测 predictive] 接下来：impact → shatter
[反事实 counterfactual] 换塑料：fall → impact → bounce；去掉杯子：无事件
```

Sentinel 预演（大雁翅膀受伤时禁止起飞）：

```
$ node tools\causal\sentinel.mjs --scenario goose-takeoff --action liftoff --set goose.wings=injured
[BLOCK] goose-takeoff → 目标 liftoff
  预测：run
  原因：
   - 规则 run-to-flap 的前置条件不满足：goose.wings="ok"（实际 "injured"）
```

## 借鉴与出处

只借方法/问题类型，不搬别人的数据；外部资料只在研究阶段用，不随包发布。

- **CLEVRER**（MIT CSAIL）：四类问题——描述 / 解释 / 预测 / 反事实，作为 `causal-core` 的问题组织方式；研究时只用了 20 题小样本，数据许可使用前需核对。[项目页](http://clevrer.csail.mit.edu/)
- **ProRAC**（[arXiv:2511.15069](https://arxiv.org/abs/2511.15069)）：动作的前置条件 / 效果 / 可执行性检查，直接影响了 v2 的 `requires`、`effects`、`blocked`。
- **AGEL-Comp**（[arXiv:2604.26522](https://arxiv.org/abs/2604.26522)）：极简对比（同一动作成功/失败，状态只差一条）影响了 v3 的 pair-level 评测。
- **Neuro-Agentic Control / Sentinel**（[arXiv:2607.09076](https://arxiv.org/abs/2607.09076)）：动作执行前先做前向模拟门——我们叫它 Sentinel；规则、场景和实现是自己的。
- **PhysicalConceptReasoner**（[代码](https://github.com/George-Dong/PhysicalConceptReasoner)）：早期参考过它「可见/隐藏属性 → 图 → 程序执行」的架构；当前 `causal-core` 没接入它，也没复制代码。
- **DoWhy**（[GitHub](https://github.com/py-why/dowhy)，MIT）和 **causal-learn**（[GitHub](https://github.com/py-why/causal-learn)，MIT）：只装进研究环境做核验/冒烟，不是运行时依赖。

**边界**：这些是方法来源和研究参考；当前公开的因果层是我们自己的**事件规则世界模型**，不是这些项目的复刻，也不是统计因果推断库。

## 决策核心怎么用

入口是 `decision-core.mjs` 的 `decide()` 或命令行。输入：

- `scenario`：实体、状态、规则；
- `observations`：当前观察（可选）；
- `actions`：候选动作（可选；不传就由场景规则自动生成）；
- `forbid`：禁止推出的事件（可选）；
- `goal`：想达到的事件（可选）。

输出包括：

- 当前状态的下一步推演与阻断；
- 每个候选动作：`possible`、`blocked`、`reasons`、`effects`；
- `recommended`：目标内第一个能做的动作。

示例（灯亮、人还在睡）：

```powershell
node tools\decision-core.mjs --scenario wake-decision --goal awake
```

```
决策：wake-decision
接下来可能：（无）
  [能做] wake wake → awake
  [不能做] speak speak
      - me.awake=true（实际 false）
  [不能做] sleep sleep
      - light.state="off"（实际 "on"）
推荐：wake
```

### 接感知总线：decision-bus

`decision-bus` 是决策核心的只读宿主：从 `logs/sense/YYYY-MM-DD.jsonl` 跟读事件，把触发事件交给决策核心。

```powershell
node tools\decision-bus.mjs --once          # 处理新事件，然后退出
node tools\decision-bus.mjs --watch         # 常驻轮询
node tools\decision-bus.mjs --replay --dry  # 重放历史，只看不写
```

当前版本：

- 只认 `sense=eye, kind=state, payload.type=light-pattern`；
- 只对 `patternAction != "none"` 的灯态触发决策：`011`（wake）、`100`（remind-100）、`101`（remind-101）、`010`（remind-010）；
- `111 / 000 / 001 / 110` 只更新状态；
- 默认首次运行只建立基线，不追旧账；要历史用 `--replay`；
- 只写 `logs/decision/` 下的决策日志、`latest.json`、`state.json`；
- **不执行**：不 followup、不发 control、不调模型、不改插件。

注意：`me.awake` 目前仍取场景初始值，还没接真实唤醒回写；其它感官（耳/手/嘴/触觉）也还没有各自的场景映射。这些是下一步，不是当前已具备的能力。

## 边界

- 决策核心只给建议，不做执行；
- 执行必须另走调度、权限和硬停止；
- 实时打断、急停、耳朵的快速回路不绕去决策核心；
- 不接模型推理、不做多步规划、不做概率预测；
- P7 那层的跨节点决策不属于这里。
