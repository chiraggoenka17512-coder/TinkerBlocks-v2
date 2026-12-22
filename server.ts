import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface CodingBuddyRequestBody {
  messages?: ChatTurn[];
  cppCode?: string;
  boardLabel?: string;
  projectTitle?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_LITE_MODEL = 'gemini-3.1-flash-lite';

function getErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const rec = err as { status?: number; code?: number; message?: string };
    const status = typeof rec.status === 'number' ? rec.status : typeof rec.code === 'number' ? rec.code : 500;
    const message = typeof rec.message === 'string' ? rec.message : String(err);
    return { status, message };
  }
  return { status: 500, message: String(err) };
}

function isRateLimitError(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('too many requests')
  );
}

function isModelNotFoundError(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  return status === 404 || lower.includes('not_found') || lower.includes('not found');
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/coding-buddy', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'missing_api_key',
        message: 'Gemini API key is not configured on the server yet.',
      });
      return;
    }

    const body = (req.body ?? {}) as CodingBuddyRequestBody;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const safeMessages = rawMessages
      .filter(
        (m): m is ChatTurn =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0,
      )
      .slice(-10);

    if (safeMessages.length === 0) {
      res.status(400).json({
        error: 'empty_prompt',
        message: 'Please type a question or pick one of the starter buttons!',
      });
      return;
    }

    const boardLabel =
      typeof body.boardLabel === 'string' && body.boardLabel.trim()
        ? body.boardLabel.trim().slice(0, 100)
        : 'Arduino Uno';
    const projectTitle =
      typeof body.projectTitle === 'string' && body.projectTitle.trim()
        ? body.projectTitle.trim().slice(0, 100)
        : 'Arduino Sketch';
    const cppCode =
      typeof body.cppCode === 'string' && body.cppCode.trim()
        ? body.cppCode.slice(0, 8000)
        : '// No blocks added yet';

    const systemInstruction = [
      'You are "AI Coding Buddy", a warm, friendly, encouraging robotics and Arduino teacher for middle-school students (ages 11 to 14) using TinkerBlocks.',
      'Keep every answer short, clear, and encouraging: STRICTLY under 4 sentences total!',
      'Use simple everyday language and reference the exact pin numbers, components, and board from the student context provided below.',
      'If giving wiring steps, keep them super concise in 1 to 3 short sentences with exact pins (like D13, A0, 5V, GND).',
      'Never invent pins or components that are not in their code unless suggesting a helpful next step.',
    ].join(' ');

    const transcript = safeMessages
      .map((m) => `${m.role === 'user' ? 'Student' : 'AI Coding Buddy'}: ${m.content.trim()}`)
      .join('\n');

    const promptContents = [
      `Student Project: ${projectTitle}`,
      `Selected Board: ${boardLabel}`,
      'Current Generated Arduino C++ Code:',
      '```cpp',
      cppCode,
      '```',
      '',
      'Conversation:',
      transcript,
      '',
      'Reply to the student\'s latest message in under 4 short, friendly sentences.',
    ].join('\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const callModel = async (modelName: string) => {
      return ai.models.generateContent({
        model: modelName,
        contents: promptContents,
        config: {
          systemInstruction,
        },
      });
    };

    try {
      let response;
      try {
        response = await callModel(PRIMARY_MODEL);
      } catch (primaryErr) {
        const { status, message } = getErrorStatusAndMessage(primaryErr);
        if (isModelNotFoundError(status, message)) {
          response = await callModel(FALLBACK_LITE_MODEL);
        } else {
          throw primaryErr;
        }
      }

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({
          error: 'empty_response',
          message: 'Hmm, I didn’t catch a full answer. Could you try asking that again?',
        });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      if (isRateLimitError(status, message)) {
        res.status(429).json({
          error: 'rate_limited',
          message:
            'Whoa, lots of inventors are asking questions right now! Take a quick 10-second breather and try again.',
        });
        return;
      }

      console.error('Gemini Coding Buddy error:', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'gemini_error',
        message: 'Oops, I had a quick hiccup reaching the robotics brain. Please try again!',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TinkerBlocks server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
