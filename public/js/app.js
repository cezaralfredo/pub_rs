/**
 * pub_rs Studio — Lógica de Interface, Conexão SSE, Configuração de Canais, Testes de IA e Fila de Background
 */

// ===========================================================================
// SAAS AUTH GUARD & HELPER DE FETCH AUTENTICADO
// ===========================================================================
const saasToken = localStorage.getItem('pub_rs_token');
if (!saasToken) {
  window.location.href = '/login.html';
}

const nativeFetch = window.fetch.bind(window);

async function authFetch(url, options = {}) {
  const token = localStorage.getItem('pub_rs_token');
  const headers = {
    ...(options.headers || {})
  };

  if (token) {
    headers['Authorization'] = 'Bearer ' + token;
  }

  const res = await nativeFetch(url, { ...options, headers });

  if (res.status === 401) {
    localStorage.removeItem('pub_rs_token');
    localStorage.removeItem('pub_rs_user');
    window.location.href = '/login.html';
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  return res;
}

// Aplicar tema salvo imediatamente para evitar flash visual
const savedEarlyTheme = localStorage.getItem('pub_rs_theme') || 'dark';
if (savedEarlyTheme === 'light') {
  document.documentElement.classList.add('light-theme');
  if (document.body) {
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Estado da Aplicação
  const state = {
    currentPackage: null,
    currentNetwork: 'linkedin',
    currentHook: 'original', // 'original', 'contrarian', 'dataDriven', 'storytelling'
    currentMode: 'url', // 'url' ou 'topic'
    clients: [],
    status: null,
    selectedModalClientId: null,
    historyPackages: [],
    historySearchTerm: '',
    historyFilterClient: '',
    calendar: {
      currentYear: new Date().getFullYear(),
      currentMonth: new Date().getMonth() + 1,
      selectedClient: 'all',
      events: [],
      metrics: { total: 0, scheduled: 0, published: 0 }
    },
    analytics: {
      periodDays: 30,
      selectedClient: 'all',
      data: null,
      selectedRecyclePackage: null
    }
  };

  // Elementos do DOM
  const elements = {
    // Topbar
    providerPill: document.getElementById('provider-status-text'),
    topClientSelect: document.getElementById('top-client-select'),
    btnHistory: document.getElementById('btn-history'),
    btnManageClients: document.getElementById('btn-manage-clients'),
    btnInfo: document.getElementById('btn-info'),
    topUserAvatar: document.getElementById('top-user-avatar'),
    topUserName: document.getElementById('top-user-name'),
    topUserPlan: document.getElementById('top-user-plan'),
    topUserQuota: document.getElementById('top-user-quota'),
    btnLogout: document.getElementById('btn-logout'),

    // Generator Form & Tabs de Modo
    tabModeUrl: document.getElementById('tab-mode-url'),
    tabModeTopic: document.getElementById('tab-mode-topic'),
    containerUrlMode: document.getElementById('container-url-mode'),
    containerTopicMode: document.getElementById('container-topic-mode'),

    // Modo URL
    generateForm: document.getElementById('generate-form'),
    inputUrl: document.getElementById('input-url'),
    btnPasteUrl: document.getElementById('btn-paste-url'),

    // Modo Tópicos & Interesses
    clientPillarsWrap: document.getElementById('client-pillars-wrap'),
    btnSuggestTopics: document.getElementById('btn-suggest-topics'),
    btnSuggestText: document.getElementById('btn-suggest-text'),
    aiSuggestionsBox: document.getElementById('ai-suggestions-box'),
    suggestionsGrid: document.getElementById('suggestions-grid'),
    btnCloseSuggestions: document.getElementById('btn-close-suggestions'),
    inputTopic: document.getElementById('input-topic'),
    formArchetypeSelect: document.getElementById('form-archetype-select'),
    formVisualStyleSelect: document.getElementById('form-visual-style-select'),
    formEditorialAngleSelect: document.getElementById('form-editorial-angle-select'),
    formEditorialDepthSelect: document.getElementById('form-editorial-depth-select'),
    formConversionGoalSelect: document.getElementById('form-conversion-goal-select'),
    formDataAnchorInput: document.getElementById('form-data-anchor-input'),
    formTargetAudienceInput: document.getElementById('form-target-audience-input'),

    // Controles Compartilhados
    formClientSelect: document.getElementById('form-client-select'),
    formProviderSelect: document.getElementById('form-provider-select'),
    formModelInput: document.getElementById('form-model-input'),
    toggleAiImage: document.getElementById('toggle-ai-image'),
    btnGenerate: document.getElementById('btn-generate'),
    btnGenerateText: document.getElementById('btn-generate-text'),

    // Pipeline Monitor
    pipelineMonitor: document.getElementById('pipeline-monitor'),
    pipelineMainStatus: document.getElementById('pipeline-main-status'),
    steps: {
      1: { card: document.getElementById('step-1'), detail: document.getElementById('step-1-detail') },
      2: { card: document.getElementById('step-2'), detail: document.getElementById('step-2-detail') },
      3: { card: document.getElementById('step-3'), detail: document.getElementById('step-3-detail') },
      4: { card: document.getElementById('step-4'), detail: document.getElementById('step-4-detail') }
    },

    // Results Studio
    resultsStudio: document.getElementById('results-studio'),
    resClientTag: document.getElementById('res-client-tag'),
    resArticleTitle: document.getElementById('res-article-title'),
    resEngineTag: document.getElementById('res-engine-tag'),
    resDateTag: document.getElementById('res-date-tag'),
    resArticleLink: document.getElementById('res-article-link'),
    resJevContainer: document.getElementById('res-jev-container'),
    resJevFit: document.getElementById('res-jev-fit'),
    resJevSafety: document.getElementById('res-jev-safety'),
    resJevChannel: document.getElementById('res-jev-channel'),
    resJevViral: document.getElementById('res-jev-viral'),
    resJevArchetype: document.getElementById('res-jev-archetype'),
    resEditorialStrip: document.getElementById('res-editorial-strip'),
    resEditorialArch: document.getElementById('res-editorial-arch'),
    resEditorialAngle: document.getElementById('res-editorial-angle'),
    resEditorialDepth: document.getElementById('res-editorial-depth'),
    resEditorialGoal: document.getElementById('res-editorial-goal'),
    btnPublishChannels: document.getElementById('btn-publish-channels'),
    btnDownloadJson: document.getElementById('btn-download-json'),
    btnCopyAll: document.getElementById('btn-copy-all'),

    // Copy Tabs, Ganchos A/B & Threads
    currentNetName: document.getElementById('current-net-name'),
    currentNetFormat: document.getElementById('current-net-format'),
    currentCharCount: document.getElementById('current-char-count'),
    currentPostText: document.getElementById('current-post-text'),
    copyBoxStandard: document.getElementById('copy-box-standard'),
    hooksPickerCard: document.getElementById('hooks-picker-card'),
    btnHookPills: document.querySelectorAll('.btn-hook-pill'),
    threadViewContainer: document.getElementById('thread-view-container'),
    threadCardsList: document.getElementById('thread-cards-list'),
    btnCopyFullThread: document.getElementById('btn-copy-full-thread'),
    firstCommentWrap: document.getElementById('first-comment-wrap'),
    currentCommentText: document.getElementById('current-comment-text'),
    btnCopyPost: document.getElementById('btn-copy-post'),
    btnCopyComment: document.getElementById('btn-copy-comment'),

    // Carrossel
    btnOpenPdf: document.getElementById('btn-open-pdf'),
    btnDlCarouselPdf: document.getElementById('btn-dl-carousel-pdf'),
    carouselTitleDisplay: document.getElementById('carousel-title-display'),
    carouselSlidesBadge: document.getElementById('carousel-slides-badge'),
    carouselSlidesGrid: document.getElementById('carousel-slides-grid'),

    // Media Cards
    img16x9: document.getElementById('img-16x9'),
    img4x5: document.getElementById('img-4x5'),
    img1x1: document.getElementById('img-1x1'),
    img9x16: document.getElementById('img-9x16'),
    linkWebp16x9: document.getElementById('link-webp-16x9'),
    linkJpg16x9: document.getElementById('link-jpg-16x9'),
    linkWebp4x5: document.getElementById('link-webp-4x5'),
    linkJpg4x5: document.getElementById('link-jpg-4x5'),
    linkWebp1x1: document.getElementById('link-webp-1x1'),
    linkJpg1x1: document.getElementById('link-jpg-1x1'),
    linkWebp9x16: document.getElementById('link-webp-9x16'),
    linkJpg9x16: document.getElementById('link-jpg-9x16'),

    // Gestão de Imagem de Fundo (Background)
    formImageProviderSelect: document.getElementById('form-image-provider-select'),
    selectBgImageProvider: document.getElementById('select-bg-image-provider'),
    inputBgImageFile: document.getElementById('input-bg-image-file'),
    btnUploadBgImage: document.getElementById('btn-upload-bg-image'),
    btnRegenerateBgAi: document.getElementById('btn-regenerate-bg-ai'),
    bgImageSpinner: document.getElementById('bg-image-spinner'),
    bgImageStatusText: document.getElementById('bg-image-status-text'),

    // Gestão de Vídeo (Opção A)
    videoPlayerContainer: document.getElementById('video-player-container'),
    videoElement: document.getElementById('video-element'),
    videoBadgeText: document.getElementById('video-badge-text'),
    btnDownloadVideo: document.getElementById('btn-download-video'),
    btnChangeVideo: document.getElementById('btn-change-video'),
    btnRemoveVideo: document.getElementById('btn-remove-video'),
    videoUploadArea: document.getElementById('video-upload-area'),
    videoDropzone: document.getElementById('video-dropzone'),
    inputVideoFile: document.getElementById('input-video-file'),
    videoUploadSpinner: document.getElementById('video-upload-spinner'),
    videoUploadStatusText: document.getElementById('video-upload-status-text'),
    btnTabVideoUpload: document.getElementById('btn-tab-video-upload'),
    btnTabVideoAi: document.getElementById('btn-tab-video-ai'),
    videoAiArea: document.getElementById('video-ai-area'),
    selectAiVoice: document.getElementById('select-ai-voice'),
    btnTriggerAiVideo: document.getElementById('btn-trigger-ai-video'),
    videoAiSpinner: document.getElementById('video-ai-spinner'),
    videoAiStatusStep: document.getElementById('video-ai-status-step'),

    // Report & Payload
    reportContainer: document.getElementById('report-md-container'),
    payloadContainer: document.getElementById('payload-json-container'),
    btnCopyJson: document.getElementById('btn-copy-json'),

    // Views e Navegação de Páginas
    viewStudio: document.getElementById('view-studio'),
    viewManagement: document.getElementById('view-management'),
    viewHistory: document.getElementById('view-history'),
    viewCalendar: document.getElementById('view-calendar'),
    viewAnalytics: document.getElementById('view-analytics'),
    btnNavCalendar: document.getElementById('btn-nav-calendar'),
    btnNavAnalytics: document.getElementById('btn-nav-analytics'),
    btnAnalyticsBackStudio: document.getElementById('btn-analytics-back-studio'),
    analyticsPeriodSelect: document.getElementById('analytics-period-select'),
    analyticsClientFilterSelect: document.getElementById('analytics-client-filter-select'),
    btnExportAnalyticsCsv: document.getElementById('btn-export-analytics-csv'),
    kpiTotalReach: document.getElementById('kpi-total-reach'),
    kpiTotalClicks: document.getElementById('kpi-total-clicks'),
    kpiAvgEngagement: document.getElementById('kpi-avg-engagement'),
    kpiEvergreenCount: document.getElementById('kpi-evergreen-count'),
    analyticsChannelsList: document.getElementById('analytics-channels-list'),
    analyticsEvergreenList: document.getElementById('analytics-evergreen-list'),
    analyticsTableBody: document.getElementById('analytics-table-body'),
    modalRecyclePost: document.getElementById('modal-recycle-post'),
    recycleModalBody: document.getElementById('recycle-modal-body'),
    btnCloseRecycleModal: document.getElementById('btn-close-recycle-modal'),
    btnCancelRecycle: document.getElementById('btn-cancel-recycle'),
    btnConfirmRecycle: document.getElementById('btn-confirm-recycle'),
    btnCalendarBackStudio: document.getElementById('btn-calendar-back-studio'),
    btnCalendarPrev: document.getElementById('btn-calendar-prev'),
    btnCalendarToday: document.getElementById('btn-calendar-today'),
    btnCalendarNext: document.getElementById('btn-calendar-next'),
    calendarMonthIndicator: document.getElementById('calendar-current-month-label'),
    calendarClientFilter: document.getElementById('calendar-client-filter'),
    calendarGridCells: document.getElementById('calendar-grid-cells'),
    calStatTotal: document.getElementById('cal-stat-total'),
    calStatScheduled: document.getElementById('cal-stat-scheduled'),
    calStatPublished: document.getElementById('cal-stat-published'),
    btnRssCheckNow: document.getElementById('btn-rss-check-now'),
    rssCheckLabel: document.getElementById('rss-check-label'),
    rssStatusText: document.getElementById('rss-status-text'),
    btnSmartSlot: document.getElementById('btn-smart-slot'),
    modalCalendarEvent: document.getElementById('modal-calendar-event'),
    calModalTitle: document.getElementById('cal-modal-title'),
    calModalBody: document.getElementById('cal-modal-body'),
    btnCloseCalendarModal: document.getElementById('btn-close-calendar-modal'),
    btnDismissCalendarModal: document.getElementById('btn-dismiss-calendar-modal'),
    btnBackToStudio: document.getElementById('btn-back-to-studio'),
    btnHistoryBackStudio: document.getElementById('btn-history-back-studio'),
    btnRefreshHistory: document.getElementById('btn-refresh-history'),
    historySearchInput: document.getElementById('history-search-input'),
    historyClientFilter: document.getElementById('history-client-filter'),
    histStatTotal: document.getElementById('hist-stat-total'),
    histStatClients: document.getElementById('hist-stat-clients'),
    histStatLatest: document.getElementById('hist-stat-latest'),
    workspaceBadge: document.querySelector('.workspace-badge'),

    // Gestão de Clientes, Canais & Fila de Background
    modalClients: document.getElementById('view-management'),
    modalClientSelect: document.getElementById('modal-client-select'),
    btnNewClient: document.getElementById('btn-new-client'),
    btnDeleteClient: document.getElementById('btn-delete-client'),
    btnCloseModalClients: document.getElementById('btn-close-modal-clients'),
    btnCancelClient: document.getElementById('btn-cancel-client'),
    btnTestClientConn: document.getElementById('btn-test-client-conn'),
    btnToggleKeyEye: document.getElementById('btn-toggle-key-eye'),
    btnTestLlmDirect: document.getElementById('btn-test-llm-direct'),
    llmTestFeedback: document.getElementById('llm-test-feedback'),
    btnTestJevDirect: document.getElementById('btn-test-jev-direct'),
    jevTestFeedback: document.getElementById('jev-test-feedback'),
    btnTestAllChannels: document.getElementById('btn-test-all-channels'),
    channelsTestFeedback: document.getElementById('channels-test-feedback'),
    btnRefreshQueue: document.getElementById('btn-refresh-queue'),
    btnClearQueue: document.getElementById('btn-clear-queue'),
    queueJobsContainer: document.getElementById('queue-jobs-container'),
    formEditClient: document.getElementById('form-edit-client'),

    // Modal Publish Options Dialog
    modalPublishDialog: document.getElementById('modal-publish-dialog'),
    btnClosePublishDialog: document.getElementById('btn-close-publish-dialog'),
    btnCancelPublishDialog: document.getElementById('btn-cancel-publish-dialog'),
    btnConfirmPublish: document.getElementById('btn-confirm-publish'),
    publishDialogPkgId: document.getElementById('publish-dialog-pkg-id'),
    labelModeNow: document.getElementById('label-mode-now'),
    labelModeSchedule: document.getElementById('label-mode-schedule'),
    scheduleDatetimeWrap: document.getElementById('schedule-datetime-wrap'),
    publishScheduleTime: document.getElementById('publish-schedule-time'),

    // Modal Dispatch Result
    modalDispatchResult: document.getElementById('modal-dispatch-result'),
    btnCloseDispatchModal: document.getElementById('btn-close-dispatch-modal'),
    btnOkDispatch: document.getElementById('btn-ok-dispatch'),
    dispatchResultsList: document.getElementById('dispatch-results-list'),

    // Histórico de Pacotes
    drawerHistory: document.getElementById('view-history'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    historyContainer: document.getElementById('history-items-container'),

    // Toast Container
    toastContainer: document.getElementById('toast-container')
  };

  // ===========================================================================
  // 1. INICIALIZAÇÃO & DADOS INICIAIS
  // ===========================================================================
  async function init() {
    setupEventListeners();
    await loadUserProfile();
    await loadStatus();
    await loadClients();
  }

  async function loadUserProfile() {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const data = await res.json();
      const user = data.user;
      if (user) {
        localStorage.setItem('pub_rs_user', JSON.stringify(user));
        if (elements.topUserAvatar) {
          elements.topUserAvatar.textContent = (user.name || user.email || 'U')[0].toUpperCase();
        }
        if (elements.topUserName) {
          elements.topUserName.textContent = user.name || user.email.split('@')[0];
          elements.topUserName.title = user.name + ' (' + user.email + ')';
        }
        if (elements.topUserPlan) {
          elements.topUserPlan.textContent = user.role === 'admin' ? 'ADMIN' : (user.plan || 'PRO').toUpperCase();
        }
        if (elements.topUserQuota) {
          const count = user.usage?.generationsCount || 0;
          const limit = user.usage?.monthlyLimit || 200;
          elements.topUserQuota.textContent = count + '/' + limit;
          elements.topUserQuota.title = count + ' de ' + limit + ' gerações utilizadas este mês';
          if (count >= limit && user.role !== 'admin') {
            elements.topUserQuota.style.color = '#ef4444';
            elements.topUserQuota.style.fontWeight = 'bold';
          }
        }
      }
    } catch (err) {
      console.error('Erro ao carregar perfil do usuário:', err);
    }
  }

  async function loadStatus() {
    try {
      const res = await authFetch('/api/status');
      const data = await res.json();
      state.status = data;

      if (data.providers && data.providers.length > 0) {
        elements.providerPill.textContent = `IA Ativa: ${data.providers.join(', ').toUpperCase()}`;
      } else {
        elements.providerPill.textContent = 'Motor Dinâmico Nativo (Sem IA)';
      }
    } catch {
      elements.providerPill.textContent = 'pub_rs Conectado';
    }
  }

  async function loadClients() {
    try {
      const res = await authFetch('/api/clients');
      const clients = await res.json();
      state.clients = clients;

      const optionsHtml = clients.map(c => 
        `<option value="${c.id}">${c.name || c.brandName} (${c.id})</option>`
      ).join('');

      elements.topClientSelect.innerHTML = optionsHtml;
      elements.formClientSelect.innerHTML = optionsHtml;
      if (elements.modalClientSelect) {
        elements.modalClientSelect.innerHTML = optionsHtml;
      }
      if (elements.calendarClientFilter) {
        elements.calendarClientFilter.innerHTML = '<option value="all">Todas as Marcas</option>' +
          clients.map(c => `<option value="${c.id}">${c.name || c.brandName}</option>`).join('');
      }
      if (elements.analyticsClientFilterSelect) {
        elements.analyticsClientFilterSelect.innerHTML = '<option value="all">Todas as Marcas</option>' +
          clients.map(c => `<option value="${c.id}">${c.name || c.brandName}</option>`).join('');
      }

      elements.topClientSelect.addEventListener('change', (e) => {
        elements.formClientSelect.value = e.target.value;
        renderClientPillars(e.target.value);
      });
      elements.formClientSelect.addEventListener('change', (e) => {
        elements.topClientSelect.value = e.target.value;
        renderClientPillars(e.target.value);
      });

      // Inicializa pilares do cliente selecionado
      renderClientPillars(elements.formClientSelect.value);
    } catch (err) {
      console.error('Falha ao carregar clientes:', err);
    }
  }

  // ===========================================================================
  // NAVEGAÇÃO DE PÁGINAS: ESTÚDIO vs GESTÃO DE CLIENTES / FILA & BACKGROUND
  // ===========================================================================
  function switchView(viewName, subTabId = null) {
    const viewStudio = elements.viewStudio || document.getElementById('view-studio');
    const viewManagement = elements.viewManagement || document.getElementById('view-management');
    const viewHistory = elements.viewHistory || document.getElementById('view-history');
    const viewCalendar = elements.viewCalendar || document.getElementById('view-calendar');
    const viewAnalytics = elements.viewAnalytics || document.getElementById('view-analytics');
    const badge = elements.workspaceBadge || document.querySelector('.workspace-badge');
    const btnNavStudio = document.getElementById('btn-nav-studio');
    const btnNavQueue = document.getElementById('btn-nav-queue');
    const btnNavCalendar = document.getElementById('btn-nav-calendar');
    const btnNavAnalytics = document.getElementById('btn-nav-analytics');
    const btnManageClients = document.getElementById('btn-manage-clients');
    const btnHistory = elements.btnHistory || document.getElementById('btn-history');

    document.querySelectorAll('.sidebar-nav-item').forEach(b => b.classList.remove('active'));

    if (viewName === 'studio') {
      if (viewStudio) viewStudio.classList.remove('hidden');
      if (viewManagement) viewManagement.classList.add('hidden');
      if (viewHistory) viewHistory.classList.add('hidden');
      if (viewCalendar) viewCalendar.classList.add('hidden');
      if (viewAnalytics) viewAnalytics.classList.add('hidden');
      if (btnNavStudio) btnNavStudio.classList.add('active');
      if (badge) badge.textContent = 'ESTÚDIO DE CRIAÇÃO';
    } else if (viewName === 'calendar') {
      if (viewStudio) viewStudio.classList.add('hidden');
      if (viewManagement) viewManagement.classList.add('hidden');
      if (viewHistory) viewHistory.classList.add('hidden');
      if (viewAnalytics) viewAnalytics.classList.add('hidden');
      if (viewCalendar) viewCalendar.classList.remove('hidden');
      if (btnNavCalendar) btnNavCalendar.classList.add('active');
      if (badge) badge.textContent = 'CALENDÁRIO EDITORIAL & AGENDAMENTO';
      loadCalendarEvents();
    } else if (viewName === 'analytics') {
      if (viewStudio) viewStudio.classList.add('hidden');
      if (viewManagement) viewManagement.classList.add('hidden');
      if (viewHistory) viewHistory.classList.add('hidden');
      if (viewCalendar) viewCalendar.classList.add('hidden');
      if (viewAnalytics) viewAnalytics.classList.remove('hidden');
      if (btnNavAnalytics) btnNavAnalytics.classList.add('active');
      if (badge) badge.textContent = 'ANALYTICS & PERFORMANCE EDITORIAL';
      loadAnalytics();
    } else if (viewName === 'history') {
      if (viewStudio) viewStudio.classList.add('hidden');
      if (viewManagement) viewManagement.classList.add('hidden');
      if (viewCalendar) viewCalendar.classList.add('hidden');
      if (viewAnalytics) viewAnalytics.classList.add('hidden');
      if (viewHistory) viewHistory.classList.remove('hidden');
      if (btnHistory) btnHistory.classList.add('active');
      if (badge) badge.textContent = 'HISTÓRICO DE PUBLICAÇÕES';
      loadHistory();
    } else if (viewName === 'management' || viewName === 'queue' || viewName === 'clients') {
      if (viewStudio) viewStudio.classList.add('hidden');
      if (viewHistory) viewHistory.classList.add('hidden');
      if (viewCalendar) viewCalendar.classList.add('hidden');
      if (viewAnalytics) viewAnalytics.classList.add('hidden');
      if (viewManagement) viewManagement.classList.remove('hidden');

      if (viewName === 'queue' || subTabId === 'cl-tab-queue') {
        if (btnNavQueue) btnNavQueue.classList.add('active');
        if (badge) badge.textContent = 'FILA & BACKGROUND DE CANAIS';
      } else {
        if (btnManageClients) btnManageClients.classList.add('active');
        if (badge) badge.textContent = 'GESTÃO DE CLIENTES & REDES';
      }

      if (subTabId) {
        const targetTab = document.querySelector(`.cl-tab[data-cl-tab="${subTabId}"]`);
        if (targetTab) {
          targetTab.click();
        }
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ===========================================================================
  // 2. EVENT LISTENERS
  // ===========================================================================
  function setupEventListeners() {
    // Botão Colar URL
    elements.btnPasteUrl.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
          elements.inputUrl.value = text.trim();
          showToast('URL colada com sucesso!', 'success');
        } else {
          showToast('Nenhuma URL válida encontrada na área de transferência.', 'warning');
        }
      } catch {
        elements.inputUrl.focus();
      }
    });

    // Alternância de Modos (URL vs Interesses/Tópicos)
    if (elements.tabModeUrl && elements.tabModeTopic) {
      elements.tabModeUrl.addEventListener('click', () => switchMode('url'));
      elements.tabModeTopic.addEventListener('click', () => switchMode('topic'));
    }

    // Botão de Brainstorming / Sugestão de Pautas IA
    if (elements.btnSuggestTopics) {
      elements.btnSuggestTopics.addEventListener('click', async () => {
        await fetchAndDisplayAiSuggestions();
      });
    }

    if (elements.btnCloseSuggestions) {
      elements.btnCloseSuggestions.addEventListener('click', () => {
        elements.aiSuggestionsBox.classList.add('hidden');
      });
    }

    // Submissão do Formulário de Geração
    elements.generateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      startGenerationStream();
    });

    // Navegação das Abas Principais do Studio
    document.querySelectorAll('.studio-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.studio-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));

        tab.classList.add('active');
        const targetId = tab.getAttribute('data-tab');
        const targetPanel = document.getElementById(targetId);
        if (targetPanel) targetPanel.classList.add('active');
      });
    });

    // Navegação das Redes Sociais
    document.querySelectorAll('.net-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.net-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const net = btn.getAttribute('data-network');
        state.currentNetwork = net;
        renderCurrentNetworkCopy();
      });
    });

    // Abas da Gestão de Clientes / Sub-páginas da Fila & Background
    document.querySelectorAll('.cl-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.cl-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.cl-tab-panel').forEach(p => p.classList.remove('active'));

        tab.classList.add('active');
        const targetId = tab.getAttribute('data-cl-tab');
        const targetPanel = document.getElementById(targetId);
        if (targetPanel) targetPanel.classList.add('active');

        // Atualiza badge de contexto do workspace
        const badge = elements.workspaceBadge || document.querySelector('.workspace-badge');
        if (badge) {
          if (targetId === 'cl-tab-queue') badge.textContent = 'FILA & BACKGROUND DE CANAIS';
          else if (targetId === 'cl-tab-channels') badge.textContent = 'CANAIS & REDES SOCIAIS';
          else if (targetId === 'cl-tab-identity') badge.textContent = 'IDENTIDADE & TOM DA MARCA';
          else if (targetId === 'cl-tab-llm') badge.textContent = 'IA DEDICADA & CHAVES';
        }

        // Se abriu a aba de fila em background, carrega os jobs
        if (targetId === 'cl-tab-queue') {
          loadQueueJobs();
        }
      });
    });

    // Botões de Cópia
    elements.btnCopyPost.addEventListener('click', () => {
      copyToClipboard(elements.currentPostText.textContent, 'Texto do post copiado!');
    });

    elements.btnCopyComment.addEventListener('click', () => {
      copyToClipboard(elements.currentCommentText.textContent, '1º Comentário copiado!');
    });

    // Seletor de Ganchos Alternativos (A/B Hooks)
    if (elements.btnHookPills) {
      elements.btnHookPills.forEach(pill => {
        pill.addEventListener('click', () => {
          elements.btnHookPills.forEach(p => p.classList.remove('active'));
          pill.classList.add('active');
          state.currentHook = pill.getAttribute('data-hook') || 'original';
          renderCurrentNetworkCopy();
        });
      });
    }

    // Botão Copiar Thread Completa
    if (elements.btnCopyFullThread) {
      elements.btnCopyFullThread.addEventListener('click', () => {
        const net = state.currentNetwork;
        const copies = state.currentPackage?.copies;
        if (net === 'twitter' && Array.isArray(copies?.twitter?.thread)) {
          copyToClipboard(copies.twitter.thread.join('\n\n───────────────\n\n'), 'Thread completa do X (Twitter) copiada!');
        } else if (net === 'threads' && Array.isArray(copies?.threads?.thread)) {
          copyToClipboard(copies.threads.thread.join('\n\n───────────────\n\n'), 'Thread completa do Threads copiada!');
        } else {
          copyToClipboard(elements.currentPostText.textContent, 'Conteúdo copiado!');
        }
      });
    }

    elements.btnCopyJson.addEventListener('click', () => {
      copyToClipboard(elements.payloadContainer.textContent, 'JSON copiado!');
    });

    elements.btnCopyAll.addEventListener('click', () => {
      if (state.currentPackage?.reportMd) {
        copyToClipboard(state.currentPackage.reportMd, 'Relatório executivo copiado!');
      }
    });

    elements.btnDownloadJson.addEventListener('click', () => {
      if (state.currentPackage?.payload) {
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state.currentPackage.payload, null, 2));
        const dlAnchor = document.createElement('a');
        dlAnchor.setAttribute('href', dataStr);
        dlAnchor.setAttribute('download', `payload_${state.currentPackage.packageId}.json`);
        dlAnchor.click();
      }
    });

    // Botão de Publicação Direta nos Canais (Abre modal de opções)
    if (elements.btnPublishChannels) {
      elements.btnPublishChannels.addEventListener('click', (e) => {
        if (e) e.preventDefault();
        const pkgId = state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
        if (!pkgId) {
          showToast('Nenhum pacote carregado no estúdio.', 'warning');
          return;
        }
        openPublishDialog(pkgId);
      });
    }

    // Diálogo de Publicação (Modo Agora vs Agendado)
    document.querySelectorAll('input[name="publish-mode"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'now') {
          elements.labelModeNow.classList.add('active');
          elements.labelModeSchedule.classList.remove('active');
          elements.scheduleDatetimeWrap.classList.add('hidden');
        } else {
          elements.labelModeSchedule.classList.add('active');
          elements.labelModeNow.classList.remove('active');
          elements.scheduleDatetimeWrap.classList.remove('hidden');
        }
      });
    });

    elements.btnCancelPublishDialog.addEventListener('click', () => {
      elements.modalPublishDialog.classList.add('hidden');
    });
    elements.btnClosePublishDialog.addEventListener('click', () => {
      elements.modalPublishDialog.classList.add('hidden');
    });

    // Confirmar Envio do Pacote
    elements.btnConfirmPublish.addEventListener('click', () => {
      handlePublishConfirm();
    });

    // Fechar Modal de Disparo
    elements.btnCloseDispatchModal.addEventListener('click', () => {
      elements.modalDispatchResult.classList.add('hidden');
    });
    elements.btnOkDispatch.addEventListener('click', () => {
      elements.modalDispatchResult.classList.add('hidden');
    });

    // Navegar para Gestão de Clientes & Redes
    elements.btnManageClients.addEventListener('click', async () => {
      const selectedId = elements.topClientSelect.value || 'anaue-design';
      await populateClientModal(selectedId);
      switchView('clients', 'cl-tab-channels');
    });

    if (elements.modalClientSelect) {
      elements.modalClientSelect.addEventListener('change', async (e) => {
        await populateClientModal(e.target.value);
      });
    }

    // Botão Novo Cliente
    if (elements.btnNewClient) {
      elements.btnNewClient.addEventListener('click', () => {
        prepareNewClientForm();
      });
    }

    // Botão Excluir Cliente
    if (elements.btnDeleteClient) {
      elements.btnDeleteClient.addEventListener('click', async () => {
        const clientId = document.getElementById('cl-id').value.trim();
        if (clientId === 'default' || clientId === 'anaue-design') {
          showToast('Clientes padrão do sistema não podem ser excluídos.', 'warning');
          return;
        }
        if (!confirm(`Deseja realmente excluir as configurações do cliente "${clientId}"?`)) return;

        try {
          const res = await authFetch(`/api/clients/${clientId}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok) {
            showToast('Cliente excluído com sucesso!', 'success');
            await loadClients();
            const first = state.clients[0]?.id || 'default';
            await populateClientModal(first);
          } else {
            showToast(`Erro: ${data.error}`, 'error');
          }
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    // Olhinho para ver/ocultar senha da API Key
    if (elements.btnToggleKeyEye) {
      elements.btnToggleKeyEye.addEventListener('click', () => {
        const keyInput = document.getElementById('cl-llm-key');
        if (keyInput.type === 'password') {
          keyInput.type = 'text';
          elements.btnToggleKeyEye.textContent = '🙈';
        } else {
          keyInput.type = 'password';
          elements.btnToggleKeyEye.textContent = '👁️';
        }
      });
    }

    // Olhinho para ver/ocultar chave do Jev
    const btnToggleJevEye = document.getElementById('btn-toggle-jev-key-eye');
    if (btnToggleJevEye) {
      btnToggleJevEye.addEventListener('click', () => {
        const keyInput = document.getElementById('cl-jev-key');
        if (keyInput.type === 'password') {
          keyInput.type = 'text';
          btnToggleJevEye.textContent = '🙈';
        } else {
          keyInput.type = 'password';
          btnToggleJevEye.textContent = '👁️';
        }
      });
    }

    // Testar IA Dedicada diretamente
    if (elements.btnTestLlmDirect) {
      elements.btnTestLlmDirect.addEventListener('click', async () => {
        await testLlmDirect();
      });
    }

    // Testar Jev (TypeSafe AI) diretamente
    if (elements.btnTestJevDirect) {
      elements.btnTestJevDirect.addEventListener('click', async () => {
        await testJevDirect();
      });
    }

    // Testar canais individuais
    document.querySelectorAll('.btn-test-channel').forEach(btn => {
      btn.addEventListener('click', async () => {
        const channel = btn.getAttribute('data-channel');
        await testSingleChannelDirect(channel, btn);
      });
    });

    // Testar todos os canais ativos
    if (elements.btnTestAllChannels) {
      elements.btnTestAllChannels.addEventListener('click', async () => {
        await testAllChannelsDirect();
      });
    }

    // Gerenciador de Tipo de Destino do LinkedIn (Perfil Pessoal vs Company Page vs Ambos)
    const liTypeSelect = document.getElementById('ch-linkedin-type');
    if (liTypeSelect) {
      liTypeSelect.addEventListener('change', () => {
        const val = liTypeSelect.value;
        const personWrap = document.getElementById('field-wrap-linkedin-person');
        const orgWrap = document.getElementById('field-wrap-linkedin-org');
        if (personWrap) personWrap.classList.toggle('hidden', val === 'organization');
        if (orgWrap) orgWrap.classList.toggle('hidden', val === 'person');
      });
    }

    // Botão de Detecção Automática do Perfil Pessoal do LinkedIn
    const btnDetectLi = document.getElementById('btn-detect-linkedin-profile');
    if (btnDetectLi) {
      btnDetectLi.addEventListener('click', async () => {
        const token = (document.getElementById('ch-linkedin-token')?.value || '').trim();
        if (!token) {
          showToast('Cole o Access Token do LinkedIn no campo antes de detectar.', 'warning');
          return;
        }
        btnDetectLi.disabled = true;
        btnDetectLi.textContent = 'Buscando...';
        try {
          const res = await authFetch('/api/clients/test-channel-direct', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              channel: 'linkedin',
              config: { accessToken: token, profileType: 'person' },
              clientId: resolveCurrentClientId()
            })
          });
          const data = await res.json();
          if (data.ok && (data.detectedPersonalUrn || data.authorUrn)) {
            const urn = data.detectedPersonalUrn || data.authorUrn;
            document.getElementById('ch-linkedin-urn').value = urn;
            showToast(`✓ Perfil Pessoal detectado: ${data.memberName || 'Usuário'} (${urn})`, 'success');
          } else {
            showToast(`✕ Erro ao detectar perfil: ${data.error || 'Falha'}`, 'error');
          }
        } catch (err) {
          showToast(`Erro na requisição: ${err.message}`, 'error');
        } finally {
          btnDetectLi.disabled = false;
          btnDetectLi.textContent = '🔍 Detectar ID';
        }
      });
    }

    // Google Perfil da Empresa: Copiar Redirect URI, Conectar via OAuth 2.0 e Descobrir Contas/Locais
    const gbpRedirectDisplay = document.getElementById('gbp-redirect-uri-display');
    if (gbpRedirectDisplay) {
      gbpRedirectDisplay.textContent = `${window.location.origin}/api/oauth/googlebusiness/callback`;
    }

    const btnCopyGbpRedirect = document.getElementById('btn-copy-gbp-redirect');
    if (btnCopyGbpRedirect) {
      btnCopyGbpRedirect.addEventListener('click', async () => {
        const uri = `${window.location.origin}/api/oauth/googlebusiness/callback`;
        try {
          await navigator.clipboard.writeText(uri);
          showToast('✓ URI de Redirecionamento copiada para a área de transferência!', 'success');
        } catch {
          showToast(`URI: ${uri}`, 'info');
        }
      });
    }

    const gbpDiscoveredSelect = document.getElementById('gbp-discovered-locations-select');
    if (gbpDiscoveredSelect) {
      gbpDiscoveredSelect.addEventListener('change', () => {
        const [accId, locId] = (gbpDiscoveredSelect.value || '').split('|');
        if (accId && document.getElementById('ch-googlebusiness-accountid')) {
          document.getElementById('ch-googlebusiness-accountid').value = accId;
        }
        if (locId && document.getElementById('ch-googlebusiness-locationid')) {
          document.getElementById('ch-googlebusiness-locationid').value = locId;
        }
        showToast(`✓ Account ID (${accId}) e Location ID (${locId}) preenchidos! Salve o cliente para confirmar.`, 'info');
      });
    }

    const btnGbpOAuth = document.getElementById('btn-googlebusiness-oauth');
    if (btnGbpOAuth) {
      btnGbpOAuth.addEventListener('click', async () => {
        const clientId = (document.getElementById('cl-id')?.value || '').trim();
        const oauthClientId = (document.getElementById('ch-googlebusiness-clientid')?.value || '').trim();
        const oauthClientSecret = (document.getElementById('ch-googlebusiness-clientsecret')?.value || '').trim();

        if (!clientId) {
          showToast('Salve o perfil do cliente primeiro antes de conectar o Google OAuth.', 'warning');
          return;
        }

        const origText = btnGbpOAuth.textContent;
        btnGbpOAuth.disabled = true;
        btnGbpOAuth.textContent = 'Abrindo Google...';

        try {
          const res = await authFetch('/api/oauth/googlebusiness/auth-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId, oauthClientId, oauthClientSecret })
          });
          const data = await res.json();
          if (!res.ok || !data.ok || !data.authUrl) {
            showToast(`✕ ${data.error || 'Falha ao iniciar OAuth do Google.'}`, 'error');
            return;
          }

          const w = 560, h = 680;
          const left = Math.max(0, (window.screen.width - w) / 2);
          const top = Math.max(0, (window.screen.height - h) / 2);
          const popup = window.open(data.authUrl, 'gbp_oauth_popup', `width=${w},height=${h},left=${left},top=${top},scrollbars=yes`);
          if (!popup) {
            showToast('Popup bloqueado pelo navegador. Permita popups para este site e tente novamente.', 'warning');
          } else {
            showToast('Conclua a autorização na janela do Google para ativar a renovação automática.', 'info');
          }
        } catch (err) {
          showToast(`Erro ao iniciar OAuth Google: ${err.message}`, 'error');
        } finally {
          btnGbpOAuth.disabled = false;
          btnGbpOAuth.textContent = origText;
        }
      });
    }

    window.addEventListener('message', async (event) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data;
      if (!payload || payload.type !== 'googlebusiness-oauth-complete') return;

      if (payload.ok) {
        showToast(`✓ ${payload.message || 'Google Perfil da Empresa conectado!'}`, 'success');
        await loadClients();
        const activeId = payload.clientId || document.getElementById('cl-id')?.value?.trim();
        if (activeId) {
          await populateClientModal(activeId);
        }
      } else {
        showToast(`✕ ${payload.error || 'Falha na autenticação OAuth do Google.'}`, 'error');
      }
    });

    const btnGbpDiscover = document.getElementById('btn-googlebusiness-discover');
    if (btnGbpDiscover) {
      btnGbpDiscover.addEventListener('click', async () => {
        const clientId = (document.getElementById('cl-id')?.value || '').trim();
        const config = {
          clientId: (document.getElementById('ch-googlebusiness-clientid')?.value || '').trim(),
          clientSecret: (document.getElementById('ch-googlebusiness-clientsecret')?.value || '').trim(),
          refreshToken: (document.getElementById('ch-googlebusiness-refreshtoken')?.value || '').trim(),
          accessToken: (document.getElementById('ch-googlebusiness-token')?.value || '').trim(),
          accountId: (document.getElementById('ch-googlebusiness-accountid')?.value || '').trim(),
          locationId: (document.getElementById('ch-googlebusiness-locationid')?.value || '').trim()
        };

        const origText = btnGbpDiscover.textContent;
        btnGbpDiscover.disabled = true;
        btnGbpDiscover.textContent = 'Buscando...';

        try {
          const res = await authFetch('/api/channels/googlebusiness/discover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId, config })
          });
          const data = await res.json();
          if (data.ok) {
            renderGbpDiscoveredLocations(data.locations || [], data.accounts || []);
            if (data.detectedAccountId && document.getElementById('ch-googlebusiness-accountid') && !document.getElementById('ch-googlebusiness-accountid').value.trim()) {
              document.getElementById('ch-googlebusiness-accountid').value = data.detectedAccountId;
            }
            if (data.detectedLocationId && document.getElementById('ch-googlebusiness-locationid') && !document.getElementById('ch-googlebusiness-locationid').value.trim()) {
              document.getElementById('ch-googlebusiness-locationid').value = data.detectedLocationId;
            }
            showToast(`✓ ${data.message}`, 'success');
          } else {
            showToast(`✕ ${data.error || 'Não foi possível listar contas/locais.'}`, 'error');
          }
        } catch (err) {
          showToast(`Erro ao descobrir locais Google: ${err.message}`, 'error');
        } finally {
          btnGbpDiscover.disabled = false;
          btnGbpDiscover.textContent = origText;
        }
      });
    }

    if (elements.btnCloseModalClients) {
      elements.btnCloseModalClients.addEventListener('click', () => {
        switchView('studio');
      });
    }
    if (elements.btnCancelClient) {
      elements.btnCancelClient.addEventListener('click', () => {
        switchView('studio');
      });
    }
    if (elements.btnBackToStudio) {
      elements.btnBackToStudio.addEventListener('click', () => {
        switchView('studio');
      });
    }

    // Botões da Fila de Background
    if (elements.btnRefreshQueue) {
      elements.btnRefreshQueue.addEventListener('click', () => loadQueueJobs());
    }
    if (elements.btnClearQueue) {
      elements.btnClearQueue.addEventListener('click', async () => {
        try {
          const res = await authFetch('/api/queue/clear-completed', { method: 'POST' });
          const data = await res.json();
          showToast(`Fila limpa (${data.removed || 0} trabalhos removidos).`, 'info');
          await loadQueueJobs();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    // Salvar Cliente com Dados de Redes, LLM e Background
    elements.formEditClient.addEventListener('submit', async (e) => {
      e.preventDefault();

      const clientPayload = {
        id: document.getElementById('cl-id').value.trim(),
        brandName: document.getElementById('cl-brandName').value.trim(),
        brandHandle: document.getElementById('cl-handle').value.trim(),
        niche: document.getElementById('cl-niche')?.value.trim() || '',
        contentPillars: (document.getElementById('cl-pillars')?.value || '')
          .split('\n')
          .map(s => s.trim())
          .filter(Boolean),
        visualIdentity: {
          style: document.getElementById('cl-visual-style')?.value || 'dark-cinematic',
          preferredColors: (document.getElementById('cl-colors')?.value || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        },
        negativeKeywords: (document.getElementById('cl-negatives')?.value || '')
          .split(',')
          .map(s => s.trim())
          .filter(Boolean),
        tone: document.getElementById('cl-tone').value.trim(),
        targetAudience: document.getElementById('cl-audience').value.trim(),
        defaultHashtags: document.getElementById('cl-hashtags').value.split(',').map(s => s.trim()).filter(Boolean),
        callToAction: document.getElementById('cl-cta').value.trim(),
        commentTemplate: document.getElementById('cl-comment-tpl').value.trim(),
        generateAiImage: document.getElementById('cl-gen-ai-image').checked,
        llm: {
          provider: document.getElementById('cl-llm-provider').value,
          model: document.getElementById('cl-llm-model').value.trim(),
          apiKey: document.getElementById('cl-llm-key').value.trim(),
          baseUrl: document.getElementById('cl-llm-baseurl').value.trim()
        },
        jev: {
          enabled: Boolean(document.getElementById('cl-jev-enabled')?.checked !== false),
          apiKey: (document.getElementById('cl-jev-key')?.value || '').trim()
        },
        channels: {
          webhook: {
            enabled: document.getElementById('ch-webhook-enabled').checked,
            url: document.getElementById('ch-webhook-url').value.trim()
          },
          telegram: {
            enabled: document.getElementById('ch-telegram-enabled').checked,
            botToken: document.getElementById('ch-telegram-token').value.trim(),
            chatId: document.getElementById('ch-telegram-chatid').value.trim()
          },
          buffer: {
            enabled: document.getElementById('ch-buffer-enabled').checked,
            accessToken: document.getElementById('ch-buffer-token').value.trim(),
            profileIds: document.getElementById('ch-buffer-profiles').value.split(',').map(s => s.trim()).filter(Boolean)
          },
          linkedin: {
            enabled: document.getElementById('ch-linkedin-enabled').checked,
            profileType: document.getElementById('ch-linkedin-type')?.value || 'person',
            accessToken: document.getElementById('ch-linkedin-token').value.trim(),
            authorUrn: document.getElementById('ch-linkedin-urn').value.trim(),
            organizationUrn: (document.getElementById('ch-linkedin-org-urn')?.value || '').trim()
          },
          twitter: {
            enabled: document.getElementById('ch-twitter-enabled').checked,
            apiKey: (document.getElementById('ch-twitter-apikey')?.value || '').trim(),
            apiSecret: (document.getElementById('ch-twitter-apisecret')?.value || '').trim(),
            accessToken: document.getElementById('ch-twitter-token').value.trim(),
            accessTokenSecret: (document.getElementById('ch-twitter-tokensecret')?.value || '').trim(),
            bearerToken: document.getElementById('ch-twitter-token').value.trim()
          },
          meta: {
            enabled: document.getElementById('ch-meta-enabled').checked,
            pageAccessToken: document.getElementById('ch-meta-token').value.trim(),
            pageId: document.getElementById('ch-meta-pageid').value.trim(),
            instagramAccountId: document.getElementById('ch-meta-igid').value.trim()
          },
          googlebusiness: {
            enabled: Boolean(document.getElementById('ch-googlebusiness-enabled')?.checked),
            clientId: (document.getElementById('ch-googlebusiness-clientid')?.value || '').trim(),
            clientSecret: (document.getElementById('ch-googlebusiness-clientsecret')?.value || '').trim(),
            refreshToken: (document.getElementById('ch-googlebusiness-refreshtoken')?.value || '').trim(),
            accessToken: (document.getElementById('ch-googlebusiness-token')?.value || '').trim(),
            accountId: (document.getElementById('ch-googlebusiness-accountid')?.value || '').trim(),
            locationId: (document.getElementById('ch-googlebusiness-locationid')?.value || '').trim()
          },
          tiktok: {
            enabled: Boolean(document.getElementById('ch-tiktok-enabled')?.checked),
            accessToken: (document.getElementById('ch-tiktok-token')?.value || '').trim(),
            openId: (document.getElementById('ch-tiktok-openid')?.value || '').trim()
          }
        }
      };

      try {
        const res = await authFetch('/api/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(clientPayload)
        });

        if (res.ok) {
          const result = await res.json();
          showToast(`Configurações de "${result.client.brandName}" salvas com sucesso!`, 'success');
          await loadClients();
          elements.formClientSelect.value = result.client.id;
          elements.topClientSelect.value = result.client.id;
          if (elements.modalClientSelect) {
            elements.modalClientSelect.value = result.client.id;
          }
        } else {
          const errData = await res.json();
          showToast(`Erro: ${errData.error}`, 'error');
        }
      } catch (err) {
        showToast(`Erro ao salvar cliente: ${err.message}`, 'error');
      }
    });

    // Navegação Histórico
    elements.btnHistory.addEventListener('click', () => {
      switchView('history');
    });

    if (elements.btnHistoryBackStudio) {
      elements.btnHistoryBackStudio.addEventListener('click', () => {
        switchView('studio');
      });
    }

    if (elements.btnRefreshHistory) {
      elements.btnRefreshHistory.addEventListener('click', () => {
        loadHistory();
      });
    }

    if (elements.historySearchInput) {
      elements.historySearchInput.addEventListener('input', (e) => {
        state.historySearchTerm = e.target.value.toLowerCase().trim();
        renderFilteredHistory();
      });
    }

    if (elements.historyClientFilter) {
      elements.historyClientFilter.addEventListener('change', (e) => {
        state.historyFilterClient = e.target.value.trim();
        renderFilteredHistory();
      });
    }

    if (elements.btnCloseDrawer) {
      elements.btnCloseDrawer.addEventListener('click', () => {
        switchView('studio');
      });
    }

    // Modal Info
    elements.btnInfo.addEventListener('click', () => {
      showToast('Social360 by Anauê Design — Plataforma profissional de automação e distribuição omnichannel.', 'info');
    });

    if (elements.btnLogout) {
      elements.btnLogout.addEventListener('click', async () => {
        if (confirm('Deseja realmente sair da sua conta pub_rs?')) {
          try {
            await authFetch('/api/auth/logout', { method: 'POST' });
          } catch {}
          localStorage.removeItem('pub_rs_token');
          localStorage.removeItem('pub_rs_user');
          window.location.href = '/login.html';
        }
      });
    }

    // =========================================================================
    // CONTROLES DA SIDEBAR ESQUERDA & WORKSPACE
    // =========================================================================
    const appSidebar = document.getElementById('app-sidebar');
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebarOverlay = document.getElementById('sidebar-overlay');
    const btnNavStudio = document.getElementById('btn-nav-studio');
    const btnNavQueue = document.getElementById('btn-nav-queue');
    const topbarQuickHistory = document.getElementById('topbar-quick-history');

    // Restaurar estado recolhido da sidebar no desktop
    if (localStorage.getItem('pub_rs_sidebar_collapsed') === 'true' && appSidebar) {
      appSidebar.classList.add('collapsed');
    }

    if (btnToggleSidebar && appSidebar) {
      btnToggleSidebar.addEventListener('click', () => {
        appSidebar.classList.toggle('collapsed');
        const isCollapsed = appSidebar.classList.contains('collapsed');
        localStorage.setItem('pub_rs_sidebar_collapsed', isCollapsed ? 'true' : 'false');
      });
    }

    // Menu Mobile
    if (mobileMenuBtn && appSidebar && sidebarOverlay) {
      mobileMenuBtn.addEventListener('click', () => {
        appSidebar.classList.add('open');
        sidebarOverlay.classList.add('active');
      });

      sidebarOverlay.addEventListener('click', () => {
        appSidebar.classList.remove('open');
        sidebarOverlay.classList.remove('active');
      });
    }

    // Fechar sidebar no mobile ao clicar em qualquer item
    document.querySelectorAll('.sidebar-nav-item').forEach(item => {
      item.addEventListener('click', () => {
        if (window.innerWidth <= 992 && appSidebar && sidebarOverlay) {
          appSidebar.classList.remove('open');
          sidebarOverlay.classList.remove('active');
        }
      });
    });

    // Item de navegação: Criar / Studio
    if (btnNavStudio) {
      btnNavStudio.addEventListener('click', () => {
        switchView('studio');
      });
    }

    // Item de navegação: Fila & Background
    if (btnNavQueue) {
      btnNavQueue.addEventListener('click', async () => {
        const selectedId = elements.topClientSelect.value || 'anaue-design';
        await populateClientModal(selectedId);
        switchView('queue', 'cl-tab-queue');
        loadQueueJobs();
      });
    }

    // Item de navegação: Calendário Editorial (Fase 2)
    const btnNavCalendar = document.getElementById('btn-nav-calendar');
    if (btnNavCalendar) {
      btnNavCalendar.addEventListener('click', () => {
        switchView('calendar');
      });
    }

    // Item de navegação: Analytics & ROI (Fase 3)
    const btnNavAnalytics = document.getElementById('btn-nav-analytics');
    if (btnNavAnalytics) {
      btnNavAnalytics.addEventListener('click', () => {
        switchView('analytics');
      });
    }

    // Botão Voltar ao Studio do Analytics
    if (elements.btnAnalyticsBackStudio) {
      elements.btnAnalyticsBackStudio.addEventListener('click', () => {
        switchView('studio');
      });
    }

    // Filtros de Período e Marca no Analytics
    if (elements.analyticsPeriodSelect) {
      elements.analyticsPeriodSelect.addEventListener('change', (e) => {
        state.analytics.periodDays = parseInt(e.target.value, 10);
        loadAnalytics();
      });
    }
    if (elements.analyticsClientFilterSelect) {
      elements.analyticsClientFilterSelect.addEventListener('change', (e) => {
        state.analytics.selectedClient = e.target.value;
        loadAnalytics();
      });
    }

    // Exportação do Relatório CSV de Analytics
    if (elements.btnExportAnalyticsCsv) {
      elements.btnExportAnalyticsCsv.addEventListener('click', handleExportAnalyticsCsv);
    }

    // Modais de Reciclagem Evergreen
    if (elements.btnCloseRecycleModal) {
      elements.btnCloseRecycleModal.addEventListener('click', closeRecycleModal);
    }
    if (elements.btnCancelRecycle) {
      elements.btnCancelRecycle.addEventListener('click', closeRecycleModal);
    }
    if (elements.btnConfirmRecycle) {
      elements.btnConfirmRecycle.addEventListener('click', handleConfirmRecycle);
    }

    // Botão Voltar ao Studio do Calendário
    if (elements.btnCalendarBackStudio) {
      elements.btnCalendarBackStudio.addEventListener('click', () => {
        switchView('studio');
      });
    }

    // Navegação do Calendário (Mês Anterior, Próximo e Hoje)
    if (elements.btnCalendarPrev) {
      elements.btnCalendarPrev.addEventListener('click', () => changeCalendarMonth(-1));
    }
    if (elements.btnCalendarNext) {
      elements.btnCalendarNext.addEventListener('click', () => changeCalendarMonth(1));
    }
    if (elements.btnCalendarToday) {
      elements.btnCalendarToday.addEventListener('click', () => goToCalendarToday());
    }

    // Filtro por Cliente no Calendário
    if (elements.calendarClientFilter) {
      elements.calendarClientFilter.addEventListener('change', (e) => {
        state.calendar.selectedClient = e.target.value;
        loadCalendarEvents();
      });
    }

    // Botão Checagem de RSS Zero-Click
    if (elements.btnRssCheckNow) {
      elements.btnRssCheckNow.addEventListener('click', handleRssCheckNow);
    }

    // Botão Smart Slot no modal de publicação
    if (elements.btnSmartSlot) {
      elements.btnSmartSlot.addEventListener('click', fillSmartSlot);
    }

    // Modal de detalhes do evento do calendário
    if (elements.btnCloseCalendarModal) {
      elements.btnCloseCalendarModal.addEventListener('click', closeCalendarModal);
    }
    if (elements.btnDismissCalendarModal) {
      elements.btnDismissCalendarModal.addEventListener('click', closeCalendarModal);
    }

    // Atalho rápido de histórico na topbar
    if (topbarQuickHistory) {
      topbarQuickHistory.addEventListener('click', () => {
        switchView('history');
      });
    }

    // =========================================================================
    // CONTROLE DE TEMA: CLARO (FUNDO BRANCO) / ESCURO
    // =========================================================================
    const btnThemeToggle = document.getElementById('btn-theme-toggle');
    const themeToggleIcon = document.getElementById('theme-toggle-icon');
    const themeToggleLabel = document.getElementById('theme-toggle-label');

    function updateThemeUI(theme) {
      if (theme === 'light') {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
        if (themeToggleIcon) themeToggleIcon.textContent = '🌙';
        if (themeToggleLabel) themeToggleLabel.textContent = 'Fundo Escuro';
      } else {
        document.body.classList.remove('light-theme');
        document.body.classList.add('dark-theme');
        if (themeToggleIcon) themeToggleIcon.textContent = '☀️';
        if (themeToggleLabel) themeToggleLabel.textContent = 'Fundo Branco';
      }
      localStorage.setItem('pub_rs_theme', theme);
    }

    // Inicializa estado dos botões de tema
    const initialTheme = localStorage.getItem('pub_rs_theme') || 'dark';
    updateThemeUI(initialTheme);

    if (btnThemeToggle) {
      btnThemeToggle.addEventListener('click', () => {
        const currentIsLight = document.body.classList.contains('light-theme');
        const nextTheme = currentIsLight ? 'dark' : 'light';
        updateThemeUI(nextTheme);
        showToast(nextTheme === 'light' ? 'Modo Fundo Branco ativado!' : 'Modo Fundo Escuro ativado!', 'info');
      });
    }

    // Inicializa listeners de upload e exclusão de vídeo e imagem de fundo
    setupVideoListeners();
    setupBgImageListeners();
    setupDesignStudioListeners();
  }

  // ===========================================================================
  // 3. FUNÇÕES DE SUPORTE A TÓPICOS & EXECUÇÃO DO PIPELINE EM TEMPO REAL (SSE)
  // ===========================================================================
  function renderClientPillars(clientId) {
    if (!elements.clientPillarsWrap) return;
    const client = state.clients.find(c => c.id === clientId);
    if (!client) return;

    if (client.visualIdentity?.style && elements.formVisualStyleSelect) {
      elements.formVisualStyleSelect.value = client.visualIdentity.style;
    }

    const pillars = client.contentPillars || [];
    if (pillars.length === 0) {
      elements.clientPillarsWrap.innerHTML = `
        <span class="pillar-empty" style="font-size: 0.8rem; color: var(--text-muted);">Nenhum pilar cadastrado. Abra "Clientes & Redes" para adicionar.</span>
      `;
      return;
    }

    elements.clientPillarsWrap.innerHTML = pillars.map(pillar => `
      <button type="button" class="pillar-chip" data-pillar="${escapeHtml(pillar)}">
        <span>${escapeHtml(pillar)}</span>
      </button>
    `).join('');

    elements.clientPillarsWrap.querySelectorAll('.pillar-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const pillarText = chip.getAttribute('data-pillar');
        elements.clientPillarsWrap.querySelectorAll('.pillar-chip').forEach(c => c.classList.remove('selected'));
        chip.classList.add('selected');
        elements.inputTopic.value = pillarText;
        elements.inputTopic.focus();
        showToast(`Pilar selecionado: "${pillarText}"`, 'info');
      });
    });
  }

  function switchMode(mode) {
    state.currentMode = mode;
    if (mode === 'topic') {
      elements.tabModeTopic.classList.add('active');
      elements.tabModeUrl.classList.remove('active');
      elements.containerTopicMode.classList.remove('hidden');
      elements.containerUrlMode.classList.add('hidden');
      elements.inputUrl.required = false;
      elements.inputTopic.required = true;
      elements.btnGenerateText.textContent = 'Gerar Publicações por Interesses';
      renderClientPillars(elements.formClientSelect.value);
    } else {
      elements.tabModeUrl.classList.add('active');
      elements.tabModeTopic.classList.remove('active');
      elements.containerUrlMode.classList.remove('hidden');
      elements.containerTopicMode.classList.add('hidden');
      elements.inputUrl.required = true;
      elements.inputTopic.required = false;
      elements.btnGenerateText.textContent = 'Gerar Pacote Omnichannel';
    }
  }

  async function fetchAndDisplayAiSuggestions() {
    const clientId = elements.formClientSelect.value;
    const provider = elements.formProviderSelect.value;
    const model = elements.formModelInput.value.trim();

    elements.btnSuggestTopics.disabled = true;
    elements.btnSuggestText.textContent = 'Pensando em pautas...';

    try {
      const res = await authFetch('/api/topics/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, count: 4, provider, model })
      });

      if (!res.ok) {
        throw new Error('Falha ao obter sugestões de pautas.');
      }

      const data = await res.json();
      const ideas = data.ideas || [];

      if (ideas.length === 0) {
        showToast('Nenhuma sugestão retornada.', 'warning');
        return;
      }

      const archetypeLabels = {
        dica: '💡 Dica Prática',
        opiniao: '🎯 Opinião / Tendência',
        mito: '💥 Quebra de Mito',
        case: '📈 Estudo de Caso & ROI',
        visao_executiva: '🏛️ Visão C-Level',
        deep_dive: '🔬 Deep Dive Técnico',
        contraintuitivo: '⚡ Tese de Ruptura',
        mercado_brasil: '🇧🇷 Impacto Brasil'
      };

      elements.suggestionsGrid.innerHTML = ideas.map(idea => `
        <div class="suggestion-card" data-topic="${escapeHtml(idea.topic || idea.title)}" data-archetype="${idea.archetype || 'dica'}" data-angle="${idea.editorialAngle || ''}">
          <div class="suggestion-card-header">
            <span class="suggestion-badge">${archetypeLabels[idea.archetype] || idea.archetype?.toUpperCase() || 'PAUTA'}</span>
            <small style="color: var(--text-muted); font-size: 0.72rem;">${escapeHtml(idea.pillar || '')}</small>
          </div>
          <div class="suggestion-title">${escapeHtml(idea.title)}</div>
          <div class="suggestion-hook">"${escapeHtml(idea.hook || '')}"</div>
        </div>
      `).join('');

      elements.suggestionsGrid.querySelectorAll('.suggestion-card').forEach(card => {
        card.addEventListener('click', () => {
          const topic = card.getAttribute('data-topic');
          const arch = card.getAttribute('data-archetype');
          const angle = card.getAttribute('data-angle');
          elements.inputTopic.value = topic;
          if (elements.formArchetypeSelect && arch) {
            elements.formArchetypeSelect.value = arch;
          }
          if (elements.formEditorialAngleSelect && angle) {
            elements.formEditorialAngleSelect.value = angle;
          }
          elements.inputTopic.focus();
          showToast(`Pauta especialista carregada! Clique em "Gerar" para criar o pacote.`, 'success');
        });
      });

      elements.aiSuggestionsBox.classList.remove('hidden');
      showToast('Pautas sugeridas com sucesso!', 'success');
    } catch (err) {
      showToast(`Erro na ideação: ${err.message}`, 'error');
    } finally {
      elements.btnSuggestTopics.disabled = false;
      elements.btnSuggestText.textContent = 'Sugerir Ideias de Pautas (IA)';
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[m]);
  }

  function startGenerationStream() {
    const isTopic = state.currentMode === 'topic';
    const url = elements.inputUrl?.value?.trim() || '';
    const topic = elements.inputTopic?.value?.trim() || '';
    const archetype = elements.formArchetypeSelect?.value || 'dica';
    const visualStyle = elements.formVisualStyleSelect?.value || 'dark-cinematic';
    const designTemplate = document.getElementById('form-design-template-select')?.value || 'auto';
    const colorTheme = document.getElementById('form-color-theme-select')?.value || 'brand';
    const editorialAngle = elements.formEditorialAngleSelect?.value || 'equilibrado';
    const editorialDepth = elements.formEditorialDepthSelect?.value || 'especialista';
    const conversionGoal = elements.formConversionGoalSelect?.value || 'autoridade';
    const dataAnchor = elements.formDataAnchorInput?.value?.trim() || '';
    const targetAudienceOverride = elements.formTargetAudienceInput?.value?.trim() || '';
    const clientId = elements.formClientSelect.value;
    const provider = elements.formProviderSelect.value;
    const model = elements.formModelInput.value.trim();
    const aiImage = isTopic ? true : elements.toggleAiImage.checked;
    const imageProvider = elements.formImageProviderSelect?.value || 'pollinations';

    if (!isTopic && !url) {
      showToast('Por favor, informe a URL do artigo.', 'warning');
      return;
    }
    if (isTopic && !topic) {
      showToast('Por favor, descreva ou selecione o tema/pauta do cliente.', 'warning');
      return;
    }

    elements.pipelineMonitor.classList.remove('hidden');
    elements.resultsStudio.classList.add('hidden');
    elements.btnGenerate.disabled = true;
    elements.btnGenerateText.textContent = 'Processando...';

    resetSteps();
    elements.pipelineMonitor.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const token = localStorage.getItem('pub_rs_token');
    const queryParams = new URLSearchParams({
      mode: isTopic ? 'topic' : 'url',
      url,
      topic,
      archetype,
      visualStyle,
      designTemplate,
      colorTheme,
      clientId,
      provider,
      model,
      aiImage,
      imageProvider,
      editorialAngle,
      editorialDepth,
      conversionGoal,
      dataAnchor,
      targetAudienceOverride
    });
    if (token) {
      queryParams.append('token', token);
    }

    const eventSource = new EventSource(`/api/generate/stream?${queryParams.toString()}`);

    eventSource.addEventListener('progress', (e) => {
      const data = JSON.parse(e.data);
      updatePipelineStep(data);
    });

    eventSource.addEventListener('done', (e) => {
      const data = JSON.parse(e.data);
      eventSource.close();
      elements.btnGenerate.disabled = false;
      elements.btnGenerateText.textContent = isTopic ? 'Gerar Publicações por Interesses' : 'Gerar Pacote Omnichannel';
      elements.pipelineMainStatus.textContent = 'Concluído com Sucesso!';
      elements.pipelineMainStatus.classList.remove('pulse');

      state.currentPackage = data;
      displayResults(data);
      loadUserProfile();
      showToast('Pacote omnichannel gerado com sucesso!', 'success');
    });

    eventSource.addEventListener('error', (e) => {
      eventSource.close();
      elements.btnGenerate.disabled = false;
      elements.btnGenerateText.textContent = isTopic ? 'Gerar Publicações por Interesses' : 'Gerar Pacote Omnichannel';
      elements.pipelineMainStatus.textContent = 'Falha na Execução';
      elements.pipelineMainStatus.classList.remove('pulse');

      let errMsg = 'Ocorreu um erro no pipeline.';
      try {
        const data = JSON.parse(e.data);
        if (data.error) errMsg = data.error;
      } catch {}

      showToast(errMsg, 'error');
    });
  }

  function resetSteps() {
    for (let i = 1; i <= 4; i++) {
      const step = elements.steps[i];
      if (step?.card) {
        step.card.classList.remove('active', 'completed', 'error');
        if (step.detail) step.detail.textContent = 'Aguardando...';
      }
    }
  }

  function updatePipelineStep(progress) {
    const stepNum = progress.step;
    if (!stepNum || !elements.steps[stepNum]) return;

    const stepObj = elements.steps[stepNum];

    if (progress.status === 'started' || progress.status === 'active') {
      stepObj.card.classList.add('active');
      stepObj.card.classList.remove('completed');
      if (stepObj.detail) stepObj.detail.textContent = progress.message;
    } else if (progress.status === 'completed' || progress.status === 'done') {
      stepObj.card.classList.remove('active');
      stepObj.card.classList.add('completed');
      if (stepObj.detail) stepObj.detail.textContent = progress.message || 'Concluído';
    } else if (progress.status === 'error') {
      stepObj.card.classList.add('error');
      if (stepObj.detail) stepObj.detail.textContent = progress.message || 'Erro nesta etapa';
    }
  }

  // ===========================================================================
  // 4. EXIBIÇÃO DE RESULTADOS NO STUDIO
  // ===========================================================================
  function displayResults(data) {
    if (!data) return;

    // Garante que o estado global do pacote esteja sempre consistente
    state.currentPackage = data;
    if (data.packageId && elements.resultsStudio) {
      elements.resultsStudio.setAttribute('data-package-id', data.packageId);
    }
    syncDesignStudioSelection(data.article);

    // Badges do Header
    elements.resClientTag.textContent = data.client?.brandName || data.client?.name || data.client || 'Cliente';
    elements.resArticleTitle.textContent = data.article?.title || 'Artigo';
    elements.resEngineTag.textContent = data.copies?.meta?.generator || 'pub_rs Engine';
    elements.resDateTag.textContent = new Date().toLocaleTimeString('pt-BR');
    if (elements.resArticleLink) {
      if (data.article?.url && !data.article?.isTopicMode) {
        elements.resArticleLink.classList.remove('hidden');
        elements.resArticleLink.href = data.article.url;
        elements.resArticleLink.textContent = 'Ver link original ↗';
      } else {
        elements.resArticleLink.classList.add('hidden');
      }
    }

    // 0.5 Badges do Motor de Decisão Jev (TypeSafe AI)
    const jev = data.jev || data.article?.jev;
    if (jev && elements.resJevContainer) {
      elements.resJevContainer.classList.remove('hidden');

      if (elements.resJevFit) {
        elements.resJevFit.textContent = `🎯 Fit: ${jev.fitScore ?? 85}%`;
      }

      if (elements.resJevSafety) {
        const safety = (jev.brandSafety || 'safe').toLowerCase();
        elements.resJevSafety.className = `jev-badge jev-badge-safety ${safety}`;
        if (safety === 'safe') {
          elements.resJevSafety.textContent = '🛡️ Seguro';
        } else if (safety === 'warning') {
          elements.resJevSafety.textContent = '⚠️ Alerta de Tom';
        } else {
          elements.resJevSafety.textContent = '🚫 Não Recomendado';
        }
      }

      if (elements.resJevChannel) {
        const ch = (jev.recommendedChannels || 'omnichannel').replace('_', ' ').toUpperCase();
        elements.resJevChannel.textContent = `📢 Canal: ${ch}`;
      }

      if (elements.resJevViral) {
        elements.resJevViral.textContent = `🔥 Viral: ${jev.viralPotential ?? 4.2}/5`;
      }

      if (elements.resJevArchetype) {
        const arch = (jev.recommendedArchetype || 'editorial').replace(/_/g, ' ');
        elements.resJevArchetype.textContent = `📐 ${arch.charAt(0).toUpperCase() + arch.slice(1)}`;
      }
    } else if (elements.resJevContainer) {
      elements.resJevContainer.classList.add('hidden');
    }

    // 0.6 Badges da Matriz Editorial Especialista (Modo Interesses/Tema Livre)
    if (elements.resEditorialStrip) {
      if (data.article?.isTopicMode) {
        elements.resEditorialStrip.classList.remove('hidden');
        if (elements.resEditorialArch) {
          const arch = data.article.archetype || 'dica';
          elements.resEditorialArch.textContent = `💡 Arquétipo: ${arch.toUpperCase()}`;
        }
        if (elements.resEditorialAngle) {
          const angle = data.article.editorialAngle || 'equilibrado';
          elements.resEditorialAngle.textContent = `⚖️ Viés: ${angle.toUpperCase()}`;
        }
        if (elements.resEditorialDepth) {
          const depth = data.article.editorialDepth || 'especialista';
          elements.resEditorialDepth.textContent = `🧠 Profundidade: ${depth.toUpperCase()}`;
        }
        if (elements.resEditorialGoal) {
          const goal = data.article.conversionGoal || 'autoridade';
          elements.resEditorialGoal.textContent = `⭐ Objetivo: ${goal.toUpperCase()}`;
        }
      } else {
        elements.resEditorialStrip.classList.add('hidden');
      }
    }

    // Reset A/B Hook pill selection to 'original'
    state.currentHook = 'original';
    if (elements.btnHookPills) {
      elements.btnHookPills.forEach(p => {
        p.classList.toggle('active', p.getAttribute('data-hook') === 'original');
      });
    }

    // 1. Copies
    renderCurrentNetworkCopy();

    // 2. Mídias
    renderMediaGallery(data.packageId);
    renderVideoSection(data.packageId, data.video || data.payload?.video);

    // 2.5 Carrossel em Slides e PDF
    renderCarouselView(data.packageId, data.carousel || data.payload?.carousel);

    // 3. Relatório Executivo
    if (data.reportMd) {
      elements.reportContainer.innerHTML = simpleMarkdownToHtml(data.reportMd);
    } else {
      elements.reportContainer.innerHTML = simpleMarkdownToHtml(generateSummaryMarkdown(data));
    }

    // 4. Payload JSON
    const fullPayload = {
      client: data.client,
      article: data.article,
      copies: data.copies,
      images: data.images,
      carousel: data.carousel || data.payload?.carousel || null,
      webhookResult: data.webhookResult
    };
    elements.payloadContainer.textContent = JSON.stringify(fullPayload, null, 2);

    elements.resultsStudio.classList.remove('hidden');
    elements.resultsStudio.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderCurrentNetworkCopy() {
    if (!state.currentPackage?.copies) return;
    const copies = state.currentPackage.copies;
    const net = state.currentNetwork;
    const hooks = copies.hooks || {};

    const netLabels = {
      linkedin: 'LinkedIn Post',
      instagram: 'Instagram Feed (Carrossel / Retrato)',
      stories: 'Instagram Stories (Teaser)',
      twitter: 'X (Twitter) Post',
      threads: 'Threads Post',
      facebook: 'Facebook Post',
      googlebusiness: 'Google Perfil da Empresa (Novidades)',
      tiktok: 'TikTok (Vídeo Vertical)'
    };

    elements.currentNetName.textContent = netLabels[net] || 'Post';

    let postText = '';
    let firstComment = '';
    let formatDesc = '';
    let isThreadMode = false;
    let threadItems = [];

    if (net === 'linkedin') {
      postText = copies.linkedin?.post || '';
      firstComment = copies.linkedin?.firstComment || '';
      formatDesc = 'Formato ideal: 16:9 ou 4:5 Retrato · Resumo com link';
    } else if (net === 'instagram') {
      postText = copies.instagram?.post || '';
      firstComment = copies.instagram?.firstComment || '';
      formatDesc = 'Padrão Oficial: 4:5 Retrato (Feed) · Resumo com link';
    } else if (net === 'stories') {
      postText = copies.stories?.post || '';
      formatDesc = 'Formato ideal: 9:16 Vertical (Teaser)';
    } else if (net === 'twitter') {
      postText = copies.twitter?.post || (Array.isArray(copies.twitter?.thread) ? copies.twitter.thread[0] : '');
      formatDesc = 'Padrão X/Twitter: Somente o ponto fundamental (sem título)';
      isThreadMode = false;
    } else if (net === 'threads') {
      if (Array.isArray(copies.threads?.thread) && copies.threads.thread.length > 0) {
        threadItems = copies.threads.thread;
        postText = threadItems.join('\n\n───────────────\n\n');
        isThreadMode = true;
      } else {
        postText = copies.threads?.post || '';
      }
      formatDesc = 'Formato ideal: 1:1 Quadrado';
    } else if (net === 'facebook') {
      postText = copies.facebook?.post || '';
      firstComment = copies.facebook?.firstComment || '';
      formatDesc = 'Formato ideal: 16:9 ou 4:5 Retrato · Resumo com link';
    } else if (net === 'googlebusiness') {
      postText = (typeof copies.googlebusiness === 'string' ? copies.googlebusiness : copies.googlebusiness?.post) || copies.linkedin?.post || '';
      formatDesc = 'Formato ideal: 16:9 ou 1:1 Quadrado · Resumo objetivo até 1500 caracteres';
    } else if (net === 'tiktok') {
      postText = (typeof copies.tiktok === 'string' ? copies.tiktok : copies.tiktok?.post) || '';
      formatDesc = 'Formato obrigatório: 9:16 Vertical Vídeo · Legenda dinâmica e hashtags';
    }

    // Gerenciador de Ganchos A/B (LinkedIn, Instagram e Facebook)
    const supportsHooks = (net === 'linkedin' || net === 'instagram' || net === 'facebook');
    const hasAlternativeHooks = Boolean(hooks.contrarian || hooks.dataDriven || hooks.storytelling);

    if (elements.hooksPickerCard) {
      if (supportsHooks && hasAlternativeHooks) {
        elements.hooksPickerCard.classList.remove('hidden');

        // Se o usuário selecionou um gancho alternativo
        if (state.currentHook !== 'original' && hooks[state.currentHook]) {
          const replacementHook = hooks[state.currentHook];
          const lines = postText.split('\n');
          let firstParaIdx = 0;
          while (firstParaIdx < lines.length && !lines[firstParaIdx].trim()) {
            firstParaIdx++;
          }
          if (firstParaIdx < lines.length) {
            lines[firstParaIdx] = replacementHook;
            postText = lines.join('\n');
          } else {
            postText = replacementHook + '\n\n' + postText;
          }
        }
      } else {
        elements.hooksPickerCard.classList.add('hidden');
      }
    }

    elements.currentNetFormat.textContent = formatDesc;

    if (isThreadMode && threadItems.length > 1) {
      if (elements.copyBoxStandard) elements.copyBoxStandard.classList.add('hidden');
      if (elements.threadViewContainer) elements.threadViewContainer.classList.remove('hidden');
      renderThreadCards(threadItems);
    } else {
      if (elements.copyBoxStandard) elements.copyBoxStandard.classList.remove('hidden');
      if (elements.threadViewContainer) elements.threadViewContainer.classList.add('hidden');
      elements.currentPostText.textContent = postText;
    }

    if (net === 'twitter') {
      elements.currentCharCount.textContent = `${postText.length} / 280 caracteres · Formato Padrão do X (Ponto Fundamental, Título na Imagem)`;
    } else if (['linkedin', 'instagram', 'facebook'].includes(net)) {
      elements.currentCharCount.textContent = `${postText.length} / 1700 caracteres · Resumo Editorial com Link da Matéria`;
    } else {
      elements.currentCharCount.textContent = `${postText.length} caracteres`;
    }

    if (firstComment) {
      elements.firstCommentWrap.classList.remove('hidden');
      elements.currentCommentText.textContent = firstComment;
    } else {
      elements.firstCommentWrap.classList.add('hidden');
    }
  }

  function renderThreadCards(items) {
    if (!elements.threadCardsList) return;
    elements.threadCardsList.innerHTML = items.map((t, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === items.length - 1;
      const badge = isFirst ? 'GANCHO 🧵' : (isLast ? 'CTA & LINK 🔗' : `PONTO #${idx + 1}`);
      return `
        <div class="thread-item-card glass-panel">
          <div class="thread-item-header">
            <span class="thread-item-badge">${badge} (${idx + 1}/${items.length})</span>
            <span class="thread-item-chars">${t.length} caracteres</span>
            <button type="button" class="btn-copy-thread-part" data-tweet-index="${idx}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              <span>Copiar</span>
            </button>
          </div>
          <div class="thread-item-body">${escapeHtml(t)}</div>
        </div>
      `;
    }).join('');

    elements.threadCardsList.querySelectorAll('.btn-copy-thread-part').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-tweet-index'), 10);
        if (items[idx]) {
          copyToClipboard(items[idx], `Tweet ${idx + 1} copiado!`);
        }
      });
    });
  }

  function renderCarouselView(packageId, carouselData, timestamp = Date.now()) {
    if (!packageId) return;

    const q = timestamp ? `?t=${timestamp}` : '';
    const pdfUrl = `/api/media/${packageId}/carousel_linkedin.pdf${q}`;
    if (elements.btnOpenPdf) elements.btnOpenPdf.href = pdfUrl;
    if (elements.btnDlCarouselPdf) elements.btnDlCarouselPdf.href = pdfUrl;

    if (!carouselData || !Array.isArray(carouselData.slides) || carouselData.slides.length === 0) {
      if (elements.carouselSlidesGrid) {
        elements.carouselSlidesGrid.innerHTML = `
          <div class="carousel-empty-state">
            <p>O carrossel está sendo processado ou não possui slides disponíveis para este pacote.</p>
          </div>
        `;
      }
      return;
    }

    if (elements.carouselTitleDisplay) {
      elements.carouselTitleDisplay.textContent = carouselData.title || 'Carrossel Estruturado em Slides';
    }
    if (elements.carouselSlidesBadge) {
      const verifiedTag = carouselData.audit?.verified ? ' • ✓ Revisado' : '';
      elements.carouselSlidesBadge.textContent = `${carouselData.slidesCount || carouselData.slides.length} Slides${verifiedTag}`;
    }

    if (elements.carouselSlidesGrid) {
      elements.carouselSlidesGrid.innerHTML = carouselData.slides.map(s => {
        const jpgUrl = `/api/media/${packageId}/carousel/${s.jpg}${q}`;
        const webpUrl = `/api/media/${packageId}/carousel/${s.webp}${q}`;
        const typeLabel = s.type === 'cover' ? 'Capa / Gancho' : (s.type === 'cta' ? 'Fechamento & CTA' : `Slide #${String(s.index).padStart(2, '0')}`);

        return `
          <div class="carousel-slide-card glass-panel">
            <div class="slide-card-header">
              <span class="slide-index-pill">${typeLabel}</span>
              <span class="slide-ratio-pill">4:5</span>
            </div>
            <div class="slide-thumb-wrap">
              <img src="${jpgUrl}" alt="Slide ${s.index}" class="slide-thumb-img" loading="lazy" onerror="this.src='${webpUrl}'">
            </div>
            <div class="slide-card-footer">
              <span class="slide-name-text" title="${escapeHtml(s.name || '')}">${escapeHtml(s.name || `Slide ${s.index}`)}</span>
              <div class="slide-dl-actions">
                <a href="${jpgUrl}" download="slide_${String(s.index).padStart(2, '0')}.jpg" class="btn-slide-dl">JPG</a>
                <a href="${webpUrl}" download="slide_${String(s.index).padStart(2, '0')}.webp" class="btn-slide-dl">WebP</a>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  function renderMediaGallery(packageId, timestamp = null) {
    if (!packageId) return;

    const query = timestamp ? `?t=${timestamp}` : '';
    const setImg = (elImg, elWebp, elJpg, baseName) => {
      const webpUrl = `/api/media/${packageId}/${baseName}.webp${query}`;
      const jpgUrl = `/api/media/${packageId}/${baseName}.jpg${query}`;

      if (elImg) {
        elImg.src = webpUrl;
        elImg.onerror = () => { elImg.src = jpgUrl; };
      }

      if (elWebp) elWebp.href = webpUrl;
      if (elJpg) elJpg.href = jpgUrl;
    };

    setImg(elements.img16x9, elements.linkWebp16x9, elements.linkJpg16x9, 'linkedin_twitter_facebook_16x9');
    setImg(elements.img4x5, elements.linkWebp4x5, elements.linkJpg4x5, 'instagram_feed_portrait_4x5');
    setImg(elements.img1x1, elements.linkWebp1x1, elements.linkJpg1x1, 'instagram_threads_square_1x1');
    setImg(elements.img9x16, elements.linkWebp9x16, elements.linkJpg9x16, 'instagram_stories_reels_9x16');
  }

  // ---------------------------------------------------------------------------
  // GESTÃO DE VÍDEO DO PACOTE (OPÇÃO A: REELS / LINKEDIN / X)
  // ---------------------------------------------------------------------------
  function renderVideoSection(packageId, videoData) {
    if (!elements.videoBadgeText) return;

    if (videoData && videoData.url) {
      if (elements.videoPlayerContainer) elements.videoPlayerContainer.style.display = 'block';
      if (elements.videoUploadArea) elements.videoUploadArea.style.display = 'none';
      if (elements.videoElement) {
        elements.videoElement.src = videoData.url;
        elements.videoElement.load();
      }
      if (elements.videoBadgeText) {
        elements.videoBadgeText.textContent = '🎬 Vídeo Ativo (Reels / Post)';
        elements.videoBadgeText.style.background = 'rgba(16, 185, 129, 0.2)';
        elements.videoBadgeText.style.color = '#34d399';
        elements.videoBadgeText.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      }
      if (elements.btnDownloadVideo) {
        elements.btnDownloadVideo.href = videoData.url;
      }
    } else {
      if (elements.videoPlayerContainer) elements.videoPlayerContainer.style.display = 'none';
      if (elements.videoUploadArea) elements.videoUploadArea.style.display = 'block';
      if (elements.videoDropzone) elements.videoDropzone.style.display = 'block';
      if (elements.videoUploadSpinner) elements.videoUploadSpinner.style.display = 'none';
      if (elements.videoElement) {
        elements.videoElement.pause();
        elements.videoElement.src = '';
      }
      if (elements.videoBadgeText) {
        elements.videoBadgeText.textContent = 'Sem vídeo anexado';
        elements.videoBadgeText.style.background = '';
        elements.videoBadgeText.style.color = '';
        elements.videoBadgeText.style.borderColor = '';
      }
    }
  }

  function setupVideoListeners() {
    if (!elements.videoDropzone || !elements.inputVideoFile) return;

    const triggerFileSelect = () => elements.inputVideoFile.click();
    elements.videoDropzone.addEventListener('click', triggerFileSelect);
    if (elements.btnChangeVideo) {
      elements.btnChangeVideo.addEventListener('click', triggerFileSelect);
    }

    elements.videoDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      elements.videoDropzone.style.borderColor = '#38bdf8';
      elements.videoDropzone.style.background = 'rgba(56, 189, 248, 0.1)';
    });

    elements.videoDropzone.addEventListener('dragleave', () => {
      elements.videoDropzone.style.borderColor = 'rgba(56, 189, 248, 0.4)';
      elements.videoDropzone.style.background = 'rgba(56, 189, 248, 0.04)';
    });

    elements.videoDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      elements.videoDropzone.style.borderColor = 'rgba(56, 189, 248, 0.4)';
      elements.videoDropzone.style.background = 'rgba(56, 189, 248, 0.04)';
      if (e.dataTransfer?.files?.length > 0) {
        handleVideoUpload(e.dataTransfer.files[0]);
      }
    });

    elements.inputVideoFile.addEventListener('change', (e) => {
      if (e.target.files?.length > 0) {
        handleVideoUpload(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Alternância entre Upload Manual e Gerador IA (Opção C)
    if (elements.btnTabVideoUpload && elements.btnTabVideoAi) {
      elements.btnTabVideoUpload.addEventListener('click', () => {
        elements.btnTabVideoUpload.classList.add('active');
        elements.btnTabVideoAi.classList.remove('active');
        if (elements.videoUploadArea) elements.videoUploadArea.style.display = 'block';
        if (elements.videoAiArea) elements.videoAiArea.style.display = 'none';
      });

      elements.btnTabVideoAi.addEventListener('click', () => {
        elements.btnTabVideoAi.classList.add('active');
        elements.btnTabVideoUpload.classList.remove('active');
        if (elements.videoUploadArea) elements.videoUploadArea.style.display = 'none';
        if (elements.videoAiArea) elements.videoAiArea.style.display = 'block';
      });
    }

    // Botão de Disparo do Gerador de Vídeo IA (Opção C)
    if (elements.btnTriggerAiVideo) {
      elements.btnTriggerAiVideo.addEventListener('click', handleAiVideoGeneration);
    }

    if (elements.btnRemoveVideo) {
      elements.btnRemoveVideo.addEventListener('click', async () => {
        const packageId = state.currentPackage?.packageId;
        if (!packageId) return;

        if (!confirm('Deseja realmente remover o vídeo anexado deste pacote?')) return;

        try {
          const res = await fetch(`/api/packages/${packageId}/video`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${state.token}`
            }
          });
          const data = await res.json();
          if (res.ok) {
            delete state.currentPackage.video;
            renderVideoSection(packageId, null);
            showToast('Vídeo removido do pacote com sucesso.', 'info');
          } else {
            showToast(`Falha ao remover vídeo: ${data.error}`, 'error');
          }
        } catch (err) {
          showToast(`Erro na requisição: ${err.message}`, 'error');
        }
      });
    }

    const btnSendVideo360 = document.getElementById('btn-send-video360');
    if (btnSendVideo360) {
      btnSendVideo360.addEventListener('click', async () => {
        const packageId = state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
        if (!packageId) {
          showToast('Gere ou abra um pacote primeiro para enviar ao Video360 Studio.', 'warning');
          return;
        }
        const captionStyle = document.getElementById('select-video360-style')?.value || 'hormozi-bold';
        const orig = btnSendVideo360.textContent;
        btnSendVideo360.disabled = true;
        btnSendVideo360.textContent = '🎬 Enviando ao Diretor IA...';
        try {
          const res = await authFetch(`/api/packages/${encodeURIComponent(packageId)}/send-to-video360`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              formats: ['9:16', '16:9'],
              captionStyle,
              quality: 'hd720',
              autoHeal: true,
              autoRender: true
            })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            throw new Error(data.error || 'Falha ao enviar para Video360 Studio.');
          }
          showToast('🎬 Enviado ao Video360 Studio! Render 720p + Piloto Automático QA iniciado — abrindo o Estúdio...', 'success');
          if (data.projectUrl) {
            window.open(data.projectUrl, '_blank', 'noopener');
          }
        } catch (err) {
          showToast(`✕ ${err.message}`, 'error');
        } finally {
          btnSendVideo360.disabled = false;
          btnSendVideo360.textContent = orig;
        }
      });
    }
  }

  async function handleVideoUpload(file) {
    const packageId = state.currentPackage?.packageId;
    if (!packageId) {
      showToast('Nenhum pacote selecionado para anexar o vídeo.', 'error');
      return;
    }

    if (!file) return;

    const validExts = ['.mp4', '.mov', '.webm'];
    const fileName = file.name.toLowerCase();
    const hasValidExt = validExts.some(ext => fileName.endsWith(ext));
    if (!hasValidExt) {
      showToast('Formato inválido. Por favor, envie um arquivo .mp4, .mov ou .webm.', 'error');
      return;
    }

    if (file.size > 250 * 1024 * 1024) {
      showToast('O arquivo excede o limite máximo permitido de 250 MB.', 'error');
      return;
    }

    try {
      if (elements.videoDropzone) elements.videoDropzone.style.display = 'none';
      if (elements.videoUploadSpinner) elements.videoUploadSpinner.style.display = 'block';
      if (elements.videoUploadStatusText) {
        elements.videoUploadStatusText.textContent = `Enviando "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`;
      }

      const res = await fetch(`/api/packages/${packageId}/video?filename=${encodeURIComponent(file.name)}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${state.token}`,
          'Content-Type': file.type || 'video/mp4'
        },
        body: file
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha no upload do vídeo.');
      }

      state.currentPackage.video = data.video;
      renderVideoSection(packageId, data.video);
      showToast('🎬 Vídeo anexado com sucesso ao pacote!', 'success');
    } catch (err) {
      showToast(`Erro no upload: ${err.message}`, 'error');
      if (elements.videoDropzone) elements.videoDropzone.style.display = 'block';
      if (elements.videoUploadSpinner) elements.videoUploadSpinner.style.display = 'none';
    }
  }

  async function handleAiVideoGeneration() {
    const packageId = state.currentPackage?.packageId;
    if (!packageId) {
      showToast('Nenhum pacote selecionado para gerar o vídeo.', 'error');
      return;
    }

    const voice = elements.selectAiVoice ? elements.selectAiVoice.value : 'pt-BR';

    try {
      if (elements.btnTriggerAiVideo) elements.btnTriggerAiVideo.disabled = true;
      if (elements.videoAiSpinner) elements.videoAiSpinner.style.display = 'block';

      // Animação textual de progresso
      const steps = [
        '📝 Roteirizando pontos em 5 cenas dinâmicas...',
        '🎙️ Sintetizando locução neural em português...',
        '🎨 Renderizando frames verticais (9:16) com legendas...',
        '🎞️ Montando clipe final MP4 com sincronia labial e áudio...'
      ];
      let stepIdx = 0;
      const progressTimer = setInterval(() => {
        stepIdx = (stepIdx + 1) % steps.length;
        if (elements.videoAiStatusStep) {
          elements.videoAiStatusStep.textContent = steps[stepIdx];
        }
      }, 5000);

      const res = await fetch(`/api/packages/${packageId}/generate-video`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${state.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ voice })
      });

      clearInterval(progressTimer);

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao gerar vídeo com IA.');
      }

      state.currentPackage.video = data.video;
      renderVideoSection(packageId, data.video);
      showToast('✨ Vídeo com locução IA e legendas gerado com sucesso!', 'success');

    } catch (err) {
      showToast(`Erro na geração de vídeo IA: ${err.message}`, 'error');
    } finally {
      if (elements.btnTriggerAiVideo) elements.btnTriggerAiVideo.disabled = false;
      if (elements.videoAiSpinner) elements.videoAiSpinner.style.display = 'none';
    }
  }

  // ---------------------------------------------------------------------------
  // GESTÃO DE IMAGEM DE FUNDO (BACKGROUND DO PACOTE NO ESTÚDIO)
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // ESTÚDIO DE DESIGN: TROCA INSTANTÂNEA DE TEMPLATES & PALETAS (CUSTO ZERO IA)
  // ---------------------------------------------------------------------------
  let activeStudioTemplate = 'editorial-dark';
  let activeStudioPalette = 'brand';

  function syncDesignStudioSelection(article = {}) {
    activeStudioTemplate = article?.designTemplate || 'editorial-dark';
    activeStudioPalette = article?.colorTheme || 'brand';

    document.querySelectorAll('#studio-design-templates-grid .design-tpl-card').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-template') === activeStudioTemplate);
    });
    document.querySelectorAll('#studio-palette-pills .palette-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-palette') === activeStudioPalette);
    });
  }

  function setupDesignStudioListeners() {
    const grid = document.getElementById('studio-design-templates-grid');
    const paletteGroup = document.getElementById('studio-palette-pills');
    const statusEl = document.getElementById('design-studio-status');

    async function applyRestyle(templateId, paletteId) {
      const packageId = state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
      if (!packageId) {
        showToast('Gere ou abra um pacote primeiro para trocar o design.', 'warning');
        return;
      }

      activeStudioTemplate = templateId;
      activeStudioPalette = paletteId;
      syncDesignStudioSelection({ designTemplate: templateId, colorTheme: paletteId });

      const allBtns = document.querySelectorAll('#studio-design-templates-grid .design-tpl-card, #studio-palette-pills .palette-pill');
      allBtns.forEach(b => { b.disabled = true; });
      if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.textContent = '🎨 Aplicando novo design nos 4 formatos e no Carrossel PDF...';
      }

      try {
        const res = await authFetch(`/api/packages/${packageId}/restyle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            designTemplate: templateId,
            colorTheme: paletteId,
            includeCarousel: true
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Falha ao aplicar novo design.');

        const ts = data.timestamp || Date.now();
        if (state.currentPackage) {
          if (!state.currentPackage.article) state.currentPackage.article = {};
          state.currentPackage.article.designTemplate = data.designTemplate;
          state.currentPackage.article.colorTheme = data.colorTheme;
          if (data.images) state.currentPackage.images = data.images;
          if (data.carousel) state.currentPackage.carousel = data.carousel;
        }

        renderMediaGallery(packageId, ts);
        if (data.carousel) {
          renderCarouselView(packageId, data.carousel);
          // Força refresh visual nas imagens dos slides do carrossel com cache-buster
          document.querySelectorAll('#carousel-slides-grid img').forEach(img => {
            const cleanSrc = img.src.split('?')[0];
            img.src = `${cleanSrc}?t=${ts}`;
          });
        }

        showToast(`✨ ${data.message}`, 'success');
      } catch (err) {
        showToast(`✕ Erro ao trocar design: ${err.message}`, 'error');
      } finally {
        allBtns.forEach(b => { b.disabled = false; });
        if (statusEl) {
          statusEl.classList.add('hidden');
          statusEl.textContent = '';
        }
      }
    }

    if (grid) {
      grid.querySelectorAll('.design-tpl-card').forEach(btn => {
        btn.addEventListener('click', () => {
          const tpl = btn.getAttribute('data-template');
          if (tpl) applyRestyle(tpl, activeStudioPalette);
        });
      });
    }

    if (paletteGroup) {
      paletteGroup.querySelectorAll('.palette-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          const pal = btn.getAttribute('data-palette');
          if (pal) applyRestyle(activeStudioTemplate, pal);
        });
      });
    }

    const btnRerenderCarousel = document.getElementById('btn-rerender-carousel');
    if (btnRerenderCarousel) {
      btnRerenderCarousel.addEventListener('click', () => {
        applyRestyle(activeStudioTemplate, activeStudioPalette);
      });
    }
  }

  function setupBgImageListeners() {
    if (elements.btnUploadBgImage && elements.inputBgImageFile) {
      elements.btnUploadBgImage.addEventListener('click', () => {
        elements.inputBgImageFile.click();
      });

      elements.inputBgImageFile.addEventListener('change', async (e) => {
        if (!e.target.files || e.target.files.length === 0) return;
        const file = e.target.files[0];
        e.target.value = '';
        await handleBgImageUpload(file);
      });
    }

    if (elements.btnRegenerateBgAi) {
      elements.btnRegenerateBgAi.addEventListener('click', handleBgImageRegenerate);
    }
  }

  async function handleBgImageRegenerate() {
    const packageId = state.currentPackage?.packageId;
    if (!packageId) {
      showToast('Nenhum pacote carregado para regenerar imagem.', 'warning');
      return;
    }

    try {
      if (elements.bgImageSpinner) elements.bgImageSpinner.style.display = 'block';
      if (elements.btnRegenerateBgAi) elements.btnRegenerateBgAi.disabled = true;
      if (elements.btnUploadBgImage) elements.btnUploadBgImage.disabled = true;

      const imageProvider = elements.selectBgImageProvider?.value || 'pollinations';
      const token = localStorage.getItem('pub_rs_token') || state.token;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/packages/${packageId}/regenerate-image`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageProvider,
          visualStyle: state.currentPackage?.article?.visualStyle || 'dark-cinematic'
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao regenerar imagem de fundo.');

      const ts = Date.now();
      renderMediaGallery(packageId, ts);
      if (data.carousel) {
        if (state.currentPackage) state.currentPackage.carousel = data.carousel;
        renderCarouselView(packageId, data.carousel);
        document.querySelectorAll('#carousel-slides-grid img').forEach(img => {
          img.src = `${img.src.split('?')[0]}?t=${ts}`;
        });
      }
      showToast('✨ Imagem de background regenerada com IA (posts e carrossel atualizados)!', 'success');
    } catch (err) {
      showToast(`Erro ao regenerar: ${err.message}`, 'error');
    } finally {
      if (elements.bgImageSpinner) elements.bgImageSpinner.style.display = 'none';
      if (elements.btnRegenerateBgAi) elements.btnRegenerateBgAi.disabled = false;
      if (elements.btnUploadBgImage) elements.btnUploadBgImage.disabled = false;
    }
  }

  async function handleBgImageUpload(file) {
    const packageId = state.currentPackage?.packageId;
    if (!packageId) {
      showToast('Nenhum pacote carregado para atualizar imagem.', 'warning');
      return;
    }

    try {
      if (elements.bgImageSpinner) {
        elements.bgImageSpinner.style.display = 'block';
        if (elements.bgImageStatusText) elements.bgImageStatusText.textContent = `Enviando imagem "${file.name}"...`;
      }
      if (elements.btnRegenerateBgAi) elements.btnRegenerateBgAi.disabled = true;
      if (elements.btnUploadBgImage) elements.btnUploadBgImage.disabled = true;

      const token = localStorage.getItem('pub_rs_token') || state.token;
      const headers = { 'Content-Type': file.type || 'image/jpeg' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/packages/${packageId}/upload-image`, {
        method: 'POST',
        headers,
        body: file
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload da imagem.');

      const ts = Date.now();
      renderMediaGallery(packageId, ts);
      if (data.carousel) {
        if (state.currentPackage) state.currentPackage.carousel = data.carousel;
        renderCarouselView(packageId, data.carousel);
        document.querySelectorAll('#carousel-slides-grid img').forEach(img => {
          img.src = `${img.src.split('?')[0]}?t=${ts}`;
        });
      }
      showToast('📤 Nova imagem de fundo aplicada aos posts e carrossel!', 'success');
    } catch (err) {
      showToast(`Erro no upload: ${err.message}`, 'error');
    } finally {
      if (elements.bgImageSpinner) {
        elements.bgImageSpinner.style.display = 'none';
        if (elements.bgImageStatusText) elements.bgImageStatusText.textContent = 'Gerando nova imagem conceitual de background com IA...';
      }
      if (elements.btnRegenerateBgAi) elements.btnRegenerateBgAi.disabled = false;
      if (elements.btnUploadBgImage) elements.btnUploadBgImage.disabled = false;
    }
  }

  // ===========================================================================
  // 5. MODAL DE PUBLICAÇÃO (IMEDIATO OU AGENDADO EM BACKGROUND)
  // ===========================================================================
  function resolveCurrentClientId() {
    if (state.currentPackage?.client) {
      if (typeof state.currentPackage.client === 'object') {
        return state.currentPackage.client.id || 'anaue-design';
      }
      if (typeof state.currentPackage.client === 'string') {
        return state.currentPackage.client;
      }
    }
    return elements.topClientSelect?.value || 'anaue-design';
  }

  async function openPublishDialog(packageId) {
    try {
      if (!packageId) {
        packageId = state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
      }
      if (!packageId) {
        showToast('Nenhum pacote identificado para publicação.', 'warning');
        return;
      }

      if (elements.publishDialogPkgId) {
        elements.publishDialogPkgId.textContent = packageId;
      }

      // Define data/hora padrão: 1 hora no futuro
      const defaultDate = new Date(Date.now() + 60 * 60 * 1000);
      const tzOffset = defaultDate.getTimezoneOffset() * 60000;
      const localISOTime = (new Date(defaultDate.getTime() - tzOffset)).toISOString().slice(0, 16);
      if (elements.publishScheduleTime) {
        elements.publishScheduleTime.value = localISOTime;
      }

      const noticeEl = document.getElementById('publish-media-notice');
      if (noticeEl) {
        if (state.currentPackage?.video) {
          noticeEl.innerHTML = '🎬 <strong>Modo Vídeo Ativo:</strong> As redes compatíveis (Instagram Reels, LinkedIn e X) receberão o vídeo anexado nativamente.';
          noticeEl.style.borderColor = 'rgba(52, 211, 153, 0.4)';
          noticeEl.style.background = 'rgba(16, 185, 129, 0.12)';
          noticeEl.style.color = '#34d399';
        } else {
          noticeEl.innerHTML = '🖼️ <strong>Modo Imagem Ativo:</strong> As redes receberão as imagens geradas com o layout editorial.';
          noticeEl.style.borderColor = 'rgba(56, 189, 248, 0.25)';
          noticeEl.style.background = 'rgba(56, 189, 248, 0.1)';
          noticeEl.style.color = '#38bdf8';
        }
      }

      // Normaliza o ID do cliente garantindo string válida
      const clientId = resolveCurrentClientId();

      // Prioridade 1: Buscar do cache em memória de clientes
      let client = state.clients?.find(c => c.id === clientId) || null;

      // Prioridade 2: Se o pacote já trouxer o objeto de cliente com canais configurados
      if (!client && typeof state.currentPackage?.client === 'object' && state.currentPackage.client.channels) {
        client = state.currentPackage.client;
      }

      // Prioridade 3: Atualizar com a API REST
      try {
        const res = await authFetch(`/api/clients/${encodeURIComponent(clientId)}`);
        if (res.ok) {
          const fresh = await res.json();
          if (fresh && (fresh.id || fresh.brandName)) {
            client = fresh;
          }
        }
      } catch (err) {
        console.warn('Aviso: usando dados locais de cliente:', err.message);
      }

      const chConfig = {
        buffer: Boolean(client?.channels?.buffer?.enabled && (client.channels.buffer.hasToken || client.channels.buffer.accessToken)),
        linkedin: Boolean(client?.channels?.linkedin?.enabled && (client.channels.linkedin.hasToken || client.channels.linkedin.accessToken)),
        twitter: Boolean(client?.channels?.twitter?.enabled && (client.channels.twitter.hasToken || client.channels.twitter.accessToken || client.channels.twitter.bearerToken || client.channels.twitter.apiKey)),
        meta: Boolean(client?.channels?.meta?.enabled && (client.channels.meta.hasToken || client.channels.meta.pageAccessToken)),
        telegram: Boolean(client?.channels?.telegram?.enabled && (client.channels.telegram.hasToken || client.channels.telegram.botToken)),
        webhook: Boolean(client?.channels?.webhook?.enabled !== false && (client?.channels?.webhook?.url || client?.webhookUrl)),
        googlebusiness: Boolean(client?.channels?.googlebusiness?.enabled && (client.channels.googlebusiness.hasToken || client.channels.googlebusiness.hasRefreshToken || client.channels.googlebusiness.accessToken || client.channels.googlebusiness.refreshToken)),
        tiktok: Boolean(client?.channels?.tiktok?.enabled && (client.channels.tiktok.hasToken || client.channels.tiktok.accessToken))
      };

      let activeCount = 0;
      const channelKeys = ['buffer', 'linkedin', 'twitter', 'meta', 'telegram', 'webhook', 'googlebusiness', 'tiktok'];
      channelKeys.forEach(k => {
        const checkEl = document.getElementById(`pub-check-${k}`);
        const badgeEl = document.getElementById(`badge-pub-${k}`);
        const labelEl = document.getElementById(`label-pub-${k}`);
        const isReady = chConfig[k];

        if (checkEl) {
          checkEl.checked = isReady;
          checkEl.disabled = false;
        }
        if (badgeEl) {
          badgeEl.className = `channel-status-pill ${isReady ? 'active' : 'inactive'}`;
          badgeEl.textContent = isReady ? 'Pronto ✓' : 'Não configurado';
        }
        if (labelEl) {
          if (isReady) {
            labelEl.classList.remove('disabled-channel');
            activeCount++;
          } else {
            labelEl.classList.add('disabled-channel');
          }
        }
      });

      // Atualiza texto do LinkedIn indicando se é Perfil Pessoal, Company Page ou Ambos
      const liConfig = client?.channels?.linkedin || {};
      const liType = liConfig.profileType || (liConfig.authorUrn?.includes(':organization:') ? 'organization' : 'person');
      const liSpan = document.querySelector('#label-pub-linkedin span:not(.channel-status-pill)');
      if (liSpan) {
        if (liType === 'both') liSpan.textContent = '💼 LinkedIn (Pessoal & Empresa)';
        else if (liType === 'organization') liSpan.textContent = '💼 LinkedIn (Company Page)';
        else liSpan.textContent = '💼 LinkedIn (Perfil Pessoal)';
      }

      const warningEl = document.getElementById('publish-channels-warning');
      if (warningEl) {
        if (activeCount === 0) {
          warningEl.classList.remove('hidden');
          const brandDisplay = client?.brandName || client?.name || clientId;
          warningEl.innerHTML = `
            <div style="display:flex;align-items:flex-start;gap:10px;">
              <span style="font-size:1.3rem;">⚠️</span>
              <div style="flex:1;">
                <strong>Nenhum canal ativo com credenciais</strong> para <em>${escapeHtml(brandDisplay)}</em>.<br>
                <span style="font-size:0.83rem;opacity:0.9;">Para que as redes sociais recebam o artigo e a mídia, conecte ao menos uma rede (ex: Buffer API ou redes diretas).</span>
                <div style="margin-top:8px;display:flex;gap:8px;">
                  <button type="button" class="btn btn-secondary" style="font-size:0.78rem;padding:4px 10px;" id="btn-quick-config-channels">⚙️ Configurar Redes do Cliente</button>
                  <a href="/guia-redes.html" target="_blank" class="btn btn-ghost" style="font-size:0.78rem;padding:4px 10px;">📖 Ver Guia</a>
                </div>
              </div>
            </div>
          `;
          const btnQuick = document.getElementById('btn-quick-config-channels');
          if (btnQuick) {
            btnQuick.onclick = () => {
              if (elements.modalPublishDialog) elements.modalPublishDialog.classList.add('hidden');
              switchView('management', 'cl-tab-channels');
              if (elements.modalClientSelect) elements.modalClientSelect.value = clientId;
              populateClientModal(clientId);
            };
          }
        } else {
          warningEl.classList.add('hidden');
        }
      }

      // Reseta modo para 'now'
      const radioNow = document.querySelector('input[name="publish-mode"][value="now"]');
      if (radioNow) radioNow.checked = true;
      if (elements.labelModeNow) elements.labelModeNow.classList.add('active');
      if (elements.labelModeSchedule) elements.labelModeSchedule.classList.remove('active');
      if (elements.scheduleDatetimeWrap) elements.scheduleDatetimeWrap.classList.add('hidden');

      if (elements.modalPublishDialog) {
        elements.modalPublishDialog.classList.remove('hidden');
      }
    } catch (err) {
      console.error('Erro ao abrir diálogo de publicação:', err);
      showToast(`Erro ao abrir publicação: ${err.message}`, 'error');
    }
  }

  async function handlePublishConfirm() {
    const packageId = state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
    if (!packageId) {
      showToast('Nenhum pacote carregado para publicação.', 'warning');
      return;
    }

    const mode = document.querySelector('input[name="publish-mode"]:checked')?.value || 'now';
    const scheduledFor = mode === 'schedule' ? elements.publishScheduleTime?.value : null;

    // Coleta canais selecionados
    const targetChannels = [];
    if (document.getElementById('pub-check-webhook')?.checked) targetChannels.push('webhook');
    if (document.getElementById('pub-check-telegram')?.checked) targetChannels.push('telegram');
    if (document.getElementById('pub-check-linkedin')?.checked) targetChannels.push('linkedin');
    if (document.getElementById('pub-check-twitter')?.checked) targetChannels.push('twitter');
    if (document.getElementById('pub-check-buffer')?.checked) targetChannels.push('buffer');
    if (document.getElementById('pub-check-meta')?.checked) targetChannels.push('meta');
    if (document.getElementById('pub-check-googlebusiness')?.checked) targetChannels.push('googlebusiness');
    if (document.getElementById('pub-check-tiktok')?.checked) targetChannels.push('tiktok');

    if (targetChannels.length === 0) {
      showToast('Selecione pelo menos um canal de destino.', 'warning');
      return;
    }

    if (elements.modalPublishDialog) {
      elements.modalPublishDialog.classList.add('hidden');
    }

    if (mode === 'now') {
      // Disparo imediato direto
      await publishCurrentPackageToChannels(targetChannels, packageId);
    } else {
      // Enfileiramento na fila de background
      try {
        showToast('Agendando publicação em background...', 'info');
        const clientId = resolveCurrentClientId();
        const res = await authFetch('/api/queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            packageId,
            clientId,
            scheduledFor,
            targetChannels
          })
        });

        const data = await res.json();
        if (res.ok) {
          showToast(`Publicação agendada para ${new Date(scheduledFor).toLocaleString('pt-BR')}!`, 'success');
        } else {
          showToast(`Erro no agendamento: ${data.error}`, 'error');
        }
      } catch (err) {
        showToast(`Falha no agendamento: ${err.message}`, 'error');
      }
    }
  }

  async function publishCurrentPackageToChannels(targetChannels = null, pkgId = null) {
    const packageId = pkgId || state.currentPackage?.packageId || elements.resultsStudio?.getAttribute('data-package-id');
    if (!packageId) {
      showToast('Nenhum pacote carregado para publicação.', 'warning');
      return;
    }

    if (elements.modalDispatchResult) {
      elements.modalDispatchResult.classList.remove('hidden');
    }
    if (elements.dispatchResultsList) {
      elements.dispatchResultsList.innerHTML = `
        <div class="dispatch-item">
          <p>🚀 Disparando pacote <strong>${escapeHtml(packageId)}</strong> para os canais do cliente...</p>
        </div>
      `;
    }

    try {
      const res = await authFetch(`/api/packages/${encodeURIComponent(packageId)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetChannels })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no disparo');

      renderDispatchResults(data.dispatchResult);
      showToast('Disparo concluído!', 'success');
    } catch (err) {
      if (elements.dispatchResultsList) {
        elements.dispatchResultsList.innerHTML = `
          <div class="dispatch-item">
            <div class="dispatch-badge error">Erro</div>
            <p class="dispatch-detail-msg">${escapeHtml(err.message)}</p>
          </div>
        `;
      }
      showToast(`Erro no disparo: ${err.message}`, 'error');
    }
  }

  function renderDispatchResults(dispatchResult) {
    const channels = dispatchResult?.channels || {};
    const channelKeys = Object.keys(channels);

    // Se nenhum canal ou só canal info indicando skipped ou todos skipped
    const isOnlyInfo = channelKeys.length === 1 && channelKeys[0] === 'info';
    const allSkipped = channelKeys.length > 0 && channelKeys.every(k => channels[k]?.status === 'skipped');

    if (channelKeys.length === 0 || isOnlyInfo || allSkipped) {
      const infoMsg = channels.info?.message || (allSkipped
        ? 'Todos os canais selecionados estão desativados ou sem tokens de acesso configurados no perfil deste cliente.'
        : 'Nenhum canal ativo foi disparado.');
      
      const clientId = resolveCurrentClientId();

      elements.dispatchResultsList.innerHTML = `
        <div class="dispatch-item" style="padding:1.5rem 1rem;text-align:center;">
          <div style="font-size:2rem;margin-bottom:0.6rem;">⚠️</div>
          <h4 style="font-size:1.05rem;font-weight:700;color:#fbbf24;margin-bottom:0.4rem;">Nenhum Canal Ativo Foi Disparado</h4>
          <p style="font-size:0.88rem;color:var(--text-muted);margin-bottom:1.2rem;max-width:480px;margin-left:auto;margin-right:auto;line-height:1.5;">
            ${escapeHtml(infoMsg)}<br><br>
            Para publicar automaticamente no <strong>Instagram, X (Twitter), LinkedIn e Facebook</strong>, ative a integração do <strong>Buffer API</strong> (método recomendado em 1 clique) ou as credenciais das redes diretas nas configurações do cliente.
          </p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-dispatch-edit-client" style="font-size:0.85rem;">⚙️ Configurar Redes do Cliente</button>
            <a href="/guia-redes.html" target="_blank" class="btn btn-secondary" style="font-size:0.85rem;">📖 Ver Guia Passo a Passo</a>
          </div>
        </div>
      `;
      const btnEdit = document.getElementById('btn-dispatch-edit-client');
      if (btnEdit) {
        btnEdit.onclick = () => {
          elements.modalDispatchResult.classList.add('hidden');
          switchView('management', 'cl-tab-channels');
          if (elements.modalClientSelect) elements.modalClientSelect.value = clientId;
          populateClientModal(clientId);
        };
      }
      return;
    }

    const channelLabels = {
      webhook: 'Webhook (n8n / Make / Metricool)',
      telegram: 'Telegram (Bot API)',
      buffer: 'Buffer API',
      linkedin: 'LinkedIn Direct Share',
      twitter: 'X (Twitter API v2)',
      meta: 'Meta (Facebook & Instagram)',
      googlebusiness: 'Google Perfil da Empresa (GBP API)',
      tiktok: 'TikTok (Content Posting API)'
    };

    elements.dispatchResultsList.innerHTML = channelKeys.map(key => {
      const ch = channels[key];
      const isSuccess = ch.status === 'success' || ch.status === 'completed';
      const isSkipped = ch.status === 'skipped';
      const badgeClass = isSuccess ? 'success' : isSkipped ? 'skipped' : 'error';
      const badgeLabel = isSuccess ? 'Enviado ✓' : isSkipped ? 'Não configurado' : 'Falha';

      let detailHtml = '';
      if (ch.results && Array.isArray(ch.results) && ch.results.length > 0) {
        detailHtml = `
          <div class="dispatch-subresults" style="margin-top:0.4rem;">
            ${ch.message ? `<p class="dispatch-detail-msg" style="margin-bottom:0.45rem;font-weight:600;">${escapeHtml(ch.message)}</p>` : ''}
            <div style="display:flex;flex-direction:column;gap:0.35rem;">
              ${ch.results.map(r => `
                <div style="font-size:0.83rem;display:flex;align-items:center;justify-content:space-between;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);padding:0.35rem 0.6rem;border-radius:6px;">
                  <span><strong>${escapeHtml(r.channelName || r.service || r.profileId)}</strong>: ${r.status === 'success' ? 'Publicado com sucesso ✓' : escapeHtml(r.error || 'Falha')}</span>
                  <span class="dispatch-badge ${r.status === 'success' ? 'success' : 'error'}" style="font-size:0.7rem;padding:0.15rem 0.4rem;">${r.status === 'success' ? 'Enviado ✓' : 'Falha'}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else if (ch.postUrl) {
        detailHtml = `<a href="${ch.postUrl}" target="_blank" class="dispatch-url">Ver publicação no LinkedIn ↗</a>`;
      } else if (ch.firstTweetUrl) {
        detailHtml = `<a href="${ch.firstTweetUrl}" target="_blank" class="dispatch-url">Ver fio no X/Twitter ↗</a>`;
      } else if (ch.messageId) {
        detailHtml = `<span class="dispatch-detail-msg">Mensagem enviada com ID #${ch.messageId}</span>`;
      } else if (ch.message) {
        detailHtml = `<span class="dispatch-detail-msg">${escapeHtml(ch.message)}</span>`;
      } else if (ch.error) {
        detailHtml = `<span class="dispatch-detail-msg">${escapeHtml(ch.error)}</span>`;
      } else if (ch.response?.message) {
        detailHtml = `<span class="dispatch-detail-msg">${escapeHtml(ch.response.message)}</span>`;
      }

      return `
        <div class="dispatch-item">
          <div class="dispatch-item-header">
            <span class="dispatch-channel-title">${channelLabels[key] || key}</span>
            <span class="dispatch-badge ${badgeClass}">${badgeLabel}</span>
          </div>
          ${detailHtml}
        </div>
      `;
    }).join('');
  }

  // ===========================================================================
  // 6. GESTÃO DE CLIENTES & FORMULÁRIO COMPLETO
  // ===========================================================================
  function prepareNewClientForm() {
    state.selectedModalClientId = null;
    document.getElementById('cl-id').value = 'novo-cliente';
    document.getElementById('cl-id').readOnly = false;
    document.getElementById('cl-brandName').value = 'Nova Marca';
    document.getElementById('cl-handle').value = '@novamarca';
    document.getElementById('cl-tone').value = 'Profissional, direto ao ponto e focado em valor';
    document.getElementById('cl-audience').value = 'Profissionais e tomadores de decisão';
    document.getElementById('cl-niche').value = 'Estratégia, Inovação e Crescimento Digital';
    document.getElementById('cl-pillars').value = 'Tendências de Mercado\nBoas Práticas e Inovação\nEstratégia e ROI';
    document.getElementById('cl-visual-style').value = 'dark-cinematic';
    document.getElementById('cl-colors').value = '#0052FF, #0A0E17, #00D2FF';
    document.getElementById('cl-negatives').value = 'grátis, fórmula mágica, fácil';
    document.getElementById('cl-hashtags').value = '#Negocios, #Inovacao, #Tendencias';
    document.getElementById('cl-cta').value = 'Confira a análise completa e comente:';
    document.getElementById('cl-comment-tpl').value = '👉 Leia a matéria na íntegra: {URL}';
    document.getElementById('cl-gen-ai-image').checked = true;

    document.getElementById('cl-llm-provider').value = 'auto';
    document.getElementById('cl-llm-model').value = '';
    document.getElementById('cl-llm-baseurl').value = '';
    document.getElementById('cl-llm-key').value = '';

    if (document.getElementById('cl-jev-enabled')) document.getElementById('cl-jev-enabled').checked = true;
    if (document.getElementById('cl-jev-key')) document.getElementById('cl-jev-key').value = '';

    document.getElementById('ch-webhook-enabled').checked = true;
    document.getElementById('ch-webhook-url').value = '';
    document.getElementById('ch-telegram-enabled').checked = false;
    document.getElementById('ch-telegram-token').value = '';
    document.getElementById('ch-telegram-chatid').value = '';
    document.getElementById('ch-buffer-enabled').checked = false;
    document.getElementById('ch-buffer-token').value = '';
    document.getElementById('ch-buffer-profiles').value = '';
    document.getElementById('ch-linkedin-enabled').checked = false;
    document.getElementById('ch-linkedin-token').value = '';
    if (document.getElementById('ch-linkedin-type')) document.getElementById('ch-linkedin-type').value = 'person';
    document.getElementById('ch-linkedin-urn').value = '';
    if (document.getElementById('ch-linkedin-org-urn')) document.getElementById('ch-linkedin-org-urn').value = '';
    const pWrap = document.getElementById('field-wrap-linkedin-person');
    const oWrap = document.getElementById('field-wrap-linkedin-org');
    if (pWrap) pWrap.classList.remove('hidden');
    if (oWrap) oWrap.classList.add('hidden');
    document.getElementById('ch-twitter-enabled').checked = false;
    if (document.getElementById('ch-twitter-apikey')) document.getElementById('ch-twitter-apikey').value = '';
    if (document.getElementById('ch-twitter-apisecret')) document.getElementById('ch-twitter-apisecret').value = '';
    document.getElementById('ch-twitter-token').value = '';
    if (document.getElementById('ch-twitter-tokensecret')) document.getElementById('ch-twitter-tokensecret').value = '';
    document.getElementById('ch-meta-enabled').checked = false;
    document.getElementById('ch-meta-token').value = '';
    document.getElementById('ch-meta-pageid').value = '';
    document.getElementById('ch-meta-igid').value = '';
    if (document.getElementById('ch-googlebusiness-enabled')) document.getElementById('ch-googlebusiness-enabled').checked = false;
    if (document.getElementById('ch-googlebusiness-clientid')) document.getElementById('ch-googlebusiness-clientid').value = '';
    if (document.getElementById('ch-googlebusiness-clientsecret')) document.getElementById('ch-googlebusiness-clientsecret').value = '';
    if (document.getElementById('ch-googlebusiness-refreshtoken')) document.getElementById('ch-googlebusiness-refreshtoken').value = '';
    if (document.getElementById('ch-googlebusiness-token')) document.getElementById('ch-googlebusiness-token').value = '';
    if (document.getElementById('ch-googlebusiness-accountid')) document.getElementById('ch-googlebusiness-accountid').value = '';
    if (document.getElementById('ch-googlebusiness-locationid')) document.getElementById('ch-googlebusiness-locationid').value = '';
    const gbpLocWrap = document.getElementById('gbp-discovered-locations-wrap');
    if (gbpLocWrap) gbpLocWrap.classList.add('hidden');
    const gbpBadge = document.getElementById('gbp-oauth-status-badge');
    if (gbpBadge) {
      gbpBadge.textContent = 'Não conectado';
      gbpBadge.style.background = 'rgba(148, 163, 184, 0.14)';
      gbpBadge.style.color = '#94a3b8';
    }
    if (document.getElementById('ch-tiktok-enabled')) document.getElementById('ch-tiktok-enabled').checked = false;
    if (document.getElementById('ch-tiktok-token')) document.getElementById('ch-tiktok-token').value = '';
    if (document.getElementById('ch-tiktok-openid')) document.getElementById('ch-tiktok-openid').value = '';

    elements.llmTestFeedback.classList.add('hidden');
    if (elements.jevTestFeedback) elements.jevTestFeedback.classList.add('hidden');
    elements.channelsTestFeedback.classList.add('hidden');

    showToast('Formulário limpo para cadastrar novo cliente.', 'info');
  }

  async function populateClientModal(clientId) {
    try {
      state.selectedModalClientId = clientId;
      const res = await authFetch(`/api/clients/${clientId}`);
      if (!res.ok) return;
      const client = await res.json();

      document.getElementById('cl-id').value = client.id || '';
      document.getElementById('cl-id').readOnly = (client.id === 'default' || client.id === 'anaue-design');
      document.getElementById('cl-brandName').value = client.brandName || '';
      document.getElementById('cl-handle').value = client.brandHandle || '';
      document.getElementById('cl-niche').value = client.niche || '';
      document.getElementById('cl-pillars').value = (client.contentPillars || []).join('\n');
      document.getElementById('cl-visual-style').value = client.visualIdentity?.style || 'dark-cinematic';
      document.getElementById('cl-colors').value = (client.visualIdentity?.preferredColors || []).join(', ');
      document.getElementById('cl-negatives').value = (client.negativeKeywords || []).join(', ');
      document.getElementById('cl-tone').value = client.tone || '';
      document.getElementById('cl-audience').value = client.targetAudience || '';
      document.getElementById('cl-hashtags').value = (client.defaultHashtags || []).join(', ');
      document.getElementById('cl-cta').value = client.callToAction || '';
      document.getElementById('cl-comment-tpl').value = client.commentTemplate || '';
      document.getElementById('cl-gen-ai-image').checked = Boolean(client.generateAiImage !== false);

      // LLM
      document.getElementById('cl-llm-provider').value = client.llm?.provider || 'auto';
      document.getElementById('cl-llm-model').value = client.llm?.model || '';
      document.getElementById('cl-llm-baseurl').value = client.llm?.baseUrl || '';
      document.getElementById('cl-llm-key').value = client.llm?.apiKey || '';

      // Jev Decision Engine
      if (document.getElementById('cl-jev-enabled')) {
        document.getElementById('cl-jev-enabled').checked = Boolean(client.jev?.enabled !== false);
      }
      if (document.getElementById('cl-jev-key')) {
        document.getElementById('cl-jev-key').value = client.jev?.apiKey || '';
      }

      // Canais
      const ch = client.channels || {};
      document.getElementById('ch-webhook-enabled').checked = Boolean(ch.webhook?.enabled !== false);
      document.getElementById('ch-webhook-url').value = ch.webhook?.url || client.webhookUrl || '';

      document.getElementById('ch-telegram-enabled').checked = Boolean(ch.telegram?.enabled);
      document.getElementById('ch-telegram-token').value = ch.telegram?.botToken || '';
      document.getElementById('ch-telegram-chatid').value = ch.telegram?.chatId || '';

      document.getElementById('ch-buffer-enabled').checked = Boolean(ch.buffer?.enabled);
      document.getElementById('ch-buffer-token').value = ch.buffer?.accessToken || '';
      document.getElementById('ch-buffer-profiles').value = (ch.buffer?.profileIds || []).join(', ');

      document.getElementById('ch-linkedin-enabled').checked = Boolean(ch.linkedin?.enabled);
      document.getElementById('ch-linkedin-token').value = ch.linkedin?.accessToken || '';
      const liType = ch.linkedin?.profileType || (ch.linkedin?.authorUrn?.includes(':organization:') ? 'organization' : 'person');
      if (document.getElementById('ch-linkedin-type')) {
        document.getElementById('ch-linkedin-type').value = liType;
      }
      document.getElementById('ch-linkedin-urn').value = ch.linkedin?.authorUrn || '';
      if (document.getElementById('ch-linkedin-org-urn')) {
        document.getElementById('ch-linkedin-org-urn').value = ch.linkedin?.organizationUrn || (ch.linkedin?.authorUrn?.includes(':organization:') ? ch.linkedin.authorUrn : '');
      }
      const pWrap = document.getElementById('field-wrap-linkedin-person');
      const oWrap = document.getElementById('field-wrap-linkedin-org');
      if (pWrap) pWrap.classList.toggle('hidden', liType === 'organization');
      if (oWrap) oWrap.classList.toggle('hidden', liType === 'person');

      document.getElementById('ch-twitter-enabled').checked = Boolean(ch.twitter?.enabled);
      if (document.getElementById('ch-twitter-apikey')) document.getElementById('ch-twitter-apikey').value = ch.twitter?.apiKey || '';
      if (document.getElementById('ch-twitter-apisecret')) document.getElementById('ch-twitter-apisecret').value = ch.twitter?.apiSecret || '';
      document.getElementById('ch-twitter-token').value = ch.twitter?.accessToken || ch.twitter?.bearerToken || '';
      if (document.getElementById('ch-twitter-tokensecret')) document.getElementById('ch-twitter-tokensecret').value = ch.twitter?.accessTokenSecret || ch.twitter?.accessSecret || '';

      document.getElementById('ch-meta-enabled').checked = Boolean(ch.meta?.enabled);
      document.getElementById('ch-meta-token').value = ch.meta?.pageAccessToken || '';
      document.getElementById('ch-meta-pageid').value = ch.meta?.pageId || '';
      document.getElementById('ch-meta-igid').value = ch.meta?.instagramAccountId || '';

      if (document.getElementById('ch-googlebusiness-enabled')) {
        const gbp = ch.googlebusiness || {};
        document.getElementById('ch-googlebusiness-enabled').checked = Boolean(gbp.enabled);
        if (document.getElementById('ch-googlebusiness-clientid')) document.getElementById('ch-googlebusiness-clientid').value = gbp.clientId || '';
        if (document.getElementById('ch-googlebusiness-clientsecret')) document.getElementById('ch-googlebusiness-clientsecret').value = gbp.clientSecret || '';
        if (document.getElementById('ch-googlebusiness-refreshtoken')) document.getElementById('ch-googlebusiness-refreshtoken').value = gbp.refreshToken || '';
        document.getElementById('ch-googlebusiness-token').value = gbp.accessToken || '';
        document.getElementById('ch-googlebusiness-accountid').value = gbp.accountId || '';
        document.getElementById('ch-googlebusiness-locationid').value = gbp.locationId || '';

        const gbpLocWrap = document.getElementById('gbp-discovered-locations-wrap');
        if (gbpLocWrap) gbpLocWrap.classList.add('hidden');

        const gbpBadge = document.getElementById('gbp-oauth-status-badge');
        if (gbpBadge) {
          if (gbp.hasRefreshToken || gbp.refreshToken) {
            gbpBadge.textContent = '✓ Auto-Refresh Ativo (24/7)';
            gbpBadge.style.background = 'rgba(16, 185, 129, 0.16)';
            gbpBadge.style.color = '#34d399';
          } else if (gbp.hasToken || gbp.accessToken) {
            gbpBadge.textContent = '⚠️ Token Manual (expira em 1h)';
            gbpBadge.style.background = 'rgba(245, 158, 11, 0.16)';
            gbpBadge.style.color = '#fbbf24';
          } else {
            gbpBadge.textContent = 'Não conectado';
            gbpBadge.style.background = 'rgba(148, 163, 184, 0.14)';
            gbpBadge.style.color = '#94a3b8';
          }
        }
      }

      if (document.getElementById('ch-tiktok-enabled')) {
        document.getElementById('ch-tiktok-enabled').checked = Boolean(ch.tiktok?.enabled);
        document.getElementById('ch-tiktok-token').value = ch.tiktok?.accessToken || '';
        document.getElementById('ch-tiktok-openid').value = ch.tiktok?.openId || '';
      }

      if (elements.modalClientSelect) {
        elements.modalClientSelect.value = clientId;
      }

      elements.llmTestFeedback.classList.add('hidden');
      elements.channelsTestFeedback.classList.add('hidden');
    } catch (err) {
      console.warn('Erro ao carregar dados do cliente:', err);
    }
  }

  // ===========================================================================
  // 7. TESTES DE CONEXÃO AO VIVO (IA E CANAIS)
  // ===========================================================================
  async function testLlmDirect() {
    const provider = document.getElementById('cl-llm-provider').value;
    const model = document.getElementById('cl-llm-model').value.trim();
    const apiKey = document.getElementById('cl-llm-key').value.trim();
    const baseUrl = document.getElementById('cl-llm-baseurl').value.trim();
    const clientId = document.getElementById('cl-id').value.trim();

    elements.llmTestFeedback.classList.remove('hidden', 'test-feedback-success', 'test-feedback-error');
    elements.llmTestFeedback.classList.add('test-feedback-loading');
    elements.llmTestFeedback.textContent = 'Enviando teste de ping para a IA...';

    try {
      const res = await authFetch('/api/clients/test-llm-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model, apiKey, baseUrl, clientId })
      });

      const data = await res.json();
      elements.llmTestFeedback.classList.remove('test-feedback-loading');

      if (data.ok) {
        elements.llmTestFeedback.classList.add('test-feedback-success');
        elements.llmTestFeedback.innerHTML = `✓ ${escapeHtml(data.message)}`;
      } else {
        elements.llmTestFeedback.classList.add('test-feedback-error');
        elements.llmTestFeedback.innerHTML = `✕ Falha no teste: ${escapeHtml(data.error || 'Erro desconhecido')}`;
      }
    } catch (err) {
      elements.llmTestFeedback.classList.remove('test-feedback-loading');
      elements.llmTestFeedback.classList.add('test-feedback-error');
      elements.llmTestFeedback.innerHTML = `✕ Erro de conexão: ${escapeHtml(err.message)}`;
    }
  }

  async function testJevDirect() {
    const btn = document.getElementById('btn-test-jev-direct') || elements.btnTestJevDirect;
    const feedbackBox = document.getElementById('jev-test-feedback') || elements.jevTestFeedback;
    const apiKey = (document.getElementById('cl-jev-key')?.value || '').trim();
    const clientId = (document.getElementById('cl-id')?.value || '').trim();

    if (!feedbackBox) return;

    const originalText = btn ? btn.textContent : 'Testar Jev';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Testando...';
    }

    feedbackBox.classList.remove('hidden', 'test-feedback-success', 'test-feedback-error');
    feedbackBox.classList.add('test-feedback-loading');
    feedbackBox.style.display = 'block';
    feedbackBox.textContent = 'Verificando motor Jev (TypeSafe AI System One)...';

    try {
      const res = await authFetch('/api/jev/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey, clientId })
      });

      const data = await res.json();
      feedbackBox.classList.remove('test-feedback-loading');

      if (data.ok) {
        feedbackBox.classList.add('test-feedback-success');
        feedbackBox.innerHTML = `✓ ${escapeHtml(data.message)}`;
        showToast(data.message, 'success');
      } else {
        feedbackBox.classList.add('test-feedback-error');
        feedbackBox.innerHTML = `✕ Falha no teste Jev: ${escapeHtml(data.error || 'Erro desconhecido')}`;
        showToast(data.error || 'Falha no teste do motor Jev', 'error');
      }
    } catch (err) {
      feedbackBox.classList.remove('test-feedback-loading');
      feedbackBox.classList.add('test-feedback-error');
      feedbackBox.innerHTML = `✕ Erro de conexão com o motor Jev: ${escapeHtml(err.message)}`;
      showToast('Erro de conexão com o servidor: ' + err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  function renderGbpDiscoveredLocations(locations = [], accounts = []) {
    const wrap = document.getElementById('gbp-discovered-locations-wrap');
    const sel = document.getElementById('gbp-discovered-locations-select');
    if (!wrap || !sel) return;

    if (!Array.isArray(locations) || locations.length === 0) {
      wrap.classList.add('hidden');
      return;
    }

    const accNameMap = {};
    (accounts || []).forEach(a => { accNameMap[a.accountId] = a.accountName || a.accountId; });

    sel.innerHTML = locations.map(loc => {
      const accLabel = accNameMap[loc.accountId] ? ` [${accNameMap[loc.accountId]}]` : '';
      return `<option value="${escapeHtml(loc.accountId)}|${escapeHtml(loc.locationId)}">${escapeHtml(loc.title)}${escapeHtml(accLabel)} — Acc: ${escapeHtml(loc.accountId)} / Loc: ${escapeHtml(loc.locationId)}</option>`;
    }).join('');

    wrap.classList.remove('hidden');

    const accInput = document.getElementById('ch-googlebusiness-accountid');
    const locInput = document.getElementById('ch-googlebusiness-locationid');
    if (accInput && !accInput.value.trim() && locations[0]?.accountId) {
      accInput.value = locations[0].accountId;
    }
    if (locInput && !locInput.value.trim() && locations[0]?.locationId) {
      locInput.value = locations[0].locationId;
    }
  }

  async function testSingleChannelDirect(channel, triggerBtn) {
    const originalText = triggerBtn.textContent;
    triggerBtn.textContent = 'Testando...';
    triggerBtn.disabled = true;

    const clientId = document.getElementById('cl-id').value.trim();
    const config = {};

    if (channel === 'webhook') config.url = document.getElementById('ch-webhook-url').value.trim();
    if (channel === 'telegram') {
      config.botToken = document.getElementById('ch-telegram-token').value.trim();
      config.chatId = document.getElementById('ch-telegram-chatid').value.trim();
    }
    if (channel === 'buffer') {
      config.accessToken = document.getElementById('ch-buffer-token').value.trim();
    }
    if (channel === 'linkedin') {
      config.accessToken = document.getElementById('ch-linkedin-token').value.trim();
      config.authorUrn = document.getElementById('ch-linkedin-urn').value.trim();
      config.profileType = document.getElementById('ch-linkedin-type')?.value || 'person';
      config.organizationUrn = (document.getElementById('ch-linkedin-org-urn')?.value || '').trim();
    }
    if (channel === 'twitter') {
      config.apiKey = (document.getElementById('ch-twitter-apikey')?.value || '').trim();
      config.apiSecret = (document.getElementById('ch-twitter-apisecret')?.value || '').trim();
      config.accessToken = document.getElementById('ch-twitter-token').value.trim();
      config.accessTokenSecret = (document.getElementById('ch-twitter-tokensecret')?.value || '').trim();
      config.bearerToken = document.getElementById('ch-twitter-token').value.trim();
    }
    if (channel === 'meta') {
      config.pageAccessToken = document.getElementById('ch-meta-token').value.trim();
    }
    if (channel === 'googlebusiness') {
      config.clientId = (document.getElementById('ch-googlebusiness-clientid')?.value || '').trim();
      config.clientSecret = (document.getElementById('ch-googlebusiness-clientsecret')?.value || '').trim();
      config.refreshToken = (document.getElementById('ch-googlebusiness-refreshtoken')?.value || '').trim();
      config.accessToken = (document.getElementById('ch-googlebusiness-token')?.value || '').trim();
      config.accountId = (document.getElementById('ch-googlebusiness-accountid')?.value || '').trim();
      config.locationId = (document.getElementById('ch-googlebusiness-locationid')?.value || '').trim();
    }
    if (channel === 'tiktok') {
      config.accessToken = (document.getElementById('ch-tiktok-token')?.value || '').trim();
      config.openId = (document.getElementById('ch-tiktok-openid')?.value || '').trim();
    }

    try {
      const res = await authFetch('/api/clients/test-channel-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, config, clientId })
      });

      const data = await res.json();
      if (data.ok) {
        showToast(`✓ [${channel.toUpperCase()}]: ${data.message}`, 'success');
        if (channel === 'buffer' && data.channels && data.channels.length > 0) {
          const profilesInput = document.getElementById('ch-buffer-profiles');
          if (profilesInput) {
            profilesInput.value = data.channels.map(c => c.id).join(', ');
            showToast(`✓ IDs dos ${data.channels.length} canais ativos do Buffer preenchidos automaticamente no formulário!`, 'info');
          }
        }
        if (channel === 'linkedin' && (data.detectedPersonalUrn || data.authorUrn)) {
          const urnInput = document.getElementById('ch-linkedin-urn');
          if (urnInput && !urnInput.value.trim()) {
            urnInput.value = data.detectedPersonalUrn || data.authorUrn;
            showToast(`✓ URN do perfil pessoal preenchido automaticamente: ${urnInput.value}`, 'info');
          }
        }
        if (channel === 'googlebusiness') {
          if (data.locations && data.locations.length > 0) {
            renderGbpDiscoveredLocations(data.locations, data.accounts || []);
          }
          const accInput = document.getElementById('ch-googlebusiness-accountid');
          const locInput = document.getElementById('ch-googlebusiness-locationid');
          if (accInput && !accInput.value.trim() && data.detectedAccountId) {
            accInput.value = data.detectedAccountId;
          }
          if (locInput && !locInput.value.trim() && data.detectedLocationId) {
            locInput.value = data.detectedLocationId;
          }
        }
      } else {
        showToast(`✕ [${channel.toUpperCase()}]: ${data.error}`, 'error');
      }
    } catch (err) {
      showToast(`Erro ao testar ${channel}: ${err.message}`, 'error');
    } finally {
      triggerBtn.textContent = originalText;
      triggerBtn.disabled = false;
    }
  }

  async function testAllChannelsDirect() {
    elements.channelsTestFeedback.classList.remove('hidden', 'test-feedback-success', 'test-feedback-error');
    elements.channelsTestFeedback.classList.add('test-feedback-loading');
    elements.channelsTestFeedback.textContent = 'Testando todos os canais habilitados...';

    const clientId = document.getElementById('cl-id').value.trim();

    try {
      const res = await authFetch(`/api/clients/${clientId}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'all' })
      });

      const data = await res.json();
      elements.channelsTestFeedback.classList.remove('test-feedback-loading');

      const results = data.testResults || {};
      const lines = [];

      for (const key of Object.keys(results)) {
        const item = results[key];
        const ok = item.ok || item.configured;
        const msg = item.message || item.error || 'OK';
        lines.push(`<strong>${key.toUpperCase()}:</strong> ${ok ? '✓ ' + msg : '✕ ' + msg}`);
      }

      elements.channelsTestFeedback.classList.add('test-feedback-success');
      elements.channelsTestFeedback.innerHTML = lines.join('<br>') || 'Nenhum canal ativo para testar.';
    } catch (err) {
      elements.channelsTestFeedback.classList.remove('test-feedback-loading');
      elements.channelsTestFeedback.classList.add('test-feedback-error');
      elements.channelsTestFeedback.textContent = `Erro geral nos testes: ${err.message}`;
    }
  }

  // ===========================================================================
  // 8. FILA & BACKGROUND SCHEDULER (JOBS)
  // ===========================================================================
  async function loadQueueJobs() {
    if (!elements.queueJobsContainer) return;
    elements.queueJobsContainer.innerHTML = '<div class="queue-empty">Consultando fila de background...</div>';

    try {
      const res = await authFetch('/api/queue');
      const jobs = await res.json();

      if (!jobs || jobs.length === 0) {
        elements.queueJobsContainer.innerHTML = '<div class="queue-empty">Nenhum post agendado ou pendente na fila.</div>';
        return;
      }

      elements.queueJobsContainer.innerHTML = jobs.map(j => {
        const dateStr = j.scheduledFor ? new Date(j.scheduledFor).toLocaleString('pt-BR') : 'Imediato';
        const channelsStr = (j.targetChannels && j.targetChannels.length > 0) ? j.targetChannels.join(', ') : 'Todos os ativos';

        let actionBtn = '';
        if (j.status === 'scheduled') {
          actionBtn = `<button type="button" class="btn-ghost-sm btn-cancel-job" data-id="${j.id}">Cancelar</button>`;
        } else if (j.status === 'failed') {
          actionBtn = `<button type="button" class="btn-ghost-sm btn-retry-job" data-id="${j.id}">Repetir</button>`;
        }

        return `
          <div class="queue-card">
            <div class="queue-card-left">
              <div class="queue-pkg-title">📦 ${escapeHtml(j.packageId)}</div>
              <div class="queue-pkg-meta">
                <span>Cliente: <strong>${escapeHtml(j.clientId)}</strong></span>
                <span>Disparo: <strong>${dateStr}</strong></span>
                <span>Canais: ${escapeHtml(channelsStr)}</span>
                ${j.error ? `<span style="color:var(--accent-rose)">Erro: ${escapeHtml(j.error)}</span>` : ''}
              </div>
            </div>
            <div class="queue-card-right">
              <span class="queue-badge ${j.status}">${j.status}</span>
              ${actionBtn}
            </div>
          </div>
        `;
      }).join('');

      // Wire buttons
      elements.queueJobsContainer.querySelectorAll('.btn-retry-job').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          await retryQueueJob(id);
        });
      });

      elements.queueJobsContainer.querySelectorAll('.btn-cancel-job').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          await cancelQueueJob(id);
        });
      });
    } catch (err) {
      elements.queueJobsContainer.innerHTML = `<div class="queue-empty" style="color:var(--accent-rose)">Falha ao carregar fila: ${err.message}</div>`;
    }
  }

  async function retryQueueJob(id) {
    try {
      showToast('Reiniciando disparo do trabalho...', 'info');
      const res = await authFetch(`/api/queue/${id}/retry`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        showToast('Trabalho reenfileirado para envio imediato!', 'success');
        await loadQueueJobs();
      } else {
        showToast(data.error, 'error');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function cancelQueueJob(id) {
    try {
      const res = await authFetch(`/api/queue/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        showToast('Agendamento cancelado!', 'info');
        await loadQueueJobs();
      } else {
        showToast(data.error, 'error');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // ===========================================================================
  // 9. CARREGAR HISTÓRICO EXPANSIVO & FILTROS
  // ===========================================================================
  async function loadHistory() {
    if (!elements.historyContainer) return;
    elements.historyContainer.innerHTML = '<div class="history-empty-state"><p>Consultando histórico de pacotes gerados...</p></div>';

    try {
      const res = await authFetch('/api/packages');
      const packages = await res.json();
      state.historyPackages = packages || [];

      // Atualiza métricas
      if (elements.histStatTotal) {
        elements.histStatTotal.textContent = state.historyPackages.length;
      }
      if (elements.histStatClients) {
        const uniqueClients = new Set(state.historyPackages.map(p => p.client).filter(Boolean));
        elements.histStatClients.textContent = uniqueClients.size;
      }
      if (elements.histStatLatest) {
        if (state.historyPackages.length > 0) {
          const first = state.historyPackages[0];
          elements.histStatLatest.textContent = first.generatedAt
            ? new Date(first.generatedAt).toLocaleDateString('pt-BR')
            : (first.id ? first.id.slice(0, 10) : 'Disponível');
        } else {
          elements.histStatLatest.textContent = '--';
        }
      }

      // Preenche filtro de marcas se vazio ou alterado
      if (elements.historyClientFilter) {
        const uniqueClients = Array.from(new Set(state.historyPackages.map(p => p.client).filter(Boolean)));
        elements.historyClientFilter.innerHTML = '<option value="">Todas as Marcas</option>' +
          uniqueClients.map(c => `<option value="${escapeHtml(c)}" ${state.historyFilterClient === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
      }

      renderFilteredHistory();
    } catch (err) {
      elements.historyContainer.innerHTML = `<div class="history-empty-state" style="color:var(--accent-rose)"><p>Erro ao carregar histórico: ${err.message}</p></div>`;
    }
  }

  function renderFilteredHistory() {
    if (!elements.historyContainer) return;

    let filtered = state.historyPackages || [];

    if (state.historyFilterClient) {
      filtered = filtered.filter(p => (p.client || '').toLowerCase() === state.historyFilterClient.toLowerCase());
    }

    if (state.historySearchTerm) {
      const q = state.historySearchTerm;
      filtered = filtered.filter(p => 
        (p.title || '').toLowerCase().includes(q) || 
        (p.id || '').toLowerCase().includes(q) ||
        (p.client || '').toLowerCase().includes(q)
      );
    }

    if (filtered.length === 0) {
      elements.historyContainer.innerHTML = `
        <div class="history-empty-state">
          <span class="history-empty-icon">📦</span>
          <h4 class="history-empty-title">Nenhum pacote encontrado</h4>
          <p class="history-empty-desc">${state.historySearchTerm || state.historyFilterClient ? 'Tente ajustar os filtros ou os termos de busca digitados.' : 'Gere sua primeira publicação omnichannel através do Estúdio de Criação.'}</p>
          <button type="button" class="btn-primary-action btn-history-create" style="margin-top:8px;">⚡ Criar no Estúdio</button>
        </div>
      `;
      const btnCreate = elements.historyContainer.querySelector('.btn-history-create');
      if (btnCreate) {
        btnCreate.addEventListener('click', () => switchView('studio'));
      }
      return;
    }

    elements.historyContainer.innerHTML = filtered.map(pkg => {
      const dateDisplay = pkg.generatedAt
        ? new Date(pkg.generatedAt).toLocaleString('pt-BR')
        : (pkg.id.match(/^\d{4}-\d{2}-\d{2}/) ? pkg.id.slice(0, 10).split('-').reverse().join('/') : 'Data salva');

      const urlLink = pkg.url
        ? `<a href="${escapeHtml(pkg.url)}" target="_blank" rel="noopener" class="history-card-meta-item" style="color:var(--accent-cyan); text-decoration:none;">🔗 Link ↗</a>`
        : '';

      return `
        <div class="history-card" data-id="${escapeHtml(pkg.id)}">
          <div class="history-card-header">
            <h4 class="history-card-title">${escapeHtml(pkg.title)}</h4>
            <span class="history-card-client-tag">🏢 ${escapeHtml(pkg.client || 'Padrão')}</span>
          </div>

          <div class="history-card-meta">
            <span class="history-card-meta-item">📅 ${dateDisplay}</span>
            <span class="history-card-meta-item">⚙️ ${escapeHtml(pkg.generator || 'pub_rs Engine')}</span>
            ${urlLink}
          </div>

          <div class="history-card-actions">
            <button type="button" class="btn-primary-action btn-open-pkg" data-id="${escapeHtml(pkg.id)}">
              <span>Abrir no Studio</span> ↗
            </button>
            <div class="history-card-actions-right">
              <button type="button" class="btn-ghost-sm btn-copy-pkg-id" data-id="${escapeHtml(pkg.id)}" title="Copiar ID do Pacote">📋 ID</button>
              <button type="button" class="btn-ghost-sm btn-delete-pkg" data-id="${escapeHtml(pkg.id)}" title="Excluir este pacote">🗑️</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Wire buttons
    elements.historyContainer.querySelectorAll('.btn-open-pkg').forEach(btn => {
      btn.addEventListener('click', async () => {
        const pkgId = btn.getAttribute('data-id');
        await openSavedPackage(pkgId);
      });
    });

    elements.historyContainer.querySelectorAll('.btn-copy-pkg-id').forEach(btn => {
      btn.addEventListener('click', () => {
        const pkgId = btn.getAttribute('data-id');
        copyToClipboard(pkgId, `ID "${pkgId}" copiado!`);
      });
    });

    elements.historyContainer.querySelectorAll('.btn-delete-pkg').forEach(btn => {
      btn.addEventListener('click', async () => {
        const pkgId = btn.getAttribute('data-id');
        if (!confirm(`Deseja realmente excluir permanentemente o pacote "${pkgId}" do histórico?`)) return;

        try {
          const res = await authFetch(`/api/packages/${pkgId}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok) {
            showToast('Pacote excluído com sucesso!', 'success');
            await loadHistory();
          } else {
            showToast(`Erro ao excluir: ${data.error}`, 'error');
          }
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function openSavedPackage(pkgId) {
    try {
      showToast('Carregando pacote salvo...', 'info');
      const res = await authFetch(`/api/packages/${encodeURIComponent(pkgId)}`);
      if (!res.ok) throw new Error('Falha ao abrir pacote.');
      const data = await res.json();

      const pkgData = {
        packageId: data.packageId || pkgId,
        article: data.payload?.article,
        client: data.payload?.client,
        copies: data.payload?.copies,
        images: data.payload?.images,
        carousel: data.payload?.carousel,
        reportMd: data.reportMd,
        video: data.payload?.video || null,
        payload: data.payload
      };

      state.currentPackage = pkgData;
      displayResults(pkgData);

      switchView('studio');
      showToast('Pacote carregado no estúdio!', 'success');
      window.scrollTo({ top: elements.resultsStudio?.offsetTop || 0, behavior: 'smooth' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openPackageFromHistory(pkgId) {
    return openSavedPackage(pkgId);
  }

  // ===========================================================================
  // 9.5. CALENDÁRIO EDITORIAL INTERATIVO & RSS ZERO-CLICK (FASE 2)
  // ===========================================================================
  function changeCalendarMonth(delta) {
    let nextMonth = state.calendar.currentMonth + delta;
    let nextYear = state.calendar.currentYear;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    } else if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    state.calendar.currentMonth = nextMonth;
    state.calendar.currentYear = nextYear;
    loadCalendarEvents();
  }

  function goToCalendarToday() {
    const now = new Date();
    state.calendar.currentMonth = now.getMonth() + 1;
    state.calendar.currentYear = now.getFullYear();
    loadCalendarEvents();
  }

  async function loadCalendarEvents() {
    if (!elements.calendarGridCells) return;

    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    if (elements.calendarMonthIndicator) {
      elements.calendarMonthIndicator.textContent = `${monthNames[state.calendar.currentMonth - 1]} ${state.calendar.currentYear}`;
    }

    elements.calendarGridCells.innerHTML = `
      <div class="calendar-loading-state" style="grid-column: 1 / -1; padding: 40px; text-align: center; color: var(--text-muted);">
        <p>Carregando publicações do calendário editorial...</p>
      </div>
    `;

    try {
      const qs = new URLSearchParams({
        year: state.calendar.currentYear,
        month: state.calendar.currentMonth,
        clientId: state.calendar.selectedClient
      });
      const res = await authFetch(`/api/calendar/events?${qs.toString()}`);
      if (!res.ok) throw new Error('Falha ao carregar eventos do calendário.');
      const data = await res.json();

      state.calendar.events = data.events || [];
      state.calendar.metrics = data.metrics || { total: 0, scheduled: 0, published: 0 };

      if (elements.calStatTotal) elements.calStatTotal.textContent = state.calendar.metrics.total;
      if (elements.calStatScheduled) elements.calStatScheduled.textContent = state.calendar.metrics.scheduled;
      if (elements.calStatPublished) elements.calStatPublished.textContent = state.calendar.metrics.published;

      renderCalendarGrid();
    } catch (err) {
      elements.calendarGridCells.innerHTML = `
        <div class="calendar-loading-state" style="grid-column: 1 / -1; padding: 30px; text-align: center; color: var(--accent-rose);">
          <p>Erro ao carregar calendário: ${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  function renderCalendarGrid() {
    if (!elements.calendarGridCells) return;
    const year = state.calendar.currentYear;
    const month = state.calendar.currentMonth;

    const firstDayIndex = new Date(year, month - 1, 1).getDay(); // 0 = Domingo, 6 = Sábado
    const daysInCurrentMonth = new Date(year, month, 0).getDate();
    const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

    const today = new Date();
    const isCurrentMonthActual = today.getFullYear() === year && (today.getMonth() + 1) === month;
    const todayDate = today.getDate();

    let cellsHtml = '';

    // Células do mês anterior (padding)
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const prevDayNum = daysInPrevMonth - i;
      cellsHtml += `
        <div class="calendar-day-cell calendar-cell-other-month">
          <div class="calendar-day-header">
            <span class="calendar-day-num">${prevDayNum}</span>
          </div>
        </div>
      `;
    }

    // Mapeamento dos eventos por dia
    const eventsByDay = {};
    (state.calendar.events || []).forEach(evt => {
      if (!evt.date) return;
      const d = new Date(evt.date);
      if (d.getFullYear() === year && (d.getMonth() + 1) === month) {
        const day = d.getDate();
        if (!eventsByDay[day]) eventsByDay[day] = [];
        eventsByDay[day].push(evt);
      }
    });

    // Células do mês corrente
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const isToday = isCurrentMonthActual && day === todayDate;
      const dayEvents = eventsByDay[day] || [];

      let eventsHtml = '';
      if (dayEvents.length > 0) {
        eventsHtml = dayEvents.map(evt => {
          const isScheduled = evt.status === 'scheduled';
          const isPublished = evt.status === 'published';
          const badgeClass = isScheduled ? 'cal-event-scheduled' : (isPublished ? 'cal-event-published' : 'cal-event-draft');

          let timeStr = '';
          if (evt.date) {
            const dt = new Date(evt.date);
            timeStr = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          }

          // Ícones dos canais
          const channelIconsMap = {
            webhook: '⚡',
            telegram: '✈️',
            linkedin: '💼',
            twitter: '🐦',
            x: '🐦',
            buffer: '📅',
            meta: '📸',
            instagram: '📸'
          };
          const channelsIcons = (evt.targetChannels || ['multicanal']).map(ch => channelIconsMap[ch.toLowerCase()] || '🌐').slice(0, 3).join('');

          return `
            <div class="calendar-event-card ${badgeClass}" data-event-id="${escapeHtml(evt.id || '')}" title="${escapeHtml(evt.title)}">
              <div class="calendar-event-top">
                <span class="cal-event-time">${timeStr}</span>
                <span class="cal-event-channels">${channelsIcons}</span>
              </div>
              <div class="cal-event-title">${escapeHtml(evt.title || 'Sem título')}</div>
              <div class="cal-event-client">🏢 ${escapeHtml(evt.client || 'Marca')}</div>
            </div>
          `;
        }).join('');
      }

      cellsHtml += `
        <div class="calendar-day-cell ${isToday ? 'is-today' : ''}" data-day="${day}">
          <div class="calendar-day-header">
            <span class="calendar-day-num">${day}</span>
            ${isToday ? '<span class="today-tag">Hoje</span>' : ''}
            ${dayEvents.length > 0 ? `<span class="day-events-count">${dayEvents.length}</span>` : ''}
          </div>
          <div class="calendar-day-events">
            ${eventsHtml}
          </div>
        </div>
      `;
    }

    // Preenche o final da última semana para manter a grade alinhada (múltiplo de 7)
    const totalCellsSoFar = firstDayIndex + daysInCurrentMonth;
    const remainingCells = (7 - (totalCellsSoFar % 7)) % 7;
    for (let day = 1; day <= remainingCells; day++) {
      cellsHtml += `
        <div class="calendar-day-cell calendar-cell-other-month">
          <div class="calendar-day-header">
            <span class="calendar-day-num">${day}</span>
          </div>
        </div>
      `;
    }

    elements.calendarGridCells.innerHTML = cellsHtml;

    // Vincula clique nos cards de evento para abrir modal de detalhes
    elements.calendarGridCells.querySelectorAll('.calendar-event-card').forEach(card => {
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        const eventId = card.getAttribute('data-event-id');
        const found = (state.calendar.events || []).find(ev => ev.id === eventId);
        if (found) {
          openCalendarEventModal(found);
        }
      });
    });
  }

  function openCalendarEventModal(event) {
    if (!elements.modalCalendarEvent) return;

    const isScheduled = event.status === 'scheduled';
    const isPublished = event.status === 'published';
    const dateFormatted = event.date ? new Date(event.date).toLocaleString('pt-BR') : 'Data não informada';

    const channelsBadges = (event.targetChannels || ['Todos os configurados']).map(ch => 
      `<span class="cl-badge cl-badge-active" style="text-transform: capitalize;">${escapeHtml(ch)}</span>`
    ).join(' ');

    if (elements.calModalTitle) {
      elements.calModalTitle.textContent = isScheduled ? '📅 Publicação Agendada' : '📦 Publicação Concluída';
    }

    if (elements.calModalBody) {
      elements.calModalBody.innerHTML = `
        <div class="cal-modal-detail-wrap" style="display: flex; flex-direction: column; gap: 14px;">
          <div>
            <h4 style="margin: 0 0 6px 0; font-size: 1.15rem; color: var(--text-heading);">${escapeHtml(event.title || 'Sem título')}</h4>
            <div style="display: flex; align-items: center; gap: 10px; font-size: 0.85rem; color: var(--text-muted);">
              <span>🏢 Marca: <strong>${escapeHtml(event.client || 'default')}</strong></span>
              <span>•</span>
              <span>🕒 ${dateFormatted}</span>
            </div>
          </div>

          <div style="background: var(--surface-secondary); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
            <div style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 6px;">Canais de Distribuição</div>
            <div style="display: flex; flex-wrap: wrap; gap: 6px;">
              ${channelsBadges}
            </div>
          </div>

          <div style="background: var(--surface-secondary); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
            <div style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 6px;">Status de Execução</div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="pill-dot ${isScheduled ? 'scheduled' : 'active'}"></span>
              <span style="font-weight: 600; color: ${isScheduled ? 'var(--accent-amber)' : 'var(--accent-emerald)'};">
                ${isScheduled ? 'Agendado na Fila de Background' : 'Publicado com Sucesso'}
              </span>
            </div>
          </div>

          ${event.packageId ? `
            <div style="display: flex; gap: 10px; margin-top: 8px;">
              <button type="button" class="btn-primary-action btn-cal-open-package" data-pkg-id="${escapeHtml(event.packageId)}" style="flex: 1;">
                ⚡ Abrir no Estúdio
              </button>
              ${isScheduled ? `
                <button type="button" class="btn-ghost btn-cal-go-queue" style="flex: 1;">
                  ⏳ Ir para Fila
                </button>
              ` : ''}
            </div>
          ` : ''}
        </div>
      `;

      // Ações dos botões dentro do modal
      const btnOpenPkg = elements.calModalBody.querySelector('.btn-cal-open-package');
      if (btnOpenPkg) {
        btnOpenPkg.addEventListener('click', () => {
          closeCalendarModal();
          openPackageFromHistory(event.packageId);
        });
      }

      const btnGoQueue = elements.calModalBody.querySelector('.btn-cal-go-queue');
      if (btnGoQueue) {
        btnGoQueue.addEventListener('click', () => {
          closeCalendarModal();
          switchView('queue', 'cl-tab-queue');
          loadQueueJobs();
        });
      }
    }

    elements.modalCalendarEvent.classList.remove('hidden');
  }

  function closeCalendarModal() {
    if (elements.modalCalendarEvent) {
      elements.modalCalendarEvent.classList.add('hidden');
    }
  }

  async function fillSmartSlot() {
    if (!elements.btnSmartSlot || !elements.publishScheduleTime) return;

    try {
      elements.btnSmartSlot.disabled = true;
      elements.btnSmartSlot.textContent = '⏳ Calculando pico...';

      const clientId = elements.topClientSelect?.value || 'anaue-design';
      const res = await authFetch(`/api/schedule/next-slot?clientId=${encodeURIComponent(clientId)}`);
      const data = await res.json();

      if (data.success && data.slot) {
        const slotDate = new Date(data.slot.iso || data.slot.slotDate);
        const tzOffset = slotDate.getTimezoneOffset() * 60000;
        const localISOTime = (new Date(slotDate.getTime() - tzOffset)).toISOString().slice(0, 16);
        elements.publishScheduleTime.value = localISOTime;

        const hint = document.getElementById('smart-slot-hint');
        if (hint) {
          hint.style.display = 'block';
          hint.textContent = `🎯 Slot Otimizado: ${data.slot.label} (${data.slot.recommendedChannel || 'Multicanal'})`;
        }
        showToast(`Slot inteligente selecionado: ${data.slot.label}!`, 'success');
      } else {
        showToast('Não foi possível calcular o próximo slot inteligente.', 'warning');
      }
    } catch (err) {
      showToast(`Erro ao buscar slot inteligente: ${err.message}`, 'error');
    } finally {
      elements.btnSmartSlot.disabled = false;
      elements.btnSmartSlot.textContent = '✨ Horário Ideal (Smart Slot)';
    }
  }

  async function handleRssCheckNow() {
    if (!elements.btnRssCheckNow) return;

    try {
      elements.btnRssCheckNow.disabled = true;
      if (elements.rssCheckLabel) elements.rssCheckLabel.textContent = 'Verificando feeds...';

      const clientId = state.calendar.selectedClient;
      const res = await authFetch('/api/rss/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          force: true,
          clientId: clientId && clientId !== 'all' ? clientId : undefined
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao checar feeds RSS');

      const totalFound = (data.results || []).reduce((acc, r) => acc + (r.detected || 0), 0);
      const totalEnqueued = (data.results || []).reduce((acc, r) => acc + (r.enqueued || 0), 0);

      if (elements.rssStatusText) {
        const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        elements.rssStatusText.textContent = `Última checagem: hoje às ${now} (${totalEnqueued} novos agendados)`;
      }

      if (totalEnqueued > 0) {
        showToast(`✨ Zero-Click: ${totalEnqueued} novo(s) artigo(s) importados e agendados no calendário!`, 'success');
        loadCalendarEvents();
      } else if (totalFound > 0) {
        showToast(`Feeds verificados: ${totalFound} artigos já processados anteriormente (anti-duplicidade ativo).`, 'info');
      } else {
        showToast('Nenhum artigo novo detectado nos feeds RSS dos clientes.', 'info');
      }
    } catch (err) {
      showToast(`Erro na automação RSS: ${err.message}`, 'error');
    } finally {
      elements.btnRssCheckNow.disabled = false;
      if (elements.rssCheckLabel) elements.rssCheckLabel.textContent = 'Verificar RSS';
    }
  }

  // ===========================================================================
  // 9.8. ANALYTICS & PERFORMANCE EDITORIAL (FASE 3)
  // ===========================================================================
  async function loadAnalytics() {
    try {
      const period = state.analytics.periodDays || 30;
      const client = state.analytics.selectedClient || 'all';

      const res = await authFetch(`/api/analytics/overview?periodDays=${period}&clientId=${encodeURIComponent(client)}`);
      if (!res.ok) throw new Error('Falha ao carregar métricas de analytics.');
      const data = await res.json();
      state.analytics.data = data;

      // 1. Atualizar KPIs Globais
      if (elements.kpiTotalReach) elements.kpiTotalReach.textContent = (data.kpis?.totalReach || 0).toLocaleString('pt-BR');
      if (elements.kpiTotalClicks) elements.kpiTotalClicks.textContent = (data.kpis?.totalClicks || 0).toLocaleString('pt-BR');
      if (elements.kpiAvgEngagement) elements.kpiAvgEngagement.textContent = `${data.kpis?.avgEngagementRate || 0}%`;
      if (elements.kpiEvergreenCount) elements.kpiEvergreenCount.textContent = (data.kpis?.evergreenCount || 0);

      // 2. Renderizar Divisão por Canais
      renderChannelsBreakdown(data.channelsBreakdown);

      // 3. Renderizar Oportunidades Evergreen
      renderEvergreenOpportunities(data.evergreenPosts);

      // 4. Renderizar Tabela de Posts
      renderAnalyticsTable(data.posts);
    } catch (err) {
      showToast(`Erro ao carregar analytics: ${err.message}`, 'error');
    }
  }

  function renderChannelsBreakdown(channels) {
    if (!elements.analyticsChannelsList) return;
    if (!channels || Object.keys(channels).length === 0) {
      elements.analyticsChannelsList.innerHTML = '<p class="text-muted" style="font-size:0.85rem; padding: 12px;">Nenhum dado disponível para o período.</p>';
      return;
    }

    const channelIcons = {
      linkedin: '💼',
      instagram: '📸',
      twitter: '🐦',
      facebook: '🌐'
    };

    elements.analyticsChannelsList.innerHTML = Object.entries(channels).map(([key, item]) => `
      <div class="channel-perf-item">
        <div class="channel-perf-top">
          <span class="channel-perf-name">${channelIcons[key] || '🌐'} ${escapeHtml(item.name)}</span>
          <span class="channel-perf-share">${item.share}% do total</span>
        </div>
        <div class="channel-perf-bar-track">
          <div class="channel-perf-bar-fill" style="width: ${item.share}%; background: ${item.color || 'var(--accent-cyan)'};"></div>
        </div>
        <div class="channel-perf-bottom">
          <span class="channel-perf-clicks">${item.clicks} cliques rastreados</span>
        </div>
      </div>
    `).join('');
  }

  function renderEvergreenOpportunities(evergreenPosts) {
    if (!elements.analyticsEvergreenList) return;
    if (!evergreenPosts || evergreenPosts.length === 0) {
      elements.analyticsEvergreenList.innerHTML = `
        <div class="evergreen-empty-state">
          <span>🌿</span>
          <p>Nenhuma oportunidade de reciclagem no momento. Continue publicando para acumular histórico de engajamento.</p>
        </div>
      `;
      return;
    }

    elements.analyticsEvergreenList.innerHTML = evergreenPosts.map(post => `
      <div class="evergreen-item-card">
        <div class="evergreen-item-header">
          <h4 class="evergreen-item-title">${escapeHtml(post.title)}</h4>
          <span class="evergreen-item-badge">🔥 ${post.engagementRate}% Engajamento</span>
        </div>
        <div class="evergreen-item-meta">
          <span>🏢 ${escapeHtml(post.brandName || post.client)}</span>
          <span>•</span>
          <span>👁️ ${post.reach.toLocaleString('pt-BR')} alcance</span>
          <span>•</span>
          <span>🖱️ ${post.clicks} cliques</span>
        </div>
        <div class="evergreen-item-actions">
          <button type="button" class="btn-primary-action btn-recycle-open" data-pkg-id="${escapeHtml(post.packageId)}">
            ♻️ Reciclar com Novo Gancho
          </button>
        </div>
      </div>
    `).join('');

    elements.analyticsEvergreenList.querySelectorAll('.btn-recycle-open').forEach(btn => {
      btn.addEventListener('click', () => {
        const pkgId = btn.getAttribute('data-pkg-id');
        const post = (state.analytics.data?.posts || []).find(p => p.packageId === pkgId);
        if (post) openRecycleModal(post);
      });
    });
  }

  function renderAnalyticsTable(posts) {
    if (!elements.analyticsTableBody) return;
    if (!posts || posts.length === 0) {
      elements.analyticsTableBody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align: center; padding: 24px; color: var(--text-muted);">
            Nenhuma publicação encontrada para o filtro selecionado.
          </td>
        </tr>
      `;
      return;
    }

    elements.analyticsTableBody.innerHTML = posts.map(post => `
      <tr>
        <td class="table-col-title" title="${escapeHtml(post.title)}">
          <strong>${escapeHtml(post.title)}</strong>
          ${post.hasCarousel ? '<span class="cl-badge cl-badge-active" style="margin-left: 6px;">📑 Carrossel</span>' : ''}
        </td>
        <td>🏢 ${escapeHtml(post.brandName || post.client)}</td>
        <td>${escapeHtml(post.formattedDate)}</td>
        <td>${post.reach.toLocaleString('pt-BR')}</td>
        <td><strong>${post.clicks}</strong></td>
        <td>${post.likes}</td>
        <td>
          <span class="rate-badge ${post.engagementRate >= 4.0 ? 'rate-high' : 'rate-normal'}">
            ${post.engagementRate}%
          </span>
        </td>
        <td>
          <div style="display: flex; gap: 6px;">
            <button type="button" class="btn-ghost-sm btn-table-open-pkg" data-pkg-id="${escapeHtml(post.packageId)}" title="Abrir no Studio">
              ⚡ Studio
            </button>
            <button type="button" class="btn-ghost-sm btn-table-recycle-pkg" data-pkg-id="${escapeHtml(post.packageId)}" title="Reciclar Conteúdo">
              ♻️
            </button>
          </div>
        </td>
      </tr>
    `).join('');

    elements.analyticsTableBody.querySelectorAll('.btn-table-open-pkg').forEach(btn => {
      btn.addEventListener('click', () => {
        const pkgId = btn.getAttribute('data-pkg-id');
        openPackageFromHistory(pkgId);
      });
    });

    elements.analyticsTableBody.querySelectorAll('.btn-table-recycle-pkg').forEach(btn => {
      btn.addEventListener('click', () => {
        const pkgId = btn.getAttribute('data-pkg-id');
        const post = (state.analytics.data?.posts || []).find(p => p.packageId === pkgId);
        if (post) openRecycleModal(post);
      });
    });
  }

  function openRecycleModal(post) {
    if (!elements.modalRecyclePost || !elements.recycleModalBody) return;
    state.analytics.selectedRecyclePackage = post;

    elements.recycleModalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div>
          <h4 style="margin: 0 0 6px 0; font-size: 1.1rem; color: var(--text-heading);">${escapeHtml(post.title)}</h4>
          <span style="font-size: 0.85rem; color: var(--text-muted);">Marca: <strong>${escapeHtml(post.brandName || post.client)}</strong> • Engajamento Anterior: <strong>${post.engagementRate}%</strong></span>
        </div>

        <div style="background: var(--surface-secondary); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
          <label class="field-label" style="margin-bottom: 6px;">Selecione o Gancho Alternativo para Reciclagem:</label>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label class="radio-card active" style="padding: 10px; cursor: pointer;">
              <input type="radio" name="recycle-hook" value="contrarian" checked>
              <div style="margin-left: 8px;">
                <strong>⚡ Gancho Contrariano / Disruptivo</strong>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Quebra o senso comum e desafia o pensamento padrão da indústria.</div>
              </div>
            </label>
            <label class="radio-card" style="padding: 10px; cursor: pointer;">
              <input type="radio" name="recycle-hook" value="dataDriven">
              <div style="margin-left: 8px;">
                <strong>📊 Gancho Data-Driven / Estatístico</strong>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Foco em métricas, números e provas analíticas.</div>
              </div>
            </label>
            <label class="radio-card" style="padding: 10px; cursor: pointer;">
              <input type="radio" name="recycle-hook" value="storytelling">
              <div style="margin-left: 8px;">
                <strong>📖 Gancho Storytelling / Narrativo</strong>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Conecta pela jornada e experiência prática do leitor.</div>
              </div>
            </label>
          </div>
        </div>

        <div style="font-size: 0.85rem; color: var(--accent-cyan); display: flex; align-items: center; gap: 6px;">
          <span>🎯</span>
          <span>O algoritmo calculará o próximo slot livre de pico para agendamento automático.</span>
        </div>
      </div>
    `;

    // Atualiza estilo dos radio buttons dentro do modal
    elements.recycleModalBody.querySelectorAll('input[name="recycle-hook"]').forEach(input => {
      input.addEventListener('change', () => {
        elements.recycleModalBody.querySelectorAll('.radio-card').forEach(rc => rc.classList.remove('active'));
        input.closest('.radio-card')?.classList.add('active');
      });
    });

    elements.modalRecyclePost.classList.remove('hidden');
  }

  function closeRecycleModal() {
    if (elements.modalRecyclePost) {
      elements.modalRecyclePost.classList.add('hidden');
    }
  }

  async function handleConfirmRecycle() {
    const post = state.analytics.selectedRecyclePackage;
    if (!post) return;

    const hookType = document.querySelector('input[name="recycle-hook"]:checked')?.value || 'contrarian';

    try {
      if (elements.btnConfirmRecycle) {
        elements.btnConfirmRecycle.disabled = true;
        elements.btnConfirmRecycle.textContent = 'Agendando...';
      }

      const res = await authFetch('/api/analytics/recycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageId: post.packageId,
          hookType
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao reciclar post');

      closeRecycleModal();
      showToast(`♻️ Post reciclado com sucesso! Encaixado no Smart Slot: ${data.scheduledSlot?.label || 'Amanhã'}!`, 'success');
      loadAnalytics();
    } catch (err) {
      showToast(`Erro ao reciclar publicação: ${err.message}`, 'error');
    } finally {
      if (elements.btnConfirmRecycle) {
        elements.btnConfirmRecycle.disabled = false;
        elements.btnConfirmRecycle.textContent = 'Encaixar no Smart Slot';
      }
    }
  }

  async function handleExportAnalyticsCsv() {
    try {
      showToast('Gerando exportação de métricas...', 'info');
      const period = state.analytics.periodDays || 30;
      const client = state.analytics.selectedClient || 'all';

      const res = await authFetch(`/api/analytics/export?periodDays=${period}&clientId=${encodeURIComponent(client)}`);
      if (!res.ok) throw new Error('Falha ao exportar CSV.');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pub_rs_analytics_relatorio_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      showToast('Relatório CSV baixado com sucesso!', 'success');
    } catch (err) {
      showToast(`Erro na exportação CSV: ${err.message}`, 'error');
    }
  }

  // ===========================================================================
  // 10. UTILITÁRIOS: CLIPBOARD, TOASTS & MARKDOWN SIMPLES
  // ===========================================================================
  async function copyToClipboard(text, successMessage = 'Copiado!') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
    } catch {
      showToast('Falha ao copiar texto.', 'error');
    }
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    elements.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function generateSummaryMarkdown(data) {
    return `# 📦 Pacote de Distribuição · ${data.article?.title}
**Cliente:** ${data.client?.brandName || 'Cliente'}  
**Data:** ${new Date().toLocaleString('pt-BR')}  

O pacote foi gerado com sucesso nos formatos oficiais de redes sociais. Acesse a aba **Copies por Rede** para visualizar e copiar os textos individuais.`;
  }

  function simpleMarkdownToHtml(md) {
    if (!md) return '';
    return md
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/^\> (.*$)/gim, '<blockquote>$1</blockquote>')
      .replace(/\*\*(.*)\*\*/gim, '<strong>$1</strong>')
      .replace(/```([\s\S]*?)```/gim, '<pre><code>$1</code></pre>')
      .replace(/\n\n/gim, '<br><br>');
  }

  // Inicializa o Studio
  init();
});
