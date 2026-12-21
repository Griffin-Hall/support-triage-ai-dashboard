import { randomUUID } from 'node:crypto';
import { visibleTickets, sessionTickets } from '../demoSessionState';
import { Router, type Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { callAiForTicket, Priority, Tag } from '../ai/triage';
import {
  AIProvider,
  type AIProviderType,
  getApiKeyForProvider,
  isAiProvider,
  isProviderConfigured,
  validateApiKey,
} from '../ai/providers';
import {
  TICKET_QUEUE_VALUES,
  type TicketQueueType,
  buildQueueWhereClause,
  isNeedsReviewClassification,
  normalizePriority,
  normalizeTag,
  routeTicketQueue,
} from '../queueRouting';
import { isDemoModeEnabled } from '../demoMode';
import {
  type DemoTicketClosure,
  getDemoSessionId,
  getDemoTicketClosure,
  isDemoTicketClosed,
  markDemoTicketClosed,
} from '../demoSessionState';

const prisma = new PrismaClient();
const router = Router();

const canonicalTagValues = [Tag.BILLING, Tag.TECHNICAL, Tag.SALES, Tag.MISC] as const;
const legacyTagValues = ['ACCOUNT', 'GENERAL', 'URGENT'] as const;
const allTagValues = [...canonicalTagValues, ...legacyTagValues] as const;
const priorityValues = [Priority.LOW, Priority.MEDIUM, Priority.HIGH, Priority.URGENT] as const;
const statusValues = ['OPEN', 'CLOSED'] as const;

const tagEnum = z.enum(canonicalTagValues);
const priorityEnum = z.enum(priorityValues);

const ticketQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  queue: z.string().optional(),
  tag: z.string().optional(),
  priority: z.string().optional(),
  status: z.string().optional(),
  search: z.string().trim().optional(),
  escalated: z.literal('true').optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

const replySchema = z.object({
  finalReply: z.string().trim().min(1).max(20000),
  acceptedAiSuggestion: z.boolean().optional(),
  aiTag: tagEnum.optional(),
  aiPriority: priorityEnum.optional(),
});

const DEMO_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const DEMO_LIMIT_PER_HOUR = Math.max(1, Number.parseInt(process.env.DEMO_AI_LIMIT_PER_HOUR || '3', 10) || 3);
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function isQueue(value: string | undefined): value is TicketQueueType {
  return !!value && TICKET_QUEUE_VALUES.includes(value as TicketQueueType);
}

function isFilterTag(value: string | undefined): value is (typeof allTagValues)[number] {
  return !!value && allTagValues.includes(value as (typeof allTagValues)[number]);
}

function isPriority(value: string | undefined): value is (typeof priorityValues)[number] {
  return !!value && priorityValues.includes(value as (typeof priorityValues)[number]);
}

function getAiTagFilter(value: (typeof allTagValues)[number]): any {
  if (value === Tag.MISC) {
    return { aiTag: { in: [Tag.MISC, 'GENERAL', 'ACCOUNT'] } };
  }

  if (value === 'GENERAL' || value === 'ACCOUNT') {
    return { aiTag: { in: ['GENERAL', 'ACCOUNT', Tag.MISC] } };
  }

  if (value === 'URGENT') {
    return { aiTag: 'URGENT' };
  }

  return { aiTag: value };
}

function createManualAnalysisForDemoClosure(ticketId: string, closure: DemoTicketClosure): any {
  return {
    id: `demo-${ticketId}`,
    ticketId,
    aiTag: closure.aiTag,
    aiPriority: closure.aiPriority,
    aiSuggestedReply: '',
    aiProvider: 'MANUAL',
    aiModel: 'Manual Agent',
    acceptedByAgent: closure.acceptedAiSuggestion,
    finalReply: closure.finalReply,
    createdAt: closure.closedAt,
    updatedAt: closure.closedAt,
  };
}

function mergeAnalysisWithDemoClosure(analysis: any, ticketId: string, closure: DemoTicketClosure | null): any {
  if (!closure) {
    return analysis;
  }

  if (!analysis) {
    return createManualAnalysisForDemoClosure(ticketId, closure);
  }

  return {
    ...analysis,
    originalTag: analysis.aiTag,
    originalPriority: analysis.aiPriority,
    aiTag: closure.aiTag,
    aiPriority: closure.aiPriority,
    acceptedByAgent: closure.acceptedAiSuggestion,
    finalReply: closure.finalReply,
    updatedAt: closure.closedAt,
  };
}

function toPublicAnalysis(analysis: any, status: string = 'OPEN') {
  if (!analysis) {
    return analysis;
  }

  const normalizedTag = normalizeTag(analysis.aiTag);
  const normalizedPriority = normalizePriority(analysis.aiPriority);

  return {
    ...analysis,
    aiTag: normalizedTag,
    aiPriority: normalizedPriority,
    needsReview:
      isNeedsReviewClassification(normalizedTag, analysis.aiProvider) ||
      !!analysis.aiModel?.endsWith('(Needs review)'),
    queue: routeTicketQueue(normalizedTag, normalizedPriority, status),
  };
}

function toPublicTicket(ticket: any, closure: DemoTicketClosure | null = null) {
  if (!ticket) {
    return ticket;
  }

  const effectiveStatus = closure ? 'CLOSED' : ticket.status;
  const mergedAnalysis = mergeAnalysisWithDemoClosure(ticket.aiAnalysis, ticket.id, closure);

  return {
    ...ticket,
    status: effectiveStatus,
    updatedAt: closure ? closure.closedAt : ticket.updatedAt,
    aiAnalysis: mergedAnalysis ? toPublicAnalysis(mergedAnalysis, effectiveStatus) : undefined,
    queue: routeTicketQueue(mergedAnalysis?.aiTag, mergedAnalysis?.aiPriority, effectiveStatus),
  };
}

function ticketMatchesSearch(ticket: any, search: string | undefined): boolean {
  if (!search) {
    return true;
  }

  const needle = search.trim().toLowerCase();
  if (!needle) {
    return true;
  }

  return [ticket.subject, ticket.body, ticket.customerName, ticket.customerEmail, ticket.id].some((field) =>
    String(field || '')
      .toLowerCase()
      .includes(needle)
  );
}

function ticketMatchesTagFilter(ticket: any, value: (typeof allTagValues)[number]): boolean {
  const aiTag = normalizeTag(ticket.aiAnalysis?.aiTag);

  if (value === Tag.MISC || value === 'GENERAL' || value === 'ACCOUNT') {
    return aiTag === Tag.MISC;
  }

  if (value === 'URGENT') {
    const aiPriority = normalizePriority(ticket.aiAnalysis?.aiPriority);
    return aiPriority === Priority.URGENT || aiPriority === Priority.HIGH;
  }

  return aiTag === value;
}

async function getOrCreateAiConfig() {
  const existing = await prisma.aiConfig.findUnique({ where: { id: 1 } });

  if (existing) {
    return existing;
  }

  return prisma.aiConfig.create({
    data: {
      id: 1,
      activeProvider: null,
      openaiApiKey: null,
      geminiApiKey: null,
      kimiApiKey: null,
    },
  });
}

function getDemoOpenAiKey(): string | null {
  const candidate = process.env.OPENAI_API_KEY?.trim();
  if (!candidate) {
    return null;
  }

  return validateApiKey(AIProvider.OPENAI, candidate) ? candidate : null;
}

function getClientIdentifier(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];

  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }

  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(',')[0].trim();
  }

  return req.ip || 'unknown';
}

function consumeAiQuota(req: Request): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const identifier = getClientIdentifier(req);
  const now = Date.now();
  const existing = aiRateBuckets.get(identifier);

  if (!existing || now >= existing.resetAt) {
    const nextBucket = {
      count: 1,
      resetAt: now + DEMO_LIMIT_WINDOW_MS,
    };

    aiRateBuckets.set(identifier, nextBucket);

    return {
      allowed: true,
      remaining: Math.max(0, DEMO_LIMIT_PER_HOUR - nextBucket.count),
      retryAfterSeconds: Math.ceil((nextBucket.resetAt - now) / 1000),
    };
  }

  if (existing.count >= DEMO_LIMIT_PER_HOUR) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((existing.resetAt - now) / 1000),
    };
  }

  existing.count += 1;

  return {
    allowed: true,
    remaining: Math.max(0, DEMO_LIMIT_PER_HOUR - existing.count),
    retryAfterSeconds: Math.ceil((existing.resetAt - now) / 1000),
  };
}

async function resolveAiProvider(): Promise<{
  provider: AIProviderType | null;
  apiKey: string | null;
  usedFallback: boolean;
}> {
  const config = await getOrCreateAiConfig();
  const demoOpenAiKey = getDemoOpenAiKey();

  if (!isAiProvider(config.activeProvider)) {
    if (demoOpenAiKey) {
      return {
        provider: AIProvider.OPENAI,
        apiKey: demoOpenAiKey,
        usedFallback: false,
      };
    }

    return {
      provider: null,
      apiKey: null,
      usedFallback: true,
    };
  }

  const provider = config.activeProvider;

  if (provider === AIProvider.OPENAI && demoOpenAiKey && !config.openaiApiKey) {
    return {
      provider: AIProvider.OPENAI,
      apiKey: demoOpenAiKey,
      usedFallback: false,
    };
  }

  if (!isProviderConfigured(config, provider)) {
    return {
      provider: null,
      apiKey: null,
      usedFallback: true,
    };
  }

  const apiKey = getApiKeyForProvider(config, provider);
  if (!apiKey) {
    return {
      provider: null,
      apiKey: null,
      usedFallback: true,
    };
  }

  if (!validateApiKey(provider, apiKey)) {
    return {
      provider: null,
      apiKey: null,
      usedFallback: true,
    };
  }

  return {
    provider,
    apiKey,
    usedFallback: false,
  };
}

const intakeSchema = z.object({
  subject: z.string().trim().min(1).max(180),
  customerName: z.string().trim().min(1).max(100),
  customerEmail: z.string().trim().email().max(254),
  body: z.string().trim().min(1).max(10000),
});

async function findTicket(id: string, session: string | null) {
  return (
    (session && sessionTickets(session).get(id)) ||
    prisma.ticket.findUnique({
      where: { id },
      include: { aiAnalysis: true },
    })
  );
}

router.post('/', async (req, res) => {
  const parsed = intakeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check the customer, email, subject and message.' });
  try {
    const session = isDemoModeEnabled() ? getDemoSessionId(req) : null;
    if (session && sessionTickets(session).size >= 150)
      return res.status(429).json({ error: 'Session ticket limit reached.' });
    const id = randomUUID();
    // Intake is local. Remote model calls require explicit agent action.
    const result = await callAiForTicket({ id, ...parsed.data }, null);
    const now = new Date();
    const aiAnalysis = {
      id: randomUUID(),
      aiTag: result.tag,
      aiPriority: result.priority,
      aiModel: result.needsReview ? result.model + ' (Needs review)' : result.model,
      aiProvider: result.provider,
      aiSuggestedReply: result.suggestedReply,
      acceptedByAgent: null,
      finalReply: null,
      originalTag: null,
      originalPriority: null,
      createdAt: now,
      updatedAt: now,
    };
    const data = { id, ...parsed.data, createdAt: now, updatedAt: now, status: 'OPEN', escalation: null };
    if (session) {
      const ticket = { ...data, aiAnalysis: { ...aiAnalysis, ticketId: id } };
      sessionTickets(session).set(id, ticket);
      return res.status(201).json(toPublicTicket(ticket));
    }
    const ticket = await prisma.ticket.create({
      data: { ...data, aiAnalysis: { create: aiAnalysis } },
      include: { aiAnalysis: true },
    });
    return res.status(201).json(toPublicTicket(ticket));
  } catch {
    return res.status(500).json({ error: 'Ticket could not be created.' });
  }
});

router.post('/:id/escalation', async (req, res) => {
  const parsed = z.object({ reason: z.string().trim().min(1).max(500).nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Give a reason up to 500 characters.' });
  const { id } = req.params;
  const escalation = parsed.data.reason;
  try {
    const session = isDemoModeEnabled() ? getDemoSessionId(req) : null;
    const ticket = await findTicket(id, session);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.status === 'CLOSED' || (session && isDemoTicketClosed(session, id)))
      return res.status(409).json({ error: 'Ticket is closed.' });
    if (session) sessionTickets(session).set(id, { ...ticket, escalation, updatedAt: new Date() });
    else {
      const update = await prisma.ticket.updateMany({ where: { id, status: 'OPEN' }, data: { escalation } });
      if (!update.count) return res.status(409).json({ error: 'Ticket is closed.' });
    }
    return res.json({ escalation });
  } catch {
    return res.status(500).json({ error: 'Could not update escalation.' });
  }
});

router.get('/', async (req, res) => {
  try {
    const { page, limit, queue, tag, priority, status, search, escalated, sort } = ticketQuerySchema.parse(
      req.query
    );
    const skip = (page - 1) * limit;
    const demoMode = isDemoModeEnabled();
    const demoSessionId = demoMode ? getDemoSessionId(req) : null;

    if (demoMode && demoSessionId) {
      const baseTickets = await prisma.ticket.findMany({
        include: {
          aiAnalysis: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      let tickets = visibleTickets(baseTickets, demoSessionId).map((ticket) => {
        const closure = getDemoTicketClosure(demoSessionId, ticket.id);
        return toPublicTicket(ticket, closure);
      });

      if (status && statusValues.includes(status as (typeof statusValues)[number])) {
        tickets = tickets.filter((ticket) => ticket.status === status);
      }

      tickets = tickets.filter((ticket) => ticketMatchesSearch(ticket, search));

      if (isQueue(queue)) {
        tickets = tickets.filter((ticket) => ticket.queue === queue);
      }

      if (isFilterTag(tag)) {
        tickets = tickets.filter((ticket) => ticketMatchesTagFilter(ticket, tag));
      }

      if (isPriority(priority)) {
        tickets = tickets.filter((ticket) => normalizePriority(ticket.aiAnalysis?.aiPriority) === priority);
      }

      if (escalated) tickets = tickets.filter((ticket) => ticket.escalation && ticket.status === 'OPEN');
      if (sort === 'oldest') tickets.reverse();
      const total = tickets.length;
      const pagedTickets = tickets.slice(skip, skip + limit);

      return res.json({
        tickets: pagedTickets,
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    const where: any = {};
    const andFilters: any[] = [];
    if (escalated) andFilters.push({ status: 'OPEN', escalation: { not: null } });

    if (status && statusValues.includes(status as (typeof statusValues)[number])) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { subject: { contains: search, mode: 'insensitive' } },
        { body: { contains: search, mode: 'insensitive' } },
        { customerEmail: { contains: search, mode: 'insensitive' } },
        { id: { contains: search, mode: 'insensitive' } },
        { customerName: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (isQueue(queue)) {
      andFilters.push(buildQueueWhereClause(queue));
    }

    if (isFilterTag(tag) || isPriority(priority)) {
      const aiAnalysisWhere: any = {};

      if (isFilterTag(tag)) {
        Object.assign(aiAnalysisWhere, getAiTagFilter(tag));
      }

      if (isPriority(priority)) {
        aiAnalysisWhere.aiPriority = priority;
      }

      andFilters.push({
        aiAnalysis: {
          is: aiAnalysisWhere,
        },
      });
    }

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        include: {
          aiAnalysis: true,
        },
        orderBy: { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
        skip,
        take: limit,
      }),
      prisma.ticket.count({ where }),
    ]);

    res.json({
      tickets: tickets.map((ticket) => toPublicTicket(ticket)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Error fetching tickets:', error);
    res.status(400).json({ error: 'Invalid query parameters' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const demoMode = isDemoModeEnabled();
    const demoSessionId = demoMode ? getDemoSessionId(req) : null;

    const ticket = await findTicket(id, demoSessionId);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const closure = demoSessionId ? getDemoTicketClosure(demoSessionId, ticket.id) : null;
    res.json(toPublicTicket(ticket, closure));
  } catch (error) {
    console.error('Error fetching ticket:', error);
    res.status(500).json({ error: 'Failed to fetch ticket' });
  }
});

router.post(['/:id/analyze', '/:id/regenerate'], async (req, res) => {
  try {
    const { id } = req.params;
    const demoMode = isDemoModeEnabled();
    const demoSessionId = demoMode ? getDemoSessionId(req) : null;

    const ticket = await findTicket(id, demoSessionId);

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const closedInSession = demoSessionId ? isDemoTicketClosed(demoSessionId, ticket.id) : false;

    if (ticket.status === 'CLOSED' || closedInSession) {
      return res.status(409).json({
        error: 'Closed tickets cannot be analyzed.',
        code: 'TICKET_CLOSED',
      });
    }

    const existingAnalysis = ticket.aiAnalysis;

    if (existingAnalysis && req.path.endsWith('/analyze')) {
      return res.status(409).json({
        error: 'Analysis already exists for this ticket',
        analysis: toPublicAnalysis(existingAnalysis),
      });
    }

    const providerConfig =
      req.body?.localOnly === true
        ? { provider: null, apiKey: null, usedFallback: true }
        : await resolveAiProvider();
    const shouldRateLimit = providerConfig.provider === AIProvider.OPENAI && !!providerConfig.apiKey;

    if (shouldRateLimit) {
      const quota = consumeAiQuota(req);

      if (!quota.allowed) {
        res.setHeader('Retry-After', String(quota.retryAfterSeconds));
        return res.status(429).json({
          error: `Demo AI rate limit reached. You can send up to ${DEMO_LIMIT_PER_HOUR} requests per hour.`,
          code: 'AI_RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: quota.retryAfterSeconds,
        });
      }

      res.setHeader('X-RateLimit-Limit', String(DEMO_LIMIT_PER_HOUR));
      res.setHeader('X-RateLimit-Remaining', String(quota.remaining));
    }

    const aiResult = await callAiForTicket(
      {
        id: ticket.id,
        subject: ticket.subject,
        body: ticket.body,
        customerName: ticket.customerName,
      },
      providerConfig.provider,
      { apiKey: providerConfig.apiKey ?? undefined }
    );

    const fields = {
      aiTag: aiResult.tag,
      aiPriority: aiResult.priority,
      aiSuggestedReply: aiResult.suggestedReply,
      aiProvider: aiResult.provider,
      aiModel: aiResult.needsReview ? aiResult.model + ' (Needs review)' : aiResult.model,
      createdAt: new Date(),
      originalTag: null,
      originalPriority: null,
      acceptedByAgent: null,
      finalReply: null,
    };
    if (demoSessionId) {
      if (isDemoTicketClosed(demoSessionId, id)) return res.status(409).json({ error: 'Ticket is closed.' });
      const current = sessionTickets(demoSessionId).get(id) || ticket;
      const analysis = { ...fields, id: randomUUID(), ticketId: id, updatedAt: new Date() };
      sessionTickets(demoSessionId).set(id, { ...current, aiAnalysis: analysis });
      return res
        .status(existingAnalysis ? 200 : 201)
        .json({
          analysis: toPublicAnalysis(analysis),
          regenerated: !!existingAnalysis,
          usedFallback: aiResult.usedFallback,
          confidence: aiResult.confidence,
          queue: routeTicketQueue(fields.aiTag, fields.aiPriority),
        });
    }
    const updated = await prisma.ticket.update({
      where: { id, status: 'OPEN' },
      data: { aiAnalysis: { upsert: { create: fields, update: fields } } },
      include: { aiAnalysis: true },
    });
    const analysis = updated.aiAnalysis;
    const queue = routeTicketQueue(aiResult.tag, aiResult.priority);

    res.status(existingAnalysis ? 200 : 201).json({
      analysis: toPublicAnalysis(analysis),
      confidence: aiResult.confidence,
      regenerated: !!existingAnalysis,
      usedFallback: providerConfig.usedFallback || aiResult.usedFallback,
      queue,
    });
  } catch (error) {
    console.error('Could not regenerate analysis.');
    res.status(500).json({ error: 'Failed to regenerate AI output' });
  }
});

router.post('/:id/reply', async (req, res) => {
  try {
    const { id } = req.params;
    const { finalReply, acceptedAiSuggestion, aiTag, aiPriority } = replySchema.parse(req.body);
    const demoMode = isDemoModeEnabled();
    const demoSessionId = demoMode ? getDemoSessionId(req) : null;

    const ticket = await findTicket(id, demoSessionId);

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const closedInSession = demoSessionId ? isDemoTicketClosed(demoSessionId, ticket.id) : false;

    if (ticket.status === 'CLOSED' || closedInSession) {
      return res.status(409).json({
        error: 'Ticket is already closed.',
        code: 'TICKET_CLOSED',
      });
    }

    const existingAnalysis = ticket.aiAnalysis;

    if (demoMode && demoSessionId) {
      if (!existingAnalysis && (!aiTag || !aiPriority)) {
        return res.status(400).json({
          error: 'Manual replies require tag and priority when no AI analysis exists.',
          code: 'MANUAL_TAGS_REQUIRED',
        });
      }

      const resolvedTag = aiTag ?? normalizeTag(existingAnalysis?.aiTag);
      const resolvedPriority = aiPriority ?? normalizePriority(existingAnalysis?.aiPriority);
      const closure = markDemoTicketClosed(demoSessionId, {
        ticketId: id,
        finalReply: finalReply.trim(),
        acceptedAiSuggestion: !!acceptedAiSuggestion && existingAnalysis?.aiSuggestedReply.trim() === finalReply,
        aiTag: resolvedTag,
        aiPriority: resolvedPriority,
      });

      const analysisForResponse = mergeAnalysisWithDemoClosure(existingAnalysis, id, closure);
      return res.json(toPublicAnalysis(analysisForResponse, 'CLOSED'));
    }

    if (!existingAnalysis && (!aiTag || !aiPriority)) {
      return res.status(400).json({ error: 'Manual replies require a category and priority.' });
    }
    const updatedAnalysis = await prisma.$transaction(async (tx) => {
      const closed = await tx.ticket.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED' } });
      if (!closed.count) return null;
      const original = await tx.ticketAIAnalysis.findUnique({ where: { ticketId: id } });
      const fields = {
        aiTag: aiTag ?? normalizeTag(original?.aiTag),
        aiPriority: aiPriority ?? normalizePriority(original?.aiPriority),
        finalReply,
      };
      if (!original)
        return tx.ticketAIAnalysis.create({
          data: { ...fields, ticketId: id, aiSuggestedReply: '', aiProvider: 'MANUAL', aiModel: 'Manual Agent' },
        });
      return tx.ticketAIAnalysis.update({
        where: { ticketId: id },
        data: {
          ...fields,
          originalTag: original.aiTag,
          originalPriority: original.aiPriority,
          acceptedByAgent: !!acceptedAiSuggestion && original.aiSuggestedReply.trim() === finalReply,
        },
      });
    });
    if (!updatedAnalysis) return res.status(409).json({ error: 'Ticket is already closed.' });

    res.json(toPublicAnalysis(updatedAnalysis, 'CLOSED'));
  } catch (error) {
    if (!(error instanceof z.ZodError)) console.error('Could not save ticket reply.');

    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: 'Invalid request body',
        details: error.errors,
      });
    }

    res.status(500).json({ error: 'Failed to submit reply' });
  }
});

export default router;
