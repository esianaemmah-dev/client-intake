import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadClientConfig, createBookingStore } from './store.js';
import { createWhatsAppSender } from './whatsapp.js';
import { createLlmRouter } from './llmRouter.js';

const __filename = fileURLToPath(import.meta.url);

export function formatUGX(amount, currency = 'UGX') {
  const num = Number(amount) || 0;
  return `${currency} ${num.toLocaleString('en-US')}`;
}

export function formatMenuReply(config) {
  return [
    `Welcome to *${config.business_name}* (${config.location}).`,
    `How can we help you today? Reply with a number:`,
    `1. Services & Fees`,
    `2. Available Slots`,
    `3. Speak to Reception`,
    ``,
    `Or send a message like: "I need a dental checkup tomorrow at 10am"`,
  ].join('\n');
}

export function formatServicesReply(config) {
  const currency = config.currency || 'UGX';
  const lines = (config.services || []).map(
    (s, idx) =>
      `${idx + 1}. *${s.name}* (${s.duration_min} min) — ${formatUGX(s.fee_ugx, currency)}\n   Code: \`${s.id}\``
  );

  return [
    `*${config.business_name} — Services & Fees*`,
    ...lines,
    ``,
    `Reply *2* to view available slots, or message us your preferred service and time.`,
  ].join('\n');
}

export function formatSlotsReply(config, availableSlots) {
  const hoursLines = Object.entries(config.working_hours || {}).map(
    ([day, hours]) => `- ${day.charAt(0).toUpperCase() + day.slice(1)}: ${hours}`
  );

  const slotsLines = availableSlots.length
    ? availableSlots.slice(0, 8).map((slot) => `- ${slot}`)
    : ['No open slots remain in the current schedule. Reply 3 to speak to reception.'];

  return [
    `*${config.business_name} — Available Appointment Slots*`,
    ...slotsLines,
    ``,
    `*Working Hours (${config.timezone || 'Africa/Kampala'}):*`,
    ...hoursLines,
    ``,
    `To book immediately, reply e.g. \`book dental_checkup ${availableSlots[0] || 'YYYY-MM-DD HH:mm'}\` or describe what you need.`,
  ].join('\n');
}

/**
 * Deterministic menu & command router (uses 0 LLM tokens).
 */
export function matchDeterministicCommand(message) {
  const raw = String(message || '').trim();
  const lower = raw.toLowerCase();

  if (['hi', 'hello', 'hey', 'start', 'menu', '0', 'help'].includes(lower)) {
    return { type: 'menu' };
  }
  if (['1', 'services', 'fees', 'prices', 'price', 'option 1'].includes(lower)) {
    return { type: 'services' };
  }
  if (['2', 'slots', 'availability', 'available slots', 'times', 'option 2'].includes(lower)) {
    return { type: 'slots' };
  }
  if (['3', 'reception', 'human', 'agent', 'speak to reception', 'option 3'].includes(lower)) {
    return { type: 'reception' };
  }

  // Deterministic booking command: book <service_id> <YYYY-MM-DD HH:mm>
  const bookMatch = raw.match(/^book\s+([a-z0-9_-]+)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})$/i);
  if (bookMatch) {
    return {
      type: 'book_command',
      serviceId: bookMatch[1],
      slot: bookMatch[2],
    };
  }

  // Deterministic cancel command: cancel <BK-XXXXXX>
  const cancelMatch = raw.match(/^cancel\s+(BK-[A-Z0-9]+)$/i);
  if (cancelMatch) {
    return {
      type: 'cancel_command',
      bookingId: cancelMatch[1].toUpperCase(),
    };
  }

  // Deterministic reschedule command: reschedule <BK-XXXXXX> <YYYY-MM-DD HH:mm>
  const rescheduleMatch = raw.match(
    /^reschedule\s+(BK-[A-Z0-9]+)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})$/i
  );
  if (rescheduleMatch) {
    return {
      type: 'reschedule_command',
      bookingId: rescheduleMatch[1].toUpperCase(),
      slot: rescheduleMatch[2],
    };
  }

  return null;
}

export function createIntakeProcessor({
  config,
  store,
  whatsapp,
  llmRouter,
}) {
  async function notifyOwner(summaryText) {
    if (!config.owner_phone) return null;
    return whatsapp.sendText(config.owner_phone, summaryText);
  }

  async function executeBooking({ from, clientName, serviceId, slot, notes, source }) {
    const result = store.createBooking(
      {
        clientPhone: from,
        clientName,
        serviceId,
        slot,
        notes,
        source,
      },
      config
    );

    if (!result.ok) {
      const openSlots = store.getAvailableSlots(config);
      const reply = [
        `Sorry, we could not confirm that slot: ${result.error}`,
        openSlots.length
          ? `Open slots currently available:\n${openSlots.slice(0, 6).map((s) => `- ${s}`).join('\n')}`
          : `No open slots remain. Reply 3 to speak to reception.`,
      ].join('\n\n');

      return { reply, booking: null, ownerNotification: null };
    }

    const b = result.booking;
    const reply = [
      `*Booking Confirmed* (${b.id})`,
      `Business: ${config.business_name}`,
      `Service: ${b.service_name}`,
      `Date & Time: ${b.slot}`,
      `Fee: ${formatUGX(b.fee_ugx, b.currency)} (${b.duration_min} min)`,
      `Location: ${config.location}`,
      ``,
      `To reschedule or cancel later, reference *${b.id}*.`,
    ].join('\n');

    const ownerSummary = [
      `[New Booking ${b.id}] ${config.business_name}`,
      `Client: ${b.client_name} (${b.client_phone})`,
      `Service: ${b.service_name} — ${formatUGX(b.fee_ugx, b.currency)}`,
      `Slot: ${b.slot}`,
      b.notes ? `Notes: ${b.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const ownerNotification = await notifyOwner(ownerSummary);
    return { reply, booking: b, ownerNotification };
  }

  async function processIncomingMessage({
    from,
    message,
    clientName = 'WhatsApp Client',
    source = 'whatsapp',
  }) {
    const cleanFrom = String(from || '').trim();
    const cleanMessage = String(message || '').trim();
    const command = matchDeterministicCommand(cleanMessage);

    let route = 'deterministic';
    let llmProvider = null;
    let reply = '';
    let booking = null;
    let ownerNotification = null;

    if (command?.type === 'menu') {
      route = 'deterministic:menu';
      reply = formatMenuReply(config);
    } else if (command?.type === 'services') {
      route = 'deterministic:services';
      reply = formatServicesReply(config);
    } else if (command?.type === 'slots') {
      route = 'deterministic:slots';
      reply = formatSlotsReply(config, store.getAvailableSlots(config));
    } else if (command?.type === 'reception') {
      route = 'deterministic:reception';
      const receptionNumber = config.reception_phone || config.owner_phone;
      reply = [
        `*${config.business_name} — Reception Desk*`,
        `You can call or message our reception team directly on ${receptionNumber}.`,
        `We have also alerted our team to reach back out to ${cleanFrom}.`,
      ].join('\n');
      ownerNotification = await notifyOwner(
        `[Reception Request] ${config.business_name}\nClient ${clientName} (${cleanFrom}) requested to speak with reception.`
      );
    } else if (command?.type === 'book_command') {
      route = 'deterministic:book';
      const outcome = await executeBooking({
        from: cleanFrom,
        clientName,
        serviceId: command.serviceId,
        slot: command.slot,
        source,
      });
      reply = outcome.reply;
      booking = outcome.booking;
      ownerNotification = outcome.ownerNotification;
    } else if (command?.type === 'cancel_command') {
      route = 'deterministic:cancel';
      const res = store.cancelBooking(command.bookingId);
      if (res.ok) {
        booking = res.booking;
        reply = `Booking *${booking.id}* (${booking.service_name} on ${booking.slot}) has been cancelled. Reply 2 to view open slots.`;
        ownerNotification = await notifyOwner(
          `[Booking Cancelled ${booking.id}] ${booking.client_phone} cancelled ${booking.service_name} (${booking.slot}).`
        );
      } else {
        reply = `Could not cancel: ${res.error}`;
      }
    } else if (command?.type === 'reschedule_command') {
      route = 'deterministic:reschedule';
      const res = store.rescheduleBooking(command.bookingId, command.slot, config);
      if (res.ok) {
        booking = res.booking;
        reply = `Booking *${booking.id}* has been rescheduled from ${booking.rescheduled_from} to *${booking.slot}*.`;
        ownerNotification = await notifyOwner(
          `[Booking Rescheduled ${booking.id}] ${booking.client_phone} moved ${booking.service_name} to ${booking.slot}.`
        );
      } else {
        reply = `Could not reschedule: ${res.error}`;
      }
    } else {
      // LLM fallback intake parser for free-form requests
      const availableSlots = store.getAvailableSlots(config);
      const parsed = await llmRouter.parseIntake(cleanMessage, config, { availableSlots });

      if (!parsed) {
        route = 'llm:unavailable';
        const sampleSlot = availableSlots[0] || '2026-12-23 10:00';
        const sampleService = config.services?.[0]?.id || 'dental_checkup';
        reply = [
          `Thanks for messaging *${config.business_name}*.`,
          `I couldn't parse that request automatically right now. Reply with:`,
          `1 — Services & Fees`,
          `2 — Available Slots`,
          `3 — Speak to Reception`,
          `Or book directly using: \`book ${sampleService} ${sampleSlot}\``,
        ].join('\n');
      } else {
        llmProvider = parsed._provider || 'llm';
        route = `llm:${parsed.intent}`;

        if (parsed.intent === 'book') {
          if (!parsed.service_id) {
            reply = [
              `I can help book your appointment! Which service would you like?`,
              formatServicesReply(config),
            ].join('\n\n');
          } else if (!parsed.slot) {
            reply = [
              `Got it (${parsed.service_id}). Which available slot works best for you?`,
              formatSlotsReply(config, availableSlots),
            ].join('\n\n');
          } else {
            const outcome = await executeBooking({
              from: cleanFrom,
              clientName: parsed.client_name || clientName,
              serviceId: parsed.service_id,
              slot: parsed.slot,
              notes: parsed.notes || cleanMessage,
              source,
            });
            reply = outcome.reply;
            booking = outcome.booking;
            ownerNotification = outcome.ownerNotification;
          }
        } else if (parsed.intent === 'cancel' && parsed.booking_id) {
          const res = store.cancelBooking(parsed.booking_id);
          if (res.ok) {
            booking = res.booking;
            reply = `Booking *${booking.id}* (${booking.service_name} on ${booking.slot}) has been cancelled.`;
            ownerNotification = await notifyOwner(
              `[Booking Cancelled ${booking.id}] ${booking.client_phone} cancelled ${booking.slot}.`
            );
          } else {
            reply = `Could not cancel booking: ${res.error}`;
          }
        } else if (parsed.intent === 'reschedule' && parsed.booking_id && parsed.slot) {
          const res = store.rescheduleBooking(parsed.booking_id, parsed.slot, config);
          if (res.ok) {
            booking = res.booking;
            reply = `Booking *${booking.id}* rescheduled to *${booking.slot}*.`;
            ownerNotification = await notifyOwner(
              `[Booking Rescheduled ${booking.id}] ${booking.client_phone} moved to ${booking.slot}.`
            );
          } else {
            reply = `Could not reschedule booking: ${res.error}`;
          }
        } else {
          reply = formatMenuReply(config);
        }
      }
    }

    const whatsappResult = await whatsapp.sendText(cleanFrom, reply);

    return {
      ok: true,
      from: cleanFrom,
      message: cleanMessage,
      route,
      llm_provider: llmProvider,
      reply,
      booking,
      whatsapp_result: whatsappResult,
      owner_notification: ownerNotification,
    };
  }

  return { processIncomingMessage };
}

export function createApp({
  config = loadClientConfig(),
  store = createBookingStore(),
  whatsapp = createWhatsAppSender(),
  llmRouter = createLlmRouter(),
  verifyToken = process.env.WA_VERIFY_TOKEN,
  logger = console,
} = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const processedMessageIds = new Set();
  const MAX_DEDUPE_CACHE = 5000;

  function markMessageProcessed(messageId) {
    if (!messageId) return true;
    if (processedMessageIds.has(messageId)) return false;
    if (processedMessageIds.size >= MAX_DEDUPE_CACHE) {
      const oldest = processedMessageIds.values().next().value;
      processedMessageIds.delete(oldest);
    }
    processedMessageIds.add(messageId);
    return true;
  }

  const { processIncomingMessage } = createIntakeProcessor({
    config,
    store,
    whatsapp,
    llmRouter,
  });

  // Healthcheck
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      business_name: config.business_name,
      whatsapp_mode: whatsapp.isLiveConfigured() ? 'live' : 'dry-run',
    });
  });

  // WhatsApp Cloud API Webhook Verification
  app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const normalizedVerify =
      verifyToken && !['none', 'null', 'undefined'].includes(String(verifyToken).trim().toLowerCase())
        ? String(verifyToken).trim()
        : '';

    if (mode === 'subscribe' && normalizedVerify && token === normalizedVerify) {
      return res.status(200).send(String(challenge || ''));
    }

    return res.sendStatus(403);
  });

  // WhatsApp Cloud API Incoming Webhook (Immediate 200 OK + message-ID deduplication)
  app.post('/webhook', (req, res) => {
    res.sendStatus(200);

    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
        const defaultName = contacts[0]?.profile?.name || 'WhatsApp Client';
        const messages = Array.isArray(value?.messages) ? value.messages : [];

        for (const msg of messages) {
          if (!msg?.id || !markMessageProcessed(msg.id)) {
            continue;
          }
          if (msg.type !== 'text' || !msg.text?.body) {
            continue;
          }

          processIncomingMessage({
            from: msg.from,
            message: msg.text.body,
            clientName: defaultName,
            source: 'whatsapp_webhook',
          }).catch((err) => {
            logger.error('[WEBHOOK PROCESS ERROR]', err?.message || err);
          });
        }
      }
    }
  });

  // Fast local testing endpoint without Meta credentials
  app.post('/test-intake', async (req, res) => {
    const from = typeof req.body?.from === 'string' ? req.body.from.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const clientName =
      typeof req.body?.client_name === 'string' && req.body.client_name.trim()
        ? req.body.client_name.trim()
        : 'Test Client';

    if (!from || !message) {
      return res.status(400).json({
        ok: false,
        error: 'Request body must include non-empty "from" and "message" strings.',
      });
    }

    try {
      const result = await processIncomingMessage({
        from,
        message,
        clientName,
        source: 'test_intake',
      });
      return res.json(result);
    } catch (error) {
      logger.error('[TEST-INTAKE ERROR]', error);
      return res.status(500).json({
        ok: false,
        error: error?.message || 'Failed to process intake message.',
      });
    }
  });

  // Inspect all scheduled bookings in browser or via curl
  app.get('/bookings', (_req, res) => {
    const allBookings = store.listAllBookings();
    return res.json({
      business_name: config.business_name,
      currency: config.currency || 'UGX',
      total: allBookings.length,
      available_slots: store.getAvailableSlots(config),
      bookings: allBookings,
    });
  });

  // Cancel or reschedule a booking from the operator console
  app.patch('/bookings/:id', async (req, res) => {
    const bookingId = req.params.id;
    const action = req.body?.action;

    if (action === 'cancel') {
      const result = store.cancelBooking(bookingId);
      if (!result.ok) {
        return res.status(404).json(result);
      }
      await whatsapp.sendText(
        result.booking.client_phone,
        `Update from ${config.business_name}: Booking ${result.booking.id} (${result.booking.slot}) was cancelled.`
      );
      return res.json(result);
    }

    if (action === 'reschedule') {
      const newSlot = req.body?.slot;
      const result = store.rescheduleBooking(bookingId, newSlot, config);
      if (!result.ok) {
        return res.status(400).json(result);
      }
      await whatsapp.sendText(
        result.booking.client_phone,
        `Update from ${config.business_name}: Booking ${result.booking.id} is rescheduled to ${result.booking.slot}.`
      );
      return res.json(result);
    }

    return res.status(400).json({
      ok: false,
      error: 'Body must specify action: "cancel" or "reschedule".',
    });
  });

  // Non-sensitive config & runtime status for the local inspector UI
  app.get('/api/overview', (_req, res) => {
    return res.json({
      config: {
        business_name: config.business_name,
        business_type: config.business_type,
        location: config.location,
        timezone: config.timezone,
        currency: config.currency,
        owner_phone: config.owner_phone,
        reception_phone: config.reception_phone,
        services: config.services,
        working_hours: config.working_hours,
        available_slots: config.available_slots,
      },
      open_slots: store.getAvailableSlots(config),
      whatsapp: {
        mode: whatsapp.isLiveConfigured() ? 'live' : 'dry-run',
        graph_version: whatsapp.graphVersion,
      },
      llm_providers: llmRouter.getConfiguredProviders(),
      dedupe_cache_size: processedMessageIds.size,
    });
  });

  return { app, store, config, whatsapp, llmRouter };
}

async function startServer() {
  const eqPortArg = process.argv.find((arg) => arg.startsWith('--port='));
  const flagIdx = process.argv.indexOf('--port');
  const spacePort = flagIdx !== -1 && process.argv[flagIdx + 1] ? Number(process.argv[flagIdx + 1]) : null;
  const cliPort = eqPortArg ? Number(eqPortArg.split('=')[1]) : spacePort;
  const envPort =
    process.env.PORT && !['8080', 'none', 'null', 'undefined'].includes(process.env.PORT.toLowerCase())
      ? Number(process.env.PORT)
      : null;
  const port = Number(cliPort || process.env.APP_PORT || envPort || 3000);
  const { app, config, whatsapp } = createApp();

  const distDir = path.resolve(process.cwd(), 'dist');
  const viteConfigPath = path.resolve(process.cwd(), 'vite.config.ts');

  if (process.env.NODE_ENV !== 'production' && fs.existsSync(viteConfigPath)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'client-intake-bot',
        business: config.business_name,
        endpoints: ['GET /webhook', 'POST /webhook', 'POST /test-intake', 'GET /bookings'],
      });
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `client-intake-bot listening on http://localhost:${port} | Business: ${config.business_name} | WhatsApp: ${whatsapp.isLiveConfigured() ? 'LIVE' : 'DRY-RUN'}`
    );
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
