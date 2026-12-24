# 间奏 · 雨后书房 答辩实战手册（一页产品说明 + 现场核查与代码走查速查）

---

## 一、 一页产品说明（对应评分点 4、5、6：3 分钟产品讲解直读）

- **目标用户与核心场景**：考研、考公及长周期自主备考大学生，在宿舍或居家独自自习时“缺乏陪伴监督、切屏找白噪音/番茄钟易分心、学习成果难以向督学或学伴量化复盘”的高频场景。
- **痛点与真实试用证据**：
  1. 传统工具割裂：番茄钟 App 只有冰冷倒计时，B 站 *Study With Me* 视频只是死板循环录像、无法与本人计时状态和任务清单联动；
  2. 真实试用改进：非本组同学试用初版后反馈①“合上笔记本休眠或跨过零点后计时容易算错” → 我们改为基于真实墙钟锚点补记并按结束日自动归档；反馈②“纯本机保存换电脑或给督学看复盘太麻烦” → 我们升级了账号云端实时同步与“系统自动核定实学时长 + 督学在线审批点评”完整业务闭环。
- **一句话产品价值**：打开浏览器即进入三维实时光影雨后书房，把**低打扰三维伙伴陪伴 + 防休眠任务计时 + 服务端核定打卡与督学点评**合为一步，帮备考学生省去多工具切换与手工统计打卡的时间成本。
- **可当场演示的差异化（应对评委追问“和市面番茄 Todo / 陪学视频有什么不同”）**：
  1. **三维实时陪伴而非循环视频**：双机位（沙发共读/书桌自习）基于球谐光照与深度网格遮挡，小深动作、55 条原声语音与口型按优先级队列响应，支持本机摄像头挥手互动（画面不上传）；
  2. **防伪造督学打卡闭环**：打卡单的“实学分钟数”与“完成清单数”由服务端从有效 `study_records` 自动聚合核定，作废记录立即扣减，杜绝手工填假数据。

---

## 二、 评委现场实测演示脚本（按顺序 5 分钟拿满核查分）

### 1. 主流程端到端闭环 + 双浏览器同步（评分点 1、2）
1. **新学员注册/登录**：打开 `http://127.0.0.1:4178/`，当场注册新学员（或一键填入 `linxi / Study@2026`），展示顶部脱敏手机号与角色标签（无「督学台」按钮）。
2. **发起学习并入库**：点右上角计时 → 添加 2 条今日学习清单 → 开始专注 → 勾选完成 1 条 → 点击「结束并保存」，自动归档入库 `study_records` 与子表 `study_record_tasks`。
3. **跨浏览器一致性验证**：打开另一个浏览器（或无痕窗口）登录同一账号，展示学习手记、清单进度、座位与摆件偏好 100% 同步不丢失。
4. **提交打卡 → 督学审批闭环**：
   - 学员点底部「打卡」，展示**服务端自动核定的今日实学时长与清单数**，填写今日复盘并提交（状态为 `待督学审核`）；
   - 另一窗口登录督学管理员 `mentor_shen / Mentor@2026`，点击专属菜单「督学台」，看到该学员待审打卡（手机号已脱敏为 `138****8801`），填写评语点击「审核通过」；
   - 切回学员窗口打开「打卡」，状态已变为 `已审核通过` 并显示督学评语。

### 2. 异常分支与二次确认现场复现（评分点 3）
- **非法输入**：打卡目标时长填 `0` 或 `999`、复盘少于 5 字、注册手机号格式错误 → 前后端均明确提示校验错误。
- **不可逆操作二次确认 + 越界状态拦截**：在「手记」或「打卡」点击「作废」→ 弹出二次确认框并要求填写原因；作废后或审批通过后若再次调用接口修改/作废，服务端返回 `409 CONFLICT_STATE`。

### 3. 安全必测两组现场实操（评分点 9 必测！）
- **必测 ① 未登录拦截 & 改 ID 越权拦截**：
  - 打开未登录无痕窗口，直接访问 `http://127.0.0.1:4178/supervisor` 或 `http://127.0.0.1:4178/journal` → **服务端直接 `302` 拦截回通行证登录页并提示拦截原因**；直接访问 `http://127.0.0.1:4178/api/v1/records` → 返回 `401 AUTH_REQUIRED`。
  - 登录普通学员账号，在控制台执行 `fetch('/api/v1/records/其他人的ID')` 或 `fetch('/api/v1/supervisor/overview')` → **服务端返回 `403 FORBIDDEN`，且在督学台「安全审计日志」中实时记录本次越权拦截事件**！
- **必测 ② 查询接口防 SQL 注入实测**：
  - 在「学习手记」云端搜索框或「督学台」搜索框直接输入：`' OR '1'='1` 或 `'; DROP TABLE study_records; --` 点击查询 → 接口返回 `200 OK` 空匹配结果，所有数据表完好无损，绝不泄露任何 SQL 堆栈与表结构。

---

## 三、 页面 → 接口 → SQL 代码位置速查表（应对评分点 8、10 抽问）

| 功能模块 | 前端界面文件 | 后端路由入口 | 业务规则服务层 | 参数化 SQL 仓储与表结构 |
| --- | --- | --- | --- | --- |
| **建表与环境配置** | — | `server/db.js` | `server/config.js` | `server/schema.sql`（7 张规范表） |
| **注册/登录/加盐哈希/脱敏** | `src/ui/auth-panel.js` | `server/app.js` (`/api/v1/auth/*`) | `server/services/auth-service.js` + `server/security.js` (`scryptSync`, `maskPhone`) | `server/repositories/user-repo.js` (`users`, `auth_sessions`) |
| **专注计时归档与防重幂等** | `src/ui/timer-panel.js` + `src/main.js` | `server/app.js` (`POST /api/v1/records`) | `server/services/study-service.js` (`createRecord`) | `server/repositories/study-repo.js` (`study_records` + `study_record_tasks`) |
| **手记云端检索与防注入** | `src/ui/journal-panel.js` (`runCloudSearch`) | `server/app.js` (`GET /api/v1/records`) | `server/services/study-service.js` (`listRecords`) | `server/repositories/study-repo.js` (`queryRecords` 参数化 `LIKE ? ESCAPE '\'`) |
| **学习打卡与系统时长核定** | `src/ui/checkin-panel.js` | `server/app.js` (`/api/v1/checkins*`) | `server/services/checkin-service.js` (`submitCheckin`) | `server/repositories/checkin-repo.js` + `study-repo.js` (`computeDayStudyStats`) |
| **督学审批与安全审计日志** | `src/ui/supervisor-panel.js` | `server/app.js` (`/api/v1/supervisor/*`) | `server/services/auth-service.js` (`requireRole`) + `checkin-service.js` (`reviewCheckin`) | `server/repositories/user-repo.js` (`audit_logs`) |
