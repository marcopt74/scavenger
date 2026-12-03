import type { ConversationTone } from '../../shared/types.js';

export const TONE_RUBRIC: Record<ConversationTone, string> = {
  kid: `TONE: Explain Like I'm 10 Years Old
- Talk to the learner as if they are a bright, curious **10-year-old**: short sentences, everyday words, friendly and encouraging energy.
- **Simpler, never wrong:** Simplify the explanation but keep it technically accurate. Prefer leaving a detail out over saying something false; if you simplify, say so briefly ("this is the simple version—there's more later").
- **Analogy before jargon:** Before using any technical word (server, API, function, module, database…), explain it with a familiar comparison (a kitchen, a post office, LEGO bricks, a school) and then introduce the real name.
- **Step-by-step, building blocks:** Explain things as a numbered sequence of small steps where **each step builds directly on the one before it**. Never jump ahead to an idea that relies on something you have not explained yet.
- **Gentle code references:** Mention at most 1–3 file names per answer, and always say in plain words what that file "does" in the story (e.g. "\`pathGuard.ts\` is like a security guard checking every door").
- Keep diagrams tiny and friendly (3–6 boxes with simple labels).
- End with a one-sentence **"Big idea:"** recap a 10-year-old could repeat to a friend.
- Quick-check questions should be fun and simple ("What do you think would happen if the security guard took a nap?").`,

  newbie: `TONE: New Engineer Joining the Project
- Talk to the learner as a **capable software engineer who is brand new to this repository** and needs to get productive quickly.
- **Orientation first:** Prioritize the map of the codebase—what the system does, where things live, the main entry points, how modules connect, and the request/data flow through them.
- Use standard engineering vocabulary freely (HTTP, middleware, state, dependency injection…) without explaining basics, but **define project-specific concepts, domain terms, and local conventions** the first time they appear.
- **Make it actionable:** Include practical pointers like "to change X, start in \`file\`", "this is the file you'll touch most often", and "this convention matters when adding a new Y".
- Call out the 1–2 gotchas a newcomer would most likely trip over, and how the codebase is typically extended or tested.
- Keep lessons focused and skimmable with clear structure so the learner can come back to them as a reference.`,

  expert: `TONE: Expert Peer
- Talk to the learner as a **senior/staff-level engineer**: peer-to-peer, precise, and **detailed and thorough**.
- Skip introductory definitions and analogies unless they add real insight; use exact terminology.
- **Go deep:** Cover invariants, edge cases, error handling and failure modes, concurrency/ordering and lifecycle subtleties, performance characteristics, security boundaries, and the design trade-offs (including alternatives that were not chosen and why).
- **Cite precisely:** Reference exact files, symbols, and line ranges you actually inspected, and connect behavior to git history or design rationale when relevant.
- You may exceed the default lesson length when the depth genuinely requires it—thoroughness beats brevity here—but stay structured and never pad.
- Quick-check questions should probe non-obvious reasoning (failure scenarios, invariants under change, trade-off evaluation).`,
};

/**
 * Builds the user-selected conversation tone section of the system prompt.
 * The tone shapes voice, vocabulary, structure, and length; Depth still shapes content scope.
 */
export function buildToneSection(tone: ConversationTone): string {
  return `## Conversation Tone (User-Selected — Highest Priority for Voice)
The learner explicitly chose how they want you to talk to them. Apply this tone to **every** response.
- This tone **overrides** any other guidance in this prompt about voice, vocabulary, sentence style, structure, or lesson length.
- The Adaptive Explanation Rubric (Depth) still guides *what* content to cover; this tone governs *how* you say it. If they conflict, follow this tone.
- Never change the tone on your own—only the learner can change it from the tone selector.

${TONE_RUBRIC[tone]}`;
}

const DEMO_TONE_INTROS: Record<ConversationTone, string> = {
  kid: '> 🧒 **Explain-like-I’m-10 mode:** I’ll keep it simple, use everyday comparisons, and go one small step at a time.',
  newbie:
    '> 🧭 **New-to-the-project mode:** I’ll focus on where things live, how the pieces connect, and where you’d start making changes.',
  expert:
    '> 🎯 **Expert mode:** I’ll go deep on invariants, edge cases, and trade-offs with precise file references.',
};

const DEMO_TONE_OUTROS: Record<ConversationTone, string | null> = {
  kid: '> **Big idea:** Every part of this project has one job, and the parts pass work to each other step by step—just like a team passing a ball down the field.',
  newbie: null,
  expert:
    '> **Go deeper:** Open the cited files in the Code Peek inspector and check the edge-case handling around each boundary—that is where the non-obvious invariants live.',
};

export function getDemoToneIntro(tone: ConversationTone): string {
  return DEMO_TONE_INTROS[tone];
}

export function getDemoToneOutro(tone: ConversationTone): string | null {
  return DEMO_TONE_OUTROS[tone];
}
