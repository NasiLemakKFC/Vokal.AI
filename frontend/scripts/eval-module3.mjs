import fs from "node:fs";
import Module from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const srcDir = path.join(frontendDir, "src");

function collectTsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

function compileNlp(outDir) {
  const inputs = collectTsFiles(path.join(srcDir, "lib", "nlp"));
  const program = ts.createProgram(inputs, {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    esModuleInterop: true,
    skipLibCheck: true,
    outDir,
    rootDir: srcDir,
    baseUrl: frontendDir,
    paths: { "@/*": ["src/*"] },
  });
  const res = program.emit();
  const diags = ts
    .getPreEmitDiagnostics(program)
    .concat(res.diagnostics)
    .filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (diags.length > 0) {
    throw new Error(diags.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("\n"));
  }
}

/**
 * 20 labelled Malaysian CS/IT behavioural interview answers covering:
 * - Full STAR (EN & BM/EN bilingual)
 * - Partial STAR (missing Task, missing Result, missing Situation, Action-only)
 * - Negated/unresolved outcomes & subtle implicit phrasing
 * Ground truth labels reflect human assessment of whether each STAR component
 * is genuinely present and which target question keywords appear in the answer.
 */
const DATASET = [
  {
    id: "S01",
    lang: "EN",
    role: "Software Engineer",
    question: "Tell me about a production bug you diagnosed and fixed.",
    questionKeywords: ["SQL", "API", "Debugging", "Docker"],
    answer:
      "During my internship at a Kuala Lumpur fintech startup, our checkout API suffered a 4-second latency spike during peak traffic. My task was to diagnose the bottleneck and bring response time under 500ms before release. I debugged the slow SQL queries, added composite database indexes, and wrote automated unit tests. As a result, API latency dropped by 78% to 380ms and timeout errors fell to zero.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["SQL", "API", "Debugging"],
  },
  {
    id: "S02",
    lang: "EN",
    role: "Frontend Developer",
    question: "Describe a time you improved web application performance.",
    questionKeywords: ["React", "TypeScript", "CSS", "Accessibility"],
    answer:
      "In my final year project at UTeM, the student portal built in React had sluggish page loads on mobile devices. My responsibility was to optimise the frontend rendering before the faculty demo. I refactored heavy components in TypeScript, lazy-loaded images, and cleaned up unused CSS rules. Consequently, the Lighthouse performance score increased from 54 to 92.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["React", "TypeScript", "CSS"],
  },
  {
    id: "S03",
    lang: "BM/EN",
    role: "Backend Engineer",
    question: "Tell me about a system error you resolved during your internship.",
    questionKeywords: ["SQL", "API", "Git", "Python"],
    answer:
      "Semasa latihan industri di Melaka, sistem tempahan klinik kami menghadapi ralat pangkalan data setiap kali ramai pengguna log masuk. Tugas saya adalah menyemak log pelayan dan mencari punca masalah. Saya membaiki query SQL dalam backend Python serta menolak perubahan melalui Git selepas ujian. Akhirnya, sistem menjadi 50% lebih laju dan stabil.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["SQL", "Git", "Python"],
  },
  {
    id: "S04",
    lang: "EN",
    role: "Data Analyst",
    question: "Share an experience where you automated a repetitive reporting task.",
    questionKeywords: ["Python", "SQL", "Excel", "Power BI"],
    answer:
      "At my previous industrial training placement, the operations team spent four hours every Monday manually merging sales spreadsheets. I was assigned to streamline the weekly report pipeline. I wrote a Python script to pull records via SQL and refresh our Power BI dashboard automatically. This reduced weekly reporting effort by 85% and eliminated copy-paste mistakes.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Python", "SQL", "Power BI"],
  },
  {
    id: "S05",
    lang: "EN",
    role: "Software Engineer",
    question: "Describe a disagreement with a teammate and how you resolved it.",
    questionKeywords: ["REST API", "Testing", "Git", "Agile"],
    answer:
      "During our Workshop 1 group project, a teammate and I disagreed on whether to use a monolithic backend or microservices for our REST API. I needed to keep the team aligned so we would not miss our sprint deadline. I prepared a short comparison of setup time, wrote integration testing stubs, and facilitated a discussion during our Agile stand-up. We agreed on a modular monolith and submitted two days early.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["REST API", "Testing", "Agile"],
  },
  {
    id: "S06",
    lang: "EN",
    role: "Software Engineer",
    question: "Tell me about a time you handled a tight deadline.",
    questionKeywords: ["Node.js", "MongoDB", "Testing", "CI/CD"],
    answer:
      "Last semester our capstone sponsor moved the prototype review forward by one week. I built the Node.js authentication routes and connected MongoDB collections over the weekend. I also added automated testing scripts before presenting.",
    // Missing explicit Task and missing Result
    truthStar: { situation: true, task: false, action: true, result: false },
    truthMatchedKeywords: ["Node.js", "MongoDB", "Testing"],
  },
  {
    id: "S07",
    lang: "EN",
    role: "Cybersecurity Analyst",
    question: "Describe a vulnerability you identified and mitigated.",
    questionKeywords: ["SQL Injection", "Authentication", "OWASP", "Firewall"],
    answer:
      "While auditing a student club website for our security course, I found unvalidated form parameters vulnerable to SQL Injection. My goal was to harden the login and search endpoints according to OWASP guidelines. I replaced concatenated strings with parameterised queries and enforced stronger authentication hashing. After re-testing with automated scans, zero critical vulnerabilities remained.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["SQL Injection", "Authentication", "OWASP"],
  },
  {
    id: "S08",
    lang: "BM/EN",
    role: "Software Engineer",
    question: "Tell me about a bug you could not fix immediately.",
    questionKeywords: ["API", "Logging", "Docker", "Debugging"],
    answer:
      "Semasa projek tahun akhir, modul API pembayaran kami kerap terhenti secara rawak. Tugas saya adalah menyiasat punca gangguan tersebut. Saya menyemak fail logging dan melakukan debugging pada pelayan ujian. Namun, sehingga tamat minggu tersebut kami masih tidak berjaya selesaikan isu itu lagi.",
    // Negated outcome -> Result is false
    truthStar: { situation: true, task: true, action: true, result: false },
    truthMatchedKeywords: ["API", "Logging", "Debugging"],
  },
  {
    id: "S09",
    lang: "EN",
    role: "Frontend Developer",
    question: "Tell me about a UI feature you built from scratch.",
    questionKeywords: ["React", "Tailwind", "TypeScript", "Figma"],
    answer:
      "I designed the dashboard cards in Figma, implemented responsive components with React and Tailwind CSS, and added TypeScript interfaces for API responses.",
    // Action only (no Situation, Task, Result)
    truthStar: { situation: false, task: false, action: true, result: false },
    truthMatchedKeywords: ["React", "Tailwind", "TypeScript", "Figma"],
  },
  {
    id: "S10",
    lang: "EN",
    role: "Backend Engineer",
    question: "Describe a time you improved database reliability.",
    questionKeywords: ["PostgreSQL", "Backup", "Docker", "Linux"],
    answer:
      "When our university lab server crashed before submission week, we risked losing test records stored in PostgreSQL. My objective was to restore the environment and prevent future data loss. I configured automated nightly backup scripts on Linux and containerised the database in Docker. As a result, recovery time dropped from three hours to under ten minutes.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["PostgreSQL", "Backup", "Docker", "Linux"],
  },
  {
    id: "S11",
    lang: "EN",
    role: "Software Engineer",
    question: "Tell me about a time you learned a new technology quickly.",
    questionKeywords: ["Next.js", "TypeScript", "GraphQL", "MongoDB"],
    answer:
      "At the start of our Workshop II project, our team decided to adopt Next.js and TypeScript even though I only knew basic JavaScript. I read the official documentation, built a small prototype connected to MongoDB, and shared setup notes with my teammates. In the end, our team shipped all core pages on schedule.",
    // Implicit task, explicit S, A, R
    truthStar: { situation: true, task: false, action: true, result: true },
    truthMatchedKeywords: ["Next.js", "TypeScript", "MongoDB"],
  },
  {
    id: "S12",
    lang: "EN",
    role: "Data Analyst",
    question: "Describe a data cleaning challenge you faced.",
    questionKeywords: ["Python", "Pandas", "SQL", "Visualization"],
    answer:
      "During a hackathon in Cyberjaya, our team received a noisy public transport dataset with 30% missing timestamps. My responsibility was to clean and validate the dataset before modelling. I wrote a Python pipeline using Pandas to deduplicate rows, impute missing intervals, and verify counts against SQL exports. This raised model accuracy by 14% and helped us reach the finals.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Python", "Pandas", "SQL"],
  },
  {
    id: "S13",
    lang: "BM/EN",
    role: "Frontend Developer",
    question: "Describe how you improved mobile usability for a project.",
    questionKeywords: ["React", "CSS", "Responsive", "Testing"],
    answer:
      "Dalam projek kelab pelajar, ramai pengguna mengadu paparan borang sukar ditekan pada telefon pintar. Saya mengubah susun atur CSS supaya lebih responsive dan menguji semula komponen React pada beberapa saiz skrin. Hasilnya, kadar pengisian borang meningkat sebanyak 40%.",
    // Situation, Action, Result (no explicit Task)
    truthStar: { situation: true, task: false, action: true, result: true },
    truthMatchedKeywords: ["React", "CSS", "Responsive"],
  },
  {
    id: "S14",
    lang: "EN",
    role: "Software Engineer",
    question: "Tell me about a mistake you made in code and how you handled it.",
    questionKeywords: ["Git", "Code Review", "Unit Testing", "CI/CD"],
    answer:
      "While pushing a hotfix during my internship, I accidentally merged an untested commit to the main branch on Git. My task was to revert the broken release immediately and prevent a repeat. I rolled back the branch, wrote unit testing coverage for the edge case, and enabled mandatory code review checks in our CI/CD pipeline. After that change, we had zero broken main-branch deployments for the rest of my term.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Git", "Code Review", "Unit Testing", "CI/CD"],
  },
  {
    id: "S15",
    lang: "EN",
    role: "Backend Engineer",
    question: "Explain a complex integration you built.",
    questionKeywords: ["REST API", "FastAPI", "JSON", "Authentication"],
    answer:
      "Our mock interview platform needed to link a web interface with a Python speech model. I built a FastAPI endpoint returning structured JSON metrics and added token authentication on the proxy route.",
    // Situation + Action only (no Task, no Result)
    truthStar: { situation: true, task: false, action: true, result: false },
    truthMatchedKeywords: ["FastAPI", "JSON", "Authentication"],
  },
  {
    id: "S16",
    lang: "EN",
    role: "QA Engineer",
    question: "Tell me about a critical defect you caught before launch.",
    questionKeywords: ["Testing", "Bug", "Automation", "API"],
    answer:
      "Two days before our client demo, I noticed duplicate orders appearing when users clicked submit twice quickly. My goal was to reproduce the race condition and verify a permanent fix. I created an automated API testing script to simulate concurrent requests and worked with the backend developer to add idempotency keys. Consequently, all 500 stress-test requests processed cleanly without duplicates.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Testing", "API", "Automation"],
  },
  {
    id: "S17",
    lang: "EN",
    role: "Software Engineer",
    question: "Describe a time you mentored or helped a teammate.",
    questionKeywords: ["Git", "JavaScript", "Debugging", "Communication"],
    answer:
      "During our database systems assignment, a junior teammate struggled with merge conflicts in Git and asynchronous JavaScript bugs. I walked him through interactive debugging step by step and shared a concise Git branch checklist. He completed his module on time and our group scored an A.",
    // Subtle/implicit Result ("scored an A") & no explicit Task
    truthStar: { situation: true, task: false, action: true, result: true },
    truthMatchedKeywords: ["Git", "JavaScript", "Debugging"],
  },
  {
    id: "S18",
    lang: "EN",
    role: "Cloud Engineer",
    question: "Tell me about a time you reduced server or cloud costs.",
    questionKeywords: ["Docker", "Linux", "Monitoring", "Cloud"],
    answer:
      "Our student startup sandbox on the cloud was exceeding our monthly student credit limit. My responsibility was to identify idle workloads and cut monthly spend by at least 30%. I added resource monitoring on Linux, consolidated three containers in Docker, and scheduled auto-shutdown overnight. As a result, monthly hosting costs dropped by 45%.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Docker", "Linux", "Monitoring", "Cloud"],
  },
  {
    id: "S19",
    lang: "BM/EN",
    role: "Software Engineer",
    question: "Tell me about a project challenge you faced recently.",
    questionKeywords: ["Python", "Database", "Testing", "API"],
    answer:
      "Saya biasanya akan baca dokumentasi dahulu, kemudian saya cuba buat ujian ringkas menggunakan Python dan semak sambungan database supaya tiada ralat.",
    // Generic/hypothetical habit: Action only, no Situation, no Task, no Result
    truthStar: { situation: false, task: false, action: true, result: false },
    truthMatchedKeywords: ["Python", "Database"],
  },
  {
    id: "S20",
    lang: "EN",
    role: "Software Engineer",
    question: "Tell me about a time you received critical feedback and acted on it.",
    questionKeywords: ["Code Review", "Documentation", "Testing", "API"],
    answer:
      "After our first sprint demo, our supervisor noted that our API endpoints lacked clear documentation and error handling. My task was to bring the backend up to production standards before the next evaluation. I added structured validation errors, wrote endpoint documentation, and expanded our automated testing suite. In the following review, the supervisor praised the clarity and all endpoints passed verification.",
    truthStar: { situation: true, task: true, action: true, result: true },
    truthMatchedKeywords: ["Documentation", "Testing", "API"],
  },
];

function metrics(tp, fp, fn) {
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    tp,
    fp,
    fn,
    precision: +(precision * 100).toFixed(1),
    recall: +(recall * 100).toFixed(1),
    f1: +(f1 * 100).toFixed(1),
  };
}

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "vokal-eval-m3-"));
try {
  compileNlp(outDir);
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith("@/")) {
      return origResolve.call(this, path.join(outDir, request.slice(2)), parent, isMain, options);
    }
    return origResolve.call(this, request, parent, isMain, options);
  };
  const require = Module.createRequire(import.meta.url);
  const { analyzeAnswer } = require(path.join(outDir, "lib", "nlp", "analyze.js"));

  const pillars = ["situation", "task", "action", "result"];
  const starCounts = Object.fromEntries(pillars.map((p) => [p, { tp: 0, fp: 0, fn: 0, tn: 0 }]));
  const kwCounts = { tp: 0, fp: 0, fn: 0 };
  const details = [];

  for (const sample of DATASET) {
    const res = analyzeAnswer(sample.answer, {
      role: sample.role,
      jobDescription: "",
      question: sample.question,
      questionKeywords: sample.questionKeywords,
    });

    const sampleErrors = [];
    for (const p of pillars) {
      const pred = Boolean(res.star[p].found);
      const truth = sample.truthStar[p];
      if (pred && truth) starCounts[p].tp++;
      else if (pred && !truth) {
        starCounts[p].fp++;
        sampleErrors.push(`FP:${p}`);
      } else if (!pred && truth) {
        starCounts[p].fn++;
        sampleErrors.push(`FN:${p}`);
      } else starCounts[p].tn++;
    }

    // Compare predicted matched keywords against ground truth for questionKeywords
    const qGroup = res.keywordGroups.find((g) => g.label === "Interview question");
    const predSet = new Set((qGroup?.matched || []).map((k) => k.toLowerCase()));
    const truthSet = new Set(sample.truthMatchedKeywords.map((k) => k.toLowerCase()));

    for (const kw of sample.questionKeywords) {
      const k = kw.toLowerCase();
      const pred = predSet.has(k);
      const truth = truthSet.has(k);
      if (pred && truth) kwCounts.tp++;
      else if (pred && !truth) {
        kwCounts.fp++;
        sampleErrors.push(`KW-FP:${kw}`);
      } else if (!pred && truth) {
        kwCounts.fn++;
        sampleErrors.push(`KW-FN:${kw}`);
      }
    }

    details.push({ id: sample.id, lang: sample.lang, errors: sampleErrors });
  }

  const perPillar = {};
  let totalTp = 0, totalFp = 0, totalFn = 0;
  for (const p of pillars) {
    const c = starCounts[p];
    perPillar[p] = { ...c, ...metrics(c.tp, c.fp, c.fn) };
    totalTp += c.tp;
    totalFp += c.fp;
    totalFn += c.fn;
  }

  const starOverall = { tp: totalTp, fp: totalFp, fn: totalFn, ...metrics(totalTp, totalFp, totalFn) };
  const kwOverall = { ...kwCounts, ...metrics(kwCounts.tp, kwCounts.fp, kwCounts.fn) };

  const summary = {
    sampleCount: DATASET.length,
    enSamples: DATASET.filter((d) => d.lang === "EN").length,
    bmEnSamples: DATASET.filter((d) => d.lang === "BM/EN").length,
    starPerPillar: perPillar,
    starOverall,
    keywordsOverall: kwOverall,
    errorCases: details.filter((d) => d.errors.length > 0),
  };

  console.log(JSON.stringify(summary, null, 2));
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
