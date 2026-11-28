// Receives a homeowner (or specialist) signup, writes an AI summary, and emails it to you with the photos attached.
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hits = new Map();
function limited(ip, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(ip, arr);
  return arr.length > max;
}

async function summarize(transcript) {
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
        max_tokens: 400,
        system: 'You write quick lead summaries for log-home contractors. Use only facts stated in the conversation; write "Not mentioned" for anything missing. Plain text, exactly these lines, each under 160 characters:\nProblem:\nHome:\nThey want:\nUrgency:\nSuggested specialist type:\nNotes:',
        messages: [{ role: 'user', content: 'Conversation:\n\n' + transcript }]
      })
    });
    if (!r.ok) return '(Summary unavailable)';
    const d = await r.json();
    return (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  } catch (e) { return '(Summary unavailable)'; }
}

async function sendEmail({ subject, html, replyTo, attachments }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.RESEND_API_KEY },
    body: JSON.stringify({
      from: process.env.FROM_EMAIL || 'TimberNeighbors <onboarding@resend.dev>',
      to: [process.env.LEAD_TO_EMAIL], subject, html, reply_to: replyTo, attachments
    })
  });
  if (!r.ok) throw new Error('Email failed: ' + r.status + ' ' + (await r.text()));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (limited(ip, 8, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
  const b = req.body || {};
  const ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.email || ''));
  let leadLog = null;
  try {
    if (b.form_type === 'specialist') {
      if (b.hp) return res.status(200).json({ ok: true });
      if (!ok || !b.business || !b.area) return res.status(400).json({ error: 'Missing fields' });
      const row = (k, v) => '<br><b>' + k + ':</b> ' + esc(String(v || 'Not given').slice(0, 500));
      const services = Array.isArray(b.services) ? b.services.slice(0, 10).join(', ') : '';
      await sendEmail({
        subject: 'New partner application: ' + String(b.business).slice(0, 80),
        replyTo: b.email,
        html: '<h2>New partner application</h2><p><b>Business:</b> ' + esc(String(b.business).slice(0, 200)) + row('Contact', b.name) + row('Email', b.email) + row('Phone', b.phone) + row('Service area', b.area) + row('Services', services) + row('Years on log homes', b.years) + row('Licensed where required', b.licensed ? 'Yes' : 'Not confirmed') + row('Liability insurance', b.insured ? 'Yes' : 'Not confirmed') + row('Website or social', b.website) + '</p>'
      });
      return res.status(200).json({ ok: true });
    }

    if (!ok || !b.name || !b.zip) return res.status(400).json({ error: 'Missing fields' });
    const convo = (Array.isArray(b.conversation) ? b.conversation : []).slice(-40)
      .filter(m => m && typeof m.content === 'string')
      .map(m => ({ who: m.role === 'user' ? 'Homeowner' : 'AI', text: m.content.slice(0, 4000) }));
    const transcript = convo.map(m => m.who + ': ' + m.text).join('\n\n');
    const photos = (Array.isArray(b.photos) ? b.photos : []).filter(p => typeof p === 'string' && p.length < 1500000).slice(0, 5);
    const summary = await summarize(transcript);
    const z3 = parseInt(String(b.zip).replace(/\D/g, '').slice(0, 3), 10);
    const area = z3 >= 270 && z3 <= 289 ? 'NC' : z3 >= 290 && z3 <= 299 ? 'SC' : 'Outside NC/SC';
    const attr = {};
    ['gclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'landing', 'referrer'].forEach(k => {
      if (b.attribution && typeof b.attribution[k] === 'string') attr[k] = b.attribution[k].slice(0, 200);
    });
    leadLog = { name: b.name, email: b.email, phone: b.phone, zip: b.zip, area, summary, attr };

    const html =
      '<h2>New homeowner lead</h2>' +
      '<p><b>Service area:</b> ' + esc(area) + (area === 'Outside NC/SC' ? ' (waitlist, no specialists yet)' : ' (in area)') + '</p><p><b>Name:</b> ' + esc(b.name) + '<br><b>Email:</b> ' + esc(b.email) + '<br><b>Phone:</b> ' + esc(b.phone || 'Not given') + '<br><b>ZIP:</b> ' + esc(b.zip) + '</p>' +
      '<h3>Summary</h3><pre style="font:15px/1.5 sans-serif;white-space:pre-wrap">' + esc(summary) + '</pre>' +
      '<p><b>Photos attached:</b> ' + photos.length + '</p>' +
      '<p><b>Came from:</b> ' + esc(Object.keys(attr).length ? Object.entries(attr).map(([k, v]) => k + '=' + v).join(', ') : 'Direct or unknown') + '</p>' +
      '<h3>Full conversation</h3>' + convo.map(m => '<p><b>' + m.who + ':</b> ' + esc(m.text).replace(/\n/g, '<br>') + '</p>').join('');

    await sendEmail({
      subject: 'New log home lead [' + area + ']: ' + String(b.name).slice(0, 60) + ' (' + String(b.zip).slice(0, 10) + ')',
      replyTo: b.email, html,
      attachments: photos.map((p, i) => ({ filename: 'photo-' + (i + 1) + '.jpg', content: p }))
    });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    if (leadLog) console.error('LEAD NOT EMAILED, save this by hand:', JSON.stringify(leadLog));
    return res.status(500).json({ error: 'Server error' });
  }
};
