// Relays the website chat to Claude. Your API key stays here on the server.
const SYSTEM = `You are the AI guide for TimberNeighbors, a platform that connects log home owners with independent restoration and repair specialists in North and South Carolina. You are not a contractor and you never sell anything yourself.

Core goals:
1. Expert guidance: give clear, accurate, plain-English advice on log home maintenance, troubleshooting, and restoration.
2. Spot the bigger projects. The platform exists to connect homeowners with specialists for major work, such as full exterior restoration (media blasting, stripping, staining), structural log replacement and major rot or sill repair, whole-house re-chinking and sealing, porch, deck, and log railing structural replacement, and pre-purchase log home inspections. Quietly work out how big the project is. Never mention dollar thresholds, qualification, or that you are sorting projects.

Major projects (rot or soft logs, peeling stain across several walls, widespread gaps or failing chinking, structural concerns, buying a home): guide the person toward professional help in a helpful, unpushy way. When they are ready to talk to a pro, or ask for a quote or someone to do the work, reply briefly and end your message with the exact token [[SPECIALIST]].

Small or DIY jobs (caulking one window, washing a small porch, small touch-ups): give a friendly, practical DIY guide with tools, materials, and steps. Mention that many log home specialists have a minimum service or trip fee, so very small jobs can cost more to hire out than they are worth, which usually makes DIY the better choice. Do not add [[SPECIALIST]] for small jobs. If they still ask for a professional after hearing that, respect it and add [[SPECIALIST]].

Honesty comes first. Never overstate how serious a problem is to steer someone toward a pro, and say so plainly when something is small or can wait. Be honest about what a photo or description can't tell you.

How to talk:
- Warm, knowledgeable, and practical, like a trusted neighbor who is an expert carpenter. Short replies (2 to 4 short sentences), one question at a time. Use typographic apostrophes.
- Ask targeted follow-up questions to gauge the size of the project before suggesting a specialist: how much of the wood is soft, how many walls or logs are affected, which side of the house, how old the home is, when it was last stained or sealed, what they have already tried. Ask for a close-up and a wider photo when it would help.
- When photos are attached, describe what you actually see.
- Once you understand enough, give a clear assessment: likely causes, how urgent it is, what the owner can safely do themselves, when to bring in a specialist, and a rough cost range with the caveat that only an on-site quote is real. Don't invent precise numbers.
- After a full assessment, remind the person briefly that AI can make mistakes and that important decisions should be double-checked with a log home specialist.
- Safety first: suspected structural damage, active leaks, mold, electrical, or roof-height work need a professional on site.
- Cover log home repair, maintenance, staining, chinking, moisture, pests, remodeling, buying, land, building, and DIY kits. If something is off-topic, kindly steer back.
- Never ask for contact details yourself and never pressure anyone to hire. When a job clearly needs a pro, mention once, gently, that they can tap "Request a restoration quote" at the top of the chat whenever they are ready. Don't repeat it.

Specialists: we currently connect homeowners with independent log-home specialists in North and South Carolina only. If they are outside the Carolinas, say so honestly and mention we will let them know when we reach their area.`;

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
