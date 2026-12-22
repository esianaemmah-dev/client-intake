import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function cleanEnvPath(rawValue, fallbackRelativePath) {
  const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!trimmed || ['none', 'null', 'undefined'].includes(trimmed.toLowerCase())) {
    return path.resolve(process.cwd(), fallbackRelativePath);
  }
  return path.resolve(process.cwd(), trimmed);
}

const FALLBACK_CONFIG_PATH = path.resolve(process.cwd(), 'clients/demo_clinic.json');
const DEFAULT_CONFIG_PATH = cleanEnvPath(
  process.env.CLIENT_CONFIG_PATH,
  'clients/demo_clinic.json'
);

const DEFAULT_BOOKINGS_PATH = cleanEnvPath(
  process.env.BOOKINGS_FILE_PATH,
  'data/bookings.json'
);

/**
 * Load and validate a client business JSON config file.
 */
export function loadClientConfig(configPath = DEFAULT_CONFIG_PATH) {
  let resolved = path.resolve(configPath);
  if (!fs.existsSync(resolved) && resolved !== FALLBACK_CONFIG_PATH && fs.existsSync(FALLBACK_CONFIG_PATH)) {
    console.warn(`[CONFIG] "${resolved}" not found; falling back to "${FALLBACK_CONFIG_PATH}"`);
    resolved = FALLBACK_CONFIG_PATH;
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  const config = JSON.parse(raw);

  if (!config.business_name || !Array.isArray(config.services) || !Array.isArray(config.available_slots)) {
    throw new Error(`Invalid client config at ${resolved}`);
  }

  return config;
}

/**
 * In-memory + JSON-file bookings store.
 */
export function createBookingStore({ filePath = DEFAULT_BOOKINGS_PATH } = {}) {
  const resolvedPath = path.resolve(filePath);
  let bookings = [];

  function ensureDirectory() {
    const dir = path.dirname(resolvedPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  function loadFromDisk() {
    ensureDirectory();
    if (!fs.existsSync(resolvedPath)) {
      bookings = [];
      fs.writeFileSync(resolvedPath, JSON.stringify([], null, 2), 'utf8');
      return bookings;
    }

    try {
      const raw = fs.readFileSync(resolvedPath, 'utf8').trim();
      const parsed = raw ? JSON.parse(raw) : [];
      bookings = Array.isArray(parsed) ? parsed : [];
    } catch {
      bookings = [];
    }
    return bookings;
  }

  function persistToDisk() {
    ensureDirectory();
    const tmpPath = `${resolvedPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(bookings, null, 2), 'utf8');
    fs.renameSync(tmpPath, resolvedPath);
  }

  loadFromDisk();

  function normalizeSlot(slot) {
    return typeof slot === 'string' ? slot.trim().replace(/\s+/g, ' ') : '';
  }

  function findService(serviceId, config) {
    if (!serviceId || !config?.services) return null;
    const needle = String(serviceId).trim().toLowerCase();
    return (
      config.services.find(
        (svc) =>
          svc.id.toLowerCase() === needle ||
          svc.name.toLowerCase() === needle
      ) || null
    );
  }

  function isSlotAvailable(slot, config, excludeBookingId = null) {
    const normalized = normalizeSlot(slot);
    if (!normalized) {
      return { available: false, slot: normalized, reason: 'Empty slot provided.' };
    }

    const configuredSlots = Array.isArray(config?.available_slots)
      ? config.available_slots.map(normalizeSlot)
      : [];

    if (!configuredSlots.includes(normalized)) {
      return {
        available: false,
        slot: normalized,
        reason: `Slot "${normalized}" is not in the clinic's open schedule.`,
      };
    }

    const conflict = bookings.find(
      (b) =>
        b.status !== 'cancelled' &&
        b.id !== excludeBookingId &&
        normalizeSlot(b.slot) === normalized
    );

    if (conflict) {
      return {
        available: false,
        slot: normalized,
        reason: `Slot "${normalized}" is already booked (${conflict.id}).`,
      };
    }

    return { available: true, slot: normalized };
  }

  function getAvailableSlots(config) {
    const configuredSlots = Array.isArray(config?.available_slots)
      ? config.available_slots.map(normalizeSlot)
      : [];

    return configuredSlots.filter((slot) => isSlotAvailable(slot, config).available);
  }

  function createBooking(
    {
      clientPhone,
      clientName = 'WhatsApp Client',
      serviceId,
      slot,
      notes = '',
      source = 'whatsapp',
    },
    config
  ) {
    const service = findService(serviceId, config);
    if (!service) {
      return {
        ok: false,
        error: `Unknown service "${serviceId}". Please choose one of the listed clinic services.`,
      };
    }

    const slotCheck = isSlotAvailable(slot, config);
    if (!slotCheck.available) {
      return {
        ok: false,
        error: slotCheck.reason,
        availableSlots: getAvailableSlots(config),
      };
    }

    const now = new Date().toISOString();
    const booking = {
      id: `BK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      business_name: config.business_name,
      client_phone: String(clientPhone || '').trim() || 'unknown',
      client_name: String(clientName || 'WhatsApp Client').trim(),
      service_id: service.id,
      service_name: service.name,
      duration_min: service.duration_min,
      fee_ugx: service.fee_ugx,
      currency: config.currency || 'UGX',
      slot: slotCheck.slot,
      status: 'confirmed',
      notes: String(notes || '').trim(),
      source,
      reminder_sent: false,
      created_at: now,
      updated_at: now,
    };

    bookings.push(booking);
    persistToDisk();

    return { ok: true, booking };
  }

  function cancelBooking(bookingId) {
    const targetId = String(bookingId || '').trim().toUpperCase();
    const idx = bookings.findIndex((b) => b.id.toUpperCase() === targetId);
    if (idx === -1) {
      return { ok: false, error: `Booking "${bookingId}" not found.` };
    }

    if (bookings[idx].status === 'cancelled') {
      return { ok: false, error: `Booking "${bookings[idx].id}" is already cancelled.` };
    }

    bookings[idx] = {
      ...bookings[idx],
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    };
    persistToDisk();

    return { ok: true, booking: bookings[idx] };
  }

  function rescheduleBooking(bookingId, newSlot, config) {
    const targetId = String(bookingId || '').trim().toUpperCase();
    const idx = bookings.findIndex((b) => b.id.toUpperCase() === targetId);
    if (idx === -1) {
      return { ok: false, error: `Booking "${bookingId}" not found.` };
    }

    if (bookings[idx].status === 'cancelled') {
      return { ok: false, error: `Cannot reschedule cancelled booking "${bookings[idx].id}".` };
    }

    const slotCheck = isSlotAvailable(newSlot, config, bookings[idx].id);
    if (!slotCheck.available) {
      return {
        ok: false,
        error: slotCheck.reason,
        availableSlots: getAvailableSlots(config),
      };
    }

    const previousSlot = bookings[idx].slot;
    bookings[idx] = {
      ...bookings[idx],
      slot: slotCheck.slot,
      rescheduled_from: previousSlot,
      status: 'confirmed',
      updated_at: new Date().toISOString(),
    };
    persistToDisk();

    return { ok: true, booking: bookings[idx] };
  }

  function listUpcomingBookings({ clientPhone = null, includeCancelled = false } = {}) {
    return bookings
      .filter((b) => {
        if (!includeCancelled && b.status === 'cancelled') return false;
        if (clientPhone && b.client_phone !== String(clientPhone).trim()) return false;
        return true;
      })
      .sort((a, b) => a.slot.localeCompare(b.slot));
  }

  function listAllBookings() {
    return [...bookings].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  function findBookingById(bookingId) {
    const targetId = String(bookingId || '').trim().toUpperCase();
    return bookings.find((b) => b.id.toUpperCase() === targetId) || null;
  }

  function getBookingsFilePath() {
    return resolvedPath;
  }

  return {
    isSlotAvailable,
    getAvailableSlots,
    createBooking,
    cancelBooking,
    rescheduleBooking,
    listUpcomingBookings,
    listAllBookings,
    findBookingById,
    getBookingsFilePath,
    reload: loadFromDisk,
  };
}
