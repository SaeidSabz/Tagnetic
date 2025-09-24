// content.js

let alive = true;            // flipped false on unload/navigation
let rescanTimer = null;      // throttle timer
let observer = null;         // MutationObserver instance

let isSelecting = false;
let lastHighlightAt = 0;
const HIGHLIGHT_COOLDOWN_MS = 1500;


// Swallow async rejections Chrome throws during reloads
window.addEventListener('unhandledrejection', (e) => {
  const msg = String(e?.reason || '');
  if (/Extension context invalidated/i.test(msg)) e.preventDefault();
}, { passive: true });

window.addEventListener('error', (e) => {
  const msg = String(e?.error || e?.message || '');
  if (/Extension context invalidated/i.test(msg)) {
    e.preventDefault?.();
    return false;
  }
}, { passive: true });

window.addEventListener('mousedown', () => { isSelecting = true; }, { passive: true });
window.addEventListener('mouseup',   () => { 
  isSelecting = false; 
  scheduleScan();         // run a scan after selection finishes
}, { passive: true });

document.addEventListener('selectionchange', () => {
  const sel = document.getSelection?.();
  // If user has an active selection, pause; if cleared, allow scans again
  isSelecting = !!(sel && !sel.isCollapsed);
}, { passive: true });


// Efficiently get visible text
function getPageText() {
  if (!alive || !document?.body) return '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      const s = getComputedStyle(p);
      if (s.visibility === 'hidden' || s.display === 'none') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let text = '';
  while (walker.nextNode()) text += ' ' + walker.currentNode.nodeValue;
  return text;
}

// Create / update floating label that can show multiple tags
function upsertFloatingLabel(tagNames) {
  if (!alive || !document?.documentElement) return;

  const ID = '__keyword_tagger_label__';
  let el = document.getElementById(ID);

  const hasTags = Array.isArray(tagNames) ? tagNames.length > 0 : !!tagNames;
  if (!hasTags) {
    if (el && el.remove) { try { el.remove(); } catch (_) {} }
    return;
  }

  if (!el) {
    // If DOM is detaching, bail early
    if (!document.documentElement || !document.documentElement.isConnected) return;
    try {
      el = document.createElement('div');
      el.id = ID;
      Object.assign(el.style, {
        position: 'fixed',
        left: '12px',
        bottom: '12px',
        zIndex: 2147483647,
        padding: '6px 8px',
        borderRadius: '10px',
        font: '12px/1.2 system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial',
        background: '#111',
        color: '#fff',
        boxShadow: '0 2px 8px rgba(0,0,0,.25)',
        opacity: '0.95',
        display: 'flex',
        gap: '6px',
        alignItems: 'center',
        flexWrap: 'wrap',
        maxWidth: '50vw'
      });
      document.documentElement.appendChild(el);
    } catch (_) { return; }
  }

  const tags = Array.isArray(tagNames) ? tagNames : [String(tagNames)];

  // Render “pills”
  try {
    if (!el.isConnected) return;
    el.replaceChildren(); // safer than innerHTML during teardown
    for (const t of tags) {
      if (!alive) return;
      const chip = document.createElement('span');
      chip.textContent = t;
      Object.assign(chip.style, {
        background: '#1e293b',
        color: '#e2e8f0',
        padding: '4px 8px',
        borderRadius: '9999px',
        border: '1px solid #334155',
        whiteSpace: 'nowrap'
      });
      if (!el.isConnected) return; // re-check before append
      el.appendChild(chip);
    }
  } catch (_) {
    
    return;
  }
}

function normalize(s) { return (s || '').toLowerCase(); }

function wordRegex(keyword) {
  const escaped = String(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
}

async function loadTags() {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get({ tags: [] }, (data) => resolve(data?.tags || []));
    } catch (_) {
      resolve([]); // context might be going away
    }
  });
}

// --- highlight helpers ---
const HIGHLIGHT_CLASS = '__kt_highlight__';

function clearHighlights(root = document.body) {
  if (!root || !root.querySelectorAll) return;
  for (const span of root.querySelectorAll(`span.${HIGHLIGHT_CLASS}`)) {
    const parent = span.parentNode;
    if (!parent) continue;
    // unwrap
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    parent.normalize(); // merge text nodes
  }
}

function highlightKeywords(keywords, root = document.body) {
  if (!root || !keywords?.length) return;

  // Build one big case-insensitive regex, escape each keyword
  const escaped = keywords
    .map(k => String(k).trim())
    .filter(Boolean)
    .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return;

  // boundary-ish: non-alphanum around term
  const rx = new RegExp(`(^|[^a-z0-9])(${escaped.join('|')})(?=[^a-z0-9]|$)`, 'ig');

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.parentElement) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      // skip our own UI and inside script/style/etc.
      if (p.closest(`#__keyword_tagger_label__`) || /^(script|style|noscript|textarea)$/i.test(p.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      const s = getComputedStyle(p);
      if (s.visibility === 'hidden' || s.display === 'none') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  for (const textNode of nodes) {
    const original = textNode.nodeValue;
    let replaced = false;

    const html = original.replace(rx, (m, pre, kw) => {
      replaced = true;
      // preserve the leading separator in group 1
      return `${pre}<span class="${HIGHLIGHT_CLASS}" style="background:yellow; color:inherit; padding:0 2px; border-radius:2px;">${kw}</span>`;
    });

    if (replaced) {
      const frag = document.createElement('span');
      frag.innerHTML = html;
      // replace the text node
      const parent = textNode.parentNode;
      if (!parent) continue;
      parent.replaceChild(frag, textNode);
      // unwrap container span to keep DOM flatter
      while (frag.firstChild) parent.insertBefore(frag.firstChild, frag);
      parent.removeChild(frag);
    }
  }
}

function scheduleScan() {
  if (!alive || isSelecting) return;
  if (rescanTimer) return;
  const now = Date.now();
  const delay = Math.max(300, HIGHLIGHT_COOLDOWN_MS - (now - lastHighlightAt));
  rescanTimer = setTimeout(async () => {
    rescanTimer = null;
    if (!alive || isSelecting) return;
    await scan();
    lastHighlightAt = Date.now();
  }, delay);
}


async function scan() {
  if (!alive || document.readyState === 'unloading') return;

  const tags = await loadTags();
  if (!alive) return;

  if (!tags.length) {
    upsertFloatingLabel([]);
    return;
  }

  const text = normalize(getPageText());

  // Highlight ALL configured keywords on the page
  const sel = document.getSelection?.();
  if (isSelecting || (sel && !sel.isCollapsed)) return; // don't touch DOM during selection


  const allKeywords = tags.flatMap(t => Array.isArray(t.keywords) ? t.keywords : []);
  clearHighlights();
  highlightKeywords(allKeywords);


  if (!alive) return;

  // Collect ALL matching tags (first keyword match per tag qualifies it)
  const matched = [];
  for (const tag of tags) {
    const kws = Array.isArray(tag.keywords) ? tag.keywords : [];
    for (const kw of kws) {
      if (!kw) continue;
      const rx = wordRegex(String(kw).trim());
      if (rx.test(text)) { matched.push(tag.name); break; }
    }
  }

  if (!alive) return;

  if (matched.length) {
    upsertFloatingLabel(matched);
  } else {
    upsertFloatingLabel([]);
  }
}

// Cleanup on unload/navigation to avoid acting after context invalidation
function cleanup() {
  alive = false;
  try { if (observer) observer.disconnect(); } catch (_) {}
  if (rescanTimer) { clearTimeout(rescanTimer); rescanTimer = null; }
  try { upsertFloatingLabel([]); } catch (_) {}
  clearHighlights();
}

window.addEventListener('beforeunload', cleanup, { once: true });
window.addEventListener('pagehide', cleanup, { once: true });

// Initial scan
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => { if (alive) scan(); }, { once: true });
} else {
  scan();
}

// Re-scan on significant DOM changes (throttled)
observer = new MutationObserver(() => {
  if (!alive || isSelecting) return;
    scheduleScan();

});

try {
  observer.observe(document.documentElement, { childList: true, subtree: true });
} catch (_) {
  
}
