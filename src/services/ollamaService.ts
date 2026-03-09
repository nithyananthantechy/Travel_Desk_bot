import axios from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';

const client = axios.create({
  baseURL: config.ollama.baseUrl,
  timeout: 15000,
});

export async function chat(prompt: string, systemPrompt?: string): Promise<string> {
  try {
    const messages: { role: string; content: string }[] = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: prompt });
    const { data } = await client.post('/api/chat', {
      model: config.ollama.model,
      messages,
      stream: false,
    });
    return data.message?.content ?? 'No response from AI.';
  } catch (e) {
    logger.warn('Ollama chat error', { error: (e as Error).message });
    return 'AI is temporarily unavailable. Please try again or contact the travel desk.';
  }
}

const POLICY_SYSTEM = `You are a corporate travel policy assistant. Explain travel policy in simple terms.
Do NOT perform web check-in, login to airline sites, or bypass CAPTCHA/OTP.
Only answer questions about policy, suggestions, and FAQs.`;

export async function explainPolicy(question: string): Promise<string> {
  return chat(question, POLICY_SYSTEM);
}

export async function travelSuggestion(userMessage: string): Promise<string> {
  const system = `You are a helpful travel assistant. Suggest options and best practices for corporate travel.
Do NOT perform bookings or log into any website. Do NOT bypass CAPTCHA or OTP.`;
  return chat(userMessage, system);
}

export async function faqAssistant(question: string): Promise<string> {
  const system = `You are the travel desk FAQ assistant. Answer common questions about booking process, approvals, SLA, and travel types (flight, train, bus, cab, hotel). Keep answers concise.`;
  return chat(question, system);
}
