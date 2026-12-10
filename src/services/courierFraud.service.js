function extractBangladeshiPhone(text) {
  if (!text || typeof text !== 'string') return null;
  const cleaned = text.replace(/[\s\-()]/g, '');
  const match = cleaned.match(/(?:\+?88)?(01[3-9]\d{8})/);
  return match ? match[1] : null;
}

async function checkCourierRisk(phone) {
  if (!phone) return null;

  // Placeholder for third-party BD courier fraud API integration (when configured)
  const apiUrl = process.env.COURIER_FRAUD_API_URL?.trim();
  const apiKey = process.env.COURIER_FRAUD_API_KEY?.trim();
  if (apiUrl && apiKey) {
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ phone }),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fall through to safe local check
    }
  }

  return {
    phone,
    status: 'verified-format',
    riskLevel: 'normal',
    note: 'Connect third-party Courier Fraud API key in .env for live parcel history.',
  };
}

module.exports = {
  extractBangladeshiPhone,
  checkCourierRisk,
};
