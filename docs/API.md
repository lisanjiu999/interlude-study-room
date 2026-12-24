# 间奏 · 雨后书房 接口文档（REST API v1）

## 1. 通用约定

- **基础路径**：`/api/v1`
- **认证方式**：服务端状态化会话，登录/注册成功后下发 `HttpOnly; SameSite=Lax` Cookie（默认名 `interlude_sid`），亦支持 `Authorization: Bearer <token>`。会话摘要（SHA-256）与过期时间存储于 `auth_sessions` 表，支持服务端强制过期与主动注销。
- **统一响应结构**：

```json
{
  "ok": true,
  "code": "OK",
  "message": "ok",
  "data": {}
}
```

- **统一错误码**：
  - `AUTH_REQUIRED` (`401`)：未登录或会话已注销
  - `AUTH_EXPIRED` (`401`)：服务端判定会话已过期
  - `INVALID_CREDENTIALS` (`401`)：账号或密码错误
  - `FORBIDDEN` (`403`)：角色权限不足或跨用户篡改 ID 越权访问
  - `VALIDATION_ERROR` (`400`)：入参类型、格式或数值范围不合法
  - `BUSINESS_RULE_VIOLATION` (`400`)：不满足业务前置规则（如当日无有效专注记录即提交打卡）
  - `CONFLICT_STATE` (`409`)：越界状态流转（如对已作废/已审批单据重复操作）
  - `NOT_FOUND` (`404`)：资源不存在
  - `INTERNAL_ERROR` (`500`)：服务端内部错误（隐藏堆栈与数据库表结构）

---

## 2. 认证与会话接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | 公开 | 注册自习学员账号（校验 3~24 位账号、2~24 字昵称、11 位手机号、6~64 位密码，`scrypt` 随机盐哈希入库） |
| `POST` | `/api/v1/auth/login` | 公开 | 账号登录并签发服务端会话 |
| `GET` | `/api/v1/auth/me` | 登录态 | 获取当前登录用户身份（角色、脱敏手机号 `138****8801`、会话到期时间） |
| `POST` | `/api/v1/auth/logout` | 登录态 | 服务端吊销当前会话并清理 Cookie |

---

## 3. 跨浏览器工作区同步接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/sync/bootstrap` | 登录态 | 拉取当前用户活动计时、学习清单草稿、房间偏好、3D 摆件、全部有效手记与近期打卡单 |
| `PUT` | `/api/v1/sync/state` | 登录态 | 实时保存活动计时、清单草稿、机位、光影偏好与桌面摆件（支持刷新/换浏览器无缝续接） |
| `POST` | `/api/v1/sync/import` | 登录态 | 批量同步备份手记（自动去重并统计重复与无效条数） |

---

## 4. 学习手记与任务清单接口（主表 `study_records` + 子表 `study_record_tasks`）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/records` | 登录态 | 参数化分页检索本人手记，支持 `keyword`、`kind`(`focus`/`break`/`free`)、`status`(`normal`/`voided`)、`date`、`page`、`pageSize` |
| `POST` | `/api/v1/records` | 登录态 | 归档一段学习手记及关联任务清单；携带 `clientRequestId` 与 `uid` 双重唯一约束保证重复提交幂等 |
| `GET` | `/api/v1/records/stats` | 登录态 | 查询指定日期 `?date=YYYY-MM-DD` 的服务端核定实学分钟数、有效段数与已完成清单数 |
| `GET` | `/api/v1/records/:id` | 本人 / 督学 | 获取单条手记及关联任务详情（跨学员篡改 `:id` 返回 `403 FORBIDDEN` 并记录安全审计） |
| `PATCH` | `/api/v1/records/:id/tasks` | 本人 | 更新有效手记的任务勾选状态（已作废记录返回 `409 CONFLICT_STATE`） |
| `POST` | `/api/v1/records/:id/void` | 本人 | 作废单条手记并记录原因 `{ "reason": "..." }`（不可重复作废） |

---

## 5. 学习打卡与督学闭环接口（`study_checkins`）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/checkins` | 登录态 | 查询本人打卡申请列表（支持 `status`、`keyword`、`page`、`pageSize`） |
| `POST` | `/api/v1/checkins` | 登录态 | 提交当日学习打卡：`{ clientRequestId, checkinDate, targetMinutes, reflection }`；实学时长与完成清单由服务端从有效手记自动汇总核定 |
| `GET` | `/api/v1/checkins/:id` | 本人 / 督学 | 查询打卡详情与督学评语（非本人访问返回 `403 FORBIDDEN`） |
| `POST` | `/api/v1/checkins/:id/void` | 本人 | 作废待审核或已退回的打卡单（已审核通过或已作废单据返回 `409 CONFLICT_STATE`） |

---

## 6. 督学工作台专属接口（严格校验 `role = supervisor`）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/supervisor/overview` | `supervisor` | 获取督学汇总指标、脱敏学员概览、待审队列与最新审计日志 |
| `GET` | `/api/v1/supervisor/learners` | `supervisor` | 参数化检索学员名册（手机号统一脱敏为 `138****8801`） |
| `GET` | `/api/v1/supervisor/records` | `supervisor` | 按学员、关键词、模式与状态检索学习记录 |
| `GET` | `/api/v1/supervisor/checkins` | `supervisor` | 检索全员打卡审批队列 |
| `POST` | `/api/v1/supervisor/checkins/:id/review` | `supervisor` | 审批待审核打卡单：`{ decision: "approved" \| "returned", reviewComment }` |
| `GET` | `/api/v1/supervisor/audit-logs` | `supervisor` | 查看登录、业务审批及越权拦截安全审计日志 |
