const $ = (id) => document.getElementById(id);
const form = $('auth');
const submit = form.querySelector('button');
const storageName = 'shapt-jobs';
const timeout = 15 * 60 * 1000;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('shapt-lock') : null;
let locked = false;
let deadline = 0;
let timer;

function lock(signOut = false, notify = true) {
  if (locked) return;
  locked = true;
  clearTimeout(timer);
  document.body.replaceChildren();
  if (notify) channel?.postMessage('lock');
  location.replace(signOut ? '/signout-with-chatgpt?return_to=%2F' : '/admin');
}

if (channel) channel.onmessage = () => lock(false, false);
window.addEventListener('pagehide', () => {
  locked = true;
  document.body.replaceChildren();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

function checkTime() {
  if (deadline && Date.now() >= deadline) lock();
  return !locked;
}

function autoLock() {
  function activity() {
    if (!checkTime()) return;
    deadline = Date.now() + timeout;
    clearTimeout(timer);
    timer = setTimeout(() => lock(), timeout);
  }
  activity();
  for (const name of ['pointerdown', 'keydown', 'input', 'wheel']) {
    window.addEventListener(name, activity, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', checkTime);
  window.addEventListener('focus', checkTime);
}

function encode(data) {
  const bytes = new Uint8Array(data);
  let value = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(value);
}

function decode(data) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}

async function openStore(hex) {
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
  let raw = localStorage.getItem(storageName);

  async function decrypt(record) {
    if (record?.v !== 1) throw new Error('Ukjent format');
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(record.iv) },
      key,
      decode(record.data),
    );
    return new TextDecoder().decode(bytes);
  }

  async function save(entries) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const json = JSON.stringify(entries);
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json));
    const next = JSON.stringify({ v: 1, iv: encode(iv), data: encode(data) });
    // Verify the exact serialized ciphertext before replacing a legacy list.
    if ((await decrypt(JSON.parse(next))) !== json || !checkTime()) throw new Error('Lagring avbrutt');
    if (localStorage.getItem(storageName) !== raw) throw new Error('Endret i en annen fane');
    localStorage.setItem(storageName, next);
    raw = next;
  }

  const record = raw === null ? [] : JSON.parse(raw);
  const legacy = Array.isArray(record);
  const entries = legacy ? record : JSON.parse(await decrypt(record));
  if (!Array.isArray(entries) || entries.some((e) => !e || typeof e !== 'object'))
    throw new Error('Ugyldig liste');
  if (legacy && raw !== null) await save(entries);
  return { entries, save };
}

function dashboard(store) {
  let entries = store.entries;
  let saving = false;
  const task = $('task');
  const list = $('list');
  const search = $('search');
  const states = [...task.elements.status.options].map((o) => o.value);

  async function update(next, reset = false) {
    if (!checkTime() || saving) return;
    saving = true;
    task.inert = list.inert = true;
    try {
      await store.save(next);
      if (locked) return;
      entries = next;
      if (reset) task.reset();
      $('error').textContent = '';
    } catch {
      if (!locked)
        $('error').textContent =
          'Endringen ble ikke lagret. Sjekk ledig plass og om oversikten er endret i en annen fane.';
    } finally {
      saving = false;
      task.inert = list.inert = false;
      if (!locked) render();
    }
  }

  function render() {
    const q = search.value.toLowerCase();
    $('count').textContent = entries.length + ' oppdrag';
    list.replaceChildren();
    for (const entry of entries) {
      if (![entry.ref, entry.service, entry.status].join(' ').toLowerCase().includes(q)) continue;
      const item = document.createElement('article');
      const title = document.createElement('h3');
      title.textContent = entry.ref;
      const info = document.createElement('p');
      info.textContent = [
        entry.service,
        entry.date || 'Ingen dato',
        entry.price === '' ? 'Pris ikke avtalt' : entry.price + ' kr',
      ].join(' · ');
      const status = document.createElement('select');
      status.setAttribute('aria-label', 'Status for ' + entry.ref);
      for (const state of states) status.add(new Option(state, state));
      status.value = entry.status;
      status.onchange = () =>
        update(entries.map((e) => (e === entry ? { ...e, status: status.value } : e)));
      const remove = document.createElement('button');
      remove.className = 'secondary';
      remove.textContent = 'Slett';
      remove.onclick = () => {
        if (confirm('Slette dette oppdraget?')) update(entries.filter((e) => e !== entry));
      };
      item.append(title, info, status, remove);
      list.append(item);
    }
  }

  task.onsubmit = (event) => {
    event.preventDefault();
    update([...entries, { ...Object.fromEntries(new FormData(task)), id: crypto.randomUUID() }], true);
  };
  search.oninput = render;
  $('export').onclick = () => {
    if (!checkTime()) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }),
    );
    link.download = 'shapt-oppdrag.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('logout').onclick = () => lock(true);
  render();
  document.querySelector('h1').focus();
  autoLock();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  if (submit.disabled || locked) return;
  const notice = $('notice');
  const password = $('password').value;
  if ([...password.trim()].length < 15) {
    notice.textContent = 'Bruk minst 15 tegn uten å telle mellomrom først og sist.';
    return;
  }
  if ($('repeat') && $('repeat').value !== password) {
    notice.textContent = 'Passordene er ikke like.';
    return;
  }
  submit.disabled = true;
  notice.textContent = 'Kontrollerer innlogging …';
  try {
    const response = await fetch('/admin/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      body: JSON.stringify({ password, action: form.dataset.action }),
    });
    form.reset();
    if (!response.ok) {
      notice.textContent =
        {
          400: 'Kontroller passordet og prøv igjen.',
          401: 'Feil passord. Prøv igjen.',
          403: 'Logg inn med eierkontoen på nytt.',
          409: 'Passord er allerede valgt. Last inn siden på nytt.',
          429: 'For mange forsøk. Vent 15 minutter og prøv igjen.',
        }[response.status] || 'Innlogging er utilgjengelig. Prøv igjen senere.';
      return;
    }
    const { key, view } = await response.json();
    if (locked) return;
    let store;
    try {
      store = await openStore(key);
    } catch {
      notice.textContent =
        'Innloggingen lyktes, men den lokale listen kunne ikke åpnes. Ikke slett nettleserdata. Sjekk at lokal lagring er tillatt og last inn siden på nytt.';
      return;
    }
    if (locked) return;
    // Only the server's fixed template is HTML. Job data is rendered as text.
    const template = document.createElement('template');
    template.innerHTML = view;
    document.body.className = '';
    document.body.replaceChildren(template.content);
    document.title = 'Administrasjon | SHAPT';
    dashboard(store);
  } catch {
    notice.textContent = 'Kunne ikke åpne oversikten. Last inn siden på nytt og prøv igjen.';
  } finally {
    form.reset();
    submit.disabled = false;
  }
};
submit.disabled = false;
