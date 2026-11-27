import { jest } from '@jest/globals';
import prisma from '../src/config/prisma.js';
import { AIService } from '../src/services/ai.service.js';
import { env } from '../src/config/env.js';

describe('AIService', () => {
  const companyId = 'company-ai-001';
  const originalFetch = global.fetch;
  let originalGeminiKey;
  let originalOpenAiKey;
  let originalProvider;
  let originalAiBaseUrl;
  let originalAiModel;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    originalGeminiKey = env.geminiApiKey;
    originalOpenAiKey = env.openaiApiKey;
    originalProvider = env.aiProvider;
    originalAiBaseUrl = env.aiBaseUrl;
    originalAiModel = env.aiModel;
    env.geminiApiKey = null;
    env.openaiApiKey = null;
    env.aiProvider = 'gemini';
    env.aiBaseUrl = 'https://api.openai.com/v1';
    env.aiModel = 'gemini-1.5-flash';

    // Default Prisma mocks for empty/baseline company
    prisma.company.findUnique.mockResolvedValue({ id: companyId, currency: 'USD', initialCash: 500000 });
    prisma.expense.aggregate.mockResolvedValue({
      _sum: { amount: 0 },
      _avg: { amount: 0 },
      _max: { amount: 0 },
      _min: { amount: 0 },
    });
    prisma.expense.findMany.mockResolvedValue([]);
    prisma.expense.groupBy.mockResolvedValue([]);
    prisma.employee.aggregate.mockResolvedValue({
      _sum: { annualSalary: 0 },
      _max: { annualSalary: 0 },
      _min: { annualSalary: 0 },
      _avg: { annualSalary: 0 },
      _count: { id: 0 },
    });
    prisma.employee.count.mockResolvedValue(0);
    prisma.employee.findMany.mockResolvedValue([]);
    prisma.fundingRound.aggregate.mockResolvedValue({
      _sum: { amountRaised: 0, equityPercent: 0 },
      _avg: { amountRaised: 0 },
      _max: { amountRaised: 0 },
    });
    prisma.fundingRound.findFirst.mockResolvedValue(null);
    prisma.fundingRound.findMany.mockResolvedValue([]);
    prisma.treasuryInvestment.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    env.geminiApiKey = originalGeminiKey;
    env.openaiApiKey = originalOpenAiKey;
    env.aiProvider = originalProvider;
    env.aiBaseUrl = originalAiBaseUrl;
    env.aiModel = originalAiModel;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('handles zero-burn and empty-company states safely without Infinity or NaN', async () => {
    const aiService = new AIService();
    const context = await aiService.assembleFinancialContext(companyId);

    expect(context.runwayMonths).toBeNull();
    expect(Number.isNaN(context.monthlyBurn)).toBe(false);
    expect(Number.isFinite(context.availableCash)).toBe(true);

    const result = await aiService.getAdvisorResponse(companyId, 'How is my runway?');
    expect(result.source).toBe('deterministic');
    expect(result.metricsSnapshot.runwayMonths).toBeNull();
    expect(result.reply).not.toContain('Infinity');
    expect(result.reply).not.toContain('NaN');
    expect(Array.isArray(result.insights)).toBe(true);
    expect(result.insights.length).toBeGreaterThan(0);
  });

  it('computes deterministic hiring affordability and burn breakdown from real numbers', () => {
    const aiService = new AIService();
    const context = {
      availableCash: 600000,
      totalRaised: 1000000,
      monthlyPayroll: 40000,
      monthlyExpenses: 20000,
      monthlyBurn: 60000,
      runwayMonths: 10,
      totalEmployees: 4,
      baseCurrency: 'USD',
      departmentPayrollBreakdown: [
        { department: 'Engineering', totalPayroll: 30000, share: 75 },
        { department: 'Operations', totalPayroll: 10000, share: 25 },
      ],
      expenseCategoryBreakdown: [
        { category: 'Cloud', total: 12000, share: 60 },
        { category: 'Marketing', total: 8000, share: 40 },
      ],
      treasurySummary: { portfolioValue: 100000, totalInvested: 90000, investmentGainLoss: 10000 },
    };

    const reply = aiService.generateDeterministicInsights(context, 'Can we afford a new hire?');
    expect(reply).toContain('10 months');
    expect(reply).toContain('Engineering');
    expect(reply).toContain('Cloud');
    expect(reply).toContain('Hiring Analysis');
    // Avg salary = 40000/4 = 10000; newBurn = 70000; floor(600000/70000) = 8 months
    expect(reply).toContain('8 months');
  });

  it('uses LLM provider when API key is configured and returns source: llm', async () => {
    env.aiProvider = 'gemini';
    env.geminiApiKey = 'test-gemini-key';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [
          { content: { parts: [{ text: 'Your runway is healthy. Focus on Cloud optimization.' }] } },
        ],
      }),
    });

    const aiService = new AIService();
    const result = await aiService.getAdvisorResponse(companyId, 'Analyze my burn rate');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('llm');
    expect(result.reply).toBe('Your runway is healthy. Focus on Cloud optimization.');
    expect(Array.isArray(result.insights)).toBe(true);
  });

  it('routes to default OpenAI endpoint when AI_BASE_URL is unset', async () => {
    env.aiProvider = 'openai';
    env.openaiApiKey = 'test-openai-key';
    env.aiBaseUrl = 'https://api.openai.com/v1';
    env.aiModel = 'gpt-4o-mini';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [
          { message: { content: 'Default OpenAI response.' } },
        ],
      }),
    });

    const aiService = new AIService();
    const result = await aiService.getAdvisorResponse(companyId, 'Analyze my burn rate');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-openai-key',
        }),
      }),
    );
    const requestBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(requestBody.chat_template_kwargs).toBeUndefined();
    expect(requestBody.stream).toBe(false);
    expect(result.source).toBe('llm');
    expect(result.reply).toBe('Default OpenAI response.');
  });

  it('routes to custom NVIDIA NIM endpoint with chat_template_kwargs when configured', async () => {
    env.aiProvider = 'openai';
    env.openaiApiKey = 'nvapi-test-key';
    env.aiBaseUrl = 'https://integrate.api.nvidia.com/v1';
    env.aiModel = 'nvidia/llama-3.1-nemotron-70b-instruct';

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [
          { message: { content: 'NVIDIA NIM response.' } },
        ],
      }),
    });

    const aiService = new AIService();
    const result = await aiService.getAdvisorResponse(companyId, 'Analyze my burn rate');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://integrate.api.nvidia.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer nvapi-test-key',
        }),
      }),
    );
    const requestBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(requestBody.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(requestBody.stream).toBe(false);
    expect(result.source).toBe('llm');
    expect(result.reply).toBe('NVIDIA NIM response.');
  });

  it('falls back to deterministic engine when LLM provider fails or times out', async () => {
    env.aiProvider = 'gemini';
    env.geminiApiKey = 'test-gemini-key';

    global.fetch.mockRejectedValueOnce(new Error('Network timeout'));

    const aiService = new AIService();
    const result = await aiService.getAdvisorResponse(companyId, 'Analyze my burn rate');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('deterministic');
    expect(result.reply.length).toBeGreaterThan(20);
  });
});
