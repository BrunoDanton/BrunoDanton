'use strict';

const fs = require('fs');

function replaceStrict(content, target, replacement, label) {
  if (target instanceof RegExp) {
    if (!target.test(content)) {
      throw new Error(`Patch target not found: ${label}`);
    }
    return content.replace(target, replacement);
  }
  if (!content.includes(target)) {
    throw new Error(`Patch target not found: ${label}`);
  }
  return content.replace(target, replacement);
}

// Shared ignore regex for vendored, generated, third-party, lock, asset, and data dump files
const IGNORED_PATH_REGEX = String.raw`/(?:^|\/)(?:\.venv|venv|env|\.virtualenv|node_modules|site-packages|__pycache__|vendor|third[-_]?party|dist|build|out|\.next|build\s+windows|monobleedingedge|textmesh\s*pro|adventure\s+ui\s+kit|library|temp|obj|logs|usersettings|packages|projectsettings|\.vscode|\.idea|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.tox)(?:\/|$)|(?:^|\/)(?:uv\.lock|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|pipfile\.lock|cargo\.lock|composer\.lock|gemfile\.lock|github-metrics\.svg)$|\.(?:min\.(?:js|css)|bundle\.js|map|meta|unity|prefab|asset|anim|controller|mat|lighting|shadergraph|fontsettings|inputactions|uistate\.xml|csproj|sln|vcd|csv|tsv|parquet|sqlite|db|pdf|png|jpe?g|gif|ico|webp|mp3|wav|ogg|fbx|ttf|otf|woff2?)$/i`;

// ---------------------------------------------------------------------------
// 1. Patch analyzer.mjs
//    - Authenticate private repository clones safely with x-access-token
//    - Clone target branch directly via `-b <branch>` instead of broken `git branch`
//    - Stop commit loop immediately if global timeout triggers
//    - Merge language colors across repositories instead of overwriting
//    - Accumulate real code added/deleted lines and fix elapsed calculation
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/plugins/languages/analyzer/analyzer.mjs';
  let c = fs.readFileSync(file, 'utf8');

  c = replaceStrict(
    c,
    'this.results = {partial: {global: false, repositories: false}, total: 0, lines: {}, stats: {}, colors: {}, commits: 0, files: 0, missed: {lines: 0, bytes: 0, commits: 0}, elapsed: 0}',
    'this.results = {partial: {global: false, repositories: false}, total: 0, lines: {}, stats: {}, colors: {}, commits: 0, files: 0, missed: {lines: 0, bytes: 0, commits: 0}, realLines: {added: 0, deleted: 0}, elapsed: 0}',
    'analyzer.mjs: results init'
  );

  c = replaceStrict(
    c,
    `      let completed = false
      if (Number.isFinite(this.timeout.global)) {
        this.debug(\`timeout set to \${this.timeout.global}m\`)
        setTimeout(() => {
          if (!completed) {
            try {
              this.debug(\`reached maximum execution time of \${this.timeout.global}m for analysis\`)
              this.results.partial.global = true
              solve(this.results)
            }
            catch {
              //Ignore errors
            }
          }
        }, this.timeout.global * 60 * 1000)
      }
      await runner()
      completed = true
      solve(this.results)`,
    `      let completed = false
      let timer = null
      if (Number.isFinite(this.timeout.global)) {
        this.debug(\`timeout set to \${this.timeout.global}m\`)
        timer = setTimeout(() => {
          if (!completed) {
            try {
              this.debug(\`reached maximum execution time of \${this.timeout.global}m for analysis\`)
              this.results.partial.global = true
              solve(this.results)
            }
            catch {
              //Ignore errors
            }
          }
        }, this.timeout.global * 60 * 1000)
      }
      await runner()
      completed = true
      if (timer)
        clearTimeout(timer)
      solve(this.results)`,
    'analyzer.mjs: clear global timeout timer on completion'
  );

  c = replaceStrict(
    c,
    `    let url = /^https?:\\/\\//.test(repo) ? repo : \`https://github.com/\${repo}\`
    try {
      this.debug(\`cloning \${url} to \${path}\`)
      await fs.rm(path, {recursive: true, force: true})
      await fs.mkdir(path, {recursive: true})
      await git(path).clone(url, ".", ["--single-branch"]).status()
      this.debug(\`cloned \${url} to \${path}\`)
      if (branch) {
        this.debug(\`switching to branch \${branch} for \${repo}\`)
        await git(path).branch(branch)
      }
      return true
    }
    catch (error) {
      this.debug(\`failed to clone \${url} (\${error})\`)`,
    `    const displayUrl = /^https?:\\/\\//.test(repo) ? repo : \`https://github.com/\${repo}\`
    const token = process.env.INPUT_TOKEN || ""
    let url = /^https?:\\/\\//.test(repo) ? repo : (token ? \`https://x-access-token:\${token}@github.com/\${repo}\` : \`https://github.com/\${repo}\`)
    try {
      this.debug(\`cloning \${displayUrl}\${branch ? \`@\${branch}\` : ""} to \${path}\`)
      await fs.rm(path, {recursive: true, force: true})
      await fs.mkdir(path, {recursive: true})
      const cloneArgs = ["--single-branch", ...(branch ? ["-b", branch] : [])]
      await git(path).clone(url, ".", cloneArgs).status()
      this.debug(\`cloned \${displayUrl}\${branch ? \`@\${branch}\` : ""} to \${path}\`)
      return true
    }
    catch (error) {
      this.debug(\`failed to clone \${displayUrl} (\${error.message || error})\`)`,
    'analyzer.mjs: clone with auth and branch'
  );

  c = replaceStrict(
    c,
    `    for (const commit of commits) {
      elapsed = (Date.now() - start) / 1000 / 60
      if ((this.timeout.repositories) && (elapsed > this.timeout.repositories)) {
        this.results.partial.repositories = true
        this.debug(\`reached maximum execution time of \${this.timeout.repositories}m for repository analysis (\${elapsed}m elapsed)\`)
        break
      }
      try {
        const {total, files, missed, lines, stats} = await this.linguist(path, {commit, cache})
        this.results.commits++
        this.results.total += total
        this.results.files += files
        this.results.missed.lines += missed.lines
        this.results.missed.bytes += missed.bytes
        for (const language in lines) {
          if (this.categories.includes(cache.languages[language]?.type))
            this.results.lines[language] = (this.results.lines[language] ?? 0) + lines[language]
        }
        for (const language in stats) {
          if (this.categories.includes(cache.languages[language]?.type))
            this.results.stats[language] = (this.results.stats[language] ?? 0) + stats[language]
        }
      }
      catch (error) {
        this.debug(\`skipping commit \${commit.sha} (\${error})\`)
        this.results.missed.commits++
      }
      finally {
        this.results.elapsed += elapsed
        processed++
        if ((processed % 50 === 0) || (processed === commits.length))
          this.debug(\`at commit \${processed}/\${commits.length} (\${(100 * processed / commits.length).toFixed(2)}%, \${elapsed.toFixed(2)}m elapsed)\`)
      }
    }
    this.results.colors = Object.fromEntries(Object.entries(cache.languages).map(([lang, {color}]) => [lang, color]))`,
    `    for (const commit of commits) {
      if (this.results.partial.global)
        break
      elapsed = (Date.now() - start) / 1000 / 60
      if ((this.timeout.repositories) && (elapsed > this.timeout.repositories)) {
        this.results.partial.repositories = true
        this.debug(\`reached maximum execution time of \${this.timeout.repositories}m for repository analysis (\${elapsed}m elapsed)\`)
        break
      }
      try {
        const {total, files, missed, lines, stats, realLines} = await this.linguist(path, {commit, cache})
        this.results.commits++
        this.results.total += total
        this.results.files += files
        this.results.missed.lines += missed.lines
        this.results.missed.bytes += missed.bytes
        if (realLines) {
          this.results.realLines.added += realLines.added
          this.results.realLines.deleted += realLines.deleted
        }
        for (const language in lines) {
          if (this.categories.includes(cache.languages[language]?.type))
            this.results.lines[language] = (this.results.lines[language] ?? 0) + lines[language]
        }
        for (const language in stats) {
          if (this.categories.includes(cache.languages[language]?.type))
            this.results.stats[language] = (this.results.stats[language] ?? 0) + stats[language]
        }
      }
      catch (error) {
        this.debug(\`skipping commit \${commit.sha} (\${error})\`)
        this.results.missed.commits++
      }
      finally {
        processed++
        if ((processed % 50 === 0) || (processed === commits.length))
          this.debug(\`at commit \${processed}/\${commits.length} (\${(100 * processed / commits.length).toFixed(2)}%, \${elapsed.toFixed(2)}m elapsed)\`)
      }
    }
    this.results.elapsed += (Date.now() - start) / 1000 / 60
    Object.assign(this.results.colors, Object.fromEntries(Object.entries(cache.languages).map(([lang, {color}]) => [lang, color])))`,
    'analyzer.mjs: analyze loop and colors'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched analyzer.mjs successfully!');
}

// ---------------------------------------------------------------------------
// 2. Patch indepth.mjs
//    - Deduplicate repositories (prevent analyzing DietIA or collab repos twice)
//    - Disable git log --grep so other authors mentioning user are never counted
//    - Filter out bot authors, vendored, generated, lock, and Unity asset files
//    - Fix git diff trailing tab / quoted filenames (`core.quotepath=false`)
//    - Replace slow per-commit `git checkout` + full-repo `linguist(path)` with
//      fast batched single-pass `linguist` on only the user's edited files
//    - Count only programming/markup code in `total`, `files`, and `realLines`
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/plugins/languages/analyzer/indepth.mjs';
  let c = fs.readFileSync(file, 'utf8');

  // 2a. Deduplicate repositories (preferring manually specified ones with explicit branches)
  c = replaceStrict(
    c,
    `  /**Run analyzer */
  run({repositories}) {
    this.manual.repositories = repositories.filter(repo => typeof repo === "string")
    return super.run(async () => {
      await this.gpgarmor()
      for (const repository of repositories) {
        if (this.results.partial.global)
          break
        if (this.ignore(repository))
          continue
        if (await this.clone(repository)) {
          const {path, ref} = this.parse(repository)
          await this.analyze(path, {ref})
          await this.clean(path)
        }
      }
    })
  }`,
    `  /**Run analyzer */
  run({repositories}) {
    this.manual.repositories = repositories.filter(repo => typeof repo === "string")
    const ordered = [...this.manual.repositories, ...repositories.filter(repo => typeof repo !== "string")]
    const seenRepos = new Set()
    const uniqueRepositories = []
    for (const repository of ordered) {
      try {
        const {repo} = this.parse(repository)
        const key = repo.toLocaleLowerCase()
        if (seenRepos.has(key)) {
          this.debug(\`skipping duplicate repository \${repo}\`)
          continue
        }
        seenRepos.add(key)
        uniqueRepositories.push(repository)
      }
      catch (error) {
        this.debug(\`skipping invalid repository entry (\${error})\`)
      }
    }
    return super.run(async () => {
      await this.gpgarmor()
      for (const repository of uniqueRepositories) {
        if (this.results.partial.global)
          break
        if (this.ignore(repository))
          continue
        if (await this.clone(repository)) {
          const {path, ref} = this.parse(repository)
          await this.analyze(path, {ref})
          await this.clean(path)
        }
      }
    })
  }`,
    'indepth.mjs: deduplicate repositories'
  );

  // 2b. Disable git log --grep (only count commits actually authored by user)
  c = replaceStrict(
    c,
    /git log --grep=[\s\S]*?--no-merges/g,
    'true',
    'indepth.mjs: disable --grep'
  );

  // 2c. Filter out bot commits and skip unnecessary per-commit git log + gpg verify overhead
  c = replaceStrict(
    c,
    `  /**Filter commits in repository */
  async commits(path, {ref}) {
    const shas = await this.filter(path, {ref})
    const commits = []
    for (const sha of shas) {
      try {
        commits.push({
          sha,
          name: await this.shell.run(\`git log \${sha} --format="%s (authored by %an on %cI)" --max-count=1\`, {cwd: path, env: {LANG: "en_GB"}}, {log: false, debug: false, prefixed: false}),
          verified: ("verified" in this.results) ? await this.shell.run(\`git verify-commit \${sha}\`, {cwd: path, env: {LANG: "en_GB"}}, {log: false, debug: false, prefixed: false}).then(() => true).catch(() => null) : null,
          editions: await this.editions(path, {sha}),
        })
      }
      catch (error) {
        this.debug(\`skipping commit \${sha} (\${error})\`)
      }
    }
    return commits
  }`,
    `  /**Filter commits in repository */
  async commits(path, {ref}) {
    const shas = await this.filter(path, {ref})
    const commits = []
    for (const sha of shas) {
      if (this.results.partial.global)
        break
      try {
        const meta = await this.shell.run(\`git log \${sha} --format="%an <%ae>" --max-count=1\`, {cwd: path, env: {LANG: "en_GB"}}, {log: false, debug: false, prefixed: false})
        if (/\\[bot\\]|dependabot|github-actions|actions-user/i.test(meta))
          continue
        const editions = await this.editions(path, {sha})
        if (!editions.length)
          continue
        commits.push({
          sha,
          name: meta.trim(),
          verified: null,
          editions,
        })
      }
      catch (error) {
        this.debug(\`skipping commit \${sha} (\${error})\`)
      }
    }
    return commits
  }`,
    'indepth.mjs: commits filter'
  );

  // 2d. Patch editions(): core.quotepath=false, strip trailing tab, pathspec excludes, ignore regex, capture small sample
  c = replaceStrict(
    c,
    `  /**Fetch commit patch and format it by files*/
  async editions(path, {sha}) {
    const editions = []
    let edition = null
    let cursor = 0
    await this.shell.spawn("git", ["log", sha, "--format=''", "--max-count=1", "--patch"], {cwd: path, env: {LANG: "en_GB"}}, {
      debug: false,
      stdout: line => {
        try {
          //Ignore empty lines or unneeded lines
          cursor++
          if ((!/^[-+]/.test(line)) || (!line.trim().length))
            return

          //File marker
          if (this.markers.file.test(line)) {
            edition = {
              path: \`\${path}/\${line.match(this.markers.file)?.groups?.file}\`.replace(/\\\\/g, "/"),
              added: {lines: 0, bytes: 0},
              deleted: {lines: 0, bytes: 0},
            }
            editions.push(edition)
            return
          }

          //Line markers
          if ((edition) && (this.markers.line.test(line))) {
            const {op = "+", content = ""} = line.match(this.markers.line)?.groups ?? {}
            const size = Buffer.byteLength(content, "utf-8")
            edition[{"+": "added", "-": "deleted"}[op]].bytes += size
            edition[{"+": "added", "-": "deleted"}[op]].lines++
            return
          }
        }
        catch (error) {
          this.debug(\`skipping line \${sha}#\${cursor} (\${error})\`)
        }
      },
    })
    return editions
  }`,
    `  /**Fetch commit patch and format it by files*/
  async editions(path, {sha}) {
    const editions = []
    const ignoredRe = ${IGNORED_PATH_REGEX}
    let edition = null
    let cursor = 0
    const pathspecs = [
      ":!*.meta", ":!*.unity", ":!*.prefab", ":!*.asset", ":!*.anim",
      ":!*.controller", ":!*.mat", ":!*.lighting", ":!*.shadergraph",
      ":!*.fontsettings", ":!*.inputactions", ":!*.uistate.xml",
      ":!*.lock", ":!*.csv", ":!*.tsv", ":!*.vcd", ":!*.svg",
      ":!*.min.js", ":!*.min.css", ":!*.map",
    ]
    await this.shell.spawn("git", ["-c", "core.quotepath=false", "log", sha, "--format=", "--max-count=1", "--patch", "--", ".", ...pathspecs], {cwd: path, env: {LANG: "en_GB"}}, {
      debug: false,
      stdout: line => {
        try {
          cursor++
          if ((!/^[-+]/.test(line)) || (!line.trim().length))
            return

          //Reset on deleted file marker or diff header
          if (/^\\+\\+\\+\\s+\\/dev\\/null/.test(line) || /^---\\s+/.test(line)) {
            if (/^\\+\\+\\+\\s+\\/dev\\/null/.test(line))
              edition = null
            return
          }

          //File marker
          if (this.markers.file.test(line)) {
            const rawRel = (line.match(this.markers.file)?.groups?.file || "").replace(/\\t+$/, "").replace(/^"|"$/g, "").replace(/\\\\/g, "/")
            if (!rawRel || ignoredRe.test(rawRel)) {
              edition = null
              return
            }
            edition = {
              relPath: rawRel,
              path: \`\${path}/\${rawRel}\`.replace(/\\\\/g, "/"),
              added: {lines: 0, bytes: 0},
              deleted: {lines: 0, bytes: 0},
              sample: "",
            }
            editions.push(edition)
            return
          }

          //Line markers
          if ((edition) && (this.markers.line.test(line))) {
            const {op = "+", content = ""} = line.match(this.markers.line)?.groups ?? {}
            const size = Buffer.byteLength(content, "utf-8")
            edition[{"+": "added", "-": "deleted"}[op]].bytes += size
            edition[{"+": "added", "-": "deleted"}[op]].lines++
            if ((op === "+") && (edition.sample.length < 4096))
              edition.sample += \`\${content}\\n\`
            return
          }
        }
        catch (error) {
          this.debug(\`skipping line \${sha}#\${cursor} (\${error})\`)
        }
      },
    })
    return editions.filter(e => e.added.lines > 0 || e.deleted.lines > 0)
  }`,
    'indepth.mjs: editions parsing and filtering'
  );

  // 2e. Replace slow per-commit git checkout + full-repo linguist(path) with fast precomputed batched linguist
  c = replaceStrict(
    c,
    `  /**Analyze a repository */
  async analyze(path, {ref} = {}) {
    const commits = await this.commits(path, {ref})
    return super.analyze(path, {commits})
  }

  /**Run linguist against a commit and compute edited lines and bytes*/
  async linguist(path, {commit, cache}) {
    const result = {total: 0, files: 0, missed: {lines: 0, bytes: 0}, lines: {}, stats: {}}
    const edited = new Set()
    const seen = new Set()
    for (const edition of commit.editions) {
      edited.add(edition.path)

      //Guess file language with linguist (only run it once per sha)
      if ((!(edition.path in cache.files)) && (!seen.has(commit.sha))) {
        this.debug(\`language for file \${edition.path} is not in cache, running linguist at \${commit.sha}\`)
        await this.shell.run(\`git checkout \${commit.sha}\`, {cwd: path, env: {LANG: "en_GB"}}, {log: false, debug: false, prefixed: false})
        const {files: {results: files}, languages: {results: languages}} = await linguist(path)
        Object.assign(cache.files, files)
        Object.assign(cache.languages, languages)
        seen.add(commit.sha)
      }
      if (!(edition.path in cache.files))
        cache.files[edition.path] = "<unknown>"

      //Aggregate statistics
      const language = cache.files[edition.path]
      edition.language = language
      result.total += edition.added.bytes
      if (language === "<unknown>") {
        result.missed.lines += edition.added.lines
        result.missed.bytes += edition.added.bytes
      }
      else {
        result.lines[language] = (result.lines[language] ?? 0) + edition.added.lines
        result.stats[language] = (result.stats[language] ?? 0) + edition.added.bytes
      }
    }
    result.files = edited.size
    return result
  }`,
    `  /**Analyze a repository */
  async analyze(path, {ref} = {}) {
    const commits = await this.commits(path, {ref})
    // Pre-classify all unique edited files in a single batched linguist pass (no git checkout or full-repo walk)
    const sampleByRel = new Map()
    for (const commit of commits) {
      for (const edition of commit.editions) {
        if (!edition.relPath)
          continue
        const prev = sampleByRel.get(edition.relPath) || ""
        if (edition.sample && edition.sample.length > prev.length)
          sampleByRel.set(edition.relPath, edition.sample)
        else if (!sampleByRel.has(edition.relPath))
          sampleByRel.set(edition.relPath, "")
      }
    }
    this._precomputed = {files: {}, languages: {}}
    const relPaths = [...sampleByRel.keys()]
    if (relPaths.length) {
      this.debug(\`pre-classifying \${relPaths.length} unique edited files in batch\`)
      try {
        const batch = await linguist(relPaths, {fileContent: relPaths.map(() => ""), quick: true})
        Object.assign(this._precomputed.languages, batch.languages?.results ?? {})
        const ambiguous = []
        for (const rel of relPaths) {
          const full = \`\${path}/\${rel}\`.replace(/\\\\/g, "/")
          const detected = batch.files?.results?.[rel]
          const hasAlt = Boolean(batch.files?.alternatives?.[rel]?.length)
          if (hasAlt || detected === null) {
            ambiguous.push(rel)
          }
          else if (typeof detected === "string") {
            this._precomputed.files[full] = detected
          }
          else {
            this._precomputed.files[full] = "<unknown>"
          }
        }
        for (const rel of ambiguous) {
          if (this.results.partial.global)
            break
          const full = \`\${path}/\${rel}\`.replace(/\\\\/g, "/")
          const sample = sampleByRel.get(rel) || ""
          if (!sample.trim()) {
            this._precomputed.files[full] = batch.files?.results?.[rel] || "<unknown>"
            continue
          }
          try {
            const single = await linguist(rel, {fileContent: sample})
            Object.assign(this._precomputed.languages, single.languages?.results ?? {})
            this._precomputed.files[full] = single.files?.results?.[rel] || "<unknown>"
          }
          catch {
            this._precomputed.files[full] = batch.files?.results?.[rel] || "<unknown>"
          }
        }
      }
      catch (error) {
        this.debug(\`batch linguist failed (\${error}), falling back per-file\`)
      }
    }
    return super.analyze(path, {commits})
  }

  /**Run linguist against a commit and compute edited lines and bytes*/
  async linguist(path, {commit, cache}) {
    if (this._precomputed && !cache._loaded) {
      Object.assign(cache.files, this._precomputed.files)
      Object.assign(cache.languages, this._precomputed.languages)
      cache._loaded = true
    }
    const result = {total: 0, files: 0, missed: {lines: 0, bytes: 0}, realLines: {added: 0, deleted: 0}, lines: {}, stats: {}}
    const edited = new Set()
    for (const edition of commit.editions) {
      if (!(edition.path in cache.files)) {
        try {
          const single = await linguist(edition.relPath, {fileContent: edition.sample || ""})
          Object.assign(cache.languages, single.languages?.results ?? {})
          cache.files[edition.path] = single.files?.results?.[edition.relPath] || "<unknown>"
        }
        catch {
          cache.files[edition.path] = "<unknown>"
        }
      }

      //Aggregate statistics (count only real programming/markup code in total, files, and realLines)
      const language = cache.files[edition.path]
      edition.language = language
      if (language === "<unknown>") {
        result.missed.lines += edition.added.lines
        result.missed.bytes += edition.added.bytes
      }
      else if (this.categories.includes(cache.languages[language]?.type)) {
        edited.add(edition.path)
        result.total += edition.added.bytes
        result.realLines.added += edition.added.lines
        result.realLines.deleted += edition.deleted.lines
        result.lines[language] = (result.lines[language] ?? 0) + edition.added.lines
        result.stats[language] = (result.stats[language] ?? 0) + edition.added.bytes
      }
    }
    result.files = edited.size
    return result
  }`,
    'indepth.mjs: batched linguist'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched indepth.mjs successfully!');
}

// ---------------------------------------------------------------------------
// 3. Patch recent.mjs
//    - Fix uppercase username bug (`filters.text(actor.login, [this.login])`)
//    - Support GitHub's new PushEvent format (before/head without payload.commits)
//    - Fix inverted author filter (`filters.text` previously excluded the user!)
//    - Filter out vendored/generated/asset files and count only added lines
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/plugins/languages/analyzer/recent.mjs';
  let c = fs.readFileSync(file, 'utf8');

  c = replaceStrict(
    c,
    `            .filter(({actor}) => (this.account === "organization") || (this.context.mode === "repository") ? true : !filters.text(actor.login, [this.login], {debug: false}))`,
    `            .filter(({actor}) => (this.account === "organization") || (this.context.mode === "repository") ? true : actor?.login?.toLocaleLowerCase() === this.login.toLocaleLowerCase())`,
    'recent.mjs: actor login case-insensitive match'
  );

  c = replaceStrict(
    c,
    `    //Retrieve edited files and filter edited lines (those starting with +/-) from patches
    this.debug("fetching patches")
    const patches = [
      ...await Promise.allSettled(
        commits
          .flatMap(({payload}) => payload.commits)
          .filter(({committer}) => filters.text(committer?.email, this.authoring, {debug: false}))
          .map(commit => commit.url)
          .map(async commit => (await this.rest.request(commit)).data),
      ),
    ]
      .filter(({status}) => status === "fulfilled")
      .map(({value}) => value)
      .filter(({parents}) => parents.length <= 1)
      .map(({sha, commit: {message, committer}, verification, files}) => ({
        sha,
        name: \`\${message} (authored by \${committer.name} on \${committer.date})\`,
        verified: verification?.verified ?? null,
        editions: files.map(({filename, patch = ""}) => {`,
    `    //Retrieve edited files and filter edited lines from patches (supporting both legacy payload.commits and new before/head PushEvents)
    this.debug("fetching patches")
    const ignoredRe = ${IGNORED_PATH_REGEX}
    const authoringLower = this.authoring.map(a => \`\${a}\`.toLocaleLowerCase())
    const isRealAuthor = (commitObj) => {
      const login = commitObj?.author?.login?.toLocaleLowerCase() || ""
      const email = commitObj?.commit?.author?.email?.toLocaleLowerCase() || ""
      const name = commitObj?.commit?.author?.name?.toLocaleLowerCase() || ""
      if (/\\[bot\\]|dependabot|github-actions|actions-user/i.test(\`\${login} \${name} \${email}\`))
        return false
      if (login && login === this.login.toLocaleLowerCase())
        return true
      return authoringLower.some(id => id && (email === id || name === id || login === id))
    }
    const commitRequests = new Map()
    for (const event of commits) {
      const repoFull = event?.repo?.name || ""
      const [owner, repo] = repoFull.split("/")
      if (!owner || !repo)
        continue
      if (Array.isArray(event?.payload?.commits) && event.payload.commits.length) {
        for (const item of event.payload.commits) {
          if (item?.sha && item?.url)
            commitRequests.set(\`\${repoFull}@\${item.sha}\`, async () => (await this.rest.request(item.url)).data)
        }
      }
      else if (event?.payload?.head) {
        const before = event.payload.before
        const head = event.payload.head
        if (before && !/^0+$/.test(before)) {
          try {
            const {data: compared} = await this.rest.repos.compareCommitsWithBasehead({owner, repo, basehead: \`\${before}...\${head}\`})
            for (const item of (compared?.commits ?? [])) {
              if (item?.sha)
                commitRequests.set(\`\${repoFull}@\${item.sha}\`, async () => (await this.rest.repos.getCommit({owner, repo, ref: item.sha})).data)
            }
            continue
          }
          catch {
            //Fallback to head commit
          }
        }
        commitRequests.set(\`\${repoFull}@\${head}\`, async () => (await this.rest.repos.getCommit({owner, repo, ref: head})).data)
      }
    }
    const patches = [
      ...await Promise.allSettled([...commitRequests.values()].map(fn => fn())),
    ]
      .filter(({status}) => status === "fulfilled")
      .map(({value}) => value)
      .filter(c => (c?.parents?.length ?? 0) <= 1)
      .filter(c => isRealAuthor(c))
      .map(({sha, commit: {message, author}, verification, files = []}) => ({
        sha,
        name: \`\${message} (authored by \${author?.name} on \${author?.date})\`,
        verified: verification?.verified ?? null,
        editions: files.filter(({filename}) => filename && !ignoredRe.test(filename)).map(({filename, patch = ""}) => {`,
    'recent.mjs: PushEvent compare + strict authoring + file filter'
  );

  c = replaceStrict(
    c,
    `    for (const edition of commit.editions) {
      edited.add(edition.path)

      //Guess file language with linguist
      const {files: {results: files}, languages: {results: languages}, unknown} = await linguist(edition.path, {fileContent: edition.patch})
      Object.assign(cache.files, files)
      Object.assign(cache.languages, languages)
      if (!(edition.path in cache.files))
        cache.files[edition.path] = "<unknown>"

      //Aggregate statistics
      const language = cache.files[edition.path]
      edition.language = language
      const numbers = edition.patch
        .split("\\n")
        .filter(line => this.markers.line.test(line))
        .map(line => Buffer.byteLength(line.substring(1).trimStart(), "utf-8"))
      const added = numbers.reduce((a, b) => a + b, 0)
      result.total += added
      if (language === "<unknown>") {
        result.missed.lines += numbers.length
        result.missed.bytes += unknown.bytes
      }
      else {
        result.lines[language] = (result.lines[language] ?? 0) + numbers.length
        result.stats[language] = (result.stats[language] ?? 0) + added
      }
    }`,
    `    for (const edition of commit.editions) {
      //Guess file language with linguist (strip diff +/- markers so heuristics like Verilog match cleanly)
      const cleanContent = edition.patch.split("\\n").filter(l => !/^@@/.test(l)).map(l => l.replace(/^[+-]/, "")).join("\\n")
      const {files: {results: files}, languages: {results: languages}, unknown} = await linguist(edition.path, {fileContent: cleanContent})
      Object.assign(cache.files, files)
      Object.assign(cache.languages, languages)
      if (!(edition.path in cache.files))
        cache.files[edition.path] = "<unknown>"

      //Aggregate statistics (count only added lines of programming/markup code)
      const language = cache.files[edition.path]
      edition.language = language
      const numbers = edition.patch
        .split("\\n")
        .filter(line => /^\\+[^+]/.test(line) && line.trim().length > 1)
        .map(line => Buffer.byteLength(line.substring(1).trimStart(), "utf-8"))
      const added = numbers.reduce((a, b) => a + b, 0)
      if (language === "<unknown>") {
        result.missed.lines += numbers.length
        result.missed.bytes += unknown.bytes
      }
      else if (this.categories.includes(cache.languages[language]?.type)) {
        edited.add(edition.path)
        result.total += added
        result.lines[language] = (result.lines[language] ?? 0) + numbers.length
        result.stats[language] = (result.stats[language] ?? 0) + added
      }
    }`,
    'recent.mjs: count only added real code lines'
  );

  c = replaceStrict(
    c,
    `    this.results.commits = commits.length`,
    `    this.results.commits = 0`,
    'recent.mjs: avoid double counting commits'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched recent.mjs successfully!');
}

// ---------------------------------------------------------------------------
// 4. Patch lines/index.mjs
//    - Fix upstream bug: `if (data.account)` was truthy for "user", causing it
//      to enter organization mode and sum ALL other contributors' lines!
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/plugins/lines/index.mjs';
  let c = fs.readFileSync(file, 'utf8');

  c = replaceStrict(
    c,
    `    if (data.account)\n      context = {...context, mode: "organization"}`,
    `    if (data.account === "organization")\n      context = {...context, mode: "organization"}`,
    'lines/index.mjs: fix data.account === organization bug'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched lines/index.mjs successfully!');
}

// ---------------------------------------------------------------------------
// 5. Patch app/metrics/index.mjs
//    - Sync `lines` plugin totals with real filtered code lines computed by
//      `languages` indepth analyzer (includes DietIA and excludes Unity assets
//      / vendored files / other contributors)
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/app/metrics/index.mjs';
  let c = fs.readFileSync(file, 'utf8');

  c = replaceStrict(
    c,
    `    const promised = await Promise.all(pending)`,
    `    const promised = await Promise.all(pending)
    if (data.plugins?.lines && data.plugins?.languages?.indepth && data.plugins?.languages?.realLines) {
      data.plugins.lines.added = data.plugins.languages.realLines.added
      data.plugins.lines.deleted = data.plugins.languages.realLines.deleted
      console.debug(\`metrics/compute/\${login} > synced lines plugin with real indepth code lines (+\${data.plugins.lines.added} -\${data.plugins.lines.deleted})\`)
    }`,
    'metrics/index.mjs: sync lines with indepth realLines'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched metrics/index.mjs successfully!');
}

// ---------------------------------------------------------------------------
// 6. Patch languages/index.mjs
//    - Set `languages.unique` from real indepth languages instead of unfiltered
//      repo-level GitHub languages (which included Unity build/TextMeshPro langs)
// ---------------------------------------------------------------------------
{
  const file = '/metrics/source/plugins/languages/index.mjs';
  let c = fs.readFileSync(file, 'utf8');

  c = replaceStrict(
    c,
    `        Object.assign(languages, await indepth_analyzer({login, data, imports, rest, context, repositories: repositories.concat(_indepth_custom)}, {skipped, categories, timeout}))
        Object.assign(languages.colors, existingColors)`,
    `        Object.assign(languages, await indepth_analyzer({login, data, imports, rest, context, repositories: repositories.concat(_indepth_custom)}, {skipped, categories, timeout}))
        Object.assign(languages.colors, existingColors)
        const realLangCount = Object.keys(languages.stats ?? {}).length
        if (realLangCount > 0)
          languages.unique = realLangCount`,
    'languages/index.mjs: real unique language count'
  );

  fs.writeFileSync(file, c, 'utf8');
  console.log('Patched languages/index.mjs successfully!');
}
