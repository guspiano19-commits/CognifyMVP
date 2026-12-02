/* Cognify MVP: dados locais para demonstração, sem autenticação ou servidor. */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const STORE = 'cognify-user-data-v3';
  const THEME_STORE = 'cognify-theme';
  const SCENERY_STORE = 'cognify-scenery-v1';
  const DEFAULT_SCENERY = { start: '#e9d8fd', end: '#c7d2fe' };
  const LEGACY_STORES = ['educatech-mvp-v1', 'cognify-user-data-v2'];
  const ACCOUNT_STORE = 'educatech-mvp-accounts-v2';
  const SESSION_STORE = 'educatech-mvp-session';
  const initial = { role: 'student', classes: [], materials: [], completed: [], activities: [], studySessions: [] };
  // Remove the previous seeded demo dataset once; accounts and the active user remain intact.
  try { LEGACY_STORES.forEach(key => localStorage.removeItem(key)); } catch { /* Storage may be disabled by the browser. */ }
  let state;
  try { state = { ...initial, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { state = structuredClone(initial); }
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem(SESSION_STORE) || 'null'); } catch { session = null; }
  state.classes ||= structuredClone(initial.classes); state.materials ||= structuredClone(initial.materials); state.completed ||= []; state.activities ||= []; state.studySessions ||= [];
  if (!state.notificationReads || typeof state.notificationReads !== 'object' || Array.isArray(state.notificationReads)) state.notificationReads = {};
  delete state.notifications;
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { toast('Não foi possível salvar neste navegador.', 'error'); } };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getClass = id => state.classes.find(c => c.id === id);
  const accountId = account => account ? `${account.role}:${account.birthDate || account.age || ''}:${String(account.name || '').trim().toLocaleLowerCase()}` : '';
  const getVisibleClasses = () => state.role === 'teacher' ? state.classes : state.classes.filter(c => session?.classIds?.includes(c.id));
  const getVisibleActivities = () => { const classIds = new Set(getVisibleClasses().map(c => c.id)); return activityData().filter(a => state.role === 'teacher' || classIds.has(a.classId)); };
  const getTeacherActivities = () => { const teacherId = accountId(session); return getVisibleActivities().filter(activity => !activity.teacherId || activity.teacherId === teacherId); };
  const getNotificationItems = () => {
    if (!session) return [];
    if (state.role === 'teacher') {
      return getTeacherActivities().flatMap(activity => state.completed
        .filter(item => typeof item === 'object' && item.id === activity.id && item.studentId)
        .map(item => ({
          id: `submission:${activity.id}:${item.studentId}:${item.submittedAt || ''}`,
          type: 'submission',
          activity,
          title: `Nova resposta de ${item.studentName || 'um aluno'}`,
          message: `Atividade: ${activity.title}`
        })));
    }
    return getVisibleActivities().filter(activity => !isCompleted(activity.id)).map(activity => ({
      id: `activity:${activity.id}`,
      type: 'activity',
      activity,
      title: `Nova atividade: ${activity.title}`,
      message: `${activity.subject} · Prazo: ${activity.due}`
    }));
  };
  const getUnreadNotifications = () => {
    const readIds = new Set(state.notificationReads[accountId(session)] || []);
    return getNotificationItems().filter(item => !readIds.has(item.id));
  };
  function updateNotificationBadges() {
    const count = getUnreadNotifications().length;
    const label = count > 99 ? '99+' : String(count);
    ['#activity-notification-count', '#notifications-count'].forEach(selector => {
      const badge = $(selector);
      badge.textContent = label;
      badge.setAttribute('aria-label', `${count} ${count === 1 ? 'notificação' : 'notificações'}`);
      badge.classList.toggle('hidden', count === 0);
    });
  }
  function markNotificationsRead(ids = getUnreadNotifications().map(item => item.id)) {
    if (!session || !ids.length) return;
    const key = accountId(session);
    const readIds = new Set(state.notificationReads[key] || []);
    const previousCount = readIds.size;
    ids.forEach(id => readIds.add(id));
    if (readIds.size !== previousCount) {
      state.notificationReads[key] = [...readIds];
      save();
    }
    updateNotificationBadges();
  }
  const getTeacherResponseStats = (activities = getTeacherActivities()) => {
    let expected = 0, received = 0;
    activities.forEach(activity => {
      const students = getAccounts().filter(account => account.role === 'student' && account.classIds?.includes(activity.classId));
      const studentIds = new Set(students.map(accountId));
      const submitted = new Set(state.completed.filter(item => typeof item === 'object' && item.id === activity.id && studentIds.has(item.studentId)).map(item => item.studentId));
      expected += students.length;
      received += Math.min(submitted.size, students.length);
    });
    return { expected, received, pending: Math.max(0, expected - received) };
  };
  const isCompleted = id => state.completed.some(item => {
    if (typeof item === 'string') return !session && item === id;
    return item.id === id && (item.studentId ? item.studentId === accountId(session) : !session);
  });
  const localDateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const getWeekDates = () => {
    const today = new Date();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index));
  };
  const getStudyStats = () => {
    const userId = accountId(session);
    const records = userId ? state.studySessions.filter(item => item.userId === userId && Number.isFinite(item.seconds) && item.seconds > 0) : [];
    const weeks = getWeekDates();
    const weekKeys = new Set(weeks.map(localDateKey));
    const todayKey = localDateKey(new Date());
    const dailySeconds = weeks.map(date => records.filter(item => item.date === localDateKey(date)).reduce((sum, item) => sum + item.seconds, 0));
    const activeDates = new Set(records.map(item => item.date));
    let streak = 0;
    const cursor = new Date();
    if (!activeDates.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
    while (activeDates.has(localDateKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
    return {
      totalSeconds: records.reduce((sum, item) => sum + item.seconds, 0),
      weekSeconds: records.filter(item => weekKeys.has(item.date)).reduce((sum, item) => sum + item.seconds, 0),
      todaySeconds: records.filter(item => item.date === todayKey).reduce((sum, item) => sum + item.seconds, 0),
      dailySeconds,
      streak,
      weekDates: weeks
    };
  };
  const getMySubmissions = () => {
    const userId = accountId(session);
    return userId ? state.completed.filter(item => typeof item === 'object' && item.studentId === userId) : [];
  };
  const formatStudyTime = seconds => {
    const totalMinutes = Math.floor(seconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes}min` : `${totalMinutes} min`;
  };
  const initials = name => name.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  function toast(message, type = 'success') { const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = message; $('#toast-region').append(el); setTimeout(() => el.remove(), 3600); }
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.body.classList.toggle('dark-mode', dark);
    const button = $('#theme-toggle');
    button.textContent = dark ? '☀' : '☾';
    button.setAttribute('aria-label', dark ? 'Ativar modo claro' : 'Ativar modo escuro');
    button.title = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
    button.setAttribute('aria-pressed', String(dark));
    $('meta[name="theme-color"]').content = dark ? '#151a24' : '#f4f7fc';
  }
  function setTheme(theme) {
    applyTheme(theme);
    try { localStorage.setItem(THEME_STORE, theme); }
    catch { toast('O tema foi alterado, mas não foi possível salvar a preferência neste navegador.', 'error'); }
  }
  function initializeTheme() {
    let theme = 'light';
    try { theme = localStorage.getItem(THEME_STORE) === 'dark' ? 'dark' : 'light'; }
    catch { toast('Não foi possível carregar a preferência de tema deste navegador.', 'error'); }
    applyTheme(theme);
  }
  const isHexColor = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
  const blendHex = (first, second, amount) => {
    const firstRgb = [1, 3, 5].map(index => parseInt(first.slice(index, index + 2), 16));
    const secondRgb = [1, 3, 5].map(index => parseInt(second.slice(index, index + 2), 16));
    const blended = firstRgb.map((value, index) => Math.round(value * (1 - amount) + secondRgb[index] * amount));
    return `#${blended.map(value => value.toString(16).padStart(2, '0')).join('')}`;
  };
  const relativeLuminance = color => {
    const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const contrastRatio = (first, second) => {
    const values = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
    return (values[0] + .05) / (values[1] + .05);
  };
  function accessiblePaletteColor(color, background, toward) {
    if (contrastRatio(color, background) >= 4.5) return color;
    for (let amount = .05; amount <= 1; amount += .05) {
      const candidate = blendHex(color, toward, amount);
      if (contrastRatio(candidate, background) >= 4.5) return candidate;
    }
    return toward;
  }
  function applyScenery(colors, custom) {
    const midpoint = blendHex(colors.start, colors.end, .5);
    const setPaletteColor = (name, value) => document.body.style.setProperty(name, value);
    document.body.style.setProperty('--scene-start', colors.start);
    document.body.style.setProperty('--scene-end', colors.end);
    setPaletteColor('--palette-primary', colors.start);
    setPaletteColor('--palette-secondary', colors.end);
    setPaletteColor('--palette-primary-strong', accessiblePaletteColor(colors.start, '#ffffff', '#241832'));
    setPaletteColor('--palette-secondary-strong', accessiblePaletteColor(colors.end, '#ffffff', '#241832'));
    setPaletteColor('--palette-primary-bright', accessiblePaletteColor(colors.start, '#1b1924', '#ffffff'));
    setPaletteColor('--palette-secondary-bright', accessiblePaletteColor(colors.end, '#1b1924', '#ffffff'));
    setPaletteColor('--palette-primary-soft', blendHex(colors.start, '#ffffff', .88));
    setPaletteColor('--palette-secondary-soft', blendHex(colors.end, '#ffffff', .88));
    setPaletteColor('--palette-surface', blendHex(midpoint, '#ffffff', .965));
    setPaletteColor('--palette-surface-alt', blendHex(midpoint, '#ffffff', .92));
    setPaletteColor('--palette-border', blendHex(midpoint, '#ffffff', .76));
    setPaletteColor('--palette-dark-surface', blendHex(midpoint, '#211b2c', .92));
    setPaletteColor('--palette-dark-surface-alt', blendHex(midpoint, '#211b2c', .86));
    setPaletteColor('--palette-dark-border', blendHex(midpoint, '#393146', .72));
    if (custom) document.body.dataset.customScenery = 'true';
    else delete document.body.dataset.customScenery;
  }
  function updateScenery(persist = false) {
    const colors = { start: $('#scenery-color-start').value, end: $('#scenery-color-end').value };
    if (!isHexColor(colors.start) || !isHexColor(colors.end)) {
      toast('Escolha cores válidas para a paleta.', 'error');
      return;
    }
    applyScenery(colors, true);
    if (persist) {
      try { localStorage.setItem(SCENERY_STORE, JSON.stringify(colors)); }
      catch { toast('A paleta foi aplicada, mas não foi possível salvar as cores neste navegador.', 'error'); }
    }
  }
  function initializeScenery() {
    let colors = DEFAULT_SCENERY, custom = false, stored = null;
    try { stored = localStorage.getItem(SCENERY_STORE); }
    catch { toast('Não foi possível carregar as cores do cenário neste navegador.', 'error'); }
    if (stored) {
      try {
        const saved = JSON.parse(stored);
        if (isHexColor(saved?.start) && isHexColor(saved?.end)) {
          colors = { start: saved.start, end: saved.end };
          custom = true;
        } else toast('A paleta salva é inválida. Escolha novas cores para personalizar o Cognify.', 'error');
      } catch { toast('Não foi possível ler a paleta salva. Escolha novas cores para personalizar o Cognify.', 'error'); }
    }
    $('#scenery-color-start').value = colors.start;
    $('#scenery-color-end').value = colors.end;
    applyScenery(colors, custom);
  }
  function resetScenery() {
    $('#scenery-color-start').value = DEFAULT_SCENERY.start;
    $('#scenery-color-end').value = DEFAULT_SCENERY.end;
    applyScenery(DEFAULT_SCENERY, false);
    try { localStorage.removeItem(SCENERY_STORE); toast('Paleta padrão restaurada.'); }
    catch { toast('A paleta foi restaurada, mas não foi possível salvar essa preferência.', 'error'); }
  }
  function openModal(html) { $('#modal-content').innerHTML = html; $('#modal-backdrop').classList.add('open'); $('#modal-backdrop').setAttribute('aria-hidden', 'false'); setTimeout(() => $('#modal input, #modal select, #modal textarea, #modal button:not(.modal-close)')?.focus(), 0); }
  function closeModal() { $('#modal-backdrop').classList.remove('open'); $('#modal-backdrop').setAttribute('aria-hidden', 'true'); $('#modal-content').innerHTML = ''; }
  function openNotifications() {
    const notifications = getUnreadNotifications();
    const list = notifications.map(item => `<button type="button" class="notification-item" data-notification-id="${esc(item.id)}" data-notification-type="${item.type}" data-activity-id="${esc(item.activity.id)}"><strong>${esc(item.title)}</strong><small>${esc(item.message)}</small></button>`).join('');
    const message = !session
      ? 'Entre na sua conta para receber notificações.'
      : state.role === 'teacher'
        ? 'Novas respostas enviadas pelos alunos.'
        : 'Atividades novas que ainda não foram abertas.';
    openModal(`<h2 id="modal-title">Notificações</h2><p class="modal-subtitle">${notifications.length ? `${notifications.length} ${notifications.length === 1 ? 'notificação' : 'notificações'} não lidas` : message}</p><div class="notification-list">${list || empty('Tudo em dia!', message)}</div>`);
  }

  function refreshProfile() {
    const teacher = state.role === 'teacher'; document.body.classList.toggle('teacher-view', teacher);
    document.body.classList.toggle('guest-mode', !session);
    const name = session?.name || (teacher ? 'Professor(a)' : 'Visitante'), role = teacher ? 'Professora' : (session ? 'Estudante' : 'Acesso livre');
    $('#profile-name').textContent = name; $('#top-name').textContent = name; $('#profile-role').textContent = role;
    $('#profile-avatar').textContent = initials(name); $('#top-avatar').textContent = initials(name);
    $('#account-action-label').textContent = session ? 'Sair da conta' : 'Acessar conta';
    $('#logout-button').title = session ? 'Sair da conta' : 'Acessar conta';
    const today = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date());
    $('#welcome-date').textContent = today.toLocaleUpperCase('pt-BR');
    const firstName = name.trim().split(/\s+/)[0];
    $('#welcome-title').innerHTML = `${session ? 'Olá' : 'Bem-vindo(a)'}, ${esc(firstName)} <span class="wave">✳</span>`;
    $('#welcome-subtitle').textContent = teacher ? 'Suas turmas estão avançando. Veja o que precisa da sua atenção hoje.' : session ? 'Que bom ter você por aqui. Vamos aprender algo novo hoje?' : 'Explore disciplinas, materiais e ferramentas de aprendizagem sem entrar em uma conta.';
    const visibleClasses = getVisibleClasses();
    $('#stat-classes').textContent = String(visibleClasses.length).padStart(2, '0'); $('#class-count').textContent = visibleClasses.length; $('#class-count').classList.toggle('hidden', visibleClasses.length === 0);
    $('#teacher-class-count').textContent = String(state.classes.length).padStart(2, '0'); $('#teacher-material-count').textContent = state.materials.length;
    const teacherStats = $$('#view-manage .stat-value');
    [state.classes.length, 0, state.materials.length, 0].forEach((value, i) => { if (teacherStats[i]) teacherStats[i].textContent = String(value).padStart(2, '0'); });
    const gradedAttempts = state.completed.filter(item => item.objectiveCount > 0 && Number.isFinite(item.earnedPoints) && item.maxPoints > 0);
    const possiblePoints = gradedAttempts.reduce((sum, item) => sum + item.maxPoints, 0);
    const averageScore = possiblePoints ? gradedAttempts.reduce((sum, item) => sum + item.earnedPoints, 0) / possiblePoints * 10 : 0;
    const reportStats = $$('#view-reports .stat-value');
    ['0', '0%', averageScore.toFixed(1).replace('.', ','), '0'].forEach((value, i) => { if (reportStats[i]) reportStats[i].textContent = value; });
    $('#view-reports .performance-bars').innerHTML = empty('Sem dados de desempenho', 'As médias aparecerão após a turma concluir atividades.');
    $('#view-reports .difficulty-list').innerHTML = empty('Sem dados de dificuldade', 'Os assuntos serão listados quando houver respostas dos alunos.');
    updateProgressMetrics();
    const activityCounts = $$('.activity-summary strong');
    const mySubmissions = getMySubmissions();
    const myScored = mySubmissions.filter(item => item.objectiveCount > 0 && item.maxPoints > 0 && Number.isFinite(item.earnedPoints));
    const myPossiblePoints = myScored.reduce((sum, item) => sum + item.maxPoints, 0);
    const myAverage = myPossiblePoints ? myScored.reduce((sum, item) => sum + item.earnedPoints, 0) / myPossiblePoints * 10 : 0;
    [getVisibleActivities().filter(a => !isCompleted(a.id)).length, mySubmissions.length, myAverage.toFixed(1).replace('.', ',')].forEach((value, i) => { if (activityCounts[i]) activityCounts[i].textContent = String(value).padStart(i < 2 ? 2 : 0, '0'); });
    $('.activity-summary div:nth-child(3) span').textContent = 'Média (0–10)';
    const pendingTabCount = $('.activity-tab[data-activity-filter="pending"] span');
    if (pendingTabCount) pendingTabCount.textContent = getVisibleActivities().filter(a => !isCompleted(a.id)).length;
    updateNotificationBadges();
    $$('.nav-item').forEach(b => b.classList.remove('active'));
    renderDashboard(); renderClasses(); renderMaterials(); renderActivities(); renderTeacherClasses(); renderPublishOptions();
  }
  const subjectTheme = name => /física/i.test(name) ? 'physics' : /química/i.test(name) ? 'chem' : /biologia/i.test(name) ? 'bio' : 'math';
  const iconFor = theme => ({ math: '∑', physics: '◈', chem: '⚗', bio: '❋' })[theme] || '▤';
  const typeInfo = type => ({ PDF: ['PDF', 'pdf', 'thumb-blue'], Videoaula: ['▶', 'video', 'thumb-purple'], Apresentação: ['PPT', 'ppt', 'thumb-peach'], Imagem: ['IMG', 'doc', 'thumb-green'], Link: ['↗', 'doc', 'thumb-blue'], Exercício: ['DOC', 'doc', 'thumb-purple'] })[type] || ['DOC', 'doc', 'thumb-blue'];
  function getClassProgress(classroom) {
    const activities = activityData().filter(activity => activity.classId === classroom.id);
    if (!activities.length) return Number(classroom.progress) || 0;
    if (state.role === 'teacher') {
      const { expected, received } = getTeacherResponseStats(activities);
      return expected ? Math.round(received / expected * 100) : 0;
    }
    const done = activities.filter(activity => isCompleted(activity.id)).length;
    return Math.round(done / activities.length * 100);
  }
  function updateDashboardMetrics() {
    const study = getStudyStats();
    const submissions = getMySubmissions();
    const ownActivities = state.role === 'teacher' ? getTeacherActivities() : getVisibleActivities();
    const completedIds = new Set(submissions.map(item => item.id));
    const done = ownActivities.filter(activity => completedIds.has(activity.id)).length;
    let pending = ownActivities.length - done;
    let completionPercent = ownActivities.length ? Math.round(done / ownActivities.length * 100) : 0;
    if (state.role === 'teacher') {
      const stats = getTeacherResponseStats(ownActivities);
      pending = stats.pending;
      completionPercent = stats.expected ? Math.round(stats.received / stats.expected * 100) : 0;
      $('#stat-pending-label').textContent = 'Respostas pendentes';
      $('#stat-pending-note').textContent = 'Respostas que faltam chegar';
    } else {
      $('#stat-pending-label').textContent = 'Atividades pendentes';
      $('#stat-pending-note').textContent = pending ? 'Fique de olho nos prazos' : 'Tudo em dia';
    }
    const classCount = getVisibleClasses().length;
    $('#stat-classes').textContent = String(classCount).padStart(2, '0');
    $('#stat-class-note').textContent = String(classCount);
    $('#stat-pending').textContent = String(pending).padStart(2, '0');
    $('#activity-pending-count').textContent = String(pending);
    $('#stat-pending-progress').style.width = `${completionPercent}%`;
    const totalMinutes = Math.floor(study.totalSeconds / 60);
    $('#stat-study-time').innerHTML = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}<span class="stat-unit">h</span> ${String(totalMinutes % 60).padStart(2, '0')}<span class="stat-unit">m</span>`;
    $('#stat-study-week').textContent = formatStudyTime(study.weekSeconds);
    $('#stat-study-streak').innerHTML = `${String(study.streak).padStart(2, '0')} <span class="streak-fire">✦</span>`;
    $('#streak-note').textContent = study.streak === 1 ? 'dia consecutivo' : 'dias consecutivos';
    $('#streak-dots').textContent = study.dailySeconds.map(seconds => seconds > 0 ? '●' : '○').join('');
    $('#dashboard-xp').textContent = state.role === 'teacher' ? `${getTeacherResponseStats(ownActivities).received} respostas` : `${getEarnedXp(submissions)} XP`;
    $('#dashboard-daily-goal').textContent = `Meta diária: ${Math.min(100, Math.floor(study.todaySeconds / 3600 * 100))}%`;
    const goalPercent = Math.min(100, Math.round(study.weekSeconds / (15 * 60 * 60) * 100));
    $('#weekly-goal-percent').innerHTML = `${goalPercent}<span>%</span>`;
    $('#weekly-goal-title').textContent = goalPercent >= 100 ? 'Meta semanal alcançada!' : goalPercent > 0 ? 'Você está avançando!' : 'Sua meta começa aqui';
    $('#weekly-goal-copy').textContent = goalPercent >= 100 ? 'Parabéns por completar sua meta de 15h.' : `Faltam ${formatStudyTime(Math.max(0, 15 * 60 * 60 - study.weekSeconds))} para atingir sua meta semanal.`;
    $('#weekly-goal-tag').textContent = goalPercent >= 100 ? '✓ Meta concluída' : 'Meta de 15h por semana';
    $('#weekly-goal-current').textContent = formatStudyTime(study.weekSeconds);
    $('#weekly-goal-progress').style.width = `${goalPercent}%`;
    const ring = $('.goal-ring');
    ring.style.background = `conic-gradient(var(--blue) ${goalPercent}%, var(--line) ${goalPercent}% 100%)`;
    $('.stat-mini-bars').querySelectorAll('i').forEach((bar, index) => {
      const seconds = study.dailySeconds[index % 7] || 0;
      bar.style.height = `${Math.max(14, Math.min(100, Math.round(seconds / 3600 * 100)))}%`;
    });
    const maxDaily = Math.max(...study.dailySeconds, 60);
    const points = study.dailySeconds.map((seconds, index) => `${Math.round(index / 6 * 170)},${26 - Math.round(seconds / maxDaily * 22)}`);
    $('#study-sparkline').setAttribute('d', `M${points.join(' L')}`);
    $('#study-week-days').querySelectorAll('span').forEach((day, index) => {
      day.textContent = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'][index];
      day.title = `${study.weekDates[index].toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}: ${formatStudyTime(study.dailySeconds[index])}`;
      day.style.color = study.dailySeconds[index] > 0 ? 'var(--green)' : '';
    });
  }
  function getEarnedXp(submissions = getMySubmissions()) {
    return submissions.reduce((total, item) => {
      const activity = activityData().find(candidate => candidate.id === item.id);
      const openAnswers = (activity?.questions || []).filter((question, index) => question.type === 'open' && String(item.answers?.[index] || '').trim()).length;
      return total + Math.max(0, Number(item.correctCount) || 0) * 100 + openAnswers * 20;
    }, 0);
  }
  function updateProgressMetrics() {
    const teacher = state.role === 'teacher';
    const activities = teacher ? getTeacherActivities() : getVisibleActivities();
    const submissions = getMySubmissions();
    const completedIds = new Set(submissions.map(item => item.id));
    let completedCount = activities.filter(activity => completedIds.has(activity.id)).length;
    let totalCount = activities.length;
    let description = `${completedCount} de ${totalCount} atividades concluídas`;
    if (teacher) {
      const responseStats = getTeacherResponseStats(activities);
      completedCount = responseStats.received;
      totalCount = responseStats.expected;
      description = `${completedCount} de ${totalCount} respostas recebidas`;
      $('#view-progress .xp-card .aside-eyebrow').textContent = 'RESPOSTAS DA TURMA';
      $('#view-progress .xp-card p').textContent = totalCount ? `${responseStats.pending} respostas ainda pendentes` : 'Publique atividades para acompanhar as respostas.';
      $('#view-progress .level-pill').textContent = 'Acompanhamento das turmas';
    } else {
      $('#view-progress .xp-card .aside-eyebrow').textContent = 'SEUS PONTOS';
    }
    const percent = totalCount ? Math.round(completedCount / totalCount * 100) : 0;
    const xp = getEarnedXp(submissions), level = Math.floor(xp / 500) + 1, levelProgress = xp % 500;
    const study = getStudyStats();
    $('#view-progress .progress-hero-row strong').innerHTML = `${percent}<span>%</span>`;
    $('#view-progress .progress-bar i').style.width = `${percent}%`;
    $('#view-progress .progress-hero small').textContent = description;
    $('#view-progress .xp-card > strong').innerHTML = teacher ? `${completedCount} <small>respostas</small>` : `${xp.toLocaleString('pt-BR')} <small>XP</small>`;
    if (!teacher) {
      $('#view-progress .xp-card p').textContent = `${500 - levelProgress} XP para o próximo nível`;
      $('#view-progress .level-pill').textContent = `Nível ${level} · ${level === 1 ? 'Iniciante' : level < 5 ? 'Explorador' : 'Especialista'}`;
    }
    $('#view-progress .xp-bar i').style.width = `${percent}%`;
    const achievements = [];
    if (completedCount > 0) achievements.push(teacher ? '<div class="achievement"><span class="achievement-medal medal-gold">★</span><span><b>Turma em ação</b><small>Recebeu respostas dos alunos</small></span><time>Em andamento</time></div>' : '<div class="achievement"><span class="achievement-medal medal-gold">★</span><span><b>Primeiro passo</b><small>Concluiu sua primeira atividade</small></span><time>Conquistada</time></div>');
    if (!teacher && study.streak >= 5) achievements.push('<div class="achievement"><span class="achievement-medal medal-blue">✦</span><span><b>Foco total</b><small>Estudou 5 dias seguidos</small></span><time>Conquistada</time></div>');
    $('#view-progress .achievement-list').innerHTML = achievements.join('') || empty('Ainda sem conquistas', 'Conclua atividades ou mantenha uma sequência de estudos para desbloquear conquistas.');
    const chart = $('#weekly-chart');
    if (chart) {
      const days = study.weekDates.map((date, index) => `<div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;flex:1;height:100%;font-size:11px;color:var(--muted)" title="${date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}: ${formatStudyTime(study.dailySeconds[index])}"><i style="display:block;width:60%;min-height:3px;height:${Math.max(3, Math.round(study.dailySeconds[index] / Math.max(...study.dailySeconds, 60) * 100))}%;border-radius:8px 8px 2px 2px;background:var(--blue)"></i><span>${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'][index]}</span></div>`).join('');
      chart.innerHTML = `<div style="display:flex;align-items:flex-end;gap:10px;height:100%;min-height:110px">${days}</div>`;
    }
  }
  function renderDashboard() {
    const classes = getVisibleClasses();
    const classIds = new Set(classes.map(c => c.id));
    $('#dashboard-class-list').innerHTML = classes.slice(0, 4).map(c => { const progress = getClassProgress(c); return `<div class="class-row dashboard-row-action" data-open-class="${esc(c.id)}" tabindex="0" role="link" aria-label="Abrir disciplina ${esc(c.name)}" style="cursor:pointer"><span class="subject-icon subject-${c.theme}">${iconFor(c.theme)}</span><span class="class-row-copy"><strong>${esc(c.name)}</strong><small>${esc(c.teacher)} · ${esc(c.details)}</small></span><span class="class-percent">${progress}%</span><span class="class-track"><i style="width:${progress}%"></i></span><span class="row-arrow">›</span></div>`; }).join('') || empty(state.role === 'teacher' ? 'Nenhuma disciplina criada' : 'Nenhuma disciplina ainda', state.role === 'teacher' ? 'Crie uma disciplina para organizar suas turmas e publicar conteúdos.' : 'Explore disciplinas ou entre com o código do professor para acessar uma sala.');
    const activities = (state.role === 'teacher' ? getTeacherActivities() : getVisibleActivities()).filter(a => state.role === 'teacher' || !isCompleted(a.id)).slice(0, 3);
    $('#upcoming-list').innerHTML = activities.map(a => {
      if (state.role === 'teacher') {
        const responses = getTeacherResponseStats([a]).received;
        return `<div class="upcoming-row dashboard-row-action" data-activity-records="${esc(a.id)}" tabindex="0" role="button" aria-label="Ver respostas da atividade ${esc(a.title)}" style="cursor:pointer"><span class="activity-icon">☷</span><span class="upcoming-copy"><strong>${esc(a.title)}</strong><small>${esc(a.subject)} · ${responses} respostas recebidas</small></span><span class="due-tag">Ver registros →</span></div>`;
      }
      return `<div class="upcoming-row dashboard-row-action" data-activity="${esc(a.id)}" tabindex="0" role="button" aria-label="Abrir atividade ${esc(a.title)}" style="cursor:pointer"><span class="date-box ${a.due === 'Hoje' || a.due === 'Amanhã' ? 'due-soon' : ''}"><b>${esc(a.day)}</b><small>${esc(a.month)}</small></span><span class="upcoming-copy"><strong>${esc(a.title)}</strong><small>${esc(a.subject)} · ${esc(a.time)}</small></span><span class="due-tag">${esc(a.due)}</span></div>`;
    }).join('') || empty('Nenhuma atividade ainda', 'As atividades publicadas aparecerão aqui.');
    $('#recent-materials').innerHTML = state.materials.filter(m => state.role === 'teacher' || classIds.has(m.classId)).slice(0, 3).map(m => materialRow(m)).join('') || empty('Ainda sem materiais', 'Seus materiais aparecerão aqui.');
    updateDashboardMetrics();
  }
  const activityData = () => state.activities || [];
  function renderClasses(query = '') {
    const filtered = getVisibleClasses().filter(c => `${c.name} ${c.teacher} ${c.details}`.toLowerCase().includes(query.toLowerCase()));
    $('#classes-grid').innerHTML = filtered.map(c => `<article class="class-card" data-open-class="${esc(c.id)}"><div class="class-cover cover-${c.theme}"><span class="cover-tag">SALA DE AULA</span><span class="subject-icon">${iconFor(c.theme)}</span></div><div class="class-card-body"><h3>${esc(c.name)}</h3><p>${esc(c.teacher)} · ${esc(c.details)}</p><div class="class-card-footer"><span>♙ ${c.students} alunos</span><span>${state.materials.filter(m => m.classId === c.id).length} materiais</span><strong>Abrir sala →</strong></div></div></article>`).join('') || empty('Nenhuma disciplina encontrada', 'Tente outra busca ou crie uma disciplina.');
  }
  function materialRow(m) { const [label, typeClass] = typeInfo(m.type); const c = getClass(m.classId); return `<div class="material-row dashboard-row-action" data-view="materials" tabindex="0" role="link" aria-label="Abrir materiais: ${esc(m.title)}" style="cursor:pointer"><span class="file-icon file-${typeClass}">${label}</span><span class="material-row-copy"><strong>${esc(m.title)}</strong><small>${esc(c?.name || 'Material')} · ${esc(m.type)}</small></span><span class="material-time">${esc(m.date)}</span></div>`; }
  function renderMaterials() {
    const filter = $('#material-filter'); const prior = filter.value;
    filter.innerHTML = '<option value="all">Todas as disciplinas</option>' + state.classes.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    if ([...filter.options].some(o => o.value === prior)) filter.value = prior;
    const q = ($('#material-search')?.value || '').toLowerCase(), cls = filter.value;
    const visibleClassIds = new Set(getVisibleClasses().map(c => c.id));
    const list = state.materials.filter(m => (state.role === 'teacher' || visibleClassIds.has(m.classId)) && (cls === 'all' || m.classId === cls) && `${m.title} ${m.description} ${getClass(m.classId)?.name || ''}`.toLowerCase().includes(q));
    $('#material-count').textContent = `${list.length} ${list.length === 1 ? 'material' : 'materiais'}`;
    $('#material-grid').innerHTML = list.map(m => { const c = getClass(m.classId), [label, , thumb] = typeInfo(m.type); return `<article class="material-card"><div class="material-thumb ${thumb}"><span>${label}</span><i>▤</i></div><div class="material-info"><span class="material-subject">${esc(c?.name || 'Material')}</span><h3>${esc(m.title)}</h3><p>${esc(m.description)}</p><div class="material-meta"><span>◷ ${esc(m.date)}</span><span>${esc(m.author || 'Cognify')}</span></div>${state.role==='teacher'?`<div class="material-controls"><button data-edit-material="${esc(m.id)}">Editar</button><button data-delete-material="${esc(m.id)}">Excluir</button></div>`:''}</div></article>`; }).join('') || empty('Nenhum material encontrado', 'Tente mudar sua busca ou filtro.');
  }
  function renderActivities(which = $('.activity-tab.active')?.dataset.activityFilter || 'pending') {
    if (state.role === 'teacher') {
      $('#activity-page-title').textContent = 'Acompanhamento de atividades';
      $('#activity-page-subtitle').textContent = 'Veja quem respondeu, confira os acertos e acompanhe cada turma.';
      renderTeacherActivityRecords();
      return;
    }
    $('#activity-page-title').textContent = 'Atividades';
    $('#activity-page-subtitle').textContent = 'Pratique o que aprendeu e acompanhe seus resultados.';
    $('#activity-summary-label-one').textContent = 'Pendentes';
    $('#activity-summary-label-two').textContent = 'Concluídas';
    $('#activity-summary-label-three').textContent = 'Média geral';
    $('#teacher-activity-records').hidden = true;
    $$('.activity-tabs, #activity-list').forEach(element => { element.hidden = false; });
    const list = getVisibleActivities().map(a => ({ ...a, done: isCompleted(a.id) }));
    const shown = list.filter(a => which === 'all' || (which === 'completed' ? a.done : !a.done));
    $('#activity-list').innerHTML = shown.map(a => `<article class="activity-card ${a.done ? 'completed' : ''}"><span class="activity-icon">${a.done ? '✓' : '☷'}</span><span class="activity-copy"><strong>${esc(a.title)}</strong><small>${esc(a.subject)} · ${esc(a.time)}${a.maxPoints > 0 ? ` · Vale ${Number(a.maxPoints).toFixed(2).replace('.', ',')} pts` : ''}${a.done ? ' · Concluída' : ''}</small></span><span class="activity-due">${a.done ? 'Concluída' : `◷ ${a.due}`}</span><button data-activity="${a.id}">${a.done ? 'Ver resultado' : 'Começar →'}</button></article>`).join('') || empty(which === 'completed' ? 'Você ainda não concluiu atividades' : 'Tudo em dia!', which === 'completed' ? 'Conclua uma atividade para ver seu histórico.' : 'Nenhuma atividade pendente no momento.');
    const records = state.completed.filter(item => typeof item === 'object' && item.studentId === accountId(session));
    $('#activity-pending-count').textContent = list.filter(a => !isCompleted(a.id)).length;
    $('#activity-completed-count').textContent = records.length;
    const gradedRecords = records.filter(item => Number.isFinite(item.score));
    $('#activity-average-count').textContent = `${gradedRecords.length ? Math.round(gradedRecords.reduce((total, item) => total + item.score, 0) / gradedRecords.length) : 0}%`;
  }
  function renderTeacherActivityRecords() {
    const activities = getTeacherActivities();
    const recordsFor = activity => state.completed.filter(item => typeof item === 'object' && item.id === activity.id && item.studentId);
    const submissions = activities.flatMap(recordsFor);
    const gradedSubmissions = submissions.filter(item => Number.isFinite(item.score));
    const perfect = submissions.filter(item => item.objectiveCount > 0 && item.correctCount === item.objectiveCount).length;
    $('#activity-pending-count').textContent = activities.length;
    $('#activity-completed-count').textContent = submissions.length;
    $('#activity-average-count').textContent = `${gradedSubmissions.length ? Math.round(gradedSubmissions.reduce((total, item) => total + item.score, 0) / gradedSubmissions.length) : 0}%`;
    $('#activity-summary-label-one').textContent = 'Atividades publicadas';
    $('#activity-summary-label-two').textContent = 'Respostas recebidas';
    $('#activity-summary-label-three').textContent = submissions.length ? `${perfect} com 100% de acertos` : 'Média de acertos';
    $('.activity-tabs').hidden = true;
    $('#activity-list').hidden = true;
    const target = $('#teacher-activity-records');
    target.hidden = false;
    target.innerHTML = activities.map(activity => {
      const records = recordsFor(activity);
      const className = getClass(activity.classId)?.name || activity.subject;
      const correct = records.filter(record => record.objectiveCount > 0 && record.correctCount === record.objectiveCount).length;
      return `<article class="teacher-activity-card"><div class="teacher-activity-copy"><strong>${esc(activity.title)}</strong><span>${esc(className)} · ${esc(activity.time || '')}</span></div><div class="teacher-activity-count"><strong>${records.length}</strong><span>respostas</span></div><div class="teacher-activity-count"><strong>${correct}</strong><span>acertaram tudo</span></div><button class="button button-secondary" data-activity-records="${esc(activity.id)}">Ver registros</button></article>`;
    }).join('') || empty('Nenhuma atividade publicada', 'Crie uma atividade para acompanhar as respostas dos alunos.');
  }
  function openActivityRecords(id) {
    if (state.role !== 'teacher') return;
    const activity = getTeacherActivities().find(item => item.id === id);
    if (!activity) { toast('Não foi possível encontrar esta atividade.', 'error'); return; }
    markNotificationsRead(getUnreadNotifications().filter(item => item.type === 'submission' && item.activity.id === id).map(item => item.id));
    const records = state.completed.filter(item => typeof item === 'object' && item.id === id && item.studentId);
    const questions = activity.questions || [];
    const markup = records.map(record => {
      const submittedAt = record.submittedAt ? new Date(record.submittedAt) : null;
      const date = submittedAt && !Number.isNaN(submittedAt.getTime()) ? submittedAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data não registrada';
      const answers = questions.map((question, index) => {
        const answer = record.answers?.[index] || 'Sem resposta';
        const isCorrect = question.type !== 'open' && answer === question.answer;
        return `<li><b>Questão ${index + 1} · ${question.type === 'open' ? 'Resposta aberta' : isCorrect ? 'Correta' : 'Incorreta'}</b><span>${esc(answer)}</span></li>`;
      }).join('');
      const score = record.objectiveCount > 0 ? `${record.correctCount || 0}/${record.objectiveCount} acertos · ${record.score || 0}%` : 'Respostas abertas registradas';
      return `<article class="student-submission"><header><strong>${esc(record.studentName || 'Aluno(a)')}</strong><span>${esc(score)}</span></header><time>${esc(date)}</time>${answers ? `<ol>${answers}</ol>` : ''}</article>`;
    }).join('');
    openModal(`<span class="eyebrow">${esc((getClass(activity.classId)?.name || activity.subject).toLocaleUpperCase())} · REGISTROS</span><h2 id="modal-title">${esc(activity.title)}</h2><p class="modal-subtitle">${records.length} ${records.length === 1 ? 'resposta recebida' : 'respostas recebidas'}</p><div class="student-submission-list">${markup || empty('Nenhuma resposta ainda', 'Os registros aparecerão aqui quando os alunos enviarem a atividade.')}</div><div class="modal-actions"><button type="button" class="button button-primary" id="close-activity-records">Fechar</button></div>`);
    $('#close-activity-records').addEventListener('click', closeModal);
  }
  function renderClassActivities(id) {
    return activityData().filter(activity => activity.classId === id).map(activity => {
      if (state.role === 'teacher') {
        const records = state.completed.filter(item => typeof item === 'object' && item.id === activity.id && item.studentId);
        const correct = records.filter(record => record.objectiveCount > 0 && record.correctCount === record.objectiveCount).length;
        return `<div class="upcoming-row"><span class="activity-icon">☷</span><span class="upcoming-copy"><strong>${esc(activity.title)}</strong><small>${records.length} ${records.length === 1 ? 'resposta' : 'respostas'} · ${correct} com 100% de acertos</small></span><button class="text-link" data-activity-records="${esc(activity.id)}">Ver registros</button></div>`;
      }
      return `<div class="upcoming-row"><span class="activity-icon">☷</span><span class="upcoming-copy"><strong>${esc(activity.title)}</strong><small>${isCompleted(activity.id) ? 'Concluída' : activity.due}</small></span><button class="text-link" data-activity="${esc(activity.id)}">${isCompleted(activity.id) ? 'Resultado' : 'Abrir →'}</button></div>`;
    }).join('') || empty('Sem atividades', 'As atividades publicadas vão aparecer aqui.');
  }
  function renderTeacherClasses() { $('#teacher-class-list').innerHTML = state.classes.map(c => `<div class="teacher-class-item"><span class="class-row"><span class="subject-icon subject-${c.theme}">${iconFor(c.theme)}</span><span class="class-row-copy"><strong>${esc(c.name)}</strong><small>Código: ${esc(c.code)}</small></span></span><span>♙ ${getAccounts().filter(a => a.role === 'student' && a.classIds?.includes(c.id)).length} alunos</span><span>${state.materials.filter(m => m.classId === c.id).length} materiais</span><button data-view="class-detail" data-class="${esc(c.id)}">Abrir sala →</button></div>`).join('') || empty('Crie sua primeira disciplina', 'Organize uma turma para começar.'); }
  function renderPublishOptions() { const s = $('#publish-class'); const old = s.value; s.innerHTML = '<option value="">Selecione a sala de aula</option>' + state.classes.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''); if ([...s.options].some(o => o.value === old)) s.value = old; updatePreview(); }
  const empty = (title, message) => `<div class="empty-state"><b>${esc(title)}</b>${esc(message)}</div>`;
  function showClass(id) {
    const c = getClass(id); if (!c) return;
    if (state.role !== 'teacher' && !session?.classIds?.includes(id)) { toast('Entre na sala com o código do professor para acessar este conteúdo.', 'error'); return; }
    const mats = state.materials.filter(m => m.classId === id);
    const progress = getClassProgress(c);
    $('#class-detail-content').innerHTML = `<div class="class-detail-hero class-cover cover-${c.theme}"><span class="cover-tag">SALA DE AULA · ${esc(c.code)}</span><h1>${esc(c.name)}</h1><p>${esc(c.teacher)} · ${esc(c.details)}</p></div><div class="dashboard-grid detail-grid"><section class="panel"><div class="panel-heading"><div><h2>Materiais da disciplina</h2><p>${mats.length} recursos disponíveis</p></div><button class="text-link" data-view="materials">Ver biblioteca →</button></div>${mats.map(materialRow).join('') || empty('Sem materiais ainda', 'Seu professor publicará materiais nesta sala.')}</section><section class="panel"><div class="panel-heading"><div><h2>${state.role === 'teacher' ? 'Respostas dos alunos' : 'Atividades'}</h2><p>${state.role === 'teacher' ? 'Acompanhe os resultados da turma' : 'Pratique o que aprendeu'}</p></div></div>${renderClassActivities(id)}</section></div><section class="panel class-progress-panel"><div class="panel-heading"><div><h2>Seu progresso</h2><p>Acompanhe sua jornada em ${esc(c.name)}</p></div><b>${progress}%</b></div><div class="progress-bar"><i style="width:${progress}%"></i></div></section>`;
    navigate('class-detail');
  }

  const formatPowerBase = value => value < 0 ? `(${value})` : String(value);
  const formulas = [
    { id: 'bhaskara', subject: 'Matemática', title: 'Fórmula de Bhaskara', category: 'Equações do 2º grau', expr: 'x = (−b ± √Δ) / 2a', description: 'Encontre as raízes de uma equação quadrática da forma ax² + bx + c = 0. O discriminante Δ indica quantas soluções reais existem.', vars: [['a', 'coeficiente de x² (sem unidade)'], ['b', 'coeficiente de x (sem unidade)'], ['c', 'termo independente (sem unidade)'], ['Δ', 'discriminante: b² − 4ac']], example: 'Para x² − 5x + 6 = 0: a = 1, b = −5 e c = 6. Δ = 1 e as raízes são 2 e 3.', fields: [['a', 'Coeficiente a'], ['b', 'Coeficiente b'], ['c', 'Coeficiente c']], calc: v => { const [a,b,c] = v; if (a === 0) throw Error('O coeficiente a não pode ser zero.'); const d=b*b-4*a*c; return { result: d < 0 ? 'Sem raízes reais' : d === 0 ? `${(-b/(2*a)).toFixed(3)} (raiz dupla)` : `${((-b+Math.sqrt(d))/(2*a)).toFixed(3)} e ${((-b-Math.sqrt(d))/(2*a)).toFixed(3)}`, steps: [`Δ = b² − 4ac = ${formatPowerBase(b)}² − 4·${a}·${c} = ${d}`, ...(d < 0 ? ['Como Δ < 0, a equação não possui raízes reais.'] : [`x = (−b ± √${d}) / (2·${a})`, `As raízes são ${((-b+Math.sqrt(d))/(2*a)).toFixed(3)} e ${((-b-Math.sqrt(d))/(2*a)).toFixed(3)}.`])] }; } },
    { id: 'pitagoras', subject: 'Matemática', title: 'Teorema de Pitágoras', category: 'Geometria plana', expr: 'a² + b² = c²', description: 'Relaciona os três lados de um triângulo retângulo. O quadrado da hipotenusa é igual à soma dos quadrados dos catetos.', vars: [['a', 'cateto (cm, m...)'], ['b', 'cateto (cm, m...)'], ['c', 'hipotenusa (mesma unidade)']], example: 'Com catetos de 3 cm e 4 cm: c = √(3² + 4²) = 5 cm.', fields: [['a', 'Cateto a'], ['b', 'Cateto b']], calc: v => { const [a,b]=v; return { result: `${Math.hypot(a,b).toFixed(3)}`, unit: ' (mesma unidade)', steps: [`c² = a² + b² = ${formatPowerBase(a)}² + ${formatPowerBase(b)}²`, `c = √${a*a+b*b} = ${Math.hypot(a,b).toFixed(3)}.`] }; } },
    { id: 'porcentagem', subject: 'Matemática', title: 'Cálculo de porcentagem', category: 'Razão e proporção', expr: 'P = (p / 100) × V', description: 'Calcule uma parte percentual de qualquer valor. Converta a taxa em decimal dividindo por 100 e multiplique pelo valor total.', vars: [['P', 'parte percentual (unidade do valor)'], ['p', 'taxa percentual (%)'], ['V', 'valor total (R$, kg...)']], example: '20% de R$ 150: (20 ÷ 100) × 150 = R$ 30.', fields: [['p', 'Porcentagem (%)'], ['V', 'Valor total']], calc: v => ({ result: (v[0]/100*v[1]).toFixed(2), unit: ' (unidade do valor)', steps: [`Converta a taxa: ${v[0]} ÷ 100 = ${(v[0]/100).toFixed(2)}.`, `Multiplique pelo total: ${(v[0]/100).toFixed(2)} × ${v[1]} = ${(v[0]/100*v[1]).toFixed(2)}.`] }) },
    { id: 'pa', subject: 'Matemática', title: 'Termo geral da PA', category: 'Progressões', expr: 'aₙ = a₁ + (n − 1)r', description: 'Encontre qualquer termo de uma progressão aritmética somando a razão r ao primeiro termo a₁, repetidas vezes.', vars: [['aₙ', 'termo na posição n'], ['a₁', 'primeiro termo'], ['n', 'posição desejada (sem unidade)'], ['r', 'razão da PA']], example: 'Na PA 2, 5, 8... o 10º termo é 2 + (10 − 1) × 3 = 29.', fields: [['a1', 'Primeiro termo (a₁)'], ['n', 'Posição (n)'], ['r', 'Razão (r)']], calc: v => { const [a,n,r]=v; if (!Number.isInteger(n) || n < 1) throw Error('A posição n deve ser um inteiro maior que zero.'); return { result: (a+(n-1)*r).toFixed(3), steps: [`aₙ = a₁ + (n − 1)r`, `aₙ = ${a} + (${n} − 1) × ${r}`, `aₙ = ${a+(n-1)*r}.`] }; } },
    { id: 'velocidade', subject: 'Física', title: 'Velocidade média', category: 'Cinemática', expr: 'vₘ = Δs / Δt', description: 'Mostra a distância percorrida por unidade de tempo. Use unidades compatíveis, como metros e segundos (m/s) ou quilômetros e horas (km/h).', vars: [['vₘ', 'velocidade média (m/s, km/h)'], ['Δs', 'deslocamento (m, km)'], ['Δt', 'intervalo de tempo (s, h)']], example: 'Um carro percorre 120 km em 2 h: vₘ = 120 ÷ 2 = 60 km/h.', fields: [['s', 'Deslocamento (m ou km)'], ['t', 'Tempo (s ou h)']], calc: v => { if (v[1] === 0) throw Error('O tempo precisa ser maior que zero.'); return { result: (v[0]/v[1]).toFixed(3), unit: ' (unidade de distância / tempo)', steps: [`vₘ = Δs ÷ Δt`, `vₘ = ${v[0]} ÷ ${v[1]}`, `vₘ = ${(v[0]/v[1]).toFixed(3)}.`] }; } },
    { id: 'aceleracao', subject: 'Física', title: 'Aceleração média', category: 'Cinemática', expr: 'aₘ = Δv / Δt', description: 'Mede como a velocidade varia em determinado intervalo de tempo. O resultado pode ser positivo (acelera) ou negativo (desacelera).', vars: [['aₘ', 'aceleração média (m/s²)'], ['Δv', 'variação da velocidade (m/s)'], ['Δt', 'intervalo de tempo (s)']], example: 'Se a velocidade muda 20 m/s em 4 s: aₘ = 20 ÷ 4 = 5 m/s².', fields: [['dv', 'Variação da velocidade (m/s)'], ['t', 'Tempo (s)']], calc: v => { if(v[1]===0) throw Error('O tempo precisa ser maior que zero.'); return {result:(v[0]/v[1]).toFixed(3),unit:' m/s²',steps:[`aₘ = Δv ÷ Δt`,`aₘ = ${v[0]} ÷ ${v[1]} = ${(v[0]/v[1]).toFixed(3)} m/s².`]}; } },
    { id: 'newton', subject: 'Física', title: 'Segunda Lei de Newton', category: 'Dinâmica', expr: 'F = m × a', description: 'A força resultante sobre um corpo é o produto da massa pela aceleração. A unidade de força no SI é o newton (N).', vars: [['F', 'força resultante (N)'], ['m', 'massa (kg)'], ['a', 'aceleração (m/s²)']], example: 'Uma massa de 2 kg com aceleração de 3 m/s² sofre força de 6 N.', fields: [['m', 'Massa (kg)'], ['a', 'Aceleração (m/s²)']], calc: v => ({result:(v[0]*v[1]).toFixed(3),unit:' N',steps:[`F = m × a`,`F = ${v[0]} × ${v[1]} = ${(v[0]*v[1]).toFixed(3)} N.`]}) },
    { id: 'ohm', subject: 'Física', title: 'Lei de Ohm', category: 'Eletricidade', expr: 'V = R × I', description: 'Relaciona a tensão elétrica, resistência e corrente em um circuito. As unidades são volts (V), ohms (Ω) e amperes (A).', vars: [['V', 'tensão elétrica (V)'], ['R', 'resistência elétrica (Ω)'], ['I', 'corrente elétrica (A)']], example: 'Em um resistor de 10 Ω com corrente de 2 A: V = 10 × 2 = 20 V.', fields: [['R', 'Resistência (Ω)'], ['I', 'Corrente (A)']], calc: v => ({result:(v[0]*v[1]).toFixed(3),unit:' V',steps:[`V = R × I`,`V = ${v[0]} × ${v[1]} = ${(v[0]*v[1]).toFixed(3)} V.`]}) },
    { id: 'energia', subject: 'Física', title: 'Energia cinética', category: 'Energia', expr: 'E꜀ = (m × v²) / 2', description: 'Energia associada ao movimento de um corpo. Ela cresce com a massa e com o quadrado da velocidade. No SI, é medida em joules (J).', vars: [['E꜀', 'energia cinética (J)'], ['m', 'massa (kg)'], ['v', 'velocidade (m/s)']], example: 'Um objeto de 2 kg a 3 m/s: E꜀ = 2 × 3² ÷ 2 = 9 J.', fields: [['m', 'Massa (kg)'], ['v', 'Velocidade (m/s)']], calc: v => ({result:(v[0]*v[1]**2/2).toFixed(3),unit:' J',steps:[`E꜀ = m × v² ÷ 2`,`E꜀ = ${v[0]} × ${formatPowerBase(v[1])}² ÷ 2`,`E꜀ = ${(v[0]*v[1]**2/2).toFixed(3)} J.`]}) },
    { id: 'molaridade', subject: 'Química', title: 'Concentração molar', category: 'Soluções', expr: 'C = n / V', description: 'Indica a quantidade de matéria do soluto por volume da solução. Se n está em mol e V em litros, a concentração é mol/L.', vars: [['C', 'concentração molar (mol/L)'], ['n', 'quantidade de matéria (mol)'], ['V', 'volume da solução (L)']], example: '0,5 mol dissolvidos em 2 L: C = 0,5 ÷ 2 = 0,25 mol/L.', fields: [['n', 'Quantidade (mol)'], ['V', 'Volume (L)']], calc: v => {if(v[1]===0)throw Error('O volume precisa ser maior que zero.');return {result:(v[0]/v[1]).toFixed(3),unit:' mol/L',steps:[`C = n ÷ V`,`C = ${v[0]} ÷ ${v[1]} = ${(v[0]/v[1]).toFixed(3)} mol/L.`]};} },
    { id: 'densidade', subject: 'Química', title: 'Densidade', category: 'Propriedades da matéria', expr: 'd = m / V', description: 'Relaciona a massa de uma substância ao volume que ela ocupa. Unidades comuns são g/cm³ e kg/m³.', vars: [['d', 'densidade (g/cm³, kg/m³)'], ['m', 'massa (g, kg)'], ['V', 'volume (cm³, m³)']], example: '200 g ocupam 50 cm³: d = 200 ÷ 50 = 4 g/cm³.', fields: [['m', 'Massa (g ou kg)'], ['V', 'Volume (cm³ ou m³)']], calc: v => {if(v[1]===0)throw Error('O volume precisa ser maior que zero.');return {result:(v[0]/v[1]).toFixed(3),unit:' (unidade de massa / volume)',steps:[`d = m ÷ V`,`d = ${v[0]} ÷ ${v[1]} = ${(v[0]/v[1]).toFixed(3)}.`]};} },
    { id: 'mol', subject: 'Química', title: 'Quantidade de matéria', category: 'Estequiometria', expr: 'n = m / M', description: 'Calcule quantos mols há em uma amostra usando sua massa e a massa molar da substância.', vars: [['n', 'quantidade de matéria (mol)'], ['m', 'massa da amostra (g)'], ['M', 'massa molar (g/mol)']], example: '36 g de água (M = 18 g/mol): n = 36 ÷ 18 = 2 mol.', fields: [['m', 'Massa (g)'], ['M', 'Massa molar (g/mol)']], calc: v => {if(v[1]===0)throw Error('A massa molar precisa ser maior que zero.');return {result:(v[0]/v[1]).toFixed(3),unit:' mol',steps:[`n = m ÷ M`,`n = ${v[0]} ÷ ${v[1]} = ${(v[0]/v[1]).toFixed(3)} mol.`]};} },
    { id: 'gases', subject: 'Química', title: 'Equação dos gases ideais', category: 'Físico-química', expr: 'P × V = n × R × T', description: 'Relaciona pressão, volume, quantidade de matéria e temperatura de um gás ideal. A calculadora usa unidades SI: pressão em Pa, volume em m³, temperatura em K e R = 8,314462618 Pa·m³/(mol·K).', vars: [['P', 'pressão (Pa)'], ['V', 'volume (m³)'], ['n', 'quantidade (mol)'], ['R', 'constante dos gases (Pa·m³/(mol·K))'], ['T', 'temperatura (K)']], example: 'Para isolar a pressão: P = nRT ÷ V. A calculadora usa R = 8,314462618 Pa·m³/(mol·K).', fields: [['n', 'Quantidade (mol)'], ['T', 'Temperatura (K)'], ['V', 'Volume (m³)']], calc: v => {const [n,T,V]=v; if(V===0)throw Error('O volume precisa ser maior que zero.'); const R=8.314462618, pressure=n*R*T/V; return {result:pressure.toFixed(3),unit:' Pa',steps:[`P = n × R × T ÷ V`,`P = ${n} × ${R} × ${T} ÷ ${V}`,`P = ${pressure.toFixed(3)} Pa.`]};} }
  ];
  let activeSubject = 'all';
  function renderFormulas() {
    const q = ($('#formula-search')?.value || '').toLowerCase(); const list = formulas.filter(f => (activeSubject === 'all' || f.subject === activeSubject) && `${f.title} ${f.category} ${f.description} ${f.subject}`.toLowerCase().includes(q));
    $('#formula-list').innerHTML = list.map(f => `<article class="formula-item" data-formula="${f.id}"><div class="formula-item-head" tabindex="0" role="button" aria-expanded="false"><span class="formula-subject-dot ${subjectTheme(f.subject)}"></span><span class="formula-title"><strong>${esc(f.title)}</strong><small>${esc(f.subject)} · ${esc(f.category)}</small></span><span class="formula-expression">${esc(f.expr)}</span><span class="formula-expand">⌄</span></div><div class="formula-detail"><p class="formula-description">${esc(f.description)}</p><div class="variable-list">${f.vars.map(([v,d]) => `<span class="variable-chip"><b>${esc(v)}</b> &nbsp;${esc(d)}</span>`).join('')}</div><div class="example-note"><b>Exemplo:</b> ${esc(f.example)}</div><div class="calculator"><h4>Experimente a calculadora</h4><div class="calc-fields">${f.fields.map(([key,label]) => `<label class="calc-input">${esc(label)}<input type="number" step="any" inputmode="decimal" data-calc-value="${esc(key)}" placeholder="Digite um valor"></label>`).join('')}</div><button class="button button-primary calc-action" data-calculate="${f.id}">Calcular passo a passo</button><div class="calc-result" aria-live="polite"></div></div></div></article>`).join('') || empty('Nenhuma fórmula encontrada', 'Tente outro termo ou escolha uma disciplina diferente.');
  }

  const titles = { dashboard: 'Visão geral', classes: 'Minhas disciplinas', 'class-detail': 'Sala de aula', materials: 'Materiais', formulas: 'Consultor de fórmulas', activities: 'Atividades', progress: 'Meu progresso', manage: 'Gerenciar disciplinas', publish: 'Publicar material', reports: 'Relatórios', help: 'Central de ajuda', settings: 'Configurações' };
  function navigate(view) { const target = $(`#view-${view}`); if (!target) return; const activeView = view === 'class-detail' ? 'classes' : view; $$('.view').forEach(v => v.classList.remove('active')); target.classList.add('active'); $('#breadcrumb-current').textContent = titles[view] || 'Sala de aula'; $$('.nav-item[data-view]').forEach(b => { const active = b.dataset.view === activeView; b.classList.toggle('active', active); if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false'); $('#mobile-menu').textContent = '☰'; window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function updatePreview() { const cls = getClass($('#publish-class').value), title = $('#publish-title').value.trim(), desc = $('#publish-description').value.trim(), type = $('#publish-type').value; $('#preview-subject').textContent = cls?.name || 'Selecione uma disciplina'; $('#preview-title').textContent = title || 'Título do material'; $('#preview-description').textContent = desc || 'A descrição do material aparecerá aqui.'; $('#preview-type').textContent = type; const [label, , thumb] = typeInfo(type); $('#preview-thumb').className = `material-thumb ${thumb}`; $('#preview-thumb').querySelector('span').textContent = label; }
  function updateLinkField() { const isLink = $('#publish-type').value === 'Link'; $('#link-field').classList.toggle('hidden', !isLink); $('#publish-file').disabled = isLink; $('#publish-file').closest('.upload-zone').classList.toggle('hidden', isLink); $('#publish-link').required = isLink; }

  document.addEventListener('click', e => {
    if (e.target.closest('#theme-toggle')) { setTheme(document.body.classList.contains('dark-mode') ? 'light' : 'dark'); return; }
    if (e.target.closest('#reset-scenery')) { resetScenery(); return; }
    if (e.target.closest('#visitor-cta')) { showLogin(); return; }
    if (e.target.closest('#dismiss-help-card')) { $('#sidebar-help-card').remove(); return; }
    if (e.target.closest('#notifications-button')) { openNotifications(); return; }
    const notification = e.target.closest('[data-notification-id]');
    if (notification) {
      const item = getUnreadNotifications().find(candidate => candidate.id === notification.dataset.notificationId);
      if (!item) { closeModal(); return; }
      markNotificationsRead([item.id]);
      closeModal();
      navigate('activities');
      if (item.type === 'submission') openActivityRecords(item.activity.id);
      else openActivity(item.activity.id);
      return;
    }
    const mobileSearch = e.target.closest('#global-search-wrap');
    if (mobileSearch && window.matchMedia('(max-width: 600px)').matches) { e.preventDefault(); mobileSearch.classList.add('search-open'); $('#global-search').focus(); return; }
    if (!mobileSearch) $('#global-search-wrap').classList.remove('search-open');
    const viewButton = e.target.closest('[data-view]'); if (viewButton) { if (viewButton.dataset.view === 'activities') markNotificationsRead(); if (viewButton.dataset.class && viewButton.dataset.view === 'class-detail') showClass(viewButton.dataset.class); else navigate(viewButton.dataset.view); return; }
    const classCard = e.target.closest('[data-open-class]'); if (classCard) { showClass(classCard.dataset.openClass); return; }
    if (e.target.closest('#mobile-menu')) { const opened = $('#sidebar').classList.toggle('open'); $('#mobile-menu').setAttribute('aria-expanded', String(opened)); $('#mobile-menu').textContent = opened ? '×' : '☰'; return; }
    if (e.target.closest('#mobile-scrim')) { $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false'); $('#mobile-menu').textContent = '☰'; return; }
    if (e.target.closest('#top-profile, #logout-button')) { if (session) logout(); else showLogin(); return; }
    if (e.target.closest('#modal-close') || (e.target.id === 'modal-backdrop' && !$('#modal-backdrop').classList.contains('auth-required'))) { closeModal(); return; }
    const authMode = e.target.closest('[data-auth-mode]'); if (authMode) { renderAuth(authMode.dataset.authMode, '', $('select[name="role"]', $('#auth-form')).value); return; }
    const subject = e.target.closest('[data-subject]'); if (subject) { activeSubject = subject.dataset.subject; $$('.subject-tab').forEach(t => t.classList.toggle('selected', t === subject)); renderFormulas(); return; }
    const head = e.target.closest('.formula-item-head'); if (head) { const item = head.closest('.formula-item'); item.classList.toggle('open'); head.setAttribute('aria-expanded', item.classList.contains('open')); return; }
    const calc = e.target.closest('[data-calculate]'); if (calc) { calculate(calc); return; }
    const activityRecords = e.target.closest('[data-activity-records]'); if (activityRecords) { openActivityRecords(activityRecords.dataset.activityRecords); return; }
    const af = e.target.closest('[data-activity-filter]'); if (af) { $$('.activity-tab').forEach(t => t.classList.toggle('active', t === af)); renderActivities(af.dataset.activityFilter); return; }
    const activity = e.target.closest('[data-activity]'); if (activity) { openActivity(activity.dataset.activity); return; }
    const delMaterial = e.target.closest('[data-delete-material]'); if(delMaterial){const m=state.materials.find(item=>item.id===delMaterial.dataset.deleteMaterial);if(m&&confirm(`Excluir o material “${m.title}”? Esta ação não pode ser desfeita.`)){state.materials=state.materials.filter(item=>item.id!==m.id);save();refreshProfile();toast('Material excluído.');}return;}
    const editMaterial = e.target.closest('[data-edit-material]'); if(editMaterial){openEditMaterial(editMaterial.dataset.editMaterial);return;}
    const create = e.target.closest('#create-class-button'); if (create) { openClassForm(); return; }
    if (e.target.closest('#join-class-button')) { openJoinClassForm(); return; }
    if (e.target.closest('#new-activity-button')) { openActivityForm(); return; }
    if (e.target.closest('#clear-data')) { if (confirm('Apagar todas as disciplinas, atividades, materiais e progresso deste navegador? Seu cadastro e perfil serão mantidos.')) { localStorage.removeItem(STORE); state = structuredClone(initial); state.role = session?.role || 'student'; refreshProfile(); navigate('dashboard'); toast('Tudo foi zerado. Seu perfil foi mantido.'); } return; }
    if (e.target.closest('#download-report')) { const rows = [['Indicador','Valor'],['Alunos ativos','86'],['Conclusão de atividades','78%'],['Média geral','8,4'],['Materiais acessados','342']]; const csv = '\ufeff' + rows.map(r => r.join(';')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'})); a.download = 'relatorio-cognify.csv'; a.click(); URL.revokeObjectURL(a.href); toast('Relatório CSV exportado.'); return; }
    const guide = e.target.closest('[data-help]'); if (guide) { const content = { estudantes: 'Acesse Visão geral para ver prazos e novidades. Em Minhas disciplinas, abra uma sala para consultar conteúdos. Use Atividades para praticar e Meu progresso para acompanhar sua evolução.', professores: 'Em Gerenciar disciplinas, crie uma sala para sua turma. Em Publicar material, escolha a disciplina, preencha os detalhes e confira a prévia antes de publicar.', formulas: 'Pesquise pelo nome, assunto ou disciplina. Abra uma fórmula, confira as variáveis e preencha os campos da calculadora para ver o raciocínio passo a passo.' }; openModal(`<h2>Guia rápido</h2><p class="modal-subtitle">${esc(content[guide.dataset.help])}</p><div class="modal-actions"><button class="button button-primary" id="guide-ok">Entendi</button></div>`); return; }
    if (e.target.closest('#guide-ok')) closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal-backdrop').classList.contains('auth-required')) closeModal(); if (e.key === 'Escape' && $('#sidebar').classList.contains('open')) { $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false'); $('#mobile-menu').textContent = '☰'; } if (e.target.matches('.formula-item-head') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); } if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[tabindex="0"][data-view], [tabindex="0"][data-open-class], [tabindex="0"][data-activity], [tabindex="0"][data-activity-records]')) { e.preventDefault(); e.target.click(); } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); navigate('formulas'); $('#formula-search').focus(); } });
  document.addEventListener('input', e => {
    const field = e.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const maxLength = field.maxLength >= 0 ? field.maxLength : field.matches('.calc-input input') ? 20 : field.matches('textarea[name^="q"]') ? 2000 : 0;
    if (maxLength && field.value.length > maxLength) field.value = field.value.slice(0, maxLength);
  });
  $('#modal-content').addEventListener('submit', e => e.preventDefault());
  $('#class-search').addEventListener('input', e => renderClasses(e.target.value));
  $('#class-filter').addEventListener('change', e => renderClasses(e.target.value === 'all' ? '' : e.target.value));
  $('#material-search').addEventListener('input', renderMaterials); $('#material-filter').addEventListener('change', renderMaterials);
  $('#formula-search').addEventListener('input', renderFormulas);
  ['#scenery-color-start', '#scenery-color-end'].forEach(selector => {
    $(selector).addEventListener('input', () => updateScenery());
    $(selector).addEventListener('change', () => updateScenery(true));
  });
  $('#global-search').addEventListener('keydown', e => { if (e.key === 'Enter') { const q=e.target.value.trim(); navigate('materials'); $('#material-search').value=q; renderMaterials(); } });
  $$('#publish-title, #publish-description, #publish-type, #publish-class').forEach(el => el.addEventListener('input', () => { updatePreview(); if (el.id === 'publish-description') $('#description-count').textContent = el.value.length; }));
  $('#publish-type').addEventListener('change', updateLinkField); $('#publish-class').addEventListener('change', updatePreview);
  $('#publish-file').addEventListener('change', e => { const file=e.target.files[0]; if (!file) return; const allowed=/\.(pdf|docx?|pptx?|png|jpe?g|webp)$/i; if(!allowed.test(file.name)){e.target.value='';toast('Formato não aceito. Use PDF, DOCX, PPTX ou imagem.','error');return;} if(file.size>10*1024*1024){e.target.value='';toast('O arquivo ultrapassa o limite de 10 MB.','error');return;} $('.upload-zone strong').innerHTML=`${esc(file.name)} <u>Trocar arquivo</u>`; });
  $('#publish-form').addEventListener('submit', e => {
    e.preventDefault();
    const classId = $('#publish-class').value, classroom = getClass(classId);
    const title = $('#publish-title').value.trim(), description = $('#publish-description').value.trim();
    const type = $('#publish-type').value, file = $('#publish-file').files[0], link = $('#publish-link').value.trim();
    if (state.role !== 'teacher') { toast('Somente o professor pode publicar materiais.', 'error'); return; }
    if (!classroom || !title || !description) { toast('Selecione uma sala e preencha o título e a descrição.', 'error'); return; }
    if (type === 'Link' && !/^https?:\/\//i.test(link)) { toast('Informe um endereço que comece com https:// ou http://.', 'error'); $('#publish-link').focus(); return; }
    const material = { id:`m${Date.now()}`, title, description, classId, type, date:'Agora', author:session?.name || 'Professor(a)', ...(type === 'Link' ? { url:link } : { fileName:file?.name || '' }) };
    state.materials.unshift(material);
    save();
    e.target.reset();
    $('.upload-zone strong').innerHTML = 'Arraste seu arquivo aqui ou <u>escolha um arquivo</u>';
    $('#description-count').textContent = '0';
    updateLinkField();
    updatePreview();
    refreshProfile();
    showClass(classId);
    toast(`Material publicado em “${classroom.name}”.`);
  });

  function openClassForm() { openModal(`<h2 id="modal-title">Criar disciplina</h2><p class="modal-subtitle">Cadastre uma sala de aula para seus alunos.</p><form id="class-form"><label class="field-label">Nome da disciplina <span>*</span><input name="name" required maxlength="60" placeholder="Ex.: Biologia"></label><label class="field-label">Nome do professor <span>*</span><input name="teacher" required maxlength="60" placeholder="Ex.: Prof.ª Ana Silva"></label><label class="field-label">Descrição<input name="details" maxlength="90" placeholder="Ex.: Ecologia e biodiversidade"></label><div class="modal-actions"><button type="button" class="button button-quiet" id="cancel-modal">Cancelar</button><button class="button button-primary">Criar disciplina</button></div></form>`); $('#class-form').addEventListener('submit', e => { e.preventDefault(); const fd=new FormData(e.target), name=String(fd.get('name')).trim(), theme=subjectTheme(name), c={id:`c${Date.now()}`,name,teacher:String(fd.get('teacher')).trim(),details:String(fd.get('details')).trim()||'Conteúdos e atividades',code:`${name.slice(0,3).toUpperCase()}-${new Date().getFullYear()}-${String.fromCharCode(65+state.classes.length%26)}`,students:0,progress:0,symbol:iconFor(theme),theme}; state.classes.unshift(c); save(); closeModal(); refreshProfile(); navigate('manage'); toast(`Disciplina “${name}” criada.`); }); $('#cancel-modal').addEventListener('click',closeModal); }
  function openJoinClassForm() {
    if (!session) { showLogin(); toast('Entre na sua conta de estudante para participar de uma sala.', 'error'); return; }
    if (session.role !== 'student') { toast('Esta opção está disponível para estudantes.', 'error'); return; }
    openModal(`<h2 id="modal-title">Entrar em uma sala</h2><p class="modal-subtitle">Digite o código fornecido pelo seu professor.</p><form id="join-class-form"><label class="field-label">Código da sala <span>*</span><input name="code" required maxlength="32" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ex.: MAT-2026-A"></label><p id="join-class-error" class="field-help" role="alert"></p><div class="modal-actions"><button type="button" class="button button-quiet" id="cancel-modal">Cancelar</button><button class="button button-primary">Entrar na sala</button></div></form>`);
    $('#cancel-modal').addEventListener('click', closeModal);
    $('#join-class-form').addEventListener('submit', e => {
      e.preventDefault();
      const code = String(new FormData(e.target).get('code')).trim().replace(/[^a-z0-9]/gi, '').toLocaleUpperCase();
      const classroom = state.classes.find(item => String(item.code || '').replace(/[^a-z0-9]/gi, '').toLocaleUpperCase() === code);
      const error = $('#join-class-error');
      if (!code) { error.textContent = 'Informe o código da sala.'; return; }
      if (!classroom) { error.textContent = 'Não encontramos uma sala com esse código. Confira com seu professor.'; return; }
      const classIds = Array.isArray(session.classIds) ? session.classIds : [];
      if (classIds.includes(classroom.id)) { error.textContent = 'Você já participa desta sala.'; return; }
      const accounts = getAccounts();
      const accountIndex = accounts.findIndex(account => account.role === session.role &&
        account.name?.trim().toLocaleLowerCase() === session.name?.trim().toLocaleLowerCase() &&
        (account.birthDate ? account.birthDate === session.birthDate : account.age === session.age));
      if (accountIndex < 0) { error.textContent = 'Não foi possível localizar sua conta. Entre novamente e tente outra vez.'; return; }
      const updatedClassIds = [...new Set([...(Array.isArray(accounts[accountIndex].classIds) ? accounts[accountIndex].classIds : []), classroom.id])];
      accounts[accountIndex] = { ...accounts[accountIndex], classIds: updatedClassIds };
      try { localStorage.setItem(ACCOUNT_STORE, JSON.stringify(accounts)); }
      catch { error.textContent = 'Não foi possível salvar sua participação neste navegador. Tente novamente.'; return; }
      session.classIds = updatedClassIds;
      try { sessionStorage.setItem(SESSION_STORE, JSON.stringify(session)); }
      catch { toast('Sua participação foi salva, mas a sessão não pôde ser atualizada.', 'error'); }
      closeModal();
      refreshProfile();
      navigate('classes');
      toast(`Você entrou na sala “${classroom.name}”.`);
    });
  }
  function openEditMaterial(id){const m=state.materials.find(item=>item.id===id);if(!m)return;openModal(`<h2 id="modal-title">Editar material</h2><p class="modal-subtitle">Atualize as informações visíveis para os alunos.</p><form id="edit-material-form"><label class="field-label">Título <span>*</span><input name="title" required maxlength="100" value="${esc(m.title)}"></label><label class="field-label">Descrição <span>*</span><textarea name="description" required rows="4" maxlength="400">${esc(m.description)}</textarea></label><div class="modal-actions"><button type="button" class="button button-quiet" id="cancel-modal">Cancelar</button><button class="button button-primary">Salvar alterações</button></div></form>`);$('#cancel-modal').addEventListener('click',closeModal);$('#edit-material-form').addEventListener('submit',e=>{e.preventDefault();const fd=new FormData(e.target);m.title=String(fd.get('title')).trim();m.description=String(fd.get('description')).trim();save();closeModal();refreshProfile();toast('Material atualizado.');});}
  function activitySubjectOptions() {
    return ['<option value="">Selecione a sala de aula</option>', ...state.classes.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)].join('');
  }
  function questionBuilder(index) { return `<article class="question-builder" data-question-item><header><strong>Questão ${index + 1}</strong><button type="button" class="question-remove" data-remove-question>Remover</button></header><label class="field-label">Tipo de questão<select data-question-type><option value="choice">Múltipla escolha</option><option value="open">Pergunta aberta</option></select></label><label class="field-label">Enunciado <span>*</span><textarea data-question-prompt required rows="3" maxlength="500" placeholder="Escreva a pergunta"></textarea></label><div class="choice-fields"><label class="field-label">Alternativa A <span>*</span><input data-question-option required maxlength="150"></label><label class="field-label">Alternativa B <span>*</span><input data-question-option required maxlength="150"></label><label class="field-label">Alternativa C <span>*</span><input data-question-option required maxlength="150"></label><label class="field-label">Alternativa D <span>*</span><input data-question-option required maxlength="150"></label><label class="field-label">Resposta correta <span>*</span><select data-question-answer><option value="0">Alternativa A</option><option value="1">Alternativa B</option><option value="2">Alternativa C</option><option value="3">Alternativa D</option></select></label><label class="field-label">Explicação da resposta<textarea data-question-feedback rows="2" maxlength="350" placeholder="Explique o raciocínio (opcional)"></textarea></label></div><p class="open-question-hint hidden">O aluno responderá escrevendo um texto. A resposta fica registrada sem correção automática.</p></article>`; }
  function updateQuestionBuilder(item) { const isOpen = item.querySelector('[data-question-type]').value === 'open'; item.querySelector('.choice-fields').classList.toggle('hidden', isOpen); item.querySelector('.open-question-hint').classList.toggle('hidden', !isOpen); item.querySelectorAll('[data-question-option]').forEach(input => { input.required = !isOpen; input.disabled = isOpen; }); item.querySelector('[data-question-answer]').disabled = isOpen; item.querySelector('[data-question-feedback]').disabled = isOpen; }
  function refreshQuestionNumbers() { const items = $$('.question-builder'); items.forEach((item, i) => { item.querySelector('header strong').textContent = `Questão ${i + 1}`; item.querySelector('[data-remove-question]').disabled = items.length === 1; }); }
  function openActivityForm() {
    if (state.role !== 'teacher') { toast('Somente o professor pode criar atividades e definir pontos.', 'error'); return; }
    if (!state.classes.length) { toast('Crie primeiro uma sala em Gerenciar disciplinas.', 'error'); navigate('manage'); return; }
    openModal(`<h2 id="modal-title">Criar atividade</h2><p class="modal-subtitle">Escolha a sala de aula para publicar a atividade.</p><form id="create-activity-form"><label class="field-label">Sala de aula <span>*</span><select name="classId" required>${activitySubjectOptions()}</select></label><label class="field-label">Título <span>*</span><input name="title" required maxlength="90" placeholder="Ex.: Revisão de conceitos"></label><label class="field-label">Valor da atividade <span>*</span><input name="maxPoints" type="number" min="0" max="10" step="0.01" value="2" required><small class="field-help">De 0 a 10 pontos. Os pontos são distribuídos igualmente pelas questões de múltipla escolha. Ex.: 2 pontos em 4 questões = 0,5 ponto por questão. Perguntas abertas ficam fora da correção automática.</small></label><div id="question-builder-list"></div><button type="button" class="button button-secondary add-question" id="add-question">＋ Adicionar questão</button><div class="modal-actions"><button type="button" class="button button-quiet" id="cancel-modal">Cancelar</button><button class="button button-primary">Publicar atividade</button></div></form>`);
    $('#cancel-modal').addEventListener('click', closeModal);
    const form = $('#create-activity-form'), list = $('#question-builder-list');
    list.insertAdjacentHTML('beforeend', questionBuilder(0)); refreshQuestionNumbers();
    $('#add-question').addEventListener('click', () => { list.insertAdjacentHTML('beforeend', questionBuilder($$('.question-builder', list).length)); refreshQuestionNumbers(); });
    form.addEventListener('change', e => { if (e.target.matches('[data-question-type]')) updateQuestionBuilder(e.target.closest('.question-builder')); });
    form.addEventListener('click', e => { if (e.target.closest('[data-remove-question]')) { e.target.closest('.question-builder').remove(); refreshQuestionNumbers(); } });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(form), classId = String(fd.get('classId')), cls = getClass(classId);
      if (!cls) { toast('Selecione uma sala de aula válida.', 'error'); return; }
      const subject = cls.name;
      const questions = $$('.question-builder', list).map(item => {
        const type = item.querySelector('[data-question-type]').value, prompt = item.querySelector('[data-question-prompt]').value.trim();
        if (!prompt) throw new Error('Preencha o enunciado de cada questão.');
        if (type === 'open') return { type, prompt };
        const options = $$('[data-question-option]', item).map(input => input.value.trim());
        if (options.some(option => !option)) throw new Error('Preencha as quatro alternativas ou altere o tipo para pergunta aberta.');
        return { type, prompt, options, answer: options[Number(item.querySelector('[data-question-answer]').value)], feedback: item.querySelector('[data-question-feedback]').value.trim() };
      });
      if (!questions.length) { toast('Adicione pelo menos uma questão.', 'error'); return; }
      const maxPoints = Number(fd.get('maxPoints'));
      if (!Number.isFinite(maxPoints) || maxPoints < 0 || maxPoints > 10) { toast('O valor precisa estar entre 0 e 10 pontos.', 'error'); return; }
      if (maxPoints > 0 && !questions.some(question => question.type === 'choice')) { toast('Para atribuir pontos automaticamente, inclua ao menos uma questão de múltipla escolha.', 'error'); return; }
      const activity = { id:`custom-${Date.now()}`, title:String(fd.get('title')).trim(), subject, classId:cls.id, teacherId:accountId(session), maxPoints, due:'Em 1 semana', day:'19', month:'JUN', time:questions.length===1?'1 questão':`${questions.length} questões`, questions };
      state.activities.unshift(activity); save(); closeModal(); refreshProfile(); showClass(cls.id); toast(`Atividade publicada em “${cls.name}”.`);
    });
  }
  function calculate(button) { const f=formulas.find(item=>item.id===button.dataset.calculate), item=button.closest('.formula-item'), inputs=$$('[data-calc-value]',item); try { const values=inputs.map(i=>{if(i.value.trim()==='')throw Error(`Preencha o campo “${i.closest('label').childNodes[0].textContent.trim()}”.`); const n=Number(i.value); if(!Number.isFinite(n))throw Error('Use apenas valores numéricos válidos.'); return n;}); const answer=f.calc(values), box=$('.calc-result',item); box.innerHTML=`<b>Resultado</b><strong>${esc(answer.result)}${esc(answer.unit||'')}</strong><ol>${answer.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`; box.classList.add('show'); } catch(err) { toast(err.message,'error'); } }
  function openActivity(id) {
    if (state.role !== 'student' || session?.role !== 'student') { toast('Somente alunos conectados à sala podem responder às atividades.', 'error'); return; }
    const activity = activityData().find(item => item.id === id); if (!activity) return;
    if (!session.classIds?.includes(activity.classId)) { toast('Entre na sala com o código do professor para responder a esta atividade.', 'error'); return; }
    markNotificationsRead([`activity:${id}`]);
    const questions = activity.questions?.length ? activity.questions : activity.question ? [{ type:'choice', prompt:activity.question, options:activity.options || [], answer:activity.answer, feedback:activity.feedback || '' }] : [];
    const done = isCompleted(id), result = state.completed.find(item => typeof item === 'object' && item.id === id);
    const savedAnswers = result?.answers || (result?.choice ? [result.choice] : []);
    const maxPoints = Number(activity.maxPoints) || 0;
    const perQuestionPoints = questions.some(q => q.type !== 'open') ? maxPoints / questions.filter(q => q.type !== 'open').length : 0;
    const questionMarkup = questions.map((q, i) => `<section class="quiz-question"><h3>Questão ${i + 1}</h3><p>${esc(q.prompt)}</p>${q.type === 'open' ? `<label class="field-label">Sua resposta<textarea name="q${i}" rows="4" ${done?'disabled':''} ${done?'':'required'} placeholder="Escreva sua resposta aqui">${done?esc(savedAnswers[i]||''):''}</textarea></label>` : q.options.map(option => `<label class="quiz-option"><input type="radio" name="q${i}" value="${esc(option)}" ${done&&savedAnswers[i]===option?'checked':''} ${done?'disabled':''} required>${esc(option)}</label>`).join('')}</section>`).join('');
    openModal(`<span class="eyebrow">${esc(activity.subject.toUpperCase())} · ATIVIDADE</span><h2 id="modal-title">${esc(activity.title)}</h2><p class="modal-subtitle">${done?'Você já respondeu esta atividade.':`Prazo: ${esc(activity.due)} · ${esc(activity.time)}`}</p><form id="quiz-form">${questionMarkup}<div id="quiz-feedback"></div><div class="modal-actions">${done?'<button type="button" class="button button-primary" id="quiz-close">Fechar</button>':'<button type="button" class="button button-quiet" id="cancel-modal">Cancelar</button><button class="button button-primary">Enviar respostas</button>'}</div></form>`);
    if (done) {
      const objectiveCount = questions.filter(q => q.type !== 'open').length;
      const earnedPoints = Number(result?.earnedPoints) || 0;
      const scorePercent = objectiveCount ? (result?.score ?? Math.round((result?.correctCount || 0) / objectiveCount * 100)) : 0;
      const summary = objectiveCount && maxPoints > 0 ? `Nota: ${earnedPoints.toFixed(2).replace('.', ',')} / ${maxPoints.toFixed(2).replace('.', ',')} pontos (${scorePercent}%).` : objectiveCount ? `Você acertou ${result?.correctCount ?? (result?.correct ? 1 : 0)} de ${objectiveCount} questões objetivas.` : 'As respostas abertas foram registradas sem correção automática.';
      const details = questions.map((q, i) => q.type === 'open' ? `<li>Questão ${i + 1}: resposta aberta registrada.</li>` : `<li>Questão ${i + 1}: ${savedAnswers[i] === q.answer ? 'correta' : `resposta correta: ${esc(q.answer)}`}${maxPoints > 0 ? ` · ${savedAnswers[i] === q.answer ? perQuestionPoints.toFixed(2).replace('.', ',') : '0,00'} ponto(s)` : ''}.${q.feedback ? ` ${esc(q.feedback)}` : ''}</li>`).join('');
      $('#quiz-feedback').innerHTML = `<div class="example-note" style="margin-top:12px"><b>${esc(summary)}</b><ol>${details}</ol></div>`;
      $('#quiz-close').addEventListener('click', closeModal);
      return;
    }
    $('#cancel-modal').addEventListener('click', closeModal);
    $('#quiz-form').addEventListener('submit', e => {
      e.preventDefault(); const data = new FormData(e.target), answers = questions.map((_, i) => String(data.get(`q${i}`) || '').trim());
      if (answers.some(answer => !answer)) { toast('Responda todas as questões antes de enviar.', 'error'); return; }
      const objectiveCount = questions.filter(q => q.type !== 'open').length;
      const correctCount = questions.reduce((total, q, i) => total + (q.type !== 'open' && answers[i] === q.answer ? 1 : 0), 0);
      const earnedPoints = objectiveCount ? Math.round((maxPoints * correctCount / objectiveCount) * 100) / 100 : 0;
      const score = objectiveCount ? Math.round(correctCount / objectiveCount * 100) : null;
      const studentId = accountId(session);
      if (!studentId || !session.classIds?.includes(activity.classId)) { toast('Entre na sala com sua conta de aluno antes de enviar as respostas.', 'error'); return; }
      const submission = { id, classId:activity.classId, studentId, studentName:session.name, answers, correctCount, objectiveCount, maxPoints, earnedPoints, score, submittedAt:new Date().toISOString() };
      state.completed = state.completed.filter(item => !(typeof item === 'object' && item.id === id && item.studentId === studentId));
      state.completed.push(submission);
      save();
      const details = questions.map((q, i) => q.type === 'open' ? `<li>Questão ${i + 1}: resposta aberta registrada.</li>` : `<li>Questão ${i + 1}: ${answers[i] === q.answer ? 'correta' : `resposta correta: ${esc(q.answer)}`}${maxPoints > 0 ? ` · ${answers[i] === q.answer ? perQuestionPoints.toFixed(2).replace('.', ',') : '0,00'} ponto(s)` : ''}.${q.feedback ? ` ${esc(q.feedback)}` : ''}</li>`).join('');
      const summary = objectiveCount && maxPoints > 0 ? `Nota: ${earnedPoints.toFixed(2).replace('.', ',')} / ${maxPoints.toFixed(2).replace('.', ',')} pontos (${score}%).` : objectiveCount ? `Você acertou ${correctCount} de ${objectiveCount} questões objetivas.` : 'Respostas abertas registradas. Não há correção automática para esse tipo de questão.';
      $('#quiz-feedback').innerHTML = `<div class="example-note" style="margin-top:12px"><b>${esc(summary)}</b><ol>${details}</ol></div>`;
      e.target.querySelectorAll('input,textarea').forEach(control => control.disabled = true);
      e.target.querySelector('.modal-actions').innerHTML = '<button type="button" class="button button-primary" id="quiz-close">Concluir</button>';
      $('#quiz-close').addEventListener('click', () => { closeModal(); refreshProfile(); renderActivities(); toast('Respostas registradas.'); });
    });
  }

  function startStudyTracker() {
    let lastInteraction = 0, lastTick = Date.now();
    const activeViews = new Set(['dashboard', 'classes', 'class-detail', 'materials', 'formulas', 'activities', 'progress']);
    const markInteraction = () => { lastInteraction = Date.now(); };
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(eventName => window.addEventListener(eventName, markInteraction, { passive: true }));
    document.addEventListener('visibilitychange', () => { lastTick = Date.now(); });
    window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.min(15, Math.max(0, Math.round((now - lastTick) / 1000)));
      lastTick = now;
      const activeView = $('.view.active')?.id.replace('view-', '');
      if (!session || document.visibilityState !== 'visible' || !activeViews.has(activeView) || now - lastInteraction > 120000 || !elapsed) return;
      const userId = accountId(session), date = localDateKey(new Date());
      const record = state.studySessions.find(item => item.userId === userId && item.date === date);
      if (record) record.seconds += elapsed;
      else state.studySessions.push({ userId, date, seconds: elapsed });
      save();
      updateDashboardMetrics();
      updateProgressMetrics();
    }, 15000);
  }
  function getAccounts() { try { const value = JSON.parse(localStorage.getItem(ACCOUNT_STORE) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
  function bytesToHex(bytes) { return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join(''); }
  async function passwordCredential(password) {
    if (!window.crypto?.subtle) throw new Error('A proteção de senha não está disponível neste navegador.');
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const key = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
    return { passwordSalt: bytesToHex(salt), passwordHash: bytesToHex(new Uint8Array(bits)) };
  }
  async function verifyPassword(password, account) {
    if (!window.crypto?.subtle || !account.passwordSalt || !account.passwordHash) return false;
    const salt = Uint8Array.from(account.passwordSalt.match(/.{2}/g) || [], byte => parseInt(byte, 16));
    const key = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
    return bytesToHex(new Uint8Array(bits)) === account.passwordHash;
  }
  function setSession(account) { session = { ...account }; delete session.passwordSalt; delete session.passwordHash; sessionStorage.setItem(SESSION_STORE, JSON.stringify(session)); state.role = account.role; save(); $('#modal-backdrop').classList.remove('auth-required'); closeModal(); refreshProfile(); navigate('dashboard'); toast(`Bem-vindo(a), ${account.name}!`); }
  function logout() { session = null; sessionStorage.removeItem(SESSION_STORE); state.role = 'student'; save(); $('#modal-backdrop').classList.remove('auth-required'); refreshProfile(); navigate('dashboard'); toast('Você saiu da conta. O acesso livre continua disponível.'); }
  function renderAuth(mode = 'login', error = '', selectedRole = 'student') {
    const signup = mode === 'signup';
    const legacyLogin = mode === 'legacy';
    const studentGrades = [
      ...Array.from({ length: 9 }, (_, index) => `${index + 1}º ano do Ensino Fundamental`),
      ...Array.from({ length: 3 }, (_, index) => `${index + 1}º ano do Ensino Médio`)
    ];
    const studentClasses = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));
    const gradeOptions = studentGrades.map(grade => `<option value="${grade}">${grade}</option>`).join('');
    const classroomOptions = studentClasses.map(classroom => `<option value="${classroom}">${classroom}</option>`).join('');
    const teacherRoomMarkup = (index, removable = true) => `<div class="teacher-assignment-row" data-teaching-room>
      <strong class="teacher-assignment-title">Sala ${index + 1}</strong>
      <label class="field-label">Série <span>*</span><select name="teachingGrade" required><option value="" selected disabled>Selecione a série</option>${gradeOptions}</select></label>
      <label class="field-label">Turma <span>*</span><select name="teachingClassroom" required><option value="" selected disabled>Selecione a turma</option>${classroomOptions}</select></label>
      ${removable ? '<button type="button" class="button button-quiet" data-remove-teaching-room>Remover sala</button>' : ''}
    </div>`;
    const roleFields = signup ? `
      <label class="field-label">Data de nascimento <span>*</span><input name="birthDate" type="date" required></label>
      <div class="signup-role-fields ${selectedRole === 'student' ? '' : 'hidden'}" data-role-fields="student">
        <label class="field-label">Série <span>*</span><select name="grade" required><option value="" selected disabled>Selecione sua série</option>${gradeOptions}</select></label>
        <label class="field-label">Turma <span>*</span><select name="classroom" required><option value="" selected disabled>Selecione sua turma</option>${classroomOptions}</select></label>
        <label class="field-label">Escola <span>*</span><input name="school" required maxlength="100" placeholder="Nome da escola"></label>
      </div>
      <div class="signup-role-fields ${selectedRole === 'teacher' ? '' : 'hidden'}" data-role-fields="teacher">
        <label class="field-label">Escola onde leciona <span>*</span><input name="school" required maxlength="100" placeholder="Nome da escola"></label>
        <div class="teacher-assignment-list" data-teaching-rooms>${teacherRoomMarkup(0, false)}</div>
        <button type="button" class="button button-secondary teacher-assignment-add" data-add-teaching-room>＋ Adicionar outra série e turma</button>
        <label class="field-label">Código do administrador <span>*</span><input name="adminCode" required maxlength="20" autocomplete="off" placeholder="Código fornecido pela administração"></label>
        <p class="field-help">O código do protótipo é EREM. Em uma plataforma publicada, a validação precisa acontecer em um servidor seguro.</p>
      </div>` : legacyLogin
        ? '<label class="field-label">Data de nascimento ou idade do cadastro antigo <span>*</span><input name="loginKey" type="text" required maxlength="10" inputmode="numeric" placeholder="DD/MM/AAAA (ou idade antiga)"></label><label class="field-label">Crie sua senha <span>*</span><input name="password" type="password" required minlength="8" maxlength="20" autocomplete="new-password"></label><label class="field-label">Confirme sua senha <span>*</span><input name="confirmPassword" type="password" required minlength="8" maxlength="20" autocomplete="new-password"></label>'
        : '';
    const passwordFields = signup
      ? '<label class="field-label">Senha <span>*</span><input name="password" type="password" required minlength="8" maxlength="20" autocomplete="new-password"><small class="field-help">Use de 8 a 20 caracteres.</small></label><label class="field-label">Confirme sua senha <span>*</span><input name="confirmPassword" type="password" required minlength="8" maxlength="20" autocomplete="new-password"></label>'
      : !legacyLogin
        ? '<label class="field-label">Senha <span>*</span><input name="password" type="password" required minlength="8" maxlength="20" autocomplete="current-password"></label>'
        : '';
    const authToggle = signup
      ? '<button type="button" class="auth-toggle" data-auth-mode="login">Já tem conta? Entrar</button>'
      : legacyLogin
        ? '<button type="button" class="auth-toggle" data-auth-mode="login">Voltar ao login com senha</button>'
        : '<button type="button" class="auth-toggle" data-auth-mode="signup">Ainda não tem conta? Criar conta</button><button type="button" class="auth-toggle" data-auth-mode="legacy">Primeiro acesso? Ativar cadastro antigo</button>';
    $('#modal-content').innerHTML = `<img class="auth-logo auth-logo-light" src="assets/cognify-logo.png" alt="Cognify — Aprender juntos transforma"><img class="auth-logo auth-logo-dark" src="assets/cognify-logo-dark.png" alt="" aria-hidden="true"><h2 id="modal-title">${signup ? 'Crie sua conta' : legacyLogin ? 'Ative sua senha' : 'Aprender juntos transforma.'}</h2><p class="modal-subtitle">${signup ? 'Escolha seu perfil e preencha seus dados.' : legacyLogin ? 'Confirme seus dados antigos e cadastre uma senha.' : 'Entre no seu espaço de aprendizagem.'}</p><form id="auth-form" data-mode="${mode}"><label class="field-label">Perfil<select name="role" required><option value="student" ${selectedRole === 'student' ? 'selected' : ''}>Aluno(a)</option><option value="teacher" ${selectedRole === 'teacher' ? 'selected' : ''}>Professor(a)</option></select></label><label class="field-label">${selectedRole === 'teacher' ? 'Nome do professor' : 'Nome completo'} <span>*</span><input name="name" required minlength="2" maxlength="70" autocomplete="name" placeholder="${selectedRole === 'teacher' ? 'Nome do professor' : 'Seu nome'}"></label>${roleFields}${passwordFields}<p class="auth-error" role="alert">${esc(error)}</p><p class="form-note">Você pode fechar esta janela e continuar sem entrar. O protótipo guarda os dados neste navegador e protege senhas com hash; para produção, é necessário um servidor seguro.</p><div class="modal-actions"><button class="button button-primary">${signup ? 'Criar conta' : legacyLogin ? 'Ativar senha e entrar' : 'Entrar'} →</button></div>${authToggle}</form>`;
    const form = $('#auth-form');
    const roleSelect = $('select[name="role"]', form);
    roleSelect.addEventListener('change', () => {
      const nameLabel = $('input[name="name"]', form).closest('.field-label');
      const role = roleSelect.value;
      nameLabel.firstChild.textContent = role === 'teacher' ? 'Nome do professor ' : 'Nome completo ';
      $('input[name="name"]', form).placeholder = role === 'teacher' ? 'Nome do professor' : 'Seu nome';
    });
    if (signup) {
      const updateRoleFields = () => {
        const role = roleSelect.value;
        $$('[data-role-fields]', form).forEach(group => {
          const active = group.dataset.roleFields === role;
          group.classList.toggle('hidden', !active);
          group.querySelectorAll('input, select').forEach(field => {
            field.disabled = !active;
            field.required = active;
          });
        });
        const nameLabel = $('input[name="name"]', form).closest('.field-label');
        nameLabel.firstChild.textContent = role === 'teacher' ? 'Nome do professor ' : 'Nome completo ';
        $('input[name="name"]', form).placeholder = role === 'teacher' ? 'Nome do professor' : 'Seu nome';
      };
      roleSelect.addEventListener('change', updateRoleFields);
      updateRoleFields();
      const teacherRooms = $('[data-teaching-rooms]', form);
      form.addEventListener('click', e => {
        const removeButton = e.target.closest('[data-remove-teaching-room]');
        if (removeButton) {
          removeButton.closest('[data-teaching-room]').remove();
          $$('[data-teaching-room]', teacherRooms).forEach((room, index) => {
            $('.teacher-assignment-title', room).textContent = `Sala ${index + 1}`;
          });
          return;
        }
        if (e.target.closest('[data-add-teaching-room]')) {
          const index = $$('[data-teaching-room]', teacherRooms).length;
          teacherRooms.insertAdjacentHTML('beforeend', teacherRoomMarkup(index));
        }
      });
    }
    form.addEventListener('submit', async e => {
      e.preventDefault(); const fd = new FormData(form), role = String(fd.get('role')), name = String(fd.get('name')).trim().replace(/\s+/g, ' ');
      const accounts = getAccounts();
      if (name.length < 2) { renderAuth(mode, 'Informe seu nome completo.', role); return; }
      if (signup) {
        const birthDate = String(fd.get('birthDate'));
        const birth = new Date(`${birthDate}T00:00:00`);
        const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
        const now = new Date();
        let age = now.getFullYear() - birth.getFullYear();
        if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
        const validBirthDate = !Number.isNaN(birth.getTime()) && birth.getFullYear() === birthYear && birth.getMonth() + 1 === birthMonth && birth.getDate() === birthDay;
        if (!birthDate || !validBirthDate || birth > new Date(now.getFullYear(), now.getMonth(), now.getDate()) || age > 120) {
          renderAuth(mode, 'Informe uma data de nascimento válida, que não seja futura.', role); return;
        }
        const adminCode = String(fd.get('adminCode') || '').trim();
        const profile = role === 'teacher'
          ? {
            school: String(fd.get('school')).trim(),
            teachingAssignments: $$('[data-teaching-room]', form).map(room => ({
              grade: $('select[name="teachingGrade"]', room).value,
              classroom: $('select[name="teachingClassroom"]', room).value
            }))
          }
          : { classroom: String(fd.get('classroom')).trim(), grade: String(fd.get('grade')).trim(), school: String(fd.get('school')).trim() };
        if (role === 'teacher' && adminCode.toLocaleUpperCase() !== 'EREM') {
          renderAuth(mode, 'Código do administrador incorreto.', role); return;
        }
        const invalidTeacherProfile = role === 'teacher' && (!profile.school || !profile.teachingAssignments.length ||
          profile.teachingAssignments.some(assignment => !studentGrades.includes(assignment.grade) || !studentClasses.includes(assignment.classroom)));
        const invalidStudentProfile = role === 'student' && Object.values(profile).some(value => !value);
        if (invalidTeacherProfile || invalidStudentProfile) {
          renderAuth(mode, 'Preencha todos os campos obrigatórios do seu perfil.', role); return;
        }
        if (accounts.some(a => a.role === role && a.birthDate === birthDate && a.name?.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
          renderAuth(mode, 'Já existe um cadastro com esses dados e perfil. Entre na sua conta.', role); return;
        }
        const password = String(fd.get('password'));
        if (password.length < 8 || password.length > 20) { renderAuth(mode, 'A senha deve ter entre 8 e 20 caracteres.', role); return; }
        if (password !== String(fd.get('confirmPassword'))) { renderAuth(mode, 'As senhas não coincidem.', role); return; }
        let credential;
        try { credential = await passwordCredential(password); }
        catch { renderAuth(mode, 'Não foi possível proteger sua senha neste navegador. Tente abrir a página em uma conexão segura (HTTPS).', role); return; }
        const account = { name, age, role, birthDate, ...profile, ...credential, createdAt: new Date().toISOString() };
        try { accounts.push(account); localStorage.setItem(ACCOUNT_STORE, JSON.stringify(accounts)); setSession(account); }
        catch { renderAuth(mode, 'Não foi possível criar a conta neste navegador. Tente novamente.', role); }
        return;
      }
      if (legacyLogin) {
        const loginKey = String(fd.get('loginKey')).trim();
        const birthDateMatch = loginKey.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        const loginBirthDate = birthDateMatch ? `${birthDateMatch[3]}-${birthDateMatch[2]}-${birthDateMatch[1]}` : '';
        const loginAge = /^\d{1,3}$/.test(loginKey) ? Number(loginKey) : NaN;
        const loginDate = loginBirthDate ? new Date(`${loginBirthDate}T00:00:00`) : null;
        const validLoginBirthDate = loginDate && loginDate.getFullYear() === Number(birthDateMatch[3]) &&
          loginDate.getMonth() + 1 === Number(birthDateMatch[2]) && loginDate.getDate() === Number(birthDateMatch[1]);
        if (loginBirthDate && !validLoginBirthDate) { renderAuth(mode, 'Confira a data de nascimento informada.', role); return; }
        if (!loginBirthDate && (!Number.isInteger(loginAge) || loginAge < 5 || loginAge > 120)) {
          renderAuth(mode, 'Informe sua data no formato DD/MM/AAAA ou a idade do cadastro antigo.', role); return;
        }
        const account = accounts.find(a => a.role === role && a.name?.trim().toLocaleLowerCase() === name.toLocaleLowerCase() &&
          (loginBirthDate ? a.birthDate === loginBirthDate : a.age === loginAge));
        if (!account) { renderAuth(mode, 'Não encontramos esse cadastro antigo. Confira os dados.', role); return; }
        if (account.passwordHash) { renderAuth(mode, 'Esta conta já tem senha. Volte ao login e entre com ela.', role); return; }
        const password = String(fd.get('password'));
        if (password.length < 8 || password.length > 20) { renderAuth(mode, 'A senha deve ter entre 8 e 20 caracteres.', role); return; }
        if (password !== String(fd.get('confirmPassword'))) { renderAuth(mode, 'As senhas não coincidem.', role); return; }
        let credential;
        try { credential = await passwordCredential(password); }
        catch { renderAuth(mode, 'Não foi possível proteger sua senha neste navegador. Tente abrir a página em uma conexão segura (HTTPS).', role); return; }
        Object.assign(account, credential);
        try { localStorage.setItem(ACCOUNT_STORE, JSON.stringify(accounts)); setSession(account); }
        catch { renderAuth(mode, 'Não foi possível salvar sua senha neste navegador. Tente novamente.', role); }
        return;
      }
      const password = String(fd.get('password'));
      if (password.length < 8 || password.length > 20) { renderAuth(mode, 'A senha deve ter entre 8 e 20 caracteres.', role); return; }
      const account = accounts.find(a => a.role === role && a.name?.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
      if (!account || !account.passwordHash) {
        renderAuth(mode, 'Não encontramos uma conta com esses dados. Confira o perfil ou crie uma conta.', role); return;
      }
      let passwordIsValid;
      try { passwordIsValid = await verifyPassword(password, account); }
      catch { renderAuth(mode, 'Não foi possível verificar a senha neste navegador. Tente novamente.', role); return; }
      if (!passwordIsValid) { renderAuth(mode, 'Senha incorreta. Confira os dados e tente novamente.', role); return; }
      setSession(account);
    });
  }
  function showLogin() { $('#modal-backdrop').classList.remove('auth-required'); openModal(''); renderAuth('login'); }
  initializeTheme();
  initializeScenery();
  renderFormulas(); updateLinkField();
  const validSession = Boolean(session && getAccounts().some(a => a.role === session.role && a.name?.toLocaleLowerCase() === session.name?.toLocaleLowerCase() && (a.birthDate ? a.birthDate === session.birthDate : a.age === session.age)));
  if (!validSession) { session = null; sessionStorage.removeItem(SESSION_STORE); state.role = 'student'; }
  else state.role = session.role;
  refreshProfile();
  startStudyTracker();
  window.addEventListener('storage', event => {
    if (event.key !== STORE) return;
    try {
      state = event.newValue ? { ...initial, ...JSON.parse(event.newValue) } : structuredClone(initial);
      state.classes ||= [];
      state.materials ||= [];
      state.completed ||= [];
      state.activities ||= [];
      state.studySessions ||= [];
      if (!state.notificationReads || typeof state.notificationReads !== 'object' || Array.isArray(state.notificationReads)) state.notificationReads = {};
      delete state.notifications;
      state.role = session?.role || 'student';
      refreshProfile();
    } catch {
      toast('Não foi possível atualizar os registros compartilhados.', 'error');
    }
  });
})();
