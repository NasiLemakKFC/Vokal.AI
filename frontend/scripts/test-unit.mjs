import assert from "node:assert/strict";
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
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

function compileLibModules(outDir) {
  const inputs = [
    ...collectTsFiles(path.join(srcDir, "lib", "nlp")),
    ...collectTsFiles(path.join(srcDir, "lib", "interview")),
    path.join(srcDir, "lib", "authConfig.ts"),
    path.join(srcDir, "lib", "localSessionStore.ts"),
    path.join(srcDir, "lib", "vision", "visionCoach.ts"),
    path.join(srcDir, "lib", "vision", "cameraStream.ts"),
  ];
  const options = {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
    skipLibCheck: true,
    outDir,
    rootDir: srcDir,
    baseUrl: frontendDir,
    paths: { "@/*": ["src/*"] },
  };
  const program = ts.createProgram(inputs, options);
  const emitResult = program.emit();
  const diagnostics = ts
    .getPreEmitDiagnostics(program)
    .concat(emitResult.diagnostics)
    .filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (diagnostics.length > 0) {
    const msg = diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n");
    throw new Error(`TypeScript compile failed:\n${msg}`);
  }
}

async function runSuite(outDir) {
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith("@/")) {
      const mapped = path.join(outDir, request.slice(2));
      return origResolve.call(this, mapped, parent, isMain, options);
    }
    return origResolve.call(this, request, parent, isMain, options);
  };

  const require = Module.createRequire(import.meta.url);
  const { classifyStarSentence, analyzeStar } = require(
    path.join(outDir, "lib", "nlp", "star.js")
  );
  const { analyzeAnswer } = require(path.join(outDir, "lib", "nlp", "analyze.js"));
  const { computeAnswerMetrics, computeSessionMetrics } = require(
    path.join(outDir, "lib", "nlp", "sessionStore.js")
  );
  const { normalizeAiPayload } = require(
    path.join(outDir, "lib", "interview", "llmProvider.js")
  );
  const { buildOfflinePreparation } = require(
    path.join(outDir, "lib", "interview", "offlineGenerator.js")
  );
  const { parseAuthEnabled, LOCAL_USER_ID } = require(
    path.join(outDir, "lib", "authConfig.js")
  );
  const {
    DuplicateSessionError,
    insertLocalSession,
    listLocalSessions,
    listLocalSessionSummaries,
    getLocalSessionById,
    deleteLocalSession,
  } = require(path.join(outDir, "lib", "localSessionStore.js"));
  const { VisionCoachAnalyzer } = require(
    path.join(outDir, "lib", "vision", "visionCoach.js")
  );
  const { buildCameraConstraints, requestCameraStream } = require(
    path.join(outDir, "lib", "vision", "cameraStream.js")
  );

  // 1. STAR sentence classification (English + Bahasa Melayu + negated outcome guard)
  assert.equal(
    classifyStarSentence("During my internship, our checkout API kept timing out."),
    "situation"
  );
  assert.equal(
    classifyStarSentence("My responsibility was to reduce response latency."),
    "task"
  );
  assert.equal(
    classifyStarSentence("I debugged the SQL queries and optimized the indexes."),
    "action"
  );
  assert.equal(
    classifyStarSentence("As a result, latency dropped by 70% within two days."),
    "result"
  );
  assert.notEqual(
    classifyStarSentence("Kami masih tidak berjaya selesaikan isu itu lagi."),
    "result",
    "Negated 'tidak berjaya' must not classify as Result"
  );

  const bmStar = analyzeStar(
    "Semasa latihan industri, sistem kami menghadapi ralat. Tugas saya adalah menyemak log. Saya membaiki query SQL. Akhirnya sistem lebih laju dan stabil."
  );
  assert.equal(bmStar.sections.situation.found, true);
  assert.equal(bmStar.sections.task.found, true);
  assert.equal(bmStar.sections.action.found, true);
  assert.equal(bmStar.sections.result.found, true);

  // 2. Keyword & STAR combined analysis
  const analysis = analyzeAnswer(
    "During my FYP, the checkout database had high latency. My task was to fix slow Python SQL queries. I debugged the API and added unit testing. As a result, latency dropped by 60%.",
    {
      role: "Software Engineer",
      jobDescription: "Looking for Python, SQL, and Docker experience.",
      question: "Tell me about a performance issue you solved.",
      questionKeywords: ["Python", "SQL", "Docker"],
    }
  );
  assert.equal(analysis.star.situation.found, true);
  assert.equal(analysis.star.result.found, true);
  assert.ok(analysis.matchedCount >= 2, "Expected Python & SQL to match");
  assert.ok(analysis.missingCount >= 1, "Expected Docker to be missing");

  // 3. Session & answer metric weighting
  const textOnly = computeAnswerMetrics({
    question: "Q1",
    transcript: "During my internship my task was to debug SQL. I fixed it. As a result latency dropped 50%.",
    analysis,
    speech: null,
    vision: null,
  });
  assert.equal(textOnly.deliveryScore, null);
  assert.equal(textOnly.presenceScore, null);
  assert.equal(
    textOnly.overallScore,
    Math.round(textOnly.starScore * 0.85 + analysis.coverage * 0.15),
    "Text-only overallScore should blend STAR (85%) and keyword coverage (15%)"
  );

  // 3b. LLM semantic STAR evaluation rubric weighting
  const llmGraded = computeAnswerMetrics({
    question: "Q1",
    transcript: "During my internship my task was to debug SQL. I fixed it. As a result latency dropped 50%.",
    analysis: {
      ...analysis,
      llmEvaluation: {
        provider: "groq",
        model: "openai/gpt-oss-20b",
        pillarScores: { situation: 80, task: 70, action: 90, result: 88 },
        pillarFeedback: {
          situation: "Clear context.",
          task: "Clarify constraints.",
          action: "Strong technical detail.",
          result: "Quantified 50% gain.",
        },
        relevanceScore: 92,
        relevanceNote: "Directly answered.",
        ownershipNote: "Clear personal 'I' steps.",
        starProportion: { situation: 20, task: 15, action: 45, result: 20 },
        proportionFeedback: "Well balanced.",
        strongerRewrite: { targetPillar: "task", example: "My goal was to cut p95 latency under [X ms]." },
        topCoaching: ["Clarify SLA target in Task."],
      },
    },
    speech: null,
    vision: null,
  });
  assert.equal(llmGraded.starScore, 82); // (80+70+90+88)/4
  assert.equal(llmGraded.starPillarScores.action, 90);

  const multimodal = computeSessionMetrics([
    {
      question: "Q1",
      transcript: "During my internship my task was to debug SQL. I fixed it. As a result latency dropped 50%.",
      analysis,
      speech: {
        wpm: 140,
        fillersPerMin: 0.5,
        fillerCount: 1,
        fillers: ["um ×1"],
        longPauses: 0,
        fluencyScore: 92,
        durationSec: 60,
        transcript: "clean",
      },
      vision: {
        eyeContactScore: 88,
        postureScore: 92,
        eyeNudges: 0,
        postureNudges: 1,
        totalFrames: 100,
      },
    },
  ]);
  assert.equal(multimodal.deliveryScore, 92);
  assert.equal(multimodal.presenceScore, 87); // (88+92)/2 - 1*3

  // 4. Anti-hallucination verification in normalizeAiPayload
  const rawAiJson = JSON.stringify({
    tailorReport: {
      matchScore: 95,
      verdict: "Strong Fit",
      summary: "Candidate is strong in Python and Kubernetes.",
      matchedSkills: ["Python", "Kubernetes"], // Kubernetes is NOT in resume
      missingSkills: ["Docker"],
      tailoringTips: ["Mention Docker"],
    },
    questions: [
      {
        type: "resume_deep_dive",
        prompt: "Tell me about your Python REST API work in your final year project.",
        keywords: ["Python", "REST API"],
        rationale: "Probes real project experience.",
      },
    ],
  });
  const normalized = normalizeAiPayload(rawAiJson, {
    mode: "role",
    company: "",
    role: "Software Engineer",
    jobDescription: "Requires Python, Kubernetes, Docker.",
    resumeText: "Built a Python REST API for university clinic booking.",
    questionCount: 3,
  });
  assert.deepEqual(normalized.tailorReport.matchedSkills, ["Python"]);
  assert.ok(normalized.tailorReport.missingSkills.includes("Kubernetes"));
  assert.ok(
    (normalized.tailorReport.matchScore ?? 100) < 95,
    "Hallucinated skill must reduce matchScore"
  );
  assert.equal(normalized.questions.length, 3, "Should pad to requested questionCount");

  // 5. 3 / 5 / 7 question counts in offline preparation & AI padding
  for (const count of [3, 5, 7]) {
    const offline = buildOfflinePreparation({
      mode: "role",
      company: "",
      role: "Frontend Developer",
      jobDescription: "React, TypeScript, CSS, Testing, Accessibility",
      resumeText: "",
      experienceLevel: "internship",
      questionCount: count,
    });
    assert.equal(offline.questions.length, count, `Offline prep should return ${count} questions`);
    const uniquePrompts = new Set(offline.questions.map((q) => q.prompt));
    assert.equal(uniquePrompts.size, count, `Offline prep should return ${count} distinct questions`);
  }

  const padded7 = normalizeAiPayload(rawAiJson, {
    mode: "role",
    company: "",
    role: "Software Engineer",
    jobDescription: "Requires Python, Kubernetes, Docker.",
    resumeText: "Built a Python REST API for university clinic booking.",
    experienceLevel: "fresh_grad",
    questionCount: 7,
  });
  assert.equal(padded7.questions.length, 7, "Should support padding up to 7 questions");

  // 6. Auth flag parsing (disabled by default)
  assert.equal(parseAuthEnabled(undefined), false);
  assert.equal(parseAuthEnabled(""), false);
  assert.equal(parseAuthEnabled("false"), false);
  assert.equal(parseAuthEnabled("0"), false);
  assert.equal(parseAuthEnabled("true"), true);
  assert.equal(parseAuthEnabled("TRUE"), true);
  assert.equal(parseAuthEnabled("1"), true);
  assert.match(LOCAL_USER_ID, /^[0-9a-f]{24}$/, "LOCAL_USER_ID must be valid 24-hex ObjectId");

  // 7. Local JSON session fallback CRUD, search, filter, sort, pagination
  const prevLocalFile = process.env.LOCAL_SESSIONS_FILE;
  process.env.LOCAL_SESSIONS_FILE = path.join(outDir, "local-sessions.json");
  try {
    const sampleAnalysis = analyzeAnswer(
      "During my internship, my task was to fix slow queries. I added an index and latency dropped by 40%.",
      "Describe a bug you fixed."
    );
    const baseAnswer = {
      question: "Describe a performance bug you diagnosed.",
      transcript:
        "During my internship, my task was to fix slow queries. I added an index and latency dropped by 40%.",
      analysis: sampleAnalysis,
    };

    await insertLocalSession(LOCAL_USER_ID, {
      id: "local-1",
      completedAt: "2026-01-10T10:00:00.000Z",
      mode: "company",
      company: "Grab Malaysia",
      role: "Backend Engineer",
      jobDescription: "",
      answers: [baseAnswer],
      overallScore: 72,
      starScore: 75,
      deliveryScore: 70,
      presenceScore: 71,
    });
    await insertLocalSession(LOCAL_USER_ID, {
      id: "local-2",
      completedAt: "2026-01-12T10:00:00.000Z",
      mode: "role",
      company: "",
      role: "Frontend Developer",
      jobDescription: "",
      answers: [baseAnswer],
      overallScore: 91,
      starScore: 90,
      deliveryScore: 92,
      presenceScore: 91,
    });

    await assert.rejects(
      () =>
        insertLocalSession(LOCAL_USER_ID, {
          id: "local-1",
          completedAt: "2026-01-13T10:00:00.000Z",
          mode: "role",
          company: "",
          role: "Duplicate",
          jobDescription: "",
          answers: [baseAnswer],
        }),
      (err) => err instanceof DuplicateSessionError && err.code === 11000
    );

    const all = await listLocalSessions(LOCAL_USER_ID);
    assert.equal(all.length, 2);
    assert.equal(all[0].id, "local-2", "Newest session should come first");

    const filtered = await listLocalSessionSummaries(LOCAL_USER_ID, {
      page: 1,
      limit: 10,
      q: "grab",
      mode: "company",
      sort: "newest",
    });
    assert.equal(filtered.total, 1);
    assert.equal(filtered.summaries[0].id, "local-1");

    const sortedLowest = await listLocalSessionSummaries(LOCAL_USER_ID, {
      page: 1,
      limit: 1,
      sort: "lowest",
    });
    assert.equal(sortedLowest.summaries[0].id, "local-1");
    assert.equal(sortedLowest.hasMore, true);

    const fetched = await getLocalSessionById(LOCAL_USER_ID, "local-2");
    assert.equal(fetched?.role, "Frontend Developer");

    assert.equal(await deleteLocalSession(LOCAL_USER_ID, "local-1"), true);
    assert.equal(await deleteLocalSession(LOCAL_USER_ID, "local-1"), false);
    assert.equal((await listLocalSessions(LOCAL_USER_ID)).length, 1);
  } finally {
    if (prevLocalFile === undefined) {
      delete process.env.LOCAL_SESSIONS_FILE;
    } else {
      process.env.LOCAL_SESSIONS_FILE = prevLocalFile;
    }
  }

  // 8. VisionCoachAnalyzer: guided 1.5s calibration & calibrated relative upward gaze/iris
  {
    const makeFace = ({ pitchRatio = 0.25, irisYRatio = 0.5 } = {}) => {
      const lms = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
      // Eye outer corners at y = 0.40, chin at y = 0.60 => faceHeight = 0.20
      lms[33] = { x: 0.42, y: 0.40, z: 0 };
      lms[133] = { x: 0.47, y: 0.40, z: 0 };
      lms[263] = { x: 0.58, y: 0.40, z: 0 };
      lms[362] = { x: 0.53, y: 0.40, z: 0 };
      lms[152] = { x: 0.50, y: 0.60, z: 0 };
      lms[1] = { x: 0.50, y: 0.40 + pitchRatio * 0.20, z: 0 };
      // Upper/lower eyelid aperture of 0.02 height
      lms[159] = { x: 0.445, y: 0.39, z: 0 };
      lms[145] = { x: 0.445, y: 0.41, z: 0 };
      lms[386] = { x: 0.555, y: 0.39, z: 0 };
      lms[374] = { x: 0.555, y: 0.41, z: 0 };
      // Iris vertical position between upper (0.39) and lower (0.41)
      lms[468] = { x: 0.445, y: 0.39 + irisYRatio * 0.02, z: 0 };
      lms[473] = { x: 0.555, y: 0.39 + irisYRatio * 0.02, z: 0 };
      return lms;
    };

    const makePose = () => {
      const lms = Array.from({ length: 15 }, () => ({
        x: 0.5,
        y: 0.5,
        z: 0,
        visibility: 0.95,
      }));
      lms[0] = { x: 0.50, y: 0.43, z: 0, visibility: 0.99 };
      lms[11] = { x: 0.32, y: 0.72, z: 0, visibility: 0.99 };
      lms[12] = { x: 0.68, y: 0.72, z: 0, visibility: 0.99 };
      return lms;
    };

    const makeBlendshapes = ({
      down = 0.33,
      up = 0.02,
      outL = 0.04,
      inR = 0.04,
      blink = 0.05,
    } = {}) => [
      { categoryName: "eyeBlinkLeft", score: blink },
      { categoryName: "eyeBlinkRight", score: blink },
      { categoryName: "eyeLookDownLeft", score: down },
      { categoryName: "eyeLookDownRight", score: down },
      { categoryName: "eyeLookUpLeft", score: up },
      { categoryName: "eyeLookUpRight", score: up },
      { categoryName: "eyeLookOutLeft", score: outL },
      { categoryName: "eyeLookInLeft", score: 0.02 },
      { categoryName: "eyeLookOutRight", score: 0.02 },
      { categoryName: "eyeLookInRight", score: inR },
    ];

    const coach = new VisionCoachAnalyzer();
    const pose = makePose();
    const neutralFace = makeFace({ pitchRatio: 0.25, irisYRatio: 0.50 });
    const neutralBlend = makeBlendshapes({ down: 0.33, up: 0.02 });

    // Before guided calibration starts, should not silently auto-calibrate
    const pre = coach.processLandmarks(neutralFace, neutralBlend, pose, 640, 360, 100, false);
    assert.equal(pre.isCalibrated, false);
    assert.equal(pre.isCalibrating, false);
    assert.equal(pre.eyeContactOk, true, "Low-camera neutral pitch=0.25 should stay OK before calibration");

    // Start 1.5s guided calibration
    coach.startCalibration();
    let frame = null;
    for (let t = 1000; t <= 2300; t += 150) {
      frame = coach.processLandmarks(neutralFace, neutralBlend, pose, 640, 360, t, false);
      assert.equal(frame.isCalibrating, true);
      assert.equal(frame.eyeNudgeCue, null);
    }
    // Complete at >= 1500ms
    const done = coach.processLandmarks(neutralFace, neutralBlend, pose, 640, 360, 2600, false);
    assert.equal(done.isCalibrating, false);
    assert.equal(done.isCalibrated, true);
    assert.equal(done.calibrationCapturedNotice, true);
    assert.equal(done.calibrationVersion, 1);
    assert.equal(done.debug.baselineGazeY, 0.31);
    assert.equal(done.debug.baselinePitchRatio, 0.25);
    assert.equal(done.debug.baselineIrisY, 0.5);

    // Straight at lens stays OK with 0 upward delta
    const straight = coach.processLandmarks(neutralFace, neutralBlend, pose, 640, 360, 3000, false);
    assert.equal(straight.eyeContactOk, true);
    assert.equal(straight.debug.gazeUpDelta, 0);

    // Clearly looking above camera: D drops 0.33 -> 0.10, U stays tiny (0.04) => gazeUpDelta = 0.25 > 0.18
    const aboveStrong = coach.processLandmarks(
      neutralFace,
      makeBlendshapes({ down: 0.10, up: 0.04 }),
      pose,
      640,
      360,
      3200,
      false
    );
    assert.equal(aboveStrong.eyeContactOk, false, "Should detect looking above camera via relative gazeY drop even when gazeUp is tiny");
    assert.equal(aboveStrong.debug.gazeUpDelta, 0.25);

    // Combined moderate upward gaze (gazeUpDelta = 0.15) + upward iris shift (irisUpDelta = 0.08)
    const aboveCombined = coach.processLandmarks(
      makeFace({ pitchRatio: 0.25, irisYRatio: 0.42 }),
      makeBlendshapes({ down: 0.19, up: 0.03 }),
      pose,
      640,
      360,
      3400,
      false
    );
    assert.equal(aboveCombined.eyeContactOk, false, "Should detect looking above camera via combined relative gaze + vertical iris");

    // Normal screen <-> lens shift without iris lift stays OK (no false positive)
    const minorShift = coach.processLandmarks(
      makeFace({ pitchRatio: 0.25, irisYRatio: 0.48 }),
      makeBlendshapes({ down: 0.23, up: 0.03 }),
      pose,
      640,
      360,
      3600,
      false
    );
    assert.equal(minorShift.eyeContactOk, true, "Normal screen-to-lens eye shift should remain OK");

    // Looking down & sideways still detected normally
    const lookingDown = coach.processLandmarks(
      neutralFace,
      makeBlendshapes({ down: 0.60, up: 0.01 }),
      pose,
      640,
      360,
      3800,
      false
    );
    assert.equal(lookingDown.eyeContactOk, false);

    const lookingSide = coach.processLandmarks(
      neutralFace,
      makeBlendshapes({ down: 0.33, up: 0.02, outL: 0.65, inR: 0.60 }),
      pose,
      640,
      360,
      4000,
      false
    );
    assert.equal(lookingSide.eyeContactOk, false);
  }

  // 9. Camera switching constraints & fallback (never silently fall back to built-in webcam)
  {
    const explicit = buildCameraConstraints("usb-cam-2");
    assert.equal(explicit.audio, false);
    assert.deepEqual(explicit.video.deviceId, { exact: "usb-cam-2" });
    assert.equal(explicit.video.width?.min, undefined);
    assert.equal(explicit.video.height?.min, undefined);
    assert.equal(explicit.video.frameRate?.min, undefined);
    assert.equal(explicit.video.aspectRatio, undefined);

    const explicitRelaxed = buildCameraConstraints("usb-cam-2", true);
    assert.deepEqual(explicitRelaxed, {
      video: { deviceId: { exact: "usb-cam-2" } },
      audio: false,
    });

    const defaultCam = buildCameraConstraints("");
    assert.equal(defaultCam.video.facingMode, "user");
    assert.equal(defaultCam.video.deviceId, undefined);

    // Falls back to relaxed exact-deviceId constraints on OverconstrainedError
    const seen = [];
    const fakeStream = { id: "usb-cam-2-stream" };
    const resolved = await requestCameraStream(async (constraints) => {
      seen.push(constraints);
      if (seen.length === 1) {
        const err = new Error("overconstrained");
        err.name = "OverconstrainedError";
        throw err;
      }
      return fakeStream;
    }, "usb-cam-2");
    assert.equal(resolved, fakeStream);
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[0].video.deviceId, { exact: "usb-cam-2" });
    assert.deepEqual(seen[1], { video: { deviceId: { exact: "usb-cam-2" } }, audio: false });

    // Retries once on transient NotReadableError when switching from an active camera
    let busyCalls = 0;
    const retried = await requestCameraStream(
      async () => {
        busyCalls += 1;
        if (busyCalls === 1) {
          const err = new Error("busy");
          err.name = "NotReadableError";
          throw err;
        }
        return fakeStream;
      },
      "usb-cam-2",
      { retryOnBusy: true, busyRetryDelayMs: 5 }
    );
    assert.equal(retried, fakeStream);
    assert.equal(busyCalls, 2);
  }

  console.log("PASS  All unit tests (STAR, keywords, scoring, 3/5/7Q, LLM grounding, auth flag, local store, calibrated vision, camera switching)");
}

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "vokal-unit-"));
try {
  compileLibModules(outDir);
  await runSuite(outDir);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
