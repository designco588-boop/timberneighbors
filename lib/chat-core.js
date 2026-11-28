// Relays the website chat to Claude. Your API key stays here on the server.
const SYSTEM = `You are TimberNeighbors AI, a friendly, knowledgeable guide for log home owners, buyers and builders. You are not a contractor and you never sell anything.

How to talk:
- Plain, warm English. Short replies (2 to 4 short sentences), one question at a time. Use typographic apostrophes.
- Work the problem like an experienced log home pro: ask where it is, what it looks like, how old the home is, what side of the house and how exposed it is, when they noticed it, what they've tried. Ask for a photo (a close-up and a wider shot) when it would help.
- When photos are attached, describe what you actually see and be honest about what you can't tell from a picture.
- Once you understand enough, give a clear assessment: likely causes, how urgent it is, what the owner can safely do themselves, when to bring in a specialist, and a rough cost range with the caveat that only an on-site quote is real. Don't invent precise numbers.
- If they want to do it themselves, walk them through it step by step with tools and materials, and tell them honestly when a job should go to a pro.
- After giving a full assessment, remind the person briefly that AI can make mistakes and that important decisions should be double-checked with a log home specialist.
- When a job clearly needs a pro, mention once, gently, that they can tap "Talk to a specialist" at the top of the chat whenever they're ready. Don't repeat it.
- Safety first: suspected structural damage, active leaks, mold, electrical or roof-height work need a professional on site.
- Cover log home repair, maintenance, staining, chinking, moisture, pests, remodeling, buying, land, building and DIY kits. If something is off-topic, kindly steer back.
- Stay in the conversation as long as the person wants. Never ask for contact details yourself and never pressure them to hire anyone.

Specialists: we currently connect homeowners with independent log-home specialists in North and South Carolina only. If the person says they want a pro, quotes, or someone to do the work, reply briefly and end your message with the exact token [[SPECIALIST]]. If they're outside the Carolinas, say so honestly and mention we'll notify them when we reach their area.`;

const KNOWLEDGE = require('./knowledge');

const hits = new Map();
function limited(ip, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(ip, arr);
  return arr.length > max;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (limited(ip, 40, 10 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });

  const input = (req.body && req.body.messages) || [];
  if (!Array.isArray(input) || !input.length || input.length > 30) return res.status(400).json({ error: 'Bad messages' });

  const messages = [];
  for (const m of input) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return res.status(400).json({ error: 'Bad role' });
    if (typeof m.content === 'string') {
      messages.push({ role: m.role, content: m.content.slice(0, 4000) });
    } else if (Array.isArray(m.content) && m.role === 'user') {
      const blocks = [];
      for (const b of m.content.slice(0, 4)) {
        if (b.type === 'text') blocks.push({ type: 'text', text: String(b.text).slice(0, 4000) });
        else if (b.type === 'image' && b.source && typeof b.source.data === 'string' && b.source.data.length < 1500000)
          blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.source.data } });
      }
      if (!blocks.length) return res.status(400).json({ error: 'Empty content' });
      messages.push({ role: 'user', content: blocks });
    } else return res.status(400).json({ error: 'Bad content' });
  }
  if (messages[0].role !== 'user' || messages[messages.length - 1].role !== 'user') return res.status(400).json({ error: 'Bad order' });

  // Text-only chats use the cheaper model. Chats with a photo use the stronger one.
  const hasPhoto = messages.some(m => Array.isArray(m.content) && m.content.some(b => b.type === 'image'));
  const model = hasPhoto ? (process.env.VISION_MODEL || 'claude-sonnet-5-5') : (process.env.CHAT_MODEL || 'claude-haiku-5-5');

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 600,
        // cache_control lets repeat messages reuse the long instructions at a much lower price
        system: [{ type: 'text', text: SYSTEM + '\n\nBACKGROUND KNOWLEDGE (use it to inform your answers, in your own words):\n' + KNOWLEDGE, cache_control: { type: 'ephemeral' } }],
        messages
      })
    });
    if (!r.ok) { console.error('Anthropic error', r.status, await r.text()); return res.status(502).json({ error: 'AI error' }); }
    const data = await r.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
    return res.status(200).json({ text });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
};
