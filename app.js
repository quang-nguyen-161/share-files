(() =>
{
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const state = {
    cfg: null,
    path: '',
    entries: [],
    sort: { key: 'name', dir: 1 },
    meta: {}, // name -> { date, message, sha } of the last commit
    filter: '',
    selected: new Set(),
    loadToken: 0,
  };

  // Visitors of a public repository can look but not change anything.
  const canWrite = () => !(state.cfg && state.cfg.guest);

  // ------------------------------------------------------------ small helpers

  // Build a DOM element. Text is always inserted as text, never as HTML.
  function h(tag, props, ...kids)
  {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {}))
    {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'svg') el.innerHTML = v; // static icon markup only
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat())
    {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    download: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
    history: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/>'),
    rename: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>'),
    folder: svg('<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z"/>'),
    file: svg('<path d="M6.5 3h7L19 8.5v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z"/><path d="M13.5 3v5.5H19"/>'),
  };

  // True when no local server answers: the page then talks to GitHub by itself.
  let staticMode = false;

  async function api(method, url, body)
  {
    if (staticMode)
    {
      try
      {
        return await window.StaticBackend.handle(method, url, body);
      }
      catch (err)
      {
        if (!err.data) err.data = {};
        if (err.data.setup) showSetup({ step: 'token' });
        throw err;
      }
    }
    const opts = { method, headers: { 'X-Requested-With': 'file-ui' } };
    if (body !== undefined)
    {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try
    {
      res = await fetch(url, opts);
    }
    catch
    {
      throw new Error('Cannot reach the local server. Is it still running?');
    }
    let data = null;
    try { data = await res.json(); } catch { /* empty answer */ }
    if (!res.ok)
    {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data || {};
      if (err.data.setup) showSetup({ step: 'token' });
      throw err;
    }
    return data;
  }

  function toast(message, isError)
  {
    const el = h('div', { class: 'toast' + (isError ? ' err' : '') }, message);
    $('#toasts').append(el);
    setTimeout(() => el.remove(), isError ? 7000 : 3500);
  }

  const fail = (err) => toast(err.message || String(err), true);

  function fmtSize(n)
  {
    if (n === null || n === undefined) return '';
    if (n < 1024) return n + ' B';
    const units = ['KB', 'MB', 'GB'];
    let v = n;
    let i = -1;
    do { v /= 1024; i++; } while (v >= 1024 && i < units.length - 1);
    return (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + ' ' + units[i];
  }

  function fmtDate(iso)
  {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  // "3 days ago" style text for a commit date.
  function fmtAgo(iso)
  {
    if (!iso) return '';
    const sec = (new Date(iso).getTime() - Date.now()) / 1000;
    const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year']];
    let v = sec;
    for (const [size, unit] of steps)
    {
      if (Math.abs(v) < size) return RELATIVE.format(Math.round(v), unit);
      v /= size;
    }
    return '';
  }

  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
  const joinPath = (dir, name) => (dir ? dir + '/' + name : name);

  // Bytes of a file, from the local server or straight from GitHub.
  function fetchFile(p, ref)
  {
    return staticMode ? window.StaticBackend.fetchFile(p, ref) : fetch(fileUrl(p, { ref, download: true }));
  }

  async function fetchError(res)
  {
    let data = null;
    try { data = await res.json(); } catch { /* not JSON */ }
    return new Error((data && (data.error || data.message)) || `Could not load the file (${res.status})`);
  }

  const INLINE_MIME = {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
    m4v: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
    aac: 'audio/aac', opus: 'audio/ogg',
  };

  // Static hosting has no "/files/..." address, so links carry a marker instead
  // and this handler downloads (or opens) the file when one is clicked.
  const FILE_LINK = '#!file/';

  async function followFileLink(href)
  {
    const [rawPath, query] = href.slice(FILE_LINK.length).split('?');
    const q = new URLSearchParams(query || '');
    const p = rawPath.split('/').map(decodeURIComponent).join('/');
    const name = p.split('/').pop();
    try
    {
      toast('Getting ' + name + '…');
      const res = await fetchFile(p, q.get('ref'));
      if (!res.ok) throw await fetchError(res);
      const data = await res.blob();
      // Only known-safe types are shown in the browser; everything else is saved to disk.
      const type = q.has('dl') ? null : INLINE_MIME[extOf(name)];
      const url = URL.createObjectURL(type ? new Blob([data], { type }) : data);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (type && window.open(url, '_blank')) return;
      const a = h('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
    }
    catch (err) { fail(err); }
  }

  document.addEventListener('click', (ev) =>
  {
    if (ev.defaultPrevented || !(ev.target instanceof Element)) return;
    const link = ev.target.closest('a');
    const href = link && link.getAttribute('href');
    if (!href || !href.startsWith(FILE_LINK)) return;
    ev.preventDefault();
    followFileLink(href);
  });

  function fileUrl(p, opts = {})
  {
    const q = new URLSearchParams();
    if (opts.ref) q.set('ref', opts.ref);
    if (opts.download) q.set('dl', '1');
    const qs = q.toString();
    return (staticMode ? FILE_LINK : '/files/') + encPath(p) + (qs ? '?' + qs : '');
  }

  // Types the browser can show inside the preview overlay.
  const PREVIEW = {
    image: new Set('png jpg jpeg gif webp avif bmp ico'.split(' ')),
    video: new Set('mp4 webm mov m4v'.split(' ')),
    audio: new Set('mp3 wav ogg m4a flac aac opus'.split(' ')),
  };

  function extOf(name)
  {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(i + 1).toLowerCase() : '';
  }

  // ------------------------------------------------------------ dialogs

  // Returns a promise: { ok, value }.
  function ask({ title, message, input, okText = 'OK', danger = false })
  {
    return new Promise((resolve) =>
    {
      const dlg = $('#dlg');
      let field = null;
      if (input !== undefined)
      {
        field = h('input', { type: 'text', value: input, maxlength: '255', spellcheck: 'false', 'aria-label': title });
      }
      const form = h('form', { method: 'dialog' },
        h('h2', null, title),
        message && h('p', null, message),
        field,
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => dlg.close('cancel') }, 'Cancel'),
          h('button', { class: 'btn primary' + (danger ? ' danger' : ''), type: 'submit', value: 'ok' }, okText)));
      dlg.replaceChildren(form);
      dlg.onclose = () => resolve({ ok: dlg.returnValue === 'ok', value: field ? field.value.trim() : undefined });
      dlg.returnValue = '';
      dlg.showModal();
      if (field)
      {
        field.focus();
        const dot = input.lastIndexOf('.');
        field.setSelectionRange(0, dot > 0 ? dot : input.length);
      }
    });
  }

  function validName(name)
  {
    if (!name) return 'Enter a name.';
    if (name === '.' || name === '..' || /[\\/]/.test(name)) return 'Names cannot contain "/" or "\\".';
    return null;
  }

  // ------------------------------------------------------------ setup screen

  function showSetup(st)
  {
    $('#app').hidden = true;
    $('#setup').hidden = false;
    $('#setupError').hidden = true;
    $('#stepToken').hidden = st.step !== 'token';
    $('#stepRepo').hidden = st.step !== 'repo';
    // Visitors who opened the sign-in screen can go back to browsing.
    $('#setupCancel').hidden = !(st.step === 'token' && state.cfg && state.cfg.guest);
    if (st.step === 'token')
    {
      $('#tokenInput').value = '';
      $('#tokenInput').focus();
    }
    else
    {
      $('#setupLogin').textContent = st.login || '';
      loadRepoChoices();
    }
  }

  function setupError(err)
  {
    const el = $('#setupError');
    el.textContent = err.message;
    el.hidden = false;
  }

  async function loadRepoChoices()
  {
    const sel = $('#repoSelect');
    sel.replaceChildren(h('option', { value: '' }, 'Loading…'));
    try
    {
      const { repos } = await api('GET', '/api/setup/repos');
      sel.replaceChildren(...(repos.length
        ? repos.map((r) => h('option', { value: r.fullName }, r.fullName + (r.private ? ' (private)' : ' (public)')))
        : [h('option', { value: '' }, 'No repositories found')]));
    }
    catch (err)
    {
      setupError(err);
    }
  }

  function wireSetup()
  {
    $('#tokenForm').addEventListener('submit', async (ev) =>
    {
      ev.preventDefault();
      $('#setupError').hidden = true;
      try
      {
        start(await api('POST', '/api/setup/token', { token: $('#tokenInput').value }));
      }
      catch (err)
      {
        setupError(err);
      }
    });

    const modeChanged = () =>
    {
      const mode = new FormData($('#repoForm')).get('mode');
      $('#createFields').hidden = mode !== 'create';
      $('#existingFields').hidden = mode !== 'existing';
    };
    $('#repoForm').addEventListener('change', modeChanged);

    $('#repoForm').addEventListener('submit', async (ev) =>
    {
      ev.preventDefault();
      $('#setupError').hidden = true;
      const mode = new FormData($('#repoForm')).get('mode');
      const body = mode === 'create'
        ? { mode, name: $('#repoName').value, private: $('#repoPrivate').checked }
        : { mode, fullName: $('#repoSelect').value };
      try
      {
        start(await api('POST', '/api/setup/repo', body));
      }
      catch (err)
      {
        setupError(err);
      }
    });

    $('#setupCancel').addEventListener('click', async () =>
    {
      try { start(await api('GET', '/api/state')); }
      catch (err) { setupError(err); }
    });

    $('#setupBack').addEventListener('click', async () =>
    {
      try { start(await api('POST', '/api/disconnect')); }
      catch (err) { setupError(err); }
    });
  }

  // ------------------------------------------------------------ navigation + listing

  function pathFromHash()
  {
    const raw = location.hash.replace(/^#\/?/, '');
    try { return raw.split('/').filter(Boolean).map(decodeURIComponent).join('/'); }
    catch { return ''; }
  }

  const hashFor = (p) => '#/' + encPath(p);

  function go(p)
  {
    if (hashFor(p) === location.hash || (!p && !location.hash)) load(p);
    else location.hash = hashFor(p);
  }

  async function load(p)
  {
    const token = ++state.loadToken;
    $('#status').textContent = 'Loading…';
    try
    {
      const data = await api('GET', '/api/list?path=' + encodeURIComponent(p));
      if (token !== state.loadToken) return;
      if (data.path !== state.path) state.meta = {};
      trackNav(data.path);
      state.path = data.path;
      state.entries = data.entries;
      state.selected.clear();
      render();
      loadMeta(token);
    }
    catch (err)
    {
      if (token !== state.loadToken) return;
      $('#status').textContent = '';
      if (err.status === 404 && p)
      {
        // The folder vanished (git drops folders that become empty): go up.
        go(p.split('/').slice(0, -1).join('/'));
        return;
      }
      fail(err);
    }
  }

  // Commit dates arrive after the list, so the folder shows up without waiting for them.
  async function loadMeta(token)
  {
    if (!state.entries.length) return;
    try
    {
      const data = await api('POST', '/api/meta', { path: state.path, names: state.entries.map((e) => e.name) });
      if (token !== state.loadToken) return;
      state.meta = data.meta;
      render();
    }
    catch (err)
    {
      if (token === state.loadToken) fail(err);
    }
  }

  const refresh = () => load(state.path);

  function visibleEntries()
  {
    const f = state.filter.toLowerCase();
    const list = state.entries.filter((e) => !f || e.name.toLowerCase().includes(f));
    const { key, dir } = state.sort;
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const time = (e) => (state.meta[e.name] ? Date.parse(state.meta[e.name].date) : 0);
    list.sort((a, b) =>
    {
      // "Recent commit" mixes folders and files; every other order lists folders first.
      if (key !== 'commit' && a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      let d = 0;
      if (key === 'size') d = (a.size || 0) - (b.size || 0);
      else if (key === 'date' || key === 'commit') d = time(a) - time(b);
      else if (key === 'type') d = extOf(a.name).localeCompare(extOf(b.name));
      return d ? d * dir : byName(a, b) * (key === 'name' ? dir : 1);
    });
    return list;
  }

  function renderCrumbs()
  {
    const parts = state.path ? state.path.split('/') : [];
    const nodes = [];
    const root = state.cfg.repo;
    nodes.push(parts.length ? h('a', { href: hashFor('') }, root) : h('span', { class: 'here' }, root));
    parts.forEach((part, i) =>
    {
      nodes.push(h('span', { class: 'sep' }, '/'));
      const full = parts.slice(0, i + 1).join('/');
      nodes.push(i === parts.length - 1 ? h('span', { class: 'here' }, part) : h('a', { href: hashFor(full) }, part));
    });
    $('#crumbs').replaceChildren(...nodes);
  }

  function renderRow(e)
  {
    const full = joinPath(state.path, e.name);
    const isDir = e.type === 'dir';
    const ext = extOf(e.name);
    const meta = state.meta[e.name];

    const check = h('input', { type: 'checkbox', 'aria-label': 'Select ' + e.name, checked: state.selected.has(full) });
    check.addEventListener('change', () =>
    {
      if (check.checked) state.selected.add(full); else state.selected.delete(full);
      renderSelection();
    });

    const link = isDir
      ? h('a', { href: hashFor(full) }, e.name)
      : h('a', { href: fileUrl(full), target: '_blank', rel: 'noopener' }, e.name);
    if (!isDir && ext !== 'pdf')
    {
      const media = Object.keys(PREVIEW).find((k) => PREVIEW[k].has(ext));
      link.addEventListener('click', (ev) =>
      {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        ev.preventDefault();
        if (media) openViewer(media, full);
        else openCode(full, null, e.size);
      });
    }

    const actions = [
      h('button', { class: 'icon', type: 'button', title: 'Version history', 'aria-label': 'Version history of ' + e.name, svg: ICON.history, onclick: () => showHistory(full) }),
      !isDir && h('a', { class: 'icon', href: fileUrl(full, { download: true }), title: 'Download', 'aria-label': 'Download ' + e.name, svg: ICON.download }),
      canWrite() && h('button', { class: 'icon', type: 'button', title: 'Rename', 'aria-label': 'Rename ' + e.name, svg: ICON.rename, onclick: () => renameEntry(e) }),
      canWrite() && h('button', { class: 'icon danger', type: 'button', title: 'Delete', 'aria-label': 'Delete ' + e.name, svg: ICON.trash, onclick: () => deletePaths([full]) }),
    ];

    return h('tr', null,
      h('td', { class: 'c-check' }, check),
      h('td', { class: 'c-name' }, h('div', { class: 'name' },
        h('span', { class: 'ico', svg: window.FileIcons.svgFor(e.name, isDir) }), link)),
      h('td', { class: 'c-msg', title: meta ? meta.message : null }, meta ? meta.message : ''),
      h('td', { class: 'c-date', title: meta ? fmtDate(meta.date) : null }, meta ? fmtAgo(meta.date) : ''),
      h('td', { class: 'c-size' }, fmtSize(e.size)),
      h('td', { class: 'c-act' }, actions));
  }

  function renderSelection()
  {
    const n = state.selected.size;
    const btn = $('#deleteSelBtn');
    btn.hidden = n === 0;
    btn.textContent = `Delete ${n}`;
    const shown = visibleEntries();
    $('#checkAll').checked = shown.length > 0 && shown.every((e) => state.selected.has(joinPath(state.path, e.name)));
  }

  function render()
  {
    renderCrumbs();
    const list = visibleEntries();
    $('#rows').replaceChildren(...list.map(renderRow));
    const empty = $('#empty');
    empty.hidden = list.length > 0;
    empty.textContent = state.entries.length
      ? 'Nothing matches the filter.'
      : 'Empty. Drop files anywhere to upload.';
    document.querySelectorAll('.sort').forEach((b) =>
    {
      if (b.dataset.sort === state.sort.key) b.dataset.dir = String(state.sort.dir);
      else delete b.dataset.dir;
    });
    $('#sortSel').value = state.sort.key;
    const down = state.sort.dir < 0;
    const dirBtn = $('#sortDir');
    dirBtn.textContent = down ? '\u2193' : '\u2191';
    const dirLabel = down ? 'Descending. Click for ascending' : 'Ascending. Click for descending';
    dirBtn.title = dirLabel;
    dirBtn.setAttribute('aria-label', dirLabel);
    const files = state.entries.filter((e) => e.type === 'file');
    const total = files.reduce((sum, e) => sum + (e.size || 0), 0);
    $('#status').textContent = `${state.entries.length} item${state.entries.length === 1 ? '' : 's'}` +
      (files.length ? ` · ${fmtSize(total)}` : '');
    renderSelection();
  }

  // ------------------------------------------------------------ file actions

  async function makeFolder()
  {
    const r = await ask({ title: 'New folder', input: '', okText: 'Create' });
    if (!r.ok) return;
    const bad = validName(r.value);
    if (bad) return toast(bad, true);
    try
    {
      await api('POST', '/api/mkdir', { path: joinPath(state.path, r.value) });
      refresh();
    }
    catch (err) { fail(err); }
  }

  async function renameEntry(e)
  {
    const r = await ask({ title: 'Rename', input: e.name, okText: 'Rename' });
    if (!r.ok || r.value === e.name) return;
    const bad = validName(r.value);
    if (bad) return toast(bad, true);
    try
    {
      await api('POST', '/api/rename', { from: joinPath(state.path, e.name), to: joinPath(state.path, r.value) });
      refresh();
    }
    catch (err) { fail(err); }
  }

  async function deletePaths(paths)
  {
    const label = paths.length === 1 ? `"${paths[0].split('/').pop()}"` : `${paths.length} items`;
    const r = await ask({
      title: 'Delete ' + label + '?',
      message: 'It is removed from the current files. Earlier versions stay in the history, so you can restore it from Activity.',
      okText: 'Delete',
      danger: true,
    });
    if (!r.ok) return;
    try
    {
      await api('POST', '/api/delete', { paths });
      toast('Deleted ' + label);
      refresh();
    }
    catch (err) { fail(err); }
  }

  // ------------------------------------------------------------ preview

  let viewerBlobUrl = null;

  async function openViewer(kind, p)
  {
    let src = fileUrl(p);
    if (staticMode)
    {
      // No server address to point at: load the file first, then show it from memory.
      $('#viewerBody').replaceChildren(h('p', { class: 'viewer-msg' }, 'Loading…'));
      $('#viewer').hidden = false;
      try
      {
        const res = await fetchFile(p);
        if (!res.ok) throw await fetchError(res);
        const data = await res.blob();
        if ($('#viewer').hidden) return; // closed while loading
        viewerBlobUrl = URL.createObjectURL(new Blob([data], { type: INLINE_MIME[extOf(p)] || '' }));
        src = viewerBlobUrl;
      }
      catch (err)
      {
        closeViewer();
        fail(err);
        return;
      }
    }
    let node;
    if (kind === 'image') node = h('img', { src, alt: p.split('/').pop() });
    else if (kind === 'video') node = h('video', { src, controls: true, autoplay: true });
    else node = h('audio', { src, controls: true, autoplay: true });
    $('#viewerBody').replaceChildren(node);
    $('#viewer').hidden = false;
    $('#viewerClose').focus();
  }

  function closeViewer()
  {
    $('#viewerBody').replaceChildren();
    $('#viewer').hidden = true;
    if (viewerBlobUrl) URL.revokeObjectURL(viewerBlobUrl);
    viewerBlobUrl = null;
  }

  // ------------------------------------------------------------ code viewer

  const MAX_VIEW_BYTES = 2 * 1024 * 1024;      // larger files are offered as a download
  const MAX_HIGHLIGHT_BYTES = 400 * 1024;      // larger files are shown without colours

  async function copyText(text)
  {
    try
    {
      await navigator.clipboard.writeText(text);
    }
    catch
    {
      // Older browsers: copy through a temporary text box.
      const box = h('textarea', { 'aria-hidden': 'true' });
      box.value = text;
      $('#code').append(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      if (!ok) throw new Error('Copy is blocked by the browser');
    }
  }

  // Shows a file's full contents with line numbers, colours and a copy button.
  async function openCode(p, ref, knownSize)
  {
    const dlg = $('#code');
    dlg.classList.remove('wide');
    const name = p.split('/').pop();
    const langId = window.Highlight.langFor(name);
    let text = null;

    const copyBtn = h('button', { class: 'btn', type: 'button', disabled: true }, 'Copy');
    copyBtn.addEventListener('click', async () =>
    {
      try
      {
        await copyText(text);
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1800);
      }
      catch (err) { fail(err); }
    });
    const body = h('div', { class: 'code-body' }, h('p', { class: 'code-msg' }, 'Loading…'));
    dlg.replaceChildren(
      h('div', { class: 'code-head' },
        h('span', { class: 'ico', svg: window.FileIcons.svgFor(name, false) }),
        h('span', { class: 'code-name', title: p }, name),
        h('span', { class: 'code-lang' }, window.Highlight.nameOf(langId) + (ref ? ' · version ' + ref.slice(0, 7) : '')),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn', type: 'button', onclick: () => pickCompare(p, ref) }, 'Compare'),
        copyBtn,
        h('a', { class: 'btn', href: fileUrl(p, { ref, download: true }) }, 'Download'),
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, '\u00d7')),
      body);
    if (!dlg.open) dlg.showModal();

    const message = (msg) => body.replaceChildren(h('p', { class: 'code-msg' }, msg));
    if (knownSize > MAX_VIEW_BYTES) return message(`This file is ${fmtSize(knownSize)}, too large to show here. Use Download.`);
    try
    {
      const res = await fetchFile(p, ref);
      if (!res.ok) throw await fetchError(res);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_VIEW_BYTES) return message(`This file is ${fmtSize(bytes.length)}, too large to show here. Use Download.`);
      if (bytes.subarray(0, 8000).includes(0)) return message('This is not a text file, so it cannot be shown here. Use Download.');
      text = new TextDecoder('utf-8').decode(bytes);
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // drop the byte-order mark
      if (!text) return message('This file is empty.');

      const shown = text.replace(/\r\n?/g, '\n');
      const lineCount = shown.split('\n').length - (shown.endsWith('\n') ? 1 : 0);
      let numbers = '';
      for (let i = 1; i <= lineCount; i++) numbers += i + '\n';
      const code = h('code');
      code.append(bytes.length <= MAX_HIGHLIGHT_BYTES ? window.Highlight.render(shown, langId) : shown);
      body.replaceChildren(
        h('pre', { class: 'code-gutter', 'aria-hidden': 'true' }, numbers),
        h('pre', { class: 'code-src', tabindex: '0' }, code));
      copyBtn.disabled = false;
    }
    catch (err)
    {
      message(err.message);
    }
  }

  // ------------------------------------------------------------ compare (diff)

  const DIFF_CONTEXT = 3; // unchanged lines kept around each change

  // A side of a comparison: { ref: commitSha }, { current: true } or { empty: true }.
  // An optional "path" compares against a different file.
  function sideLabel(side)
  {
    const version = side.empty ? 'nothing' : side.current ? 'current' : side.ref.slice(0, 7);
    if (!side.path) return version;
    return side.path.split('/').pop() + (side.ref ? ' @ ' + version : '');
  }

  async function loadSide(p, side)
  {
    if (side.empty) return '';
    const res = await fetchFile(side.path || p, side.ref);
    if (res.status === 404) return ''; // the file did not exist in that version
    if (!res.ok) throw await fetchError(res);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_VIEW_BYTES) throw new Error(`This file is ${fmtSize(bytes.length)}, too large to compare here.`);
    if (bytes.subarray(0, 8000).includes(0)) throw new Error('This is not a text file, so it cannot be compared line by line.');
    const text = new TextDecoder('utf-8').decode(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  // Shows what differs between two versions of one file.
  async function openDiff(p, oldSide, newSide, back)
  {
    const dlg = $('#code');
    const name = p.split('/').pop();
    const langId = window.Highlight.langFor(name);
    const body = h('div', { class: 'code-body diff-body' }, h('p', { class: 'code-msg' }, 'Comparing…'));
    const stats = h('span', { class: 'code-lang' });
    const modeBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'Show whole file');
    const layoutBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'Inline view');
    dlg.classList.add('wide');
    dlg.replaceChildren(
      h('div', { class: 'code-head' },
        h('span', { class: 'ico', svg: window.FileIcons.svgFor(name, false) }),
        h('span', { class: 'code-name', title: p }, name),
        h('span', { class: 'code-lang' }, `${sideLabel(oldSide)} \u2192 ${sideLabel(newSide)}`),
        stats,
        h('span', { class: 'grow' }),
        back && h('button', { class: 'btn', type: 'button', onclick: back }, 'Back to file'),
        layoutBtn,
        modeBtn,
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, '\u00d7')),
      body);
    if (!dlg.open) dlg.showModal();

    try
    {
      const [oldText, newText] = await Promise.all([loadSide(p, oldSide), loadSide(p, newSide)]);
      const { ops, coarse } = window.Diff.lines(oldText, newText);
      const added = ops.filter((o) => o.type === '+').length;
      const removed = ops.filter((o) => o.type === '-').length;
      stats.replaceChildren(h('span', { class: 'diff-plus' }, '+' + added), ' ', h('span', { class: 'diff-minus' }, '\u2212' + removed));
      if (!added && !removed)
      {
        body.replaceChildren(h('p', { class: 'code-msg' }, 'These two versions are identical.'));
        return;
      }
      const colour = ops.length <= 6000;
      const paint = (text) =>
      {
        const frag = document.createDocumentFragment();
        frag.append(colour ? window.Highlight.render(text, langId) : text);
        return frag;
      };
      const coarseNote = () => h('p', { class: 'diff-note' }, 'These versions differ too much for a detailed comparison, so the changed part is shown as removed then added.');
      let whole = false;
      let sideBySide = true;
      try { sideBySide = localStorage.getItem('diffLayout') !== 'inline'; } catch { /* keep the default */ }

      // Side-by-side rows: a removed line sits next to the added line that replaced it.
      const rows = [];
      for (let i = 0; i < ops.length;)
      {
        if (ops[i].type === ' ') { rows.push({ left: ops[i], right: ops[i], changed: false }); i++; continue; }
        const dels = [];
        const adds = [];
        while (i < ops.length && ops[i].type === '-') dels.push(ops[i++]);
        while (i < ops.length && ops[i].type === '+') adds.push(ops[i++]);
        for (let k = 0; k < Math.max(dels.length, adds.length); k++) rows.push({ left: dels[k] || null, right: adds[k] || null, changed: true });
      }

      // Marks the part of a changed line that differs from its partner line.
      const markChange = (frag, text, other) =>
      {
        let pre = 0;
        while (pre < text.length && pre < other.length && text[pre] === other[pre]) pre++;
        let suf = 0;
        while (suf < text.length - pre && suf < other.length - pre && text[text.length - 1 - suf] === other[other.length - 1 - suf]) suf++;
        const start = pre;
        const end = text.length - suf;
        if (start >= end || (pre === 0 && suf === 0)) return; // nothing in common: the row colour says enough
        let pos = 0;
        for (const node of [...frag.childNodes])
        {
          const t = node.textContent;
          const from = pos;
          pos += t.length;
          if (pos <= start || from >= end) continue;
          const cutA = Math.max(start, from) - from;
          const cutB = Math.min(end, pos) - from;
          const piece = (str) =>
          {
            if (node.nodeType === 3) return document.createTextNode(str);
            const copy = node.cloneNode(false);
            copy.textContent = str;
            return copy;
          };
          const parts = [];
          if (cutA > 0) parts.push(piece(t.slice(0, cutA)));
          parts.push(h('span', { class: 'chg' }, piece(t.slice(cutA, cutB))));
          if (cutB < t.length) parts.push(piece(t.slice(cutB)));
          node.replaceWith(...parts);
        }
      };

      const paneTitle = (side) =>
      {
        const version = side.empty ? 'nothing (file did not exist)' : side.current ? 'current' : 'version ' + side.ref.slice(0, 7);
        return `${side.path || p} \u2014 ${version}`;
      };

      const drawSide = () =>
      {
        const keep = new Uint8Array(rows.length);
        rows.forEach((r, i) =>
        {
          if (!r.changed && !whole) return;
          const from = whole ? i : Math.max(0, i - DIFF_CONTEXT);
          const to = whole ? i : Math.min(rows.length - 1, i + DIFF_CONTEXT);
          for (let k = from; k <= to; k++) keep[k] = 1;
        });
        const left = [];
        const right = [];
        let skipped = 0;
        const gap = () =>
        {
          if (skipped)
          {
            const label = `${skipped} unchanged line${skipped === 1 ? '' : 's'}`;
            for (const list of [left, right]) list.push(h('tr', { class: 'gap' }, h('td', { colspan: '2' }, label)));
          }
          skipped = 0;
        };
        const line = (op, no, cls, partner) =>
        {
          // An empty row keeps the two panes aligned where only one side has a line.
          if (!op) return h('tr', { class: 'blank' }, h('td', { class: 'd-no' }), h('td', { class: 'd-code' }, '\u00a0'));
          const frag = paint(op.text);
          if (partner) markChange(frag, op.text, partner.text);
          const code = h('td', { class: 'd-code' });
          code.append(frag);
          return h('tr', { class: cls }, h('td', { class: 'd-no' }, no), code);
        };
        rows.forEach((r, i) =>
        {
          if (!keep[i]) { skipped++; return; }
          gap();
          left.push(line(r.left, r.left && r.left.oldNo, r.changed ? 'del' : null, r.changed && r.right));
          right.push(line(r.right, r.right && r.right.newNo, r.changed ? 'add' : null, r.changed && r.left));
        });
        gap();
        const pane = (side, trs) =>
        {
          const scroll = h('div', { class: 'sbs-scroll', tabindex: '0' }, h('table', { class: 'diff' }, h('tbody', null, trs)));
          return { scroll, el: h('div', { class: 'sbs-pane' }, h('div', { class: 'sbs-title', title: paneTitle(side) }, paneTitle(side)), scroll) };
        };
        const a = pane(oldSide, left);
        const b = pane(newSide, right);
        // Scrolling one pane moves the other.
        const follow = (from, to) => from.addEventListener('scroll', () =>
        {
          if (to.scrollTop !== from.scrollTop) to.scrollTop = from.scrollTop;
          if (to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
        });
        follow(a.scroll, b.scroll);
        follow(b.scroll, a.scroll);
        body.classList.add('sbs-mode');
        body.replaceChildren(...[coarse && coarseNote(), h('div', { class: 'sbs' }, a.el, b.el)].filter(Boolean));
      };

      const drawInline = () =>
      {
        // Keep changed lines plus a few lines of context around them.
        const keep = new Uint8Array(ops.length);
        ops.forEach((o, i) =>
        {
          if (o.type === ' ' && !whole) return;
          const from = whole ? i : Math.max(0, i - DIFF_CONTEXT);
          const to = whole ? i : Math.min(ops.length - 1, i + DIFF_CONTEXT);
          for (let k = from; k <= to; k++) keep[k] = 1;
        });
        const rows = [];
        let skipped = 0;
        const gap = () =>
        {
          if (skipped) rows.push(h('tr', { class: 'gap' }, h('td', { colspan: '4' }, `${skipped} unchanged line${skipped === 1 ? '' : 's'}`)));
          skipped = 0;
        };
        ops.forEach((o, i) =>
        {
          if (!keep[i]) { skipped++; return; }
          gap();
          const code = h('td', { class: 'd-code' });
          code.append(colour ? window.Highlight.render(o.text, langId) : o.text);
          rows.push(h('tr', { class: o.type === '+' ? 'add' : o.type === '-' ? 'del' : null },
            h('td', { class: 'd-no' }, o.oldNo || ''),
            h('td', { class: 'd-no' }, o.newNo || ''),
            h('td', { class: 'd-sign' }, o.type === ' ' ? '' : o.type === '+' ? '+' : '\u2212'),
            code));
        });
        gap();
        const parts = [h('table', { class: 'diff' }, h('tbody', null, rows))];
        if (coarse) parts.unshift(h('p', { class: 'diff-note' }, 'These versions differ too much for a detailed comparison, so the changed part is shown as removed then added.'));
        body.classList.remove('sbs-mode');
        body.replaceChildren(...parts);
      };

      const draw = () =>
      {
        if (sideBySide) drawSide(); else drawInline();
        modeBtn.textContent = whole ? 'Show changes only' : 'Show whole file';
        layoutBtn.textContent = sideBySide ? 'Inline view' : 'Side by side';
      };
      modeBtn.hidden = false;
      layoutBtn.hidden = false;
      modeBtn.addEventListener('click', () => { whole = !whole; draw(); });
      layoutBtn.addEventListener('click', () =>
      {
        sideBySide = !sideBySide;
        try { localStorage.setItem('diffLayout', sideBySide ? 'side' : 'inline'); } catch { /* private mode */ }
        draw();
      });
      draw();
    }
    catch (err)
    {
      body.replaceChildren(h('p', { class: 'code-msg' }, err.message));
    }
  }

  // Lets the user choose what the open file is compared with: one of its own
  // versions, or any other file in the repository.
  function pickCompare(p, ref)
  {
    const panel = $('#panel');
    const name = p.split('/').pop();
    const body = openPanel('Compare ' + name);
    const viewed = ref ? { path: p, ref } : { path: p, current: true };
    const back = () => openCode(p, ref);
    const choose = (oldSide, newSide) =>
    {
      panel.close();
      openDiff(p, oldSide, newSide, back);
    };

    const tabVersion = h('button', { class: 'btn tab', type: 'button' }, 'With a version');
    const tabFile = h('button', { class: 'btn tab', type: 'button' }, 'With another file');
    const area = h('div');
    body.replaceChildren(h('div', { class: 'tabs' }, tabVersion, tabFile), area);
    const select = (tab) =>
    {
      tabVersion.classList.toggle('on', tab === tabVersion);
      tabFile.classList.toggle('on', tab === tabFile);
    };

    function showVersions()
    {
      select(tabVersion);
      let page = 1;
      const list = h('div', { class: 'picks' });
      const moreBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'Show older');
      area.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
      async function loadPage()
      {
        try
        {
          const data = await api('GET', `/api/history?path=${encodeURIComponent(p)}&page=${page}`);
          if (page === 1) area.replaceChildren(list, moreBtn);
          data.versions.forEach((v, i) =>
          {
            const isCurrent = page === 1 && i === 0;
            // Skip the version that is already on screen.
            if (ref ? v.sha === ref : isCurrent) return;
            list.append(h('button', {
              class: 'pick', type: 'button',
              onclick: () => choose(isCurrent ? { current: true } : { ref: v.sha }, ref ? { ref } : { current: true }),
            },
              h('span', { class: 'pick-main' }, v.message || '(no description)', isCurrent && h('span', { class: 'tag current' }, ' Current')),
              h('span', { class: 'pick-sub' }, `${fmtDate(v.date)} · ${v.author} · ${v.sha.slice(0, 7)}`)));
          });
          if (!list.childElementCount && !data.more) list.append(h('p', { class: 'muted' }, 'This file has no other versions yet.'));
          moreBtn.hidden = !data.more;
        }
        catch (err)
        {
          area.replaceChildren(h('p', { class: 'error' }, err.message));
        }
      }
      moreBtn.addEventListener('click', () => { page++; loadPage(); });
      loadPage();
    }

    async function showFiles()
    {
      select(tabFile);
      area.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
      let files;
      try
      {
        files = (await api('GET', '/api/files')).files.filter((f) => f !== p).sort((a, b) => a.localeCompare(b));
      }
      catch (err)
      {
        area.replaceChildren(h('p', { class: 'error' }, err.message));
        return;
      }
      const LIMIT = 200;
      const search = h('input', { type: 'search', class: 'pick-search', placeholder: 'Search files', 'aria-label': 'Search files' });
      const list = h('div', { class: 'picks' });
      const draw = () =>
      {
        const q = search.value.trim().toLowerCase();
        const hits = files.filter((f) => !q || f.toLowerCase().includes(q));
        list.replaceChildren(...hits.slice(0, LIMIT).map((f) =>
        {
          const base = f.split('/').pop();
          const dir = f.slice(0, f.length - base.length);
          return h('button', { class: 'pick row', type: 'button', onclick: () => choose(viewed, { path: f, current: true }) },
            h('span', { class: 'ico', svg: window.FileIcons.svgFor(base, false) }),
            h('span', { class: 'pick-main' }, base),
            dir && h('span', { class: 'pick-sub' }, dir));
        }));
        if (!hits.length) list.append(h('p', { class: 'muted' }, files.length ? 'No file matches.' : 'There are no other files.'));
        else if (hits.length > LIMIT) list.append(h('p', { class: 'muted' }, `Showing ${LIMIT} of ${hits.length}. Type to narrow the list.`));
      };
      search.addEventListener('input', draw);
      area.replaceChildren(search, list);
      draw();
      search.focus();
    }

    tabVersion.addEventListener('click', showVersions);
    tabFile.addEventListener('click', showFiles);
    showVersions();
  }

  // What one commit changed in a file: compares it with the commit before.
  async function openCommitChanges(p, sha)
  {
    try
    {
      const info = await api('GET', '/api/commit-info?sha=' + sha);
      openDiff(p, info.parent ? { ref: info.parent } : { empty: true }, { ref: sha });
    }
    catch (err) { fail(err); }
  }

  // ------------------------------------------------------------ history + activity

  function openPanel(title)
  {
    const panel = $('#panel');
    const body = h('div', { class: 'panel-body' }, h('p', { class: 'muted' }, 'Loading…'));
    panel.replaceChildren(
      h('div', { class: 'panel-head' },
        h('h2', null, title),
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: () => panel.close() }, '×')),
      body);
    if (!panel.open) panel.showModal();
    return body;
  }

  async function restore(p, ref)
  {
    const r = await ask({
      title: 'Restore this version?',
      message: `"${p}" will be set back to this version. The current one stays in the history.`,
      okText: 'Restore',
    });
    if (!r.ok) return false;
    try
    {
      const out = await api('POST', '/api/restore', { path: p, ref });
      toast(out.unchanged ? 'That is already the current version.' : 'Restored ' + p.split('/').pop());
      refresh();
      return true;
    }
    catch (err)
    {
      fail(err);
      return false;
    }
  }

  // Version list of one file or folder.
  async function showHistory(p)
  {
    const body = openPanel('History: ' + p);
    const isFile = state.entries.some((e) => e.type === 'file' && joinPath(state.path, e.name) === p);
    let page = 1;
    const list = h('div');
    const moreBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'Show older');

    async function loadPage()
    {
      try
      {
        const data = await api('GET', `/api/history?path=${encodeURIComponent(p)}&page=${page}`);
        if (page === 1) body.replaceChildren(list, moreBtn);
        if (!data.versions.length && page === 1) list.append(h('p', { class: 'muted' }, 'No history yet.'));
        data.versions.forEach((v, i) =>
        {
          const current = page === 1 && i === 0;
          list.append(h('div', { class: 'ver' },
            h('div', { class: 'ver-top' },
              h('div', { class: 'ver-msg' }, v.message || '(no description)'),
              current && h('span', { class: 'tag current' }, 'Current')),
            h('div', { class: 'ver-meta' }, `${fmtDate(v.date)} · ${v.author} · ${v.sha.slice(0, 7)}`),
            isFile && h('div', { class: 'ver-actions' },
              h('a', {
                class: 'btn small', href: fileUrl(p, { ref: v.sha }), target: '_blank', rel: 'noopener',
                onclick: (ev) =>
                {
                  const ext = extOf(p);
                  const media = ext === 'pdf' || Object.keys(PREVIEW).some((k) => PREVIEW[k].has(ext));
                  if (media || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
                  ev.preventDefault();
                  openCode(p, v.sha);
                },
              }, 'Open'),
              h('a', { class: 'btn small', href: fileUrl(p, { ref: v.sha, download: true }) }, 'Download'),
              h('button', {
                class: 'btn small', type: 'button', title: 'What this version changed, compared with the one before it',
                onclick: () => openCommitChanges(p, v.sha),
              }, 'Changes'),
              !current && h('button', {
                class: 'btn small', type: 'button', title: 'Differences between this version and the current file',
                onclick: () => openDiff(p, { ref: v.sha }, { current: true }),
              }, 'Compare with current'),
              !current && canWrite() && h('button', {
                class: 'btn small', type: 'button',
                onclick: async () => { if (await restore(p, v.sha)) showHistory(p); },
              }, 'Restore'))));
        });
        moreBtn.hidden = !data.more;
      }
      catch (err)
      {
        body.replaceChildren(h('p', { class: 'error' }, err.message));
      }
    }
    moreBtn.addEventListener('click', () => { page++; loadPage(); });
    loadPage();
  }

  // Every change in the repository, newest first.
  async function showActivity()
  {
    const body = openPanel('Activity');
    let page = 1;
    const list = h('div');
    const moreBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'Show older');

    async function toggleDetails(v, holder, btn)
    {
      if (holder.childElementCount)
      {
        holder.replaceChildren();
        btn.textContent = 'Show files';
        return;
      }
      btn.disabled = true;
      try
      {
        const info = await api('GET', '/api/commit-info?sha=' + v.sha);
        const items = info.files.map((f) =>
        {
          const removed = f.status === 'removed';
          // A deleted file is restored from the version just before the deletion.
          const ref = removed ? info.parent : info.sha;
          return h('li', null,
            h('span', { class: 'tag ' + f.status }, f.status),
            h('span', { class: 'p' }, f.path),
            h('button', {
              class: 'btn small', type: 'button', title: 'What this change did to the file',
              onclick: () => openDiff(f.path, info.parent ? { ref: info.parent } : { empty: true }, { ref: info.sha }),
            }, 'Changes'),
            ref && canWrite() && h('button', {
              class: 'btn small', type: 'button', onclick: () => restore(f.path, ref),
            }, removed ? 'Undelete' : 'Restore'));
        });
        holder.replaceChildren(h('ul', { class: 'changed' }, items.length ? items : h('li', { class: 'muted' }, 'No file changes.')));
        btn.textContent = 'Hide files';
      }
      catch (err) { fail(err); }
      btn.disabled = false;
    }

    async function loadPage()
    {
      try
      {
        const data = await api('GET', `/api/history?page=${page}`);
        if (page === 1) body.replaceChildren(list, moreBtn);
        if (!data.versions.length && page === 1) list.append(h('p', { class: 'muted' }, 'No activity yet.'));
        for (const v of data.versions)
        {
          const holder = h('div');
          const btn = h('button', { class: 'btn small', type: 'button' }, 'Show files');
          btn.addEventListener('click', () => toggleDetails(v, holder, btn));
          list.append(h('div', { class: 'ver' },
            h('div', { class: 'ver-msg' }, v.message || '(no description)'),
            h('div', { class: 'ver-meta' }, `${fmtDate(v.date)} · ${v.author} · ${v.sha.slice(0, 7)}`),
            h('div', { class: 'ver-actions' }, btn,
              v.url && h('a', { class: 'btn small', href: v.url, target: '_blank', rel: 'noopener' }, 'View on GitHub')),
            holder));
        }
        moreBtn.hidden = !data.more;
      }
      catch (err)
      {
        body.replaceChildren(h('p', { class: 'error' }, err.message));
      }
    }
    moreBtn.addEventListener('click', () => { page++; loadPage(); });
    loadPage();
  }

  // ------------------------------------------------------------ uploads

  const up = { items: [], running: 0, pending: [], committing: false };
  const MAX_PARALLEL = 2;
  const COMMIT_BATCH = 50;

  const isActive = (it) => it.status === 'queued' || it.status === 'uploading';

  function enqueue(files)
  {
    if (!files.length) return;
    if (!canWrite()) return toast('Sign in to upload files.', true);
    const base = state.path;
    const max = state.cfg.maxFileBytes;
    for (const { file, rel } of files)
    {
      const cleanRel = rel.split('/').filter(Boolean).join('/');
      const item = { file, name: cleanRel, dest: joinPath(base, cleanRel), dir: base, status: 'queued', progress: 0 };
      if (file.size > max)
      {
        item.status = 'error';
        item.error = `Larger than ${fmtSize(max)} (GitHub's limit per file)`;
      }
      else if (cleanRel.split('/').some((s) => s === '.git'))
      {
        item.status = 'error';
        item.error = 'Skipped: ".git" folders cannot be uploaded';
      }
      up.items.push(item);
    }
    $('#uploads').hidden = false;
    renderUploads();
    pump();
  }

  function sendBlob(item)
  {
    if (staticMode)
    {
      return window.StaticBackend.uploadBlob(item.file, (fraction) =>
      {
        item.progress = fraction;
        if (fraction >= 1) item.sending = true;
        updateUploadRow(item);
      }, (xhr) => { item.xhr = xhr; });
    }
    return new Promise((resolve, reject) =>
    {
      const xhr = new XMLHttpRequest();
      item.xhr = xhr;
      xhr.open('PUT', '/api/blob');
      xhr.setRequestHeader('X-Requested-With', 'file-ui');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.responseType = 'json';
      xhr.upload.onprogress = (ev) =>
      {
        if (ev.lengthComputable)
        {
          item.progress = ev.loaded / ev.total;
          updateUploadRow(item);
        }
      };
      xhr.upload.onload = () => { item.progress = 1; item.sending = true; updateUploadRow(item); };
      xhr.onload = () =>
      {
        const data = xhr.response || {};
        if (xhr.status === 200 && data.sha) resolve(data.sha);
        else reject(new Error(data.error || `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('Connection to the local server was lost'));
      xhr.onabort = () => reject(new Error('Cancelled'));
      xhr.send(item.file);
    });
  }

  function pump()
  {
    while (up.running < MAX_PARALLEL)
    {
      const item = up.items.find((it) => it.status === 'queued');
      if (!item) break;
      up.running++;
      item.status = 'uploading';
      sendBlob(item)
        .then((sha) =>
        {
          item.sha = sha;
          item.status = 'uploaded';
          up.pending.push(item);
        })
        .catch((err) =>
        {
          item.status = item.cancelled ? 'cancelled' : 'error';
          item.error = err.message;
        })
        .finally(() =>
        {
          up.running--;
          renderUploads();
          pump();
          maybeCommit();
        });
    }
    renderUploads();
  }

  // One commit per batch, so a multi-file upload is a single version.
  async function maybeCommit()
  {
    if (up.committing || !up.pending.length) return;
    if (up.items.some(isActive) && up.pending.length < COMMIT_BATCH) return;
    up.committing = true;
    const batch = up.pending.splice(0);
    batch.forEach((it) => { it.status = 'saving'; });
    renderUploads();
    const dir = batch[0].dir;
    const message = (batch.length === 1 ? `Upload ${batch[0].name}` : `Upload ${batch.length} files`) + (dir ? ` to ${dir}` : '');
    try
    {
      const out = await api('POST', '/api/commit', { message, changes: batch.map((it) => ({ path: it.dest, sha: it.sha })) });
      const added = new Set(out.added || []);
      const updated = new Set(out.updated || []);
      const compared = out.unchanged || added.size + updated.size > 0;
      batch.forEach((it) =>
      {
        it.status = 'done';
        if (updated.has(it.dest)) it.note = 'New version saved';
        else if (added.has(it.dest)) it.note = 'Added';
        else if (compared) it.note = 'No change';
      });
      refresh();
    }
    catch (err)
    {
      batch.forEach((it) => { it.status = 'error'; it.error = err.message; });
    }
    up.committing = false;
    renderUploads();
    maybeCommit();
  }

  function uploadStateText(it)
  {
    switch (it.status)
    {
      case 'queued': return 'Waiting';
      case 'uploading': return it.sending ? 'Sending to GitHub…' : Math.round(it.progress * 100) + '%';
      case 'uploaded': return 'Waiting to save';
      case 'saving': return 'Saving version…';
      case 'done': return it.note || 'Saved';
      case 'cancelled': return 'Cancelled';
      default: return it.error || 'Failed';
    }
  }

  function updateUploadRow(it)
  {
    if (!it.el) return;
    const stateEl = it.el.querySelector('.up-state');
    stateEl.textContent = uploadStateText(it);
    stateEl.className = 'up-state' + (it.status === 'error' ? ' err' : it.status === 'done' ? ' ok' : '');
    const bar = it.el.querySelector('.bar');
    const busy = it.status === 'saving' || it.status === 'uploaded' || (it.status === 'uploading' && it.sending);
    bar.hidden = !(busy || it.status === 'uploading' || it.status === 'queued');
    bar.classList.toggle('busy', busy);
    bar.firstChild.style.width = Math.round(it.progress * 100) + '%';
    it.el.querySelector('.up-cancel').hidden = !isActive(it);
  }

  function renderUploads()
  {
    const list = $('#uploadsList');
    for (const it of up.items)
    {
      if (!it.el)
      {
        it.el = h('li', null,
          h('div', { class: 'up-line' },
            h('span', { class: 'up-name', title: it.dest }, it.name),
            h('span', { class: 'up-state' }),
            h('button', {
              class: 'icon up-cancel', type: 'button', title: 'Cancel', 'aria-label': 'Cancel upload of ' + it.name,
              onclick: () =>
              {
                it.cancelled = true;
                if (it.status === 'queued') { it.status = 'cancelled'; renderUploads(); }
                else if (it.xhr) it.xhr.abort();
              },
            }, '×')),
          h('div', { class: 'bar' }, h('i')));
        list.append(it.el);
      }
      updateUploadRow(it);
    }
    const left = up.items.filter((it) => it.status !== 'done' && it.status !== 'error' && it.status !== 'cancelled').length;
    $('#uploadsTitle').textContent = left ? `Uploading ${left} of ${up.items.length}` : 'Uploads finished';
  }

  function closeUploads()
  {
    // Keep unfinished items; drop the rest.
    up.items = up.items.filter((it) =>
    {
      const keep = isActive(it) || it.status === 'uploaded' || it.status === 'saving';
      if (!keep && it.el) it.el.remove();
      return keep;
    });
    $('#uploads').hidden = up.items.length === 0;
    renderUploads();
  }

  // Read dropped items, walking into folders.
  async function filesFromDrop(dt)
  {
    const out = [];
    const roots = [];
    // Entries must be collected before the first await or the browser discards them.
    for (const item of dt.items || [])
    {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) roots.push(entry);
      else
      {
        const f = item.getAsFile();
        if (f) out.push({ file: f, rel: f.name });
      }
    }
    async function walk(entry, prefix)
    {
      if (entry.isFile)
      {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        out.push({ file, rel: prefix + entry.name });
      }
      else if (entry.isDirectory)
      {
        const reader = entry.createReader();
        for (;;)
        {
          const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          if (!batch.length) break;
          for (const child of batch) await walk(child, prefix + entry.name + '/');
        }
      }
    }
    for (const root of roots) await walk(root, '');
    if (!out.length && dt.files) for (const f of dt.files) out.push({ file: f, rel: f.name });
    return out;
  }

  function wireUploads()
  {
    $('#uploadBtn').addEventListener('click', () => $('#pickFiles').click());
    $('#uploadDirBtn').addEventListener('click', () => $('#pickDir').click());
    for (const id of ['#pickFiles', '#pickDir'])
    {
      $(id).addEventListener('change', (ev) =>
      {
        enqueue([...ev.target.files].map((file) => ({ file, rel: file.webkitRelativePath || file.name })));
        ev.target.value = '';
      });
    }
    $('#uploadsClose').addEventListener('click', closeUploads);

    let depth = 0;
    const hasFiles = (ev) => ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
    const ready = () => !$('#app').hidden && canWrite();
    window.addEventListener('dragenter', (ev) =>
    {
      if (!hasFiles(ev) || !ready()) return;
      ev.preventDefault();
      depth++;
      $('#dropOverlay').hidden = false;
    });
    window.addEventListener('dragover', (ev) => { if (hasFiles(ev)) ev.preventDefault(); });
    window.addEventListener('dragleave', (ev) =>
    {
      if (!hasFiles(ev)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) $('#dropOverlay').hidden = true;
    });
    window.addEventListener('drop', async (ev) =>
    {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      depth = 0;
      $('#dropOverlay').hidden = true;
      if (!ready()) return;
      try { enqueue(await filesFromDrop(ev.dataTransfer)); }
      catch (err) { fail(err); }
    });

    window.addEventListener('beforeunload', (ev) =>
    {
      if (up.items.some((it) => isActive(it) || it.status === 'uploaded' || it.status === 'saving')) ev.preventDefault();
    });
  }

  // ------------------------------------------------------------ keyboard shortcuts

  // Folders visited in this tab, for the Left / Right arrow keys.
  const nav = { list: [], idx: -1 };

  function trackNav(p)
  {
    if (nav.list[nav.idx] === p) return;
    nav.list = nav.list.slice(0, nav.idx + 1);
    nav.list.push(p);
    nav.idx = nav.list.length - 1;
  }

  function stepNav(delta)
  {
    const next = nav.idx + delta;
    if (next < 0 || next >= nav.list.length) return;
    nav.idx = next;
    go(nav.list[next]);
  }

  // Items copied with Ctrl+C inside the app, waiting for Ctrl+V.
  let clip = null;

  // True while a dialog, the preview or the setup screen has the user's attention.
  const overlayOpen = () => $('#app').hidden || !$('#viewer').hidden || !!document.querySelector('dialog[open]');
  const isTyping = (ev) => ev.target instanceof Element && !!ev.target.closest('input:not([type=checkbox]), textarea, select, [contenteditable]');

  async function pasteInternal()
  {
    const label = clip.paths.length === 1 ? `"${clip.paths[0].split('/').pop()}"` : `${clip.paths.length} items`;
    try
    {
      const out = await api('POST', '/api/copy', { from: clip.paths, to: state.path });
      const added = (out.added || []).length;
      const updated = (out.updated || []).length;
      if (out.unchanged) toast(`${label} is already here with the same content. Nothing changed.`);
      else toast(`Pasted ${label}: ${added} added, ${updated} saved as a new version`);
      refresh();
    }
    catch (err) { fail(err); }
  }

  function wireShortcuts()
  {
    window.addEventListener('keydown', (ev) =>
    {
      if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || overlayOpen() || isTyping(ev)) return;
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepNav(-1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepNav(1); }
    });

    document.addEventListener('copy', (ev) =>
    {
      if (overlayOpen() || isTyping(ev) || !state.selected.size || !canWrite()) return;
      if (String(window.getSelection())) return; // the user is copying highlighted text
      const paths = [...state.selected];
      const marker = paths.join('\n');
      ev.clipboardData.setData('text/plain', marker);
      ev.preventDefault();
      clip = { paths, marker };
      toast(`Copied ${paths.length} item${paths.length === 1 ? '' : 's'}. Open a folder and press Ctrl+V to paste.`);
    });

    document.addEventListener('paste', async (ev) =>
    {
      if (overlayOpen() || isTyping(ev) || !canWrite()) return;
      const data = ev.clipboardData;
      const text = data.getData('text/plain');
      // Files copied in Windows Explorer (or a screenshot) take priority.
      const hasFiles = [...data.items].some((item) => item.kind === 'file');
      if (hasFiles)
      {
        ev.preventDefault();
        try
        {
          const files = await filesFromDrop(data);
          const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
          // Screenshots all arrive as "image.png": give each its own name.
          for (const f of files) if (f.rel === 'image.png') f.rel = `pasted-${stamp}.png`;
          if (files.length) enqueue(files);
          else toast('Could not read the pasted items. Drag them onto the page instead.', true);
        }
        catch (err) { fail(err); }
        return;
      }
      if (clip && text.replace(/\r/g, '') === clip.marker)
      {
        ev.preventDefault();
        pasteInternal();
      }
    });
  }

  // ------------------------------------------------------------ start-up

  function wireApp()
  {
    window.addEventListener('hashchange', () => { if (!$('#app').hidden) load(pathFromHash()); });
    $('#mkdirBtn').addEventListener('click', makeFolder);
    $('#deleteSelBtn').addEventListener('click', () => deletePaths([...state.selected]));
    $('#activityBtn').addEventListener('click', showActivity);
    $('#filter').addEventListener('input', (ev) => { state.filter = ev.target.value.trim(); render(); });
    $('#checkAll').addEventListener('change', (ev) =>
    {
      for (const e of visibleEntries())
      {
        const full = joinPath(state.path, e.name);
        if (ev.target.checked) state.selected.add(full); else state.selected.delete(full);
      }
      render();
    });
    // Dates and sizes start with the newest / largest first.
    const startDir = (key) => (key === 'date' || key === 'commit' || key === 'size' ? -1 : 1);
    const setSort = (key, dir) =>
    {
      state.sort = { key, dir };
      try { localStorage.setItem('sort', JSON.stringify(state.sort)); } catch { /* private mode */ }
      render();
    };
    try
    {
      const saved = JSON.parse(localStorage.getItem('sort'));
      if (saved && ['name', 'type', 'date', 'size', 'commit'].includes(saved.key)) state.sort = { key: saved.key, dir: saved.dir < 0 ? -1 : 1 };
    }
    catch { /* keep the default */ }
    document.querySelectorAll('.sort').forEach((b) => b.addEventListener('click', () =>
    {
      const key = b.dataset.sort;
      setSort(key, state.sort.key === key ? -state.sort.dir : startDir(key));
    }));
    $('#sortSel').addEventListener('change', (ev) => setSort(ev.target.value, startDir(ev.target.value)));
    $('#sortDir').addEventListener('click', () => setSort(state.sort.key, -state.sort.dir));
    $('#disconnectBtn').addEventListener('click', async () =>
    {
      if (!canWrite()) return showSetup({ step: 'token' }); // the button reads "Sign in" for visitors
      const r = await ask({
        title: 'Disconnect from GitHub?',
        message: 'The saved token is removed from this computer. Your files stay safe on GitHub.',
        okText: 'Disconnect',
      });
      if (!r.ok) return;
      try { start(await api('POST', '/api/disconnect')); }
      catch (err) { fail(err); }
    });
    $('#viewerClose').addEventListener('click', closeViewer);
    $('#viewer').addEventListener('click', (ev) => { if (ev.target === $('#viewer')) closeViewer(); });
    window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#viewer').hidden) closeViewer(); });
    $('#panel').addEventListener('click', (ev) => { if (ev.target === $('#panel')) $('#panel').close(); });
    $('#code').addEventListener('click', (ev) => { if (ev.target === $('#code')) $('#code').close(); });
  }

  function start(st)
  {
    if (st.step !== 'ready')
    {
      if (st.step !== 'token') state.cfg = null;
      return showSetup(st);
    }
    state.cfg = st;
    document.body.classList.toggle('guest', !!st.guest);
    $('#disconnectBtn').textContent = st.guest ? 'Sign in' : 'Disconnect';
    $('#setup').hidden = true;
    $('#app').hidden = false;
    const link = $('#repoLink');
    link.textContent = `${st.owner}/${st.repo}${st.private ? ' (private)' : ' (public)'}`;
    link.href = st.url;
    document.title = st.repo + ' · My Files';
    load(pathFromHash());
  }

  wireSetup();
  wireApp();
  wireUploads();
  wireShortcuts();
  // Ask the local server for its state. If none answers, run without one.
  async function init()
  {
    let st = null;
    try
    {
      const res = await fetch('api/state', { headers: { 'X-Requested-With': 'file-ui' } });
      const data = res.ok ? await res.json() : null;
      if (data && data.step) st = data;
    }
    catch { /* no server: static hosting */ }
    if (!st)
    {
      staticMode = true;
      $('#tokenNote').textContent = 'The token is saved only in this browser on this device. Each person signs in with their own token, and GitHub decides which repositories they may open.';
      st = await api('GET', '/api/state');
    }
    start(st);
  }

  init().catch((err) =>
  {
    $('#setup').hidden = false;
    $('#stepToken').hidden = false;
    setupError(err);
  });
})();
