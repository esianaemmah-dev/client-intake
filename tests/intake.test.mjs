import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { loadClientConfig, createBookingStore } from '../src/store.js';
import { createWhatsAppSender } from '../src/whatsapp.js';
import { createLlmRouter, extractJsonObject } from '../src/llmRouter.js';
import { createApp, matchDeterministicCommand } from '../src/server.js';

function createTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-intake-test-'));
  const filePath = path.join(dir, 'bookings.json');
  return {
    store: createBookingStore({ filePath }),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('loadClientConfig loads Ugandan demo clinic with UGX services and slots', () => {
  const config = loadClientConfig('clients/demo_clinic.json');
  assert.equal(config.currency, 'UGX');
  assert.ok(config.services.length >= 3);
  assert.ok(config.available_slots.length >= 5);
  assert.ok(config.owner_phone.startsWith('+256'));
});

test('store creates, prevents double-booking, reschedules, and cancels bookings', () => {
  const config = loadClientConfig('clients/demo_clinic.json');
  const { store, cleanup } = createTempStore();

  try {
    const slot1 = config.available_slots[0];
    const slot2 = config.available_slots[1];

    const created = store.createBooking(
      {
        clientPhone: '+256700111222',
        clientName: 'Amina Nakato',
        serviceId: 'dental_checkup',
        slot: slot1,
      },
      config
    );
    assert.equal(created.ok, true);
    assert.equal(created.booking.fee_ugx, 50000);
    assert.equal(created.booking.status, 'confirmed');

    // Double booking same slot must fail
    const conflict = store.createBooking(
      {
        clientPhone: '+256700999888',
        serviceId: 'teeth_cleaning',
        slot: slot1,
      },
      config
    );
    assert.equal(conflict.ok, false);

    // Reschedule to slot2
    const rescheduled = store.rescheduleBooking(created.booking.id, slot2, config);
    assert.equal(rescheduled.ok, true);
    assert.equal(rescheduled.booking.slot, slot2);
    assert.equal(store.isSlotAvailable(slot1, config).available, true);

    // Cancel reopens slot2
    const cancelled = store.cancelBooking(created.booking.id);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.booking.status, 'cancelled');
    assert.equal(store.isSlotAvailable(slot2, config).available, true);
  } finally {
    cleanup();
  }
});

test('whatsapp sender runs in DRY-RUN when WA_ACCESS_TOKEN is missing and posts v27.0 when configured', async () => {
  const logs = [];
  const drySender = createWhatsAppSender({
    accessToken: '',
    phoneNumberId: '',
    logger: { log: (m) => logs.push(m), error: () => {} },
  });

  const dryRes = await drySender.sendText('+256700111222', 'Hello clinic');
  assert.equal(dryRes.ok, true);
  assert.equal(dryRes.dryRun, true);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /WHATSAPP DRY-RUN \| v27\.0/);

  let postedUrl = '';
  let postedBody = null;
  let postedAuth = '';
  const liveSender = createWhatsAppSender({
    accessToken: 'test-token',
    phoneNumberId: '123456789',
    httpClient: {
      post: async (url, body, opts) => {
        postedUrl = url;
        postedBody = body;
        postedAuth = opts.headers.Authorization;
        return { data: { messages: [{ id: 'wamid.test123' }] } };
      },
    },
  });

  const liveRes = await liveSender.sendText('+256700111222', 'Confirmed!');
  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.dryRun, false);
  assert.equal(postedUrl, 'https://graph.facebook.com/v27.0/123456789/messages');
  assert.equal(postedAuth, 'Bearer test-token');
  assert.equal(postedBody.to, '256700111222');
});

test('llmRouter falls back Gemini 429 -> Groq -> OpenRouter and returns null if all fail', async () => {
  const config = loadClientConfig('clients/demo_clinic.json');
  const parsed = extractJsonObject('```json\n{"intent":"book","service_id":"dental_checkup","slot":"2026-12-23 10:00","booking_id":null,"client_name":null,"notes":null}\n```');
  assert.equal(parsed.intent, 'book');
  assert.equal(parsed.service_id, 'dental_checkup');

  const callOrder = [];
  const routerFallback = createLlmRouter({
    geminiApiKey: 'g-key',
    groqApiKey: 'gr-key',
    openrouterApiKey: 'or-key',
    logger: { warn: () => {} },
    geminiClientFactory: () => ({
      interactions: {
        create: async () => {
          callOrder.push('gemini');
          const err = new Error('429 RESOURCE_EXHAUSTED');
          err.status = 429;
          throw err;
        },
      },
    }),
    httpClient: {
      post: async (url) => {
        if (url.includes('groq.com')) {
          callOrder.push('groq');
          const err = new Error('Rate limited');
          err.response = { status: 429 };
          throw err;
        }
        callOrder.push('openrouter');
        return {
          data: {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: 'book',
                    service_id: 'dental_checkup',
                    slot: config.available_slots[1],
                    booking_id: null,
                    client_name: 'John',
                    notes: 'Checkup',
                  }),
                },
              },
            ],
          },
        };
      },
    },
  });

  const result = await routerFallback.parseIntake(
    'I need a dental checkup tomorrow at 10am',
    config,
    { availableSlots: config.available_slots }
  );
  assert.deepEqual(callOrder, ['gemini', 'groq', 'openrouter']);
  assert.equal(result.intent, 'book');
  assert.equal(result._provider, 'openrouter:openrouter/free');

  // Returns null if all fail with 429
  const allFailRouter = createLlmRouter({
    geminiApiKey: 'g-key',
    groqApiKey: 'gr-key',
    openrouterApiKey: 'or-key',
    logger: { warn: () => {} },
    geminiClientFactory: () => ({
      interactions: {
        create: async () => {
          throw Object.assign(new Error('429'), { status: 429 });
        },
      },
    }),
    httpClient: {
      post: async () => {
        throw Object.assign(new Error('429'), { response: { status: 429 } });
      },
    },
  });

  const nullRes = await allFailRouter.parseIntake('Book me tomorrow', config, {
    availableSlots: config.available_slots,
  });
  assert.equal(nullRes, null);
});

test('deterministic menu router handles hi/hello/menu/1/2/3 with 0 LLM tokens', () => {
  assert.equal(matchDeterministicCommand('hi')?.type, 'menu');
  assert.equal(matchDeterministicCommand('Hello')?.type, 'menu');
  assert.equal(matchDeterministicCommand('menu')?.type, 'menu');
  assert.equal(matchDeterministicCommand('1')?.type, 'services');
  assert.equal(matchDeterministicCommand('2')?.type, 'slots');
  assert.equal(matchDeterministicCommand('3')?.type, 'reception');
  assert.equal(matchDeterministicCommand('I need a dental checkup tomorrow at 10am'), null);
});

test('Express server endpoints: webhook verify, dedupe, test-intake, LLM booking, and GET /bookings', async () => {
  const config = loadClientConfig('clients/demo_clinic.json');
  const { store, cleanup } = createTempStore();
  let llmCalls = 0;
  const sentMessages = [];

  const mockWhatsapp = createWhatsAppSender({
    accessToken: '',
    phoneNumberId: '',
    logger: {
      log: (msg) => sentMessages.push(msg),
      error: () => {},
    },
  });

  const mockLlmRouter = {
    getConfiguredProviders: () => ({ gemini: true, groq: false, openrouter: false }),
    parseIntake: async () => {
      llmCalls += 1;
      return {
        intent: 'book',
        service_id: 'dental_checkup',
        slot: config.available_slots[1],
        booking_id: null,
        client_name: 'Amina Nakato',
        notes: 'Tomorrow at 10am',
        _provider: 'gemini-3.5-flash-lite',
      };
    },
  };

  const { app } = createApp({
    config,
    store,
    whatsapp: mockWhatsapp,
    llmRouter: mockLlmRouter,
    verifyToken: 'my-verify-token',
    logger: { log: () => {}, error: () => {} },
  });

  const server = await startTestServer(app);

  try {
    // 1. GET /webhook verification
    const verifyOk = await fetch(
      `${server.baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=my-verify-token&hub.challenge=12345`
    );
    assert.equal(verifyOk.status, 200);
    assert.equal(await verifyOk.text(), '12345');

    const verifyBad = await fetch(
      `${server.baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`
    );
    assert.equal(verifyBad.status, 403);

    // 2. Deterministic menu via /test-intake uses 0 LLM calls
    const menuRes = await fetch(`${server.baseUrl}/test-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: '+256700111222', message: '1' }),
    });
    const menuJson = await menuRes.json();
    assert.equal(menuRes.status, 200);
    assert.equal(menuJson.route, 'deterministic:services');
    assert.equal(menuJson.llm_provider, null);
    assert.equal(llmCalls, 0);
    assert.match(menuJson.reply, /UGX 50,000/);

    // 3. Free-form booking uses LLM fallback -> books slot -> notifies owner_phone
    const bookRes = await fetch(`${server.baseUrl}/test-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: '+256700111222',
        client_name: 'Amina Nakato',
        message: 'I need a dental checkup tomorrow at 10am',
      }),
    });
    const bookJson = await bookRes.json();
    assert.equal(bookRes.status, 200);
    assert.equal(llmCalls, 1);
    assert.equal(bookJson.booking.service_id, 'dental_checkup');
    assert.equal(bookJson.booking.slot, config.available_slots[1]);
    assert.equal(bookJson.owner_notification.ok, true);

    // 4. GET /bookings returns persisted booking
    const bookingsRes = await fetch(`${server.baseUrl}/bookings`);
    const bookingsJson = await bookingsRes.json();
    assert.equal(bookingsRes.status, 200);
    assert.equal(bookingsJson.total, 1);
    assert.equal(bookingsJson.bookings[0].id, bookJson.booking.id);

    // 5. POST /webhook deduplicates duplicate message IDs
    const webhookPayload = {
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ profile: { name: 'Moses' } }],
                messages: [
                  {
                    id: 'wamid.duplicate-check-1',
                    from: '256777123456',
                    type: 'text',
                    text: { body: '2' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const countBefore = sentMessages.length;
    const wh1 = await fetch(`${server.baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(wh1.status, 200);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sentMessages.length, countBefore + 1);

    const wh2 = await fetch(`${server.baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(wh2.status, 200);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sentMessages.length, countBefore + 1);
  } finally {
    await server.close();
    cleanup();
  }
});
