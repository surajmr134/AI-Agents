import Anthropic from "@anthropic-ai/sdk";
import type { BuiltPrompt } from "./pipeline.js";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const EFFORT = (process.env.CLAUDE_EFFORT || "high") as Effort;
const MOCK = process.env.MOCK_LLM === "1";

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export interface RunCallbacks {
  onText: (delta: string) => void;
  onThinking: (delta: string) => void;
  onStatus: (msg: string) => void;
  signal: AbortSignal;
}
export interface RunResult {
  text: string;
  reasoning: string;
  sources: { title: string; url: string }[];
  usage: { input: number; output: number; searches: number };
  model: string;
}

const MAX_CONTINUATIONS = 8;

/**
 * Runs one foundation step on Claude: streaming, adaptive thinking, optional web search,
 * server-side refusal fallback, and automatic resume when a long research turn pauses.
 */
export async function runClaude(prompt: BuiltPrompt, maxSearches: number, cb: RunCallbacks): Promise<RunResult> {
  if (MOCK) return mockRun(prompt, cb);

  const tools: Anthropic.Beta.BetaToolUnion[] = maxSearches > 0
    ? [{ type: "web_search_20260209", name: "web_search", max_uses: maxSearches, user_location: { type: "approximate", country: "IN" } }]
    : [];

  const messages: Anthropic.Beta.BetaMessageParam[] = [{
    role: "user",
    content: [
      { type: "text", text: prompt.context, cache_control: { type: "ephemeral" } },
      { type: "text", text: prompt.instruction },
    ],
  }];

  let text = "";
  let reasoning = "";
  const sources = new Map<string, string>();
  const usage = { input: 0, output: 0, searches: 0 };
  let servedBy = MODEL;

  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
    const stream = getClient().beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 64000,
        thinking: { type: "adaptive", display: "summarized" },
        output_config: { effort: EFFORT },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: prompt.system, cache_control: { type: "ephemeral" } }],
        ...(tools.length ? { tools } : {}),
        messages,
      },
      { signal: cb.signal },
    );

    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use" && block.name === "web_search") {
        const q = (block.input as { query?: string })?.query;
        if (q) cb.onStatus(`Researching: ${q}`);
      }
    });

    for await (const event of stream) {
      if (event.type === "content_block_start" && event.content_block.type === "thinking") cb.onStatus("Thinking…");
      if (event.type === "content_block_start" && event.content_block.type === "text") cb.onStatus("Writing…");
      if (event.type === "content_block_delta") {
        if (event.delta.type === "text_delta") cb.onText(event.delta.text);
        else if (event.delta.type === "thinking_delta") cb.onThinking(event.delta.thinking);
      }
    }

    const msg = await stream.finalMessage();
    servedBy = msg.model;
    usage.input += msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0);
    usage.output += msg.usage.output_tokens;
    usage.searches += msg.usage.server_tool_use?.web_search_requests ?? 0;

    for (const block of msg.content) {
      if (block.type === "text") text += block.text;
      else if (block.type === "thinking") reasoning += (reasoning ? "\n\n" : "") + block.thinking;
      else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result") sources.set(r.url, r.title);
      }
    }

    if (msg.stop_reason === "pause_turn") {
      // Long research turn paused server-side: send it back unchanged and the server resumes.
      messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
      cb.onStatus("Continuing research…");
      continue;
    }
    if (msg.stop_reason === "refusal") {
      throw new Error("Claude declined this request" + (msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : "."));
    }
    if (msg.stop_reason === "max_tokens") {
      text += "\n\n> ⚠️ Output hit the length limit and may be cut off. Regenerate with feedback asking for a tighter version.";
    }
    break;
  }

  return {
    text: cleanOutput(text),
    reasoning,
    sources: [...sources].map(([url, title]) => ({ url, title })),
    usage,
    model: servedBy,
  };
}

/** Drops any preamble before the deliverable's first top-level heading. */
export function cleanOutput(text: string): string {
  const t = text.trim();
  const i = t.search(/^# /m);
  return i > 0 ? t.slice(i) : t;
}

async function mockRun(prompt: BuiltPrompt, cb: RunCallbacks): Promise<RunResult> {
  const title = prompt.instruction.match(/^# Your task now: (.*)$/m)?.[1] ?? "Step";
  const body = `# ${title} (mock output)\n\nThis is placeholder text because MOCK_LLM=1 is set. Unset it and add an API key to generate real output.\n\n## Example table\n\n| Item | Score |\n|---|---|\n| One | **9** |\n| Two | 7 |\n\n- Bullet with **bold** and _italic_\n- Second bullet\n\n## Open questions & assumptions\n\n- Context length received: ${prompt.context.length} characters.\n`;
  cb.onStatus("Researching: mock query");
  cb.onThinking("Mock reasoning summary.");
  for (const chunk of body.match(/.{1,40}/gs) ?? []) {
    if (cb.signal.aborted) throw new Error("Stopped");
    await new Promise((r) => setTimeout(r, 15));
    cb.onText(chunk);
  }
  return { text: body, reasoning: "Mock reasoning summary.", sources: [{ title: "Example source", url: "https://example.com" }], usage: { input: 0, output: 0, searches: 0 }, model: "mock" };
}
