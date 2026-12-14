# NG-LMS Exam Conduct & Question Paper Import Guide

## 1. Overview
The **Exam Conduct** system in NG-LMS is completely isolated from regular LMS courses. Admins can create exams, extract questions from multiple file formats, map answer keys automatically, generate shuffled question sets, and configure Test Centers & Exam Security.

---

## 2. Step-by-Step Workflow (Admin Console)

1. **Create an Isolated Exam**
   - Go to **Admin Console → Exams & Security → Exams** (`/admin/exams`).
   - Click **New Exam**, enter the **Exam Name**, **Type** (`Exam`, `Entrance Exam`, or `Test Series`), **Duration**, **Fee**, and **Description**, then click **Create Exam**.

2. **Extract Questions & Map Answers**
   - On `/admin/exams`, click **Extract Questions**.
   - Either **Upload a File** (`.pdf`, `.docx`, `.txt`, `.csv`, `.json`) or **Paste Questions Text** directly.
   - Click **Extract & Map Answers**. The system parses each question, options (`A`–`D`), correct answer index, explanation, and marks.

3. **Import into a Quiz / Question Set**
   - Once extracted, enter the **Target Quiz ID**.
   - Optionally check **Shuffle Set** to randomize question order (useful for creating Set A / Set B / Set C).
   - Click **Import Questions** to save them into PostgreSQL.

4. **Configure Test Centers & Security**
   - **Test Centers** (`/admin/test-centers`): Select your exam, add centers & shifts, and run **Auto Allotment**.
   - **Exam Security** (`/admin/exam-security`): Configure **Safe Exam Browser (SEB)**, **Encrypted Question Papers**, **Proctor Logs**, **Session Binding**, and **Hash-Chain Verification**.

---

## 3. Supported Question Paper Formats

### A. TXT / Markdown / Raw Text
Supports `1.` or `Q1.` numbering, `A)` / `(a)` / `A:` options, and `Answer:` / `Ans:` / `Correct:` keys.

```text
1. What is the capital of India?
A) Mumbai
B) New Delhi
C) Kolkata
D) Chennai
Answer: B
Explanation: New Delhi is the capital of India.

2. Which planet is known as the Red Planet?
A) Venus
B) Mars
C) Jupiter
D) Saturn
Answer: B
```

### B. CSV (Excel / Google Sheets Export)
First row is the header; subsequent rows follow `question,optionA,optionB,optionC,optionD,answer,explanation,marks`.

```csv
question,optionA,optionB,optionC,optionD,answer,explanation,marks
"What is 2 + 2?","3","4","5","6","B","Basic addition",1
"Which gas do plants absorb?","Oxygen","Nitrogen","Carbon Dioxide","Hydrogen","C","Photosynthesis",1
```

### C. JSON
An array of question objects (or `{ "questions": [...] }`). `correctAnswerIndex` is zero-based (`0` = A, `1` = B, `2` = C, `3` = D).

```json
[
  {
    "questionText": "What is 2 + 2?",
    "options": ["3", "4", "5", "6"],
    "correctAnswerIndex": 1,
    "explanation": "Basic addition",
    "marks": 1
  }
]
```

### D. PDF / DOCX
Upload any `.pdf` or `.docx` containing numbered questions formatted with options (`A)`–`D)`) and `Answer: <letter>`.

---

## 4. Backend API Reference

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/exams/extract-questions` | `POST` | Admin | Accepts `multipart/form-data` (`file`) or JSON (`{ text }`); returns parsed questions & mapped answers. |
| `/api/exams/import-set` | `POST` | Admin | Accepts `{ quizId, questions, shuffle }`; saves questions into the target quiz in PostgreSQL. |
| `/api/exams/modules` | `GET` | Admin | Lists isolated exam modules. |
