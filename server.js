require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { runPipeline, loadClientConfig } = require('./src/pipeline');
const { detectAvailableProviders, testLlmConnection } = require('./src/llm');
const { suggestTopicIdeas, ARCHETYPES, EDITORIAL_ANGLES, EDITORIAL_DEPTHS, CONVERSION_GOALS } = require('./src/topicSynthesizer');
const { STYLE_DESCRIPTIONS } = require('./src/imageGen');
const { DESIGN_TEMPLATES, resolveDesignTemplateId } = require('./src/designTemplates');
const { validatePublicUrl, sanitizeIdentifier, safePathResolve } = require('./src/security/validator');
const { maskClientSecrets, mergeClientSecrets } = require('./src/security/masker');
const {
  dispatchToClientChannels,
  publishToWebhook,
  testChannelConnection,
  discoverGoogleBusinessAccountsAndLocations
} = require('./src/publisher');
const { evaluateContentWithJev, testJevConnection } = require('./src/decision/jev');
const {
  enqueueJob,
  getJobs,
  getJob,
  cancelJob,
  retryJob,
  clearCompleted,
  startBackgroundWorker
} = require('./src/queue');
const {
  getCalendarEvents,
  getNextAvailableSlot
} = require('./src/smartScheduler');
const {
  checkClientFeeds,
  startRssWatcher,
  loadRssHistory
} = require('./src/rssWatcher');
const {
  getConsolidatedAnalytics,
  prepareEvergreenRecycle
} = require('./src/analyticsTracker');
const {
  initUserStore,
  findUserByEmail,
  createUser,
  verifyPassword,
  sanitizeUser,
  incrementUserUsage,
  checkUserQuota,
  updateUser
} = require('./src/security/userStore');
const {
  generateToken,
  requireAuth,
  requireAdmin,
  loginRateLimiter
} = require('./src/security/auth');

const app = express();
const PORT = process.env.PORT || 3001;
const BASE_URL = process.env.BASE_URL || 'https://social360.anauedesign.com.br';

// Habilita proxy reverso para identificar IP e protocolo HTTPS reais através do Nginx Proxy Manager
app.set('trust proxy', 1);

// Inicializa a base de dados de usuários do SaaS (cria admin se não existir)
initUserStore();

// Middleware de Segurança e Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate Limiter simples em memória com limpeza automática periódica contra Memory Leak
const rateLimitMap = new Map();
const rateLimitCleanupTimer = setInterval(() => {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  for (const [ip, stats] of rateLimitMap.entries()) {
    if (now - stats.firstRequest > windowMs) {
      rateLimitMap.delete(ip);
    }
  }
}, 5 * 60 * 1000);
if (rateLimitCleanupTimer.unref) rateLimitCleanupTimer.unref();

function rateLimiter(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 60;

  const userStats = rateLimitMap.get(ip) || { count: 0, firstRequest: now };

  if (now - userStats.firstRequest > windowMs) {
    userStats.count = 1;
    userStats.firstRequest = now;
  } else {
    userStats.count++;
  }

  rateLimitMap.set(ip, userStats);

  if (userStats.count > maxRequests) {
    return res.status(429).json({
      error: 'Muitas requisições em curto período. Aguarde alguns instantes antes de tentar novamente.'
    });
  }

  next();
}

// ---------------------------------------------------------------------------
// 0. AUTENTICAÇÃO E GESTÃO SAAS (AUTH & TENANCY)
// ---------------------------------------------------------------------------

// Login com email e senha
app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
    }

    const user = findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu e-mail e senha.' });
    }

    const isMatch = await verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu e-mail e senha.' });
    }

    const token = generateToken(user);
    res.json({
      success: true,
      message: 'Login realizado com sucesso!',
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    console.error('[AUTH LOGIN ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Registro de Nova Conta / Tenant
app.post('/api/auth/register', loginRateLimiter, async (req, res) => {
  try {
    const { name, email, password, company, plan } = req.body || {};
    const newUser = await createUser({ name, email, password, company, plan });
    const token = generateToken(newUser);

    res.status(201).json({
      success: true,
      message: 'Conta criada com sucesso!',
      token,
      user: newUser
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Perfil do Usuário Autenticado
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    user: req.user
  });
});

// Atualizar Perfil do Usuário
app.put('/api/auth/profile', requireAuth, async (req, res) => {
  try {
    const { name, company, newPassword } = req.body || {};
    const updated = await updateUser(req.user.id, { name, company, newPassword });
    res.json({
      success: true,
      message: 'Perfil atualizado com sucesso!',
      user: updated
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Logout (para conformidade de sessão)
app.post('/api/auth/logout', (req, res) => {
  res.json({ success: true, message: 'Sessão encerrada com sucesso.' });
});

// ---------------------------------------------------------------------------
// 1. ROTAS DE ESTADO E INFORMAÇÕES
// ---------------------------------------------------------------------------

// Status do sistema e provedores disponíveis
app.get('/api/status', (req, res) => {
  const clientsDir = path.join(__dirname, 'config', 'clients');
  const clients = fs.existsSync(clientsDir)
    ? fs.readdirSync(clientsDir).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''))
    : ['default'];

  res.json({
    name: 'pub_rs Studio',
    version: '3.1.0',
    providers: detectAvailableProviders(),
    clients,
    archetypes: ARCHETYPES,
    editorialAngles: EDITORIAL_ANGLES,
    editorialDepths: EDITORIAL_DEPTHS,
    conversionGoals: CONVERSION_GOALS,
    visualStyles: STYLE_DESCRIPTIONS,
    hasImageGen: true,
    imageProviders: ['Pollinations AI (Flux)', Boolean(process.env.OPENAI_API_KEY) && 'OpenAI (DALL-E 3)', Boolean(process.env.GEMINI_API_KEY) && 'Google (Imagen 3)'].filter(Boolean)
  });
});

// Listar todos os clientes cadastrados (com segredos mascarados)
app.get('/api/clients', requireAuth, (req, res) => {
  const clientsDir = path.join(__dirname, 'config', 'clients');
  if (!fs.existsSync(clientsDir)) {
    return res.json([]);
  }

  const files = fs.readdirSync(clientsDir).filter(f => f.endsWith('.json'));
  const clients = files.map(file => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(clientsDir, file), 'utf8'));
      return maskClientSecrets(raw);
    } catch {
      return null;
    }
  }).filter(Boolean);

  res.json(clients);
});

// Obter detalhes de um cliente específico (mascarado)
app.get('/api/clients/:id', requireAuth, (req, res) => {
  try {
    const safeId = sanitizeIdentifier(req.params.id);
    const clientsDir = path.join(__dirname, 'config', 'clients');
    const filePath = safePathResolve(clientsDir, `${safeId}.json`);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }

    const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.json(maskClientSecrets(client));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Cadastrar ou atualizar cliente (com fusão segura de tokens e segredos)
app.post('/api/clients', requireAuth, (req, res) => {
  try {
    const clientData = req.body;
    if (!clientData || !clientData.id || !clientData.brandName) {
      return res.status(400).json({ error: 'Campos "id" e "brandName" são obrigatórios.' });
    }

    const safeId = sanitizeIdentifier(clientData.id);
    const clientsDir = path.join(__dirname, 'config', 'clients');
    if (!fs.existsSync(clientsDir)) {
      fs.mkdirSync(clientsDir, { recursive: true });
    }

    const targetFile = safePathResolve(clientsDir, `${safeId}.json`);

    // Carrega versão existente para preservar tokens não alterados
    let existingClient = {};
    if (fs.existsSync(targetFile)) {
      try { existingClient = JSON.parse(fs.readFileSync(targetFile, 'utf8')); } catch {}
    }

    // Mescla preservando segredos originais caso venham mascarados
    const merged = mergeClientSecrets(clientData, existingClient);

    const sanitizedClient = {
      id: safeId,
      name: merged.name || merged.brandName,
      brandName: merged.brandName,
      brandHandle: merged.brandHandle || '',
      niche: merged.niche || '',
      contentPillars: Array.isArray(merged.contentPillars)
        ? merged.contentPillars
        : (typeof merged.contentPillars === 'string'
          ? merged.contentPillars.split('\n').map(s => s.trim()).filter(Boolean)
          : []),
      visualIdentity: {
        style: merged.visualIdentity?.style || 'dark-cinematic',
        preferredColors: Array.isArray(merged.visualIdentity?.preferredColors)
          ? merged.visualIdentity.preferredColors
          : ['#0052FF', '#0A0E17', '#00D2FF'],
        brandBadgePosition: merged.visualIdentity?.brandBadgePosition || 'top-right'
      },
      negativeKeywords: Array.isArray(merged.negativeKeywords)
        ? merged.negativeKeywords
        : (typeof merged.negativeKeywords === 'string'
          ? merged.negativeKeywords.split(',').map(s => s.trim()).filter(Boolean)
          : []),
      tone: merged.tone || 'Profissional e estratégico',
      targetAudience: merged.targetAudience || 'Profissionais e tomadores de decisão',
      llm: {
        provider: merged.llm?.provider || merged.llmProvider || 'auto',
        model: merged.llm?.model || merged.llmModel || '',
        apiKey: merged.llm?.apiKey || '',
        baseUrl: merged.llm?.baseUrl || ''
      },
      jev: {
        enabled: Boolean(merged.jev?.enabled !== false),
        apiKey: merged.jev?.apiKey || ''
      },
      channels: {
        webhook: {
          enabled: Boolean(merged.channels?.webhook?.enabled !== false),
          url: merged.channels?.webhook?.url || merged.webhookUrl || ''
        },
        linkedin: {
          enabled: Boolean(merged.channels?.linkedin?.enabled),
          accessToken: merged.channels?.linkedin?.accessToken || '',
          authorUrn: merged.channels?.linkedin?.authorUrn || ''
        },
        twitter: {
          enabled: Boolean(merged.channels?.twitter?.enabled),
          apiKey: merged.channels?.twitter?.apiKey || '',
          apiSecret: merged.channels?.twitter?.apiSecret || '',
          accessToken: merged.channels?.twitter?.accessToken || '',
          accessTokenSecret: merged.channels?.twitter?.accessTokenSecret || merged.channels?.twitter?.accessSecret || '',
          bearerToken: merged.channels?.twitter?.bearerToken || ''
        },
        telegram: {
          enabled: Boolean(merged.channels?.telegram?.enabled),
          botToken: merged.channels?.telegram?.botToken || '',
          chatId: merged.channels?.telegram?.chatId || ''
        },
        meta: {
          enabled: Boolean(merged.channels?.meta?.enabled),
          pageAccessToken: merged.channels?.meta?.pageAccessToken || '',
          pageId: merged.channels?.meta?.pageId || '',
          instagramAccountId: merged.channels?.meta?.instagramAccountId || ''
        },
        buffer: {
          enabled: Boolean(merged.channels?.buffer?.enabled),
          accessToken: merged.channels?.buffer?.accessToken || '',
          profileIds: Array.isArray(merged.channels?.buffer?.profileIds)
            ? merged.channels.buffer.profileIds
            : (typeof merged.channels?.buffer?.profileIds === 'string'
              ? merged.channels.buffer.profileIds.split(',').map(s => s.trim()).filter(Boolean)
              : [])
        }
      },
      generateAiImage: Boolean(merged.generateAiImage),
      defaultHashtags: Array.isArray(merged.defaultHashtags) ? merged.defaultHashtags : [],
      callToAction: merged.callToAction || '',
      includeFirstComment: Boolean(merged.includeFirstComment !== false),
      commentTemplate: merged.commentTemplate || '👉 Acesse o artigo completo: {URL}'
    };

    fs.writeFileSync(targetFile, JSON.stringify(sanitizedClient, null, 2), 'utf8');
    res.json({ success: true, client: maskClientSecrets(sanitizedClient) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Deletar cliente
app.delete('/api/clients/:id', requireAuth, (req, res) => {
  try {
    const safeId = sanitizeIdentifier(req.params.id);
    if (safeId === 'default' || safeId === 'anaue-design') {
      return res.status(400).json({ error: 'Clientes padrão do sistema não podem ser excluídos.' });
    }

    const clientsDir = path.join(__dirname, 'config', 'clients');
    const filePath = safePathResolve(clientsDir, `${safeId}.json`);

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return res.json({ success: true, message: `Cliente ${safeId} excluído com sucesso.` });
    }
    res.status(404).json({ error: 'Cliente não encontrado.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Testar conexão de LLM ou Canais do Cliente salvo
app.post('/api/clients/:id/test-connection', requireAuth, async (req, res) => {
  try {
    const safeId = sanitizeIdentifier(req.params.id);
    const clientsDir = path.join(__dirname, 'config', 'clients');
    const filePath = safePathResolve(clientsDir, `${safeId}.json`);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }

    const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const { target = 'all' } = req.body || {};

    const testResults = {};

    // 1. Testar LLM
    if (target === 'all' || target === 'llm') {
      testResults.llm = await testLlmConnection({
        provider: client.llm?.provider,
        apiKey: client.llm?.apiKey,
        model: client.llm?.model,
        baseUrl: client.llm?.baseUrl
      });
    }

    // 2. Testar Canais de Redes Sociais
    const channels = client.channels || {};
    const channelKeys = ['webhook', 'telegram', 'buffer', 'linkedin', 'twitter', 'meta', 'googlebusiness', 'tiktok'];

    for (const ch of channelKeys) {
      if ((target === 'all' || target === ch) && channels[ch]?.enabled) {
        testResults[ch] = await testChannelConnection(ch, channels[ch], client.id);
      }
    }

    res.json({ success: true, client: client.id, testResults });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Testar conexão de LLM diretamente com dados do formulário da UI
app.post('/api/clients/test-llm-direct', requireAuth, async (req, res) => {
  try {
    const { provider, apiKey, model, baseUrl, clientId } = req.body || {};
    let realApiKey = apiKey;

    // Se a chave veio mascarada da UI, recupera a chave real do cliente salvo
    if (clientId && apiKey && (apiKey.includes('...') || apiKey.includes('••••'))) {
      const safeId = sanitizeIdentifier(clientId);
      const clientsDir = path.join(__dirname, 'config', 'clients');
      const filePath = safePathResolve(clientsDir, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        try {
          const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          realApiKey = client.llm?.apiKey || '';
        } catch {}
      }
    }

    const result = await testLlmConnection({
      provider: provider || 'auto',
      apiKey: realApiKey,
      model,
      baseUrl
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Testar canal de rede social diretamente com dados do formulário da UI
app.post('/api/clients/test-channel-direct', requireAuth, async (req, res) => {
  try {
    const { channel, config, clientId } = req.body || {};
    let testConfig = { ...(config || {}) };

    // Se tokens vieram mascarados, recupera da configuração salva
    if (clientId) {
      const safeId = sanitizeIdentifier(clientId);
      const clientsDir = path.join(__dirname, 'config', 'clients');
      const filePath = safePathResolve(clientsDir, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        try {
          const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          const existingCh = client.channels?.[channel] || {};
          for (const key of Object.keys(testConfig)) {
            if (typeof testConfig[key] === 'string' && (testConfig[key].includes('...') || testConfig[key].includes('••••'))) {
              testConfig[key] = existingCh[key] || '';
            }
          }
          if (channel === 'googlebusiness' && !testConfig.tokenExpiresAt && existingCh.tokenExpiresAt) {
            testConfig.tokenExpiresAt = existingCh.tokenExpiresAt;
          }
        } catch {}
      }
    }

    const result = await testChannelConnection(channel, testConfig, clientId || null);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 1.4. GOOGLE BUSINESS PROFILE: OAUTH 2.0 (CONECTAR COM GOOGLE) & AUTO-DESCOBERTA
// ---------------------------------------------------------------------------
const googleOAuthStates = new Map();
const GOOGLE_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function cleanupExpiredGoogleOAuthStates() {
  const now = Date.now();
  for (const [key, val] of googleOAuthStates.entries()) {
    if (now - val.createdAt > GOOGLE_OAUTH_STATE_TTL_MS) {
      googleOAuthStates.delete(key);
    }
  }
}

function resolveGoogleOAuthRedirectUri(req) {
  if (process.env.BASE_URL) {
    return `${process.env.BASE_URL.replace(/\/+$/, '')}/api/oauth/googlebusiness/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}/api/oauth/googlebusiness/callback`;
}

// Descobrir Account ID e Location ID do Google Business Profile
app.post('/api/channels/googlebusiness/discover', requireAuth, async (req, res) => {
  try {
    const { clientId, config } = req.body || {};
    let discoverConfig = { ...(config || {}) };
    let safeId = null;

    if (clientId) {
      safeId = sanitizeIdentifier(clientId);
      const clientsDir = path.join(__dirname, 'config', 'clients');
      const filePath = safePathResolve(clientsDir, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        try {
          const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          const existingCh = client.channels?.googlebusiness || {};
          for (const key of ['clientId', 'clientSecret', 'refreshToken', 'accessToken']) {
            const val = discoverConfig[key];
            if (typeof val === 'string' && (val.includes('...') || val.includes('••••'))) {
              discoverConfig[key] = existingCh[key] || '';
            }
          }
          if (!discoverConfig.tokenExpiresAt && existingCh.tokenExpiresAt) {
            discoverConfig.tokenExpiresAt = existingCh.tokenExpiresAt;
          }
        } catch {}
      }
    }

    const result = await discoverGoogleBusinessAccountsAndLocations(discoverConfig, { clientConfigId: safeId });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Gerar URL de autorização OAuth 2.0 do Google (com escopo business.manage + refresh_token)
app.post('/api/oauth/googlebusiness/auth-url', requireAuth, (req, res) => {
  try {
    cleanupExpiredGoogleOAuthStates();
    const { clientId, oauthClientId, oauthClientSecret } = req.body || {};
    const safeId = sanitizeIdentifier(clientId || 'anaue-design');
    const clientsDir = path.join(__dirname, 'config', 'clients');
    const filePath = safePathResolve(clientsDir, `${safeId}.json`);

    let resolvedOAuthClientId = (oauthClientId || '').trim();
    let resolvedOAuthClientSecret = (oauthClientSecret || '').trim();

    if (fs.existsSync(filePath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const existingGbp = existing.channels?.googlebusiness || {};
        if (!resolvedOAuthClientId) {
          resolvedOAuthClientId = existingGbp.clientId || '';
        }
        if (!resolvedOAuthClientSecret || resolvedOAuthClientSecret.includes('...') || resolvedOAuthClientSecret.includes('••••')) {
          resolvedOAuthClientSecret = existingGbp.clientSecret || '';
        }
      } catch {}
    }

    if (!resolvedOAuthClientId) resolvedOAuthClientId = (process.env.GOOGLE_BUSINESS_CLIENT_ID || '').trim();
    if (!resolvedOAuthClientSecret) resolvedOAuthClientSecret = (process.env.GOOGLE_BUSINESS_CLIENT_SECRET || '').trim();

    if (!resolvedOAuthClientId || !resolvedOAuthClientSecret) {
      return res.status(400).json({
        ok: false,
        error: 'Informe o Client ID e o Client Secret (OAuth 2.0 do Google Cloud Console) antes de clicar em "Conectar com Google".'
      });
    }

    const redirectUri = resolveGoogleOAuthRedirectUri(req);
    const state = crypto.randomBytes(24).toString('hex');

    googleOAuthStates.set(state, {
      clientId: safeId,
      oauthClientId: resolvedOAuthClientId,
      oauthClientSecret: resolvedOAuthClientSecret,
      redirectUri,
      createdAt: Date.now()
    });

    const params = new URLSearchParams({
      client_id: resolvedOAuthClientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/business.manage',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state
    });

    res.json({
      ok: true,
      authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      redirectUri
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Callback OAuth 2.0 do Google Business Profile
app.get('/api/oauth/googlebusiness/callback', async (req, res) => {
  const renderPopupResult = (payload) => {
    const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
    const isOk = Boolean(payload.ok);
    const title = isOk ? 'Google Perfil da Empresa Conectado!' : 'Falha na Conexão com Google';
    const msg = payload.message || payload.error || '';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>${title}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
  .box { background: #1e293b; border: 1px solid ${isOk ? '#10b981' : '#ef4444'}; border-radius: 14px; padding: 28px 32px; max-width: 480px; box-shadow: 0 20px 40px rgba(0,0,0,0.4); }
  h2 { margin: 0 0 12px; color: ${isOk ? '#34d399' : '#f87171'}; font-size: 1.25rem; }
  p { margin: 0 0 18px; color: #cbd5e1; line-height: 1.5; font-size: 0.92rem; }
  button { background: #0284c7; color: #fff; border: none; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-weight: 600; }
</style></head>
<body>
  <div class="box">
    <h2>${isOk ? '✅' : '❌'} ${title}</h2>
    <p>${String(msg).replace(/</g, '&lt;')}</p>
    <button onclick="window.close()">Fechar Janela</button>
  </div>
  <script>
    try {
      if (window.opener) {
        window.opener.postMessage(${safeJson}, window.location.origin);
      }
    } catch (e) {}
    ${isOk ? 'setTimeout(() => window.close(), 1800);' : ''}
  </script>
</body></html>`);
  };

  try {
    cleanupExpiredGoogleOAuthStates();
    const { code, state, error } = req.query || {};

    if (error) {
      return renderPopupResult({
        type: 'googlebusiness-oauth-complete',
        ok: false,
        error: `Autorização cancelada ou recusada pelo Google: ${error}`
      });
    }

    if (!state || !googleOAuthStates.has(state)) {
      return renderPopupResult({
        type: 'googlebusiness-oauth-complete',
        ok: false,
        error: 'Sessão OAuth inválida ou expirada (limite de 10 minutos). Tente conectar novamente.'
      });
    }

    const stateData = googleOAuthStates.get(state);
    googleOAuthStates.delete(state);

    if (!code) {
      return renderPopupResult({
        type: 'googlebusiness-oauth-complete',
        ok: false,
        error: 'Código de autorização (code) ausente na resposta do Google.'
      });
    }

    // Troca o authorization code por access_token + refresh_token
    const tokenParams = new URLSearchParams({
      code: String(code),
      client_id: stateData.oauthClientId,
      client_secret: stateData.oauthClientSecret,
      redirect_uri: stateData.redirectUri,
      grant_type: 'authorization_code'
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString()
    });
    const tokenData = await tokenRes.json().catch(() => null);

    if (!tokenRes.ok || !tokenData?.access_token) {
      return renderPopupResult({
        type: 'googlebusiness-oauth-complete',
        ok: false,
        error: `Falha ao trocar código por token (HTTP ${tokenRes.status}): ${tokenData?.error_description || tokenData?.error || 'Verifique o URI de redirecionamento e Client Secret no Google Cloud Console.'}`
      });
    }

    const expiresInSec = Number(tokenData.expires_in) || 3600;
    const tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();

    const clientsDir = path.join(__dirname, 'config', 'clients');
    const filePath = safePathResolve(clientsDir, `${stateData.clientId}.json`);
    if (!fs.existsSync(filePath)) {
      return renderPopupResult({
        type: 'googlebusiness-oauth-complete',
        ok: false,
        error: `Cliente "${stateData.clientId}" não encontrado para salvar os tokens.`
      });
    }

    const clientData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!clientData.channels) clientData.channels = {};
    const existingGbp = clientData.channels.googlebusiness || {};

    const updatedGbp = {
      ...existingGbp,
      enabled: true,
      clientId: stateData.oauthClientId,
      clientSecret: stateData.oauthClientSecret,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || existingGbp.refreshToken || '',
      tokenExpiresAt
    };

    // Tenta auto-descobrir Account ID e Location ID imediatamente
    let discoveryNote = '';
    const discover = await discoverGoogleBusinessAccountsAndLocations(updatedGbp, { clientConfigId: null });
    if (discover.ok) {
      if (!updatedGbp.accountId && discover.detectedAccountId) {
        updatedGbp.accountId = discover.detectedAccountId;
      }
      if (!updatedGbp.locationId && discover.detectedLocationId) {
        updatedGbp.locationId = discover.detectedLocationId;
      }
      discoveryNote = ` ${discover.accounts.length} conta(s) e ${discover.locations.length} local(is) detectados.`;
    } else if (discover.statusCode === 429 || discover.statusCode === 403) {
      discoveryNote = ` Tokens salvos! Aviso da API: ${discover.error}`;
    }

    clientData.channels.googlebusiness = updatedGbp;
    const tmpPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(clientData, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);

    return renderPopupResult({
      type: 'googlebusiness-oauth-complete',
      ok: true,
      clientId: stateData.clientId,
      hasRefreshToken: Boolean(updatedGbp.refreshToken),
      accountId: updatedGbp.accountId || '',
      locationId: updatedGbp.locationId || '',
      message: `Tokens OAuth 2.0 salvos com sucesso${updatedGbp.refreshToken ? ' (renovação automática via Refresh Token ativada)' : ''}!${discoveryNote}`
    });
  } catch (err) {
    return renderPopupResult({
      type: 'googlebusiness-oauth-complete',
      ok: false,
      error: `Erro interno no callback OAuth: ${err.message}`
    });
  }
});

// ---------------------------------------------------------------------------
// 1.5. MOTOR DE DECISÃO INTELIGENTE: JEV (TYPESAFE AI)
// ---------------------------------------------------------------------------

// Status do motor Jev
app.get('/api/jev/status', requireAuth, (req, res) => {
  const hasEnvKey = Boolean(process.env.TYPESAFE_API_KEY || process.env.JEV_API_KEY);
  res.json({
    active: true,
    model: 'jev-system-one',
    provider: 'TypeSafe AI',
    hasGlobalKey: hasEnvKey,
    mode: hasEnvKey ? 'typesafe_cloud' : 'hybrid_heuristic',
    description: 'Motor de decisão inteligente para triagem, brand safety, pontuação de aderência e roteamento multicanal.'
  });
});

// Testar conexão/chave do Jev (TypeSafe AI)
app.post('/api/jev/test', requireAuth, async (req, res) => {
  try {
    const { apiKey, clientId } = req.body || {};
    let keyToTest = apiKey;

    if (clientId && (!keyToTest || keyToTest.includes('...') || keyToTest.includes('••••'))) {
      const safeId = sanitizeIdentifier(clientId);
      const clientsDir = path.join(__dirname, 'config', 'clients');
      const filePath = safePathResolve(clientsDir, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        try {
          const client = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          keyToTest = client.jev?.apiKey || process.env.TYPESAFE_API_KEY || process.env.JEV_API_KEY || '';
        } catch {}
      }
    }

    if (!keyToTest) {
      keyToTest = process.env.TYPESAFE_API_KEY || process.env.JEV_API_KEY || '';
    }

    const result = await testJevConnection(keyToTest);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Avaliar conteúdo pontual via Jev
app.post('/api/jev/evaluate', requireAuth, async (req, res) => {
  try {
    const { title, text, clientId } = req.body || {};
    let clientConfig = {};

    if (clientId) {
      const safeId = sanitizeIdentifier(clientId);
      const clientsDir = path.join(__dirname, 'config', 'clients');
      const filePath = safePathResolve(clientsDir, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        try {
          clientConfig = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch {}
      }
    }

    const evaluation = await evaluateContentWithJev({
      title: title || 'Conteúdo de Análise',
      text: text || '',
      client: clientConfig
    });

    res.json({ success: true, evaluation });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 2. BACKGROUND QUEUE & AGENDAMENTO MULTICANAL
// ---------------------------------------------------------------------------

// Listar todos os trabalhos na fila de background
app.get('/api/queue', requireAuth, (req, res) => {
  try {
    const jobs = getJobs();
    res.json(jobs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Enfileirar pacote para publicação imediata ou agendada em background
app.post('/api/queue', requireAuth, rateLimiter, (req, res) => {
  try {
    const { packageId, clientId, scheduledFor, targetChannels } = req.body || {};

    if (!packageId) {
      return res.status(400).json({ error: 'packageId é obrigatório para agendamento na fila.' });
    }

    const safePackageId = sanitizeIdentifier(packageId);
    const job = enqueueJob({
      packageId: safePackageId,
      clientId: clientId ? sanitizeIdentifier(clientId) : 'default',
      scheduledFor,
      targetChannels: Array.isArray(targetChannels) ? targetChannels : []
    });

    res.json({
      success: true,
      message: job.status === 'scheduled' && scheduledFor
        ? `Pacote agendado para publicação em ${new Date(scheduledFor).toLocaleString('pt-BR')}`
        : 'Disparo em background iniciado.',
      job
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Repetir disparo de um trabalho da fila
app.post('/api/queue/:id/retry', requireAuth, (req, res) => {
  try {
    const job = retryJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job não encontrado na fila.' });
    res.json({ success: true, message: 'Tentativa de disparo reiniciada.', job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Cancelar agendamento de um trabalho da fila
app.delete('/api/queue/:id', requireAuth, (req, res) => {
  try {
    const job = cancelJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job não encontrado na fila.' });
    res.json({ success: true, message: 'Agendamento cancelado com sucesso.', job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Limpar trabalhos concluídos ou cancelados
app.post('/api/queue/clear-completed', requireAuth, (req, res) => {
  try {
    const result = clearCompleted();
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 2.5. CALENDÁRIO EDITORIAL INTELIGENTE & AUTOMAÇÃO RSS (FASE 2)
// ---------------------------------------------------------------------------

// Obter eventos consolidados do calendário (agendamentos futuros + histórico)
app.get('/api/calendar/events', requireAuth, (req, res) => {
  try {
    const { year, month, clientId } = req.query;
    const parsedYear = year ? parseInt(year, 10) : undefined;
    const parsedMonth = month ? parseInt(month, 10) : undefined;

    const data = getCalendarEvents({
      year: parsedYear,
      month: parsedMonth,
      clientId: clientId && clientId !== 'all' ? clientId : undefined
    });

    res.json({
      success: true,
      ...data
    });
  } catch (err) {
    console.error('[CALENDAR API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Sugerir o próximo horário de pico / ideal (Smart Scheduler)
app.get('/api/schedule/next-slot', requireAuth, (req, res) => {
  try {
    const { clientId, preferredHour } = req.query;
    const hour = preferredHour ? parseInt(preferredHour, 10) : undefined;

    const slot = getNextAvailableSlot(clientId || 'anaue-design', hour);

    res.json({
      success: true,
      slot
    });
  } catch (err) {
    console.error('[SMART SCHEDULER ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Disparar checagem autônoma de RSS dos clientes (Zero-Click Ingestor)
app.post('/api/rss/check', requireAuth, async (req, res) => {
  try {
    const { force, clientId } = req.body || {};
    const result = await checkClientFeeds({
      force: Boolean(force),
      clientId: clientId && clientId !== 'all' ? clientId : undefined
    });

    res.json({
      success: true,
      ...result
    });
  } catch (err) {
    console.error('[RSS CHECK API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Obter status e histórico de execuções do RSS Watcher
app.get('/api/rss/status', requireAuth, (req, res) => {
  try {
    const history = loadRssHistory();
    res.json({
      success: true,
      ...history
    });
  } catch (err) {
    console.error('[RSS STATUS API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 2.8. ANALYTICS UNIFICADO, MÉTRICAS DE ENGAJAMENTO & EVERGREEN (FASE 3)
// ---------------------------------------------------------------------------

// Visão geral consolidada de Analytics e KPIs
app.get('/api/analytics/overview', requireAuth, (req, res) => {
  try {
    const { clientId, periodDays } = req.query;
    const days = periodDays ? parseInt(periodDays, 10) : 30;

    const data = getConsolidatedAnalytics({
      clientId: clientId && clientId !== 'all' ? clientId : undefined,
      periodDays: days
    });

    res.json({
      success: true,
      ...data
    });
  } catch (err) {
    console.error('[ANALYTICS API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Oportunidades de reciclagem de conteúdo Evergreen
app.get('/api/analytics/evergreen', requireAuth, (req, res) => {
  try {
    const { clientId } = req.query;
    const data = getConsolidatedAnalytics({
      clientId: clientId && clientId !== 'all' ? clientId : undefined,
      periodDays: 0 // Sem corte de dias para evergreen
    });

    res.json({
      success: true,
      evergreenPosts: data.evergreenPosts || []
    });
  } catch (err) {
    console.error('[EVERGREEN API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Disparar reciclagem de post com hook alternativo no Smart Slot
app.post('/api/analytics/recycle', requireAuth, (req, res) => {
  try {
    const { packageId, hookType } = req.body || {};
    if (!packageId) {
      return res.status(400).json({ error: 'packageId é obrigatório.' });
    }

    const recyclePlan = prepareEvergreenRecycle(packageId, hookType || 'contrarian');

    // Enfileira o job na fila de background usando o próximo smart slot
    const slot = getNextAvailableSlot(recyclePlan.client || 'anaue-design');
    const job = enqueueJob({
      packageId,
      clientId: recyclePlan.client,
      targetChannels: recyclePlan.suggestedChannels,
      scheduledFor: slot.iso
    });

    res.json({
      success: true,
      message: `Conteúdo evergreen reciclado com sucesso para ${slot.formatted}!`,
      recyclePlan,
      scheduledSlot: slot,
      job
    });
  } catch (err) {
    console.error('[RECYCLE API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Exportar relatório de performance em CSV
app.get('/api/analytics/export', requireAuth, (req, res) => {
  try {
    const { clientId, periodDays } = req.query;
    const data = getConsolidatedAnalytics({
      clientId: clientId && clientId !== 'all' ? clientId : undefined,
      periodDays: periodDays ? parseInt(periodDays, 10) : 30
    });

    const headers = ['Data', 'ID do Pacote', 'Título', 'Marca', 'Alcance', 'Impressões', 'Cliques', 'Curtidas', 'Comentários', 'Compartilhamentos', 'Taxa Engajamento (%)', 'Carrossel'];
    const rows = (data.posts || []).map(p => [
      `"${p.formattedDate}"`,
      `"${p.packageId}"`,
      `"${(p.title || '').replace(/"/g, '""')}"`,
      `"${p.brandName || p.client}"`,
      p.reach,
      p.impressions,
      p.clicks,
      p.likes,
      p.comments,
      p.shares,
      `"${p.engagementRate}%"`,
      p.hasCarousel ? 'Sim' : 'Não'
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pub_rs_analytics_${Date.now()}.csv"`);
    res.send('\uFEFF' + csvContent); // BOM UTF-8 para Excel
  } catch (err) {
    console.error('[EXPORT API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 3. DISPARO DIRETO E HISTÓRICO DE PACOTES GERADOS
// ---------------------------------------------------------------------------

// Publicar pacote diretamente nos canais do cliente
app.post('/api/packages/:packageId/publish', requireAuth, rateLimiter, async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const { targetChannels } = req.body || {};
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const payloadPath = path.join(packageDir, 'payload.json');
    if (!fs.existsSync(payloadPath)) {
      return res.status(400).json({ error: 'payload.json do pacote não encontrado.' });
    }

    const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    let clientId = 'default';
    if (typeof payload.client === 'object' && payload.client) {
      clientId = payload.client.id || 'default';
    } else if (typeof payload.client === 'string' && payload.client) {
      clientId = payload.client;
    }
    const client = loadClientConfig(clientId);

    // Auto-reparo: se porventura o pacote foi salvo com copies vazias, regenera dinamicamente antes de despachar
    let copies = payload.copies;
    if (!copies || !copies.linkedin?.post || copies.linkedin.post.trim().length === 0) {
      console.warn(`[PUBLISH API] Copies ausentes ou vazias no pacote ${safePackageId}. Gerando cópias de contingência...`);
      const { generateAlgorithmicCopies } = require('./src/copywriter');
      copies = generateAlgorithmicCopies(payload.article || { title: safePackageId }, client);
      payload.copies = copies;
      try {
        fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch {}
    }

    console.log(`\n🚀 [PUBLISH API] Disparando pacote ${safePackageId} para os canais de "${client.brandName}"...`);

    const dispatchResult = await dispatchToClientChannels({
      client,
      copies,
      images: payload.images,
      article: payload.article,
      video: payload.video,
      packageId: safePackageId,
      outputDir: packageDir,
      targetChannels: Array.isArray(targetChannels) ? targetChannels : null
    });

    res.json({
      success: true,
      packageId: safePackageId,
      dispatchResult
    });
  } catch (err) {
    console.error('[PUBLISH API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Obter logs de despacho de um pacote
app.get('/api/packages/:packageId/dispatch-log', requireAuth, (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const logPath = safePathResolve(path.join(outputBase, safePackageId), 'dispatch_log.json');

    if (!fs.existsSync(logPath)) {
      return res.json({ dispatched: false, message: 'Nenhum disparo registrado para este pacote.' });
    }

    const log = JSON.parse(fs.readFileSync(logPath, 'utf8'));
    res.json({ dispatched: true, log });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 3. HISTÓRICO DE PACOTES GERADOS
// ---------------------------------------------------------------------------

// Listar pacotes salvos em output/
app.get('/api/packages', requireAuth, (req, res) => {
  const outputBase = path.join(__dirname, 'output');
  if (!fs.existsSync(outputBase)) {
    return res.json([]);
  }

  const dirs = fs.readdirSync(outputBase, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort()
    .reverse();

  const packages = dirs.map(dirName => {
    try {
      const payloadPath = path.join(outputBase, dirName, 'payload.json');
      if (fs.existsSync(payloadPath)) {
        const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
        return {
          id: dirName,
          title: payload.article?.title || dirName,
          url: payload.article?.url || '',
          client: payload.brand || payload.client,
          generatedAt: payload.generatedAt || '',
          generator: payload.copies?.meta?.generator || 'pub_rs Engine'
        };
      }
    } catch {
      // Ignora erro de leitura
    }
    return {
      id: dirName,
      title: dirName.replace(/^\d{4}-\d{2}-\d{2}_/, '').replace(/-/g, ' '),
      client: 'output'
    };
  });

  res.json(packages);
});

// Obter detalhes de um pacote salvo (com auto-upgrade transparente de carrosséis legados)
app.get('/api/packages/:packageId', requireAuth, async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const payloadPath = path.join(packageDir, 'payload.json');
    const reportPath = path.join(packageDir, 'PACOTE_REDES_SOCIAIS.md');

    let payload = null;
    let reportMd = '';

    if (fs.existsSync(payloadPath)) {
      payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    }
    if (fs.existsSync(reportPath)) {
      reportMd = fs.readFileSync(reportPath, 'utf8');
    }

    // Auto-upgrade único para pacotes legados cujo carrossel ainda não está na v2 (foto evidente + revisão completa)
    if (payload && payload.copies && (!payload.carousel?.audit?.verified || (payload.carousel?.audit?.version || 1) < 2 || !payload.carousel?.hasPhotoBg)) {
      try {
        const { loadClientConfig } = require('./src/pipeline');
        const { generateCarousel } = require('./src/carouselGenerator');
        const clientId = typeof payload.client === 'object' ? (payload.client?.id || 'anaue-design') : (payload.client || 'anaue-design');
        const client = loadClientConfig(clientId);
        const article = payload.article || { title: safePackageId, slug: safePackageId };

        console.log(`🔄 [CARROSSEL AUTO-UPGRADE] Atualizando carrossel legado do pacote ${safePackageId} com foto de fundo e revisão de conteúdo...`);
        const upgradedCarousel = await generateCarousel({
          article,
          client,
          copies: payload.copies,
          outputDir: packageDir,
          designTemplate: article.designTemplate || 'editorial-dark',
          colorTheme: article.colorTheme || 'brand'
        });

        payload.carousel = upgradedCarousel;
        const tmpPayload = `${payloadPath}.tmp.${Date.now()}`;
        fs.writeFileSync(tmpPayload, JSON.stringify(payload, null, 2), 'utf8');
        fs.renameSync(tmpPayload, payloadPath);
      } catch (upgErr) {
        console.warn(`⚠️ [CARROSSEL AUTO-UPGRADE] Aviso ao atualizar ${safePackageId}: ${upgErr.message}`);
      }
    }

    // Listar mídias disponíveis
    const imagesDir = path.join(packageDir, 'images');
    const mediaFiles = fs.existsSync(imagesDir)
      ? fs.readdirSync(imagesDir).map(file => ({
          fileName: file,
          format: file.replace(/\.(webp|jpg|mp4|mov|webm)$/, ''),
          ext: path.extname(file).replace('.', ''),
          url: `/api/media/${safePackageId}/${file}`
        }))
      : [];

    // Identificar se há vídeo anexado
    let videoInfo = payload?.video || null;
    if (!videoInfo && fs.existsSync(imagesDir)) {
      const videoFiles = ['video_post.mp4', 'video_post.mov', 'video_post.webm'];
      for (const vf of videoFiles) {
        const vp = path.join(imagesDir, vf);
        if (fs.existsSync(vp)) {
          videoInfo = {
            filename: vf,
            size: fs.statSync(vp).size,
            url: `/api/media/${safePackageId}/${vf}`
          };
          break;
        }
      }
    }

    res.json({
      packageId: safePackageId,
      payload,
      reportMd,
      mediaFiles,
      video: videoInfo
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Deletar pacote salvo do histórico
app.delete('/api/packages/:packageId', requireAuth, (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    fs.rmSync(packageDir, { recursive: true, force: true });
    res.json({ success: true, message: `Pacote ${safePackageId} removido com sucesso.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Servir arquivos de mídia, vídeos e carrossel PDF gerados com segurança
function serveMediaFile(req, res, packageId, subDir, filename) {
  try {
    const safePackageId = sanitizeIdentifier(packageId);
    const safeFilename = path.basename(filename);
    const outputBase = path.join(__dirname, 'output');
    const targetDir = subDir 
      ? path.join(outputBase, safePackageId, 'images', subDir)
      : path.join(outputBase, safePackageId, 'images');
    const filePath = safePathResolve(targetDir, safeFilename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).send('Arquivo não encontrado.');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.webp': 'image/webp',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.pdf': 'application/pdf',
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.webm': 'video/webm'
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    if (ext === '.pdf') {
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    }

    // Suporte nativo a streaming de vídeo com HTTP Range (206 Partial Content) para navegadores e APIs de redes sociais (Buffer/Instagram)
    if (ext === '.mp4' || ext === '.mov' || ext === '.webm') {
      return res.sendFile(path.resolve(filePath));
    }

    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.status(400).send('Requisição inválida.');
  }
}

app.get('/api/media/:packageId/carousel/:filename', (req, res) => {
  serveMediaFile(req, res, req.params.packageId, 'carousel', req.params.filename);
});

app.get('/api/media/:packageId/:filename', (req, res) => {
  serveMediaFile(req, res, req.params.packageId, null, req.params.filename);
});

// Anexar vídeo pronto (.mp4, .mov, .webm) ao pacote de publicação
app.post('/api/packages/:packageId/video', requireAuth, express.raw({ type: ['video/*', 'application/octet-stream'], limit: '250mb' }), async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);
    const imagesDir = path.join(packageDir, 'images');

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    if (!fs.existsSync(imagesDir)) {
      fs.mkdirSync(imagesDir, { recursive: true });
    }

    if (!req.body || !Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Nenhum dado de vídeo foi enviado no corpo da requisição.' });
    }

    const originalName = req.query.filename ? path.basename(req.query.filename) : 'video_post.mp4';
    const ext = path.extname(originalName).toLowerCase() || '.mp4';
    if (!['.mp4', '.mov', '.webm'].includes(ext)) {
      return res.status(400).json({ error: 'Formato inválido. Envie um vídeo .mp4, .mov ou .webm.' });
    }

    const videoFilename = `video_post${ext}`;
    const videoPath = path.join(imagesDir, videoFilename);
    fs.writeFileSync(videoPath, req.body);

    // Registra o vídeo anexado no payload.json do pacote
    const payloadPath = path.join(packageDir, 'payload.json');
    if (fs.existsSync(payloadPath)) {
      try {
        const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
        payload.video = {
          filename: videoFilename,
          originalName,
          size: req.body.length,
          uploadedAt: new Date().toISOString(),
          url: `/api/media/${safePackageId}/${videoFilename}`
        };
        fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch {}
    }

    const baseUrl = process.env.BASE_URL || 'https://social360.anauedesign.com.br';
    console.log(`🎬 [VÍDEO] Novo vídeo anexado ao pacote ${safePackageId}: ${videoFilename} (${(req.body.length / (1024 * 1024)).toFixed(2)} MB)`);

    res.json({
      success: true,
      message: 'Vídeo anexado com sucesso ao pacote!',
      video: {
        filename: videoFilename,
        size: req.body.length,
        url: `/api/media/${safePackageId}/${videoFilename}`,
        publicUrl: `${baseUrl}/api/media/${safePackageId}/${videoFilename}`
      }
    });
  } catch (err) {
    res.status(500).json({ error: `Erro ao processar upload de vídeo: ${err.message}` });
  }
});

// Remover vídeo anexado do pacote
app.delete('/api/packages/:packageId/video', requireAuth, (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);
    const imagesDir = path.join(packageDir, 'images');

    const videoFiles = ['video_post.mp4', 'video_post.mov', 'video_post.webm'];
    for (const vf of videoFiles) {
      const p = path.join(imagesDir, vf);
      if (fs.existsSync(p)) {
        try { fs.unlinkSync(p); } catch {}
      }
    }

    const payloadPath = path.join(packageDir, 'payload.json');
    if (fs.existsSync(payloadPath)) {
      try {
        const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
        delete payload.video;
        fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch {}
    }

    console.log(`🗑 [VÍDEO] Vídeo removido do pacote ${safePackageId}.`);
    res.json({ success: true, message: 'Vídeo removido com sucesso.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Ponte Social360 -> Video360 Studio (envia artigo/pauta para o Agente Diretor de Vídeo IA)
app.post('/api/packages/:packageId/send-to-video360', requireAuth, rateLimiter, async (req, res) => {
  try {
    const video360Url = (process.env.VIDEO360_URL || 'http://video360_studio:3002').replace(/\/+$/, '');
    const video360PublicUrl = (process.env.VIDEO360_PUBLIC_URL || 'https://video360.anauedesign.com.br').replace(/\/+$/, '');

    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);
    const payloadPath = path.join(packageDir, 'payload.json');

    if (!fs.existsSync(payloadPath)) {
      return res.status(404).json({ ok: false, error: 'Pacote não encontrado.' });
    }

    const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    const clientId = typeof payload.client === 'object' ? (payload.client?.id || 'anaue-design') : (payload.client || 'anaue-design');
    const client = loadClientConfig(clientId);
    const article = payload.article || { title: safePackageId };
    const {
      formats = ['9:16', '16:9'],
      captionStyle = 'hormozi-bold',
      instruction = '',
      autoRender = true,
      quality = 'hd720',
      autoHeal = true
    } = req.body || {};

    const headers = { 'Content-Type': 'application/json' };
    if (process.env.VIDEO360_API_KEY) headers['X-API-Key'] = process.env.VIDEO360_API_KEY;

    const publicBaseUrl = (process.env.PUBLIC_URL || process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const sourceImageUrl = `${publicBaseUrl}/api/media/${safePackageId}/bg_source_original.jpg`;
    const webhookUrl = `${publicBaseUrl}/api/packages/${safePackageId}/video360-webhook`;

    const requestBody = JSON.stringify({
      title: article.title,
      description: article.description,
      instruction,
      article,
      brandName: client.brandName || client.name,
      brandHandle: client.brandHandle || '',
      brandColors: client.visualIdentity?.preferredColors || ['#0052FF', '#0A0E17', '#00D2FF'],
      formats,
      captionStyle,
      autoRender,
      quality,
      autoHeal,
      sourceImageUrl,
      webhookUrl,
      social360PackageId: safePackageId,
      clientId: client.id
    });

    const targets = [...new Set([`${video360Url}/api/projects/direct`, `${video360PublicUrl}/api/projects/direct`])];
    let vRes = null;
    let vData = null;
    let lastErr = '';

    for (const target of targets) {
      try {
        vRes = await fetch(target, { method: 'POST', headers, body: requestBody });
        vData = await vRes.json().catch(() => null);
        if (vRes.ok) break;
        lastErr = vData?.error || `${target} retornou HTTP ${vRes.status}`;
      } catch (e) {
        lastErr = `${target}: ${e.message}`;
      }
    }

    if (!vRes || !vRes.ok || !vData?.project) {
      return res.status(vRes?.status || 502).json({ ok: false, error: lastErr || 'Falha ao conectar no Video360 Studio.' });
    }

    const projectUrl = `${video360PublicUrl}/?project=${encodeURIComponent(vData.project.id)}`;
    res.json({ ok: true, video360Project: vData.project, studioUrl: video360PublicUrl, projectUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Webhook de retorno do Video360 Studio -> anexa o MP4 renderizado ao pacote do Social360
app.post('/api/packages/:packageId/video360-webhook', async (req, res) => {
  try {
    const expectedKey = (process.env.VIDEO360_API_KEY || '').trim();
    if (expectedKey) {
      const providedKey = (req.headers['x-video360-key'] || req.headers['x-api-key'] || '').trim();
      if (providedKey !== expectedKey) {
        return res.status(401).json({ error: 'Chave de webhook Video360 inválida.' });
      }
    }

    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);
    const payloadPath = path.join(packageDir, 'payload.json');

    if (!fs.existsSync(payloadPath)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const { primaryVideoUrl, outputs = [], projectId } = req.body || {};
    if (!primaryVideoUrl || !primaryVideoUrl.startsWith('http')) {
      return res.status(400).json({ error: 'primaryVideoUrl ausente no webhook.' });
    }

    const dlRes = await fetch(primaryVideoUrl);
    if (!dlRes.ok) throw new Error(`Falha ao baixar MP4 do Video360 (HTTP ${dlRes.status})`);
    const videoBuf = Buffer.from(await dlRes.arrayBuffer());

    const imagesDir = path.join(packageDir, 'images');
    fs.mkdirSync(imagesDir, { recursive: true });
    const destPath = path.join(imagesDir, 'video_post.mp4');
    fs.writeFileSync(destPath, videoBuf);

    const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    payload.video = {
      filename: 'video_post.mp4',
      size: videoBuf.length,
      url: `/api/media/${safePackageId}/video_post.mp4`,
      source: 'video360-studio',
      video360ProjectId: projectId || null,
      multiFormatOutputs: outputs,
      attachedAt: new Date().toISOString()
    };
    fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');

    console.log(`🎬 [VIDEO360 WEBHOOK] Vídeo MP4 (${(videoBuf.length / (1024 * 1024)).toFixed(2)} MB) anexado ao pacote ${safePackageId}!`);
    res.json({ ok: true, packageId: safePackageId, video: payload.video });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Rota interna segura (rede Docker) para o Video360 listar apenas nome/handle/cores das marcas (sem credenciais)
app.get('/api/internal/brand-clients', (req, res) => {
  const host = (req.get('host') || '').toLowerCase();
  const isInternal = !req.headers['x-forwarded-host'] && (host.startsWith('pub_rs') || host.startsWith('localhost') || host.startsWith('127.0.0.1'));
  const expectedKey = (process.env.VIDEO360_API_KEY || '').trim();
  const providedKey = (req.headers['x-video360-key'] || req.headers['x-api-key'] || '').trim();
  if (!isInternal && (!expectedKey || providedKey !== expectedKey)) {
    return res.status(401).json({ ok: false, error: 'Acesso restrito à rede interna.' });
  }

  const clientsDir = path.join(__dirname, 'config', 'clients');
  if (!fs.existsSync(clientsDir)) return res.json({ ok: true, clients: [] });
  const files = fs.readdirSync(clientsDir).filter(f => f.endsWith('.json'));
  const clients = files.map(file => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(clientsDir, file), 'utf8'));
      const id = file.replace('.json', '');
      return {
        id,
        name: raw.name || raw.brandName || id,
        handle: raw.instagramHandle || raw.handle || (raw.social?.instagram ? `@${String(raw.social.instagram).replace(/^@/, '')}` : ''),
        colors: [
          raw.visualIdentity?.primaryColor || raw.primaryColor || '#0052FF',
          raw.visualIdentity?.secondaryColor || '#0A0E17',
          raw.visualIdentity?.accentColor || raw.accentColor || '#00D2FF'
        ]
      };
    } catch { return null; }
  }).filter(Boolean);
  res.json({ ok: true, clients });
});

// Webhook genérico do Video360 Studio -> anexa a um pacote existente OU cria um novo pacote de vídeo pronto no Social360
app.post('/api/video360/webhook', async (req, res) => {
  try {
    const expectedKey = (process.env.VIDEO360_API_KEY || '').trim();
    if (expectedKey) {
      const providedKey = (req.headers['x-video360-key'] || req.headers['x-api-key'] || '').trim();
      if (providedKey !== expectedKey) {
        return res.status(401).json({ ok: false, error: 'Chave de webhook Video360 inválida.' });
      }
    }

    const {
      projectId,
      social360PackageId,
      clientId: incomingClientId,
      title = 'Vídeo Video360 Studio',
      primaryVideoUrl,
      internalVideoUrl,
      internalThumbUrl,
      outputs = [],
      blueprint = null
    } = req.body || {};

    const dlCandidates = [internalVideoUrl, primaryVideoUrl].filter(u => u && String(u).startsWith('http'));
    if (dlCandidates.length === 0) {
      return res.status(400).json({ ok: false, error: 'URL do vídeo MP4 ausente no webhook.' });
    }

    let videoBuf = null;
    let lastErr = '';
    for (const u of dlCandidates) {
      try {
        const r = await fetch(u);
        if (r.ok) {
          videoBuf = Buffer.from(await r.arrayBuffer());
          break;
        }
        lastErr = `HTTP ${r.status} em ${u}`;
      } catch (e) {
        lastErr = e.message;
      }
    }
    if (!videoBuf || videoBuf.length < 1000) {
      throw new Error(`Falha ao baixar MP4 do Video360 (${lastErr})`);
    }

    const outputBase = path.join(__dirname, 'output');
    fs.mkdirSync(outputBase, { recursive: true });

    // 1. Se veio vinculado a um pacote existente do Social360, anexa direto nele
    if (social360PackageId) {
      const safePkg = sanitizeIdentifier(social360PackageId);
      const pkgDir = safePathResolve(outputBase, safePkg);
      const payloadPath = path.join(pkgDir, 'payload.json');
      if (fs.existsSync(payloadPath)) {
        const imagesDir = path.join(pkgDir, 'images');
        fs.mkdirSync(imagesDir, { recursive: true });
        fs.writeFileSync(path.join(imagesDir, 'video_post.mp4'), videoBuf);
        const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
        payload.video = {
          filename: 'video_post.mp4',
          size: videoBuf.length,
          url: `/api/media/${safePkg}/video_post.mp4`,
          source: 'video360-studio',
          video360ProjectId: projectId || null,
          multiFormatOutputs: outputs,
          attachedAt: new Date().toISOString()
        };
        fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');
        console.log(`🎬 [VIDEO360 WEBHOOK] Vídeo anexado ao pacote existente ${safePkg}!`);
        return res.json({ ok: true, packageId: safePkg, attached: true, message: `Vídeo anexado ao pacote ${safePkg} no Social360!` });
      }
    }

    // 2. Caso contrário, cria um novo pacote completo de vídeo no Histórico/Publicador do Social360
    const clientsDir = path.join(__dirname, 'config', 'clients');
    let resolvedClientId = incomingClientId || '';
    let resolvedClientName = blueprint?.brand?.name || 'Anauê Design';
    if (!resolvedClientId && fs.existsSync(clientsDir)) {
      const files = fs.readdirSync(clientsDir).filter(f => f.endsWith('.json'));
      const brandLower = String(resolvedClientName).toLowerCase();
      for (const f of files) {
        try {
          const c = JSON.parse(fs.readFileSync(path.join(clientsDir, f), 'utf8'));
          const cid = f.replace('.json', '');
          if (String(c.name || '').toLowerCase() === brandLower || cid.toLowerCase() === brandLower) {
            resolvedClientId = cid;
            resolvedClientName = c.name || resolvedClientName;
            break;
          }
        } catch {}
      }
      if (!resolvedClientId && files.length > 0) {
        resolvedClientId = files[0].replace('.json', '');
      }
    }

    const slug = String(title || 'video').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'video';
    const newPackageId = `v360_${Date.now()}_${slug}`;
    const pkgDir = path.join(outputBase, newPackageId);
    const imagesDir = path.join(pkgDir, 'images');
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(path.join(imagesDir, 'video_post.mp4'), videoBuf);

    // Baixa thumbnail como cover.jpg se disponível
    let coverRelUrl = null;
    const thumbCandidates = [internalThumbUrl, outputs?.[0]?.absoluteThumbUrl].filter(u => u && String(u).startsWith('http'));
    for (const tu of thumbCandidates) {
      try {
        const tr = await fetch(tu);
        if (tr.ok) {
          const tb = Buffer.from(await tr.arrayBuffer());
          if (tb.length > 500) {
            fs.writeFileSync(path.join(imagesDir, 'cover.jpg'), tb);
            coverRelUrl = `/api/media/${newPackageId}/cover.jpg`;
            break;
          }
        }
      } catch {}
    }

    const narrationCaption = Array.isArray(blueprint?.scenes)
      ? blueprint.scenes.map(s => s.narration).filter(Boolean).join('\n\n')
      : title;
    const handle = blueprint?.brand?.handle || '';
    const fullCaption = `${title}\n\n${narrationCaption}${handle ? `\n\nSiga ${handle}` : ''}`;

    const newPayload = {
      id: newPackageId,
      clientId: resolvedClientId || 'anaue-design',
      clientName: resolvedClientName,
      createdAt: new Date().toISOString(),
      source: 'video360-studio',
      article: {
        title,
        description: narrationCaption.slice(0, 260),
        content: fullCaption
      },
      instagram: { caption: fullCaption, hashtags: ['#video', '#marketingdigital', '#ia'] },
      linkedin: { text: fullCaption },
      x: { thread: [title, narrationCaption.slice(0, 250)] },
      threads: { text: fullCaption.slice(0, 480) },
      coverImage: coverRelUrl,
      video: {
        filename: 'video_post.mp4',
        size: videoBuf.length,
        url: `/api/media/${newPackageId}/video_post.mp4`,
        source: 'video360-studio',
        video360ProjectId: projectId || null,
        multiFormatOutputs: outputs,
        attachedAt: new Date().toISOString()
      }
    };

    fs.writeFileSync(path.join(pkgDir, 'payload.json'), JSON.stringify(newPayload, null, 2), 'utf8');
    console.log(`🎬 [VIDEO360 WEBHOOK] Novo pacote ${newPackageId} criado no Social360 (${(videoBuf.length / (1024 * 1024)).toFixed(2)} MB)!`);
    res.status(201).json({
      ok: true,
      packageId: newPackageId,
      created: true,
      message: `🚀 Vídeo salvo como novo pacote "${title}" no Histórico do Social360!`
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Gerar vídeo com locução IA e legendas dinâmicas para o pacote (Opção C)
app.post('/api/packages/:packageId/generate-video', requireAuth, rateLimiter, async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const { voice, speed } = req.body || {};
    const { generateAiVideoForPackage } = require('./src/videoGen');

    const payloadPath = path.join(packageDir, 'payload.json');
    let clientConfig = {};
    if (fs.existsSync(payloadPath)) {
      try {
        const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
        const clientId = payload.client || 'anaue-design';
        clientConfig = loadClientConfig(clientId);
      } catch {}
    }

    console.log(`\n🎬 [VIDEOGEN IA] Solicitando geração de vídeo para pacote ${safePackageId}...`);
    const result = await generateAiVideoForPackage(packageDir, safePackageId, {
      voice,
      speed,
      client: clientConfig
    });

    res.json(result);
  } catch (err) {
    console.error(`[VIDEOGEN ERRO] Falha ao gerar vídeo IA para ${req.params.packageId}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// Regenerar imagem conceitual de background com IA para o pacote (Estúdio de Mídias)
app.post('/api/packages/:packageId/regenerate-image', requireAuth, rateLimiter, async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const payloadPath = path.join(packageDir, 'payload.json');
    let payload = {};
    if (fs.existsSync(payloadPath)) {
      payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    }

    const { loadClientConfig } = require('./src/pipeline');
    const { processSocialImages } = require('./src/imageProcessor');
    const { generateCarousel } = require('./src/carouselGenerator');

    const clientId = payload.client || 'anaue-design';
    const client = loadClientConfig(clientId);
    const article = payload.article || { title: 'Artigo', slug: safePackageId };
    const imageProvider = (req.body?.imageProvider || req.body?.imageEngine || 'pollinations').toLowerCase();
    const visualStyle = req.body?.visualStyle || article.visualStyle;

    // Deriva a cena visual específica conforme o critério do título em questão
    const { deriveVisualSceneFromTitle } = require('./src/imageGen');
    const visualPromptHint = await deriveVisualSceneFromTitle({
      title: article.title,
      description: article.description,
      client,
      visualStyle,
      promptHint: req.body?.promptHint
    });

    console.log(`\n🎨 [ESTÚDIO DE MÍDIAS] Regenerando background com motor "${imageProvider}" conforme critério do título: "${article.title}"...`);
    const images = await processSocialImages(null, packageDir, {
      client,
      title: article.title,
      article,
      aiImage: true,
      forceSaveCleanBg: true,
      imageProvider,
      visualStyle,
      designTemplate: req.body?.designTemplate || article.designTemplate || 'editorial-dark',
      colorTheme: req.body?.colorTheme || article.colorTheme || 'brand',
      visualPromptHint,
      seed: Math.floor(Math.random() * 9999999)
    });

    article.visualPromptHint = visualPromptHint;
    payload.article.visualPromptHint = visualPromptHint;

    let carousel = null;
    if (payload.copies) {
      try {
        carousel = await generateCarousel({
          article,
          client,
          copies: payload.copies,
          outputDir: packageDir
        });
      } catch (err) {
        console.warn(`[Aviso Carrossel] Falha ao atualizar carrossel: ${err.message}`);
      }
    }

    payload.images = images;
    if (carousel) payload.carousel = carousel;
    fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2));

    res.json({
      success: true,
      images,
      carousel,
      message: 'Imagem de background regenerada com sucesso!'
    });
  } catch (err) {
    console.error(`[IMAGEM ERRO] Falha ao regenerar imagem para ${req.params.packageId}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// Listar templates visuais disponíveis no Motor de Design
app.get('/api/design-templates', requireAuth, (req, res) => {
  res.json({
    ok: true,
    templates: DESIGN_TEMPLATES,
    colorThemes: [
      { id: 'brand', name: 'Cores da Marca' },
      { id: 'dark', name: 'Dark Premium' },
      { id: 'light', name: 'Editorial Light' },
      { id: 'vibrant', name: 'Alto Contraste' }
    ]
  });
});

// Trocar Template de Design e Paleta de Cores instantaneamente (< 1s, custo zero de IA)
app.post('/api/packages/:packageId/restyle', requireAuth, rateLimiter, async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    const payloadPath = path.join(packageDir, 'payload.json');
    if (!fs.existsSync(payloadPath)) {
      return res.status(400).json({ error: 'payload.json do pacote não encontrado.' });
    }

    const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    const { loadClientConfig } = require('./src/pipeline');
    const { processSocialImages } = require('./src/imageProcessor');
    const { generateCarousel } = require('./src/carouselGenerator');

    const clientId = typeof payload.client === 'object' ? (payload.client?.id || 'anaue-design') : (payload.client || 'anaue-design');
    const client = loadClientConfig(clientId);
    const article = payload.article || { title: 'Artigo em Destaque', slug: safePackageId };

    const requestedTemplate = (req.body?.designTemplate || 'editorial-dark').trim().toLowerCase();
    const colorTheme = (req.body?.colorTheme || article.colorTheme || 'brand').trim().toLowerCase();
    const resolvedTemplate = resolveDesignTemplateId(requestedTemplate, article.archetype);
    const customTitle = (req.body?.customTitle || '').trim();
    const includeCarousel = req.body?.includeCarousel !== false;

    const imagesDir = path.join(packageDir, 'images');
    const bgCandidates = [
      path.join(imagesDir, 'bg_source_original.jpg'),
      path.join(imagesDir, 'custom_cover_original.jpg'),
      path.join(imagesDir, 'ai_cover_original.jpg'),
      path.join(imagesDir, 'custom_bg_upload.jpg'),
      path.join(imagesDir, 'linkedin_twitter_facebook_16x9.jpg')
    ];
    const sourceBgPath = bgCandidates.find(p => fs.existsSync(p)) || null;

    if (customTitle) {
      article.title = customTitle;
    }
    article.designTemplate = resolvedTemplate;
    article.colorTheme = colorTheme;

    console.log(`\n🎨 [DESIGN STUDIO] Re-estilizando pacote ${safePackageId} -> Template: "${resolvedTemplate}" | Paleta: "${colorTheme}"`);

    const images = await processSocialImages(sourceBgPath, packageDir, {
      client,
      title: article.title,
      article,
      archetype: article.archetype,
      dataAnchor: article.dataAnchor,
      designTemplate: resolvedTemplate,
      colorTheme,
      aiImage: false
    });

    let carousel = payload.carousel || null;
    if (includeCarousel && payload.copies) {
      try {
        carousel = await generateCarousel({
          article,
          client,
          copies: payload.copies,
          outputDir: packageDir,
          designTemplate: resolvedTemplate,
          colorTheme
        });
      } catch (err) {
        console.warn(`[Aviso Carrossel Restyle] ${err.message}`);
      }
    }

    payload.article = article;
    payload.images = images;
    if (carousel) payload.carousel = carousel;
    fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');

    res.json({
      success: true,
      designTemplate: resolvedTemplate,
      colorTheme,
      images,
      carousel,
      timestamp: Date.now(),
      message: `Design atualizado instantaneamente para "${resolvedTemplate}" (${colorTheme})!`
    });
  } catch (err) {
    console.error(`[RESTYLE ERRO] Falha ao trocar design de ${req.params.packageId}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// Upload manual de nova imagem de background para o pacote (Estúdio de Mídias)
app.post('/api/packages/:packageId/upload-image', requireAuth, express.raw({ type: ['image/*', 'application/octet-stream'], limit: '30mb' }), async (req, res) => {
  try {
    const safePackageId = sanitizeIdentifier(req.params.packageId);
    const outputBase = path.join(__dirname, 'output');
    const packageDir = safePathResolve(outputBase, safePackageId);

    if (!fs.existsSync(packageDir)) {
      return res.status(404).json({ error: 'Pacote não encontrado.' });
    }

    if (!req.body || req.body.length === 0) {
      return res.status(400).json({ error: 'Nenhum dado de imagem recebido no upload.' });
    }

    const imagesDir = path.join(packageDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

    const customImgPath = path.join(imagesDir, 'custom_cover_original.jpg');
    fs.writeFileSync(customImgPath, req.body);

    const payloadPath = path.join(packageDir, 'payload.json');
    let payload = {};
    if (fs.existsSync(payloadPath)) {
      payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
    }

    const { loadClientConfig } = require('./src/pipeline');
    const { processSocialImages } = require('./src/imageProcessor');
    const { generateCarousel } = require('./src/carouselGenerator');

    const clientId = payload.client || 'anaue-design';
    const client = loadClientConfig(clientId);
    const article = payload.article || { title: 'Artigo', slug: safePackageId };

    console.log(`\n📤 [ESTÚDIO DE MÍDIAS] Nova imagem de background recebida via upload (${(req.body.length / 1024).toFixed(1)} KB)...`);
    const images = await processSocialImages(customImgPath, packageDir, {
      client,
      title: article.title,
      article,
      forceSaveCleanBg: true,
      designTemplate: article.designTemplate || 'editorial-dark',
      colorTheme: article.colorTheme || 'brand'
    });

    let carousel = null;
    if (payload.copies) {
      try {
        carousel = await generateCarousel({
          article,
          client,
          copies: payload.copies,
          outputDir: packageDir,
          designTemplate: article.designTemplate || 'editorial-dark',
          colorTheme: article.colorTheme || 'brand',
          backgroundImage: customImgPath
        });
      } catch (err) {
        console.warn(`[Aviso Carrossel] Falha ao atualizar carrossel: ${err.message}`);
      }
    }

    payload.images = images;
    if (carousel) payload.carousel = carousel;
    fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2));

    res.json({
      success: true,
      images,
      carousel,
      message: 'Nova imagem de background aplicada com sucesso às peças!'
    });
  } catch (err) {
    console.error(`[UPLOAD IMAGEM ERRO] Falha no upload para ${req.params.packageId}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 4. EXECUÇÃO DO PIPELINE & IDEAÇÃO DE PAUTAS
// ---------------------------------------------------------------------------

// Sugerir ideias de pautas com base nos interesses/pilares do cliente (AI Brainstorming)
app.post('/api/topics/suggest', requireAuth, rateLimiter, async (req, res) => {
  try {
    const { clientId, count, provider, model } = req.body || {};
    const safeClientId = clientId ? sanitizeIdentifier(clientId) : 'anaue-design';
    const client = loadClientConfig(safeClientId);

    console.log(`\n💡 [AI BRAINSTORMING] Gerando sugestões de pautas para "${client.name || client.brandName}"...`);
    const result = await suggestTopicIdeas(client, {
      count: parseInt(count, 10) || 4,
      provider,
      model
    });

    res.json({
      success: true,
      clientId: client.id,
      ...result
    });
  } catch (err) {
    console.error('[TOPIC SUGGEST ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Execução padrão via POST JSON
app.post('/api/generate', requireAuth, rateLimiter, async (req, res) => {
  try {
    // Validação de cota do plano SaaS
    const quotaCheck = checkUserQuota(req.user.id);
    if (!quotaCheck.allowed) {
      return res.status(403).json({ error: quotaCheck.error, code: 'QUOTA_EXCEEDED' });
    }

    const {
      mode = 'url',
      url,
      topic,
      archetype,
      visualStyle,
      clientId,
      provider,
      model,
      aiImage,
      imageProvider,
      editorialAngle,
      editorialDepth,
      dataAnchor,
      targetAudienceOverride,
      conversionGoal
    } = req.body;
    const isTopicMode = mode === 'topic' || (Boolean(topic) && !url);

    if (!isTopicMode && !url) {
      return res.status(400).json({ error: 'A URL do artigo é obrigatória para o modo por URL.' });
    }
    if (isTopicMode && (!topic || !topic.trim())) {
      return res.status(400).json({ error: 'O tema/tópico é obrigatório para o modo por interesses.' });
    }

    const result = await runPipeline({
      mode: isTopicMode ? 'topic' : 'url',
      url,
      topic,
      archetype,
      visualStyle,
      designTemplate: designTemplate || 'auto',
      colorTheme: colorTheme || 'brand',
      clientId: clientId || 'anaue-design',
      provider,
      model,
      aiImage: Boolean(aiImage),
      imageProvider,
      editorialAngle,
      editorialDepth,
      dataAnchor,
      targetAudienceOverride,
      conversionGoal
    });

    // Incrementa o uso mensal do plano do usuário
    incrementUserUsage(req.user.id);

    res.json({
      success: true,
      packageId: result.packageId,
      article: result.article,
      client: result.client,
      copies: result.copies,
      images: result.images,
      carousel: result.carousel,
      webhookResult: result.dispatchResult.webhookResult
    });
  } catch (err) {
    console.error('[API ERRO]:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Execução em tempo real com streaming SSE (Server-Sent Events)
app.get('/api/generate/stream', requireAuth, rateLimiter, async (req, res) => {
  // Validação de cota do plano SaaS
  const quotaCheck = checkUserQuota(req.user.id);
  if (!quotaCheck.allowed) {
    return res.status(403).json({ error: quotaCheck.error, code: 'QUOTA_EXCEEDED' });
  }

  const {
    mode = 'url',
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
    dataAnchor,
    targetAudienceOverride,
    conversionGoal
  } = req.query;
  const isTopicMode = mode === 'topic' || (Boolean(topic) && !url);

  if (!isTopicMode && !url) {
    return res.status(400).json({ error: 'A URL do artigo é obrigatória para o modo por URL.' });
  }
  if (isTopicMode && (!topic || !topic.trim())) {
    return res.status(400).json({ error: 'O tema/tópico é obrigatório para o modo por interesses.' });
  }

  // Configuração SSE com proteção contra desconexão prematura
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });

  let clientDisconnected = false;
  req.on('close', () => {
    clientDisconnected = true;
  });

  const sendEvent = (event, data) => {
    if (clientDisconnected || res.writableEnded) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {}
  };

  try {
    sendEvent('progress', {
      step: 0,
      status: 'started',
      message: isTopicMode ? 'Iniciando criação especializada a partir de interesses...' : 'Iniciando automação por URL...'
    });

    const result = await runPipeline({
      mode: isTopicMode ? 'topic' : 'url',
      url,
      topic,
      archetype,
      visualStyle,
      designTemplate: designTemplate || 'auto',
      colorTheme: colorTheme || 'brand',
      clientId: clientId || 'anaue-design',
      provider,
      model,
      aiImage: aiImage === 'true' || aiImage === true,
      imageProvider: imageProvider || 'pollinations',
      editorialAngle,
      editorialDepth,
      dataAnchor,
      targetAudienceOverride,
      conversionGoal,
      onProgress: (progress) => {
        sendEvent('progress', progress);
      }
    });

    // Incrementa cota do plano do usuário ao finalizar com sucesso
    incrementUserUsage(req.user.id);

    sendEvent('done', {
      success: true,
      packageId: result.packageId,
      article: result.article,
      client: result.client,
      copies: result.copies,
      images: result.images,
      carousel: result.carousel,
      webhookResult: result.dispatchResult?.webhookResult
    });
  } catch (err) {
    sendEvent('error', { error: err.message });
  } finally {
    res.end();
  }
});

// Inicialização do Servidor
app.listen(PORT, () => {
  console.log(`
======================================================
  🌐 Social360 Studio — Plataforma Omnichannel Ativa!
======================================================
  Produção: ${BASE_URL}
  Local:    http://localhost:${PORT}
  API:      http://localhost:${PORT}/api/status
======================================================
`);

  // Inicia o worker de publicação e agendamento em background
  startBackgroundWorker(25000);

  // Inicia o Ingestor Autônomo de RSS / Sitemaps dos Clientes (Zero-Click)
  const rssInterval = parseInt(process.env.RSS_INTERVAL_MINUTES, 10) || 30;
  startRssWatcher(rssInterval);
});
