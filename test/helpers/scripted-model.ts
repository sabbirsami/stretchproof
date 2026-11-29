// A scripted stand-in for an AI model, for driving real agent binaries deterministically.
// Speaks the three wire formats the agents use:
//   POST …/chat/completions   OpenAI Chat Completions (Copilot CLI BYOK, OpenCode)
//   POST …/responses          OpenAI Responses (Codex CLI custom provider)
//   POST …:streamGenerateContent / :generateContent   Gemini API (Gemini CLI via GOOGLE_GEMINI_BASE_URL)
// The step answered is the number of assistant turns already in the request's history, so when a
// Stop hook blocks and the agent continues, the conversation simply moves on to the next step.
// Requests without tools (titles, summaries, routing helpers) get a short text and use no step.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Step = { tool: string; args?: Record<string, unknown>; input?: string; custom?: boolean } | { text: string };
export interface Seen {
  api: 'chat' | 'responses' | 'gemini';
  step: number;
  body: any;
}
export interface ScriptedModel {
  url: string;
  seen: Seen[];
  /** The last request answered with this step, or undefined. */
  at(step: number): Seen | undefined;
  close(): Promise<void>;
}

export async function scriptedModel(steps: Step[]): Promise<ScriptedModel> {
  const seen: Seen[] = [];
  const pick = (step: number) => (step >= 0 ? steps[step] : undefined);
  const sse = (res: any) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    return (event: string | null, data: unknown) => res.write(`${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
  };

  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      const body = raw ? JSON.parse(raw) : {};
      if (req.method === 'GET' && path.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ object: 'list', data: [{ id: 'scripted', object: 'model', owned_by: 'test' }], models: [] }));
        return;
      }
      if (path.endsWith('/chat/completions')) {
        const step = body.tools?.length ? body.messages.filter((m: any) => m.role === 'assistant').length : -1;
        if (step >= 0) seen.push({ api: 'chat', step, body });
        const s = pick(step);
        const base = { id: 'c', object: 'chat.completion.chunk', created: 0, model: body.model ?? 'scripted' };
        const send = sse(res);
        const chunk = (delta: object, finish: string | null = null) => send(null, { ...base, choices: [{ index: 0, delta, finish_reason: finish }] });
        if (s && 'tool' in s) {
          chunk({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${step}`, type: 'function', function: { name: s.tool, arguments: JSON.stringify(s.args) } }] });
          chunk({}, 'tool_calls');
        } else {
          chunk({ role: 'assistant', content: s && 'text' in s ? s.text : 'ok' });
          chunk({}, 'stop');
        }
        send(null, { ...base, choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
        res.end('data: [DONE]\n\n');
        return;
      }
      if (path.endsWith('/responses')) {
        const input: any[] = Array.isArray(body.input) ? body.input : [];
        const step = body.tools?.length ? input.filter((i) => i.type === 'function_call' || i.type === 'custom_tool_call' || (i.type === 'message' && i.role === 'assistant')).length : -1;
        if (step >= 0) seen.push({ api: 'responses', step, body });
        const s = pick(step);
        const item =
          s && 'tool' in s && s.custom ? { type: 'custom_tool_call', id: `ct_${step}`, call_id: `call_${step}`, name: s.tool, input: s.input }
          : s && 'tool' in s ? { type: 'function_call', id: `fc_${step}`, call_id: `call_${step}`, name: s.tool, arguments: JSON.stringify(s.args) }
          : { type: 'message', role: 'assistant', id: `msg_${step}`, content: [{ type: 'output_text', text: s && 'text' in s ? s.text : 'ok' }] };
        const send = sse(res);
        send('response.created', { type: 'response.created', response: { id: 'r' } });
        send('response.output_item.done', { type: 'response.output_item.done', output_index: 0, item });
        send('response.completed', { type: 'response.completed', response: { id: 'r', usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } });
        res.end();
        return;
      }
      if (/:(stream)?[gG]enerateContent$/.test(path)) {
        const tools = (body.tools ?? []).flatMap((t: any) => t.functionDeclarations ?? []);
        const step = tools.length ? (body.contents ?? []).filter((c: any) => c.role === 'model').length : -1;
        if (step >= 0) seen.push({ api: 'gemini', step, body });
        const s = pick(step);
        const helper = !tools.length && body.generationConfig?.responseMimeType === 'application/json';
        const parts = s && 'tool' in s ? [{ functionCall: { name: s.tool, args: s.args } }] : [{ text: helper ? '{"reasoning":"scripted","model_choice":"flash","next_speaker":"user"}' : s && 'text' in s ? s.text : 'ok' }];
        const payload = { candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } };
        if (path.includes(':stream')) {
          sse(res)(null, payload);
          res.end();
        } else {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(payload));
        }
        return;
      }
      if (path.includes(':countTokens')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"totalTokens":1}');
        return;
      }
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    seen,
    at: (step) => seen.filter((s) => s.step === step).at(-1),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Everything the agent sent back to the model in this request, as one string. */
export const historyText = (s: Seen | undefined) => (s ? JSON.stringify(s.body.messages ?? s.body.input ?? s.body.contents) : '');
