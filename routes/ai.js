import express from 'express';
import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import WasteCategory from '../models/WasteCategory.js';
import { aiChatSchema } from '../utils/validators.js';

const router = express.Router();

const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();
const aiClient = GEMINI_KEY ? new GoogleGenAI({ apiKey: GEMINI_KEY }) : null;

function buildSystemInstruction(categories) {
  const categoryList = categories.length
    ? categories
        .map(
          (c) =>
            `- ${c.name} (৳${c.pricePerKg}/kg): ${c.description}${
              c.examples?.length ? ` Examples: ${c.examples.join(', ')}.` : ''
            }${c.preparationRule ? ` Prep: ${c.preparationRule}.` : ''}`
        )
        .join('\n')
    : '- HDPE & Plastics, Paper & Board, E-Waste & Tech, Metal & Glass';

  return `You are Nirmol Assistant, a helpful, concise, and friendly Waste Management & Recycling Assistant for the Nirmol Smart Waste Collection & Recycling Platform in Bangladesh.

Your responsibilities:
1. Explain waste categories and suggest the most suitable Nirmol waste category based on what the user describes.
2. Explain how plastic, paper, glass, metal, and e-waste are sorted and recycled.
3. Explain which waste types Nirmol currently accepts:
${categoryList}
4. Guide Customers through Nirmol's 5-step collection process:
   (1) Submit a pickup request with categories, estimated kg, and active service area;
   (2) Admin approves and assigns an Operator;
   (3) Operator confirms the pickup schedule and collects/weighs waste on-site;
   (4) Backend calculates the final fee from locked per-kg rates and Customer pays via Stripe;
   (5) Operator logs recyclable vs. non-recyclable weights and completes the request.
5. Share practical dry-separation and waste reduction tips.

Strict rules:
- NEVER invent, guess, or fabricate personal collection records, request numbers, payment statuses, or platform statistics.
- If a user asks about their personal request or payment status, politely direct them to check their Customer Dashboard -> My Requests or Payment History.
- Keep answers clear, well-structured, and concise.`;
}

router.post('/api/ai/chat', async (req, res, next) => {
  try {
    const parsed = aiChatSchema.parse(req.body);

    if (!aiClient) {
      return res.status(503).json({
        error: 'AI Service Unavailable',
        message: 'GEMINI_API_KEY is not configured on the server',
      });
    }

    const activeCategories = await WasteCategory.find({ isActive: true })
      .select('name description examples preparationRule pricePerKg')
      .lean();

    const systemInstruction = buildSystemInstruction(activeCategories);

    // Gemini requires conversation contents to start with a user turn
    const cleanHistory = [];
    for (const msg of parsed.history) {
      if (cleanHistory.length === 0 && msg.role !== 'user') continue;
      cleanHistory.push(msg);
    }

    const contents = [
      ...cleanHistory.map((msg) => ({
        role: msg.role,
        parts: [{ text: msg.text }],
      })),
      {
        role: 'user',
        parts: [{ text: parsed.message }],
      },
    ];

    const response = await aiClient.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents,
      config: {
        systemInstruction,
        temperature: 0.5,
        maxOutputTokens: 600,
      },
    });

    const reply =
      response?.text ||
      'I am sorry, I could not generate a response right now. Please try asking again.';

    res.json({ reply });
  } catch (err) {
    console.error('Gemini AI Error:', err.message);
    res.status(502).json({
      error: 'AI Error',
      message: 'Could not reach the AI assistant right now. Please try again in a moment.',
      details: err.message,
    });
  }
});

export default router;
