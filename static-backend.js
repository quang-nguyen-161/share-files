// Browser-only replacement for server.js, used when the page is hosted as static
// files (for example on GitHub Pages). It talks to the GitHub API directly with a
// token kept in this browser, and answers the same "/api/..." calls as the server.
(() =>
{
  'use strict';

  const API = (window.STATIC_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
  const STORE_KEY = 'files-ui-config';
  const MAX_FILE_BYTES = 100 * 1024 * 1024; // GitHub rejects blobs above 100 MB
  const KEEP_FILE = '.gitkeep'; // placeholder that lets an empty folder exist in git

  // ---------------------------------------------------------------- config

  function loadConfig()
  {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
    catch { return {}; }
  }

  let cfg = loadConfig();

  function saveConfig()
  {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); }
    catch { /* storage blocked: the sign-in lasts until the tab closes */ }
  }

  // ---------------------------------------------------------------- visitors (no sign-in)

  const RAW = (window.STATIC_RAW_BASE || 'https://raw.githubusercontent.com').replace(/\/+$/, '');
  // The app's own files, hidden from the list when the page is hosted inside the files repository.
  const APP_FILES = new Set(['index.html', 'app.js', 'style.css', 'theme.js', 'highlight.js', 'icons.js', 'diff.js', 'static-backend.js']);

  // The repository shown to visitors: taken from "?repo=owner/name", or from the
  // page address https://owner.github.io/name/.
  function defaultRepo()
  {
    const named = window.FILES_REPO || new URLSearchParams(location.search).get('repo') || '';
    const m = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(named);
    if (m) return { owner: m[1], repo: m[2] };
    const host = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
    if (!host) return null;
    const first = location.pathname.split('/').filter(Boolean)[0];
    return { owner: host[1], repo: first && !/\.html?$/i.test(first) ? first : `${host[1]}.github.io` };
  }

  let guest = null; // { owner, repo, branch, url } of a public repository anyone may read
  let guestTried = false;
  let guestTree = null;

  async function loadGuest()
  {
    if (guestTried) return guest;
    const def = defaultRepo();
    if (!def) return null;
    guestTried = true;
    try
    {
      const r = await gh('GET', `/repos/${encodeURIComponent(def.owner)}/${encodeURIComponent(def.repo)}`);
      if (!r.private) guest = { owner: r.owner.login, repo: r.name, branch: r.default_branch || 'main', url: r.html_url };
    }
    catch (err)
    {
      if (err.ghStatus !== 404) { guestTried = false; throw err; } // 404: private or missing, so sign-in is required
    }
    return guest;
  }

  const signedIn = () => !!(cfg.token && cfg.repo);
  // The repository in use: the signed-in one, otherwise the public one.
  const cur = () => (signedIn() ? cfg : guest);

  function needWrite()
  {
    if (!signedIn()) throw httpError(403, 'Sign in to add, change or delete files.', { signin: true });
  }

  function isPageRepo()
  {
    const def = defaultRepo();
    const c = cur();
    return !!def && !!c && def.owner.toLowerCase() === c.owner.toLowerCase() && def.repo.toLowerCase() === c.repo.toLowerCase();
  }

  const hidden = (dir, name) => name === KEEP_FILE || (!dir && APP_FILES.has(name) && isPageRepo());

  // Visitors get the whole file tree in one request, so browsing folders costs
  // nothing against GitHub's small hourly limit for anonymous use.
  async function loadGuestTree()
  {
    if (guestTree) return guestTree;
    let data;
    try
    {
      data = await gh('GET', `${repoBase()}/git/trees/${encodeURIComponent(guest.branch)}?recursive=1`);
    }
    catch (err)
    {
      if (err.ghStatus === 404 || err.ghStatus === 409) return []; // empty repository
      throw err;
    }
    if (data.truncated) return null;
    guestTree = data.tree.filter((e) => e.type === 'blob');
    return guestTree;
  }

  function listFromTree(tree, p)
  {
    const prefix = p ? p + '/' : '';
    const seen = new Map();
    for (const f of tree)
    {
      if (!f.path.startsWith(prefix)) continue;
      const rest = f.path.slice(prefix.length).split('/');
      if (rest.length > 1) seen.set(rest[0], { name: rest[0], type: 'dir', size: null });
      else if (!hidden(p, rest[0])) seen.set(rest[0], { name: rest[0], type: 'file', size: f.size === undefined ? null : f.size });
    }
    if (p && !seen.size && !tree.some((f) => f.path.startsWith(prefix))) throw httpError(404, 'Folder not found.');
    return { path: p, entries: [...seen.values()] };
  }

  // ---------------------------------------------------------------- helpers

  function httpError(status, message, extra)
  {
    const err = new Error(message);
    err.status = status;
    err.data = { error: message, ...(extra || {}) };
    return err;
  }

  // Normalise a repository path and reject anything unsafe.
  function cleanPath(p)
  {
    if (p === undefined || p === null) p = '';
    if (typeof p !== 'string' || p.length > 1000) throw httpError(400, 'Invalid path');
    const parts = p.split('/').filter((s) => s !== '');
    for (const s of parts)
    {
      if (s === '.' || s === '..' || s.toLowerCase() === '.git' || s.length > 255 || /[\\\x00-\x1f\x7f]/.test(s))
      {
        throw httpError(400, `Invalid name: "${s}"`);
      }
    }
    return parts.join('/');
  }

  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

  function cleanRef(ref)
  {
    if (typeof ref !== 'string' || !/^[a-f0-9]{7,40}$/.test(ref)) throw httpError(400, 'Invalid version.');
    return ref;
  }

  // ---------------------------------------------------------------- GitHub client

  function authHeaders(token, extra)
  {
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(extra || {}) };
    const t = token || cfg.token;
    if (t) headers.Authorization = 'Bearer ' + t; // visitors send no token
    return headers;
  }

  async function ghFetch(method, apiPath, body, opts = {})
  {
    const headers = authHeaders(opts.token, opts.headers);
    let payload;
    if (body !== undefined)
    {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    try
    {
      return await fetch(API + apiPath, { method, headers, body: payload, cache: 'no-store' });
    }
    catch
    {
      throw httpError(502, 'Could not reach GitHub. Check your internet connection.');
    }
  }

  function ghError(res, data)
  {
    const detail = (data && data.message) || res.statusText || 'request failed';
    let status = res.status;
    let message = 'GitHub: ' + detail;
    if (res.status === 401)
    {
      status = 403;
      message = 'GitHub rejected the access token. It may be wrong, expired or revoked.';
    }
    else if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0')
    {
      status = 429;
      message = cfg.token
        ? 'GitHub rate limit reached. Wait a few minutes and try again.'
        : 'GitHub allows visitors only 60 requests per hour and that limit is used up. Try again later, or sign in.';
    }
    else if (res.status === 403)
    {
      message = 'GitHub denied this action. The token may lack permission for this repository. (' + detail + ')';
    }
    const err = httpError(status, message);
    err.ghStatus = res.status;
    return err;
  }

  async function gh(method, apiPath, body, opts)
  {
    const res = await ghFetch(method, apiPath, body, opts);
    if (res.status === 204) return null;
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON answer */ }
    if (!res.ok) throw ghError(res, data);
    return data;
  }

  function repoBase()
  {
    const c = cur();
    if (!c) throw httpError(409, 'Not connected to a GitHub repository yet.', { setup: true });
    return `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
  }

  const branchRef = () => encPath(cur().branch);

  // Commits are serialised so two requests never race on the branch head.
  let commitChain = Promise.resolve();
  function withCommitLock(fn)
  {
    const run = commitChain.then(fn, fn);
    commitChain = run.catch(() => {});
    return run;
  }

  // A brand-new repository has no commits; the Git data API needs at least one.
  async function bootstrapEmptyRepo()
  {
    await gh('PUT', `${repoBase()}/contents/README.md`, { message: 'Initial commit', content: btoa('# Files\n') });
  }

  async function getHead()
  {
    const R = repoBase();
    let ref;
    try
    {
      ref = await gh('GET', `${R}/git/ref/heads/${branchRef()}`);
    }
    catch (err)
    {
      if (err.ghStatus !== 409 && err.ghStatus !== 404) throw err;
      await bootstrapEmptyRepo();
      ref = await gh('GET', `${R}/git/ref/heads/${branchRef()}`);
    }
    const commit = await gh('GET', `${R}/git/commits/${ref.object.sha}`);
    return { sha: ref.object.sha, tree: commit.tree.sha };
  }

  async function listAllFiles(treeSha)
  {
    const data = await gh('GET', `${repoBase()}/git/trees/${treeSha}?recursive=1`);
    if (data.truncated)
    {
      throw httpError(422, 'This repository has too many files for folder operations from this app.');
    }
    return data.tree.filter((e) => e.type === 'blob');
  }

  // changes: [{ path, sha | null, mode? }] or a function (head) => changes. sha null deletes the path.
  function commitChanges(message, changes)
  {
    return withCommitLock(async () =>
    {
      const R = repoBase();
      for (let attempt = 0; ; attempt++)
      {
        const head = await getHead();
        const list = typeof changes === 'function' ? await changes(head) : changes;
        if (!list.length) return { unchanged: true };
        const tree = await gh('POST', `${R}/git/trees`, {
          base_tree: head.tree,
          tree: list.map((c) => ({ path: c.path, mode: c.mode || '100644', type: 'blob', sha: c.sha })),
        });
        if (tree.sha === head.tree) return { unchanged: true };
        const commit = await gh('POST', `${R}/git/commits`, { message, tree: tree.sha, parents: [head.sha] });
        try
        {
          await gh('PATCH', `${R}/git/refs/heads/${branchRef()}`, { sha: commit.sha, force: false });
          return { sha: commit.sha };
        }
        catch (err)
        {
          // Someone else pushed in between: rebuild on the new head.
          if (err.ghStatus === 422 && attempt < 2) continue;
          throw err;
        }
      }
    });
  }

  // ---------------------------------------------------------------- setup

  async function publicState()
  {
    if (!cfg.token)
    {
      const g = await loadGuest();
      if (!g) return { step: 'token' };
      // A public repository: anyone may look, signing in is only needed to change things.
      return { step: 'ready', guest: true, login: null, owner: g.owner, repo: g.repo, branch: g.branch, private: false, url: g.url, maxFileBytes: MAX_FILE_BYTES };
    }
    if (!cfg.repo) return { step: 'repo', login: cfg.login };
    return {
      step: 'ready',
      guest: false,
      login: cfg.login,
      owner: cfg.owner,
      repo: cfg.repo,
      branch: cfg.branch,
      private: !!cfg.private,
      url: cfg.url,
      maxFileBytes: MAX_FILE_BYTES,
    };
  }

  async function setupToken(body)
  {
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || token.length > 400 || /\s/.test(token)) throw httpError(400, 'Paste a GitHub access token.');
    const user = await gh('GET', '/user', undefined, { token });
    cfg = { token, login: user.login };
    saveConfig();
    // On a page that already shows one repository, signing in means "let me edit this one".
    const def = defaultRepo();
    if (def)
    {
      try
      {
        return await setupRepo({ mode: 'existing', fullName: `${def.owner}/${def.repo}` });
      }
      catch (err)
      {
        disconnect();
        if (err.status === 403 || err.ghStatus === 404)
        {
          throw httpError(403, `Signed in as ${user.login}, but this account may not change ${def.owner}/${def.repo}. Ask the owner to add you as a collaborator.`);
        }
        throw err;
      }
    }
    return publicState();
  }

  async function setupRepos()
  {
    if (!cfg.token) throw httpError(409, 'Add a token first.', { setup: true });
    const repos = await gh('GET', '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator');
    return {
      repos: repos
        .filter((r) => !r.archived && (!r.permissions || r.permissions.push))
        .map((r) => ({ fullName: r.full_name, private: r.private })),
    };
  }

  async function setupRepo(body)
  {
    if (!cfg.token) throw httpError(409, 'Add a token first.', { setup: true });
    let repo;
    if (body.mode === 'create')
    {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === '.' || name === '..')
      {
        throw httpError(400, 'Repository names may use letters, digits, ".", "-" and "_".');
      }
      try
      {
        repo = await gh('POST', '/user/repos', { name, private: body.private !== false, auto_init: true, description: 'My files' });
      }
      catch (err)
      {
        if (err.ghStatus === 422) throw httpError(409, `You already have a repository named "${name}". Pick it under "Use an existing repository".`);
        throw err;
      }
    }
    else
    {
      const m = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(typeof body.fullName === 'string' ? body.fullName : '');
      if (!m) throw httpError(400, 'Choose a repository.');
      repo = await gh('GET', `/repos/${m[1]}/${m[2]}`);
      if (repo.permissions && !repo.permissions.push) throw httpError(403, 'This token cannot write to that repository.');
    }
    cfg.owner = repo.owner.login;
    cfg.repo = repo.name;
    cfg.branch = repo.default_branch || 'main';
    cfg.private = !!repo.private;
    cfg.url = repo.html_url;
    saveConfig();
    return publicState();
  }

  function disconnect()
  {
    cfg = {};
    guestTree = null;
    try { localStorage.removeItem(STORE_KEY); } catch { /* nothing stored */ }
    return publicState();
  }

  // ---------------------------------------------------------------- files

  async function list(body, q)
  {
    const R = repoBase();
    const p = cleanPath(q.get('path'));
    if (!signedIn())
    {
      const tree = await loadGuestTree();
      if (tree) return listFromTree(tree, p);
    }
    let data;
    try
    {
      data = await gh('GET', `${R}/contents${p ? '/' + encPath(p) : ''}?ref=${encodeURIComponent(cur().branch)}`);
    }
    catch (err)
    {
      if (err.ghStatus === 404 && !p) return { path: '', entries: [] }; // empty repository
      if (err.ghStatus === 404) throw httpError(404, 'Folder not found.');
      throw err;
    }
    if (!Array.isArray(data)) throw httpError(400, 'That path is a file, not a folder.');
    return {
      path: p,
      entries: data
        .filter((e) => e.type === 'dir' || (e.type === 'file' && !hidden(p, e.name)))
        .map((e) => ({ name: e.name, type: e.type, size: e.type === 'file' ? e.size : null })),
    };
  }

  async function files()
  {
    repoBase();
    const visible = (p) => !hidden(p.includes('/') ? 'x' : '', p.split('/').pop());
    if (!signedIn())
    {
      const tree = await loadGuestTree();
      if (tree) return { files: tree.map((f) => f.path).filter(visible) };
    }
    const head = await getHead();
    const all = await listAllFiles(head.tree);
    return { files: all.map((f) => f.path).filter(visible) };
  }

  // Last commit (date + message) for each named entry of a folder.
  async function meta(body)
  {
    repoBase();
    const dir = cleanPath(body.path);
    if (!signedIn()) return { path: dir, meta: {} }; // GitHub only gives commit dates in bulk to signed-in users
    if (!Array.isArray(body.names) || body.names.length > 1000) throw httpError(400, 'Invalid request.');
    const names = body.names.map((n) =>
    {
      const clean = cleanPath(n);
      if (!clean || clean.includes('/')) throw httpError(400, 'Invalid name.');
      return clean;
    });
    const out = {};
    for (let i = 0; i < names.length; i += 50)
    {
      const chunk = names.slice(i, i + 50);
      const variables = { owner: cur().owner, name: cur().repo, expr: 'refs/heads/' + cur().branch };
      const decl = chunk.map((n, k) => `$p${k}:String!`).join(',');
      const fields = chunk.map((n, k) =>
      {
        variables['p' + k] = dir ? dir + '/' + n : n;
        return `f${k}:history(first:1,path:$p${k}){nodes{oid committedDate messageHeadline}}`;
      }).join(' ');
      const query = `query($owner:String!,$name:String!,$expr:String!,${decl}){repository(owner:$owner,name:$name){object(expression:$expr){... on Commit{${fields}}}}}`;
      const res = await gh('POST', '/graphql', { query, variables });
      if (!res || !res.data)
      {
        throw httpError(502, 'GitHub: ' + ((res && res.errors && res.errors[0] && res.errors[0].message) || 'could not read commit dates'));
      }
      const commit = (res.data.repository && res.data.repository.object) || {};
      chunk.forEach((n, k) =>
      {
        const node = commit['f' + k] && commit['f' + k].nodes && commit['f' + k].nodes[0];
        if (node) out[n] = { date: node.committedDate, message: node.messageHeadline, sha: node.oid };
      });
    }
    return { path: dir, meta: out };
  }

  // Test hook: create a blob from base64 text. The page itself uses uploadBlob below.
  async function blob(body)
  {
    needWrite();
    const res = await gh('POST', `${repoBase()}/git/blobs`, { content: body.content, encoding: 'base64' });
    return { sha: res.sha };
  }

  function cleanMessage(msg, fallback)
  {
    if (typeof msg !== 'string' || !msg.trim()) return fallback;
    return msg.trim().slice(0, 500);
  }

  async function commit(body)
  {
    needWrite();
    if (!Array.isArray(body.changes) || !body.changes.length || body.changes.length > 1000) throw httpError(400, 'Nothing to save.');
    const byPath = new Map();
    for (const c of body.changes)
    {
      const p = cleanPath(c && c.path);
      if (!p) throw httpError(400, 'Missing file name.');
      if (typeof c.sha !== 'string' || !/^[a-f0-9]{40}$/.test(c.sha)) throw httpError(400, 'Invalid file reference.');
      byPath.set(p, { path: p, sha: c.sha });
    }
    // Only files whose content differs from the current version go into the commit.
    const wanted = [...byPath.values()];
    let summary = { added: [], updated: [] };
    const result = await commitChanges(cleanMessage(body.message, 'Upload files'), async (head) =>
    {
      let existing;
      try
      {
        existing = new Map((await listAllFiles(head.tree)).map((f) => [f.path, f.sha]));
      }
      catch (err)
      {
        if (err.status !== 422) throw err;
        return wanted; // repository too large to compare: let git work out what changed
      }
      summary = { added: [], updated: [] };
      return wanted.filter((c) =>
      {
        const old = existing.get(c.path);
        if (old === c.sha) return false;
        (old ? summary.updated : summary.added).push(c.path);
        return true;
      });
    });
    return { ...result, ...summary };
  }

  // "report.txt" -> "report (copy).txt", or "(copy 2)" and so on when that is taken.
  function copyName(src, taken)
  {
    const dir = src.includes('/') ? src.slice(0, src.lastIndexOf('/') + 1) : '';
    const base = src.slice(dir.length);
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    for (let n = 1; ; n++)
    {
      const candidate = dir + stem + (n === 1 ? ' (copy)' : ` (copy ${n})`) + ext;
      if (!taken(candidate)) return candidate;
    }
  }

  async function copy(body)
  {
    needWrite();
    const to = cleanPath(body.to);
    if (!Array.isArray(body.from) || !body.from.length || body.from.length > 500) throw httpError(400, 'Nothing to paste.');
    const sources = body.from.map(cleanPath);
    if (sources.some((s) => !s)) throw httpError(400, 'Invalid path.');
    if (sources.some((s) => to === s || to.startsWith(s + '/'))) throw httpError(400, 'A folder cannot be copied into itself.');
    const label = sources.length === 1 ? sources[0] : `${sources.length} items`;
    let summary = { added: [], updated: [] };
    const result = await commitChanges(`Copy ${label} to ${to || 'the top folder'}`, async (head) =>
    {
      const all = await listAllFiles(head.tree);
      const existing = new Map(all.map((f) => [f.path, f.sha]));
      const taken = (p) => existing.has(p) || all.some((f) => f.path.startsWith(p + '/'));
      summary = { added: [], updated: [] };
      const changes = [];
      for (const src of sources)
      {
        const hit = all.filter((f) => f.path === src || f.path.startsWith(src + '/'));
        if (!hit.length) throw httpError(404, `"${src}" no longer exists.`);
        const base = src.split('/').pop();
        let destRoot = to ? to + '/' + base : base;
        // Pasted into the folder it came from: make a copy beside the original.
        if (destRoot === src) destRoot = copyName(src, taken);
        for (const f of hit)
        {
          const dest = destRoot + f.path.slice(src.length);
          const old = existing.get(dest);
          if (old === f.sha) continue; // identical file already there
          (old ? summary.updated : summary.added).push(dest);
          changes.push({ path: dest, sha: f.sha, mode: f.mode });
        }
      }
      return changes;
    });
    return { ...result, ...summary };
  }

  async function mkdir(body)
  {
    needWrite();
    const R = repoBase();
    const p = cleanPath(body.path);
    if (!p) throw httpError(400, 'Enter a folder name.');
    const empty = await gh('POST', `${R}/git/blobs`, { content: '', encoding: 'utf-8' });
    return commitChanges(`Create folder ${p}`, async (head) =>
    {
      const all = await listAllFiles(head.tree);
      if (all.some((f) => f.path === p || f.path.startsWith(p + '/'))) throw httpError(409, 'Something with that name already exists.');
      return [{ path: `${p}/${KEEP_FILE}`, sha: empty.sha }];
    });
  }

  async function remove(body)
  {
    needWrite();
    if (!Array.isArray(body.paths) || !body.paths.length) throw httpError(400, 'Nothing selected.');
    const targets = body.paths.map(cleanPath);
    if (targets.some((p) => !p)) throw httpError(400, 'Invalid path.');
    const label = targets.length === 1 ? targets[0] : `${targets.length} items`;
    const result = await commitChanges(`Delete ${label}`, async (head) =>
    {
      const all = await listAllFiles(head.tree);
      const hit = all.filter((f) => targets.some((t) => f.path === t || f.path.startsWith(t + '/')));
      if (!hit.length) throw httpError(404, 'Nothing to delete; it may already be gone.');
      return hit.map((f) => ({ path: f.path, sha: null, mode: f.mode }));
    });
    return result;
  }

  async function rename(body)
  {
    needWrite();
    const from = cleanPath(body.from);
    const to = cleanPath(body.to);
    if (!from || !to) throw httpError(400, 'Enter a name.');
    if (from === to) throw httpError(400, 'The name is unchanged.');
    if (to.startsWith(from + '/')) throw httpError(400, 'A folder cannot be moved into itself.');
    return commitChanges(`Rename ${from} to ${to}`, async (head) =>
    {
      const all = await listAllFiles(head.tree);
      const moving = all.filter((f) => f.path === from || f.path.startsWith(from + '/'));
      if (!moving.length) throw httpError(404, 'Not found; it may have been renamed or deleted.');
      if (all.some((f) => f.path === to || f.path.startsWith(to + '/'))) throw httpError(409, 'Something with that name already exists.');
      const changes = [];
      for (const f of moving)
      {
        changes.push({ path: f.path, sha: null, mode: f.mode });
        changes.push({ path: to + f.path.slice(from.length), sha: f.sha, mode: f.mode });
      }
      return changes;
    });
  }

  // ---------------------------------------------------------------- history

  async function history(body, q)
  {
    const R = repoBase();
    const p = cleanPath(q.get('path'));
    const page = Math.max(1, Math.min(1000, parseInt(q.get('page'), 10) || 1));
    const perPage = 30;
    let query = `sha=${encodeURIComponent(cur().branch)}&per_page=${perPage}&page=${page}`;
    if (p) query += `&path=${encodeURIComponent(p)}`;
    let commits;
    try
    {
      commits = await gh('GET', `${R}/commits?${query}`);
    }
    catch (err)
    {
      if (err.ghStatus === 409 || err.ghStatus === 404) commits = []; // empty repository
      else throw err;
    }
    return {
      path: p,
      page,
      more: commits.length === perPage,
      versions: commits.map((c) => ({
        sha: c.sha,
        message: (c.commit.message || '').split('\n')[0],
        date: c.commit.author && c.commit.author.date,
        author: (c.author && c.author.login) || (c.commit.author && c.commit.author.name) || 'unknown',
        url: c.html_url,
      })),
    };
  }

  async function commitInfo(body, q)
  {
    const c = await gh('GET', `${repoBase()}/commits/${cleanRef(q.get('sha'))}`);
    return {
      sha: c.sha,
      parent: c.parents && c.parents[0] ? c.parents[0].sha : null,
      files: (c.files || []).map((f) => ({ path: f.filename, status: f.status, previousPath: f.previous_filename || null })),
    };
  }

  async function restore(body)
  {
    needWrite();
    const R = repoBase();
    const p = cleanPath(body.path);
    const ref = cleanRef(body.ref);
    if (!p) throw httpError(400, 'Missing file name.');
    let old;
    try
    {
      old = await gh('GET', `${R}/contents/${encPath(p)}?ref=${ref}`);
    }
    catch (err)
    {
      if (err.ghStatus === 404) throw httpError(404, 'That version of the file does not exist.');
      throw err;
    }
    if (Array.isArray(old) || old.type !== 'file') throw httpError(400, 'Only files can be restored.');
    return commitChanges(`Restore ${p} to version ${ref.slice(0, 7)}`, [{ path: p, sha: old.sha }]);
  }

  // ---------------------------------------------------------------- routing

  const ROUTES = {
    'GET /api/state': () => publicState(),
    'POST /api/setup/token': setupToken,
    'GET /api/setup/repos': setupRepos,
    'POST /api/setup/repo': setupRepo,
    'POST /api/disconnect': disconnect,
    'GET /api/list': list,
    'POST /api/meta': meta,
    'GET /api/files': files,
    'POST /api/blob': blob,
    'POST /api/commit': commit,
    'POST /api/copy': copy,
    'POST /api/mkdir': mkdir,
    'POST /api/delete': remove,
    'POST /api/rename': rename,
    'GET /api/history': history,
    'GET /api/commit-info': commitInfo,
    'POST /api/restore': restore,
  };

  // Same contract as the server: resolves with the JSON answer, or rejects with
  // an Error carrying "status" and "data".
  async function handle(method, url, body)
  {
    const u = new URL(url, 'http://local');
    const route = ROUTES[`${method} ${u.pathname}`];
    if (!route) throw httpError(404, 'Not found');
    if (!cfg.token) await loadGuest();
    return route(body || {}, u.searchParams);
  }

  // Raw bytes of a file, at the branch head or at one commit. Returns a fetch Response.
  async function fetchFile(p, ref)
  {
    const R = repoBase();
    const clean = cleanPath(p);
    const at = ref ? cleanRef(ref) : cur().branch;
    if (!signedIn())
    {
      // Public files come from GitHub's raw file host, which has no hourly limit for visitors.
      try
      {
        return await fetch(`${RAW}/${encodeURIComponent(guest.owner)}/${encodeURIComponent(guest.repo)}/${encPath(at)}/${encPath(clean)}`, { cache: 'no-store' });
      }
      catch
      {
        throw httpError(502, 'Could not reach GitHub. Check your internet connection.');
      }
    }
    return ghFetch('GET', `${R}/contents/${encPath(clean)}?ref=${encodeURIComponent(at)}`, undefined, {
      headers: { Accept: 'application/vnd.github.raw+json' },
    });
  }

  function readBase64(file)
  {
    return new Promise((resolve, reject) =>
    {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(',') + 1));
      reader.onerror = () => reject(new Error('Could not read the file from disk'));
      reader.readAsDataURL(file);
    });
  }

  // Uploads one file as a git blob. onProgress gets 0..1; onXhr gets the request so it can be cancelled.
  async function uploadBlob(file, onProgress, onXhr)
  {
    needWrite();
    const R = repoBase();
    if (file.size > MAX_FILE_BYTES) throw new Error('File is too large. GitHub accepts files up to 100 MB.');
    const content = await readBase64(file);
    return new Promise((resolve, reject) =>
    {
      const xhr = new XMLHttpRequest();
      onXhr(xhr);
      xhr.open('POST', `${API}${R}/git/blobs`);
      for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.responseType = 'json';
      xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) onProgress(ev.loaded / ev.total); };
      xhr.onload = () =>
      {
        const data = xhr.response || {};
        if (xhr.status >= 200 && xhr.status < 300 && data.sha) resolve(data.sha);
        else if (xhr.status === 401) reject(new Error('GitHub rejected the access token. It may be wrong, expired or revoked.'));
        else reject(new Error('GitHub: ' + (data.message || `upload failed (${xhr.status})`)));
      };
      xhr.onerror = () => reject(new Error('Could not reach GitHub. Check your internet connection.'));
      xhr.onabort = () => reject(new Error('Cancelled'));
      xhr.send(JSON.stringify({ content, encoding: 'base64' }));
    });
  }

  window.StaticBackend = { handle, fetchFile, uploadBlob };
})();
