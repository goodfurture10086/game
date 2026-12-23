# 副本二 · 福仁商场：鬼雾 —— 设计文档（v3）

> 个人自娱同人游戏。俯视角实时动作生存。当前可玩：案件「福仁商场 · 鬼雾」（C 级）。
> 技术：纯 HTML/CSS/JS（Canvas 2D + WebAudio），零依赖。

---

## 1. 为什么做这个副本（回应上一版的反馈）

上一版（福仁商场 · 无头鬼影）里，“触犯了鬼的杀人规律 → 被它袭击”这件事不够显性：它只是“绕到你背后”，玩家常常不知道自己是违反了哪条规则才挨打。  
这个副本把**规则本身做成了核心玩法**：

- 鬼的杀人规律 = **一条可观察、可验证、可主动规避的“触发条件”**：**在它听得到的地方出声**。
- 触发条件 **必须由玩家的操作直接造成**（走=140、跑=330、翻东西=200 的噪声半径），不是随机、不是走过来碰你。
- 触发后的反馈是**三层**的：音效（`heard`）＋ 红框规则提示（`袭击规则触发：它听见了声音——循声而来`）＋ HUD 噪音条变红（`！被它听见了`），接着 objective 会告诉你该干什么（`快站住——别动、别出声`）。
- 规避方式也是一个动作：**松开所有键**。它找不到你（嗅探 2.8 秒后离开）；但它在旁边时雾会侵蚀你——所以不是“站着就无敌”，而是“站住→挨一点雾蚀→它走→再动”的节奏。

## 2. 原著依据

- 鬼雾（原著厉鬼列表第 7 条）：**“鬼雾中的鬼会根据这浓雾内的动静来锁定目标，如果有人在鬼雾之中乱跑的话很快就会被鬼找到，然后杀死，活下去的方法是站在原地不动”**；而且 **“一旦那只鬼靠近之后，周围的鬼雾就会变成一种可怕的诅咒，每一次呼吸、每一多待一秒身体都会遭受鬼雾的侵蚀”**。 → 本作的「听声定位」+「站住不动是活路」+「它在旁边时雾的诅咒」全部照这条写。
- 红鬼烛（原著，王小明实验品）：“点燃烛火可以一定范围抵住所有鬼靠近”。本轮又加了**两段燃烧**：附近没鬼时烧得慢、鬼靠近/扑人时猛烈燃烧（火焰变大变白、火星增多、烛身肉眼可见地掉得快）。
- 只有鬼能对抗鬼：棺材钉要睁鬼眼才扎得中；黄金盒只在“被鬼力按住”（棺材钉 / 鬼域·凝缩）时扣得上。
- 鬼眼层数（窥视 / 张开鬼域 / 凝缩增恐 / 六层时间暂停…）沿用副本一的四档映射。

## 3. 噪声模型（`engine.js` + `game.js`）

| 状态 | 半径 px | 来源 |
| --- | --- | --- |
| 站住不动 | 0 | 没有移动键、没有 `noiseBurstT` |
| 走（WASD） | 140 | `NOISE_WALK` |
| 跑（Shift 按住） | 330 | `NOISE_RUN`，玩家速度 152→252 px/s |
| 翻东西 | 200（0.35 秒 burst） | E 拾取 / note 阅读 / 用道具 / F 手电开关（`state.noiseBurstT`） |

- 判定：`noisy && dist(玩家, 鬼) <= noiseR * hearMul`（`hearMul = 1 + 0.12*escal`）→ 听见：记录 `lx,ly = 玩家当前位置`，若不在 chase/attack 则进入 `chase`。
- 举例子：走路在 140px 内会被听见；狂奔在 330px 内就被听见；离 300px 走路是安全的。
- HUD `#noise-ind`：○ 静 / ● 轻（走）/ ● 响（跑）/ ● 细响（翻东西）/ **！被它听见了**（红色）。

## 4. 鬼雾 AI 状态机（`fogStep`）

```
[wander] 52px/s，在 12 个巡查点之间慢慢飘（9 秒 / 到点就换），BFS + 直线混合寻路
   │ 听见声音（noisy && d ≤ noiseR*hearMul，且没被鬼域压制）
   ▼
[chase] 236px/s ×(1+0.12*escal) ×(二档域内 0.45) ×(烛火 0.4) → 冲向最后一次声音的位置
   ├─ 贴上还在出声的人（d<46 且 noisy）→ [attack]（windT 0.32）
   ├─ 冲到声音点：若人还在出声且 d<110 → [attack]；否则 → [search]
[wander] 期间只要听见新声音也会直接进 [chase]（目标更新为最新位置）
   
[attack] 起手 0.32s（时间倍率 ×鬼眼 ts）
   ├─ 你停下（!noisy）→ [search]（“你站住不动、不出声——它的雾顿了一下，找不到你了。”）
   ├─ 烛火 / 二档鬼域 → 取消（烛火：stagger 1.1s 后退 170px/s，ward 音效+金闪+提示）
   └─ 起手完成且 noisy && d<78 → hitPlayer：侵蚀 +34（若 ≥100 → devoured）、击退 56px、白/红闪、震屏
   
[search] 2.8 秒：原地嗅探（画波纹），期间：
   ├─ 又出声且在噪声半径内 → 回 [chase]
   └─ 计时结束 → [wander]（calm 0.8s）
   
[pinned] 棺材钉 8 秒（AI 的困境在别处）；到期 → [wander]
[trapped] 三档鬼域凝缩且 d≤104 → 钉死不动
[stagger] 被烛火燎退 / 被鬼域逼退：后退 170px/s
```

**雾的诅咒**（每帧，`tick` 末尾）：非 pinned/trapped 且 `dist < 175` → `erosion += (2.0 + 2.6*(1 - d/175)) * (1 + 0.15*escal) * dt`。它在旁边嗅探那 2.8 秒，正是这个在扣你；它飘走就停。第一次触发时弹提示“雾贴上来了……”。

**寻路**：`steerTo()` — 直线畅通（`clearLine(..., r=11)`）就直走；否则 `bfsNext()` 用 64×36 格做 BFS，取朝目标的下一格中心（每 0.25 秒重算）。所以它能隔着织布机绕过来。

## 5. 数值表（`engine.js` 顶部）

| 项 | 值 |
| --- | --- |
| 初始侵蚀 / 上限 | 12 → 100（厉鬼复苏） |
| 闭眼回落 | −0.9/秒，下限 5 |
| 鬼眼四档 | 0 / +3.6 / +6.0 / +9.5 每秒；二档 1.1s、三档 2.4s 升档；世界 ts 1 / 0.62 / 0.45 / 0.30 |
| 鬼域半径 | 二档 175（压制：慢×0.45、扑不动、听不到）；三档 104（trapped） |
| 噪声 | 走 140 / 跑 330 / 翻东西 200（0.35s） |
| 鬼速 | wander 52 / chase 236（×(1+0.12·escal)）；嗅探 2.8s |
| 鬼眼听距加成 | hearMul = 1 + 0.12·escal |
| 雾诅咒 | 175px 内：2.0 ~ 4.6/秒（×(1+0.15·escal)） |
| 被抓 | +34 侵蚀（击退 56px）；≥100 → devoured |
| 棺材钉 | 需鬼眼≥1档，d≤76；8 秒；nailFx 0.55s |
| 黄金盒 | pinned d≤74 或 trapped d≤104；评级：侵蚀≤45 S、≤70 A、其余 B |
| 红鬼烛 | 半径 128；燃料 1.0：慢燃 0.022/秒（~45s）、鬼近(<300px) 0.10/秒（~10s）、贴脸/扑人(<140px 或 attack) 0.18/秒（~5.5s）；烧到头自动熄灭；点火 0.3s burst；护身：圈内它进不来/扑不到、它扑时点燃直接 stagger 1.1s |
| 雾变浓 | 50 / 100 / 160 秒：更暗、手电更短（228→212→196）、更冷、它更快、诅咒更狠 |
| 撕开鬼域 | 门口按住鬼眼+E 3.0 秒，侵蚀 +22 → escape（C） |

## 6. 文件 / 测试

```
v3/js/world.js   新地图（64×36）：办公室 / 仓库 / 配电房 / 5 台织布机 / 柱子 / 木箱 / 12 个巡查点
v3/js/engine.js  fogStep + bfsNext + steerTo + candleRate + 各道具/结局
v3/js/game.js    雾幕与漂流雾团（drawFog）、短手电锥、噪音计算、鬼雾造型（drawGhostShape 重画）、嗅探波纹、追逐雾尾
v3/js/audio.js   + 'heard'（低沉的“它听见了”），沿用 ignite/ward/stab/eye_* 等
v3/tools/smoke.mjs   78 项断言：
   - 站着不动听不到（但雾在侵蚀）
   - 走路 140：300px 听不到 / 100px 听到；奔跑 330：300px 也听到
   - 被听见后一直出声 → +34 被抓；立刻站住 → 它扑空、嗅探、2.8s 后飘走、没有 +34
   - 起手时站住 → 起手取消
   - 雾诅咒：近比远快、数值吻合；被钉住时没有诅咒
   - 鬼烛：慢燃 / 鬼近猛烧 / 贴脸 0.18 / 钉住回慢燃 / 烧到头熄灭 / 护身打断起手
   - 只有鬼能对抗鬼：没鬼眼扎不中；钉住→黄金盒（by nail）；二档域内扑不动；三档 trapped→黄金盒（by domain）
   - 隔着织布机也能绕过来（BFS 寻路）
   - 雾变浓、撕鬼域逃生、人皮纸/规则/结局文本
```

## 7. 后续

- 把副本一（福仁商场）与副本二（福仁商场）合成一个“出勤选择/总部委托列表”，加两级案件：**第七中学 · 鬼敲门**（A 级：鬼域封校，鬼奴印、敲门声规则）、**鬼湖/幽灵船**（多鬼共存：两条复苏 + 灵异死机）。
- 雾的“脚印/痕迹”：它经过的地方留一圈更浓的雾，给玩家读它位置的线索（现在靠声音与 `heard` 音效判断方向）。
- 让噪音更丰富：踩到碎玻璃/铁皮的道具、可扔的易拉罐（制造假声源把它引开）——原著里“用动物或别的东西引诱厉鬼”同理。
- 触屏：虚拟摇杆 + “站住”松开；摇杆推满 = 跑（响）。

## 8. 已知取舍

- 单副本、单鬼；没有做“案件选择”菜单（v2 / v3 各自独立入口）。
- 幽灵的迷雾视觉在低端机上用 10 个径向渐变 + 噪声层，够用但没做真正的体积雾。
- 同人、自娱；不公开发布、不商用、不搬运原著原文。

---

## 附：第三轮更新（鬼烛 60 秒 + 鬼域·鬼打墙 + 夜色漆黑）

- **红鬼烛**：`CANDLE_SECONDS = 60`（没鬼时 60 秒一支）；`candleRate` 按鬼的强度：`strength = 1 + 0.25×escal`，起手/贴脸 `BASE×(1+7.5×strength)`，靠近 `BASE×(1+5.5×clamp01((320−d)/320)×strength)`。
- **夜色漆黑**：去掉“贴身微光”，`drawLighting` 改成不透明黑底 + 抠洞；没手电/手电失灵 → 全黑。
- **鬼域·鬼打墙**：`inGhostDomain`（鬼雾版）= `attack` 或（`chase`/`search` 且 d ≤ 300）且非 pinned/trapped/stagger；进入/退出时给 rule+toast；`blind` = disorient && 无眼 && 无烛 → 全黑（连雾也不画、手电不亮）；`warped` 同样条件 → 移动输入不改变坐标（仍出声/仍有脚步），睁眼或点烛即恢复移动；objective 栏与噪音条同步提示。规则文本新增「鬼域 · 鬼打墙」。
- **测试**：`smoke.mjs` 90 项（新增鬼烛 60 秒基准、200px≈3.06 倍、贴脸≈8.5 倍、escal、钉住回慢燃；鬼打墙 进入/退出/提示）。

---

## 本轮（v3）：隐藏规则 + 探测 / NPC / 档案 + 火焰 VFX

（以上“红框规则提示 / objective 教你站住 / 人皮纸 6 句含假话 / 火圈”等描述已被本轮取代，以本节为准。）

### 1. 隐藏规则 → 调查
- **删除 `RULES` 导出**（`E.RULES === undefined`）；`GHOSTS = { wu: { name:'鬼雾', rule1, rule2, breakTxt } }`、`DISC_ORDER = ['name','rule1','rule2','breakTxt']`、`DISC_LABEL`、`PROBE_T = { 0.8 / 1.8 / 2.8 / 4.0 }`、`state.discover`、`countDiscover(state)`。
- **探测**：`tick` 中 `eyeLevel>=1` 且距鬼 ≤260px 累加 `state.probeT` 依次解锁（`ui.discover(slot)`）；离开/松眼每秒回退 0.4。
- **笔记 → 发现**：`NOTE_DISC = { n1:'rule1', n2:'rule2', n3:'breakTxt' }`，读笔记顺带入档。
- **NPC**：`NPCS = { zhou: { name:'老周 · 值夜班的工人', slot:'rule2', lines, done } }`；`world.js` 办公室加 `npc_zhou`（190,258，`use:'talk:zhou'`）；`interact` 新增 `talk:` 分支（对话中给出 `GHOSTS.wu[slot]`）。名字只能靠探测。
- **去说明化**：引擎里删掉所有 `ui.rule(...)` 调用与解释性 toast（听见/扑来/烛火/鬼域/雾诅咒/人皮纸提示/鬼眼提示/道具用法等），只留中性短句；`game.js` `ui.rule` 为 no-op，新增 `ui.discover`。HUD 噪音指示改为中性 静/细/轻/响（不再写“被它听见了/跑/翻东西”）；鬼眼只显示档位；出口提示简化。
- **UI**：`index.html` 去掉 `#hints`、`#rule-tip`、`#objective`、`#stage-txt` 与次行说明；`openArchive` 改为调查档案（未探明 ？？？ + 现场笔记 + 人皮纸，删掉“操作”段）；标题/人皮纸去剧透（人皮纸 5 句隐晦短句）；结局 `hint` 不再显示，奖励文本走 `info.reward || def.reward`。
- **渲染**：`drawEntity` 新增 `npc` 人形（发抖）。

### 2. 火焰 VFX（与 v2 同一套）
- `drawCandleWard` → `drawCandleFire(px, py)`：光晕 + 上舔火舌 + 火星 + 贴鬼炸火星 + 点燃炸开；`drawPlayer` 红烛改水滴火苗；`drawLighting` 烛光洞仍随 `hot` 变化。
- `candleRate` 近距离加速改为 360px 内开始：`CANDLE_BASE * (1 + 7 * clamp01((360-d)/300) * strength)`。

### 3. 测试
- `v3/tools/smoke.mjs` 103 项：旧断言中依赖被删提示/规则的部分改为反向断言；新增规则不再公开、档案 4 格、探测阈值序列、不睁眼/离远探不到、离开衰减、问老周得 rule2 + 弹对话、翻 n1 得 rule1、名字只能探测。

---

## 本轮（v3）：程序生成车间 + 随机幸存者 + 火焰收成“一簇” + 死因隐藏

### 1. 程序生成地图（`world.js` 重写）
- 与 v2 同一套 BSP + 近道 + `connectAll` 连通性修复；主题换成工厂：`loom`（细纱/织布车间，`fillMachines` 织布机 130~150×46，两排）、`warehouse`（货架+木箱）、`office`（办公桌）、`power`（配电柜 `scatterCabinets` 44×52~76）、`locker`（木箱）、`hall`（主通道：柱子 + 货架）；出生房间为 `hall`（南门）。
- 产出 `{ T,W,H,seed,grid,ents,solids,rooms,SPAWN,EXIT,PATROL }`；`PATROL` 12 个随机巡查点（互相 ≥170px，落在地板且不压家具）。
- `game.js`：`startRun` 每次重建世界并重绑 `grid/solids/patrol/ctxObj.patrol/exitEnt`；新增 `drawRoomNames`；`__mrSeed` 可固定布局；debug 暴露 `rooms/seed`。

### 2. 随机幸存者
- `NPC_POOL` 8 人（zhou/baoan/kuguan/diangong/baojie/tiaodu/xuetu/siji）；`makeNpcPlan()` 随机 3 人 + 打乱 `rule1/rule2/breakTxt`；`newState(npcPlan)`；`interact('talk:') ` 按 plan 的 slot 入档（对话用 `npc.intro/done`）。

### 3. 火焰 VFX
- `drawCandleFire` 与 v2 相同：去掉一圈火舌/贴鬼炸火星/点燃火团，只留 5 团暖色光晕 + 少量火星；手边烛的水滴火苗保留。

### 4. 死因隐藏
- `ENDINGS`：devoured = 「你没来得及看清」、revive = 「眼里的东西醒了」、capture/escape 通用化；`hint` 全部置空（不再展示）。

### 5. 测试（v3 `smoke.mjs` 110 项）
- `W.build({ seed: 20261012, npcPlan: seedPlan })`；`makeCtx` 空场地（`blocked:()=>false, los:()=>true`）；出口测试用 `exitX`。
- 新增：seed 不同布局不同、每张图 3 道具/3 笔记/3 幸存者/出口/巡查点、幸存者 3/8 池随机、组合随机、问 3 个幸存者各入一句、翻 n1 入 rule1、名字只能探测。

---

## 本轮（v3）：提示压到 2~3 个字 + 幸存者 5/12

- `GHOSTS.wu`：rule1 `听声音`、rule2 `别出声`、breakTxt `鬼眼钉`；`NOTES` 改成「听声。」「别动。」「鬼眼。」的半页残纸；`SKIN` 改成「听声。」「别动。」「雾吃人。」。
- `NPC_COUNT=5`、`NPC_POOL` 12 人（+小何·质检员 / 胖婶·食堂厨工 / 小袁·机修学徒 / 老崔·门卫）；前 3 个各拿一个槽，后 2 个 `slot:null`（对话只弹 intro+done，不入档）。
- 测试：113 项（5 个幸存者/12 人池/3 知 2 不知/2~3 字断言/5 个 NPC 的图）。

---

## 本轮（v3）：NPC 口述 + 片段化词条

- `GHOSTS.wu = { name:'鬼雾', rule1:'有动静', rule2:'没吭声', breakTxt:'鬼眼', tell:{...} }`：rule 字段是档案片段，`tell` 是幸存者原话（老周跑出去看 → 白斑；躲布堆里一声没吭的三人活下来；配电柜底下的金盒子）。
- `NPC_POOL` 12 人台词重写（去掉“他比划着：”这类模板接话）；`NOTES` 三条改成残页（布堆里没吭声 / 见了雾再点的红烛 / 配电柜底下的盒子）；`SKIN` 改为「它比你记得久。」「进来的人，都一样。」「雾吃人。」。
- `interact('talk:')` 用 `gh.tell[slot]`；`openArchive` 片段带「」。
- 测试：113 项全过。

---

## 本轮（v3）：同样的“驭鬼者出勤”流程

- `engine.BRIEF`（总部来电 5 句，福仁商场版）、`newState.items` 起步 1/1/1、世界不再生成 `item`；`game.startRun` 开场弹「总部 · 来电」、`Tab` 档案顶端加“总部 · 来电”、标题 blurb 重写。
- `makeNpcPlan`：`{list(4 活人：3 知 1 不知), byWho, dead(3 尸体)}`；`world.js` 加 `corpse`（`look:`）；`interact` 加 `look:`；`game` 加 prompt / `drawEntity 'corpse'`。
- 测试：118 项（道具自带 / 无 pick / 3 笔记 + 4 活人 + 3 尸体 / 7 人不重复 / BRIEF / 看尸体一句）。

---

## 本轮（v3）：撤销鬼雾，合并为“福仁商场”版同一套玩法

- 删掉旧 `engine.js / game.js / audio.js / sprites.js / tools/smoke.mjs`，换成 v2 的同一套（`SITE/CASE_NAME` 改成福仁商场）；
- `world.js`：加 13~18 具人台（≥6 具无头）供无头鬼影藏身，返回 `mannequins`；
- `index.html`：去掉噪音条，标题/脚注/操作提示改成白天黑夜 + 鬼不一定人样版本；
- 测试：186 项全过（和 v2 同一套用例跑在 v3 的地图上）。

---

## 本轮（v3）：同步 v2 的鬼域 / 事件等级 / 人会动 / 装饰

- `engine.js / game.js / audio.js / sprites.js / tools/smoke.mjs` 再次与 v2 同步（只把 SITE/CASE_NAME 改成福仁商场）；`v3/index.html` 加 `#select` 选择界面（已含 CSS）；`v3/js/world.js` 加 22~34 个 decor。
- 测试：203 项全过。

---

## 本轮（v3）：同步 v2（难度＝鬼的强度 + 根 + 探索限制）

- `engine.js / game.js / audio.js / sprites.js / tools/smoke.mjs` 与 v2 同步（只保留 SITE/CASE_NAME 的纺织厂替换）；`world.js` 加 `root` 实体（在 planList 之后生成，name/use 取 `plan.root`）。
- 测试：221 项全过。

---

## 本轮（v3）：同步 v2（存档 / 奖励 / 任务类型 / 界面美术）

- `engine.js / game.js / audio.js / sprites.js / tools/smoke.mjs` 与 v2 同步（只保留 SITE/CASE_NAME 的福仁商场替换）；`index.html`（已含 slot-4 / p-strip）与 `style.css` 同步追加。
- 测试：241 项全过。

---

## 本轮（v3）：同步 v2（画面修复 / 主菜单·任务板·档案·简报 / 四档鬼眼 / 残物）

- 复制 v2 的 engine/game/audio/sprites/smoke（SITE/CASE_NAME 替换福仁商场）；v3 index.html 加 #mainmenu/#tasks/#profilepage/#briefing；style.css 追加同一套样式；world.js 加 ghostling / relic 实体。
- 测试：254 项全过。

---

## 本轮（v3）：同步 v2（任务列表入口 + 关掉浮尘）

- engine/game/audio/sprites/smoke 与 v2 同步（SITE/CASE_NAME 替换福仁商场）；index.html `#mainmenu` 文案与 v2 同版（福仁商场）；style.css 追加同一套任务列表样式。
- 测试：260 项全过。

---

## 本轮（v3）：同步 v2（死机/红烛/里世界/新道具）

- engine/game/audio/sprites/smoke 与 v2 同步（福仁商场替换）；v3 index.html 加 slot-5/6/7；style.css 加新图标样式。
- 测试：275 项全过。


---

## 本轮（v3）：同步 v2（鬼穿墙 / 2 分钟鬼烛 / 鬼眼 5~8 层 / 功勋换死机 / 地形与 NPC）

- engine / game / audio / sprites / smoke 与 v2 同步（福仁商场替换 SITE/CASE_NAME）。
- `v3/js/world.js`：加 `themeMap`、`doors` 返回；按主题补 `locker / vending / rack` 陈设；装饰扩到 15 种（数量 30~42）。
- 测试：305 项全过。


---

## 本轮（v3）：同步 v2（手感 / 5~8 层控制时间 / 回溯 / 新道具 / 多种关押 / 高难 / 副本）

- engine / game / audio / sprites / smoke 与 v2 同步（福仁商场替换 SITE/CASE_NAME）；index.html 加 3 个新道具格 + `MR_SCENE_LOCK = "mill"`；style.css 加新图标。测试 344 项全过。


---

## 本轮（v3 追加）：同步 v2 的描述改写

- engine / smoke 与 v2 同步（v3 锁定福仁商场，因此只用到 mill 的 4 句开场 + 总部交代 + 现场怪事）。测试 347 项全过。


---

## 本轮（v3）：同步 v2（去掉“根/断根” → 看透规矩 + 回收灵异物品）并重建厂区 world.js

- engine / game / sprites / audio / smoke 与 v2 同步（福仁商场 SITE/CASE_NAME）。
- v3/js/world.js 重建为厂区版：THEME_NAMES/THEME_POOL（loom / warehouse / office / power / locker / hall）、fillMachines / fillShelves / scatterCabinets / scatterCrates / scatterPillars / fillDesk、machine / cabinet / locker / vending / rack 陈设、回收物（recover）、笔记、NPC、尸体、人台、15 种装饰、themeMap、doors。
- game.js 加画 `machine`（织布机）与 `cabinet`（配电柜）。测试 352 项全过。


---

## 本轮（v3）：同步 v2（11 种鬼 / 守夜单 / 结算说清 + 图鉴 / 鬼域抗性 / 新副本与咳嗽）

- engine / game / sprites / audio / smoke 与 v2 同步（福仁商场 SITE/CASE_NAME）；style.css 加 .rw-ghost。
- v3 任务锁定福仁商场（MR_SCENE_LOCK='mill'），新副本名（七中 / 黄岗村 / 鬼街）只在 v2 的任务列表出现。
- 测试 389 项全过。


---

## 本轮（v3）：同步 v2 的移植（不可见/显形/鬼入侵 · 红烛 · 尸检 · 柴刀/白鬼烛）

- engine / game / sprites / audio / smoke 与 v2 同步（福仁商场 SITE/CASE_NAME）；index.html + style.css 加 slot-11/12（白鬼烛 / 老旧柴刀）与图标。测试 410 项全过。


---

## 本轮（v3）：同步 v2 的 C2 美术/UI

- game.js / style.css 与 v2 同步（福仁商场 SITE/CASE_NAME 不变）；测试 410 项全过。


---

## 本轮（v3）：同步模板分支

- v3/js/world.js 补 mall / hospital 模板分支与走廊主题；engine.js 加 SCENES[*].id；smoke 2.33 同步。测试 417 项全过。


---

## 本轮（v3 续）：同步全部模板 + 三帧走路/手持物 + 空间音效

- v3 world.js 的 `isTpl` 扩到 11 个现场；v3 家具循环补 v2 主题兜底；sprites/audio/game 与 v2 同步。测试 430 项全过。


---

## 本轮（v3 收尾）：同步 HP / 八音盒 / 鬼瓷 / 门与窗 / 环境异变 / 推演 / 弹幕

- engine / game / world / index.html / style.css / smoke 与 v2 同步；v3 福仁商场模板也有 6 扇门、5 扇窗。测试 446 项全过。

---

## v3.1 稳定修复（2026-12-21）

- 删除 `prepareRun()` 中误贴的飘字老化代码（未定义 `dt` 导致 NPC 死亡后重开崩溃）；新局显式清空 `flyTexts`。
- 仓库改为非破坏式出勤快照：开局不扣持久库存，结算/局内重开按剩余量写回；修局内 R 或刷新导致道具永久丢失。
- 主菜单不再继承随视口无限放大的字号，修正选中/悬停卡深底深字、内容裁切、HUD 穿透和键盘选卡不滚动；HUD 道具按显式物品槽映射点击，修正替死娃娃造成的序号错位。
- 任务卡面与实际奖励统一走 `rewardFor(diff, id, info, mission)`：只有本任务目标完成才盖章发奖；办成后归档并补新单，已结案不再可重复领奖。
- 首次出勤显示一次纯操作提示（不剧透鬼的规律）；出生点逃生提示明确写“放弃本单”；环境异变 `mut` 从任务卡透传到实际状态。
- 八音盒保护统一走 `guardErosionDeath`；每次开新曲重置 `rewound`；修正鬼画睁眼背对仍被冻结、追杀中鬼烛一次燎退双扣燃料；守夜成功使用独立标题与正文。
- 回归：`tools/smoke.mjs` 461 项全过；新增 `tools/e2e.mjs`（隔离无头 Chrome，真实键鼠）17 项全过，覆盖首单引导 / HUD 点击 / NPC死亡后重开 / 仓库守恒 / 守夜结算 / 归档补单 / 房间名牌。
- 当时尚未处理：叙事残留、房间名主题错配、回溯快照边界、夜间亮度、真实碰撞地图测试等（其中房间名与夜间亮度已在 v3.2 处理）。

---

## v3.2 美术 / UI / 场景打磨（2026-12-21）

- **修复静态层只覆盖左上角的旧 Bug**：`buildStaticLayer()` 分块绘制时误加 `translate(-ox,-oy)`，每块都叠回左上并互相覆盖，整张地图的大多数地砖/墙/招牌实际是透明黑底。现在按世界坐标分块覆盖整张 2048×1152 画布，厂区地砖、木地板、墙面、门框、招牌终于完整显示。
- **福仁商场六房美术**：细纱/织布车间改为被机油磨亮的旧木地板 + 安全通道虚线/地面箭头/褪色标语；成品仓库水泥地 + 库位 A-01/A-02 粉笔线；配电房防滑钢板 + 黑黄警示带 + 褪色高压红字；更衣室冷青小方砖；办公室米灰拼花地胶与旧地毯标线。
- **实体重画**：织布机改为铸铁机架 + 黄铜经轴 + 米色坯布织纹/暗红提花条 + 动态梭子 + 呼吸状态灯；木箱加入木板缝、斜撑、铁角与旧标签；货架改为成卷坯布/染布而不是彩色方块；配电柜加入掉漆铁皮、仪表、闪烁红灯、黄底警示牌和垂下的电缆；仓库出口增加泛绿的“安全出口”应急灯。
- **光照与调色**：白天改为薄冷色罩并真正照亮地面；夜晚保留冷色月光底光、暖色顶灯池与脚边反射光；手电光锥加宽到约 ±25°、400px，并在光照蒙版上接入顶灯，暖芯让光池有来源；软光调色减轻、浮尘做成 30 个极细暖色粒子。
- **HUD 重做**：左上状态收成带黄铜边线的金属铭牌，侵蚀/血条加刻度与危险色；右上为“福仁商场·白昼班/夜班 + 时间”铭牌；底部快捷栏居中、空道具隐藏，默认只显示红鬼烛/棺材钉/黄金盒三格，持有其它道具才出现；按键做成键帽，手持/燃烧红烛有琥珀高亮；提示条统一为黄铜边框 + 菱形标记。
- **主菜单质感**：档案室暗纹网格、暖冷光斑、红章/纸卡层级加强；选中卡左侧加红铜竖线、悬停提亮阴影；仓库面板不再被旧 ID 规则截断。
- **文字统一**：厂区房间名固定为 细纱车间 / 织布车间 / 成品仓库 / 配电房 / 更衣室 / 办公室，与主题/陈设一致（此前整池乱贴，10000 seeds 没有一次全对）。
- **回归**：`tools/smoke.mjs` **461** 项、`tools/e2e.mjs` **17** 项全过；四档视口主菜单六卡全部内容可见、HUD 不穿透；最终截图见 `review-v3-evidence/after-v32-*.png`。
- **仍需后续**：商场残留 NPC/笔记/人皮纸/结局措辞、回溯快照与停时边界、隔物交互、真实碰撞地图 BFS、死亡复盘与更深层新手引导。

---

## v3.3 鬼眼改为长按 Q 选层轮盘（2026-12-21）

- **开启方式**：长按 `Q`（约 0.26 秒）→ 最终画面上出现围绕角色的选层轮盘；移动鼠标相对角色选择扇区（1 层在正上，顺时针排列），松开 `Q` 确认直接睁开到所选层数；数字键 1~8 也可在轮盘打开时直选。点按 `Q` 立即闭眼。
- **可用层数**：未死机只画 1~3 层；死机（融合第二只鬼 / 300 功勋）后画 1~8 层。回气期间长按 `Q` 不会开轮盘，只提示剩余秒数。
- **固定层数**：选层后 `eyeFixed / eyeFixedLv` 固定层数，不再随时间自动加深；侵蚀仍按所选层数每秒扣（一二三档 3.6 / 6.0 / 9.5，四档起更高；死机融合仍减半）。点按 Q 闭眼后恢复 -0.9/秒回落。
- **控制时间**：直接选 5~8 层时与旧规则同一效果，进入 5 秒控制时间（侵蚀不涨、世界停住、可移动/用道具）。重新确认同一已开的层不会刷新控制时间；换到新的 5~8 层才重新给。
- **回溯改键**：原七/八层按 `Q` 回溯与新的选层键冲突，因此 v3.3 曾暂改 `X`；v3.4 已按你的要求改为 `R`（见下节）。HUD、准星旁提示、首次出勤操作卡、档案说明、README 全部同步。
- **轮盘视觉**：黄铜同心环 + 暗红虹膜瞳孔 + 径向文字；选中扇区燃起赤红辉光并同步到中央瞳孔。打开时游戏世界暂停、底部快捷栏/提示暂时隐藏，避免挡住选项。
- **输入清理**：空格与鼠标右键不再开启/加深鬼眼；短按 Q 在鬼眼已开时闭眼，未开时只提示操作方式。窗口失焦/重开/取消都会关掉轮盘并清理按键状态。
- **引擎接口**：新增 `openEyeAt(state, level, ui)`、`closeEye(state, ui)`；旧的 `setEyeHold` 保留为逐层按住接口供历史规则测试使用，实际游戏不再调用。`tryRewind` 同时清除固定层标记。
- **回归**：`tools/smoke.mjs` **472** 通过 / 0 失败（新增固定层数、消耗、控制时间不刷新、回气、回溯清层等 11 条）；`tools/e2e.mjs` 在 v3.3 收尾时 29 项全过（真实长按 Q、鼠标扇区高亮、松开确认、世界暂停、短按闭眼、空格/右键失效、死机八层轮盘、鼠标选七层、回溯等）。独立视觉脚本另跑 13 项交互检查全过。

---

## v3.4 回溯改回 R + 三层神禁演出（2026-12-21，键位保留；演出已在 v3.5 收敛为旧怀表）

- **键位**：鬼眼处于七/八层时按 `R` 发动回溯（八层优先「大回溯」，已经用过则退回「回溯自身」）。高层的 `R` 不再兼任重开：回溯已用完时再按只提示“用完了，Shift+R 重开”；`Shift+R` 任何时候都能无条件重开本局。低层时普通 `R` 保持原来的重开行为；结算界面 `R` 仍是接下一单。移除 `X` 绑定。
- **五/六/七/八层共用的「时停」演出**（重点强化五层）：`drawTimeStopFx()` 在 `eyeLevel>=5 && ctrlT>0` 时绘制。冷青静滞底光 + 暗角、激活时脚下霜纹/晶刺和三层扩散涟漪、角色周围冰青+旧金双色随身表盘（12 刻度、秒针几乎冻住、进度弧随 5 秒控制时间真实消耗）、顶部「时 停」大标题与倒计时。它只读状态，不改变控制时间与侵蚀结算。
- **七层「回溯自身」专属演出** `drawRewindFx('self')`，持续 2.0 秒：玄紫底色、角色为中心的金色逆走时轮（24 刻度 + 倒转时分秒针 + 双环）、30 条金/绯红时间丝向角色倒抽、早期象牙白光爆与末段暖金收束、画面两侧的时序残影。顶部宋体大字「回溯自身」+ 副题「此身 · 退回睁眼之前」。
- **八层「大回溯」专属演出** `drawRewindFx('big')`，持续 3.0 秒：全屏赤红/旧金染色、覆盖整屏的巨大逆走时轮（60 刻度盘整体倒转、三根指针高速倒转、巨大“60”时之刻度）、54 条粗金/象牙/赤红时间丝从四面八方向中心倒抽、4 层画面重影（时间残像）、倒带胶片式横向裂线、开头红金闪光与末段金色 bloom。中央暗色题字带上是 62px 宋体「大回溯」与副题「福仁商场 · 整层退回六十秒前」。
- **演出期间**：`rewindFx` 自动按真实帧时间推进并到期清理；`hud.fx-cinema` 临时隐藏底部快捷栏、提示、浮字与撕域进度等，只保留左上角鬼眼状态（会显示回气秒数）和右上角时钟；`Shift+R`、进入新局会清掉演出对象与 class，不会遗留黑屏/遮罩。选层轮盘仍画在演出之上，互不冲突。
- **验证**：`tools/smoke.mjs` **472 / 0**；`tools/e2e.mjs` **35 / 0**（新增：R 触发自身回溯、约 2 秒后自动收场并恢复 HUD、用完后 R 不误重开且提示 Shift+R、Shift+R 无条件重开并清场、数字选八层、R 触发大回溯与 18 秒回气、大回溯约 3 秒后清理干净）；另用隔离视觉脚本分别截取时停初/中段、自身回溯早/中/晚段、大回溯早/中/晚/收束段并确认控制结束后无残留。

---

## v3.5 反馈收敛：去掉华丽演出，只留旧怀表与时钟音效（2026-12-21）

- **美术方向回调**：v3.4 的蓝紫/赤红染色、时之丝、巨钟、重影、爆闪、金色 bloom 和题字全部移除——偏离《神秘复苏》偏冷峻、克制的灵异质感。改为同一只**氧化黄铜旧怀表**：煤黑表盘、暗铜双圈、60 格刻度、四枚菱形时标；只做轻微压暗，不染色不发光。
- **五~八层停时**：屏幕正上方只出现一只小型倒计时怀表。中央大字为剩余秒数（一位小数，如 `4.4`），表盘外沿一圈从十二点顺时针缩短的进度环；细秒针几乎冻住，只在整秒轻跳一格。最后 1.5 秒表圈/数字转为低饱和朱砂提示，其余时间保持旧铜与象牙白。原来角色周围冰晶霜纹、扩散涟漪、青色光罩全部删除。
- **七层回溯自身**：同一只旧怀表停留 1.45 秒，时分秒针沿逆时针方向倒拨（秒针约退回两圈多）；只用一点暗角和压暗，无其他特效。
- **八层大回溯**：同一只旧怀表略大（半径 54 vs 46）、停留 2.0 秒，三根指针更快地倒拨（秒针约七圈多），外沿回拨弧更明显、边缘稍偏暗朱砂；不再占满全屏，不再有标题和闪爆。
- **新增合成时钟音效**（`js/audio.js`，WebAudio 实时合成、零外部音频文件）：
  - `clock_start`：进入停时的一声上弦轻响 + 很淡的旧钟余韵。
  - `clock_tick` / `clock_tock`：每跨过一个整秒交替敲一记，一秒一次；`clock_tick_final` 在最后两秒略提高音高与音量；`clock_end` 控制结束的一声轻轻“合盖”。
  - `clock_rewind_self`：回溯自身约 1.3 秒的倒拨擒纵声，滴答由疏到密、音高渐低，夹着弹簧回卷的低鸣。
  - `clock_rewind_big`：大回溯约 1.8 秒的老座钟弹簧声 + 更密集的三十次倒卷擒纵，最后一声较慢落定。
  - `game.js` 的 `updateClockAudio()` 按真实 `ctrlT` 跟踪整秒，重开/回溯/结束不会重复报时或遗留音效。
- **验证**：`tools/smoke.mjs` **472 / 0**；`tools/e2e.mjs` **36 / 0**（新增停时音效日志断言；实际浏览器中拦截 `MR.Audio.play` 观察到 `clock_start → clock_tick → clock_tock → clock_tick → clock_tick_final → clock_tick_final → clock_end`，回溯分别调用 `clock_rewind_self` / `clock_rewind_big`，无运行时报错）。隔离视觉脚本逐张检查：停时表从 4.4 走到 3.0 的进度环、回溯时秒针角度变化、结束无残留。

---

## v4 六点反馈重做：正常开局 / 新鲜副本 / 随机厂区 / 触发物 / 群鬼 / 真正时钟声（2026-12-22）

### 1) 首页推翻重做 + 副本选择 + 刷新 + 奖励可见

- 旧「打开游戏直接铺任务卡」的档案室式主页作废。新 `#mainmenu` 是完整标题主页：大字「神秘复苏」、夜班失联副标、右侧出勤档案（功勋/出勤/鬼眼/图鉴 + 已备物品 chips）、三个按钮「开始 · 副本选择 / 个人物品 / 个人资料」。
- `#cases` 为独立副本选择页：左侧 6 张纸质卷宗卡（等级章、卷宗号、地点、目标、环境标签、群鬼标签、**酬劳行**、机密/群鬼章）；右侧选中详情（等级、目标、厉鬼情报、传闻、环境、事件等级关键值、**完成酬劳逐项列出**、高风险警示）。报酬区已上移到详情上半部，逐张实测 6 宗在 1440×900 均无需滚动即可看到；详情余下内容在面板内滚动，不裁切 CTA。
- `#itemspage` 独立个人物品页：14 件物品说明、库存/默认配发、300 功勋死机兑换；`#profilepage` 个人资料页保留原图鉴/残物/结局/操作内容并加返回按钮。
- 刷新：案件页右上「刷新副本」/ `R` 整批重抽并清空 taskDone；页面显示「已刷新 · 6 宗新卷宗」。旧存档缺 v4 字段时 `ensureTasks` 自动整批迁移；首次空档用 `makeTasks(6)` 平衡下发。
- 键盘/鼠标：主页 Tab 焦点环 + ↑↓/Enter；案件页 Tab/点击/focusin 同步选中、Enter 出发、R 刷新、Esc 回主页；物品页购买后保留 scrollTop 与焦点，并在页面底部黄铜条反馈「功勋不够 / 兑换成功」；profile Tab 不再误关页面。
- 视觉：暖黑旧纸/黄铜/暗红章，全 16:9 舞台用 clamp 字号，1280×720 / 1366×768 / 1440×900 / 1920×1080 四档无横向溢出，6 卡完整放入列表不滚动。

### 2) 难度/奖励与刷新的数据层（engine.js）

- `TASK_VERSION=4`；`TASK_GRADE_BAG=['C','B','B','A','A','S']`，`makeTasks(6)` 洗牌保证每批 1C/2B/2A/1S（单张 `makeTask` 仍随机；`makeTasks(1)` 走随机单张）。
- 新字段：`v`、`ghosts[]`（与主鬼 kind 一致且不重复）、`ghostCount`。A：55% 双鬼；S：必 2 鬼、42% 三鬼；所有多鬼单为 `seal`。S 新鬼种加权偏向高层（tier^1.75），A 轻度加权（tier^1.28）；高难夜里概率更高（C 45%→S 20% 白昼）。
- 奖励：等级基础 `rewardFor` 不变；每单叠加 `riskMul = 1 + 0.55×(鬼数−1) +（S .15 / A .06）`，并抽取 1~2 个随机额外物品（等级池）；存 `reward.pts/items/basePts/riskMul/bonuses/note`。`rewardFor(...,task)` 成功时使用卡面 `task.reward`，失败仍按规则安慰分；`onEnding` 传 currentTask，保证「卡面=实际结算」。80 单压测同级也出现多组不同悬赏。
- 刷新/归档：成功补新单改用 `E.makeTask`（之前用 `makeTasks(1)` 会被袋规限成 C 级，已修）；群鬼结算后归档列出整场遭遇。

### 3) 福仁商场随机厂区（world.js）

- `mill` 不再走固定六房；新 `millLayout()` 按 seed 从 5 骨架抽一：**cross 十字廊 / twin 双车间横廊 / ring 中庭回廊 / spine 脊骨廊 / bsp 隔间式 BSP**。房间数 4~9（2000 seeds 六档全覆盖），至少 2 间 loom 大车间（8+ 房可 3 间），warehouse/hall 必有。
- 门：扫描墙缝 + 随机生成树保证每间可达（0~2 近道）；门位置/方向/数量随机，均距出生点 >82。2000 seeds 只有 3 种门数边界但全部连通，门数 3~11。
- 主题/名牌：24 个厂区名按主题池随机（如 loom：细纱/织布/纺纱/整理车间；hall：门厅/前厅/传达室/过道；power：配电房/锅炉房/机修间…），同局不重名；房间大小/隔墙/家具分布随布局变化。
- 压测（临时 harness）：500 seeds 真实半径7碰撞 BFS（含 44px 自动门）全通过；120 seeds 随机 npcPlan 全通过；2000/2000 网格不同；10 个非 mill 现场 × 7 seeds + 无 scene 8 seeds 与原版逐字节一致。已知少量非碰撞窗/门装饰视觉重叠，不影响功能。

### 4) 地图规矩触发物（engine.js + game.js）

- `OMEN_INFO` 11 种鬼各一套名字/触发方式/台词/音效：`touch` 踩近、`gaze` 直视、`noise` 在旁移动或出手、`use` 按 E。
- `buildRunOmens` 用本局 seed 在随机房间放物：主鬼 2 件 + 每只后续鬼 1 件，避开出生点/实体碰撞/彼此过近；`ents` 动态追加 `kind:'omen'`，带名字、触发半径、armed/activeT/cooldown。进入时提示「踩近、直视、弄出声响或伸手去碰都可能立刻招来它」。
- `tripOmen` 按鬼种套用真实规律状态而非统一换皮追杀：ying→startHunt；ku→瞬到触发点并起哭圈；sheng→脚下布绳套；qiao→立刻起敲；jing→被镜子/直视触发起猎；guiying→瞬到背后按背对规则扑来；guicha→落单才启动（有活人同伴时 `safeLine` 且不消耗）；jiaoming→callOn，按 E 本身算应声 +30 侵蚀；paijian→瞬到身后 patOn 4.5 秒（不许回头）；kesou→coughOn 按移动/出手给声；guihua→watchT 触发直视诅咒/追猎（开鬼眼直视仍免咒）。
- `omensStep` 每帧：只对当前活跃鬼的物件、不重复触发、停时/隐身/被钉/僵直/已猎杀时不触发，已触发物件画暗红十字并退出 E 交互；未醒的下一只鬼的物件保持休眠。`drawEntity` 为 11 种旧物画出各不相同的物件（纸钱/红线梭/镜/布老虎/名册/广播/外套/通风口/肖像等）与贴近时的名字浮签，触发瞬间有低饱和暗红光圈。

### 5) 多鬼逐只苏醒（不改写全部鬼 AI 的稳健方案）

- `newState` 新增 `ghostKinds/ghostIndex/ghostT0/defeatedKinds/pendingNext`，`ghost: makeGhostState()` 可重置。
- `end('capture'|'banish')` 拦截：还有下一只时只记录 `defeatedKinds`、设 `pendingNext`，把旧鬼置 vanish，不调 `ui.ending`。下一帧 `tick` 顶部 `awakenNextGhost`：切换 kind/新 ghost/manifest，`understood=false`、clueList 清空、escal/rage/used flags 保留、`ghostT0=state.t`、清 `hist`（不能把已收押的鬼撤回）、spawn 新鬼（远处置 spawn），播 toast「第一只只是开始——又一只厉鬼醒了（2/N）」+ 低音/闪/震。侵蚀、hp、道具、耗材、任务、鬼域环境全部继承；esc 阈值按 `state.t - ghostT0` 重算。
- 鬼数上限 3；`newState` 对多鬼单额外发 N−1 钉/盒/备烛（不占仓库、不退回）；`makeTask` 多鬼单必为 seal 并由 `reward.pts` 给悬赏；`loc-tag` 显示「厉鬼 i/N」，结算显示「共 N 只厉鬼」「这一趟撞见的：…」并逐只累计 `profile.ghosts` seen/caught（成功结局全计 caught）。

### 6) 停时时钟音效重做为可听见的 JOJO 式压迫钟声（audio.js）

- 保留 7 个调用名；新增 `clockTone`/`clockNoise`（带 attack/hold/lowpass 扫频）、`clockStrike`（气声+三角拨片+非谐泛音+低频表壳+32ms 擒纵回弹）、`clockStart`/`clockTickFinal`/`clockEnd`/`clockRewindSelf`/`clockRewindBig`。
- `clock_start`：74→32Hz 主 sub（peak .42）+57→28Hz 对拍 +134→48 tri +低通噪声“咚” → 9 条非谐黄铜余响 → 上弦摩擦 → 13 记由疏到密擒纵（≈15→38 次/秒）。`tick/tock`：高频气声+金属拨片+低频表壳，峰 .34~.39；最后两秒 `final` 叠加低脉冲/双补拍/高细丝峰 .46~.63；`end` 松闸→G/D 柔钟→减速擒纵→合盖。
- `rewind_self`：下行 saw/tri/噪声带 + 26 记倒拨擒纵，约1.5s；`rewind_big`：boom 0.36 + 金属 clank + 2s 下行带 + 40 记倒拨擒纵，约2.25s（视觉2.0s 后0.25s尾音）。
- 实测 OfflineAudioContext 48k：12 次真情倒计时最大峰0.711；最坏 tension1.4 20次 max0.752；回溯叠加入口 max0.757；0 个达1.0样本、0异常；各首50ms RMS 0.07~0.24 对底座0.028，明显可闻；曾出现的首样本高通过滤爆音（0.81）已用增益预置0.0001修复。
- 视觉仍为 v3.5 的旧怀表，不往回加花活。

### 回归与验收

- `node tools/smoke.mjs`：**493 通过 / 0 失败**（原472 + 12条 v4 机制 + 改名/地图断言；含 32 seeds 随机布局全覆盖/可复现、任务袋与悬赏、群鬼逐只唤3只、11 种触发物、镜鬼直视/点名册应声 +30/鬼差同伴保护/拍肩等真实 tick 断言）。
- `node tools/e2e.mjs`：**52 通过 / 0 失败**；新增 `[E2E 0]` 主页/案件页/6 卡奖励可见/刷新/物品/资料/Tab，`[E2E 4]` 两 seed 不同厂区、S 群鬼 3 只逐个收押到结案与悬赏、规矩触发物 N+1 布置；保留 v3.3/v3.4 轮盘/回溯/时钟调用断言。
- 额外实测：Tab 在主页三按钮→:focus-visible；个人资料 Tab→#profile-back 不再关闭；物品页购买不足/成功均保留滚动与焦点并显示黄铜提示；1440/1366/1280 页面无溢出。证据见 `review-v3-evidence/after-v4-*.png`。

---

## v4.1 鬼的形貌 / 袭击 / 氛围（2026-12-22，继续按原著与用户反馈优化）

### 先看了原作里鬼大概是什么样子

公开资料里能够直接对照的意象：敲门鬼是**黑色旧长衫、满身褐色尸斑、死灰眼珠的老人**（百度百科「敲门鬼」条目）；鬼婴是**浑身青黑、无瞳孔漆黑大眼、指甲锋利、像蜘蛛一样贴地爬的婴儿**（百度百科「鬼婴」 + 原文段）；无头鬼影是**影子形态、无头、会夺取人与鬼的身体/头**（百度百科「神秘复苏」设定）；鬼画是**欧洲油画/旧画框**，画中红衣女子五官模糊（百度百科「鬼画」 + 原文段）；鬼绳是**带死结的暗红麻绳/悬空绳套**（原文「鬼绳」相关段）；鬼差是**穿黑色西装、皮肤发黑、眼神空洞、僵硬如尸体的卫景/鬼棺老人**（原文相关段，本作做成旧制服+名册+铁链的统一差役）。另有原著概念：**没有实体的鬼，在被人看见时会变成观察者脑海里的形象**（“有男有女”），这正是本作鬼叫名/咳嗽鬼“没有固定形状”的依据；拍肩鬼、鬼叫名、咳嗽鬼、鬼差的具体玩法是本作原创衍生，不冒充原著一一对应。

- 上述“形貌”只在结算与图鉴里展示（`GHOSTS[kind].form`），不提前剧透；规则仍是核心。
- 参考链接：百度百科[敲门鬼](https://baike.baidu.com/item/%E6%95%B2%E9%97%A8%E9%AC%BC/64423252)、[鬼婴](https://baike.baidu.com/item/%E9%AC%BC%E5%A9%B4/66318471)、[鬼画](https://baike.baidu.com/item/%E9%AC%BC%E7%94%BB/64883336)、[神秘复苏](https://baike.baidu.com/item/%E7%A5%9E%E7%A7%98%E5%A4%8D%E8%8B%8F/23574246)；书段[鬼绳](https://book.qq.com/book-read/48130473/66)、[鬼差](https://book.qq.com/book-read/55735667/126)。

### `js/ghostart.js`：11 种鬼各有自己的画法

- 新模块 `MR.GHOSTART.drawFigure(ctx, kind, x, y, opt)`：支持 `red`（鬼眼/鬼域红影）、`hunt`（追杀凶相）、`mono`（只有影子）、`alpha`，全部手绘无素材。各鬼尺寸/轮廓/材质/动态都不同：
  - ying 无头鬼影：不规则黑影、无头、颈口黑雾、过长手臂/黑钩指尖；藏身时只画被借头的人台；
  - ku 哭坟鬼：白孝服、破下摆、高白帽、遮脸布 + 中间黑缝；哭时黑洞拉长、冷泪痕、白雾圈；抬手随哭声晃；
  - sheng 鬼绳：没有身躯；盘绳 + 麻绳纤维 + 悬垂主绳 + 椭圆绳套 + 死结 + 垂落绳头；追杀时绳尾抽起；
  - qiao 敲门鬼：黑长衫/斜襟盘扣/布鞋、驼背、瘦高、灰脸 + 5 处褐色尸斑 + 死灰眼珠 + 稀疏灰发 + 黑小帽；一手在空处敲，手随 knockOn 前后伸缩 + 三圈声纹；
  - jing 镜鬼：椭圆旧镜框（提环/铜边/玻璃反光/水纹）里映出**与玩家同款的深蓝外套、短发、站姿**，只有空洞黑眼；watchT 高时眼珠泛白、镜内起雾、镜下压手掌、出现裂纹；没有“站在外面的身体”；
  - guiying 鬼婴：青黑头身、无瞳孔黑圆眼、四条细长蜘蛛状肢体 + 尖黑指甲、脊背骨节、胎发；
  - paijian 拍肩鬼：无完整身体；破袖口下伸出的灰白小臂、青筋、发青掌心、五根过长手指 + 黑指甲；`patOn` 时另在玩家肩上画抓握的手（`drawShoulderHand`）；
  - jiaoming 鬼叫名：三个半透明轮廓（长发女人/驼背老人/小孩）随 sin 相位交叠淡入淡出；唯一真实的是开合的黑洞嘴 + 两侧声波弧 + 错位重影；
  - kesou 咳嗽鬼：11 团翻卷灰黑尘雾 + 内部两片暗红肺影/气管 + 枯瘦指影（咳时）；咳时黑嘴张开、尘团与声波迸出 + 棉絮灰点；
  - guihua 鬼画：旧鎏金厚框（四角钉/木纹/卷草亮边）+ 暗褐荒原旧宅 + 红衣长发女人（模糊脸、两点清楚的眼睛）；watchT 高时眼睛亮起、眼睛微动、眼眶亮斑；追杀时框沿滴下暗红颜料；
  - guicha 鬼差：高瘦僵直、黑旧制服/双排铜扣/肩章/立领/旧帽帽徽、死灰脸/空眼窝、左手托展开黄纸名册（红线墨字红印）、右手垂链、脚边拖链；追杀时甩链；脸色/纸签有红影版本。
- `drawManifest` 不再用统一黑影/水渍/噪点：`shadow` 用各鬼自己的剪影（mono 色板）、`stain` 留下该鬼特征的地面痕迹（黑影拖痕/孝布/绳圈/鞋印/镜水洼/小手印/肩印/声纹/尘堆/颜料滴/锁链痕）、`noise` 显示该鬼的声源或气息（黑雾/哭波/红绳/敲击弧/镜光/婴笑弧/呼吸/名字声波/尘雾/颜料屑/纸牌链响）。
- `drawAttack(ctx, fx, VW, VH, time)`：按鬼种画全屏袭击（0.95~1.15s，含边缘压暗+鬼种色、方向冲击线、起始白闪与收束），并显示一句该鬼的冷话（`HIT_LINE`）。11 套分别：黑影巨手从上下合拢+颈骨裂线；白孝布/黑影巨口+哭声圈；红棕绳圈收拢横抽；门板横拍+三下敲击弧；镜面中心放射碎裂+碎片；青黑手印爬入；肩上巨幅手印+指痕；错位人脸+声波+耳膜亮线；尘雾+四只枯手；赭红油彩大笔触+四角睁开眼；铁链斜抽+摊开名册+红笔划名。
- 绘制接入：`drawGhostWorld` 全按鬼种调用 GA（pinned/trapped/hunt 也走专属形态）；鬼眼覆盖层 `drawKindShape` 改为 GA 红影；`otherWorld`/`revealT` 的红影也从统一 `drawGhostShape` 改成对应形貌；无实体（bodiless）三档鬼眼的黑盲区上叠加其红影真形（不再只是一个黑圆）；拍肩手叠在玩家身上。

### 袭击与音效联动

- `engine.js makeGhostState` 新增 `preWarned`；`startHunt/endHunt/spawnGhost` 重置。`huntStep` 中 `dP<96 && !preWarned` 时播 `ui.sfx('pre_'+kind)`（每趟追杀只预警一次，被烛燎/定住/甩掉后重置）。ying 的起手 `windup` 也换成 `pre_ying`。jiaoming 起叫名时用 `pre_jiaoming`；paijian 拍上肩用 `pre_paijian`。
- `noteAttack(state, kind, g, p)`：在 `hitPlayer`、鬼叫名应声、拍肩回头三处写入 `state.hitSeq++`、`state.lastHit={kind,x,y,px,py,dx,dy,t,hp}`；`hitPlayer` 的通用 `ui.sfx('hit')` 换成 `ui.sfx('strike_'+kind)`，应声/拍肩同用专属 `strike_`。`game.ui.sfx` 把 `pre_*`、`strike_*` 加入 `A.playAt` 空间化（按鬼距/方向声像与音量），其余环境声保持非空间。
- `game.js`：`hitFx` 检测 `state.hitSeq` 变化→在最终 vctx 层 `drawAttackFx()`；持续约 0.95s（鬼画1.15s）自动结束；`__mrDebug.get()` 暴露 `hitFx` 供回归。真实撞人 E2E 验证：HP降、hitSeq增长、先 pre_ying 后 strike_ying、hitFx 出现并在 ~1s 清理。

### 音效：11 种鬼各有一套预警/命中 + 环境声层（`audio.js`，另一个专门 subagent）

- `pre_<kind>` 11 个（0.25~0.6s）：ying 后颈冷气+衣料擦过+颈骨轻响；ku 压抑拔高女哭；sheng 麻绳绷紧/抽气；qiao 三下木门；jing 镜面高频鸣/玻璃细裂；guiying 青黑婴短促咯咯+湿爬；paijian 拍肩闷响+近耳呼气；jiaoming 含混念名（无清晰词）+耳鸣；kesou 两声干咳；guihua 画布摩擦+湿颜料+低频压迫；guicha 铁链一响+翻纸。
- `strike_<kind>` 11 个（0.5~1.2s，明显重于 pre）：颈骨扭转/黑影吞没低频；哭炸+耳鸣；绳勒+窒息抽气；门板猛撞；玻璃碎裂+镜像回响；婴儿尖笑+抓咬；肩颈重拍/扭响；名字回声扭曲+尖鸣；咳嗽喷发+手抓；颜料泼溅+低频；铁链抽击+落印。
- 5 种环境随机单次声：`amb_pipe` 远处管道、`amb_drip` 铁皮滴水、`amb_buzz` 日光灯镇流器嗡、`amb_creak` 梁木/铁皮、`amb_radio` 远处广播电流杂音（无人声词）。`game.js` 每 7.5~17s 随机播放（追杀/鬼烛时暂停），按 mut 使用不同概率池。
- 新 `MR.Audio.setWeather(mut)`：`normal/power/rain/fog/help` 平滑叠加雨底噪、断电低鸣、雾压空风、远处求救气声，基础 `setAmbience` 仍管 day/night/other，`setTension` 管紧张层。`game.update` 按 `state.env.mut` 检测变化调用，prepareRun 重置。
- 其余旧音效与 7 个停时/回溯 clock_* 未改；所有新增均纯 WebAudio 合成。

### 氛围：画面

- `drawPost` 新增：低处 3 层游雾（fog 环境更强、白天很淡）、阴雨 42 条斜雨丝 + 底部湿光、断电时按 11.3s 周期短促压黑/灯颤、偶发视神经噪点、HP<45 时随心跳收紧的暗红边、hunt/attack 时随鬼贴近加重的暗红边。
- 光里浮尘 30→42 粒；原有顶灯、手电锥、鬼眼红域、鬼域里世界保留。`drawAfterLight` 红影改新形貌。
- 结论：不靠高饱和霓虹或血浆，靠**旧衣、纸、麻绳、油彩、尘、声与形**来吓人；安静时有滴水/管道/灯嗡，追杀时让位心跳，袭击瞬间才有强烈音画。

### 回归

- `node tools/smoke.mjs`：**495 通过 / 0 失败**。新增 11 鬼 `pre_`/`strike_` 真实 hunt tick 测试 + 形貌入库测试；原493条全保留。
- `node tools/e2e.mjs`：**57 通过 / 0 失败**。新增 `[E2E 5]`：11 鬼普通/红影/影湿噪/攻击绘制不抛错、form 文本完整、setWeather+5 种 amb 调度、真实 ying 追猎命中→HP↓、pre→strike 顺序、hitFx 出现/清理。原52条全保留。
- 视觉：`review-v3-evidence/after-v5-*.png`（11 鬼形貌图鉴、红影图鉴、袭击总览、雨/雾/低血/追猎氛围）。安全备注：不提供真实浏览器存档修改，测试都用隔离 profile。

---

## v4.2 成长系统 / 柴刀重做 / 七、八层回溯彻底分开（2026-12-22，用户第四轮反馈）

### 问题

1. 之前一上号就靠 `profile.deadlock` 直接开到八层，太离谱；应该像原著驭鬼者一样从一档起步，做副本拿功勋，一档一档把鬼眼推到死机、直到八层。
2. 老旧柴刀原本只扣 22 血、每次减硬度，虽然没扣库存，但玩起来像一次性道具，也没有“挥刀/看见鬼的媒介/肢解鬼”的实感；需要可重复用、切换后能挥、能看见并劈媒介肢解鬼、削弱鬼的强度，代价是接近九成的反噬，可用别的道具或七层回溯自身抵掉。
3. 七层回溯自身和八层大回溯看起来都是“顶部一只表 + 弹窗/震一下”，体感几乎一样；必须让七层只回自己，八层才是大范围回溯。

### 鬼眼成长（`game.js` profile + UI；`engine.js` 接收 eyeMax）

- `defaultProfile`: `eyeMax:1, eyeVersion:2`；`loadProfile` 每次把旧档的默认值补齐后强制 `eyeMax∈[1,8]`、`deadlock = eyeMax>=4`、`eyeVersion=2`。旧版（没有 `eyeMax` 字段的）一次性八层存档因此按新成长**重置为一档**；`pts / inv / relics / ghosts / endings` 全保留。
- 花费表 `EYE_UP_COST = {1:50, 2:90, 3:150, 4:240, 5:360, 6:520, 7:750}`（当前档→下一档）；4 档是第一次真正“死机”，`fused=true`，睁眼侵蚀减半（沿用引擎旧的 0.5 倍规则）；5~8 档解锁停时/送走/回溯自身/大回溯。
- `startRun/prepareRun` 传 `{eyeMax:eyeMaxNow(), fused:eyeMaxNow()>=4}`；不再根据 `deadlock` 直接给八层。`engine.newState` 的 eyeMax 最小钳制从 3 改成 1（不传 opts 的旧引擎单测仍默认 3）。`openEyeAt` 本来就会 clamp 到 `state.eyeMax`，现在一档档有效。
- `renderItemsPage` 重建「鬼眼 · 死机成长」：8 个 `.eye-step` 格（done/now/next/lock 四态）、当前功勋、下一阶所需功勋、下一阶名字（三档→四档显示“首次死机”）、单按钮 `#buy-deadlock`（保留旧 id 以兼容测试与焦点）。`tryBuyDeadlock` 改为逐档扣功勋、写 `eyeMax/eyeVersion/deadlock`、`saveProfile` 后重绘，保留滚动与按钮焦点；功勋不足只显示差多少。
- 结算页新增「鬼眼成长：X/8 · 下一阶…要 N 功勋（够了提示回主页推进）」；主页 `.hs-row` 与副本页顶上改为 `eyeStateLabel()`。
- 第二只鬼 `fuse:`：从“直接 eyeMax=8”改为**只顶开一档**（`Math.min(8,eyeMax+1)`、`fused=eyeMax>=4`），并立刻由 game.update 的检测写回 `profile.eyeMax`（Shift+R 重开也不丢）；结算再同步一次。这样既保留“死机融合”的惊喜，也不能白嫖到顶。
- 新档/`loadProfile` 迁移、成长 UI、扣费、4 档死机、7/8 档解锁、旧档重置都有 E2E6 真浏览器断言。

### 老旧柴刀（可重复 / 持刀 / 劈媒介 / 反噬）

- 状态新增 `knifeEquipped`、`knifeSwingT/knifeSwingDur=0.42`、`knifeCd=0.46`、`knifeSwingSeq`、`knifeHitSeq/lastKnifeHit`、`knifeFxT/knifeFx`；ghost 新增 `severed:0`。`items.knife` 永不递减。
- 交互：`—` 或点 HUD 刀格 → 若未握刀则 `knifeEquipped=true` + `knife_draw` + 提示；已握刀再按 `—` → `knifeSwing()`；`canvas` 的 mousedown（左键）在 `knifeEquipped && 非暂停` 时也调 `useItem(11)`；按其他道具键时 `useItem` 开头自动收刀。玩家画手里刀只在 `knifeEquipped` 时出现，挥刀按 `knifeSwingT` 做 0.42 秒挥扫（旧铁弧光 + 0.46 秒硬直）；HUD 刀格 `.equipped` 金框高亮。
- 持刀视界：`ghostSeeMode()` 在 `knifeEquipped && eyeLevel===0` 时返回 `'medium'`。`drawGhostWorld` 用 `knifeSight`（≤280px + LOS）强制显示真形（即使是原本现实不可见的非实体/影子湿痕形态），并画虚线椭圆 + 四角准星 + 头顶「媒介（· n/3）」；`drawKnifeMark`。没持刀时原规则不变（现实中无实体鬼仍看不见）。近身时提示 `— 握刀（持刀就能看见并斩它的媒介）`。
- 命中判定：`facing` 视角、距离≤108、`cos>0.12`、非 vanish、`severed<3`；在 `useItem(11)` 挥刀时即时结算。命中：`ghost.severed++`、`flags.knife++`、`staggerT=max(4.5)`、打断 hunt/attack、写 `knifeHitSeq/lastKnifeHit`、`knifeFxT=.62/knifeFx`；`drawKnifeHitFx` 在鬼身上画旧铁冷光/黑雾，GA 的 `drawSevered` 画 1~3 道斜刀口 + 对应数量的媒介碎块（绳/镜片/画框/衣角/黑烟各有自己的碎片），刀口也叠在鬼眼红影上。
- 强度削弱：
  - `moveGhost` 全体速度 ×`max(0.52, 1-0.16*severed)`；
  - `hitPlayer` 伤害 ×`max(0.55, 1-0.15*severed)`；
  - `ghostHard` = `hard * max(0.4, 1-0.2*severed)`（钉子更牢，沿用之前 0.8/0.6 档期望）；
  - `trapHoldTick` 定身时间 ÷`max(0.7, 1-0.12*severed)`（鬼域定得更久）；
  - 三截封顶；第四刀只挥空不继续伤鬼也不反噬；连砍两刀第一次看懂规矩。
- 反噬：每次成功劈中扣 `(maxHp||100)*0.90`，优先消耗 1 件鬼瓷则伤害×0.35（100→68.5）。若 `musicT>0` 则最少留 1 血；若仍≤0 则 `end('devoured',{cause:'knife'})`，现有的替死娃娃会替死并把血拉回 45；否则结算被带走。`knife_cut` + `knife_backlash` 两个新合成音同时响；`ui.shake(8,.55)` + `ui.flash('blood')`。
- 七层联动：`eyeStart` 现在快照全部 `state.items`（含鬼瓷、鬼烛、八音盒等）和 `aim`；七层回溯自身会把反噬后的血和消耗的鬼瓷一起退回睁眼前，**但不回退 `ghost.severed`**（鬼的肢解保留），所以“先砍媒介→原地开七层回血→继续砍/钉”是可行的高风险 build。
- `audio.js` 由 audio-atmo 追加 4 个独立纯 WebAudio 合成（仅追加、原有全部 case/导出逐字节不动）：`knife_draw`（握柄+出鞘金属摩擦 0.38~0.39s，pk .275）、`knife_swing`（窄带破风 .26~.28s，pk .356）、`knife_cut`（湿冷切入+撕裂+尖啸尾 .52s，pk .381）、`knife_backlash`（胸口重击+心跳+骤降+耳鸣 .74s，pk .388）。叠真实 drone/ambience/tension 床后四音峰值 .227/.271/.311/.385；再叠全部天气矩阵最高 .413（backlash+fog），0 削波、0 ≥.9 样本。

### 七层仅回溯自身 vs 八层大范围回溯

- `tryRewind` 七层分支：
  - 去掉旧版 `g.staggerT=max(1.5)` 与 `g.mode='idle'`（旧版确实动了鬼，导致“只回自己”名不副实）；
  - 只恢复 `eyeStart` 的 `x,y,aim,erosion,hp` 和所有 `items`（用量回到睁眼前）+ 烛芯；**不动 `state.t`、ghost、Others、残物、鬼域**；
  - 保留每趟一次 `used7`、闭眼 8 秒。
- 八层大回溯（`histAt(state,60)`）快照扩展为：`t,x,y,aim,erosion,hp,gx,gy,severed`、全部 `items`、烛芯、`taken`（relic/recover/root/pick 类）、`relics`、`npcs`（who/x/y/dead/follow/_t/ghostKilled/inspected）。执行时：
  - 时间 `t-=60`、历史时间平移；玩家位置/朝向与鬼的位置/状态（idle、清 hunt/stagger/陷阱/肢解回快照）、血量/侵蚀/鬼域收拢、全部道具与烛芯、`relics`、地上残物 `taken`、整层活人位置+生死、都一起回退；闭眼 18 秒；
  - 不撤销 `fuse:` 死机融合（避免回退后反复融合刷档），其余残物连东西带图鉴一起退。
- 画面（`drawRewindFx`）：
  - **七层**：不再全屏压暗。只在玩家身上画浅金聚光、两圈收拢细环、一缕回卷光；玩家头顶悬 **R=28 的小旧表**，三针倒走，顶部小字「回溯自身 · 只退回你自己」；不遮整屏，时间是“只围着你倒流”的感觉。
  - **八层**：全屏旧胶片压暗 + 重暗角；`sceneC` 以 `lighter` 拖出三层左右残像（整层一起倒退）；三道大铜环向中心收束；横贯全屏的时间裂线；屏幕中央 **R=82 的巨大旧表**；底部「大回溯 · 整层退回六十秒前」。旧表/黄铜/煤黑，没有蓝紫霓虹或全屏爆闪。

### 回归

- `node tools/smoke.mjs`：**507 通过 / 0 失败**（+12：成长一档可开、融合只顶一档、柴刀握刀/硬直/三截/反噬/鬼瓷/替死/换道具收刀/回溯回血与鬼保留肢解、7 只回自己、8 回玩家+鬼+活人+残物+时间、肢解后速度52%/伤害减45%）。
- `node tools/e2e.mjs`：**78 通过 / 0 失败**。E2E3 改为实测“7 层只回自己 / 8 层玩家+鬼位置都退回快照”；新增 E2E6：旧档一次性八层→迁移一档 → 一档进本上限1 → 物品页8格与50功勋按钮 → 40功勋不足还差10 → 500功勋连买三档到四档（50/90/150，扣到210，deadlock、页面写已死机）→ 刷新保留 → 四档进本 clamp4 → 未持刀 seeMode none → `—` 握刀 seeMode medium + 槽高亮 + knife_draw → `—` 挥刀 1/3、HP10、新4音 → 左键第二刀2/3看懂规矩 → 开七层眼、按R血回100但鬼仍2/3并被保留原位、时间不倒退 → 七档买八档扣750 → 存档eyeMax8、按钮消失。E2E2 另断言守夜结算显示鬼眼成长。
- 视觉：`review-v3-evidence/after-v42-*.png`（成长页1档/4档、1档选层轮盘、持刀见媒介、挥砍命中、7层小表、8层大表、结束页成长）。隔离 Chrome profile，不动用户真实存档。

---

## v4.3 可见性修正 / 袭击前兆（中间态，已撤回） / 自适应配乐（2026-12-22，用户第五轮反馈）

> **重要更正（v4.3.1，当前生效）**：作者随后澄清“我要的就是袭击无声无息，这样才好凸显恐怖”。本节中间态加上的整套攻击预警（preFx/notePre/windGraceT/160px/pounceT/起手硬直等）已**全部撤回**；可见性修正与配乐系统保留。以下第 2 小节仅为本轮中间态历史，最终行为见文末「v4.3.1 更正：袭击重新无声无息」。

### 问题

1. “大多数鬼是看不见的，只能靠开鬼眼 / 握着柴刀碰媒介才出现”——旧版 `ghostSeeMode` 按 `solid` 一刀切（只有鬼绳/鬼婴 solid），加上 `manifest` 40% 抽到 shadow/stain/noise 就直接替换真形，加上无实体要三档鬼眼，实际九成时间鬼都是空气/黑块，玩家觉得被坑。
2. “很多鬼的袭击无声无息”——旧版只有 `huntStep` 距离 96px 时响一次 pre、ying 起手 0.34s、叫名/拍肩有 pre；而哭坟鬼哭声、鬼画直视涨侵蚀、鬼绳踩套、鬼婴背刺、咳嗽、鬼差落单、镜鬼盯满等都几乎无前兆或同帧命中。
3. 只有低频底噪/紧张层 + 环境随机声，没有“场景地图音乐 / 鬼主题 / 追杀袭击音乐 / 点烛音乐”的分层；需要更有辨识度、但仍然克制不吵的配乐。

### 1. 可见性重做（`ghostSeeModeFor(kind)`）

- 定义 `GHOST_EYE_ONLY = {jiaoming:1, kesou:1}`；11 只鬼中 **9 只常态 real**：ying/ku/sheng/qiao/jing/guiying/guicha/paijian/guihua；只有鬼叫名、咳嗽鬼默认 none。`solid` 字段保留只作数据/旧断言，不再决定可见性；`bodiless` 的三只里鬼画改按“画框实体”常态可见。
- `ghostSeeModeFor(kind)`:
  - pinned/trapped/hunt/attack → real（近身/被制住会现形）；
  - revealT>0（白鬼烛/鬼镜）→ real；
  - knifeEquipped && eyeLevel===0 → medium（持刀；≤280px+LOS 有准星，见 `drawGhostWorld`）；
  - 鬼叫名/咳嗽鬼：eyeLevel≥1 → **blind**（`drawAfterLight` 的漆黑盲区 + 红影；去掉了旧 `eLv<3` 限制，现一档即可）；否则 none；
  - 其余 → real（eyeLevel>0 时仍叠加鬼眼红影覆盖）。
- `drawGhostWorld` 顺序改为：ying 借人台（除非持刀已近）→ hunt/attack/pinned/trapped 真形 → vanish → **只有 none/blind 才跳过真形**；none 时若 `manifest` 非 solid 可用 `GA.drawManifest` 留一点地上/空气残迹（只给那两只隐形鬼）；visible 鬼一律 `GA.drawFigure`，不再被 manifest 藏；medium 视野内加 `drawKnifeMark`（虚线椭圆/四角/「媒介 · n/3」），视野外普通鬼仍按常态可见，无实体鬼才返回不可见。
- `drawAfterLight`：移除 `bodiless && eLv<3` 的 gSeen 屏蔽；一档鬼眼 → 隐藏两只见黑区红影。个人资料“怎么钉怎么盖”整段改写，删掉“绝大多数鬼看不见 / 鬼画叫名咳嗽都要三档 / 柴刀+22”旧说明；叫名 `form` 改“睁鬼眼时”。
- `__mrDebug.get()` 新增 `seeModes`（逐只 seeMode）、`preSeq/lastPre/preFx`。E2E6 断言：常态 9 real + 恰 jiaoming,kesou none；一档眼后 jiaoming/kesou blind；持刀后两者 medium。

### 2. 全路径袭击前兆

- 新增 `notePre(state,ctx,ui,kind,label)`：`state.preSeq++`、`lastPre={seq,kind,x,y,dx,dy,t,label}`，播 `ui.sfx('pre_'+kind)`（游戏 ui 会空间化）、轻震；**不再 toast**（避免和顶部预警告重复；旧测试改为检查 `lastPre.label`）。
- 新增 `game.drawPreFx()`（走 vctx 最终层，duration .86s）：顶部居中短句 + 屏幕边缘**朝鬼方向**三重旧铜楔形 + 玩家周围方向弧 + 红边径向脉冲；命中时 `hitFx` 清掉 `preFx` 并由 `drawAttackFx` 接管。`update` 检测 `state.preSeq` 变化生成 `preFx`；`prepareRun` 重置 `seenPreSeq`；`drawPreFx` 插在 `drawRewindFx` 后、`drawAttackFx` 前。
- **通用起手**：`startHunt` 设 `g.windGraceT=0.62`、`pounceT=0`、`preWarned=false`；`huntStep` 每帧 `windGraceT-=dt`，**grace 期间 speed=0 且 hit 条件加 windGraceT<=0**；pre 触发距离 96→**160px**（且 !candle && !suppressed），只在一次 hunt 里响一次，由 `notePre` 带一句鬼种短句。命中/被打断/定住/消失/回溯8都会重置。`startHunt` 原 `windup` 泛用声保留（起手提示）。
- 各鬼专有：
  - ying：背后 62px 进入 attack 的 windT 0.34→**0.58s**，`notePre('ying','后颈一凉——它就在你背后，快回头！')`；回头/正面看住取消（保留）。
  - ku：进入 cryOn 的上升沿 `notePre('ku', 哭声就在耳边/走廊里有人在哭)`；在圈里 exposed>0.55s 再 `notePre('ku','哭声钻进耳朵了…')`；exposed>1.25 才 startHunt（之后 windGrace+pre）。cry 结束/压制重置标记。
  - sheng：绳套落在玩家165px 内有 2.2s 节流的 `notePre('sheng','湿麻绳落地了…')`；踩中先 `notePre('sheng','脚踝一紧——你踩中绳套了！')` 再 startHunt；如果鬼远，preWarned 不设 true，让 huntStep 贴近时再响一次（近则只响一次）。
  - qiao：每次敲门周期改由 `notePre('qiao','咚、咚、咚——敲门声。别动，别应声。')` 播（替代旧 knock 单音）；敲门时动/应声→标记→传送到约300px→startHunt + `notePre('qiao','三下敲门声停了——它循着你的动静来了！站住，别动。')`；近160内才抑制 huntStep 第二次 pre。
  - jing：盯到 55% 时限先 `notePre('jing','镜子里的人越走越近…')`；到点 startHunt；若已警告且距离<160 → preWarned=true，否则 huntStep 贴近再 warning。
  - guiying：新增 `pounceT=0.58`：背后 82px 内不再同帧 hit，先 `notePre('guiying','指甲刮过地面——它从你背后扑上来了！快回头！')` 并停住；0.58s 后仍在背后且<98 才 hitPlayer。期间只要 `f.inCone / eyeLevel≥1 / suppressed` 任一 → pounceT 清零、扑空；正面看住/睁眼/回头能救。非背后距离近→startHunt（windGrace+pre）。
  - paijian：patOn 触发改 `notePre('paijian','肩膀一沉——别回头！背着它走开。')`；回头伤害仍 `strike_paijian` + startHunt。
  - jiaoming：callOn 开始 `notePre('jiaoming','有人在叫你的名字……别应声、别动、别用东西。')`；应声命中 `strike_jiaoming` + 侵蚀+30 + startHunt。
  - kesou：起咳 `notePre('kesou','屋里有人咳嗽了两声——别动、别出手。')`（去掉旧通用 thud）；咳时动/用东西 → `notePre('kesou','它听见了——咳嗽声停了，它循声过来了！')` + startHunt；近160才抑制 huntStep pre。
  - guihua：直视 0.35s → `notePre('guihua','红衣女人的眼睛转过来看你了——别盯着它！')`，3.2s → `notePre('guihua','画框在渗红…')`；转开/睁眼重置，反复看会再警告。6.5s 后 startHunt（windGrace+pre）。
  - guicha：落单且<520px → `notePre('guicha','名册翻了一页——你落单了，它要拿人了！')`（远/近文案不同）；有人跟随复位；近身 startHunt（windGrace+pre）。
  - ku 哭/guihua 注视等非 hit 伤害：现在进入危险即响前兆与文字，不再静默涨侵蚀/带走。
- 测试：smoke 515（新增 ku 起哭 pre、guihua 直视 pre、kesou 咳 pre、guiying pounce 起手+回头取消+不回头命中、sheng 绳套 pre+0.62s 不秒撞；旧 11 鬼 hunt 的 pre/strike 全保留）；E2E 在 ying 命中前 0.13s 实抓到 `preFx`/`lastPre.label`/`pre_ying`/hunt 配乐，并断言 HP 仍 100。

### 3. 自适应配乐（audio.js 只追加；audio-atmo 完成）

- 新增导出 `setMusic(opts)`/`getMusicState()`；旧 65 case/9 export 等反删新增块后逐字节不变。
- 音频结构：独立 `music.bus(1.10)→master`，六层 sum（scene/ghost/hunt/candle/ending/attack）各自 gain 淡入淡出；每个 voiced step sequencer 200ms tick + 2.5s lookahead，首激活预排10.5s；`MUSIC_LOOK=2.5`、`MUSIC_PRIME=10.5`、200ms timer；voice 切换 .3~.5s；`day` 用 low-shelf 190Hz −5.5dB / high-shelf 2200Hz +2.5dB 调亮；`near` 量化 .05，仅影响 ghost 层 gain `(0.5+1.0*near)` 与 scene 微压。
- **场景层**：12 首 `SCENES`（mill/mall/community/school/hospital/hotel/funeral/qizhong/huanggang/gujie/subway/hub），每首自带 bpm、root、scale、主奏音色、lead/bass/和声 pattern；总结见 README。仅音乐稳态 RMS .0117~.0306、peak(pre-master) .083~.156；12 行（dom/low/cv/rms）全唯一。`day` 实测 mill 夜 .1206/.0306 → 日 .0754/.0183（post）。
- **鬼层**：`GHOST_STEP`/`GHOST_GAIN` 各11；仅鬼层 post-peak .113~.291、RMS .012~.028，11 个主频/低频/节奏签名全 unique；整混 near0→near1 的 11 鬼 RMS 都上升 .0025~.0118。
- **hunt 层**：`HUNT_STEP`/`HUNT_CFG` 11 套不同 root、低音型、kick、不协和弦与音色；仅 hunt 层 post-peak .143~.238、RMS .029~.037；整混 explore(near1)→hunt 在 11 鬼全上升（.0214~.0320 → .0292~.0374），节拍明显改变。scene 层在 hunt 降至 .22，attack .17，candle+ .10。
- **attack**：`mAttackStinger(kind)` 11 套；进入 attack（或 attack 换鬼）触发一次；stinger 长 .746~.851s，post-peak .180~.315；整混 attack peak .201~.342，命中段 RMS .050~.090，attack→hunt 自然回落；同状态重复调用节点增量为0（不重触发）；共用低频余震拖尾。
- **candle**：暖管风琴/远钟/低频 + 火苗噼啪，仅烛层 peak .1354 / steady RMS .0219 / dom150；candle 开启时 sceneT/huntT 大压（hunt+ku RMS .0336→.0224），candleT=1.2；explore+ku near1 关→开 .0276→.0237、低频占比 .246→.518、dom110→150。
- **ending**：远钟+低音管风琴+稀疏钟，仅层 peak .0973、early RMS .0287、steady .0165、dom62；off 1.2s 归零；rapid 12 连切 peak .3445、0 clip；init 前调用已记忆；`getMusicState` keys 严格 `{mode,scene,ghost,candle,day}`；同状态 200 次幂等。
- **最坏叠床**（tension1.4 + other ambience + fog + 旧声/音乐）：床基线 post .1986；旧声最坏 .7421；explore+knife_cut+hit **.8025**（全程最高）；hunt+strike+clock_big .7179；hunt→attack+strike+clock_big .7575；全部 post-master < .9，0 个 ≥.9，0 个 ≥.999；音乐 pre-master 最大 .4026 ≤.55。
- 游戏钩子：`game.js` 每帧在 `update` 末尾（tick 后）`A.setMusic({mode: hitFx?'attack':(gm hunt/attack?'hunt':'explore'), scene:state.scene||'mill', ghost:state.ghostKind, candle:E.candleActive(state), day:state.env.daylight, near:clamp(1 - f.d/440,0,1)})`；`onEnding` 发 ending；`openMenu/openCases/openItemsPage/openProfilePage` 发 hub；`prepareRun` 重置 preFx/seenPreSeq。`playHubMusic` 打开任何主页面都切回 hub。
- E2E 音乐断言：初始物品页 `mode:hub`；进 qiao 本 `mill/qiao/explore`；点红烛→`candle:true`，吹灭→false；ying 前兆时 `mode:hunt`，命中时 `mode:attack`；守夜结算 `mode:ending`。

### 回归 v4.3

- `node tools/smoke.mjs`：**511 / 0**（v4.3.1 最终值，见下节）
- `node tools/e2e.mjs`：**87 / 0**（v4.3.1 最终值，见下节）
- 视觉：`review-v3-evidence/after-v43-*.png`（常态可见敲门鬼、哭坟起哭前兆、鬼婴背后扑击前兆、隐形咳嗽鬼、一档鬼眼揭示）。
- 隔离 Chrome profile，不动真实用户存档；`review-v43-runtime` 已清理。

---

## v4.3.1 更正：袭击重新无声无息（2026-12-22，用户澄清）

### 用户澄清

> “不不不，我要的就是袭击无声无息，这样才好凸显出鬼的恐怖。”

v4.3 初版把上一句“很多鬼的袭击都是无声无息的，这点注意一下”误读成投诉，加了一整套前兆系统；实际这是想要的效果。更正原则：**可见性与配乐保留；所有攻击预警撤回；只保留规则本身的现象声，不是袭击倒计时。**

### 撤掉的东西

- 删除 `engine.notePre()` 与全部调用、`state.preSeq/lastPre`；删除 `game.preFx/seenPreSeq`、`drawPreFx()`（顶部短句/边缘三重楔形/方向弧/红边脉冲）及渲染调用、debug 中的 `preFx/preSeq/lastPre`。
- `startHunt`：去掉 `windGraceT=0.62`、`ui.sfx('windup')`、`ui.shake(4,.35)`；只设 hunt 状态。huntStep 去掉 grace 的 speed=0、`windGraceT<=0` 命中限制、160px pre 块；恢复 `dP<46` 即 hit。hunt 起始前不再有任何可听/可看预警。
- 无头鬼影：windup 恢复 0.34s，去掉 `pre_ying`/文字；保持背后模式（回头会取消）。
- 哭坟鬼：去掉起哭/入圈两层 pre_ku/弹字；只保留哭声圈视觉与侵蚀/1.25s 后起追。
- 鬼绳：去掉绳套落地声与踩中 pre_sheng；踩中直接 startHunt（无预警）；命中才 strike_sheng。
- 敲门鬼：敲门恢复 `ui.sfx('knock'); ui.shake(1.5,.35)`（规则本身的声音），不再用 pre_qiao/弹字；被听见后的追杀不预热。
- 镜鬼：去掉 55% 时限 pre_jing 与 watchWarned。
- 鬼婴：删除 `pounceT=0.58` 起手、pre_guiying；恢复“背后 82px 内同帧 hitPlayer”；正面/鬼眼仍让它不动。
- 鬼差：去掉落单 pre_guicha。
- 鬼画：去掉 0.35s/3.2s 两层 pre/警告；直视照旧静默涨侵蚀（只保留视觉覆盖/红边等既有氛围）。
- 咳嗽鬼：起咳用 `pre_kesou` 作为**咳嗽本身** + 弹“咳嗽了两声”（规则事件，不是攻击预警）；咳时动了恢复 `ui.sfx('creak')` + startHunt，不再 pre；“听见了”的提示也不再加。
- 拍肩鬼/鬼叫名：保留规则事件本身——拍上肩 `ui.toast('肩膀一沉——')` + `pre_paijian` + 手搭肩视觉；叫名 `ui.sfx('pre_jiaoming')` + “有人在叫你的名字……”+叫名状态。它们不是攻击前倒计时。
- `game.update` 的配乐映射改为：
  ```
  recentHit = state.lastHit && (state.t - state.lastHit.t) between 0 and 4.5
  hitFx ? 'attack' : ((recentHit && (gm==='hunt'||gm==='attack')) ? 'hunt' : 'explore')
  ```
  挨打前即使鬼在 hunt 也沿用 `explore`（本场场景+该鬼主题，随 near 变清楚），不提前切追逐/袭击层；**命中那一瞬** `attack` stinger + 命中演出；挨过第一下、它还在追才 `hunt` 追逐层。音乐仍承担“袭击音乐”，但不做提前昭告。`setMusic`/`getMusicState` 接口与 12 场景/11 鬼/11 hunt/11 stinger/candle/ending 全部保留，实测数据不变。
- 个人资料操作说明改为：「袭击本身是无预兆的：没有 pre 音、没有弹字、没有起手硬直，它动手只会在命中的那一瞬间发生……规则本身的声音仍保留（敲门、叫名、咳嗽、拍肩、哭声、画框），那是在提醒你它正在触发规矩，不是攻击倒计时。」
- 保留 v4.3 的可见性修正：9/11 常态可见、只剩鬼叫名/咳嗽鬼隐形、一档鬼眼揭示、持刀 medium；`seeModes` 与相关 E2E 全部保留。

### 回归（v4.3.1）

- `smoke.mjs`：**511 通过 / 0 失败**。把旧 pre 断言改成反向：11 鬼追到命中前无任何 `pre_` 音、命中才 `strike_<kind>` 且写 hitSeq；鬼婴背刺 0.10s 内同帧命中且无 pre_guiying；鬼绳踩中直接 hunt 且无 pre_sheng，撞上才 strike_sheng；其余规则提示测试改用 toast/事件声（敲门 knock、叫名、拍肩、咳嗽）。
- `e2e.mjs`：**87 通过 / 0 失败**。E2E5：命中前 0.13 秒 `preFx` 不存在、无 `pre_` 音、HP100、音乐仍 `explore`；命中瞬间才 `strike_ying` + `hitFx` + `attack` 音乐；命中后仍 hunt 且 4.5 秒内刚挨过打（recentHit）才切 `hunt`。其余可见性/配乐/成长断言保留。
- 视觉证据保留：`after-v43-normal-visible-qiao.png`、`after-v43-hidden-kesou.png`、`after-v43-kesou-eye1.png`。原 `after-v43-prewarn-*.png` 属于中间态，已删除，不再引用。

---

## v4.4 鬼眼档位 → 侵蚀（界面可见化 + 单一来源）

- 引擎新增 `eyeDrain(state, lv)`：该层每秒侵蚀 = `EYE_LEVELS[lv].cost × diffOf(state).eye × (state.fused ? 0.5 : 1)`；`tick` 改用它，界面也用它（不再各写一份公式）。
- HUD `#eye-ind`：睁眼期间追加「· 侵蚀 +x.x/秒」（五~八层控制时间里仍显示「控制 Ns」）。
- 选层轮盘：每层标签下加「+x.x/秒」；轮盘中心显示所选层的侵蚀；提示条改为「已死机 · 侵蚀减半 / 未死机 · 可选一至 N 层 · 层数越深侵蚀越快 | 五层起先 5 秒不涨 | 点按 Q 闭眼」，提示条加宽到 388。
- 个人物品页（鬼眼成长卡）与个人资料页（死机成长）补上 8 档每秒侵蚀表与难度系数。
- 测试：smoke 511 → 516（+2.36 五条）；e2e 87/0 不变。

---

## v2 商场版同步到 v4.4（随机商场 + 鬼眼档位侵蚀可见）

- v2 不再单独维护旧引擎：整目录与 v3 同一套 v4.4 代码（engine / game / world / audio / ghostart / sprites / style / smoke / e2e），差异只有三处：
  1. `index.html` 的 `window.MR_SCENE_LOCK = "mall"`（所有单子都去福仁商场）；`SITE / CASE_NAME` 与界面文案换成商场（福仁商场 / 三层珠宝柜台 / 珠宝柜台 / 服装区 / 仓库 / 配电间 / 员工休息室）。
  2. `js/world.js`：`tplId === 'mall'` 也走随机生成器 —— 新增 `MALL_NAMES` 名牌池（hall/jewel/shelf/electronics/fitting/warehouse/office/power/locker/security），`assignMillThemesNames` 按 `mallStyle` 分流：大房 → 珠宝 / 服装 / 电器柜台铺（轮转），其余房 → 仓库 + 随机 office/power/locker/security/fitting，多出来的房间补 hall/shelf/jewel/electronics/fitting/security；原来的固定 12 铺模板被替换成 `millLayout()`。
  3. `js/engine.js` 的 `OMEN_INFO` 触发物名改成商场味（试衣人台 / 靠柜脚的纸钱 / 线轴 / 商场广播 / 旧制服椅背 / 通风口 / 旧扶梯…）。
- 测试：smoke **523 / 0**（v3 516 + 新增 2.37 七条：24 个 seed 的商场 4~9 间整图连通、至少两间柜台大铺 + 一间中庭、名牌不重名、格局不重样、同 seed 可复现、门 ≥3、笔记/NPC/回收物/人台都落在地板上）；e2e **87 / 0**（把 mill 的那几条断言换成 mall：进入随机商场 4~9 间 + 至少两间柜台大铺、换 seed 换商场、配乐 mall + qiao）。
- 浏览器实测（v2 首屏 → 选单 → 进商场）：标题/主菜单/案件卡/结算全是福仁商场文案，0 处“纺织/车间”；进 B 级单得到 5 间（钟表眼镜柜 / 童装区 / 更衣室 / 一层大厅 / 杂物间），门 7、窗 5、层数正常，0 报错。

---

## v4.5 贴回原著：看不见鬼 · 关押流程 · 难度上调

- **可见性**（`game.js`）：`GHOST_REAL_OBJECT = { sheng, guihua }`；`ghostSeeModeFor` 返回 `real / eye / medium / none`（`revealT` → real；`eyeLevel ≥ 1` → eye；烛火 128+22px 内 → real；`knifeEquipped` → medium；被钉 / 被定死 → real；否则 none）。`drawGhostWorld` 在 hunt/attack/pinned/trapped 分支先判 `sm`：`none / eye` 直接 return（红影归鬼眼视野），`medium` 无 knifeSight 也 return。
- **凭据**（`engine.js`）：`INSIGHT_NEED = 2`、`state.insight`、`gainInsight(state, ctx, ui, n, src)`；`hitPlayer` / 尸检 / 笔记 各 +1，鬼镜 / 人皮纸 +2；删掉旧的命中 / 笔记三张 / 尸检两处直接 `learnGhost` 的路径（盯 0.8 秒、柴刀两刀仍直接看透）。
- **棺材钉**（`useItem(2)`）：加 `nailWin = staggerT ≥ 0.3 || trapped || trapT>0 || eyeLevel ≥ 5`（哭坟鬼：`!cryOn`）；`PIN_TIME 15 → 7`、`NAIL_RANGE 96 → 92`、`S_PIN_BREAK 5 → 2.4`；去掉顶部对 trapped 的拦截。
- **黄金盒**（`useItem(3)` + `tick`）：`BOX_RANGE 90 → 78`、`BOX_HOLD = 0.75`、`state.boxCharge / boxBy`；只接受 pinned / trapped；`tick` 每帧核对仍被钉 / 定住且贴得够近，否则清零并提示扣空（盒不消耗）；删掉 stagger 直接扣盒分支。
- **数值**：`REGEN 0.9→0.45`、`GHOST_SPEED 118→132`、`HUNT_TIME/HUNT_SPEED 8.5/178→10.5/190`、敲门 202/12s/1.15s、镜鬼 212/11s/1.2s、`CANDLE_SECONDS 120→75`、`candleWard 0.026→0.034`、`hitPlayer 36×hunt×0.85+8`。
- **UI**：`itemDesc` 全部重写、出勤须知 +2 行、`怎么钉 / 怎么盖` 整段重写、`tk-desc`、`archive` 推演凭据 n/2、`updatePrompt`（框定窗口提示 + 蓄力提示）、`nailWindowNow()` 助手。
- **测试**：smoke 523 → 549（30 处旧断言按新数值重写 + 2.38）；e2e 87/0（seeModes / dismissGhost 蓄力等待 / 关掉触发物 + hitCool 防打断）。

---

## v4.6 鬼眼叠加 + 道具快捷（v2）

- **引擎**：`LEVEL2_T..LEVEL8_T` 1.1/2.4/3.6/4.8/5.8/6.8/7.8 → 0.6/1.2/1.8/2.4/3.0/3.6/4.2（0.6 秒多睁一只）；新增 `eyeStackStart(state, ui)`（闭着就睁第一只；已锁住就 un-fix 并把 eyeHoldT 接到当前重数阈值，接着叠）与 `eyeStackStop(state, ui)`（`eyeFixed=true; eyeFixedLv=eyeLevel`，眼睛仍睁着、按该重扣侵蚀）；`openEyeAt/closeEye/setEyeHold` 保留给旧测试与回溯后跳层。tick 不变（eyeHeld && !eyeFixed 时按 eyeHoldT 加深，过层 `ui.sfx('eye_up')`；≥5 层给 ctrlT）。
- **game 输入**：删掉选层轮盘（`openEyeWheel / confirmEyeWheel / updateEyeWheelSelection / releaseQ / drawEyeWheel`）；`q` 按下 `qDown=true`，update 里 `qHoldT ≥ EYE_TAP_T(0.22)` 才 `qStacking=true; E.eyeStackStart`；`Q` 松开：`!wasStack` → `closeEye`（点按全闭），否则 `eyeStackStop`（锁住）。`ui.sfx` 捕 `eye_up/eye_on` → `eyePopT[lv]=0.35` + `stackFx.push({t,lv})`。
- **game 道具**：`itemSel`（`CYCLE_SLOTS 1..12`，`SLOT_DOM / SLOT_KEY` 映射）、`itemCountOf/useItemSlot/cycleItem/bestItemSlot`；滚轮（window wheel，非 overlay）与 `[ ]` 切、`space` 用、无交互时 `E` 用、无刀时画布左键用、右键 `bestItemSlot()` 一键用；数字键 / `-`/`b`/`c` 走 `useItemSlot(slot, true)`；update 里 `itemSelManualT` 过后按 `bestItemSlot()` 自动跟随（空手 / 盒·钉·符 高优先情境）。HUD：`EL` 格子 `.sel` 高亮、`#item-cur` 一行说明；CSS 加 `.slot.sel`、`#item-cur`。
- **画面**：`drawAfterLight` 鬼眼段加叠加小眼睛（`lv` 只，沿弧排开，弹出缩放+红晕）、叠层红环（第 2..lv 圈）、`stackFx` 飘字「N重 · 鬼眼」；HUD `eye-ind` 改「● N重（n/上限）· 侵蚀 +x/秒（· 还在叠…）」；顺手补回被误删的 `drawAttackFx()`（`GA.drawAttack(vctx, hitFx, VW, VH, time)`）。
- **文案**：出勤须知、个人资料操作 / 鬼眼段、个人物品成长段、index.html 标题键位与底部提示全部改成「按住 Q 叠鬼眼 / 滚轮 [ ] 换道具 / 空格用 / 右键最顺手」。
- **测试**：smoke v3 542→553 / v2 549→560（2.1 等 10 处按 0.6 节奏重写 + 2.39 十一条）；e2e 87→93（E2E3 改写 + 8 条道具快捷）。

---

## v4.7 第一人称 3D（v2）

- 新增 `js/fp.js`：轻量 2.5D 光线投射（480×270 内部 → 最近邻放大到 960×540）。材质格（Uint8Array）由 `world.grid` + 墙体主题 + 家具 / 门 rect 生成（`setWorld`），每帧 `syncDoors` 同步门开合；逐列 DDA 写墙（含侧面暗化）+ 逐行地板 / 顶棚；精灵用相机平面变换后按列 `drawImage` 并比 `zbuf` 裁剪；光照 = 环境 + 手电光锥 + 鬼烛圈 + 灯池格 + 眼睛适应近光 + 鬼眼场合（红染 + seeR 限制）/ 里世界近黑 + 距离雾；后处理 = 颗粒 overlay / 扫描线 / 暗角 / 鬼眼红染 / 叠眼小眼睛与飘字 / 烛光 / 低血红边 / 准星 / 手电失灵压暗。鬼贴图由 `GHOSTART.drawFigure` 现画再 trim（正常 + 红影）。
- game.js：`FP_ON`（`window.MR_TOPDOWN` 可关）、`fpYaw`、Pointer Lock（`pointerlockchange` → `fpLocked`）、`onMouseMove` 累加 `movementX * 0.0024`、未锁定时退回旧的“鼠标相对 cam”指向；`state.aim = fpYaw`；移动向量按 `fpYaw` 旋转；`render()` 顶部分支走 `MR.FP.render` + `drawTimeStopFx/drawRewindFx/drawAttackFx`；canvas mousedown：未锁定左键（没握刀）→ requestPointerLock，握刀 → 挥刀；暂停时自动 `exitPointerLock`；`__mrDebug` 加 `yaw/fpLocked/fpOn` 与 `setYaw`。
- index.html：`<script src="js/fp.js">` 在 game.js 之前；标题键位与底部提示改成第一人称说明。
- 测试：smoke v3 553 / v2 560 不变；e2e v3 / v2 各 93 / 0（两处小适配）。

---

## v4.8 真 3D（WebGL / Three.js r147）

- `lib/three.min.js`（607 KB，MIT，拷自 think/minecraft-web/lib）+ `js/fp3d.js`（`MR.FP3D = { available, setWorld, render }`）。`fp.js` 增 `getLib()` 暴露纹理（ImageData→CanvasTexture，NearestFilter + sRGB 编码）与精灵 canvas、M 编号、themeWall/themeFloorTex。
- 场景：`buildWorld` 遍历 grid：地板/顶棚/四面墙 quad 按材质批成 BufferGeometry（Batch.quad）；家具 ent → BoxGeometry（高度表 FURN_H）；door → pivot Group + 门板（open 目标角 1.25 rad，每帧 lerp 0.22）；exit → 发光 Plane + 绿色 PointLight；decor lamp → lampPos 列表。`clearGroup` 每次换图时 dispose。
- 光：AmbientLight（day 0.72 / night 0.27 / eye 0.55 红 / disor 0.09 暗红）；SpotLight 挂 camera（intensity 3.4×flashK）；PointLight 鬼烛（1.7×flick）；6 盏 PointLight 灯池（最近灯位）；FogExp2 随状态改色/密度。`lightAtPx` 给非自发光精灵算亮度→material.color。
- 精灵：双池（吃雾 / 不吃雾 self），每帧按同一套 collect 规则（ents / npcs / mannequins / ghost(seeMode)）复用 THREE.Sprite。
- index.html：`<canvas id="gl">` 在 `<canvas id="game">` 之前；#game 透明只画 2D 后处理；CSS `canvas#gl` 默认 display:none，3D 时 block。
- game.js：`FP3D_ON`、`?fp2d=1` 支持、`fv.pitch`、`fpPitch` 由 movementY 控制、render 三层回退。
- 测试：smoke 不变；e2e 用 `?fp2d=1` 跑（软件 WebGL 太慢），93/0 ×2；真浏览器 3D 截图核过 v2 / v3。

---

## v4.9 画面大修（fp3dtex.js + fp3d.js 布景 / 光影）

- 新增 `js/fp3dtex.js`（`MR.FP3DTEX`）：`wall(id) / furn(id, 'face'|'side'|'top') / floor(theme, mill) / ceil(mill) / door(id, 'face'|'side') / decal(kind) / poster(i, mill) / lampOff() / glow()`，全部 256×256 Canvas 程序生成并缓存。
- `fp3d.js`：`texHi`（Linear + mipmap + anisotropy 8 + sRGB）；`MeshStandardMaterial`（粗糙度 / 金属度按材质）；Batch 增加踢脚线 `skirtB`、门框、Poster `posterBatches`、旧灯盘 `deadB`、管线 `pipeB`（仅 mill）；家具 BoxGeometry 用 6 面材质数组（长边方向决定 face 在哪两面）。
- 灯光：`AmbientLight` + `HemisphereLight` + 白天 `DirectionalLight`；手电 `SpotLight` 开 `castShadow`（`PCFSoftShadowMap` 1024，墙 / 地 / 家具 `receiveShadow`，家具 / 门 `castShadow`）+ `spotFill` 弱补光 + 相机上的 `nearLight`（眼睛适应）；吸顶灯 = 发光灯板 + 加色 `Sprite` 光晕 + 7 盏 `PointLight` 池。
- 渲染值：夜 amb 0.10 / hemi 0.30 / near 0.52 / spot 3.9 / lamp 0.78；昼 amb 0.40 / hemi 0.62 / dir 0.55 / lamp 0.30；鬼眼 amb 0.40 偏红 / hemi 0.42 / lamp 0.20；里世界 amb 0.06 / hemi 0.10。
- 精灵贴图 `texOfCanvas` 改线性 + mipmap。
- 测试：smoke 553 / 560，e2e 93 / 93（2.5D 路径未变）；3D 画面真浏览器截图核对，console 0 报错。

---

## v5.0 画面 / 听感大修

- 新增 `js/fp3dpost.js`（`MR.FP3DPOST.create(renderer, THREE, W, H)` → `{ render(scene, camera, params) }`）：rtScene(DepthTexture) → bright → 半分辨率 blur ×2 → 1/4 blur ×2 → composite（色散 / 鬼眼揉动 / 停时回溯袭击撕裂 / 远景 DOF / 泛光 / 鬼眼压红 / ACES + sRGB / 调色 / 烛光 / 危险红边 / 暗角 / 颗粒 / 扫描线）。
- `fp3d.js`：`post` 管线、手电锥体 `coneMesh`、浮尘 `THREE.Points`（shader 里按视锥/距离/烛光算亮度）、`set = { fov, exp, bloom, quality }` 与 `applySettings`、`collectTasks` 分片预热 + `#gl-load` 进度遮罩、`revealT` 现身演出、`camPush` 推镜、顶点 AO（Batch.quad 的 c0..c3）、精灵 sy/ox/oy/flash。
- `fp.js`：`figureSprite(kind, red, mode)` / `figureFrame`、`makePerson(o, pose)` 三帧、`getLib()` 多 `figureFrame / figureSprite` 并带 `spr.personF`。
- `audio.js`：Convolver 混响 + send、`setListener / play3D / setVitals / setVolume`、`footstep(mat, t)` 四材质、`paper` / `stamp`。
- `game.js` / `index.html`：设置面板（`mr_settings_v1`）、`fv.fx / fv.camPush`、`A.setListener / A.setVitals / A.play3D / A.play('paper'|'stamp')`；e2e 袭击音钩子同时包 `play3D`。
- 测试：smoke 553 / 560、e2e 93 / 93。

---

## v5.1 真 3D 比例 + 第一人称手部 + 鬼烛音效

- `fp3d.js`：`WALL_H = 1.6` / `EYE = 0.82`；墙分两段（0..1 原贴图 + 1..WALL_H `wallUpperMat`），四个方向的墙 UV 修正为 v=0 在脚底；`FURN_H` 加高；门 `dh 1.42` + 门楣；灯盘 / 管线 / 标语 / 踢脚线 / PointLight 高度跟着抬。
- 第一人称：`vmGrp`（挂 camera）含 `vmTorch`（手电）/ `vmKnife`（柴刀，跟 `st.knifeSwingT` 挥）/ `vmCandle`（红鬼烛 + `vmFlame` Sprite），行走摆动来自位移；材质 `MeshBasicMaterial` 深色。
- 脚底投影：`shPool`（PlaneGeometry + 径向渐变贴图），desc 里带 `sh` 的精灵在地上加黑椭圆。
- 音频：`ignite` 加重、`candle_out`、`setCandle(on)` 持续火苗层（在 setVitals 的 60ms 调度里抖动）；`game.js` 每帧 `A.setCandle`，candleOn 掉线播 `candle_out`。
- 测试：smoke 553 / 560、e2e 93 / 93。

---

## v5.2 比例 / 柴刀 / 鬼烛 BGM / Q 轮盘 / 跳跃·奔跑·暂停

- `fp3d.js`：`WALL_H 1.85`、`EYE 0.9`、`FURN_H` 上调、门板 `dh 1.58` / 门柱 `jh 1.6`；精灵尺寸全套缩小（活人 0.5×1.02、鬼 1.14、假人 0.46×1.0、尸体 0.9×0.45 …）；`fv.jump` → 相机 / 浮尘 / 烛光高度；媒介冷白高亮 + `medWorld` 屏幕投影标签；`vmKnife` 三段挥刀动作 + `vmSlash` 加色刀光。
- `game.js`：Q → 道具轮盘（`wheelSlots/wheelPick/renderWheel/openWheel/closeWheel` + `#itemwheel` DOM），鬼眼改 G（`qDown/qHoldT/qStacking` 变量沿用）；空格跳跃（`jumpZ/jumpV`）、Shift 奔跑（238）、Esc 暂停菜单（`pauseOpen / ensurePauseDom / openPause / closePause`，`isPaused` 计入）、`pointerlockchange` 自动弹菜单；`knifeSight` 280→430 且不再要求 los；`fv.jump`。
- `audio.js`：`jump / land`、`mCandleStinger`（点燃起势）、`mCandleStep` 16 步换和弦、`attackT` 修正、`debugMusic()` 调试口。
- 测试：e2e 改 G / 道具条文案，93 / 93；smoke 553 / 560。

---

## v5.3 界面减负 / 鬼眼回 Q / 携带上限 / 世界放大

- `game.js`：隐藏 `#items / #item-cur`（注入 style）；`#passivebar`（娃娃/鬼瓷/烛/刀/八音盒）；`tabDown/tabHoldT/tabWheel` + `tabRelease()`（长按 0.2s 开轮盘、短按档案）；Q 短按 = `openEyeAt(lastEyeLv)` / `closeEye` + `eyeLockT = 1.8 + 0.24*lv`，长按 = 叠层；G 取消；`GRADE_CARRY` 携带上限（C6/B5/A4/S3，优先序带入）；`commitRunInventory` 只写回带进去的 key；步速 244 / 345。
- `fp3d.js`：`WS = 1.45, TP = 32*1.45`（所有 /T 改 /TP、dsc.x*T → *TP）、`WALL_H 2.25`、`EYE 0.95`、`FURN_H` 上调、门 `dh 1.74 / jh 1.78`、标语 / 出口牌 / 浮尘盒尺寸上调、精灵尺寸回调（人 0.56×1.14、鬼 1.26、假人 0.5×1.1、尸体 0.98×0.5 …）。
- `tools/e2e.mjs`：C 级测试单、携带上限断言、道具栏→被动条断言、Tab 文案、回气清零；鬼眼按键回到 Q。
- 测试：smoke 553 / 560；e2e 91 / 91。

---

## v5.4 3D 低模人物 / 鬼影体 / 轮盘顺滑

- 新增 `js/fp3dchar.js`（`MR.FP3DCHAR = { build(kind, opts), update(obj, t, dt, opts), dispose(obj) }`）：人形 / 假人(可选无头) / 尸体 / 鬼影体(11 种 cfg：h / w / hunch / arm pose / rope / mirror / hat / mouth / frame)；单位几何体缓存 + `M(hex, rough, metal, emis)` 材质缓存（linear 转换 × 0.46 压暗）。
- `fp3d.js`：`charGroup / charObjs / useChar()` 缓存复用；NPC/mannequin/corpse 不再进 Sprite 池（`add` 允许只有 `sh` 的影子条目；Sprite 池 `if (!dsc.cv) continue`）；鬼 `ghostBody` 跟随 / 朝向 / 缩放 / 可见性；`clearGroup` 清人物。
- `game.js`：轮盘重写（`wheelBuildDom / wheelPaint / wheelShow`，CSS 过渡、错开淡入、回滞 12%、滚轮旋转选择、`ui_tick` 节流）。
- `audio.js`：`ui_tick`。`index.html`：加 `js/fp3dchar.js`。
- 测试：smoke 553 / 560、e2e 91 / 91。
