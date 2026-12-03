# 🔍 Code Review Report

## Summary

| Metric | Value |
|--------|-------|
| **Overall Score** | 30/100 |
| **Files Reviewed** | 1 |
| **Critical Issues** | 3 |
| **High Priority Tests** | 3 |
| **Refactoring Opportunities** | 6 |

## 🎯 Top Recommendations

1. 🚨 **security**: Fix SQL injection vulnerabilities in searchTodos, searchTodosByStatus, and getTodosByUser by switching from string concatenation/template-literal interpolation to parameterized queries ($1, $2 placeholders), consistent with the pattern already used in getTodoById, updateTodoStatus, and deleteTodo. This is the top-priority blocker for merge.
   - Files: src/todo.ts

2. 🚨 **testing**: Add unit tests for searchTodos, searchTodosByStatus, and getTodosByUser, including normal-case behavior, edge cases (empty/whitespace keyword, empty result sets), and explicit SQL-injection payload tests that verify parameterized queries are used (db.query called with separate params rather than concatenated SQL strings).
   - Files: src/todo.ts, src/todo.test.ts

3. ⚠️ **type-safety**: Change the `completed` parameter in searchTodosByStatus from `string` to `boolean` to match the Todo.completed field and the updateTodoStatus signature, eliminating a root cause of the injection bug and improving compile-time safety.
   - Files: src/todo.ts

4. 📝 **input-validation**: Add input validation (length limits, trimming, format checks) to the three new search functions before building queries, consistent with the validateTodoInput pattern already used for createTodo, and guard searchTodos against empty/whitespace keywords to avoid unintended full-table matches.
   - Files: src/todo.ts

5. 💡 **maintainability**: Extract the repeated 'build query, call db.query, cast rows as Todo[]' boilerplate shared across all todo-fetching functions into a small shared helper to reduce duplication once the new functions are converted to parameterized queries.
   - Files: src/todo.ts

## 📁 File Details

### 📄 `src/todo.ts`

**Quality Score:** 30/100 | **Coverage:** ~0%

#### Issues (7)
  - Line 136: `critical` searchTodos builds the SQL query via direct template-literal interpolation of the unsanitized 'keyword' parameter into a LIKE clause (`LIKE '%${keyword}%'`). An attacker can break out of the string literal (e.g. keyword = `' OR '1'='1`) to perform SQL injection, enabling data exfiltration, authentication bypass, or destructive queries.
  - Line 147: `critical` searchTodosByStatus concatenates the raw 'completed' string parameter directly into the SQL statement (`"SELECT * FROM todos WHERE completed = " + completed`) with no validation or parameterization. This is a direct SQL injection vector (e.g. completed = `true OR 1=1` or `0; DROP TABLE todos;--`).
  - Line 158: `critical` getTodosByUser interpolates the unsanitized 'userId' directly into a SQL string inside a JOIN query (`ut.user_id = '${userId}'`), allowing SQL injection (e.g. userId = `' UNION SELECT * FROM users --`), which could let an attacker enumerate other users' data via UNION-based injection.

  *...and 4 more*

#### Test Gaps (8)
  - `searchTodos(keyword: string)` (critical priority)
  - `searchTodosByStatus(completed: string)` (critical priority)

  *...and 6 more*

#### Refactoring Opportunities (6)
  - **pattern-improvement**: searchTodos builds the SQL query by interpolating the raw `keyword` argument directly into a template literal, allowing SQL injection (e.g. keyword = "' OR '1'='1"). Every other read/write function in this file (getTodoById, updateTodoStatus, deleteTodo) uses parameterized queries with the db.query(query, params) signature already available on the `db` client. This fix brings searchTodos in line with the file's own established convention instead of introducing a new, inconsistent and unsafe pattern.
  - **pattern-improvement**: searchTodosByStatus concatenates the raw `completed` argument directly into the SQL string, making it trivially injectable (e.g. completed = "true OR 1=1"). It should use a parameterized query like updateTodoStatus does for the same column.

  *...and 4 more*

---

*Generated at 2026-09-30T17:40:00Z • Duration: 52000ms*
