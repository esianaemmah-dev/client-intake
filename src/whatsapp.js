import axios from 'axios';

function hasRealValue(val) {
  const s = typeof val === 'string' ? val.trim() : '';
  return Boolean(s && !['none', 'null', 'undefined'].includes(s.toLowerCase()));
}

const DEFAULT_GRAPH_VERSION = hasRealValue(process.env.WA_GRAPH_VERSION)
  ? process.env.WA_GRAPH_VERSION.trim()
  : 'v27.0';

export function formatWhatsAppRecipient(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

/**
 * Create a WhatsApp Cloud API v27.0 sender with automatic DRY-RUN fallback
 * when WA_ACCESS_TOKEN or WA_PHONE_NUMBER_ID is missing.
 */
export function createWhatsAppSender({
  accessToken = process.env.WA_ACCESS_TOKEN,
  phoneNumberId = process.env.WA_PHONE_NUMBER_ID,
  graphVersion = DEFAULT_GRAPH_VERSION,
  httpClient = axios,
  logger = console,
} = {}) {
  function isLiveConfigured() {
    return hasRealValue(accessToken) && hasRealValue(phoneNumberId);
  }

  async function sendText(to, body) {
    const recipient = formatWhatsAppRecipient(to);
    const textBody = String(body || '').trim();

    if (!recipient || !textBody) {
      return {
        ok: false,
        dryRun: !isLiveConfigured(),
        error: 'Both recipient phone number and message body are required.',
      };
    }

    if (!isLiveConfigured()) {
      logger.log(
        `[WHATSAPP DRY-RUN | ${graphVersion}] To: ${to} (${recipient})\n${textBody}\n---`
      );
      return {
        ok: true,
        dryRun: true,
        graphVersion,
        to,
        recipient,
        body: textBody,
      };
    }

    const url = `https://graph.facebook.com/${graphVersion}/${String(phoneNumberId).trim()}/messages`;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: {
        preview_url: false,
        body: textBody,
      },
    };

    try {
      const response = await httpClient.post(url, payload, {
        headers: {
          Authorization: `Bearer ${String(accessToken).trim()}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      });

      const messageId = response?.data?.messages?.[0]?.id || null;
      return {
        ok: true,
        dryRun: false,
        graphVersion,
        to,
        recipient,
        messageId,
        body: textBody,
      };
    } catch (error) {
      const status = error?.response?.status || null;
      const errMsg =
        error?.response?.data?.error?.message ||
        error?.message ||
        'WhatsApp Cloud API request failed';
      logger.error(`[WHATSAPP ERROR | ${status || 'NETWORK'}] ${errMsg}`);
      return {
        ok: false,
        dryRun: false,
        graphVersion,
        to,
        recipient,
        status,
        error: errMsg,
      };
    }
  }

  return {
    sendText,
    isLiveConfigured,
    graphVersion,
  };
}

export const whatsappSender = createWhatsAppSender();

export async function sendWhatsAppText(to, body) {
  return whatsappSender.sendText(to, body);
}
