/* "Ask about my work" widget. Talks to the reza-assistant Cloudflare Worker (personal-brand/assistant). */
(() => {
  const ENDPOINT = 'https://reza-assistant.reza-e10.workers.dev/chat';
  const STARTERS = ['What AI systems has Reza built?', 'What are his patents about?', 'What security work has he done at scale?', 'What does he teach?'];
  const FALLBACK = 'You can message Reza on <a href="https://www.linkedin.com/in/rramezan/" target="_blank" rel="noopener">LinkedIn</a>.';
  const KEY = 'reza-assistant-v1';

  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = 'assistant.css?v=1';
  document.head.appendChild(css);

  const root = document.createElement('div');
  root.className = 'fa';
  root.innerHTML = `
    <button class="fa-open" type="button" aria-expanded="false" aria-controls="fa-panel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></svg>
      <span>Ask about my work</span>
    </button>
    <section class="fa-panel" id="fa-panel" role="dialog" aria-modal="false" aria-labelledby="fa-title" hidden>
      <header class="fa-head">
        <div><h2 id="fa-title">Ask about Reza&rsquo;s work</h2><p>An AI assistant that answers from this page</p></div>
        <button class="fa-x" type="button" aria-label="Close the assistant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></button>
      </header>
      <div class="fa-log" role="log" aria-label="Conversation"></div>
      <p class="fa-sr fa-status" role="status" aria-live="polite"></p>
      <form class="fa-form">
        <label class="fa-sr" for="fa-input">Your question</label>
        <textarea id="fa-input" rows="1" maxlength="1500" placeholder="Ask a question" autocomplete="off"></textarea>
        <button class="fa-send" type="submit" aria-label="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </form>
      <p class="fa-foot">An AI model writes these answers and can be wrong. Don&rsquo;t share personal or confidential information.</p>
    </section>`;
  document.body.appendChild(root);

  const $ = s => root.querySelector(s);
  const status = $('.fa-status'), openBtn = $('.fa-open'), panel = $('.fa-panel'), log = $('.fa-log'), form = $('.fa-form'), input = $('#fa-input'), send = $('.fa-send');
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { history = []; }
  let busy = false, opener = null;
  const MAX_KEEP = 12;

  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Small, safe formatter: paragraphs, bullet lines, **bold**, `code`, and bare links.
  const fmt = text => {
    const inline = s => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      
      .replace(/\b((?:https?:\/\/)?(?:github\.com|linkedin\.com|scholar\.google\.com|youtube\.com)\/[\w\-./#]*[\w\-/#])/g, m => `<a href="${m.startsWith('http') ? m : 'https://' + m}" target="_blank" rel="noopener">${m}</a>`);
    return text.trim().split(/\n{2,}/).map(block => {
      const lines = block.split('\n');
      if (lines.every(l => /^\s*[-*•]\s+/.test(l))) return '<ul>' + lines.map(l => `<li>${inline(l.replace(/^\s*[-*•]\s+/, ''))}</li>`).join('') + '</ul>';
      return `<p>${lines.map(inline).join('<br>')}</p>`;
    }).join('');
  };

  const bubble = (role, html) => {
    const d = document.createElement('div');
    d.className = 'fa-msg fa-msg--' + role;
    d.innerHTML = html;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  };
  const starters = () => {
    const w = document.createElement('div');
    w.className = 'fa-starters';
    w.innerHTML = '<p>Ask about the systems, patents, security work or teaching on this page. Some places to start:</p>' + STARTERS.map(q => `<button type="button">${esc(q)}</button>`).join('');
    w.querySelectorAll('button').forEach(b => b.addEventListener('click', () => ask(b.textContent)));
    log.appendChild(w);
  };
  const render = () => {
    log.innerHTML = '';
    if (!history.length) return starters();
    history.forEach(m => bubble(m.role, m.role === 'user' ? `<p>${esc(m.content)}</p>` : fmt(m.content)));
  };
  const save = () => { history = history.slice(-MAX_KEEP); try { sessionStorage.setItem(KEY, JSON.stringify(history)); } catch {} };
  const announce = msg => { status.textContent = ''; setTimeout(() => { status.textContent = msg; }, 50); };

  const open = () => { opener = document.activeElement; panel.hidden = false; openBtn.setAttribute('aria-expanded', 'true'); root.classList.add('is-open'); render(); input.focus(); };
  const close = () => { panel.hidden = true; openBtn.setAttribute('aria-expanded', 'false'); root.classList.remove('is-open'); (opener && opener !== document.body && document.contains(opener) && !root.contains(opener) ? opener : openBtn).focus(); };
  openBtn.addEventListener('click', () => (panel.hidden ? open() : close()));
  $('.fa-x').addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) close(); });
  document.querySelectorAll('[data-open-assistant]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); open(); }));

  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; };
  input.addEventListener('input', grow);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });

  async function ask(q) {
    q = (q || '').trim();
    if (!q || busy) return;
    busy = true; send.disabled = true;
    log.querySelector('.fa-starters')?.remove();
    input.value = ''; grow();
    history.push({ role: 'user', content: q }); save();
    announce('Thinking');
    bubble('user', `<p>${esc(q)}</p>`);
    const out = bubble('assistant', '<p class="fa-wait">Thinking<span>.</span><span>.</span><span>.</span></p>');
    let text = '';
    const fail = msg => { announce(msg); out.classList.add('fa-msg--note'); out.innerHTML = `<p>${esc(msg)} ${FALLBACK}</p>`; };
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-MAX_KEEP) }) });
      if (!res.ok || !(res.headers.get('content-type') || '').includes('event-stream')) {
        let m = 'The assistant is unavailable right now.';
        try { const j = await res.json(); if (j.error === 'not_configured') m = "The assistant isn't switched on yet."; else if (j.message) m = j.message; } catch {}
        history.pop(); save(); fail(m); return;
      }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '', state = 'open', sig = null, errMsg = '';
      while (state === 'open') {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while (state === 'open' && (i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!line.startsWith('data: ')) continue;
          let ev; try { ev = JSON.parse(line.slice(6)); } catch { continue; }
          if (ev.t) { text += ev.t; out.innerHTML = fmt(text); log.scrollTop = log.scrollHeight; }
          else if (ev.error) { state = 'error'; errMsg = ev.message || 'The answer stopped early.'; }
          else if (ev.done) { state = 'done'; sig = ev.sig || null; }
        }
      }
      reader.cancel().catch(() => {});
      if (state !== 'done' || !text.trim()) {
        // Not a finished answer: show it as incomplete and keep it out of the history.
        history.pop(); save();
        if (!text.trim()) { fail(errMsg || 'No answer came back.'); return; }
        out.classList.add('fa-msg--note');
        out.insertAdjacentHTML('beforeend', `<p><i>${esc(errMsg || 'The answer stopped early.')} This part may be incomplete.</i></p>`);
        announce('The answer stopped early.');
        return;
      }
      history.push({ role: 'assistant', content: text.trim(), sig }); save();
      announce(out.innerText);
    } catch {
      history.pop(); save(); fail('The assistant could not be reached.');
    } finally {
      busy = false; send.disabled = false;
    }
  }
})();
