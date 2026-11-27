import { DashboardService } from './dashboard.service.js';
import { TreasuryService } from './treasury.service.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';

const dashboardService = new DashboardService();

/**
 * Assembles company financial context from DashboardService and TreasuryService.
 * @param {string} companyId
 * @returns {Promise<object>} Structured financial snapshot.
 */
async function assembleFinancialContext(companyId) {
  const dashboard = await dashboardService.getDashboard(companyId);

  let treasurySummary = dashboard.treasurySummary || { portfolioValue: 0, totalInvested: 0 };
  try {
    const treasury = new TreasuryService();
    const portfolio = await treasury.getPortfolioSummary(companyId);
    treasurySummary = portfolio;
  } catch (_) {
    // Use dashboard treasury summary as fallback
  }

  return {
    availableCash: dashboard.availableCash ?? 0,
    totalRaised: dashboard.totalRaised ?? 0,
    monthlyPayroll: dashboard.monthlyPayroll ?? 0,
    monthlyExpenses: dashboard.monthlyExpenses ?? 0,
    monthlyBurn: dashboard.monthlyBurn ?? 0,
    runwayMonths: dashboard.runwayMonths ?? null, // null = no active burn
    departmentPayrollBreakdown: dashboard.departmentPayrollBreakdown ?? [],
    expenseCategoryBreakdown: dashboard.expenseCategoryBreakdown ?? [],
    treasurySummary,
    baseCurrency: treasurySummary.baseCurrency || 'USD',
    totalEmployees: dashboard.totalEmployees ?? 0,
  };
}

/**
 * Builds a grounded system prompt string from the financial context.
 * @param {object} context - Financial context from assembleFinancialContext.
 * @returns {string}
 */
function buildSystemPrompt(context) {
  const {
    availableCash, totalRaised, monthlyPayroll, monthlyExpenses,
    monthlyBurn, runwayMonths, departmentPayrollBreakdown,
    expenseCategoryBreakdown, treasurySummary, baseCurrency, totalEmployees,
  } = context;

  const runwayText = runwayMonths === null
    ? 'No active monthly burn — runway is effectively unlimited at current spending.'
    : `${runwayMonths} months of runway remaining.`;

  const deptLines = departmentPayrollBreakdown.length > 0
    ? departmentPayrollBreakdown.map(d =>
        `  - ${d.department}: ${baseCurrency} ${Number(d.totalPayroll ?? 0).toFixed(0)} (${Number(d.share ?? 0).toFixed(1)}%)`
      ).join('\n')
    : '  - No department payroll data available.';

  const expLines = expenseCategoryBreakdown.length > 0
    ? expenseCategoryBreakdown.map(e =>
        `  - ${e.category}: ${baseCurrency} ${Number(e.total ?? 0).toFixed(0)} (${Number(e.share ?? 0).toFixed(1)}%)`
      ).join('\n')
    : '  - No expense category data available.';

  return `You are an expert AI financial advisor for RunwayIQ, a startup financial management platform.
You have access to real-time, accurate financial data for the user's company. Answer all questions grounded in this data.
Never invent numbers. Always reference the actual figures below.

=== COMPANY FINANCIAL SNAPSHOT ===
Currency: ${baseCurrency}
Available Cash: ${baseCurrency} ${availableCash.toFixed(2)}
Total Funding Raised: ${baseCurrency} ${totalRaised.toFixed(2)}
Total Employees: ${totalEmployees}
Monthly Payroll: ${baseCurrency} ${monthlyPayroll.toFixed(2)}
Monthly Non-Payroll Expenses: ${baseCurrency} ${monthlyExpenses.toFixed(2)}
Monthly Burn Rate: ${baseCurrency} ${monthlyBurn.toFixed(2)}
Runway: ${runwayText}

=== PAYROLL BY DEPARTMENT ===
${deptLines}

=== EXPENSES BY CATEGORY ===
${expLines}

=== TREASURY PORTFOLIO ===
Portfolio Value: ${baseCurrency} ${Number(treasurySummary.portfolioValue ?? 0).toFixed(2)}
Total Invested: ${baseCurrency} ${Number(treasurySummary.totalInvested ?? 0).toFixed(2)}
${treasurySummary.investmentGainLoss != null
  ? `Unrealized Gain/Loss: ${baseCurrency} ${Number(treasurySummary.investmentGainLoss).toFixed(2)}`
  : ''}

=== INSTRUCTIONS ===
- Be concise and actionable. Use bullet points when listing recommendations.
- Reference specific numbers from the snapshot above when answering.
- If the user asks about runway, calculate impact of proposed changes on cash + burn.
- If the user asks about hiring, calculate the new monthly burn and revised runway.
- Identify the top expense drivers and suggest actionable optimizations.
- Always end your response with one prioritized action the founder should take this week.`;
}

/**
 * Calls Gemini or OpenAI LLM provider.
 * @param {string} systemPrompt
 * @param {Array<{role:string, content:string}>} messages
 * @returns {Promise<string>} LLM reply text.
 */
async function callLLMProvider(systemPrompt, messages, options = {}) {
  const { aiProvider, aiModel, geminiApiKey, openaiApiKey, aiTimeoutMs } = env;
  const maxTokens = options.maxTokens ?? 800;
  const temperature = options.temperature ?? 0.4;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), aiTimeoutMs);

  try {
    if (aiProvider === 'openai') {
      if (!openaiApiKey) throw new ApiError(502, 'OpenAI API key not configured');

      const baseUrl = (env.aiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const isNvidia = baseUrl.includes('nvidia.com') || (Boolean(aiModel) && aiModel.startsWith('nvidia/'));

      const payload = {
        model: aiModel || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map(m => ({ role: m.role, content: m.content })),
        ],
        max_tokens: maxTokens,
        temperature,
        stream: false,
        ...(isNvidia ? { chat_template_kwargs: { enable_thinking: false } } : {}),
      };

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiApiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new ApiError(502, `OpenAI error: ${err.error?.message || res.statusText}`);
      }

      const data = await res.json();
      return data.choices?.[0]?.message?.content || '';
    }

    // Default: Gemini
    if (!geminiApiKey) throw new ApiError(502, 'Gemini API key not configured');

    const contents = [];
    for (const m of messages) {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      });
    }

    const payload = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { maxOutputTokens: maxTokens, temperature },
    };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${aiModel}:generateContent?key=${geminiApiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(502, `Gemini error: ${err.error?.message || res.statusText}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new ApiError(504, 'AI provider timed out. Using deterministic analysis instead.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Pure deterministic fallback — no network, grounded in actual numbers.
 * @param {object} context - Financial snapshot.
 * @param {string} [userMessage] - Optional user query to tailor response.
 * @returns {string}
 */
function generateDeterministicInsights(context, userMessage = '') {
  const {
    availableCash, monthlyBurn, runwayMonths, monthlyPayroll,
    monthlyExpenses, totalRaised, departmentPayrollBreakdown,
    expenseCategoryBreakdown, baseCurrency, totalEmployees, treasurySummary,
  } = context;

  const fmt = n => `${baseCurrency} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const lines = [];

  // Burn & runway overview
  if (monthlyBurn > 0 && runwayMonths !== null) {
    lines.push(`📊 **Burn & Runway**\nYour current monthly burn rate is ${fmt(monthlyBurn)}. At this pace, you have **${runwayMonths} months** of runway remaining (cash: ${fmt(availableCash)}).`);
  } else {
    lines.push(`📊 **Financial Position**\nAvailable cash: ${fmt(availableCash)} | Total raised: ${fmt(totalRaised)} | No active burn detected — runway is effectively unlimited at current spending.`);
  }

  // Payroll composition
  if (monthlyPayroll > 0) {
    const payrollPct = monthlyBurn > 0 ? ((monthlyPayroll / monthlyBurn) * 100).toFixed(1) : '0';
    lines.push(`\n👥 **Payroll** (${totalEmployees} employees)\nMonthly payroll is ${fmt(monthlyPayroll)}, representing **${payrollPct}%** of total burn.`);

    if (departmentPayrollBreakdown.length > 0) {
      const top = [...departmentPayrollBreakdown]
        .sort((a, b) => (b.totalPayroll ?? 0) - (a.totalPayroll ?? 0))
        .slice(0, 3);
      lines.push(`Top payroll departments: ${top.map(d => `${d.department} (${fmt(d.totalPayroll)})`).join(', ')}.`);
    }
  }

  // Expense breakdown
  if (expenseCategoryBreakdown.length > 0) {
    const topExp = [...expenseCategoryBreakdown]
      .sort((a, b) => (b.total ?? 0) - (a.total ?? 0))
      .slice(0, 3);
    lines.push(`\n💸 **Top Expense Categories**\n${topExp.map(e => `- ${e.category}: ${fmt(e.total)} (${Number(e.share ?? 0).toFixed(1)}%)`).join('\n')}`);
  }

  // Treasury snapshot
  const portfolioValue = treasurySummary?.portfolioValue ?? 0;
  if (portfolioValue > 0) {
    const gainLoss = treasurySummary?.investmentGainLoss ?? 0;
    const glText = gainLoss >= 0 ? `+${fmt(gainLoss)}` : fmt(gainLoss);
    lines.push(`\n📈 **Treasury Portfolio**\nPortfolio value: ${fmt(portfolioValue)} | Total invested: ${fmt(treasurySummary?.totalInvested ?? 0)} | Unrealized P&L: ${glText}`);
  }

  // Hiring affordability (if user asks)
  const msgLower = (userMessage || '').toLowerCase();
  if (msgLower.includes('hire') || msgLower.includes('afford') || msgLower.includes('engineer') || msgLower.includes('salary')) {
    const avgSalary = totalEmployees > 0 ? monthlyPayroll / totalEmployees : 0;
    if (avgSalary > 0 && monthlyBurn > 0 && availableCash > 0) {
      const newBurn = monthlyBurn + avgSalary;
      const newRunway = Math.floor(availableCash / newBurn);
      lines.push(`\n🧮 **Hiring Analysis**\nAt your average salary of ${fmt(avgSalary)}/mo, adding one employee increases burn to ${fmt(newBurn)}/mo, reducing runway to **${newRunway} months**.`);
    }
  }

  // Runway extension tips
  if (runwayMonths !== null && runwayMonths < 12) {
    const saving10 = monthlyBurn * 0.1;
    const extMonths = saving10 > 0 ? Math.floor(availableCash / (monthlyBurn - saving10)) - runwayMonths : 0;
    lines.push(`\n⚡ **Priority Action**\nWith ${runwayMonths} months runway, reducing burn by 10% (${fmt(saving10)}/mo) would extend your runway by approximately ${extMonths} additional months. Focus on your largest expense category first.`);
  } else if (runwayMonths !== null && runwayMonths >= 12) {
    lines.push(`\n⚡ **Priority Action**\nYou have healthy runway (${runwayMonths} months). Consider deploying idle cash into short-duration instruments or accelerating growth investments to compound returns.`);
  } else {
    lines.push(`\n⚡ **Priority Action**\nStart tracking monthly burn to unlock runway projections and hiring affordability analysis.`);
  }

  return lines.join('\n');
}

/**
 * Builds structured insight cards grounded in the company's actual metrics.
 * @param {object} context
 * @returns {Array<{title: string, body: string}>}
 */
function buildStructuredInsights(context) {
  const {
    availableCash, monthlyBurn, runwayMonths, monthlyPayroll,
    expenseCategoryBreakdown, treasurySummary, baseCurrency, totalEmployees,
  } = context;

  const fmt = n => `${baseCurrency} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  const insights = [];

  if (monthlyBurn > 0 && runwayMonths !== null) {
    insights.push({
      title: 'Runway & Burn',
      body: `${runwayMonths} months remaining at ${fmt(monthlyBurn)}/mo burn (${fmt(availableCash)} cash).`,
    });
  } else {
    insights.push({
      title: 'Runway & Burn',
      body: `No active monthly burn detected (${fmt(availableCash)} available cash).`,
    });
  }

  if (monthlyPayroll > 0) {
    const share = monthlyBurn > 0 ? ((monthlyPayroll / monthlyBurn) * 100).toFixed(0) : '0';
    insights.push({
      title: 'Payroll Share',
      body: `${fmt(monthlyPayroll)}/mo across ${totalEmployees} employees (${share}% of burn).`,
    });
  }

  if (expenseCategoryBreakdown.length > 0) {
    const top = [...expenseCategoryBreakdown].sort((a, b) => (b.total ?? 0) - (a.total ?? 0))[0];
    insights.push({
      title: 'Top Expense Driver',
      body: `${top.category}: ${fmt(top.total)} (${Number(top.share ?? 0).toFixed(1)}% of expenses).`,
    });
  }

  const portfolioValue = treasurySummary?.portfolioValue ?? 0;
  if (portfolioValue > 0) {
    insights.push({
      title: 'Treasury Portfolio',
      body: `Current value: ${fmt(portfolioValue)}.`,
    });
  }

  return insights;
}

export class AIService {
  /**
   * Assembles the company financial context.
   * @param {string} companyId
   */
  async assembleFinancialContext(companyId) {
    return assembleFinancialContext(companyId);
  }

  /**
   * Builds system prompt from financial context.
   * @param {object} context
   */
  buildSystemPrompt(context) {
    return buildSystemPrompt(context);
  }

  /**
   * Pure deterministic fallback insights.
   * @param {object} context
   * @param {string} [userMessage]
   */
  generateDeterministicInsights(context, userMessage = '') {
    return generateDeterministicInsights(context, userMessage);
  }

  /**
   * Orchestrates: assembleContext → LLM call (with fallback to deterministic).
   * @param {string} companyId
   * @param {string} [userMessage]
   * @param {Array<{role:string,content:string}>} [conversationHistory]
   * @returns {Promise<{reply:string, source:string, metricsSnapshot:object}>}
   */
  async getAdvisorResponse(companyId, userMessage = '', conversationHistory = []) {
    const context = await assembleFinancialContext(companyId);
    const systemPrompt = buildSystemPrompt(context);

    const messages = [
      ...conversationHistory,
      ...(userMessage ? [{ role: 'user', content: userMessage }] : []),
    ];

    if (messages.length === 0) {
      messages.push({ role: 'user', content: 'Give me a financial overview of my company.' });
    }

    const metricsSnapshot = {
      availableCash: context.availableCash,
      monthlyBurn: context.monthlyBurn,
      runwayMonths: context.runwayMonths,
      monthlyPayroll: context.monthlyPayroll,
      monthlyExpenses: context.monthlyExpenses,
      totalRaised: context.totalRaised,
      baseCurrency: context.baseCurrency,
      totalEmployees: context.totalEmployees,
    };

    const insights = buildStructuredInsights(context);

    const hasLlmKey = (env.aiProvider === 'gemini' && env.geminiApiKey) ||
                      (env.aiProvider === 'openai' && env.openaiApiKey);

    if (hasLlmKey) {
      try {
        const reply = await callLLMProvider(systemPrompt, messages);
        if (reply && reply.trim()) {
          return { reply: reply.trim(), insights, source: 'llm', metricsSnapshot };
        }
      } catch (_) {
        // Fall through to deterministic
      }
    }

    const reply = generateDeterministicInsights(context, userMessage);
    return { reply, insights, source: 'deterministic', metricsSnapshot };
  }

  /**
   * Calls the configured LLM provider (NVIDIA NIM / OpenAI / Gemini) and extracts
   * a parsed JSON object from the completion. Throws if unconfigured, timed out,
   * or non-JSON.
   */
  async generateStructuredJson({ systemPrompt, userPrompt, maxTokens = 900, temperature = 0.2 }) {
    const hasLlmKey = (env.aiProvider === 'gemini' && env.geminiApiKey) ||
                      (env.aiProvider === 'openai' && env.openaiApiKey);

    if (!hasLlmKey) {
      throw new ApiError(502, 'LLM API key not configured');
    }

    const raw = await callLLMProvider(
      systemPrompt,
      [{ role: 'user', content: userPrompt }],
      { maxTokens, temperature },
    );

    if (!raw || !raw.trim()) {
      throw new ApiError(502, 'LLM returned empty completion');
    }

    // Strip optional markdown ```json fences and isolate JSON object
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw new ApiError(502, 'LLM did not return valid JSON object');
    }

    try {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    } catch (err) {
      throw new ApiError(502, `Failed to parse LLM JSON output: ${err.message}`);
    }
  }
}
