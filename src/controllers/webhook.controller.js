const Conversation = require('../models/Conversation');
const ConnectedPage = require('../models/ConnectedPage');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const Tenant = require('../models/Tenant');
const { reserve, refund, recordUsage } = require('../services/billing.service');
const {
  generateMessengerReply,
  moderateComment,
} = require('../services/aiAgent.service');
const {
  checkCourierRisk,
  extractBangladeshiPhone,
} = require('../services/courierFraud.service');
const {
  hideComment,
  replyToComment,
  sendMessengerText,
  sendPrivateReplyToComment,
  sendWhatsAppText,
  downloadWhatsAppMedia,
} = require('../services/metaGraph.service');

const DEDUP_TTL_MS = 5 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 1000;

const processedEventCache = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [eventId, expiresAt] of processedEventCache.entries()) {
    if (expiresAt <= now) {
      processedEventCache.delete(eventId);
    }
  }
}, CLEANUP_INTERVAL_MS);

if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function isDuplicateEvent(eventId) {
  if (!eventId) return false;
  const now = Date.now();
  const expiresAt = processedEventCache.get(eventId);
  if (expiresAt !== undefined && expiresAt > now) {
    return true;
  }
  processedEventCache.set(eventId, now + DEDUP_TTL_MS);
  return false;
}

function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expectedToken = process.env.META_VERIFY_TOKEN;

  if (
    mode === 'subscribe' &&
    Boolean(expectedToken) &&
    token === expectedToken
  ) {
    console.log('[Webhook] Verification succeeded.');
    return res.status(200).send(challenge);
  }

  console.warn('[Webhook] Verification failed: invalid mode or verify token.');
  return res.sendStatus(403);
}

function normalizeBdPhone(raw) {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

function extractMessengerRef(text) {
  if (!text) return '';
  const match = String(text).match(/\bREF[:\-]([A-Za-z0-9_]+)\b/i);
  return match ? match[1] : '';
}

async function resolveCustomerIdentity({
  tenantId,
  channel,
  senderId,
  phone,
  name,
  adReferralId,
  linkedMessengerPsid,
  leadStatus,
  interestedProduct,
}) {
  const normalizedPhone = normalizeBdPhone(phone);
  let customer = null;

  if (normalizedPhone) {
    customer = await Customer.findOne({ tenantId, phone: normalizedPhone });
  }
  if (!customer && linkedMessengerPsid) {
    customer = await Customer.findOne({ tenantId, messengerPsids: linkedMessengerPsid });
  }
  if (!customer && channel === 'messenger') {
    customer = await Customer.findOne({ tenantId, messengerPsids: senderId });
  }
  if (!customer && channel === 'whatsapp') {
    customer = await Customer.findOne({ tenantId, whatsappNumbers: senderId });
  }

  const addToSet = {};
  if (channel === 'messenger') addToSet.messengerPsids = senderId;
  if (linkedMessengerPsid) addToSet.messengerPsids = linkedMessengerPsid;
  if (channel === 'whatsapp') addToSet.whatsappNumbers = normalizedPhone || senderId;
  if (adReferralId) addToSet.adReferralIds = adReferralId;

  const setFields = {
    lastChannel: channel,
    lastSeenAt: new Date(),
  };
  if (normalizedPhone) setFields.phone = normalizedPhone;
  if (name) setFields.name = name;
  if (leadStatus) setFields.leadStatus = leadStatus;
  if (interestedProduct) setFields.interestedProduct = interestedProduct;

  if (customer) {
    return Customer.findByIdAndUpdate(
      customer._id,
      { $set: setFields, $addToSet: addToSet },
      { returnDocument: 'after' }
    ).lean();
  }

  const initialPsids = [];
  if (channel === 'messenger') initialPsids.push(senderId);
  if (linkedMessengerPsid && !initialPsids.includes(linkedMessengerPsid)) {
    initialPsids.push(linkedMessengerPsid);
  }

  return Customer.create({
    tenantId,
    phone: normalizedPhone,
    name: name || '',
    messengerPsids: initialPsids,
    whatsappNumbers: channel === 'whatsapp' ? [normalizedPhone || senderId] : [],
    adReferralIds: adReferralId ? [adReferralId] : [],
    leadStatus: leadStatus || 'new',
    interestedProduct: interestedProduct || '',
    firstChannel: linkedMessengerPsid ? 'messenger' : channel,
    lastChannel: channel,
    lastSeenAt: new Date(),
  });
}

async function processIncomingChat({
  channel,
  pageId,
  senderId,
  messageText,
  audioUrl,
  audioInlineData,
  adReferralId,
  replyFn,
}) {
  let tenantId = 'default-tenant';
  let businessContext = null;
  let recentMessages = [];
  try {
    const pageDoc = await ConnectedPage.findOne({ pageId }).lean();
    if (pageDoc?.tenantId) tenantId = pageDoc.tenantId;

    businessContext = await Tenant.findOne({ tenantId }).lean();

    if (
      businessContext?.monthlyMessageLimit > 0 &&
      (businessContext.monthlyMessagesUsed || 0) >= businessContext.monthlyMessageLimit
    ) {
      console.warn(`[Tenant][LimitReached] tenantId=${tenantId} limit=${businessContext.monthlyMessageLimit}`);
      return;
    }

    if (
      businessContext?.enforceBudgetCap &&
      (businessContext.spentBdt || 0) >= (businessContext.prepaidBudgetBdt || 0)
    ) {
      console.warn(
        `[Tenant][BudgetExhausted] tenantId=${tenantId} spent=${businessContext.spentBdt || 0} budget=${businessContext.prepaidBudgetBdt || 0}`
      );
      return;
    }

    if (businessContext?._id) {
      Tenant.updateOne({ _id: businessContext._id }, { $inc: { monthlyMessagesUsed: 1 } }).catch(() => {});
    }

    const conv = await Conversation.findOneAndUpdate(
      { tenantId, pageId, senderId },
      {
        $set: { lastMessageAt: new Date() },
        $push: {
          recentMessages: {
            $each: [
              {
                role: 'user',
                text: messageText || ((audioUrl || audioInlineData) ? '[Voice message]' : '[attachment]'),
                at: new Date(),
              },
            ],
            $slice: -12,
          },
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    if (conv?.aiPausedUntil && new Date(conv.aiPausedUntil) > new Date()) {
      console.log(`[AI] Paused for senderId=${senderId}`);
      return;
    }
    recentMessages = Array.isArray(conv?.recentMessages) ? conv.recentMessages : [];
  } catch (err) {
    console.warn(`[DB][Conversation] ${err.message}`);
  }

  const canCheckFraud = Boolean(
    businessContext?.fraudCheckEnabled ||
      (businessContext?.plan && businessContext.plan !== 'free')
  );
  const detectedPhone = extractBangladeshiPhone(messageText || '');
  const riskInfo = detectedPhone && canCheckFraud ? await checkCourierRisk(detectedPhone) : null;
  if (riskInfo) {
    console.log(`[FraudCheck] phone=${detectedPhone} risk=${riskInfo.riskLevel}`);
  }

  // Billing: managed wallet tenants pay (prepaid) before any platform-paid AI call.
  const replyCostBdt = Number(businessContext?.costPerMessageBdt ?? 0.5);
  const reservation = await reserve(businessContext, replyCostBdt, `ai_reply:${channel}`);
  if (!reservation.ok) {
    console.warn(
      `[Billing][WalletEmpty] tenantId=${tenantId} balance=${reservation.balance} need=${replyCostBdt}`
    );
    recordUsage({ tenant: businessContext, channel, kind: 'blocked', note: 'wallet_empty' });
    return;
  }

  const aiResult = await generateMessengerReply({
    text: messageText || '',
    audioUrl,
    audioInlineData,
    detectedPhone,
    riskInfo,
    businessContext,
    recentMessages,
  });

  const orderPhone = aiResult.phone || (channel === 'whatsapp' ? senderId : '');
  if (aiResult.orderConfirmed && orderPhone) {
    try {
      const orderRisk = canCheckFraud ? await checkCourierRisk(orderPhone) : null;
      const savedOrder = await Order.create({
        tenantId,
        pageId,
        channel,
        senderId,
        customerName: aiResult.customerName || '',
        phone: orderPhone,
        address: aiResult.address || '',
        productSummary: aiResult.productSummary || '',
        courierRisk: orderRisk?.riskLevel || 'normal',
        status: 'confirmed',
      });
      console.log(
        `[Order][Saved] id=${savedOrder._id} phone=${savedOrder.phone} channel=${channel}`
      );
      const adminNumber =
        businessContext?.adminWhatsappNumber?.trim() ||
        process.env.ADMIN_WHATSAPP_NUMBER?.trim();
      const waPhoneId =
        (channel === 'whatsapp' ? pageId : '') ||
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
      if (adminNumber && waPhoneId) {
        sendWhatsAppText(
          waPhoneId,
          adminNumber,
          `নতুন অর্ডার (${channel}):\nনাম: ${savedOrder.customerName || 'N/A'}\nফোন: ${savedOrder.phone}\nঠিকানা: ${savedOrder.address || 'N/A'}\nপণ্য: ${savedOrder.productSummary || 'N/A'}\nরিস্ক: ${savedOrder.courierRisk}`
        ).catch(() => {});
      }
    } catch (err) {
      console.warn(`[Order][SaveError] ${err.message}`);
    }
  }

  if (aiResult.needsHuman) {
    const pauseUntil = new Date(Date.now() + 30 * 60 * 1000);
    console.log(
      `[HumanHandoff] channel=${channel} senderId=${senderId} reason=${aiResult.humanReason || 'requested'}`
    );
    Conversation.updateOne(
      { tenantId, pageId, senderId },
      {
        $set: {
          aiPausedUntil: pauseUntil,
          needsHuman: true,
          humanReason: aiResult.humanReason || 'Customer requested human agent',
        },
      }
    ).catch(() => {});
    const adminNumber =
      businessContext?.adminWhatsappNumber?.trim() ||
      process.env.ADMIN_WHATSAPP_NUMBER?.trim();
    const waPhoneId =
      (channel === 'whatsapp' ? pageId : '') ||
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (adminNumber && waPhoneId) {
      sendWhatsAppText(
        waPhoneId,
        adminNumber,
        `হিউম্যান এজেন্ট প্রয়োজন (${channel}):\nকাস্টমার: ${senderId}\nকারণ: ${aiResult.humanReason || 'সরাসরি কথা বলতে চায়'}\nমেসেজ: ${messageText || '[media]'}`
      ).catch(() => {});
    }
  }

  const leadUpdate = {};
  if (aiResult.orderConfirmed && orderPhone) {
    leadUpdate.leadStatus = 'ordered';
    if (aiResult.productSummary) leadUpdate.interestedProduct = aiResult.productSummary;
  } else if (aiResult.needsHuman) {
    leadUpdate.leadStatus = 'handoff';
  } else if (aiResult.interested || aiResult.productSummary) {
    leadUpdate.leadStatus = 'interested';
    if (aiResult.productSummary) leadUpdate.interestedProduct = aiResult.productSummary;
  }

  if (Object.keys(leadUpdate).length > 0) {
    Conversation.updateOne(
      { tenantId, pageId, senderId },
      { $set: { ...leadUpdate, channel } }
    ).catch(() => {});
  }

  try {
    const linkedMessengerPsid = channel === 'whatsapp' ? extractMessengerRef(messageText) : '';
    const resolvedCustomer = await resolveCustomerIdentity({
      tenantId,
      channel,
      senderId,
      phone: orderPhone || detectedPhone || '',
      name: aiResult.customerName || '',
      adReferralId: adReferralId || '',
      linkedMessengerPsid,
      leadStatus: leadUpdate.leadStatus || '',
      interestedProduct: leadUpdate.interestedProduct || '',
    });
    if (resolvedCustomer?._id) {
      Conversation.updateOne(
        { tenantId, pageId, senderId },
        { $set: { customerId: resolvedCustomer._id, channel } }
      ).catch(() => {});
      console.log(
        `[Customer][Linked] id=${resolvedCustomer._id} channel=${channel} phone=${resolvedCustomer.phone || 'n/a'} psids=${resolvedCustomer.messengerPsids?.length || 0} wa=${resolvedCustomer.whatsappNumbers?.length || 0}`
      );
    }
  } catch (err) {
    console.warn(`[Customer][LinkError] ${err.message}`);
  }

  if (process.env.AUTO_REPLY_ENABLED !== 'false') {
    const sendRes = await replyFn(aiResult.reply);
    console.log(
      `[MetaGraph][Reply] channel=${channel} ok=${sendRes.ok} senderId=${senderId}${sendRes.error ? ` err=${sendRes.error}` : ''}`
    );
    if (sendRes.ok) {
      recordUsage({
        tenant: businessContext,
        channel,
        kind: audioInlineData || audioUrl ? 'voice_reply' : 'ai_reply',
        costBdt: reservation.charged,
      });
      if (
        businessContext?.billingMode !== 'managed' &&
        businessContext?._id &&
        (businessContext.costPerMessageBdt || 0) > 0
      ) {
        Tenant.updateOne(
          { _id: businessContext._id },
          { $inc: { spentBdt: businessContext.costPerMessageBdt } }
        ).catch(() => {});
      }
      Conversation.updateOne(
        { tenantId, pageId, senderId },
        {
          $push: {
            recentMessages: {
              $each: [{ role: 'assistant', text: aiResult.reply, at: new Date() }],
              $slice: -12,
            },
          },
        }
      ).catch(() => {});
    } else if (reservation.charged > 0) {
      await refund(businessContext, reservation.charged, `send_failed:${channel}`);
    }
  } else if (reservation.charged > 0) {
    await refund(businessContext, reservation.charged, 'auto_reply_disabled');
  }
}

async function handleMessagingEvent(pageId, event) {
  const senderId = event.sender?.id || 'unknown';
  const message = event.message;

  if (message) {
    if (message.is_echo) return;

    const messageId = message.mid;
    if (isDuplicateEvent(messageId)) {
      console.log(
        `[Webhook][Messenger] Duplicate message ignored | pageId=${pageId} senderId=${senderId} message_id=${messageId}`
      );
      return;
    }

    const attachments = Array.isArray(message.attachments) ? message.attachments : [];
    const attachmentTypes = attachments.map((att) => att.type || 'unknown');
    const audioAttachment = attachments.find((att) => att.type === 'audio');
    const audioUrl = audioAttachment?.payload?.url || null;

    const textPreview = message.text ? JSON.stringify(message.text) : 'none';
    const attachmentsLabel =
      attachmentTypes.length > 0 ? attachmentTypes.join(',') : 'none';

    console.log(
      `[Webhook][Messenger] pageId=${pageId} senderId=${senderId} message_id=${messageId || 'n/a'} text=${textPreview} attachments=[${attachmentsLabel}]`
    );

    if (senderId === 'unknown' || senderId === pageId) return;

    await processIncomingChat({
      channel: 'messenger',
      pageId,
      senderId,
      messageText: message.text || '',
      audioUrl,
      adReferralId: event.referral?.ad_id || event.postback?.referral?.ad_id || '',
      replyFn: (replyText) => sendMessengerText(pageId, senderId, replyText),
    });
    return;
  }

  if (event.postback) {
    console.log(
      `[Webhook][Messenger][Postback] pageId=${pageId} senderId=${senderId} title=${JSON.stringify(event.postback.title || '')} payload=${JSON.stringify(event.postback.payload || '')}`
    );
  }
}

async function handleChangeEvent(pageId, change) {
  const field = change.field || 'unknown';
  const value = change.value || {};
  const commentId = value.comment_id;
  const isComment = value.item === 'comment' || Boolean(commentId);

  if (isComment) {
    if (isDuplicateEvent(commentId)) {
      console.log(
        `[Webhook][Comment] Duplicate comment ignored | pageId=${pageId} comment_id=${commentId}`
      );
      return;
    }

    const senderId = value.from?.id || value.sender_id || 'unknown';
    const senderName = value.from?.name || 'unknown';
    const verb = value.verb || 'unknown';
    const textPreview = value.message ? JSON.stringify(value.message) : 'none';

    console.log(
      `[Webhook][Comment] pageId=${pageId} field=${field} verb=${verb} comment_id=${commentId || 'n/a'} senderId=${senderId} senderName=${JSON.stringify(senderName)} text=${textPreview}`
    );

    if (verb === 'add' && commentId && senderId !== pageId) {
      const moderation = await moderateComment(value.message || '', senderName);
      console.log(
        `[AI][CommentModeration] action=${moderation.action} reason=${JSON.stringify(moderation.reason || '')}`
      );

      if (process.env.AUTO_REPLY_ENABLED !== 'false') {
        if (moderation.action === 'hide') {
          const hideRes = await hideComment(pageId, commentId);
          console.log(
            `[MetaGraph][HideComment] ok=${hideRes.ok}${hideRes.error ? ` err=${hideRes.error}` : ''}`
          );
        } else if (moderation.action === 'reply_and_inbox') {
          if (moderation.publicReply) {
            await replyToComment(pageId, commentId, moderation.publicReply);
          }
          if (moderation.privateMessage) {
            await sendPrivateReplyToComment(
              pageId,
              commentId,
              moderation.privateMessage
            );
          }
        }
      }
    }
    return;
  }

  console.log(
    `[Webhook][Change] pageId=${pageId} field=${field} item=${value.item || 'unknown'} verb=${value.verb || 'unknown'}`
  );
}

async function handleWhatsAppEntry(entry) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];
  for (const change of changes) {
    const value = change.value || {};
    const phoneNumberId = value.metadata?.phone_number_id || 'whatsapp';
    const messages = Array.isArray(value.messages) ? value.messages : [];
    for (const msg of messages) {
      if (isDuplicateEvent(msg.id)) continue;
      const from = msg.from || 'unknown';
      const bodyText = msg.text?.body || '';
      console.log(
        `[Webhook][WhatsApp] phoneNumberId=${phoneNumberId} from=${from} type=${msg.type} text=${JSON.stringify(bodyText)}`
      );
      if (from === 'unknown') continue;

      const mediaId = msg.audio?.id || msg.voice?.id || '';
      const audioInlineData = mediaId ? await downloadWhatsAppMedia(mediaId, phoneNumberId) : null;

      await processIncomingChat({
        channel: 'whatsapp',
        pageId: phoneNumberId,
        senderId: from,
        messageText: bodyText,
        audioUrl: null,
        audioInlineData,
        adReferralId: msg.referral?.source_id || msg.referral?.ctwa_clid || '',
        replyFn: (replyText) => sendWhatsAppText(phoneNumberId, from, replyText),
      });
    }
  }
}

async function processWebhookPayload(payload) {
  if (!payload || !Array.isArray(payload.entry)) return;

  if (payload.object === 'whatsapp_business_account') {
    for (const entry of payload.entry) {
      await handleWhatsAppEntry(entry);
    }
    return;
  }

  if (payload.object !== 'page') return;

  for (const entry of payload.entry) {
    const pageId = entry.id || 'unknown';

    if (Array.isArray(entry.messaging)) {
      for (const messagingEvent of entry.messaging) {
        await handleMessagingEvent(pageId, messagingEvent);
      }
    }

    if (Array.isArray(entry.changes)) {
      for (const changeEvent of entry.changes) {
        await handleChangeEvent(pageId, changeEvent);
      }
    }
  }
}

function receiveWebhook(req, res) {
  res.status(200).send('EVENT_RECEIVED');

  const payload = req.body;
  setImmediate(() => {
    processWebhookPayload(payload).catch((error) => {
      console.error(`[Webhook] Async processing error: ${error.message}`);
    });
  });
}

module.exports = {
  verifyWebhook,
  receiveWebhook,
  isDuplicateEvent,
  processedEventCache,
};
