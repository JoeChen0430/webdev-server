# Kambaz Quizzes — API 契約

期末專案（Kambaz Quizzes）client 與 server 的共同約定。
**兩個 repo 各放一份完全相同的副本**，改動時兩份一起改。

- client repo：`webdev-client`，分支 `project`
- server repo：`webdev-server`，分支 `project`
- 截止：2026-12-06
- 規格來源：<https://kambaz.dev/2026/fall/webdev/project/quizzes>

> 這份文件是**介面**，不是實作指南。任何一邊想改 route 形狀或欄位名，
> 必須先改這份文件並通知另一邊，不可以就地發明。

---

## 0. 沿用 a6 的既有慣例

這些在 a6 已經定了，不要重新發明：

- `_id` 一律是 **uuidv4 字串**，不是 ObjectId（enrollments 靠字串 id 對應）
- server 分層：`schema.ts` / `model.ts` / `dao.ts` / `routes.ts`
- schema 一律用 `{ collection: "名稱" }` 明確指定 collection 名
- 認證走 session cookie，目前使用者從 `req.session` 讀
- CORS 走 `CLIENT_URL`（逗號分隔多 origin），`credentials: true`
- client 所有需要身分的請求都用 `axiosWithCredentials`
- Express 5 會把 async handler 的 rejection 丟到 `index.ts` 的錯誤中介層

---

## 1. 資料模型

### Quiz（collection: `quizzes`）

questions **內嵌**在 quiz 文件內，不另開 collection。
理由：question 離開 quiz 沒有意義、Questions editor 整批編輯、
Points 是總和（一份文件 = 一次 atomic 存檔）、刪 quiz 不留孤兒。

```ts
{
  _id: String,              // uuidv4
  course: String,           // course._id
  title: String,
  description: String,      // WYSIWYG 產生的 HTML

  quizType: "GRADED_QUIZ" | "PRACTICE_QUIZ" | "GRADED_SURVEY" | "UNGRADED_SURVEY",
  assignmentGroup: "QUIZZES" | "EXAMS" | "ASSIGNMENTS" | "PROJECT",

  shuffleAnswers: Boolean,              // default true
  timeLimit: Number,                    // 分鐘，default 20，0 = 不限
  multipleAttempts: Boolean,            // default false
  howManyAttempts: Number,              // default 1
  showCorrectAnswers: String,
  accessCode: String,                   // default ""
  oneQuestionAtATime: Boolean,          // default true
  webcamRequired: Boolean,              // default false
  lockQuestionsAfterAnswering: Boolean, // default false

  dueDate: Date,
  availableDate: Date,
  untilDate: Date,

  published: Boolean,                   // default false
  questions: [Question],
}
```

`points`（quiz 總分）**不存進資料庫**，由 server 從 `questions` 即時加總後回傳。
不接受 client 傳上來的值。

### Question（Quiz 的內嵌子文件）

用 `type` 區分，各型別只用到自己那幾個欄位：

```ts
{
  _id: String,
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "FILL_IN_BLANK",
  title: String,
  points: Number,                 // default 1
  question: String,               // HTML

  // MULTIPLE_CHOICE 專用
  choices: [{ _id: String, text: String, correct: Boolean }],

  // TRUE_FALSE 專用
  trueFalseAnswer: Boolean,

  // FILL_IN_BLANK 專用
  possibleAnswers: [String],
}
```

每個 choice 都要有自己的 `_id`（uuidv4）。**比對答案一律用 choice `_id`，不可用陣列索引** —— 因為有 Shuffle Answers，前端的顯示順序跟資料庫不同。

### Attempt（collection: `attempts`，獨立 collection）

```ts
{
  _id: String,
  quiz: String,                   // quiz._id
  user: String,                   // user._id
  course: String,                 // course._id

  attemptNumber: Number,          // 從 1 開始
  startedAt: Date,
  submittedAt: Date | null,       // null = 作答中

  score: Number,
  maxScore: Number,

  answers: [{
    question: String,             // question._id
    answer: Mixed,                // 見下
    correct: Boolean,
    pointsEarned: Number,
  }],
}
```

`answer` 的型別依題型：

| 題型 | `answer` |
|---|---|
| `MULTIPLE_CHOICE` | 選到的 choice 的 `_id`（String） |
| `TRUE_FALSE` | Boolean |
| `FILL_IN_BLANK` | String |

**保留所有 attempt**，不要覆蓋。次數限制靠數 attempt 筆數，
學生畫面只顯示最後一次。

---

## 2. Routes

### Quizzes

```
GET    /api/courses/:cid/quizzes          課程的 quiz 清單
POST   /api/courses/:cid/quizzes          建立（套用預設值）→ 回傳新 quiz
GET    /api/quizzes/:qid                  單一 quiz
PUT    /api/quizzes/:qid                  更新 metadata
DELETE /api/quizzes/:qid
PUT    /api/quizzes/:qid/publish          body: { published: Boolean }
```

### Questions

```
GET    /api/quizzes/:qid/questions
POST   /api/quizzes/:qid/questions                 附加到結尾
PUT    /api/quizzes/:qid/questions/:questionId
DELETE /api/quizzes/:qid/questions/:questionId
```

### Attempts

```
POST   /api/quizzes/:qid/attempts         開始作答
                                          body:     { accessCode?: String }
                                          回傳:     { _id, attemptNumber, startedAt,
                                                      questions: [剝過答案的題目] }
PUT    /api/attempts/:aid                 交卷
                                          body:     { answers: [{ question, answer }] }
                                          回傳:     完整 attempt（含每題對錯與得分）
GET    /api/quizzes/:qid/attempts         我在這個 quiz 的所有 attempt
GET    /api/quizzes/:qid/attempts/latest  我最後一次（沒有則 404）
```

### Courses 與選課

a6 可能已有部分，**先盤點再動手，不要重複造**：

```
GET    /api/courses                       全部課程（給學生瀏覽選課）
GET    /api/users/current/courses         我的課
                                          FACULTY → 自己建立的
                                          STUDENT → 已選的
POST   /api/users/current/courses/:cid    自己選課
DELETE /api/users/current/courses/:cid    自己退選
```

FACULTY 要能對應到自己建立的課，所以 `courses` 需要一個
`author`（或 `createdBy`）欄位存 user `_id`。若 a6 已有同義欄位就沿用。

---

## 3. Server 必須強制執行的規則

**client 完全不可信。** 下面每一條都要在 server 檢查，不能只靠前端藏按鈕。
學生打開 DevTools 就能看到所有 response。

1. 只有 **FACULTY** 能 `POST` / `PUT` / `DELETE` quiz 與 question。
   角色從 **session** 讀，不可從 request body 讀。
2. 學生只拿得到 `published: true` 的 quiz。
   學生 `GET` 未發布的 quiz → **404**（不是 403，不要洩漏它存在）。
3. **學生在交卷前拿到的題目，必須剝掉 `choices[].correct`、`trueFalseAnswer`、
   `possibleAnswers`。** 這三個欄位絕對不能出現在作答中的 response。
4. **評分只在 server 做。** 絕不接受 client 傳來的 `score` 或 `correct`。
5. attempt 次數：已存在的 attempt 數 `>= howManyAttempts` 就拒絕。
   `multipleAttempts === false` 時上限固定為 1。
6. `accessCode` 不為空時，開始作答必須驗證，錯誤 → 403。
7. 開始作答時，現在時間必須落在 `availableDate` 與 `untilDate` 之間。
8. 比對答案用 **choice `_id`**，不可用索引。
9. quiz 的 `points` 由 server 從 questions 加總，不存、不信 client。
10. attempt 以 `(quiz, user)` 為範圍。**任何情況都不得回傳其他學生的 attempt。**

---

## 4. 評分邏輯

| 題型 | 判定正確的條件 |
|---|---|
| `MULTIPLE_CHOICE` | `answer === choices.find(c => c.correct)._id` |
| `TRUE_FALSE` | `answer === trueFalseAnswer` |
| `FILL_IN_BLANK` | `possibleAnswers.some(a => a.trim().toLowerCase() === String(answer).trim().toLowerCase())` |

- `pointsEarned` = 答對給該題 `points`，答錯給 `0`（沒有部分分數）
- `maxScore` = 所有 question `points` 的總和
- 沒作答的題目視同答錯

規格明文要求 fill in the blank **不分大小寫**。

---

## 5. 兩種 projection

同一份題目，三種情境給三種形狀：

| 情境 | 給什麼 |
|---|---|
| FACULTY（編輯 / 預覽） | 完整題目，含所有正確答案欄位 |
| STUDENT 作答中 | 剝掉 `choices[].correct`、`trueFalseAnswer`、`possibleAnswers` |
| STUDENT 交卷後 | 完整題目 **＋** 他自己這次 attempt 的 `correct` / `pointsEarned` |

Faculty 的 Preview 用一般的作答流程，但**不寫入 attempts collection**。

---

## 6. Quizzes 之外的前置工作

Quizzes 的權限判斷依賴這些，**要先做**：

- signup 能選 **FACULTY / STUDENT**（a6 的 `users.role` 已有欄位）
- Dashboard 只回傳自己的課（見 §2 的 `/api/users/current/courses`）
- 學生能從全部課程清單自助選課 / 退選
- 課程內容只有 FACULTY 能編輯，STUDENT 唯讀

---

## 7. 不在範圍內

- **不實作 webcam**。`webcamRequired` 只要能存、能顯示即可。
- `Assigned to` 欄位依規格忽略。
- Copy quiz to another course 是 optional，時間不夠就不做。
- Time Limit 的倒數是 client UI；server 只負責記錄 `startedAt`。
- One Question at a Time、Lock Questions After Answering 純 client UI 行為。

---

## 8. 分工

| server | client |
|---|---|
| schema / model / dao / routes | 所有畫面與互動 |
| 角色與權限檢查 | 三種題型的編輯器 UI |
| 兩種 projection | 洗牌、一次一題、鎖題、倒數計時 |
| 評分、attempt 次數、access code、可用期間 | 分數顯示、綠勾紅叉 |
| 選課與 Dashboard 過濾的 query | client lib 與狀態管理 |

分界線：**凡是「學生有動機作弊的規則」都歸 server**，純畫面歸 client。
