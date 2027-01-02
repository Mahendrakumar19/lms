import vm from 'vm';
import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { execute, query, queryOne } from '../config/database';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { orgOf } from '../services/tenant';

const router = Router();

let codingSchemaReady = false;
async function ensureCodingSchema(): Promise<void> {
  if (codingSchemaReady) return;

  await execute(`
    CREATE TABLE IF NOT EXISTS coding_problems (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      slug VARCHAR(140) NOT NULL UNIQUE,
      title VARCHAR(200) NOT NULL,
      difficulty VARCHAR(20) NOT NULL DEFAULT 'easy',
      category VARCHAR(80) NOT NULL DEFAULT 'Arrays',
      statement TEXT NOT NULL,
      constraints TEXT DEFAULT '',
      starter_code JSONB NOT NULL DEFAULT '{}'::jsonb,
      examples JSONB NOT NULL DEFAULT '[]'::jsonb,
      test_cases JSONB NOT NULL DEFAULT '[]'::jsonb,
      time_limit_ms INT NOT NULL DEFAULT 2000,
      memory_limit_mb INT NOT NULL DEFAULT 256,
      is_published BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await execute(`ALTER TABLE coding_problems ADD COLUMN IF NOT EXISTS approach_notes TEXT DEFAULT ''`);
  await execute(`ALTER TABLE coding_problems ADD COLUMN IF NOT EXISTS time_complexity VARCHAR(60) DEFAULT 'O(n)'`);
  await execute(`ALTER TABLE coding_problems ADD COLUMN IF NOT EXISTS space_complexity VARCHAR(60) DEFAULT 'O(1)'`);
  await execute(`ALTER TABLE coding_problems ADD COLUMN IF NOT EXISTS video_url TEXT`);

  await execute(`
    CREATE TABLE IF NOT EXISTS coding_submissions (
      id VARCHAR(64) PRIMARY KEY,
      problem_id VARCHAR(64) NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
      user_id VARCHAR(64) NOT NULL,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      language VARCHAR(30) NOT NULL,
      code TEXT NOT NULL,
      verdict VARCHAR(40) NOT NULL,
      passed_count INT NOT NULL DEFAULT 0,
      total_count INT NOT NULL DEFAULT 0,
      runtime_ms INT NOT NULL DEFAULT 0,
      stdout TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_coding_sub_user ON coding_submissions (user_id, created_at DESC)`);
  await execute(`CREATE INDEX IF NOT EXISTS idx_coding_sub_org ON coding_submissions (organization_id, verdict)`);

  await execute(`
    CREATE TABLE IF NOT EXISTS coding_user_meta (
      user_id VARCHAR(64) NOT NULL,
      problem_id VARCHAR(64) NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
      is_bookmarked BOOLEAN NOT NULL DEFAULT false,
      notes TEXT DEFAULT '',
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (user_id, problem_id)
    )
  `);

  await execute(`
    CREATE TABLE IF NOT EXISTS coding_feedback (
      id VARCHAR(64) PRIMARY KEY,
      problem_slug VARCHAR(140),
      user_id VARCHAR(64),
      category VARCHAR(40) NOT NULL DEFAULT 'bug',
      message TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await execute(`
    CREATE TABLE IF NOT EXISTS coding_contests (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      title VARCHAR(200) NOT NULL,
      slug VARCHAR(140) NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      start_at TIMESTAMP NOT NULL,
      end_at TIMESTAMP NOT NULL,
      problem_slugs JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_published BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);

  const existingContests = await queryOne<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM coding_contests');
  if (Number(existingContests?.cnt || 0) === 0) {
    const now = new Date();
    const later = new Date(now.getTime() + 7 * 86_400_000);
    await execute(
      `INSERT INTO coding_contests (id, organization_id, title, slug, description, start_at, end_at, problem_slugs, is_published)
       VALUES ($1, 'default-org', $2, $3, $4, $5, $6, $7::jsonb, true)
       ON CONFLICT (slug) DO NOTHING`,
      [
        uuidv4(),
        'Weekly DSA Sprint #1',
        'weekly-dsa-sprint-1',
        'Timed competitive coding sprint covering Arrays, Strings, and Dynamic Programming.',
        now.toISOString(),
        later.toISOString(),
        JSON.stringify(['two-sum', 'valid-parentheses', 'maximum-subarray']),
      ]
    );
  }

  // Seed 3 starter problems idempotently if empty
  const existing = await queryOne<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM coding_problems');
  if (Number(existing?.cnt || 0) === 0) {
    const seeds = [
      {
        slug: 'two-sum',
        title: 'Two Sum',
        difficulty: 'easy',
        category: 'Arrays',
        statement:
          'Given an array of integers `nums` and an integer `target`, return indices of the two numbers such that they add up to `target`.\n\nImplement function `solve(input)` where `input` is `{ nums, target }` and return `[i, j]`.',
        constraints: '2 <= nums.length <= 10^4\n-10^9 <= nums[i] <= 10^9\nExactly one valid answer exists.',
        starterCode: {
          javascript: `function solve({ nums, target }) {\n  const map = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (map.has(need)) return [map.get(need), i];\n    map.set(nums[i], i);\n  }\n  return [];\n}`,
          python: `def solve(data):\n    nums, target = data["nums"], data["target"]\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []`,
          cpp: `// Requires external runner (CODE_RUNNER_URL) for C++ execution\n#include <vector>\nusing namespace std;\n`,
          java: `// Requires external runner (CODE_RUNNER_URL) for Java execution\nclass Solution {}\n`,
        },
        examples: [
          { input: '{"nums":[2,7,11,15],"target":9}', output: '[0,1]', explanation: 'nums[0] + nums[1] == 9' },
          { input: '{"nums":[3,2,4],"target":6}', output: '[1,2]', explanation: 'nums[1] + nums[2] == 6' },
        ],
        testCases: [
          { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1], hidden: false },
          { input: { nums: [3, 2, 4], target: 6 }, expected: [1, 2], hidden: false },
          { input: { nums: [3, 3], target: 6 }, expected: [0, 1], hidden: true },
        ],
      },
      {
        slug: 'valid-parentheses',
        title: 'Valid Parentheses',
        difficulty: 'easy',
        category: 'Strings',
        statement:
          'Given a string containing just `(`, `)`, `{`, `}`, `[` and `]`, determine if the input string is valid.\n\nImplement function `solve(s)` returning `true` or `false`.',
        constraints: '1 <= s.length <= 10^4\ns consists of parentheses only.',
        starterCode: {
          javascript: `function solve(s) {\n  const stack = [];\n  const pairs = { ')': '(', '}': '{', ']': '[' };\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}`,
          python: `def solve(s):\n    stack = []\n    pairs = {')': '(', '}': '{', ']': '['}\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return len(stack) == 0`,
          cpp: `// Requires external runner (CODE_RUNNER_URL) for C++ execution\n`,
          java: `// Requires external runner (CODE_RUNNER_URL) for Java execution\n`,
        },
        examples: [
          { input: '"()[]{}"', output: 'true', explanation: 'All brackets match in order.' },
          { input: '"(]"', output: 'false', explanation: 'Mismatched brackets.' },
        ],
        testCases: [
          { input: '()[]{}', expected: true, hidden: false },
          { input: '(]', expected: false, hidden: false },
          { input: '{[]}', expected: true, hidden: true },
        ],
      },
      {
        slug: 'maximum-subarray',
        title: 'Maximum Subarray Sum',
        difficulty: 'medium',
        category: 'Dynamic Programming',
        statement:
          'Given an integer array `nums`, find the contiguous subarray with the largest sum and return its sum.\n\nImplement function `solve(nums)` returning an integer.',
        constraints: '1 <= nums.length <= 10^5\n-10^4 <= nums[i] <= 10^4',
        starterCode: {
          javascript: `function solve(nums) {\n  let best = nums[0];\n  let cur = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    cur = Math.max(nums[i], cur + nums[i]);\n    best = Math.max(best, cur);\n  }\n  return best;\n}`,
          python: `def solve(nums):\n    best = cur = nums[0]\n    for n in nums[1:]:\n        cur = max(n, cur + n)\n        best = max(best, cur)\n    return best`,
          cpp: `// Requires external runner (CODE_RUNNER_URL) for C++ execution\n`,
          java: `// Requires external runner (CODE_RUNNER_URL) for Java execution\n`,
        },
        examples: [
          { input: '[-2,1,-3,4,-1,2,1,-5,4]', output: '6', explanation: 'Subarray [4,-1,2,1] has the largest sum 6.' },
        ],
        testCases: [
          { input: [-2, 1, -3, 4, -1, 2, 1, -5, 4], expected: 6, hidden: false },
          { input: [1], expected: 1, hidden: false },
          { input: [5, 4, -1, 7, 8], expected: 23, hidden: true },
        ],
      },
    ];

    for (const p of seeds) {
      await execute(
        `INSERT INTO coding_problems (id, organization_id, slug, title, difficulty, category, statement, constraints, starter_code, examples, test_cases)
         VALUES ($1, 'default-org', $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)
         ON CONFLICT (slug) DO NOTHING`,
        [
          uuidv4(), p.slug, p.title, p.difficulty, p.category, p.statement, p.constraints,
          JSON.stringify(p.starterCode), JSON.stringify(p.examples), JSON.stringify(p.testCases),
        ]
      );
    }
  }

  // Ensure 3 more classic problems exist (idempotent via ON CONFLICT (slug) DO NOTHING)
  const extraSeeds = [
    {
      slug: 'binary-search',
      title: 'Binary Search',
      difficulty: 'easy',
      category: 'Binary Search',
      statement: 'Given a sorted array of integers `nums` and an integer `target`, return the index of `target` if found, otherwise `-1`.\n\nImplement `solve({ nums, target })` returning the index.',
      constraints: '1 <= nums.length <= 10^4\nAll integers in nums are unique and sorted in ascending order.',
      starterCode: {
        javascript: `function solve({ nums, target }) {\n  let lo = 0, hi = nums.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) lo = mid + 1;\n    else hi = mid - 1;\n  }\n  return -1;\n}`,
        python: `def solve(data):\n    nums, target = data["nums"], data["target"]\n    lo, hi = 0, len(nums) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1`,
      },
      examples: [{ input: '{"nums":[-1,0,3,5,9,12],"target":9}', output: '4', explanation: '9 exists at index 4.' }],
      testCases: [
        { input: { nums: [-1, 0, 3, 5, 9, 12], target: 9 }, expected: 4, hidden: false },
        { input: { nums: [-1, 0, 3, 5, 9, 12], target: 2 }, expected: -1, hidden: false },
        { input: { nums: [5], target: 5 }, expected: 0, hidden: true },
      ],
      approach: 'Maintain two pointers `lo` and `hi`. Compute `mid`, compare `nums[mid]` with `target`, and discard half of the remaining search space each iteration.',
      tc: 'O(log n)',
      sc: 'O(1)',
    },
    {
      slug: 'best-time-to-buy-and-sell-stock',
      title: 'Best Time to Buy & Sell Stock',
      difficulty: 'easy',
      category: 'Arrays',
      statement: 'You are given an array `prices` where `prices[i]` is the price of a stock on day `i`. Maximize your profit by choosing a single day to buy and a future day to sell.\n\nImplement `solve(prices)` returning the maximum profit (0 if no profit possible).',
      constraints: '1 <= prices.length <= 10^5\n0 <= prices[i] <= 10^4',
      starterCode: {
        javascript: `function solve(prices) {\n  let minPrice = Infinity, maxProfit = 0;\n  for (const p of prices) {\n    if (p < minPrice) minPrice = p;\n    else if (p - minPrice > maxProfit) maxProfit = p - minPrice;\n  }\n  return maxProfit;\n}`,
        python: `def solve(prices):\n    min_p, best = float('inf'), 0\n    for p in prices:\n        min_p = min(min_p, p)\n        best = max(best, p - min_p)\n    return best`,
      },
      examples: [{ input: '[7,1,5,3,6,4]', output: '5', explanation: 'Buy on day 2 (price=1), sell on day 5 (price=6), profit=5.' }],
      testCases: [
        { input: [7, 1, 5, 3, 6, 4], expected: 5, hidden: false },
        { input: [7, 6, 4, 3, 1], expected: 0, hidden: false },
        { input: [2, 4, 1], expected: 2, hidden: true },
      ],
      approach: 'Track the minimum price seen so far in one pass. At each day, compute `price - minPrice` and update the best profit.',
      tc: 'O(n)',
      sc: 'O(1)',
    },
    {
      slug: 'merge-intervals',
      title: 'Merge Intervals',
      difficulty: 'medium',
      category: 'Intervals',
      statement: 'Given an array of `intervals` where `intervals[i] = [start, end]`, merge all overlapping intervals and return the resulting array.\n\nImplement `solve(intervals)`.',
      constraints: '1 <= intervals.length <= 10^4\nintervals[i].length == 2',
      starterCode: {
        javascript: `function solve(intervals) {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const res = [sorted[0].slice()];\n  for (let i = 1; i < sorted.length; i++) {\n    const last = res[res.length - 1];\n    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);\n    else res.push(sorted[i].slice());\n  }\n  return res;\n}`,
        python: `def solve(intervals):\n    intervals.sort(key=lambda x: x[0])\n    res = []\n    for s, e in intervals:\n        if not res or s > res[-1][1]:\n            res.append([s, e])\n        else:\n            res[-1][1] = max(res[-1][1], e)\n    return res`,
      },
      examples: [{ input: '[[1,3],[2,6],[8,10],[15,18]]', output: '[[1,6],[8,10],[15,18]]', explanation: '[1,3] and [2,6] overlap into [1,6].' }],
      testCases: [
        { input: [[1, 3], [2, 6], [8, 10], [15, 18]], expected: [[1, 6], [8, 10], [15, 18]], hidden: false },
        { input: [[1, 4], [4, 5]], expected: [[1, 5]], hidden: false },
        { input: [[1, 4], [0, 4]], expected: [[0, 4]], hidden: true },
      ],
      approach: 'Sort intervals by start time. Iterate and merge into the previous interval whenever `current.start <= prev.end`, updating `prev.end = max(prev.end, current.end)`.',
      tc: 'O(n log n)',
      sc: 'O(n)',
    },
  ];
  for (const p of extraSeeds) {
    await execute(
      `INSERT INTO coding_problems (id, organization_id, slug, title, difficulty, category, statement, constraints, starter_code, examples, test_cases, approach_notes, time_complexity, space_complexity)
       VALUES ($1, 'default-org', $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13)
       ON CONFLICT (slug) DO NOTHING`,
      [uuidv4(), p.slug, p.title, p.difficulty, p.category, p.statement, p.constraints, JSON.stringify(p.starterCode), JSON.stringify(p.examples), JSON.stringify(p.testCases), p.approach, p.tc, p.sc]
    );
  }

  codingSchemaReady = true;
}

// Local sandboxed JS runner (1500ms strict timeout per execution)
const SUPPORTED_LANGUAGES = [
  {
    id: 'javascript',
    label: 'JavaScript (Node.js)',
    judge0Id: 93,
    piston: { language: 'javascript', version: '18.15.0' },
    defaultTemplate: `function solve(input) {\n  // Return your answer here\n  return null;\n}`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    judge0Id: 94,
    piston: { language: 'typescript', version: '5.0.3' },
    defaultTemplate: `import * as fs from 'fs';\n\nconst input = JSON.parse(fs.readFileSync(0, 'utf8') || 'null');\nconsole.log(JSON.stringify(input));\n`,
  },
  {
    id: 'python',
    label: 'Python 3',
    judge0Id: 71,
    piston: { language: 'python', version: '3.10.0' },
    defaultTemplate: `def solve(data):\n    # Return your answer here\n    return None\n`,
  },
  {
    id: 'cpp',
    label: 'C++ (GCC)',
    judge0Id: 54,
    piston: { language: 'cpp', version: '10.2.0' },
    defaultTemplate: `#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Read JSON input from stdin and print answer to stdout\n    string line;\n    getline(cin, line);\n    cout << line;\n    return 0;\n}\n`,
  },
  {
    id: 'c',
    label: 'C (GCC)',
    judge0Id: 50,
    piston: { language: 'c', version: '10.2.0' },
    defaultTemplate: `#include <stdio.h>\n\nint main() {\n    // Read input from stdin and print answer to stdout\n    char buf[4096];\n    if (fgets(buf, sizeof(buf), stdin)) {\n        printf("%s", buf);\n    }\n    return 0;\n}\n`,
  },
  {
    id: 'java',
    label: 'Java (OpenJDK)',
    judge0Id: 62,
    piston: { language: 'java', version: '15.0.2' },
    defaultTemplate: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Read input from stdin and print answer to stdout\n        if (sc.hasNextLine()) System.out.print(sc.nextLine());\n    }\n}\n`,
  },
  {
    id: 'go',
    label: 'Go',
    judge0Id: 60,
    piston: { language: 'go', version: '1.16.2' },
    defaultTemplate: `package main\n\nimport (\n    "bufio"\n    "fmt"\n    "os"\n)\n\nfunc main() {\n    in := bufio.NewScanner(os.Stdin)\n    if in.Scan() {\n        fmt.Print(in.Text())\n    }\n}\n`,
  },
  {
    id: 'rust',
    label: 'Rust',
    judge0Id: 73,
    piston: { language: 'rust', version: '1.68.2' },
    defaultTemplate: `use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    print!("{}", input.trim());\n}\n`,
  },
  {
    id: 'csharp',
    label: 'C# (Mono)',
    judge0Id: 51,
    piston: { language: 'csharp', version: '6.12.0' },
    defaultTemplate: `using System;\n\npublic class Program {\n    public static void Main() {\n        var input = Console.In.ReadToEnd().Trim();\n        Console.Write(input);\n    }\n}\n`,
  },
  {
    id: 'kotlin',
    label: 'Kotlin',
    judge0Id: 78,
    piston: { language: 'kotlin', version: '1.8.20' },
    defaultTemplate: `fun main() {\n    val input = readLine() ?: ""\n    print(input)\n}\n`,
  },
  {
    id: 'php',
    label: 'PHP',
    judge0Id: 68,
    piston: { language: 'php', version: '8.2.3' },
    defaultTemplate: `<?php\n$input = trim(stream_get_contents(STDIN));\necho $input;\n`,
  },
  {
    id: 'ruby',
    label: 'Ruby',
    judge0Id: 72,
    piston: { language: 'ruby', version: '3.0.1' },
    defaultTemplate: `input = STDIN.read.strip\nprint input\n`,
  },
] as const;

const LANGUAGE_IDS = SUPPORTED_LANGUAGES.map((l) => l.id) as [string, ...string[]];
const LANGUAGE_MAP = new Map<string, (typeof SUPPORTED_LANGUAGES)[number]>(SUPPORTED_LANGUAGES.map((l) => [l.id, l]));

function getExternalRunnerMode(): 'judge0' | 'piston' | 'none' {
  if (process.env.JUDGE0_API_URL?.trim()) return 'judge0';
  if (process.env.CODE_RUNNER_URL?.trim()) return 'piston';
  return 'none';
}

function wrapSourceForHarness(language: string, code: string): string {
  if (language === 'python' && /\bdef\s+solve\s*\(/.test(code) && !/__main__/.test(code)) {
    return `${code}\n\nimport json as _json, sys as _sys\nif __name__ == "__main__":\n    _raw = _sys.stdin.read().strip()\n    _inp = _json.loads(_raw) if _raw else None\n    _res = solve(_inp)\n    print(_json.dumps(_res, separators=(',', ':')))\n`;
  }
  return code;
}

function outputsMatch(stdout: string, expected: any): { matched: boolean; parsedActual: any } {
  const trimmed = stdout.trim();
  const expectedJson = JSON.stringify(expected);
  try {
    const parsed = JSON.parse(trimmed);
    return { matched: JSON.stringify(parsed) === expectedJson, parsedActual: parsed };
  } catch {
    const expectedStr = typeof expected === 'string' ? expected.trim() : expectedJson;
    return { matched: trimmed === expectedStr, parsedActual: trimmed || null };
  }
}

async function runExternalTests(
  language: string,
  rawCode: string,
  testCases: { input: any; expected: any; hidden?: boolean }[],
  timeLimitMs = 2000
) {
  const langMeta = LANGUAGE_MAP.get(language);
  if (!langMeta) throw new Error(`Unsupported language: ${language}`);

  const mode = getExternalRunnerMode();
  const code = wrapSourceForHarness(language, rawCode);
  const start = Date.now();
  const results: { index: number; passed: boolean; expected: any; actual: any; hidden: boolean; error?: string }[] = [];
  let hasCompileErr = false;
  let hasTimeout = false;
  let hasRuntimeErr = false;

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    const stdin = JSON.stringify(tc.input);

    if (mode === 'judge0') {
      const base = process.env.JUDGE0_API_URL!.trim().replace(/\/+$/, '');
      const url = base.endsWith('/submissions') ? `${base}?base64_encoded=false&wait=true` : `${base}/submissions?base64_encoded=false&wait=true`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const apiKey = process.env.JUDGE0_API_KEY?.trim();
      const apiHost = process.env.JUDGE0_API_HOST?.trim();
      if (apiKey) headers['X-RapidAPI-Key'] = apiKey;
      if (apiHost) headers['X-RapidAPI-Host'] = apiHost;

      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          source_code: code,
          language_id: langMeta.judge0Id,
          stdin,
          cpu_time_limit: Math.max(1, Math.min(5, timeLimitMs / 1000)),
        }),
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.message || data?.error || `Judge0 returned HTTP ${resp.status}`);
      }
      const statusId = Number(data?.status?.id || 0);
      const stdout = String(data?.stdout || '');
      const stderr = String(data?.stderr || data?.compile_output || data?.message || '').trim();
      if (statusId === 6) {
        hasCompileErr = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: stderr || 'Compilation Error' });
        break;
      }
      if (statusId === 5) {
        hasTimeout = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: 'Time Limit Exceeded' });
        continue;
      }
      if (statusId >= 7 && statusId <= 14) {
        hasRuntimeErr = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: stderr || data?.status?.description || 'Runtime Error' });
        continue;
      }
      const { matched, parsedActual } = outputsMatch(stdout, tc.expected);
      results.push({
        index: i + 1,
        passed: matched,
        expected: tc.hidden ? '[hidden]' : tc.expected,
        actual: tc.hidden && !matched ? '[hidden]' : parsedActual,
        hidden: Boolean(tc.hidden),
        error: !matched && stderr ? stderr : undefined,
      });
    } else {
      const runnerUrl = process.env.CODE_RUNNER_URL!.trim();
      const resp = await fetch(runnerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: langMeta.piston.language,
          version: langMeta.piston.version,
          files: [{ content: code }],
          stdin,
          run_timeout: Math.max(1000, Math.min(5000, timeLimitMs)),
        }),
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.message || `Code runner returned HTTP ${resp.status}`);
      }
      const compileStderr = String(data?.compile?.stderr || '').trim();
      if (data?.compile?.code && data.compile.code !== 0) {
        hasCompileErr = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: compileStderr || 'Compilation Error' });
        break;
      }
      const runStderr = String(data?.run?.stderr || '').trim();
      const stdout = String(data?.run?.stdout || '');
      if (data?.run?.signal === 'SIGKILL') {
        hasTimeout = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: 'Time Limit Exceeded' });
        continue;
      }
      if (data?.run?.code && data.run.code !== 0) {
        hasRuntimeErr = true;
        results.push({ index: i + 1, passed: false, expected: tc.hidden ? '[hidden]' : tc.expected, actual: null, hidden: Boolean(tc.hidden), error: runStderr || 'Runtime Error' });
        continue;
      }
      const { matched, parsedActual } = outputsMatch(stdout, tc.expected);
      results.push({
        index: i + 1,
        passed: matched,
        expected: tc.hidden ? '[hidden]' : tc.expected,
        actual: tc.hidden && !matched ? '[hidden]' : parsedActual,
        hidden: Boolean(tc.hidden),
        error: !matched && runStderr ? runStderr : undefined,
      });
    }
  }

  const runtimeMs = Date.now() - start;
  const passedCount = results.filter((r) => r.passed).length;
  const verdict = hasCompileErr
    ? 'COMPILATION_ERROR'
    : hasTimeout
    ? 'TIME_LIMIT_EXCEEDED'
    : hasRuntimeErr
    ? 'RUNTIME_ERROR'
    : passedCount === testCases.length
    ? 'ACCEPTED'
    : 'WRONG_ANSWER';

  return { verdict, passedCount, totalCount: testCases.length, runtimeMs, results };
}

function runJavaScriptTests(code: string, testCases: { input: any; expected: any; hidden?: boolean }[], timeoutMs = 1500) {
  const start = Date.now();
  const results: { index: number; passed: boolean; expected: any; actual: any; hidden: boolean; error?: string }[] = [];

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    try {
      const sandbox = { __input: tc.input, __result: undefined as any };
      const wrapped = `${code}\nif (typeof solve !== 'function') { throw new Error('Define a function named solve(input)'); }\n__result = solve(__input);`;
      const script = new vm.Script(wrapped);
      const context = vm.createContext(sandbox);
      script.runInContext(context, { timeout: timeoutMs });

      const passed = JSON.stringify(sandbox.__result) === JSON.stringify(tc.expected);
      results.push({
        index: i + 1,
        passed,
        expected: tc.hidden ? '[hidden]' : tc.expected,
        actual: tc.hidden && !passed ? '[hidden]' : sandbox.__result,
        hidden: Boolean(tc.hidden),
      });
    } catch (err: any) {
      const msg = String(err?.message || err);
      const isTimeout = msg.toLowerCase().includes('timed out');
      results.push({
        index: i + 1,
        passed: false,
        expected: tc.hidden ? '[hidden]' : tc.expected,
        actual: null,
        hidden: Boolean(tc.hidden),
        error: isTimeout ? 'Time Limit Exceeded' : msg,
      });
    }
  }

  const runtimeMs = Date.now() - start;
  const passedCount = results.filter((r) => r.passed).length;
  const hasTimeout = results.some((r) => r.error === 'Time Limit Exceeded');
  const hasRuntimeErr = results.some((r) => r.error && r.error !== 'Time Limit Exceeded');
  const verdict = hasTimeout
    ? 'TIME_LIMIT_EXCEEDED'
    : hasRuntimeErr
    ? 'RUNTIME_ERROR'
    : passedCount === results.length
    ? 'ACCEPTED'
    : 'WRONG_ANSWER';

  return { verdict, passedCount, totalCount: results.length, runtimeMs, results };
}

// GET /api/coding/languages - Supported languages & runner availability
router.get('/languages', optionalAuth, async (_req: Request, res: Response) => {
  const externalMode = getExternalRunnerMode();
  const data = SUPPORTED_LANGUAGES.map((lang) => ({
    id: lang.id,
    label: lang.label,
    available: lang.id === 'javascript' || externalMode !== 'none',
    runner: lang.id === 'javascript' ? 'local-sandbox' : externalMode === 'none' ? 'unconfigured' : externalMode,
    defaultTemplate: lang.defaultTemplate,
  }));
  res.json({ success: true, externalRunner: externalMode, data });
});

// GET /api/coding/problems
router.get('/problems', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const orgId = orgOf(req);
    const clauses = ['is_published = true', `(organization_id = $1 OR organization_id = 'default-org')`];
    const params: any[] = [orgId];
    if (difficulty) {
      params.push(difficulty);
      clauses.push(`LOWER(difficulty) = $${params.length}`);
    }
    if (category) {
      params.push(category);
      clauses.push(`LOWER(category) = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      clauses.push(`title ILIKE $${params.length}`);
    }

    const rows = await query(
      `SELECT id, slug, title, difficulty, category, organization_id AS "organizationId",
              COALESCE(time_complexity, 'O(n)') AS "timeComplexity",
              COALESCE(space_complexity, 'O(1)') AS "spaceComplexity",
              time_limit_ms AS "timeLimitMs", memory_limit_mb AS "memoryLimitMb", created_at AS "createdAt"
       FROM coding_problems
       WHERE ${clauses.join(' AND ')}
       ORDER BY created_at ASC`,
      params
    );

    let solvedSlugs: string[] = [];
    if (req.user?.userId) {
      const solvedRows = await query<{ slug: string }>(
        `SELECT DISTINCT p.slug
         FROM coding_submissions s
         JOIN coding_problems p ON p.id = s.problem_id
         WHERE s.user_id = $1 AND s.organization_id = $2 AND s.verdict = 'ACCEPTED'`,
        [req.user.userId, orgId]
      ).catch(() => [] as { slug: string }[]);
      solvedSlugs = solvedRows.map((r) => r.slug);
    }

    res.json({ success: true, data: rows, solvedSlugs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/coding/problems/:slug
router.get('/problems/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const orgId = orgOf(req);
    const row = await queryOne<any>(
      `SELECT id, slug, title, difficulty, category, statement, constraints,
              starter_code AS "starterCode", examples, test_cases AS "testCases",
              COALESCE(approach_notes, '') AS "approachNotes",
              COALESCE(time_complexity, 'O(n)') AS "timeComplexity",
              COALESCE(space_complexity, 'O(1)') AS "spaceComplexity",
              video_url AS "videoUrl",
              time_limit_ms AS "timeLimitMs", memory_limit_mb AS "memoryLimitMb"
       FROM coding_problems
       WHERE slug = $1 AND is_published = true AND (organization_id = $2 OR organization_id = 'default-org')`,
      [slug, orgId]
    );
    if (!row) {
      res.status(404).json({ success: false, error: 'Problem not found.' });
      return;
    }
    // Never expose hidden test cases to clients
    const publicTests = Array.isArray(row.testCases) ? row.testCases.filter((t: any) => !t.hidden) : [];
    res.json({ success: true, data: { ...row, testCases: publicTests } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/coding/problems (Admin)
router.post('/problems', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const schema = z.object({
      title: z.string().trim().min(3).max(200),
      slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140),
      difficulty: z.enum(['easy', 'medium', 'hard']).default('easy'),
      category: z.string().trim().min(2).max(80).default('Arrays'),
      statement: z.string().min(10).max(10000),
      constraints: z.string().max(2000).optional().default(''),
      starterCode: z.record(z.string(), z.string()).optional().default({}),
      examples: z.array(z.any()).optional().default([]),
      testCases: z.array(z.object({ input: z.any(), expected: z.any(), hidden: z.boolean().optional() })).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const d = parsed.data;
    const id = uuidv4();
    await execute(
      `INSERT INTO coding_problems (id, organization_id, slug, title, difficulty, category, statement, constraints, starter_code, examples, test_cases)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb)`,
      [id, orgOf(req), d.slug, d.title, d.difficulty, d.category, d.statement, d.constraints, JSON.stringify(d.starterCode), JSON.stringify(d.examples), JSON.stringify(d.testCases)]
    );
    res.status(201).json({ success: true, data: { id, slug: d.slug, title: d.title } });
  } catch (err: any) {
    if (err?.code === '23505') {
      res.status(409).json({ success: false, error: 'Problem slug already exists.' });
      return;
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/coding/run - Run or submit code against problem test cases
router.post('/run', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const schema = z.object({
      slug: z.string().min(1),
      language: z.enum(LANGUAGE_IDS),
      code: z.string().min(1).max(50000),
      mode: z.enum(['run', 'submit']).default('run'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const { slug, language, code, mode } = parsed.data;
    const orgId = orgOf(req);
    const problem = await queryOne<any>(
      `SELECT id, test_cases, time_limit_ms
       FROM coding_problems
       WHERE slug = $1 AND (organization_id = $2 OR organization_id = 'default-org')`,
      [slug, orgId]
    );
    if (!problem) {
      res.status(404).json({ success: false, error: 'Problem not found.' });
      return;
    }

    const allTests = Array.isArray(problem.test_cases) ? problem.test_cases : [];
    const targetTests = mode === 'run' ? allTests.filter((t: any) => !t.hidden) : allTests;

    if (language !== 'javascript') {
      const externalMode = getExternalRunnerMode();
      if (externalMode === 'none') {
        const label = LANGUAGE_MAP.get(language)?.label || language.toUpperCase();
        res.status(501).json({
          success: false,
          error: `${label} execution requires JUDGE0_API_URL (Judge0 CE / RapidAPI) or CODE_RUNNER_URL (self-hosted Piston) in backend environment variables. JavaScript runs locally out-of-the-box.`,
        });
        return;
      }

      const evalRes = await runExternalTests(language, code, targetTests, Math.min(problem.time_limit_ms || 2000, 5000));
      if (mode === 'submit') {
        await execute(
          `INSERT INTO coding_submissions (id, problem_id, user_id, organization_id, language, code, verdict, passed_count, total_count, runtime_ms, stdout)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [uuidv4(), problem.id, req.user!.userId, orgOf(req), language, code, evalRes.verdict, evalRes.passedCount, evalRes.totalCount, evalRes.runtimeMs, JSON.stringify(evalRes.results[0]?.actual ?? '')]
        );
      }
      res.json({ success: true, data: { mode, runner: externalMode, ...evalRes } });
      return;
    }

    const evalRes = runJavaScriptTests(code, targetTests, Math.min(problem.time_limit_ms || 1500, 2000));

    if (mode === 'submit') {
      await execute(
        `INSERT INTO coding_submissions (id, problem_id, user_id, organization_id, language, code, verdict, passed_count, total_count, runtime_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [uuidv4(), problem.id, req.user!.userId, orgOf(req), language, code, evalRes.verdict, evalRes.passedCount, evalRes.totalCount, evalRes.runtimeMs]
      );
    }

    res.json({ success: true, data: { mode, ...evalRes } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/coding/submissions/me
router.get('/submissions/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const rows = await query(
      `SELECT s.id, p.title AS "problemTitle", p.slug AS "problemSlug", s.language, s.verdict,
              s.passed_count AS "passedCount", s.total_count AS "totalCount", s.runtime_ms AS "runtimeMs", s.created_at AS "createdAt"
       FROM coding_submissions s
       JOIN coding_problems p ON p.id = s.problem_id
       WHERE s.user_id = $1 AND s.organization_id = $2
       ORDER BY s.created_at DESC
       LIMIT 30`,
      [req.user!.userId, orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/coding/leaderboard
router.get('/leaderboard', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const rows = await query(
      `SELECT u.full_name AS "fullName",
              COUNT(DISTINCT s.problem_id) FILTER (WHERE s.verdict = 'ACCEPTED')::int AS "solved",
              COUNT(*)::int AS "submissions"
       FROM coding_submissions s
       JOIN users u ON u.id = s.user_id
       WHERE s.organization_id = $1
       GROUP BY u.id, u.full_name
       ORDER BY solved DESC, submissions ASC
       LIMIT 20`,
      [orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/coding/problems/:id (Admin - strictly tenant-scoped)
router.delete('/problems/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = req.user?.isSuperAdmin
      ? await execute('DELETE FROM coding_problems WHERE id = $1', [id])
      : await execute('DELETE FROM coding_problems WHERE id = $1 AND organization_id = $2', [id, orgOf(req)]);
    if (!result.rowCount) {
      res.status(404).json({ success: false, error: 'Problem not found or not owned by your organization.' });
      return;
    }
    res.json({ success: true, message: 'Problem deleted.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/coding/contests
router.get('/contests', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const rows = await query<any>(
      `SELECT id, title, slug, description, start_at AS "startAt", end_at AS "endAt", problem_slugs AS "problemSlugs", is_published AS "isPublished"
       FROM coding_contests
       WHERE is_published = true AND (organization_id = $1 OR organization_id = 'default-org')
       ORDER BY start_at DESC`,
      [orgOf(req)]
    );
    const now = Date.now();
    const enriched = rows.map((c) => {
      const startMs = Date.parse(c.startAt);
      const endMs = Date.parse(c.endAt);
      const status = now < startMs ? 'upcoming' : now > endMs ? 'ended' : 'live';
      return { ...c, status };
    });
    res.json({ success: true, data: enriched });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/coding/contests (Admin)
router.post('/contests', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const schema = z.object({
      title: z.string().trim().min(3).max(200),
      slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140),
      description: z.string().max(1000).optional().default(''),
      startAt: z.string().min(1),
      endAt: z.string().min(1),
      problemSlugs: z.array(z.string()).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const d = parsed.data;
    const id = uuidv4();
    await execute(
      `INSERT INTO coding_contests (id, organization_id, title, slug, description, start_at, end_at, problem_slugs, is_published)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, true)`,
      [id, orgOf(req), d.title, d.slug, d.description, new Date(d.startAt).toISOString(), new Date(d.endAt).toISOString(), JSON.stringify(d.problemSlugs)]
    );
    res.status(201).json({ success: true, data: { id, slug: d.slug, title: d.title } });
  } catch (err: any) {
    if (err?.code === '23505') {
      res.status(409).json({ success: false, error: 'Contest slug already exists.' });
      return;
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/coding/meta/me - User bookmarks & personal notes
router.get('/meta/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const rows = await query<any>(
      `SELECT p.slug, m.is_bookmarked AS "isBookmarked", m.notes, m.updated_at AS "updatedAt"
       FROM coding_user_meta m
       JOIN coding_problems p ON p.id = m.problem_id
       WHERE m.user_id = $1 AND (p.organization_id = $2 OR p.organization_id = 'default-org')`,
      [req.user!.userId, orgOf(req)]
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/coding/meta/:slug - Save bookmark or personal note
router.put('/meta/:slug', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const problem = await queryOne<{ id: string }>(
      `SELECT id FROM coding_problems WHERE slug = $1 AND (organization_id = $2 OR organization_id = 'default-org')`,
      [slug, orgOf(req)]
    );
    if (!problem) {
      res.status(404).json({ success: false, error: 'Problem not found.' });
      return;
    }
    const isBookmarked = typeof req.body?.isBookmarked === 'boolean' ? req.body.isBookmarked : undefined;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 5000) : undefined;
    await execute(
      `INSERT INTO coding_user_meta (user_id, problem_id, is_bookmarked, notes, updated_at)
       VALUES ($1, $2, COALESCE($3, false), COALESCE($4, ''), NOW())
       ON CONFLICT (user_id, problem_id)
       DO UPDATE SET
         is_bookmarked = COALESCE($3, coding_user_meta.is_bookmarked),
         notes = COALESCE($4, coding_user_meta.notes),
         updated_at = NOW()`,
      [req.user!.userId, problem.id, isBookmarked ?? null, notes ?? null]
    );
    res.json({ success: true, message: 'Saved.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/coding/feedback - Open testing bug report & suggestion box
router.post('/feedback', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodingSchema();
    const schema = z.object({
      problemSlug: z.string().max(140).optional(),
      category: z.enum(['bug', 'test-case', 'feature', 'ui']).default('bug'),
      message: z.string().trim().min(5).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const id = uuidv4();
    await execute(
      `INSERT INTO coding_feedback (id, problem_slug, user_id, category, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, parsed.data.problemSlug || null, req.user?.userId || null, parsed.data.category, parsed.data.message]
    );
    res.status(201).json({ success: true, data: { id }, message: 'Thanks for the feedback!' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
