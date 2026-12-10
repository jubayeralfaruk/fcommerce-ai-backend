const ConnectedPage = require('../models/ConnectedPage');

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

async function resolvePageAccessToken(pageId) {
  if (pageId) {
    try {
      const page = await ConnectedPage.findOne({ pageId, isActive: true }).lean();
      if (page?.pageAccessToken) {
        return page.pageAccessToken;
      }
    } catch {
      // Fallback to env token if DB lookup fails
    }
  }
  return process.env.TEST_PAGE_ACCESS_TOKEN?.trim() || '';
}

async function callGraphApi(path, body, pageId) {
  const accessToken = await resolvePageAccessToken(pageId);
  if (!accessToken) {
    return { ok: false, error: 'Missing Page Access Token' };
  }

  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data?.error?.message || 'Graph API request failed',
    };
  }
  return { ok: true, data };
}

async function sendMessengerText(pageId, recipientId, text) {
  return callGraphApi(
    '/me/messages',
    {
      messaging_type: 'RESPONSE',
      recipient: { id: recipientId },
      message: { text },
    },
    pageId
  );
}

async function hideComment(pageId, commentId) {
  return callGraphApi(`/${encodeURIComponent(commentId)}`, { is_hidden: true }, pageId);
}

async function replyToComment(pageId, commentId, message) {
  return callGraphApi(
    `/${encodeURIComponent(commentId)}/comments`,
    { message },
    pageId
  );
}

async function sendPrivateReplyToComment(pageId, commentId, text) {
  return callGraphApi(
    '/me/messages',
    {
      recipient: { comment_id: commentId },
      message: { text },
    },
    pageId
  );
}

async function resolveWhatsAppAccessToken(phoneNumberId) {
  if (phoneNumberId) {
    try {
      const page = await ConnectedPage.findOne({ pageId: phoneNumberId, isActive: true }).lean();
      if (page?.pageAccessToken) {
        return page.pageAccessToken;
      }
    } catch {
      // Fallback to env token if DB lookup fails
    }
  }
  return process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
}

async function sendWhatsAppText(phoneNumberId, to, text) {
  const targetPhoneId = phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = await resolveWhatsAppAccessToken(targetPhoneId);
  if (!accessToken || !targetPhoneId) {
    return { ok: false, error: 'Missing WhatsApp access token or Phone Number ID' };
  }

  const res = await fetch(`${GRAPH_BASE}/${encodeURIComponent(targetPhoneId)}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data?.error?.message || 'WhatsApp Graph API request failed',
    };
  }
  return { ok: true, data };
}

async function downloadWhatsAppMedia(mediaId, phoneNumberId) {
  const accessToken = await resolveWhatsAppAccessToken(phoneNumberId);
  if (!accessToken || !mediaId) return null;

  try {
    const metaRes = await fetch(`${GRAPH_BASE}/${encodeURIComponent(mediaId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) return null;
    const meta = await metaRes.json();
    if (!meta?.url) return null;

    const fileRes = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!fileRes.ok) return null;
    const buf = Buffer.from(await fileRes.arrayBuffer());
    if (buf.length === 0 || buf.length > 6 * 1024 * 1024) return null;

    const mimeType = (meta.mime_type || fileRes.headers.get('content-type') || 'audio/ogg')
      .split(';')[0]
      .trim();

    return {
      inlineData: {
        mimeType,
        data: buf.toString('base64'),
      },
    };
  } catch {
    return null;
  }
}

module.exports = {
  resolvePageAccessToken,
  sendMessengerText,
  hideComment,
  replyToComment,
  sendPrivateReplyToComment,
  sendWhatsAppText,
  downloadWhatsAppMedia,
};
