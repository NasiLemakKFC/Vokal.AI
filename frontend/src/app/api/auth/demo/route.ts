import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ObjectId } from "mongodb";
import {
  createAuthSession,
  hashPassword,
  isAuthEnabled,
  setSessionCookie,
} from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rateLimit";
import { computeSessionMetrics, type SavedAnswer } from "@/lib/nlp/sessionStore";
import type { PracticeSessionDoc } from "@/lib/sessionSerializer";

export const DEMO_EMAIL = "demo@vokal.ai";
const DEMO_NAME = "Demo Candidate";

function buildSeedSessions(userId: ObjectId): PracticeSessionDoc[] {
  const now = Date.now();
  const threeDaysAgo = new Date(now - 3 * 24 * 60 * 60 * 1000);
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000);

  const olderAnswers: SavedAnswer[] = [
    {
      question:
        "Tell me about a challenging bug or system bottleneck you diagnosed across code or APIs.",
      transcript:
        "During my final year project at UTeM, our clinic queue web app became slow during user testing. My task was to investigate why pages loaded slowly. I checked the backend logs and added pagination to the database query.",
      durationSec: 52,
      analysis: {
        star: {
          situation: {
            found: true,
            explanation: "Detected 1 situation sentence based on language cues.",
            suggestion: "Good project context; mention the user scale briefly.",
            sentences: [
              "During my final year project at UTeM, our clinic queue web app became slow during user testing.",
            ],
          },
          task: {
            found: true,
            explanation: "Detected 1 task sentence based on language cues.",
            suggestion: "Clarify your target latency or deadline.",
            sentences: ["My task was to investigate why pages loaded slowly."],
          },
          action: {
            found: true,
            explanation: "Detected 1 action sentence based on language cues.",
            suggestion: "Name the profiling tools and SQL indexes you inspected.",
            sentences: [
              "I checked the backend logs and added pagination to the database query.",
            ],
          },
          result: {
            found: false,
            explanation: "No clear result statement was detected.",
            suggestion: "Close with a concrete before-and-after latency metric.",
            sentences: [],
          },
        },
        sentences: [
          {
            text: "During my final year project at UTeM, our clinic queue web app became slow during user testing.",
            section: "situation",
          },
          {
            text: "My task was to investigate why pages loaded slowly.",
            section: "task",
          },
          {
            text: "I checked the backend logs and added pagination to the database query.",
            section: "action",
          },
        ],
        keywordGroups: [
          {
            category: "question",
            label: "Question concepts",
            matched: ["Database", "Debugging"],
            missing: ["Root cause", "Measured result"],
          },
        ],
        matchedCount: 2,
        missingCount: 2,
        coverage: 50,
        coaching: [
          "Finish with a quantified before-and-after outcome so the interviewer sees your impact.",
          "Specify the profiling command or query plan you used to confirm the root cause.",
        ],
      },
      speech: {
        wpm: 112,
        fillersPerMin: 3.4,
        fillerCount: 3,
        fillers: ["um ×2", "lah ×1"],
        manglishCount: 1,
        manglishFillers: ["lah ×1"],
        longPauses: 1,
        fluencyScore: 72,
        durationSec: 52,
        transcript:
          "During my final year project at UTeM, our clinic queue web app became slow during user testing. My task was to investigate why pages loaded slowly. I checked the backend logs and added pagination to the database query.",
        rawTranscript:
          "Um, during my final year project at UTeM, our clinic queue web app became slow during user testing lah. My task was to investigate why pages loaded slowly. Um, I checked the backend logs and added pagination to the database query.",
        pauseEvents: [{ afterWord: "slowly.", atSec: 21.4, lengthSec: 2.3 }],
      },
      vision: {
        eyeContactScore: 74,
        postureScore: 80,
        eyeNudges: 2,
        postureNudges: 1,
        totalFrames: 420,
        timeline: [
          { sec: 0, eyeContact: 86, posture: 88 },
          { sec: 5, eyeContact: 82, posture: 84 },
          { sec: 10, eyeContact: 70, posture: 80 },
          { sec: 15, eyeContact: 64, posture: 76 },
          { sec: 20, eyeContact: 72, posture: 78 },
        ],
      },
    },
  ];

  const latestAnswers: SavedAnswer[] = [
    {
      question:
        "Your resume highlights optimizing slow PostgreSQL queries during your FinTech internship. Walk me through how you diagnosed the issue and verified the fix.",
      transcript:
        "During my six-month software engineering internship at FinTech Solutions, our transaction history REST API became slow during peak hours. My responsibility was to bring p95 response times under 300 milliseconds before the next release. I profiled PostgreSQL with EXPLAIN ANALYZE, identified a missing composite index on user ID and timestamp, added the index, and wrote TypeScript unit tests to verify the API. As a result, p95 latency dropped from 640 milliseconds to 180 milliseconds, a 72% speed improvement.",
      durationSec: 78,
      analysis: {
        star: {
          situation: {
            found: true,
            explanation: "Clear internship context and production bottleneck.",
            suggestion: "Concise and well-framed situation.",
            sentences: [
              "During my six-month software engineering internship at FinTech Solutions, our transaction history REST API became slow during peak hours.",
            ],
          },
          task: {
            found: true,
            explanation: "Personal responsibility and measurable 300ms target stated.",
            suggestion: "Strong target definition in Task.",
            sentences: [
              "My responsibility was to bring p95 response times under 300 milliseconds before the next release.",
            ],
          },
          action: {
            found: true,
            explanation: "Specific debugging tool, index design, and unit test verification.",
            suggestion: "Mention how you rolled out the index safely without table locks.",
            sentences: [
              "I profiled PostgreSQL with EXPLAIN ANALYZE, identified a missing composite index on user ID and timestamp, added the index, and wrote TypeScript unit tests to verify the API.",
            ],
          },
          result: {
            found: true,
            explanation: "Quantified 72% latency improvement (640 ms to 180 ms).",
            suggestion: "Excellent quantified result.",
            sentences: [
              "As a result, p95 latency dropped from 640 milliseconds to 180 milliseconds, a 72% speed improvement.",
            ],
          },
        },
        sentences: [
          {
            text: "During my six-month software engineering internship at FinTech Solutions, our transaction history REST API became slow during peak hours.",
            section: "situation",
          },
          {
            text: "My responsibility was to bring p95 response times under 300 milliseconds before the next release.",
            section: "task",
          },
          {
            text: "I profiled PostgreSQL with EXPLAIN ANALYZE, identified a missing composite index on user ID and timestamp, added the index, and wrote TypeScript unit tests to verify the API.",
            section: "action",
          },
          {
            text: "As a result, p95 latency dropped from 640 milliseconds to 180 milliseconds, a 72% speed improvement.",
            section: "result",
          },
        ],
        keywordGroups: [
          {
            category: "question",
            label: "Target role & resume keywords",
            matched: ["PostgreSQL", "REST API", "TypeScript", "Unit Testing"],
            missing: ["Monitoring"],
          },
        ],
        matchedCount: 4,
        missingCount: 1,
        coverage: 80,
        coaching: [
          "Mention whether you created the PostgreSQL index concurrently to avoid blocking live traffic.",
          "Tie the 72% latency drop back to customer experience or checkout conversion.",
        ],
        llmEvaluation: {
          provider: "groq",
          model: "demo-sample",
          pillarScores: { situation: 88, task: 90, action: 86, result: 94 },
          pillarFeedback: {
            situation: "Clear business context and timeframe without rambling.",
            task: "Explicit personal accountability and a concrete 300ms SLA goal.",
            action: "Strong use of EXPLAIN ANALYZE and unit testing; add zero-downtime rollout detail.",
            result: "Standout before-and-after metric (640 ms to 180 ms, 72% faster).",
          },
          relevanceScore: 95,
          relevanceNote: "Directly addresses the resume deep-dive prompt with concrete SQL evidence.",
          ownershipNote: "Consistent 'I' ownership throughout diagnosis, indexing, and verification.",
          starProportion: { situation: 18, task: 14, action: 46, result: 22 },
          proportionFeedback: "Well-balanced STAR pacing right around the ideal 15/10/55/20 distribution.",
          strongerRewrite: {
            targetPillar: "action",
            example:
              "I ran EXPLAIN ANALYZE on our top slow queries, created a composite index concurrently on (user_id, created_at) to avoid write locks during peak hours, and added automated TypeScript integration tests to guard against query regressions.",
          },
          topCoaching: [
            "Note zero-downtime index rollout (CREATE INDEX CONCURRENTLY) to show production readiness.",
            "Briefly mention how you monitored p95 latency post-deploy.",
          ],
        },
      },
      speech: {
        wpm: 138,
        fillersPerMin: 0.8,
        fillerCount: 1,
        fillers: ["um ×1"],
        manglishCount: 0,
        manglishFillers: [],
        longPauses: 0,
        fluencyScore: 93,
        durationSec: 78,
        transcript:
          "During my six-month software engineering internship at FinTech Solutions, our transaction history REST API became slow during peak hours. My responsibility was to bring p95 response times under 300 milliseconds before the next release. I profiled PostgreSQL with EXPLAIN ANALYZE, identified a missing composite index on user ID and timestamp, added the index, and wrote TypeScript unit tests to verify the API. As a result, p95 latency dropped from 640 milliseconds to 180 milliseconds, a 72% speed improvement.",
        rawTranscript:
          "During my six-month software engineering internship at FinTech Solutions, our transaction history REST API became slow during peak hours. My responsibility was to bring p95 response times under 300 milliseconds before the next release. Um, I profiled PostgreSQL with EXPLAIN ANALYZE, identified a missing composite index on user ID and timestamp, added the index, and wrote TypeScript unit tests to verify the API. As a result, p95 latency dropped from 640 milliseconds to 180 milliseconds, a 72% speed improvement.",
        pauseEvents: [],
      },
      vision: {
        eyeContactScore: 88,
        postureScore: 91,
        eyeNudges: 0,
        postureNudges: 0,
        totalFrames: 640,
        timeline: [
          { sec: 0, eyeContact: 92, posture: 94 },
          { sec: 5, eyeContact: 90, posture: 92 },
          { sec: 10, eyeContact: 86, posture: 90 },
          { sec: 15, eyeContact: 84, posture: 88 },
          { sec: 20, eyeContact: 90, posture: 92 },
        ],
      },
    },
    {
      question:
        "This Grab Malaysia role relies on Docker and Redis caching, which are less visible on your resume. Tell me about a time you ramped up quickly on an unfamiliar tool.",
      transcript:
        "During my final year project at UTeM, we had to deploy our Node.js app reliably and I had never used Docker before. My task was to set up a reproducible environment for my four teammates. I read the official documentation, built a small prototype Dockerfile locally, and shared a setup guide on Git so everyone could run the same environment.",
      durationSec: 54,
      followUp: {
        pillarLabel: "Missing Result",
        prompt:
          "What measurable outcome or concrete improvement proved your solution worked?",
        transcript:
          "As a result, onboarding time for all four teammates dropped from two hours to under ten minutes, and we had zero environment mismatch bugs during our final presentation.",
        durationSec: 16,
        wpm: 134,
        fillerCount: 0,
        fluencyScore: 96,
      },
      analysis: {
        star: {
          situation: {
            found: true,
            explanation: "Clear FYP deployment context.",
            suggestion: "Good concise setup.",
            sentences: [
              "During my final year project at UTeM, we had to deploy our Node.js app reliably and I had never used Docker before.",
            ],
          },
          task: {
            found: true,
            explanation: "Clear personal objective for the team.",
            suggestion: "Solid team responsibility statement.",
            sentences: [
              "My task was to set up a reproducible environment for my four teammates.",
            ],
          },
          action: {
            found: true,
            explanation: "Concrete ramp-up steps and documentation.",
            suggestion: "Add one sentence explaining how you would apply the same method to Redis caching.",
            sentences: [
              "I read the official documentation, built a small prototype Dockerfile locally, and shared a setup guide on Git so everyone could run the same environment.",
            ],
          },
          result: {
            found: true,
            explanation: "Quantified outcome completed via follow-up turn.",
            suggestion: "Great quantified result — include this directly in your initial answer next time.",
            sentences: [
              "As a result, onboarding time for all four teammates dropped from two hours to under ten minutes, and we had zero environment mismatch bugs during our final presentation.",
            ],
          },
        },
        sentences: [
          {
            text: "During my final year project at UTeM, we had to deploy our Node.js app reliably and I had never used Docker before.",
            section: "situation",
          },
          {
            text: "My task was to set up a reproducible environment for my four teammates.",
            section: "task",
          },
          {
            text: "I read the official documentation, built a small prototype Dockerfile locally, and shared a setup guide on Git so everyone could run the same environment.",
            section: "action",
          },
          {
            text: "As a result, onboarding time for all four teammates dropped from two hours to under ten minutes, and we had zero environment mismatch bugs during our final presentation.",
            section: "result",
          },
        ],
        keywordGroups: [
          {
            category: "question",
            label: "JD gap concepts",
            matched: ["Docker", "Node.js", "Git"],
            missing: ["Redis"],
          },
        ],
        matchedCount: 3,
        missingCount: 1,
        coverage: 75,
        coaching: [
          "Address both parts of the prompt: you covered Docker well, so add a brief ramp-up plan for Redis caching too.",
          "Include your onboarding time reduction directly in your main answer without waiting for a follow-up probe.",
        ],
      },
      speech: {
        wpm: 126,
        fillersPerMin: 2.2,
        fillerCount: 2,
        fillers: ["um ×1", "lah ×1"],
        manglishCount: 1,
        manglishFillers: ["lah ×1"],
        longPauses: 1,
        fluencyScore: 84,
        durationSec: 54,
        transcript:
          "During my final year project at UTeM, we had to deploy our Node.js app reliably and I had never used Docker before. My task was to set up a reproducible environment for my four teammates. I read the official documentation, built a small prototype Dockerfile locally, and shared a setup guide on Git so everyone could run the same environment.",
        rawTranscript:
          "Um, during my final year project at UTeM, we had to deploy our Node.js app reliably and I had never used Docker before lah. My task was to set up a reproducible environment for my four teammates. I read the official documentation, built a small prototype Dockerfile locally, and shared a setup guide on Git so everyone could run the same environment.",
        pauseEvents: [{ afterWord: "teammates.", atSec: 19.2, lengthSec: 2.4 }],
      },
      vision: {
        eyeContactScore: 82,
        postureScore: 86,
        eyeNudges: 1,
        postureNudges: 0,
        totalFrames: 480,
        timeline: [
          { sec: 0, eyeContact: 88, posture: 90 },
          { sec: 5, eyeContact: 86, posture: 88 },
          { sec: 10, eyeContact: 80, posture: 86 },
          { sec: 15, eyeContact: 72, posture: 84 },
          { sec: 20, eyeContact: 84, posture: 85 },
        ],
      },
    },
  ];

  const olderMetrics = computeSessionMetrics(olderAnswers);
  const latestMetrics = computeSessionMetrics(latestAnswers);

  return [
    {
      id: `demo-seed-1-${userId.toString().slice(-6)}`,
      userId,
      completedAt: threeDaysAgo,
      createdAt: threeDaysAgo,
      mode: "role",
      company: "",
      role: "Software Engineer",
      jobDescription: "",
      tailorReport: null,
      answers: olderAnswers,
      overallScore: olderMetrics.overallScore,
      starScore: olderMetrics.starScore,
      deliveryScore: olderMetrics.deliveryScore,
      presenceScore: olderMetrics.presenceScore,
    },
    {
      id: `demo-seed-2-${userId.toString().slice(-6)}`,
      userId,
      completedAt: twoHoursAgo,
      createdAt: twoHoursAgo,
      mode: "company",
      company: "Grab Malaysia",
      role: "Software Engineer",
      jobDescription:
        "TypeScript, React, Next.js, Node.js, PostgreSQL, REST API, Docker, Redis, CI/CD",
      tailorReport: {
        hasResume: true,
        hasJobDescription: true,
        matchScore: 67,
        verdict: "Moderate Fit",
        summary:
          "Strong alignment on TypeScript, Node.js, PostgreSQL, and REST APIs (67%), with ramp-up gaps in Docker, Redis, and CI/CD.",
        matchedSkills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "REST API"],
        missingSkills: ["Docker", "Redis", "CI/CD"],
        tailoringTips: [
          "Highlight containerization or caching concepts from coursework if you have hands-on exposure.",
          "Lead your FinTech internship bullets with the 72% p95 latency reduction.",
        ],
      },
      answers: latestAnswers,
      overallScore: latestMetrics.overallScore,
      starScore: latestMetrics.starScore,
      deliveryScore: latestMetrics.deliveryScore,
      presenceScore: latestMetrics.presenceScore,
    },
  ];
}

export async function POST(request: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json(
      { error: "Authentication is currently disabled." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`demo:${getClientIp(request)}`, 12, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(
      rl.retryAfterSec,
      "Too many demo sign-in attempts. Please try again in a moment."
    );
  }

  try {
    const db = await getDb();
    const users = db.collection("users");
    let demoUser = await users.findOne({ email: DEMO_EMAIL });

    if (!demoUser) {
      const randomSecret = crypto.randomBytes(24).toString("hex");
      const insertRes = await users.insertOne({
        name: DEMO_NAME,
        email: DEMO_EMAIL,
        passwordHash: hashPassword(randomSecret),
        createdAt: new Date(),
      });
      demoUser = {
        _id: insertRes.insertedId,
        name: DEMO_NAME,
        email: DEMO_EMAIL,
      };
    }

    const userId = demoUser._id as ObjectId;
    const sessionsCol = db.collection<PracticeSessionDoc>("practice_sessions");
    const existingCount = await sessionsCol.countDocuments({ userId });
    if (existingCount === 0) {
      await sessionsCol.insertMany(buildSeedSessions(userId)).catch(() => {});
    }

    const { token, expiresAt } = await createAuthSession(userId);
    const response = NextResponse.json(
      {
        user: {
          id: userId.toString(),
          name: String(demoUser.name || DEMO_NAME),
          email: DEMO_EMAIL,
        },
      },
      { status: 200 }
    );
    setSessionCookie(response, token, expiresAt);
    return response;
  } catch (err) {
    console.error("[auth/demo]", err);
    return NextResponse.json(
      { error: "Could not start demo session. Please try again." },
      { status: 500 }
    );
  }
}
