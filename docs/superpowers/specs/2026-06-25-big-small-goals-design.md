# 大目标 / 小目标 重构设计

## 背景

当前目标按 `level` 字段二分为「短期目标 / 长期目标」，这是一个时间维度的标签，对用户没有任何结构性约束意义 —— 一个长期目标可以拆成多个短期目标，也可以直接挂任务，结构混乱。

用户希望换成**「大目标 / 小目标」**的分类，其本质是**「是否还需要继续拆解」**：

- **大目标 (big)** —— 宏观、需要继续拆解成小目标
- **小目标 (small)** —— 已经拆到底、可以直接拆任务去执行

这其实回归到一个清晰的「大目标 → 小目标 → 任务」三层结构，但去掉了「子目标」这个术语（小目标就是子目标）。

## 设计目标

1. 列表页和详情页**分页展示**（不再左右分屏）
2. 严格的层级约束：大目标只能拆小目标；小目标只能拆任务
3. 大目标详情页以**拆解**为核心；小目标详情页保持现状
4. `level` 字段值与 UI 文案对齐（big/small）

## 详细设计

### 领域模型：严格三层

| 实体 | 可拥有的子项 | 可关联的任务 | 可有的里程碑 |
|---|---|---|---|
| **大目标** | 仅小目标 | ❌ 禁止 | ✅ 可有 |
| **小目标** | ❌ 禁止 | ✅ 可有 | ✅ 可有 |
| **任务** | — | — | — |

**强约束（前端 + IPC 双重校验）：**

- `goals:create / goals:update`：
  - 若 `level=big` 且 `parent_id` 指向一个小目标 → 拒绝
  - 若 `level=small` 且 `parent_id` 指向一个小目标 → 拒绝（小目标不能有子目标）
  - 若 `level=big` 且已有任务直接关联 → 拒绝（大目标不能直接挂任务）
  - 若要把一个已有小目标的大目标改成 `small` → 拒绝（除非先把小目标移走/删除）
- `tasks:create / tasks:update`：
  - 若 `goal_id` 指向一个 `level=big` 的目标 → 拒绝

### Schema 与数据迁移

**Schema 修改**：`goals.level` 的 CHECK 约束改为 `CHECK(level IN ('big','small'))`，默认值 `'big'`（创建大目标更常见）。

**迁移函数** `migrateGoalsLevelV4(db)`，沿用现有 v3 的 pattern（`PRAGMA table_info` 探测 → 重建表）：

- 把 `level='short'` → `level='small'`
- 把 `level='long'` → `level='big'`
- 历史无 level 的（已迁移但默认值）按 `big` 处理

注册到 `runMigrations()`，紧跟在 `migrateGoalsLevelV3` 之后。

### 进度规则（不变）

仍然是纯手动 `current_value / target_value`：
- 大目标：`target_value` 通常较大；可手动记录进度（如 1000 道题），也可以留空
- 小目标：`target_value` 通常较小；可手动记录，也可以留空
- 任务完成后 `parent_increment` 加到父目标（**小目标**）的 `current_value`

> 注：大目标不直接关联任务，所以 `parent_increment` 不会再加到大目标上 —— 但大目标仍可以手动设 target/current 来看宏观进度。后续若想做「大目标进度 = 子小目标进度汇总」，是独立需求，本设计不做。

### 路由：列表页 / 详情页分页

新增路由：

| 路径 | 页面 | 说明 |
|---|---|---|
| `/goals` | `GoalsListPage` | 大目标网格，占满整个内容区 |
| `/goals/:id` | `GoalDetailPage` | 单目标详情，根据 level 渲染大/小两种布局 |

侧边栏「目标」入口仍指向 `/goals`。`GoalsPage`（旧）拆成 `GoalsListPage` + `GoalDetailPage` 两个组件。

### 列表页布局（`GoalsListPage`）

- 顶部：标题「目标」+「新建大目标」按钮
- 主体：响应式卡片网格，每张大目标卡片显示：
  - 进度环（color）
  - 目标标题
  - 描述（截断）
  - 子小目标数量 / 里程碑数量
  - 截止日期
- 空态：保持现有 `Empty` 组件风格
- 顶部若需筛选可后置（YAGNI）

### 详情页：两种布局

返回导航：
- 大目标详情：顶部有「← 返回目标列表」
- 小目标详情：顶部有面包屑「← [大目标标题]」（点击回到父大目标详情）

#### 大目标详情页（`GoalBigDetail`）

模块顺序：
1. 顶部导航（返回列表）
2. 头部卡片：颜色点 / 标题 / 描述 / 编辑·删除按钮 / 日期 / 任务统计（汇总子小目标）/ 进度环 + target/current
3. **子小目标卡片**（核心模块）：网格或列表展示所有 `parent_id = this.id` 的小目标，每个可点击进入；右上「新建小目标」按钮（默认 `parent_id=this.id, level='small'`）
4. 里程碑卡片（保持现有逻辑）

#### 小目标详情页（`GoalSmallDetail`）

模块顺序：
1. 顶部导航（面包屑回到大目标）
2. 头部卡片：颜色点 / 标题 / 描述 / 编辑·删除按钮 / 日期 / 任务统计 / 进度环 + target/current
3. 里程碑卡片
4. 关联任务卡片（保持现有逻辑，含 `parent_increment` badge）

### 新建/编辑对话框

- `GoalDialog` 加 `defaultParentId?: number | null`，**level 由 parent 隐式决定**：
  - `parent_id=null` → 顶级 → level 强制为 `big`
  - `parent_id=<某大目标>` → level 强制为 `small`
- 新建大目标：列表页点「新建大目标」→ `defaultParentId=null`
- 新建小目标：大目标详情页点「新建小目标」→ `defaultParentId=大目标.id`
- 对话框去掉 Level 单选，改为根据 parent 显示「大目标」或「小目标」只读 chip
- 父目标下拉只列大目标（避免选到小目标做父，违反约束）

### TaskDialog 改动

- 关联目标选择器只列出**小目标**（不是所有 goal）
- 即 `goals.filter(g => g.level === 'small')`

## 待修改文件清单

| 文件 | 改动 |
|---|---|
| `electron/main/db/schema.ts` | `goals.level` CHECK 改为 `('big','small')`，默认 `'big'` |
| `electron/main/db/index.ts` | 新增 `migrateGoalsLevelV4`，加入 `runMigrations` |
| `electron/main/ipc/goals.ts` | create/update 加层级约束校验 |
| `electron/main/ipc/tasks.ts` | create/update 加 goal_id level 校验（拒绝 big） |
| `src/shared/types.ts` | `GoalLevel` 类型改为 `'big' \| 'small'` |
| `src/components/goals/GoalDialog.tsx` | 支持 defaultParentId；parent 决定 level |
| `src/components/tasks/TaskDialog.tsx` | 关联目标下拉只列 small |
| `src/pages/GoalsPage.tsx` | 拆为 `GoalsListPage`（列表）+ `GoalDetailPage`（详情）两个文件 |
| `src/router.tsx` | 新增 `/goals/:id` 路由 |
| `src/lib/utils.ts` | `GOAL_LEVEL_LABELS` / `GOAL_LEVEL_HINTS` 文案改为大/小目标 |
| `src/stores/goalStore.ts` | 移除 `selectedId` 选中态（由路由参数驱动） |

## 实施顺序

1. DB：schema 改 + 迁移 v4
2. IPC：goals/tasks 加层级校验
3. Types：`GoalLevel` 改值
4. UI 文案：utils 常量改文案
5. GoalDialog：defaultLevel + 联动
6. TaskDialog：关联目标过滤
7. 路由：列表页 / 详情页拆分
8. GoalsListPage：网格布局
9. GoalDetailPage：大/小两种布局组件
10. typecheck + 启动验证

## 验证清单

- [ ] 启动无错误，goals.level 已迁移为 big/small
- [ ] 现有 long 目标自动变 big，short 自动变 small
- [ ] 列表页只显示大目标（顶级）
- [ ] 点击大目标 → 进入大目标详情页
- [ ] 大目标详情页有「返回列表」按钮
- [ ] 大目标详情页有子小目标网格 + 里程碑，无关联任务
- [ ] 大目标详情页点「新建小目标」→ 默认 parent=当前，level=small
- [ ] 点击小目标 → 进入小目标详情页
- [ ] 小目标详情页有面包屑回到大目标
- [ ] 小目标详情页有里程碑 + 关联任务，无子目标模块
- [ ] TaskDialog 关联目标下拉只列小目标
- [ ] IPC 校验：尝试给大目标挂任务 → 报错
- [ ] IPC 校验：尝试给小目标加子目标 → 报错
- [ ] 大目标已有的小目标编辑成 big 时,若它有小目标子项,被拒绝

## 非目标（Out of Scope）

- 大目标进度自动汇总子小目标进度（暂不做）
- 拖拽重排大小目标
- 大目标跨日期统计（如本月完成多少小目标）
- 历史目标归档视图
