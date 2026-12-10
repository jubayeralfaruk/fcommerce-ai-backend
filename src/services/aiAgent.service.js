const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const ABUSIVE_OR_SPAM_PATTERNS = [
  /\bbaj[ea]\b/i,
  /\bfake\b/i,
  /\bscam\b/i,
  /\bfraud\b/i,
  /\bthug\b/i,
  /\bচোর\b/i,
  /\bভুয়া\b/i,
  /\bবাটপার\b/i,
  /\bপ্রতারক\b/i,
  /https?:\/\/(?!uwebbox\.com)/i,
];

const BUYER_INTENT_PATTERNS = [
  /\bprice\b/i,
  /\bpp\b/i,
  /\bdetails\b/i,
  /\border\b/i,
  /\binbox\b/i,
  /\bhow much\b/i,
  /দাম/,
  /কত/,
  /অর্ডার/,
  /নিতে চাই/,
  /বিস্তারিত/,
];

function resolveTenantGeminiKey(businessContext) {
  const ownKey = businessContext?.geminiApiKey?.trim() || '';
  const platformKey = process.env.GEMINI_API_KEY?.trim() || '';
  const isPaidPlan = Boolean(businessContext?.plan && businessContext.plan !== 'free');

  if (!isPaidPlan) {
    // Free tier must use the tenant's own Gemini API key (never burn platform key)
    return ownKey;
  }

  if (businessContext?.usePlatformApiKey) {
    return platformKey || ownKey;
  }
  return ownKey || platformKey;
}

async function callGeminiJson(parts, apiKeyOverride) {
  const apiKey = (apiKeyOverride !== undefined ? apiKeyOverride : process.env.GEMINI_API_KEY)?.trim();
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return rawText ? JSON.parse(rawText) : null;
  } catch {
    return null;
  }
}

async function fetchAudioPart(audioUrl) {
  if (!audioUrl) return null;
  try {
    const res = await fetch(audioUrl);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'audio/mp4';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 6 * 1024 * 1024) return null;
    return {
      inlineData: {
        mimeType: contentType.split(';')[0].trim(),
        data: buf.toString('base64'),
      },
    };
  } catch {
    return null;
  }
}

async function moderateComment(commentText, senderName) {
  const text = (commentText || '').trim();
  if (!text) return { action: 'ignore', reason: 'empty' };

  const aiDecision = await callGeminiJson([
    {
      text: `You are moderating comments for a Bangladeshi Facebook shop. Analyze this comment by "${senderName}": "${text}". Return JSON: {"action": "hide" | "reply_and_inbox" | "ignore", "publicReply": "short natural Bengali/Banglish reply if reply_and_inbox (never mention AI/bot)", "privateMessage": "short friendly inbox message if reply_and_inbox", "reason": "short reason"}. Hide spam, abusive/unethical remarks, or external links.`,
    },
  ]);
  if (aiDecision && aiDecision.action) {
    return aiDecision;
  }

  if (ABUSIVE_OR_SPAM_PATTERNS.some((re) => re.test(text))) {
    return {
      action: 'hide',
      reason: 'Matched spam/abusive moderation rule',
    };
  }

  if (BUYER_INTENT_PATTERNS.some((re) => re.test(text))) {
    return {
      action: 'reply_and_inbox',
      publicReply: 'ধন্যবাদ! বিস্তারিত ইনবক্সে পাঠিয়েছি, একটু চেক করুন।',
      privateMessage:
        'হ্যালো! কোন প্রোডাক্টটা নিতে চাচ্ছেন একটু বলুন, সাথে আপনার নাম, ঠিকানা ও মোবাইল নম্বর দিলে আমি এখনই অর্ডার কনফার্ম করে দিচ্ছি।',
      reason: 'Matched buyer intent keyword',
    };
  }

  return { action: 'ignore', reason: 'Neutral comment' };
}

async function generateMessengerReply({
  text,
  audioUrl,
  audioInlineData,
  detectedPhone,
  riskInfo,
  businessContext,
  recentMessages,
}) {
  const input = (text || '').trim();
  const audioPart = audioInlineData || (audioUrl ? await fetchAudioPart(audioUrl) : null);

  if (!input && !audioPart) {
    return {
      reply: 'হ্যালো! জি বলুন, কোন প্রোডাক্টটা সম্পর্কে জানতে চাচ্ছেন?',
      orderConfirmed: false,
    };
  }

  const historyLines = Array.isArray(recentMessages)
    ? recentMessages
        .slice(-10)
        .map((m) => `${m.role === 'user' ? 'Customer' : 'You'}: ${m.text}`)
        .join('\n')
    : '';

  const shopContext = businessContext
    ? `Shop: ${businessContext.businessName || 'Online Shop'}. Info: ${businessContext.businessSummary || 'Bangladeshi online store'}. Products: ${businessContext.productsSummary || 'Ask customer which product they want'}. Tone: ${businessContext.brandTone || 'Natural human'}.`
    : 'Shop: Online store in Bangladesh.';

  const parts = [
    {
      text: `You are a real human sales executive at a Bangladeshi Facebook/WhatsApp shop. NEVER say you are an AI, bot, or assistant. Use natural everyday Bengali/Banglish, short 1-2 sentences.
${shopContext}
STRICT CATALOG RULE: Only discuss, quote prices for, or accept orders for products explicitly listed in "Products" above. If a customer asks for anything NOT in the catalog (e.g., cars, fish, electronics, clothes), politely say we do not sell that and mention our available items instead. NEVER set "orderConfirmed": true for off-catalog items.
HUMAN HANDOFF RULE: If the customer explicitly asks to talk to a human/owner/manager, has a serious complaint, or requests a custom bulk deal requiring owner approval, set "needsHuman": true and "humanReason" (short reason), and politely tell them our representative will contact them shortly.
Recent chat:
${historyLines || '(new chat)'}
Latest customer input: "${input || '[Voice message attached]'}". Detected phone: ${detectedPhone || 'none'}. Courier risk: ${riskInfo ? riskInfo.riskLevel : 'n/a'}.
If a voice/audio message is attached, listen carefully to the Bengali/Banglish speech, understand the customer's exact product, quantity, name, phone, and address, and reply naturally based on what they said.
If the customer shows interest in buying or asks about a specific catalog product (even without giving address/phone yet), set "interested": true and put the product name in "productSummary".
If the customer has provided phone + delivery address + valid catalog product name (either in text, voice note, or recent chat), set "orderConfirmed": true and extract customerName, phone, address, productSummary.
Return strict JSON: {"reply": "...", "interested": false, "orderConfirmed": false, "needsHuman": false, "humanReason": "", "customerName": "", "phone": "", "address": "", "productSummary": ""}.`,
    },
  ];
  if (audioPart) {
    parts.push(audioPart);
  }

  const resolvedGeminiKey = resolveTenantGeminiKey(businessContext);
  const aiResult = await callGeminiJson(parts, resolvedGeminiKey);
  if (aiResult?.reply) {
    return {
      reply: aiResult.reply,
      interested: Boolean(aiResult.interested),
      orderConfirmed: Boolean(aiResult.orderConfirmed),
      needsHuman: Boolean(aiResult.needsHuman),
      humanReason: aiResult.humanReason || '',
      customerName: aiResult.customerName || '',
      phone: aiResult.phone || detectedPhone || '',
      address: aiResult.address || '',
      productSummary: aiResult.productSummary || '',
    };
  }

  if (detectedPhone) {
    return {
      reply: `জি, আপনার নম্বর (${detectedPhone}) পেয়েছি। অর্ডারটা কনফার্ম করতে আপনার নাম, ডেলিভারি ঠিকানা আর কোন প্রোডাক্টটা নিবেন একটু লিখে দিন।`,
      orderConfirmed: false,
      phone: detectedPhone,
    };
  }

  if (/^(hi|hello|assalamu|সালাম|হাই|হ্যালো|salam)/i.test(input)) {
    return {
      reply: 'হ্যালো! জি বলুন, কোন প্রোডাক্টটা সম্পর্কে জানতে চাচ্ছেন?',
      orderConfirmed: false,
    };
  }

  return {
    reply:
      'জি অবশ্যই! অর্ডার করতে বা বিস্তারিত জানতে কোন প্রোডাক্টটা দেখতে চাচ্ছেন, সাথে আপনার নাম, ঠিকানা ও মোবাইল নম্বর দিলে আমি কনফার্ম করে দিচ্ছি।',
    orderConfirmed: false,
  };
}

module.exports = {
  moderateComment,
  generateMessengerReply,
};
