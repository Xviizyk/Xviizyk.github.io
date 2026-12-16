(() => {
  'use strict';

  const ART_IMAGES = [
    // art sources
  ];

  let profileData = null;
  let selectedDay = null;
  let lbIndex = 0;

  const ghStats = {
    languages: [],
    langColors: new Map()
  };

  function applyTheme(theme) {
    if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }

  const savedTheme = localStorage.getItem('theme');
  if (savedTheme === 'dark' || savedTheme === 'light') applyTheme(savedTheme);
  else if (window.matchMedia('(prefers-color-scheme: dark)').matches) applyTheme('dark');

  document.querySelectorAll('.js-theme-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem('theme', next);
    });
  });

  document.querySelectorAll('.js-lang-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      i18n.toggle();
      updateDynamicTranslations();
    });
  });

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value ?? 0;
  }

  function formatRelative(dateStr) {
    if (!dateStr) return '';
    const ts = Date.parse(dateStr);
    if (Number.isNaN(ts)) return '';
    const diffSec = Math.round((ts - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(i18n.lang, { numeric: 'auto' });

    const abs = Math.abs(diffSec);
    if (abs < 60) return rtf.format(diffSec, 'second');
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
    if (abs < 31536000) return rtf.format(Math.round(diffSec / 2592000), 'month');
    return rtf.format(Math.round(diffSec / 31536000), 'year');
  }

  function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(i18n.lang === 'ru' ? 'ru-RU' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function pluralContrib(count) {
    if (i18n.lang !== 'ru') return count === 1 ? 'contribution' : 'contributions';
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return 'контрибуция';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'контрибуции';
    return 'контрибуций';
  }

  // Toast
  let toastTimer = null;
  function showToast(text) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2000);
  }

  document.querySelectorAll('[data-copy]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        showToast(i18n.t('copied'));
      } catch {
        showToast(btn.dataset.copy);
      }
    });
  });

  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.panel');

  function activateTab(name, updateHash = true) {
    const exists = Array.from(tabs).some(t => t.dataset.tab === name);
    const target = exists ? name : 'activity';

    tabs.forEach(t => {
      const active = t.dataset.tab === target;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    panels.forEach(p => {
      p.classList.toggle('active', p.dataset.panel === target);
    });

    if (updateHash) {
      history.replaceState(null, '', `#${target}`);
    }
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      activateTab(tab.dataset.tab, true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  const initialTab = location.hash.slice(1);
  if (initialTab) activateTab(initialTab, false);

  // Profile
  function fillProfile(data) {
    const bio = document.getElementById('profileBio');
    if (bio) bio.textContent = data.bio || 'Building small things for the web.';

    if (data.avatar_url) {
      const avatar = document.getElementById('avatar');
      if (avatar) avatar.src = data.avatar_url;
    }

    const joinedYear = data.created_at ? new Date(data.created_at).getFullYear() : '—';
    setText('gh-joined', joinedYear);
    setText('gh-followers', data.followers);
    setText('gh-repos-count', data.public_repos);
  }

  function renderUpdatedAt() {
    const el = document.getElementById('updatedAt');
    if (!el || !profileData?.updated_at) return;
    el.textContent = `${i18n.t('updated_at')} ${formatRelative(profileData.updated_at)}`;
  }

  function renderLanguages() {
    const bar = document.getElementById('lang-bar');
    const list = document.getElementById('lang-list');
    if (!bar || !list) return;

    const colors = ['lang-0', 'lang-1', 'lang-2', 'lang-3', 'lang-4'];
    let barHtml = '';
    let listHtml = '';

    ghStats.languages.forEach((lang, i) => {
      const color = colors[i % colors.length];
      barHtml += `<div class="lang-segment ${color}" style="width:${lang.pct}%"></div>`;
      listHtml += `
        <div class="lang-item">
          <span class="lang-dot ${color}"></span>
          <span class="lang-name">${escapeHtml(lang.name)}</span>
          <span class="lang-pct">${lang.pct}%</span>
        </div>`;
    });

    bar.innerHTML = barHtml;
    list.innerHTML = listHtml;
  }

  function prepareLanguages(languages = {}) {
    const entries = Object.entries(languages).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);

    ghStats.langColors.clear();
    ghStats.languages = total ? entries.slice(0, 5).map(([name, bytes], i) => {
      ghStats.langColors.set(name, `var(--l${i % 5})`);
      return {
        name,
        pct: ((bytes / total) * 100).toFixed(1)
      };
    }) : [];

    renderLanguages();
  }

  function renderStats(stats = {}) {
    setText('gh-stars', stats.stars);
    setText('gh-forks', stats.forks);
    setText('gh-watchers', stats.watchers);
    setText('gh-size', ((stats.size || 0) / 1024).toFixed(1) + ' MB');
    setText('gh-prs', stats.prs);
    setText('gh-issues', stats.issues);
    setText('gh-commits', stats.commits);
  }

  function calculateStreaks(days) {
    if (!days.length) return;

    let best = 0;
    let current = 0;
    let highest = 0;
    let total = 0;

    days.forEach(day => {
      total += day.count;
      highest = Math.max(highest, day.count);

      if (day.count > 0) {
        current++;
        best = Math.max(best, current);
      } else {
        current = 0;
      }
    });

    setText('streak-best', best);
    setText('streak-highest', highest);
    setText('streak-average', (total / days.length).toFixed(2));
  }

  const tooltip = document.getElementById('graphTooltip');

  function showTooltip(cell, day) {
    if (!tooltip) return;
    const rect = cell.getBoundingClientRect();
    tooltip.innerHTML = `<strong>${day.count}</strong> ${pluralContrib(day.count)} · ${escapeHtml(formatDate(day.date))}`;
    tooltip.style.left = `${rect.left + rect.width / 2}px`;
    tooltip.style.top = `${rect.top}px`;
    tooltip.classList.add('visible');
  }

  function hideTooltip() {
    tooltip?.classList.remove('visible');
  }

  function updateDayInfo() {
    const info = document.getElementById('graphDayInfo');
    if (!info) return;
    if (!selectedDay) {
      info.setAttribute('data-i18n', 'graph_click_hint');
      info.textContent = i18n.t('graph_click_hint');
      return;
    }
    info.removeAttribute('data-i18n');
    info.innerHTML = `${escapeHtml(formatDate(selectedDay.date))} — <strong>${selectedDay.count}</strong> ${pluralContrib(selectedDay.count)}`;
  }

  function highlightMatchingCommits(dateStr) {
    document.querySelectorAll('.commit-item').forEach(item => {
      const cDate = item.dataset.date?.slice(0, 10);
      item.classList.toggle('is-highlighted', Boolean(dateStr && cDate === dateStr));
    });
  }

  function renderWeekdayLabels() {
    const box = document.getElementById('graphWeekdays');
    if (!box) return;
    const labels = i18n.t('weekdays');
    box.innerHTML = labels.map(l => `<span>${escapeHtml(l)}</span>`).join('');
  }

  function loadGraph(days = []) {
    const graph = document.getElementById('graph');
    const monthsEl = document.getElementById('graphMonths');
    if (!graph) return;

    calculateStreaks(days);
    renderWeekdayLabels();

    if (!days.length) {
      graph.innerHTML = `<div class="commit-empty">${escapeHtml(i18n.t('no_commits'))}</div>`;
      if (monthsEl) monthsEl.innerHTML = '';
      return;
    }

    graph.innerHTML = '';
    if (monthsEl) monthsEl.innerHTML = '';

    const firstDate = new Date(days[0].date + 'T00:00:00');
    const leadPad = Number.isNaN(firstDate.getTime()) ? 0 : (firstDate.getDay() + 6) % 7;

    for (let i = 0; i < leadPad; i++) {
      const pad = document.createElement('span');
      pad.className = 'cell is-pad';
      pad.setAttribute('aria-hidden', 'true');
      graph.appendChild(pad);
    }

    const totalSlots = leadPad + days.length;
    const totalCols = Math.ceil(totalSlots / 7);
    const monthNames = i18n.t('months');
    const monthAtCol = new Map();

    let prevMonth = -1;
    days.forEach((day, idx) => {
      const slot = leadPad + idx;
      const col = Math.floor(slot / 7);
      const d = new Date(day.date + 'T00:00:00');
      if (!Number.isNaN(d.getTime())) {
        const m = d.getMonth();
        if (m !== prevMonth && (slot % 7 === 0 || idx === 0)) {
          monthAtCol.set(col, monthNames[m]);
          prevMonth = m;
        }
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `cell level-${day.level}`;
      cell.setAttribute('aria-label', `${day.date}: ${day.count}`);

      cell.addEventListener('mouseenter', () => showTooltip(cell, day));
      cell.addEventListener('focus', () => showTooltip(cell, day));
      cell.addEventListener('mouseleave', hideTooltip);
      cell.addEventListener('blur', hideTooltip);

      cell.addEventListener('click', () => {
        const same = selectedDay?.date === day.date;
        document.querySelectorAll('.cell.selected').forEach(el => el.classList.remove('selected'));

        if (same) {
          selectedDay = null;
          highlightMatchingCommits(null);
        } else {
          selectedDay = day;
          cell.classList.add('selected');
          highlightMatchingCommits(day.date);
        }
        updateDayInfo();
      });

      graph.appendChild(cell);
    });

    if (monthsEl) {
      for (let col = 0; col < totalCols; col++) {
        const span = document.createElement('span');
        span.className = 'graph-month-label';
        span.textContent = monthAtCol.get(col) || '';
        monthsEl.appendChild(span);
      }
    }
  }

  // Commits
  const commitList = document.getElementById('commitList');
  const recentBtn = document.getElementById('recentBtn');

  function renderCommits(items = []) {
    if (!commitList) return;

    if (!items.length) {
      commitList.innerHTML = `<li class="commit-empty">${escapeHtml(i18n.t('no_commits'))}</li>`;
      return;
    }

    commitList.innerHTML = items.map(commit => `
      <li class="commit-item" data-date="${escapeHtml(commit.date || '')}">
        <a class="commit-link" href="${escapeHtml(commit.url)}" target="_blank" rel="noopener">
          <span class="commit-icon"><span class="icon icon-commit"></span></span>
          <div class="commit-body">
            <span class="commit-repo">${escapeHtml(commit.repo)}</span>
            <span class="commit-msg">${escapeHtml(commit.message)}</span>
          </div>
          ${commit.date ? `<span class="commit-date">${escapeHtml(formatRelative(commit.date))}</span>` : ''}
          <span class="commit-ext"><span class="icon icon-external"></span></span>
        </a>
      </li>
    `).join('');
  }

  recentBtn?.addEventListener('click', () => {
    recentBtn.classList.add('spinning');
    setTimeout(() => recentBtn.classList.remove('spinning'), 600);
    selectedDay = null;
    document.querySelectorAll('.cell.selected').forEach(el => el.classList.remove('selected'));
    highlightMatchingCommits(null);
    updateDayInfo();
    loadData();
  });

  // Projects
  function buildProjectCard(repo, commits) {
    let commitHtml;

    if (commits === null) {
      commitHtml = `<li class="commit-mini-empty">${escapeHtml(i18n.t('unavailable'))}</li>`;
    } else if (!commits?.length) {
      commitHtml = `<li class="commit-mini-empty">${escapeHtml(i18n.t('no_commits'))}</li>`;
    } else {
      commitHtml = commits.map(commit => {
        const sha = (commit.sha || '').slice(0, 7);
        const message = escapeHtml((commit.commit?.message || '').split('\n')[0]);

        return `
          <li class="commit-mini">
            <a href="${escapeHtml(commit.html_url)}" target="_blank" rel="noopener">
              <span class="icon icon-commit"></span>
              <span class="commit-hash">${sha}</span>
              <span class="commit-text">${message}</span>
            </a>
          </li>`;
      }).join('');
    }

    const langColor = ghStats.langColors.get(repo.language) || 'var(--accent)';
    const descHtml = repo.description
      ? `<p class="project-desc">${escapeHtml(repo.description)}</p>`
      : '';

    return `
      <article class="project-card">
        <a class="project-head" href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener">
          <div class="project-top">
            <span class="icon icon-folder"></span>
            <h3 class="project-name">${escapeHtml(repo.name)}</h3>
            <span class="icon icon-external project-ext"></span>
          </div>
          ${descHtml}
          <div class="project-meta">
            <span><span class="project-lang-dot" style="background:${langColor}"></span>${escapeHtml(repo.language || 'code')}</span>
            <span class="num"><span class="icon icon-star"></span> ${repo.stargazers_count || 0}</span>
            ${repo.forks_count ? `<span class="num"><span class="icon icon-fork"></span> ${repo.forks_count}</span>` : ''}
            ${repo.updated_at ? `<span>${escapeHtml(formatRelative(repo.updated_at))}</span>` : ''}
          </div>
        </a>
        <ul class="commit-mini-list">${commitHtml}</ul>
      </article>`;
  }

  function loadProjects(projects = []) {
    const grid = document.getElementById('projectGrid');
    if (!grid) return;

    if (!projects.length) {
      grid.innerHTML = `<div class="commit-empty">${escapeHtml(i18n.t('no_projects'))}</div>`;
      return;
    }

    grid.innerHTML = projects.map(item => buildProjectCard(item.repo, item.commits)).join('');
  }

  // Art
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lbImg');
  const lbCounter = document.getElementById('lbCounter');

  function openLightbox(index) {
    if (!ART_IMAGES.length || !lightbox || !lbImg) return;
    lbIndex = (index + ART_IMAGES.length) % ART_IMAGES.length;
    lbImg.src = ART_IMAGES[lbIndex];
    lbImg.alt = `Art ${lbIndex + 1}`;
    if (lbCounter) lbCounter.textContent = `${lbIndex + 1} / ${ART_IMAGES.length}`;
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('lbClose')?.addEventListener('click', closeLightbox);
  document.getElementById('lbPrev')?.addEventListener('click', () => openLightbox(lbIndex - 1));
  document.getElementById('lbNext')?.addEventListener('click', () => openLightbox(lbIndex + 1));

  lightbox?.addEventListener('click', e => {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener('keydown', e => {
    if (!lightbox?.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') openLightbox(lbIndex - 1);
    if (e.key === 'ArrowRight') openLightbox(lbIndex + 1);
  });

  function loadArt() {
    const gallery = document.getElementById('artGallery');
    if (!gallery) return;

    if (!ART_IMAGES.length) {
      gallery.classList.add('empty');
      gallery.innerHTML = `
        <div class="art-empty">
          <span class="icon icon-palette" aria-hidden="true"></span>
          <span data-i18n="art_empty">${escapeHtml(i18n.t('art_empty'))}</span>
          <p class="art-empty-hint" data-i18n="art_empty_hint">${escapeHtml(i18n.t('art_empty_hint'))}</p>
        </div>`;
      return;
    }

    gallery.classList.remove('empty');
    gallery.innerHTML = ART_IMAGES.map((src, i) => `
      <button class="art-card" type="button" data-art-index="${i}" aria-label="Art ${i + 1}">
        <img src="${escapeHtml(src)}" alt="Art ${i + 1}" loading="lazy">
      </button>
    `).join('');

    gallery.querySelectorAll('[data-art-index]').forEach(btn => {
      btn.addEventListener('click', () => openLightbox(Number(btn.dataset.artIndex)));
    });
  }

  function updateDynamicTranslations() {
    renderUpdatedAt();
    updateDayInfo();
    if (profileData) {
      renderCommits(profileData.recent_commits);
      loadGraph(profileData.contributions);
      loadProjects(profileData.projects);
    }
    loadArt();
  }

  async function loadData() {
    try {
      const res = await fetch('./data.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);

      profileData = await res.json();
      if (!profileData.profile || !profileData.totals) {
        throw new Error('Invalid data.json structure');
      }

      fillProfile(profileData.profile);
      renderUpdatedAt();
      renderStats(profileData.stats || profileData.totals);
      prepareLanguages(profileData.languages);
      renderCommits(profileData.recent_commits);
      loadGraph(profileData.contributions);
      loadProjects(profileData.projects);
    } catch (err) {
      console.error('Profile loading failed:', err);
      const errMsg = escapeHtml(i18n.t('load_error'));

      if (commitList) commitList.innerHTML = `<li class="commit-empty">${errMsg}</li>`;
      const graph = document.getElementById('graph');
      const projects = document.getElementById('projectGrid');
      if (graph) graph.innerHTML = `<div class="commit-empty">${errMsg}</div>`;
      if (projects) projects.innerHTML = `<div class="commit-empty">${errMsg}</div>`;
    }
  }

  window.addEventListener('scroll', hideTooltip, { passive: true });

  loadArt();
  loadData();
})();