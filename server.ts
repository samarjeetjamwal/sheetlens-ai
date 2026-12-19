import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AIAnalysisResponseSchema } from './src/types/workbook.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client with required telemetry header
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const AnalyzeRequestSchema = z.object({
  workbook: z.object({
    fileName: z.string().min(1).max(260),
    detectedCurrency: z.enum(['USD', 'INR', 'EUR']),
    sheetCount: z.number().int().min(0).max(200),
    totalRows: z.number().int().min(0),
    sheets: z.array(z.record(z.string(), z.unknown())).max(60),
    relationships: z.array(z.record(z.string(), z.unknown())).max(40),
    reconciliationAlerts: z.array(z.record(z.string(), z.unknown())).max(40),
    financialHighlights: z.record(z.string(), z.unknown()),
  }),
});

const ChatRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(20)
    .optional(),
  workbook: z.object({
    fileName: z.string().min(1).max(260),
    detectedCurrency: z.enum(['USD', 'INR', 'EUR']),
    sheetCount: z.number().int().min(0).max(200),
    totalRows: z.number().int().min(0),
    sheets: z.array(z.record(z.string(), z.unknown())).max(60),
    relationships: z.array(z.record(z.string(), z.unknown())).max(40),
    reconciliationAlerts: z.array(z.record(z.string(), z.unknown())).max(40),
    financialHighlights: z.record(z.string(), z.unknown()),
  }),
});

const ANALYZE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    sheetClassifications: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sheetName: { type: 'string' },
          role: {
            type: 'string',
            enum: [
              'Income Statement / P&L',
              'Balance Sheet',
              'Cash Flow',
              'Sales Ledger',
              'Expense Detail',
              'Payroll',
              'Inventory',
              'Budget vs. Actual',
              'Notes / Text',
              'Empty Sheet',
              'General Data',
            ],
          },
          summary: { type: 'string' },
          keyMetricColumn: { type: 'string' },
        },
        required: ['sheetName', 'role', 'summary'],
      },
    },
    recommendedKpis: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          sheetName: { type: 'string' },
          columnName: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: ['label', 'sheetName', 'columnName', 'rationale'],
      },
    },
    recommendedCharts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sheetName: { type: 'string' },
          chartType: { type: 'string', enum: ['line', 'area', 'bar', 'pie'] },
          title: { type: 'string' },
          xColumn: { type: 'string' },
          yColumn: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: ['sheetName', 'chartType', 'title', 'xColumn', 'yColumn', 'rationale'],
      },
    },
    executiveSummary: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        financialHealth: { type: 'string' },
        healthRating: { type: 'string', enum: ['Strong', 'Stable', 'Watch', 'Critical'] },
        trends: { type: 'array', items: { type: 'string' } },
        anomalies: { type: 'array', items: { type: 'string' } },
        reconciliationNotes: { type: 'array', items: { type: 'string' } },
        recommendations: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'headline',
        'financialHealth',
        'healthRating',
        'trends',
        'anomalies',
        'reconciliationNotes',
        'recommendations',
      ],
    },
  },
  required: ['sheetClassifications', 'recommendedKpis', 'recommendedCharts', 'executiveSummary'],
} as const;

const CHAT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    referencedSheets: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'referencedSheets'],
} as const;

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status: unknown }).status) : 0;
      const retryable = status === 429 || (status >= 500 && status < 600);
      if (!retryable || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function extractSafeErrorMessage(err: unknown): { status: number; message: string } {
  const errObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const rawStatus = Number(errObj.status ?? errObj.code ?? 500);
  const rawMsg = typeof errObj.message === 'string' ? errObj.message : String(err ?? 'Unknown error');

  if (rawStatus === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key is invalid or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawStatus === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI analysis rate limit reached. Showing deterministic financial calculations until quota resets.',
    };
  }
  return {
    status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502,
    message: 'Unable to reach AI analysis service right now. Deterministic metrics remain available.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.post('/api/analyze', async (req, res) => {
    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid workbook payload.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment. Using deterministic analysis.',
      });
    }

    try {
      const compactJson = JSON.stringify(parsed.data.workbook);
      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction:
            'You are SheetLens AI, a senior CFO and financial data auditor. Classify every worksheet, identify the most relevant KPIs and chart configurations using EXACT column headers from each sheet, and write a concise, board-ready executive brief. STRICT ZERO-HALLUCINATION RULE: Cite ONLY the pre-computed numeric totals, ratios, counts, and variances provided in the JSON payload. Never invent numbers or recompute totals differently from the payload. Keep every bullet crisp and actionable (max 1-2 sentences each).',
          input: `Analyze this parsed multi-sheet Excel workbook summary and return the structured JSON intelligence report:\n\n${compactJson}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ANALYZE_JSON_SCHEMA as unknown as Record<string, unknown>,
          },
          generation_config: {
            thinking_level: 'low',
          },
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Empty response received from AI service.' });
      }

      const decoded = JSON.parse(rawText);
      const validated = AIAnalysisResponseSchema.safeParse(decoded);
      if (!validated.success) {
        return res.status(502).json({ error: 'AI response did not match the expected JSON schema.' });
      }

      return res.json({
        source: 'gemini',
        ...validated.data,
      });
    } catch (err) {
      const { status, message } = extractSafeErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid chat request payload.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment.',
      });
    }

    try {
      const { question, history = [], workbook } = parsed.data;
      const historyBlock =
        history.length > 0
          ? `\nConversation History:\n${history
              .slice(-8)
              .map((m) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${m.content}`)
              .join('\n')}\n`
          : '';

      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction:
            'You are SheetLens AI Analyst. Answer questions strictly from the provided parsed workbook metrics, column stats, relationships, reconciliation alerts, and sample rows. Always quote exact figures with units and name the specific worksheet(s) backing each figure. If the workbook summary does not contain enough row-level detail to answer precisely, state that transparently instead of guessing. Return valid JSON matching the schema.',
          input: `Workbook Context:\n${JSON.stringify(workbook)}${historyBlock}\nUser Question: ${question}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CHAT_JSON_SCHEMA as unknown as Record<string, unknown>,
          },
          generation_config: {
            thinking_level: 'low',
          },
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Empty response received from AI analyst.' });
      }

      const decoded = JSON.parse(rawText) as { answer?: unknown; referencedSheets?: unknown };
      const answer = typeof decoded.answer === 'string' ? decoded.answer : 'Unable to produce an answer.';
      const referencedSheets = Array.isArray(decoded.referencedSheets)
        ? decoded.referencedSheets.filter((s): s is string => typeof s === 'string')
        : [];

      return res.json({ answer, referencedSheets });
    } catch (err) {
      const { status, message } = extractSafeErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SheetLens AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
