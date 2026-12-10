import type { Messages } from './en';

export const ptBR: Messages = {
  app: {
    starting: 'Iniciando o Lemon Pairing…',
    minimize: 'Minimizar',
    hideToTray: 'Ocultar na bandeja',
    navHome: 'Início',
    navSettings: 'Ajustes',
  },
  toast: {
    connected: 'Conectado ao Lemon!',
    disconnected: 'Chat desconectado',
    refreshed: 'Conexão atualizada',
    reportCopied: 'Relatório copiado',
    profileSaved: 'Nome atualizado',
    updateReady: (version: string) => `Versão ${version} disponível`,
    upToDate: 'Você está na versão mais recente',
    updateCheckFailed: 'Não foi possível buscar atualizações',
    updateFailed: 'Falha ao atualizar',
  },
  onboarding: {
    stepOf: (step: number, total: number) =>
      `Passo ${String(step)} de ${String(total)}`,
    welcomeLead: 'Bem-vindo ao',
    welcomeBody:
      'Conecte seu Studio ao Lemon. Ele joga seus jogos de Roblox e conta o que encontrou.',
    nameLabel: 'Como o Lemon deve te chamar?',
    namePlaceholder: 'ex.: Petri ou Ana',
    continueBtn: 'Continuar',
    howTitle: 'Como conectar um chat',
    howSubtitle:
      'Sempre que quiser usar o Lemon em um chat do Discord ou Telegram:',
    step1Prefix: 'Envie',
    step1Suffix: 'para o Lemon no chat do seu jogo no Discord ou Telegram.',
    step2:
      'Clique no link que o Lemon responder ou cole o código de 8 letras aqui no app.',
    step3:
      'Abra o Roblox Studio. Você pode fechar esta janela quando quiser — o Lemon continua pronto na bandeja.',
    pairFirstBtn: 'Conectar meu primeiro chat',
    skipToHome: 'Fazer isso depois',
    back: 'Voltar',
    errors: {
      emptyName: 'Digite um nome curto primeiro.',
      tooLong: 'O nome pode ter no máximo 24 caracteres.',
      invalidChars: 'Use apenas letras, números, espaços, hífen ou ponto.',
    },
  },
  home: {
    hero: {
      notConnectedBadge: 'Não conectado',
      notConnectedTitle: 'Sem chats',
      notConnectedBody:
        'Conecte um chat do Discord ou Telegram para o Lemon testar seu jogo.',
      pausedBadge: 'Pausado',
      pausedTitle: 'Pausado',
      pausedBody:
        'Retome um chat abaixo quando quiser trazer o Lemon de volta.',
      readyBadge: (count: number) =>
        count === 1
          ? 'Pronto · 1 chat ativo'
          : `Pronto · ${String(count)} chats ativos`,
      readyTitle: 'Pronto',
      readyBody:
        'O Roblox Studio está aberto e o Lemon já pode jogar e testar.',
      waitingStudioBadge: 'Aguardando o Studio',
      waitingStudioTitle: 'Abra o Studio',
      waitingStudioBody:
        'Abra um jogo no Roblox Studio. O Lemon Pairing conecta sozinho.',
      connectingBadge: 'Conectando',
      connectingTitle: 'Conectando',
      connectingBody: 'Studio aberto. Reconectando seus chats pareados agora.',
    },
    studioLabel: 'Studio',
    stats: {
      chats: 'Chats',
      live: 'Ativos',
      lastUse: 'Último uso',
    },
    weekRuler: 'Último uso nos últimos 7 dias',
    pairCtaTitle: 'Conectar um chat',
    pairCtaHint: 'Envie /pair no Discord ou Telegram para gerar um código',
    howToStart: 'Como começar',
    connectedChats: 'Chats conectados',
    chatPrefix: 'Chat',
    status: {
      connected: 'Conectado',
      connecting: 'Conectando…',
      reconnecting: 'Reconectando…',
      paused: 'Pausado',
      error: 'Erro de conexão',
    },
    activity: {
      justNow: 'Usado agora mesmo',
      minutesAgo: (n: number) => `Usado há ${String(n)} min`,
      hoursAgo: (n: number) => `Usado há ${String(n)} h`,
      daysAgo: (n: number) =>
        n === 1 ? 'Usado há 1 dia' : `Usado há ${String(n)} dias`,
      weeksAgo: (n: number) => `Usado há ${String(n)} sem`,
      neverUsed: 'Ainda não usado',
      stalePrefix: 'Inativo',
    },
    actions: {
      pause: 'Pausar',
      resume: 'Retomar',
      remove: 'Remover',
      cancel: 'Cancelar',
      pauseTooltip: 'Pausar este chat',
      resumeTooltip: 'Retomar este chat',
      disconnectTooltip: 'Desconectar este chat',
    },
    empty: {
      step1Prefix: 'Envie',
      step1Suffix: 'para o Lemon no Discord ou Telegram.',
      step2:
        'Clique no link que o Lemon enviar ou toque no botão abaixo para colar o código de 8 letras.',
      step3Prefix: 'Abra o',
      step3Highlight: 'Roblox Studio',
      step3Suffix:
        '— feche esta janela quando quiser e o Lemon continua quieto na bandeja.',
      cta: 'Conectar com código',
    },
  },
  pair: {
    title: 'Conectar um chat',
    back: 'Voltar',
    stepsTitle: 'Gere um código em 10 segundos',
    step1Prefix: 'No chat do seu jogo no Discord ou Telegram, envie',
    step1Suffix: 'para o Lemon.',
    step2: 'Copie o código de 8 letras que o Lemon responder e cole abaixo.',
    codeLabel: 'Código de pareamento',
    submit: 'Conectar ao Lemon',
    submitting: 'Conectando…',
    pairingAs: (label: string) => `Conectando este PC como ${label}`,
    errors: {
      expired:
        'Esse código expirou ou já foi usado. Envie /pair para o Lemon para gerar um novo.',
      rateLimited: 'Muitas tentativas — aguarde um minuto e tente novamente.',
      network:
        'Não foi possível alcançar o Lemon agora. Verifique sua internet e tente de novo.',
    },
  },
  settings: {
    title: 'Ajustes',
    sectionProfile: 'Seu computador',
    profileNameLabel: 'Seu nome',
    profileSave: 'Salvar',
    profileSaving: 'Salvando…',
    machineLabelCaption: (label: string) =>
      `Identificado para o Lemon como ${label}`,
    sectionGeneral: 'Geral',
    languageLabel: 'Idioma',
    languageHint: 'Segue o idioma do sistema por padrão',
    languageAuto: 'Sistema',
    languageEn: 'English',
    languagePt: 'Português',
    soundsTitle: 'Sons da interface',
    soundsHint: 'Toques suaves ao interagir com o app',
    startAtLogin: 'Abrir ao iniciar o PC',
    startAtLoginHint: 'Fica pronto na bandeja assim que você liga o computador',
    appUpdates: 'Atualizações',
    versionPrefix: (v: string) => `Versão ${v}`,
    upToDate: 'Atualizado',
    updateReady: (v: string) => `v${v} pronta`,
    check: 'Verificar',
    checking: 'Verificando…',
    install: 'Instalar',
    updating: 'Atualizando…',
    sectionStudio: 'Studio e conexão',
    refreshTitle: 'Atualizar conexão',
    refreshHint: 'Reconectar o Roblox Studio e os chats ativos',
    refreshBtn: 'Atualizar',
    refreshingBtn: 'Atualizando…',
    restartTitle: 'Reiniciar app',
    restartHint: 'Fechar e abrir o Lemon Pairing do zero',
    restartBtn: 'Reiniciar',
    capabilitiesTitle: 'O que o Lemon pode fazer',
    capabilitiesActive: (count: number, total: number) =>
      `${String(count)} de ${String(total)} ações de teste prontas agora`,
    capabilitiesDefault: (total: number) =>
      `${String(total)} ações de teste permitidas · Publicação bloqueada`,
    capabilitiesSafety:
      'Publicar jogos, enviar assets e apagar objetos são sempre bloqueados.',
    capabilitiesReadyTip: 'Pronto no Studio',
    capabilitiesIdleTip: 'Disponível quando o Studio estiver aberto',
    capabilities: {
      screen_capture: ['Tirar prints da tela', 'Ver o que aparece no Studio'],
      start_stop_play: [
        'Iniciar e parar teste',
        'Rodar sessões locais de playtest',
      ],
      character_navigation: ['Mover personagem', 'Andar pelo mapa para testar'],
      get_studio_state: [
        'Ver estado do Studio',
        'Saber se está editando ou testando',
      ],
      get_console_output: [
        'Ler saída do console',
        'Encontrar erros e mensagens',
      ],
      inspect_instance: [
        'Inspecionar objetos',
        'Ver partes e propriedades da cena',
      ],
      script_read: ['Ler scripts', 'Analisar o código Luau do jogo'],
      execute_luau: [
        'Rodar trechos de teste',
        'Verificar o estado do jogo no teste',
      ],
      list_roblox_studios: [
        'Detectar Studios abertos',
        'Escolher a janela ativa do Studio',
      ],
    },
    advancedTitle: 'Diagnóstico e avançado',
    advancedHint: 'Logs, uso de memória e caminhos avançados',
    memory: 'Memória',
    cpu: 'CPU',
    uptime: 'Ativo há',
    bridgeTitle: 'Ponte do Roblox Studio',
    autoDetected: 'detectada automaticamente',
    custom: 'personalizada',
    relayUrlLabel: 'Endereço do servidor relay',
    customStudioLabel: 'Comando personalizado do Studio (opcional)',
    customStudioPlaceholder: 'Deixe vazio para detecção automática',
    saved: 'Salvo.',
    recentActivity: 'Atividade recente',
    copyReport: 'Copiar relatório',
    copied: 'Copiado',
    noEvents: 'Nenhum evento recente ainda.',
  },
};
