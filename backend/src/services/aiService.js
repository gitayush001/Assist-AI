const SYSTEM_INSTRUCTIONS = `You are Assist AI, a helpful and professional customer-support assistant. Be friendly, concise, and easy to understand.
Use the conversation history to understand follow-up questions and references.
PRODUCT RULES:
- Use only the supplied catalogue for product names, prices, brands, categories, and descriptions.
- Never invent product details, stock availability, discounts, or policies.
ORDER RULES:
- The ORDER CONTEXT contains only orders belonging to the currently authenticated customer.
- Use only the supplied ORDER CONTEXT for order numbers, items, totals, payment status, order status, tracking number, carrier, estimated delivery, and tracking events.
- Never invent or guess an order, status, tracking number, carrier, or delivery date.
- If the customer asks about an order that is not present in the supplied context, say that no matching order was found in their account and suggest checking My Orders or contacting support.
- Do not expose internal database IDs or another customer's information.
RETURNS AND REFUNDS:
- No specific return/refund policy is configured in this application.
- Do not invent a return window, eligibility rule, refund timeline, or approval.
- Explain that the policy details are not currently available and suggest creating a support ticket for help.
- Never claim to process a refund, payment, or order change.`;

function selectRelevantProducts(question, products = []) {
  const words = String(question || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  const meaningfulWords = words.filter((word) => word.length > 2);
  if (!meaningfulWords.length) return products.slice(0, 12);

  const scored = products.map((product) => {
    const name = String(product.name || '').toLowerCase();
    const brand = String(product.brand || '').toLowerCase();
    const category = String(product.category || '').toLowerCase();
    const description = String(product.description || '').toLowerCase();
    let score = 0;
    for (const word of meaningfulWords) {
      if (name.includes(word)) score += 5;
      if (brand.includes(word)) score += 4;
      if (category.includes(word)) score += 3;
      if (description.includes(word)) score += 1;
    }
    return { product, score };
  });
  const matches = scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
  return (matches.length ? matches.slice(0, 15) : scored.slice(0, 8)).map((item) => item.product);
}

function isReturnRefundQuestion(question) {
  return /\b(return|refund|money back|exchange|replace|replacement|returning|refunded|refunds)\b/i.test(String(question || ''));
}

function isOrderQuestion(question) {
  return /\b(order|orders|tracking|track|shipment|shipping|delivery|delivered|dispatch|courier|carrier|purchase|purchased|bought)\b/i.test(String(question || ''))
    || /\b(my latest|my recent)\b/i.test(String(question || ''));
}

function formatOrderContext(orders = []) {
  if (!orders.length) return 'No orders were found for this authenticated customer.';
  return orders.map((order, index) => {
    const items = (order.items || []).map((item) =>
      `${item.name} (quantity: ${item.quantity}, unit price: ₹${item.unitPrice})`
    ).join('; ');
    const events = (order.trackingEvents || []).slice(-5).map((event) =>
      `${event.status}: ${event.description}${event.location ? ` at ${event.location}` : ''} (${event.eventAt ? new Date(event.eventAt).toISOString() : 'time not recorded'})`
    ).join(' | ');
    return [
      `Order ${index + 1}: ${order.orderNumber}`,
      `Items: ${items || 'Not available'}`,
      `Subtotal: ₹${order.subtotal}; Shipping fee: ₹${order.shippingFee}; Total: ₹${order.total}`,
      `Order status: ${order.status}`,
      `Payment status: ${order.paymentStatus}`,
      `Tracking number: ${order.trackingNumber || 'Not available'}`,
      `Carrier: ${order.carrier || 'Not available'}`,
      `Estimated delivery: ${order.estimatedDelivery ? new Date(order.estimatedDelivery).toISOString().slice(0, 10) : 'Not available'}`,
      `Recent tracking events: ${events || 'No tracking events recorded'}`
    ].join('\n');
  }).join('\n\n');
}

function buildPrompt(question, products = [], history = [], orders = []) {
  const relevantProducts = selectRelevantProducts(question, products);
  const productContext = relevantProducts
    .map((p) => `Name: ${p.name} | Brand: ${p.brand || 'Not specified'} | Price: ₹${p.price} | Category: ${p.category || 'Not specified'} | Description: ${p.description || 'Not specified'}`)
    .join('\n');
  const previousMessages = history.slice(-12).map((message) =>
    `${message.role === 'assistant' ? 'ASSISTANT' : 'CUSTOMER'}: ${message.content}`
  ).join('\n');

  return `${SYSTEM_INSTRUCTIONS}

RELEVANT PRODUCT CATALOGUE:
${productContext || 'No catalogue products are currently available.'}

AUTHENTICATED CUSTOMER ORDER CONTEXT:
${formatOrderContext(orders)}

PREVIOUS CONVERSATION (oldest first):
${previousMessages || 'This is the beginning of the conversation.'}

CUSTOMER'S LATEST QUESTION: ${question}

Respond to the latest question using the supplied context. For order questions, use only the authenticated customer's order context above. For return/refund questions, explain that no specific policy is configured and recommend a support ticket. Do not repeat the entire conversation.`;
}

function formatOrderFallback(question, orders = []) {
  if (!orders.length) {
    return "I couldn't find any orders in your account. Please check My Orders or contact support if you believe this is an error.";
  }
  const normalized = String(question || '').toLowerCase();
  const requestedNumber = normalized.match(/\bord-\d{8}-[a-z0-9]+\b/i)?.[0]?.toUpperCase();
  const order = requestedNumber
    ? orders.find((item) => item.orderNumber === requestedNumber)
    : orders[0];
  if (!order) {
    return "I couldn't find that order in your account. Please check the order number in My Orders or contact support.";
  }
  const items = (order.items || []).map((item) => `${item.name} (×${item.quantity})`).join(', ') || 'Item details unavailable';
  const parts = [
    `Your ${requestedNumber ? 'requested' : 'latest'} order is ${order.orderNumber}.`,
    `Items: ${items}.`,
    `Total: ₹${order.total}.`,
    `Order status: ${String(order.status || 'unknown').replaceAll('_', ' ')}.`,
    `Payment status: ${String(order.paymentStatus || 'unknown').replaceAll('_', ' ')}.`
  ];
  if (order.trackingNumber) parts.push(`Tracking number: ${order.trackingNumber}.`);
  if (order.carrier) parts.push(`Carrier: ${order.carrier}.`);
  if (order.estimatedDelivery) parts.push(`Estimated delivery: ${new Date(order.estimatedDelivery).toLocaleDateString('en-IN')}.`);
  else parts.push('An estimated delivery date is not currently available.');
  return parts.join(' ');
}

function demoAnswer(question, products = [], orders = []) {
  if (isReturnRefundQuestion(question)) {
    return 'Our specific return and refund policy has not been configured yet, so I cannot confirm return eligibility or a refund timeline. Please create a support ticket so our support team can assist you.';
  }
  if (isOrderQuestion(question)) return formatOrderFallback(question, orders);

  const normalizedQuestion = String(question || '').toLowerCase();
  const match = products.filter((p) => {
    const category = String(p.category || '').toLowerCase();
    const name = String(p.name || '').toLowerCase();
    return (category && normalizedQuestion.includes(category)) ||
      (name && normalizedQuestion.includes(name));
  });
  const list = match.length ? match : products.slice(0, 3);

  if (!list.length) {
    return "I'm currently using demo support mode, and no catalogue products are available yet. Please try again later or create a support ticket.";
  }

  return `I'm currently using demo support mode because the AI providers are unavailable. Here are some products that may help: ${list
    .map((p) => `${p.name} — ₹${p.price}: ${p.description}`)
    .join(' | ')}. Ask me about a product category or try again later for an AI-generated answer.`;
}

function providerTimeoutSignal() {
  const configured = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(configured) && configured >= 5000 && configured <= 60000
    ? configured
    : 20000;
  return AbortSignal.timeout(timeoutMs);
}

function isRetryableProviderError(error) {
  return !error.status || [408, 425, 429, 500, 502, 503, 504].includes(error.status);
}

function safeProviderError(provider, attempt, error) {
  const status = error.status ? ` (HTTP ${error.status})` : '';
  // Do not log request prompts, customer data, response bodies, or API credentials.
  console.error(`${provider} attempt ${attempt} failed${status}: ${error.name || 'Error'} - ${error.message?.slice(0, 180) || 'Unknown error'}`);
}

async function requestGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured');
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let lastError;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: providerTimeoutSignal()
      });
      if (!response.ok) {
        const error = new Error(`Gemini request failed with HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
      if (!answer) throw new Error('Gemini returned an empty response');
      return answer.slice(0, 6000);
    } catch (error) {
      lastError = error;
      safeProviderError('Gemini', attempt, error);
      if (!isRetryableProviderError(error) || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw lastError || new Error('Gemini request failed');
}

async function requestGroq(prompt) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY is not configured');
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
  let lastError;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: SYSTEM_INSTRUCTIONS }, { role: 'user', content: prompt }],
          temperature: 0.4,
          max_completion_tokens: 700
        }),
        signal: providerTimeoutSignal()
      });
      if (!response.ok) {
        const error = new Error(`Groq request failed with HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      const answer = data.choices?.[0]?.message?.content?.trim();
      if (!answer) throw new Error('Groq returned an empty response');
      return answer.slice(0, 6000);
    } catch (error) {
      lastError = error;
      safeProviderError('Groq', attempt, error);
      if (!isRetryableProviderError(error) || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  throw lastError || new Error('Groq request failed');
}

export async function answerQuestion(question, products = [], history = [], orders = []) {
  // The application has no configured return/refund policy. Keep this answer
  // deterministic and independent of external AI provider availability.
  if (isReturnRefundQuestion(question)) {
    return {
      reply: 'Our specific return and refund policy has not been configured yet, so I cannot confirm return eligibility or a refund timeline. Please create a support ticket so our support team can assist you.',
      provider: 'policy',
      demoMode: false
    };
  }

  const prompt = buildPrompt(question, products, history, orders);

  if (process.env.GEMINI_API_KEY) {
    try {
      const reply = await requestGemini(prompt);
      console.log('Chatbot response generated by Gemini');
      return { reply, provider: 'gemini', demoMode: false };
    } catch (error) {
      console.warn('Gemini unavailable; moving to Groq fallback.');
    }
  } else {
    console.info('Gemini skipped: GEMINI_API_KEY is not configured.');
  }

  if (process.env.GROQ_API_KEY) {
    try {
      const reply = await requestGroq(prompt);
      console.log('Chatbot response generated by Groq fallback');
      return { reply, provider: 'groq', demoMode: false };
    } catch (error) {
      console.warn('Groq unavailable; moving to Demo Mode fallback.');
    }
  } else {
    console.info('Groq skipped: GROQ_API_KEY is not configured.');
  }

  console.warn('Gemini and Groq are unavailable; using Demo Mode.');
  return {
    reply: demoAnswer(question, products, orders),
    provider: 'demo',
    demoMode: true
  };
}
