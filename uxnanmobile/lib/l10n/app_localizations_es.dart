// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Spanish Castilian (`es`).
class AppLocalizationsEs extends AppLocalizations {
  AppLocalizationsEs([String locale = 'es']) : super(locale);

  @override
  String get appTitle => 'Uxnan';

  @override
  String get homeEmptyTitle => 'Sin sesiones activas';

  @override
  String get homeEmptyBody =>
      'Vincula tu teléfono con una PC que ejecute el bridge de Uxnan para comenzar.';

  @override
  String get actionPairDevice => 'Vincular un dispositivo';

  @override
  String get connectionConnected => 'Conectado';

  @override
  String get connectionConnecting => 'Conectando…';

  @override
  String get connectionDisconnected => 'Desconectado';

  @override
  String get connectionReconnecting => 'Reconectando…';

  @override
  String get connectionRelay => 'Relay';

  @override
  String get transportLan => 'LAN';

  @override
  String get transportTailscale => 'Tailscale';

  @override
  String get transportDetecting => 'Detectando…';

  @override
  String get onboardingSkip => 'Omitir';

  @override
  String get onboardingNext => 'Siguiente';

  @override
  String get onboardingBack => 'Atrás';

  @override
  String get onboardingGetStarted => 'Comenzar';

  @override
  String get onboardingWelcomeTitle => 'Controla tus agentes desde donde sea';

  @override
  String get onboardingWelcomeBody =>
      'Inicia, dirige y revisa desde tu teléfono los agentes de IA de tu PC. Solo necesita el bridge en tu PC, y funciona junto a Uxnan Desktop cuando lo usas.';

  @override
  String get onboardingFeaturesTitle => 'Hecho para tu forma de trabajar';

  @override
  String get featureMultiAgentTitle => 'Multi-agente';

  @override
  String get featureMultiAgentBody =>
      'Funciona con Claude Code, Codex, OpenCode, Antigravity, Pi, Grok y Zero. Sin lock-in.';

  @override
  String get featureE2eeTitle => 'Cifrado de extremo a extremo';

  @override
  String get featureE2eeBody =>
      'Los mensajes se cifran en tus dispositivos. El relay solo ve sobres opacos.';

  @override
  String get featureLocalFirstTitle => 'Local-first';

  @override
  String get featureLocalFirstBody =>
      'Tu código y conversaciones se quedan en tu máquina, nunca en un servidor de terceros.';

  @override
  String get featurePickUpTitle => 'Retoma donde lo dejaste';

  @override
  String get featurePickUpBody =>
      'Continúa una sesión que empezaste en una terminal de tu PC, o cualquiera que tus agentes tuvieron en una carpeta, con su historial.';

  @override
  String get onboardingInstallTitle => 'Instala el bridge en tu PC';

  @override
  String get onboardingInstallBody =>
      'En la computadora donde viven tus agentes, instala el bridge una vez y luego inícialo:';

  @override
  String get onboardingInstallStepInstall => '1. Instala (una vez)';

  @override
  String get onboardingInstallStepStart => '2. Inicia el bridge';

  @override
  String get onboardingInstallRootNote =>
      'La carpeta donde inicies el bridge será su raíz. Desde tu teléfono verás todas las carpetas y repos que estén dentro de ella — así inicias el bridge una sola vez, no por cada proyecto.';

  @override
  String get onboardingInstallHint =>
      'Deja la terminal abierta — ahí se muestra el QR de vinculación.';

  @override
  String get onboardingPairTitle => 'Vincula tu teléfono';

  @override
  String get onboardingPairBody =>
      'Escanea el código QR del bridge para establecer una sesión segura.';

  @override
  String get actionScanQr => 'Escanear código QR';

  @override
  String get commandCopied => 'Comando copiado al portapapeles';

  @override
  String get actionCopy => 'Copiar';

  @override
  String get qrScannerTitle => 'Escanear QR de vinculación';

  @override
  String get qrPermissionTitle => 'Se necesita acceso a la cámara';

  @override
  String get qrPermissionBody =>
      'Uxnan usa la cámara solo para escanear el código QR de vinculación del bridge.';

  @override
  String get actionAllowCamera => 'Permitir cámara';

  @override
  String get actionOpenSettings => 'Abrir ajustes';

  @override
  String get qrHint =>
      'Apunta la cámara al código QR en la terminal de tu bridge.';

  @override
  String get qrErrorExpired =>
      'Este código QR expiró. Genera uno nuevo en tu PC.';

  @override
  String get pairingErrorIncompatibleVersion =>
      'El bridge de esta PC es de una versión distinta a la de la app. Actualiza el bridge en tu PC (npm install -g uxnan-bridge) y la app, y vuelve a emparejar.';

  @override
  String get qrErrorMalformed =>
      'Este no es un código de vinculación de Uxnan válido.';

  @override
  String get qrCameraErrorTitle => 'Cámara no disponible';

  @override
  String get qrCameraErrorBody =>
      'No se pudo iniciar la cámara para escanear. Puedes emparejar con un código o intentar de nuevo.';

  @override
  String get actionRetry => 'Reintentar';

  @override
  String get pairingConnecting => 'Estableciendo una sesión segura…';

  @override
  String get updateRequiredTitle => 'Actualización requerida';

  @override
  String get updateRequiredBody =>
      'Este bridge usa un formato de vinculación más nuevo. Actualiza la app de Uxnan para continuar.';

  @override
  String get actionDismiss => 'Cerrar';

  @override
  String get devicesTitle => 'Mis PCs';

  @override
  String get profileTitle => 'Perfil';

  @override
  String get profileDisplayName => 'Usuario de Uxnan';

  @override
  String profileMemberSince(String date) {
    return 'Miembro desde $date';
  }

  @override
  String profilePairedPcs(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count PCs',
      one: '1 PC',
    );
    return '$_temp0';
  }

  @override
  String profileActiveSessions(int count) {
    return '$count en línea';
  }

  @override
  String get sortProjectsHeader => 'Proyectos';

  @override
  String get sortFoldersHeader => 'Carpetas';

  @override
  String get sortConversationsHeader => 'Conversaciones';

  @override
  String get sortByAttention => 'Requiere atención';

  @override
  String get sortByActivity => 'Actividad reciente';

  @override
  String get threadsSortCreated => 'Fecha de creación';

  @override
  String spacesConversationCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count conversaciones',
      one: '1 conversación',
    );
    return '$_temp0';
  }

  @override
  String get spacesOther => 'Otros espacios';

  @override
  String spacesClosedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count conversaciones cerradas',
      one: '1 conversación cerrada',
    );
    return '$_temp0';
  }

  @override
  String get spacesHideClosed => 'Ocultar las cerradas';

  @override
  String get spacesNoFolder => 'Sin carpeta';

  @override
  String get spacesNewConversationHere => 'Nueva conversación aquí';

  @override
  String get spacesFolderTools => 'Herramientas de la carpeta';

  @override
  String workspaceDirty(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count archivos sin confirmar',
      one: '1 archivo sin confirmar',
    );
    return '$_temp0';
  }

  @override
  String workspaceAhead(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count commits por subir',
      one: '1 commit por subir',
    );
    return '$_temp0';
  }

  @override
  String workspaceBehind(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count commits por bajar',
      one: '1 commit por bajar',
    );
    return '$_temp0';
  }

  @override
  String workspaceUpstream(String branch) {
    return 'Siguiendo a $branch';
  }

  @override
  String get workspaceGitUnavailable => 'Estado de git no disponible';

  @override
  String get workspaceGitStale => 'Último estado conocido';

  @override
  String get workspaceNoUpstream => 'Sin rama remota';

  @override
  String get workspaceClean => 'Sin cambios sin confirmar';

  @override
  String spacesWorkspaceCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count carpetas',
      one: '1 carpeta',
    );
    return '$_temp0';
  }

  @override
  String get spacesDetailsPath => 'Ruta';

  @override
  String get shellWelcomeTagline =>
      'Un nombre sin relación ni derivación de ningún producto existente.';

  @override
  String get shellWelcomeHint =>
      'Abre una conversación desde el panel de la izquierda.';

  @override
  String get shellHowToPair => 'Cómo enlazar un dispositivo';

  @override
  String get drawerDevices => 'Dispositivos';

  @override
  String get drawerSwitchDevice => 'Cambiar de PC';

  @override
  String get drawerManageDevices => 'Administrar PCs';

  @override
  String get drawerNoDevices => 'Aún no hay ningún PC emparejado';

  @override
  String get drawerBackToOverview => 'Volver al resumen';

  @override
  String get spacesCopyPath => 'Copiar ruta';

  @override
  String get spacesRemoveProject => 'Quitar proyecto';

  @override
  String spacesRemoveProjectTitle(String name) {
    return '¿Quitar $name?';
  }

  @override
  String get spacesRemoveProjectBody =>
      'Sale de la lista de proyectos aquí y en Uxnan Desktop. Su carpeta y sus conversaciones se conservan.';

  @override
  String get spacesRemoveProjectFailed => 'No se pudo quitar el proyecto';

  @override
  String get spacesConversations => 'Conversaciones';

  @override
  String get spacesNoMatch => 'Ningún espacio coincide con estos filtros';

  @override
  String get spacesClearFilters => 'Limpiar filtros';

  @override
  String get filterByState => 'Estado';

  @override
  String get filterStateWorking => 'Trabajando';

  @override
  String get filterStateWaiting => 'Te espera';

  @override
  String get filterStateUnread => 'Sin leer';

  @override
  String get agentStateWorking => 'Trabajando';

  @override
  String get agentStateWaiting => 'Te espera';

  @override
  String get agentStateBlocked => 'Bloqueado';

  @override
  String get agentStateDone => 'Terminó';

  @override
  String get agentStateIdle => 'En reposo';

  @override
  String get agentStateStale => 'sin novedades hace rato';

  @override
  String get homeGreeting => 'Hola de nuevo';

  @override
  String homeDeviceWorking(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count trabajando',
      one: '1 trabajando',
    );
    return '$_temp0';
  }

  @override
  String homeDeviceThreads(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count conversaciones',
      one: '1 conversación',
    );
    return '$_temp0';
  }

  @override
  String get statConversations => 'Chats';

  @override
  String get statAgentsUsed => 'Agentes usados';

  @override
  String get statMessages => 'Mensajes';

  @override
  String get statGitActions => 'Acciones Git';

  @override
  String get statSessions => 'Conexiones';

  @override
  String get statTimeConnected => 'Tiempo conectado';

  @override
  String get statLongestSession => 'Sesión más larga';

  @override
  String get statMostUsedTransport => 'Más usado';

  @override
  String get statModelsUsed => 'Modelos';

  @override
  String get profileStatsRefreshAction => 'Actualizar estadísticas';

  @override
  String get profileActivity => 'Actividad';

  @override
  String get profileByAgent => 'Conversaciones por agente';

  @override
  String get profileNoData => 'Aún no hay actividad';

  @override
  String get profileActivityLess => 'Menos';

  @override
  String get profileActivityMore => 'Más';

  @override
  String profileHeatmapSummary(int count, int activeDays) {
    return '$count acciones · $activeDays días activos';
  }

  @override
  String profileHeatmapDay(String date, int count) {
    return '$date · $count acciones';
  }

  @override
  String get metricCombined => 'Combinado';

  @override
  String get metricConversations => 'Conversaciones';

  @override
  String get metricMessages => 'Mensajes';

  @override
  String get metricWork => 'Trabajo';

  @override
  String get profileMenuTooltip => 'Acciones de perfil';

  @override
  String get profileChoosePhoto => 'Elegir foto';

  @override
  String get profilePickIcon => 'O elige un icono';

  @override
  String profileAvatarIconLabel(String icon) {
    String _temp0 = intl.Intl.selectLogic(
      icon,
      {
        'person': 'Persona',
        'face': 'Cara',
        'astro': 'Cohete',
        'bolt': 'Rayo',
        'star': 'Estrella',
        'robot': 'Robot',
        'code': 'Código',
        'terminal': 'Terminal',
        'pets': 'Mascota',
        'bug': 'Bicho',
        'memory': 'Chip',
        'public': 'Globo',
        'other': 'Icono',
      },
    );
    return '$_temp0';
  }

  @override
  String get profileAgentConversationsLabel => 'conversaciones';

  @override
  String get profileBackupNote =>
      'Tus estadísticas se guardan en este teléfono y en tu PC. Sin un respaldo pueden perderse si desinstalas la app o cambias de teléfono.';

  @override
  String get profileBackupExport => 'Exportar';

  @override
  String get profileBackupImport => 'Importar';

  @override
  String get profileBackupOfflineHint =>
      'Conéctate a una PC para respaldar o restaurar tus estadísticas.';

  @override
  String get profileBackupPassphraseOptionalTitle => '¿Proteger este respaldo?';

  @override
  String get profileBackupPassphraseOptionalHint =>
      'Agrega una frase de contraseña (opcional). La necesitarás para importar el archivo.';

  @override
  String get profileBackupPassphraseRequiredTitle =>
      'Frase de contraseña requerida';

  @override
  String get profileBackupPassphraseRequiredHint =>
      'Este respaldo está protegido. Ingresa su frase de contraseña.';

  @override
  String get profileBackupPassphraseField => 'Frase de contraseña';

  @override
  String get profileBackupCancel => 'Cancelar';

  @override
  String get profileBackupShareSubject => 'Respaldo de estadísticas de Uxnan';

  @override
  String profileBackupExportFailedReason(String reason) {
    return 'No se pudo crear el respaldo: $reason';
  }

  @override
  String get profileBackupShareFailed =>
      'No se pudo guardar ni compartir el archivo de respaldo.';

  @override
  String profileBackupImportedNew(int count) {
    return 'Respaldo restaurado — $count entradas nuevas.';
  }

  @override
  String get profileBackupImportedNone => 'Tus estadísticas ya están al día.';

  @override
  String get profileBackupImportBadPassphrase =>
      'Frase de contraseña incorrecta para este respaldo.';

  @override
  String get profileBackupImportFailed =>
      'No se pudo importar este archivo. Puede ser de otra PC o haber sido modificado.';

  @override
  String get profileAgentScopeAll => 'Histórico';

  @override
  String get previousYearTooltip => 'Año anterior';

  @override
  String get nextYearTooltip => 'Año siguiente';

  @override
  String get usageNotSignedIn => 'Sin sesión';

  @override
  String get usageLoadError => 'No se pudo cargar';

  @override
  String get usageWindowSession => 'Sesión (5 h)';

  @override
  String get usageWindowDaily => 'Diario';

  @override
  String get usageWindowWeekly => 'Semanal';

  @override
  String get usageWindowMonthly => 'Mensual';

  @override
  String get usageWindowChat => 'Chat';

  @override
  String get usageWindowCompletions => 'Autocompletado';

  @override
  String get usageWindowPremium => 'Solicitudes premium';

  @override
  String get usageWindowSpendLimit => 'Límite de gasto';

  @override
  String get usageWindowGeminiModels => 'Modelos Gemini';

  @override
  String get usageWindowClaudeGptModels => 'Modelos Claude y GPT';

  @override
  String usageWindowModelWeekly(String model) {
    return '$model (semanal)';
  }

  @override
  String get usageBalanceMonthlyCredits => 'Créditos mensuales';

  @override
  String get usageBalanceCredits => 'Créditos';

  @override
  String get usageBalanceOnDemand => 'Bajo demanda';

  @override
  String get usageBalancePrepaid => 'Prepago';

  @override
  String get usageBalanceAiCredits => 'Créditos de IA';

  @override
  String get usageBalanceBudget => 'Presupuesto';

  @override
  String usageCredits(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count créditos',
      one: '1 crédito',
    );
    return '$_temp0';
  }

  @override
  String usageCreditsAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count créditos disponibles',
      one: '1 crédito disponible',
    );
    return '$_temp0';
  }

  @override
  String usageCreditAvailable(String amount) {
    return '$amount disponibles';
  }

  @override
  String usageResetsIn(String duration) {
    return 'Se reinicia en $duration';
  }

  @override
  String usageResetsInDays(int days, String time) {
    return 'Se reinicia en ${days}d a las $time';
  }

  @override
  String get usageNoData => 'Sin datos de uso';

  @override
  String get settingsUsageSection => 'Métricas y uso de proveedores';

  @override
  String get settingsUsageNavSubtitle =>
      'Cada cuánto se actualizan tus estadísticas y los límites de proveedores';

  @override
  String get settingsMetricsGroup => 'Estadísticas del perfil';

  @override
  String get metricsRefreshHint =>
      'Cómo se mantienen al día las estadísticas de tu perfil mientras haya un PC conectado. Siempre se actualizan al conectar un PC, y el botón de actualizar del perfil funciona en cualquier modo.';

  @override
  String get metricsIntervalAutomatic =>
      'Automático (cada vez que abres el perfil)';

  @override
  String get metricsInterval15m => 'Cada 15 minutos';

  @override
  String get metricsInterval30m => 'Cada 30 minutos';

  @override
  String get settingsProviderUsageGroup => 'Uso de proveedores';

  @override
  String get settingsProviderUsageExplainer =>
      'Los límites disponibles de cada proveedor de IA: cuánta cuota te queda, cuándo se reinicia, tu plan y el crédito.';

  @override
  String get usageRefreshHint =>
      'Cada cuánto actualizar el uso de proveedores mientras haya un PC conectado.';

  @override
  String get usageIntervalManual => 'Solo manual';

  @override
  String get usageInterval5m => 'Cada 5 minutos';

  @override
  String get usageInterval10m => 'Cada 10 minutos';

  @override
  String get usageInterval20m => 'Cada 20 minutos';

  @override
  String get usageInterval1h => 'Cada hora';

  @override
  String get deviceActive => 'Activa';

  @override
  String get deviceConnect => 'Conectar';

  @override
  String deviceConnectFailed(String device) {
    return 'No se pudo conectar con $device. Se mantiene la PC actual.';
  }

  @override
  String get deviceLastSeenLabel => 'Última conexión';

  @override
  String get deviceAddressReveal => 'Mostrar dirección';

  @override
  String get deviceAddressHide => 'Ocultar dirección';

  @override
  String deviceLastConnection(String when) {
    return 'Última conexión: $when';
  }

  @override
  String get deviceMenuTooltip => 'Acciones del dispositivo';

  @override
  String get deviceConnectionLabel => 'Conexión';

  @override
  String get deviceAddressLabel => 'Dirección';

  @override
  String get deviceNeverConnected => 'Nunca conectado';

  @override
  String get devicePairedLabel => 'Pareado';

  @override
  String get deviceRename => 'Renombrar';

  @override
  String get deviceStatistics => 'Estadísticas';

  @override
  String get deviceVerifyConnection => 'Verificar conexión';

  @override
  String get deviceVerifying => 'Comprobando el bridge…';

  @override
  String get deviceVerifyOk => 'El bridge responde.';

  @override
  String get deviceVerifyFailed => 'El bridge no respondió. Reconectando…';

  @override
  String get deviceNameTitle => 'Nombre del dispositivo';

  @override
  String get thisPhoneLabel => 'Este teléfono';

  @override
  String get thisPhoneRename => 'Nombrar este teléfono';

  @override
  String get deviceNameHint => 'p. ej. MacBook del trabajo';

  @override
  String get deviceRemove => 'Eliminar dispositivo';

  @override
  String deviceRemoveTitle(String device) {
    return '¿Eliminar $device?';
  }

  @override
  String get deviceRemoveBody =>
      'Elimina esta PC y sus conversaciones de tu teléfono. Puedes volver a vincularla cuando quieras.';

  @override
  String get deviceRemoveConfirm => 'Eliminar';

  @override
  String get actionSave => 'Guardar';

  @override
  String get actionCancel => 'Cancelar';

  @override
  String get actionApply => 'Aplicar';

  @override
  String get threadsTitle => 'Conversaciones';

  @override
  String get threadsFilterAll => 'Todos';

  @override
  String get threadsFilterByAgent => 'Agente';

  @override
  String get threadsFilterByProject => 'Proyecto';

  @override
  String get threadsFilterScopeTooltip => 'Alcance del filtro';

  @override
  String get threadsViewOptions => 'Opciones de vista';

  @override
  String get threadsSortBy => 'Ordenar por';

  @override
  String get threadsSortName => 'Nombre';

  @override
  String get threadsCompact => 'Lista compacta';

  @override
  String get threadsMore => 'Más opciones';

  @override
  String get threadsSearch => 'Buscar conversaciones';

  @override
  String get threadsSearchHint => 'Busca por nombre, ID, agente o carpeta';

  @override
  String get threadsSearchEmpty => 'Ninguna conversación coincide';

  @override
  String get threadsEmpty => 'Aún no hay conversaciones';

  @override
  String get threadsNotConnected =>
      'Sin conexión con esta PC — vista en caché.';

  @override
  String get threadsEmptyBody =>
      'Las conversaciones de esta PC aparecerán aquí. Desliza para actualizar.';

  @override
  String get threadActionRename => 'Renombrar';

  @override
  String get threadActionCopyId => 'Copiar ID del hilo';

  @override
  String get threadActionFork => 'Bifurcar conversación';

  @override
  String get threadForkFailed => 'No se pudo bifurcar esta conversación';

  @override
  String get conversationLoadEarlier => 'Mostrar mensajes anteriores';

  @override
  String get conversationScrollToBottom => 'Ir al final';

  @override
  String get threadActionArchive => 'Archivar';

  @override
  String get threadActionUnarchive => 'Desarchivar';

  @override
  String get threadActionClose => 'Cerrar';

  @override
  String get threadActionCloseHint =>
      'Sale de la lista en todos los dispositivos. No se borra ni se detiene nada.';

  @override
  String get threadActionReopen => 'Reabrir';

  @override
  String get threadActionReopenHint =>
      'Vuelve a la lista en todos los dispositivos.';

  @override
  String get threadClosedSnack => 'Conversación cerrada';

  @override
  String get threadReopenedSnack => 'Conversación reabierta';

  @override
  String get actionUndo => 'Deshacer';

  @override
  String get threadActionDelete => 'Eliminar';

  @override
  String get archivedTitle => 'Archivados';

  @override
  String get archivedEmpty => 'No hay conversaciones archivadas';

  @override
  String get archivedEmptyBody =>
      'Las conversaciones que archivas se ocultan aquí, no se eliminan. Mantén pulsada una para desarchivarla.';

  @override
  String get threadRenameTitle => 'Renombrar hilo';

  @override
  String get threadRenameHint => 'Título del hilo';

  @override
  String get threadIdCopied => 'ID del hilo copiado';

  @override
  String get threadResponding => 'Respondiendo…';

  @override
  String get threadIdLabel => 'ID del hilo';

  @override
  String get threadActionSessionInfo => 'Información de sesión';

  @override
  String get sessionInfoTitle => 'Información de sesión';

  @override
  String get sessionInfoAgentSessionLabel => 'ID de sesión del agente';

  @override
  String get sessionInfoUnavailable => 'Aún no disponible';

  @override
  String get sessionInfoResumeHint =>
      'Reanuda esta conversación desde la CLI o la app de escritorio del agente en tu PC, mientras no esté ejecutando un turno aquí.';

  @override
  String get sessionInfoCopied => 'Copiado al portapapeles';

  @override
  String get threadDeleteTitle => '¿Eliminar hilo?';

  @override
  String get threadDeleteBody =>
      'Esto quita la conversación de este dispositivo.';

  @override
  String get threadDeleteConfirm => 'Eliminar';

  @override
  String get conversationTitle => 'Conversación';

  @override
  String get conversationEmpty => 'Aún no hay mensajes';

  @override
  String get conversationEmptyBody =>
      'Envía un mensaje para iniciar la conversación.';

  @override
  String get conversationThinking => 'Pensando';

  @override
  String get conversationThought => 'Pensamiento';

  @override
  String get conversationThoughtFull => 'Ver pensamiento completo';

  @override
  String conversationWorkThoughts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pensamientos',
      one: '1 pensamiento',
    );
    return '$_temp0';
  }

  @override
  String get conversationWorkLog => 'Registro de actividad';

  @override
  String get conversationToolRead => 'Leyó';

  @override
  String get conversationToolSearched => 'Buscó';

  @override
  String get conversationToolListed => 'Listó';

  @override
  String get conversationToolFetched => 'Abrió';

  @override
  String get conversationToolSearchedWeb => 'Buscó en la web';

  @override
  String get conversationChangedFiles => 'Archivos modificados';

  @override
  String get conversationCopyResponse => 'Copiar respuesta';

  @override
  String get conversationResponseCopied => 'Respuesta copiada';

  @override
  String get conversationCopyMessage => 'Copiar mensaje';

  @override
  String get conversationShowMore => 'Mostrar más';

  @override
  String get conversationShowLess => 'Mostrar menos';

  @override
  String get conversationMessageCopied => 'Mensaje copiado';

  @override
  String get conversationLastEdits => 'Últimos cambios';

  @override
  String conversationFilesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count archivos',
      one: '1 archivo',
    );
    return '$_temp0';
  }

  @override
  String get composerHint => 'Mensaje…';

  @override
  String get composerSend => 'Enviar';

  @override
  String get composerAttach => 'Adjuntar';

  @override
  String get composerAttachGallery => 'Galería de fotos';

  @override
  String get composerAttachCamera => 'Tomar una foto';

  @override
  String get composerAttachFailed => 'No se pudo adjuntar esa imagen';

  @override
  String composerAttachLimit(int count) {
    return 'Puedes adjuntar hasta $count imágenes por mensaje';
  }

  @override
  String get composerStop => 'Detener';

  @override
  String get composerQueueMessage => 'Enviar en cola';

  @override
  String get composerQueueHint =>
      'El agente está trabajando: este mensaje espera en la cola y sale cuando termine.';

  @override
  String get composerNextPauseHint =>
      'El agente está trabajando: este mensaje espera en la cola y le llega en su siguiente pausa.';

  @override
  String get queuedMessageWaiting => 'Esperando para enviarse';

  @override
  String get queuedMessageNext => 'Siguiente en la cola';

  @override
  String queuedMessagePosition(int position) {
    return '$position.º en la cola';
  }

  @override
  String get queuedDelivering => 'Llegándole al agente';

  @override
  String get queuedMessageCancel => 'Cancelar este mensaje';

  @override
  String get queuedMessageEdit => 'Editar este mensaje';

  @override
  String rescuedDraftsAction(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count borradores',
      one: '1 borrador',
    );
    return '$_temp0';
  }

  @override
  String get rescuedDraftsClearAll => 'Eliminar todos los borradores';

  @override
  String get rescuedDraftsClearAllTitle => '¿Eliminar todos los borradores?';

  @override
  String rescuedDraftsClearAllBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Se eliminarán estos $count borradores. No se puede deshacer.',
      one: 'Se eliminará este borrador. No se puede deshacer.',
    );
    return '$_temp0';
  }

  @override
  String get rescuedDraftsClearAllConfirm => 'Eliminar todos';

  @override
  String get cancelledMessage => 'Mensaje cancelado';

  @override
  String queuePausedAfterStop(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'Hay $count mensajes esperando. Detuviste al agente, así que no se enviaron.',
      one: 'Hay 1 mensaje esperando. Detuviste al agente, así que no se envió.',
    );
    return '$_temp0';
  }

  @override
  String queuePausedAfterError(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'Hay $count mensajes esperando. El último turno falló, así que no se enviaron.',
      one:
          'Hay 1 mensaje esperando. El último turno falló, así que no se envió.',
    );
    return '$_temp0';
  }

  @override
  String get queuedMessageRecovered => 'Mensaje de vuelta en el campo de texto';

  @override
  String get queuedMessageRecoveredRescued =>
      'Mensaje de vuelta en el campo de texto; lo que escribías quedó guardado como borrador';

  @override
  String get queuedMessageRecoverFailed => 'No se pudo retirar ese mensaje';

  @override
  String get queuedMessageCancelFailed => 'No se pudo cancelar ese mensaje';

  @override
  String get steeredMessage => 'Le llegó al agente mientras trabajaba';

  @override
  String get turnContinuesBelow => 'Continúa abajo, con tu siguiente mensaje';

  @override
  String get rescuedDraftsTitle => 'Borradores guardados';

  @override
  String get rescuedDraftDiscard => 'Descartar borrador';

  @override
  String get rescuedDraftRestored => 'Borrador de vuelta en el campo de texto';

  @override
  String get rescuedDraftComposerBusy =>
      'Vacía el campo de texto para recuperar este borrador';

  @override
  String get queueResume => 'Enviarlos';

  @override
  String get queueDiscard => 'Descartar';

  @override
  String get composerVoice => 'Entrada de voz';

  @override
  String get composerVoiceStop => 'Detener dictado';

  @override
  String get composerVoiceUnavailable =>
      'La entrada de voz no está disponible en este dispositivo.';

  @override
  String get composerOptionsShow => 'Mostrar opciones';

  @override
  String get composerOptionsHide => 'Ocultar opciones';

  @override
  String get composerTools => 'Añadir a la conversación';

  @override
  String get composerMentionFilesTitle => 'Archivos y carpetas';

  @override
  String get composerMentionLoading => 'Listando…';

  @override
  String get composerMentionEmpty => 'Ningún archivo coincide';

  @override
  String get composerMentionMore => 'Sigue escribiendo para acotar…';

  @override
  String get composerMentionNoWorkspace =>
      'No hay carpeta para esta conversación';

  @override
  String get composerMentionError => 'No se pudo listar esta carpeta';

  @override
  String get composerCommandsTitle => 'Comandos';

  @override
  String get composerCommandsEmpty => 'Ningún comando coincide';

  @override
  String get composerCmdFilesLabel => 'Adjuntar archivo o carpeta';

  @override
  String get composerCmdFilesDesc =>
      'Inserta una referencia con @ a un archivo o carpeta';

  @override
  String get composerCmdExplainLabel => 'Explicar';

  @override
  String get composerCmdExplainTemplate => 'Explica cómo funciona esto: ';

  @override
  String get composerCmdReviewLabel => 'Revisar';

  @override
  String get composerCmdReviewTemplate =>
      'Revisa esto en busca de errores y mejoras: ';

  @override
  String get composerCmdFixLabel => 'Corregir';

  @override
  String get composerCmdFixTemplate => 'Encuentra y corrige el error en: ';

  @override
  String get composerCmdTestsLabel => 'Pruebas';

  @override
  String get composerCmdTestsTemplate => 'Escribe pruebas para: ';

  @override
  String get settingsPromptTemplatesTitle => 'Plantillas de prompt';

  @override
  String get settingsPromptTemplatesSubtitle =>
      'Edita los atajos del palette de /';

  @override
  String get promptTemplatesTitle => 'Plantillas de prompt';

  @override
  String get promptTemplatesAdd => 'Nueva plantilla';

  @override
  String get promptTemplatesReset => 'Restaurar predeterminadas';

  @override
  String get promptTemplatesEmpty => 'Sin plantillas';

  @override
  String get promptTemplatesEmptyBody =>
      'Crea atajos que puedes insertar en un mensaje desde el palette de / del composer.';

  @override
  String get promptTemplatesNewTitle => 'Nueva plantilla';

  @override
  String get promptTemplatesEditTitle => 'Editar plantilla';

  @override
  String get promptTemplatesLabelField => 'Nombre';

  @override
  String get promptTemplatesLabelHint => 'p. ej. Revisar';

  @override
  String get promptTemplatesBodyField => 'Texto';

  @override
  String get promptTemplatesBodyHint => 'El texto que se inserta en el mensaje';

  @override
  String get promptTemplatesDeleteTitle => '¿Eliminar plantilla?';

  @override
  String promptTemplatesDeleteBody(String label) {
    return 'Se eliminará \"$label\".';
  }

  @override
  String get promptTemplatesDeleteConfirm => 'Eliminar';

  @override
  String get promptTemplatesResetTitle => '¿Restaurar plantillas?';

  @override
  String get promptTemplatesResetBody =>
      'Esto restaura las plantillas predeterminadas y descarta tus ediciones.';

  @override
  String get newThreadAction => 'Nueva conversación';

  @override
  String get newThreadTitle => 'Nueva conversación';

  @override
  String get newThreadProject => 'Proyecto';

  @override
  String get newThreadWorkingDir => 'Directorio de trabajo';

  @override
  String get newThreadChangeProject => 'Elegir otra carpeta';

  @override
  String get newThreadHideProjects => 'Ocultar las otras carpetas';

  @override
  String get newThreadAddProject => 'Agregar un proyecto';

  @override
  String get newThreadAddProjectHint =>
      'Elige una carpeta de tu PC. También aparece en Uxnan Desktop.';

  @override
  String get newThreadAddProjectFailed =>
      'No se pudo agregar esa carpeta. Los proyectos deben estar dentro de la carpeta de inicio de la PC.';

  @override
  String threadsDesktopLinked(String machine) {
    return 'Enlazado con Uxnan Desktop en $machine';
  }

  @override
  String get threadOriginDesktop => 'Iniciada en Uxnan Desktop';

  @override
  String get bridgeHomeTitle => 'Carpeta de inicio';

  @override
  String get bridgeHomeSubtitle =>
      'Desde donde se exploran los proyectos nuevos. Compartida con Uxnan Desktop.';

  @override
  String get bridgeHomeChange => 'Cambiar carpeta de inicio';

  @override
  String get bridgeHomeFailed => 'No se pudo cambiar la carpeta de inicio';

  @override
  String get accessModeTitle => 'Acceso de los agentes nuevos';

  @override
  String accessModeSubtitle(String mode) {
    return '$mode — chats nuevos desde cualquier dispositivo, agentes que Uxnan Desktop lanza en terminales y los workers que arranca. Cada agente usa su propia bandera para ello; un chat aún puede cambiar el suyo.';
  }

  @override
  String get accessModeFailed => 'No se pudo cambiar en el PC';

  @override
  String get keepAwakeTitle =>
      'Mantener despierto mientras trabajan los agentes';

  @override
  String get keepAwakeSubtitle =>
      'Este PC no se suspende solo mientras un agente trabaja en él: desde aquí, Uxnan Desktop o una terminal. Cerrar la tapa de un portátil sí lo suspende.';

  @override
  String get keepAwakeFailed => 'No se pudo cambiar en el PC';

  @override
  String get newThreadBrowse => 'Examinar…';

  @override
  String get newThreadChangeFolder => 'Cambiar';

  @override
  String get newThreadFolderLabel => 'Carpeta';

  @override
  String get newThreadCapForking => 'Bifurcación';

  @override
  String get workspaceBrowseTitle => 'Elegir una carpeta';

  @override
  String get workspaceBrowseOpenHere => 'Abrir aquí';

  @override
  String get workspaceBrowseEmpty => 'No hay subcarpetas aquí';

  @override
  String get workspaceBrowseFailed => 'No se pudieron explorar las carpetas';

  @override
  String get workspaceBrowseGitRepo => 'Repositorio git';

  @override
  String get workspaceBrowseUp => 'Subir un nivel';

  @override
  String get newThreadAgent => 'Agente';

  @override
  String get newThreadAgentHint => 'Elige un agente';

  @override
  String get newThreadModel => 'Modelo (opcional)';

  @override
  String get newThreadModelHint => 'Modelo predeterminado';

  @override
  String get newThreadStart => 'Iniciar conversación';

  @override
  String get agentPickerTitle => 'Seleccionar agente';

  @override
  String get agentPickerSearchHint => 'Buscar agentes';

  @override
  String get modelPickerTitle => 'Seleccionar modelo';

  @override
  String get modelPickerSearchHint => 'Buscar modelos';

  @override
  String get modelPickerLoadFailed => 'No se pudieron cargar los modelos';

  @override
  String get modelPickerEmpty => 'Sin modelos coincidentes';

  @override
  String get modelPickerOlder => 'Modelos anteriores';

  @override
  String modelPickerOlderCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count modelos',
      one: '1 modelo',
    );
    return '$_temp0';
  }

  @override
  String get modelPickerDefault => 'Predeterminado';

  @override
  String get modelPickerRefresh => 'Actualizar modelos';

  @override
  String get newThreadFailed => 'No se pudo iniciar la conversación';

  @override
  String get sessionsSectionHint =>
      'Conversaciones que tus agentes tuvieron aquí fuera de Uxnan: en una terminal de la PC o en su propia app. Elige una para seguirla aquí.';

  @override
  String get sessionsPickHint => 'Seguir esta sesión como conversación';

  @override
  String get sessionsUntitled => 'Sesión sin título';

  @override
  String get sessionsNaming => 'Poniendo nombre…';

  @override
  String sessionsUnlisted(String agents) {
    return '$agents no puede listar sus sesiones: sigue una desde la terminal donde corre.';
  }

  @override
  String sessionsInTerminal(String name) {
    return 'En una terminal en $name';
  }

  @override
  String sessionsWorkingInTerminal(String name) {
    return 'Trabajando en una terminal en $name';
  }

  @override
  String get sessionHandoffBusy =>
      'El agente está trabajando en su terminal. Inténtalo cuando termine.';

  @override
  String get sessionHandoffDeclined => 'La terminal se quedó con la sesión.';

  @override
  String get sessionHandoffUnreachable =>
      'No se pudo contactar al escritorio de la PC que tiene la sesión.';

  @override
  String sessionHeldBanner(String name) {
    return 'Esta conversación está abierta en una terminal en $name.';
  }

  @override
  String sessionHeldBannerWorking(String name) {
    return 'Esta conversación está trabajando en una terminal en $name.';
  }

  @override
  String get sessionContinueHere => 'Continuar aquí';

  @override
  String get newThreadLoadFailed => 'No se pudo cargar desde el bridge';

  @override
  String get newThreadNoProjects => 'No hay proyectos disponibles en esta PC.';

  @override
  String get newThreadNoAgents => 'No hay agentes disponibles en esta PC.';

  @override
  String get newThreadAgentUnavailable => 'No disponible';

  @override
  String get newThreadCapStreaming => 'Streaming';

  @override
  String get newThreadCapPlan => 'Modo plan';

  @override
  String get newThreadCapApprovals => 'Aprobaciones';

  @override
  String get newThreadCapImages => 'Imágenes';

  @override
  String get newThreadCapAutonomous => 'Modo autónomo';

  @override
  String get newThreadCapabilities => 'Capacidades';

  @override
  String get newThreadWorktree => 'Usar un worktree';

  @override
  String get newThreadWorktreeDesc =>
      'Crea un checkout aislado en una rama para que esta conversación no toque tu árbol de trabajo actual.';

  @override
  String get newThreadWorktreeBranchHint => 'Nombre de la rama';

  @override
  String get newThreadWorktreeManaged => 'Que el bridge elija la ubicación';

  @override
  String get newThreadWorktreeFailed => 'No se pudo crear el worktree';

  @override
  String get environmentTitle => 'Entorno';

  @override
  String get environmentModel => 'Modelo';

  @override
  String get environmentActiveModel => 'Versión activa';

  @override
  String get environmentContext => 'Contexto';

  @override
  String get environmentApprovalMode => 'Modo de aprobación';

  @override
  String get environmentGit => 'Git';

  @override
  String get environmentBranch => 'Rama';

  @override
  String get environmentLocal => 'Local';

  @override
  String get environmentCommitOrPush => 'Hacer commit o push';

  @override
  String get approvalQuestion =>
      '¿Cuánto puede hacer el agente antes de preguntar?';

  @override
  String get approvalRequestTitle => 'Pedir aprobación';

  @override
  String get approvalRequestBody =>
      'Cada cambio, comando o uso de internet te espera.';

  @override
  String get approvalAutoTitle => 'Aprobar por mí';

  @override
  String get approvalAutoBody =>
      'Trabaja solo dentro del proyecto; lo que va más allá lo revisa el propio agente o te pregunta.';

  @override
  String get approvalFullTitle => 'Acceso total';

  @override
  String get approvalFullBody =>
      'Sin preguntas ni sandbox: cualquier archivo, comando o internet.';

  @override
  String get approvalPlanTitle => 'Solo planificar';

  @override
  String get approvalPlanBody => 'Lee y planifica; no cambia ni ejecuta nada.';

  @override
  String approvalModeRetired(String agent, String retired, String current) {
    return '$agent ya no ofrece $retired. Esta conversación usa $current.';
  }

  @override
  String get approvalNeedsApproval => 'Requiere aprobación';

  @override
  String get approvalDecidedTitle => 'Decisión registrada';

  @override
  String get approvalAnsweredAt => 'Respondido';

  @override
  String get approvalActionFallback => 'Acción en espera de aprobación';

  @override
  String get approvalApprove => 'Aprobar';

  @override
  String get approvalReject => 'Rechazar';

  @override
  String get approvalAllowSession => 'Permitir siempre esta sesión';

  @override
  String get approvalApproved => 'Aprobado';

  @override
  String get approvalRejected => 'Rechazado';

  @override
  String get approvalAllowedSession => 'Permitido en esta sesión';

  @override
  String get approvalFailed => 'No se pudo enviar tu respuesta; reintenta';

  @override
  String get approvalRiskLow => 'Riesgo bajo';

  @override
  String get approvalRiskMedium => 'Riesgo medio';

  @override
  String get approvalRiskHigh => 'Riesgo alto';

  @override
  String get approvalRiskUnknown => 'Riesgo desconocido';

  @override
  String get questionNeedsAnswer => 'Requiere tu respuesta';

  @override
  String get questionAnswered => 'Respuesta registrada';

  @override
  String get questionAnsweredAt => 'Respondido';

  @override
  String get questionTypeOther => 'O escribe tu propia respuesta';

  @override
  String get questionTypeAnswer => 'Tu respuesta';

  @override
  String get questionHeaderFallback => 'Pregunta';

  @override
  String get questionSubmit => 'Enviar';

  @override
  String get questionSkip => 'Omitir';

  @override
  String get questionSkipped => 'Omitida';

  @override
  String get requestNotAnswered => 'Sin respuesta';

  @override
  String get requestWithdrawn => 'Ya no espera respuesta';

  @override
  String get questionFailed => 'No se pudo enviar tu respuesta; reintenta';

  @override
  String get turnFailed => 'El turno del agente falló';

  @override
  String get conversationAgentResponding => 'Agente respondiendo…';

  @override
  String get runOptionModelDefault => 'Predeterminado';

  @override
  String get runOptionDefaultTag => 'Predeterminado';

  @override
  String get authRequiresLoginTitle => 'Agente sin sesión iniciada';

  @override
  String get authRequiresLoginBody =>
      'Inicia sesión en la CLI de este agente en tu PC para empezar a enviar mensajes.';

  @override
  String get authLoginInProgress => 'Iniciando sesión en tu PC…';

  @override
  String get agentSignInRequired => 'Falta iniciar sesión';

  @override
  String get agentCheckSignIn => 'Comprobar sesión';

  @override
  String get gitActionsTitle => 'Control de versiones';

  @override
  String get gitCleanState => 'Árbol de trabajo limpio';

  @override
  String get gitDirtyState => 'Cambios sin confirmar';

  @override
  String get gitChangedFiles => 'Archivos modificados';

  @override
  String get gitCommitButton => 'Commit';

  @override
  String get gitPushButton => 'Push';

  @override
  String get gitCommitTitle => 'Confirmar cambios';

  @override
  String get gitCommitHint => 'Describe tus cambios…';

  @override
  String get gitNoRepository => 'Sin repositorio git';

  @override
  String get gitNoRepositoryBody =>
      'Abre un espacio de trabajo con un repositorio git para gestionar el control de versiones.';

  @override
  String get gitRecent => 'Actividad reciente';

  @override
  String get gitActionFailed => 'La acción de git falló';

  @override
  String get gitCommitSuccess => 'Cambios confirmados';

  @override
  String get gitPushSuccess => 'Push completado';

  @override
  String get gitStatusAdded => 'Añadido';

  @override
  String get gitStatusModified => 'Modificado';

  @override
  String get gitStatusDeleted => 'Eliminado';

  @override
  String get gitStatusRenamed => 'Renombrado';

  @override
  String get gitStatusUntracked => 'Sin seguimiento';

  @override
  String get gitSelectAll => 'Seleccionar todo';

  @override
  String get gitDeselectAll => 'Deseleccionar todo';

  @override
  String gitSelectedCount(int count, int total) {
    return '$count de $total seleccionados';
  }

  @override
  String get gitExpandAll => 'Expandir todo';

  @override
  String get gitCollapseAll => 'Contraer todo';

  @override
  String get gitDiffEmpty => 'Sin cambios de texto para mostrar.';

  @override
  String get gitDiffError => 'No se pudo cargar el diff de este archivo.';

  @override
  String get gitCommitMessageLabel => 'Título del commit';

  @override
  String get gitCommitDescriptionLabel => 'Descripción (opcional)';

  @override
  String get gitCommitDescriptionHint =>
      'Agrega más detalle sobre estos cambios…';

  @override
  String get gitCommitTitleRequired => 'Escribe un título de commit';

  @override
  String get gitCommitScopeAll => 'Confirmando todos los cambios';

  @override
  String gitCommitScopeSelected(int count) {
    return 'Confirmando $count archivo(s) seleccionado(s)';
  }

  @override
  String get gitCoAuthorAdd => 'Agregar Co-autor';

  @override
  String get gitCoAuthorLabel => 'Co-autor';

  @override
  String get gitCoAuthorHint => 'Nombre <correo>';

  @override
  String get gitCoAuthorInvalid => 'Usa el formato: Nombre <correo>';

  @override
  String get gitDiscard => 'Descartar';

  @override
  String get gitDiscardSelected => 'Descartar seleccionados';

  @override
  String get gitDiscardAll => 'Descartar todo';

  @override
  String get gitDiscardConfirmTitle => '¿Descartar cambios?';

  @override
  String gitDiscardConfirmBody(int count) {
    return '$count archivo(s) volverán al último commit y los archivos nuevos se eliminarán. Esto no se puede deshacer.';
  }

  @override
  String get gitDiscardSuccess => 'Cambios descartados';

  @override
  String get gitCreatePr => 'Crear PR';

  @override
  String get gitPrDialogTitle => 'Abrir pull request';

  @override
  String get gitPrTitleLabel => 'Título';

  @override
  String get gitPrBodyLabel => 'Descripción (opcional)';

  @override
  String get gitPrBaseLabel => 'Rama destino (base)';

  @override
  String get gitPrHeadLabel => 'Rama origen (head)';

  @override
  String get gitPrPushNote =>
      'La rama origen se sube al remoto antes de abrir el PR.';

  @override
  String get gitPrTitleRequired => 'Escribe un título de PR';

  @override
  String get gitPrCreate => 'Crear';

  @override
  String get gitPrSuccess => 'Pull request abierto';

  @override
  String get gitPrViewAction => 'Ver';

  @override
  String get gitCancel => 'Cancelar';

  @override
  String get gitSelectFilesFirst => 'Selecciona al menos un archivo';

  @override
  String get gitNothingToCommit => 'No hay cambios para confirmar';

  @override
  String get gitRefresh => 'Actualizar';

  @override
  String get gitUndoCommit => 'Deshacer último commit';

  @override
  String get gitUndoCommitConfirmTitle => '¿Deshacer último commit?';

  @override
  String get gitUndoCommitConfirmBody =>
      'Se deshace el último commit pero se conservan sus cambios, para que puedas ajustar y volver a confirmar antes de subir.';

  @override
  String get gitUndoCommitSuccess => 'Último commit deshecho';

  @override
  String get gitPushConfirmTitle => '¿Subir commits?';

  @override
  String get gitPushConfirmBody =>
      'Esto publica tus commits en el remoto y no se puede deshacer.';

  @override
  String get gitPrConfirmTitle => '¿Abrir pull request?';

  @override
  String get gitPrConfirmBody =>
      'Un pull request no se puede eliminar del repositorio, pero puedes cerrarlo después desde la app o el sitio de GitHub.';

  @override
  String get gitPrFailed => 'No se pudo abrir el pull request';

  @override
  String get gitSwitchBranch => 'Cambiar de rama';

  @override
  String get gitPull => 'Traer (pull)';

  @override
  String get gitPullSuccess => 'Traído del remoto';

  @override
  String get gitNewBranch => 'Nueva rama';

  @override
  String get gitNewBranchHint => 'Nombre de la rama';

  @override
  String get gitNewBranchSuccess => 'Rama creada y activada';

  @override
  String get gitNewWorktree => 'Nuevo worktree';

  @override
  String get gitNewWorktreeSuccess => 'Worktree creado';

  @override
  String get gitSwitchBranchTitle => 'Cambiar de rama';

  @override
  String gitSwitchBranchCurrent(String branch) {
    return 'En $branch';
  }

  @override
  String get gitSwitchCarryTitle => '¿Mover tus cambios?';

  @override
  String gitSwitchCarryBody(String target, String current) {
    return 'Tienes cambios sin confirmar. ¿Llevarlos a $target o dejarlos en $current? Los cambios que dejes se guardan y se restauran al volver.';
  }

  @override
  String get gitSwitchCarry => 'Llevar cambios';

  @override
  String get gitSwitchLeave => 'Dejar en la actual';

  @override
  String gitSwitchSuccess(String branch) {
    return 'Cambiado a $branch';
  }

  @override
  String get gitHistoryTitle => 'Historial';

  @override
  String get gitHistoryButton => 'Ver historial';

  @override
  String get gitHistoryListView => 'Lista';

  @override
  String get gitHistoryGraphView => 'Grafo';

  @override
  String get gitHistoryViewTooltip => 'Cambiar vista';

  @override
  String get gitHistoryCompact => 'Vista compacta';

  @override
  String get gitHistoryComfortable => 'Vista cómoda';

  @override
  String get gitHistoryShowGraph => 'Mostrar líneas del grafo';

  @override
  String get gitHistoryHideGraph => 'Ocultar líneas del grafo';

  @override
  String get gitHistoryBackToTop => 'Volver arriba';

  @override
  String get gitHistorySearch => 'Buscar commits';

  @override
  String get gitHistorySearchHint => 'Busca por mensaje, SHA o autor';

  @override
  String get gitHistorySearchEmpty => 'Ningún commit coincide';

  @override
  String get gitHistoryViewBranch => 'Ver rama o ref';

  @override
  String get gitHistoryPickBranchTitle => 'Ver historial de…';

  @override
  String get gitHistoryHeadOption => 'Rama actual (HEAD)';

  @override
  String get gitHistoryLocalSection => 'Ramas locales';

  @override
  String get gitHistoryRemoteSection => 'Ramas remotas';

  @override
  String gitHistoryViewingRef(String ref) {
    return 'Viendo $ref';
  }

  @override
  String get gitHistoryDiffSection => 'Diff';

  @override
  String get gitHistoryDiffTruncated =>
      'Diff truncado — demasiado grande para mostrarlo completo.';

  @override
  String get gitHistoryNoFileChanges => 'Este commit no cambió archivos.';

  @override
  String get gitHistoryNoTextDiff => 'Sin cambios de texto.';

  @override
  String get gitHistoryBinaryDiff => 'Archivo binario — sin diff de texto.';

  @override
  String gitHistoryRenamedFrom(String oldPath) {
    return 'desde $oldPath';
  }

  @override
  String get gitHistoryDetailLoadFailed => 'No se pudo cargar este commit';

  @override
  String get gitHistoryEmpty => 'Aún no hay commits';

  @override
  String get gitHistoryEmptyBody => 'Cuando confirmes cambios aparecerán aquí.';

  @override
  String get gitHistoryLoadMore => 'Cargar más antiguos';

  @override
  String get gitHistoryLoadingMore => 'Cargando…';

  @override
  String get gitHistoryErrorTitle => 'No se pudo cargar el historial';

  @override
  String get gitHistoryRetry => 'Reintentar';

  @override
  String get gitHistoryMergeBadge => 'Merge';

  @override
  String gitHistoryCommitBy(String name) {
    return 'por $name';
  }

  @override
  String get gitHistoryParentsLabel => 'Padres';

  @override
  String get gitHistoryDetailsTitle => 'Detalle del commit';

  @override
  String get gitHistoryDetailsMessage => 'Mensaje completo';

  @override
  String get gitHistoryDetailsAuthor => 'Autor';

  @override
  String get gitHistoryDetailsCommitter => 'Committer';

  @override
  String get gitHistoryDetailsDate => 'Fecha';

  @override
  String get gitHistoryDetailsStats => 'Cambios';

  @override
  String gitHistoryDetailsFiles(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count archivos modificados',
      one: '1 archivo modificado',
    );
    return '$_temp0';
  }

  @override
  String gitHistoryDetailsParents(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count padres',
      one: '1 padre',
    );
    return '$_temp0';
  }

  @override
  String get gitHistoryCopySha => 'Copiar SHA';

  @override
  String get gitHistoryCopiedSha => 'SHA copiado';

  @override
  String get gitHistoryCopyMessage => 'Copiar mensaje';

  @override
  String get gitHistoryCopiedMessage => 'Mensaje copiado';

  @override
  String gitHistoryFilesTouched(int additions, int deletions, int files) {
    return '$additions adiciones, $deletions eliminaciones, $files archivos';
  }

  @override
  String get pushChannelName => 'Actividad del agente';

  @override
  String get pushChannelDescription =>
      'Respuestas, errores y peticiones de tus agentes de código.';

  @override
  String get pushFallbackTitle => 'Uxnan';

  @override
  String pushTurnCompletedBody(String agent) {
    return '$agent te respondió';
  }

  @override
  String pushTurnErrorBody(String agent) {
    return '$agent reportó un error';
  }

  @override
  String pushApprovalNeededBody(String agent) {
    return '$agent necesita tu aprobación';
  }

  @override
  String pushQuestionBody(String agent) {
    return '$agent tiene una pregunta para ti';
  }

  @override
  String get settingsTitle => 'Ajustes';

  @override
  String get settingsNotificationsSection => 'Notificaciones';

  @override
  String get settingsNotificationsHint =>
      'Elige qué eventos del agente te notifican. Aplica a las notificaciones push en segundo plano y a las del dispositivo.';

  @override
  String get settingsNotificationsBackgroundOffNoGateway =>
      'El PC conectado no tiene una pasarela de push configurada, así que estas notificaciones solo llegan con Uxnan abierto.';

  @override
  String get settingsNotificationsBackgroundOffDisabled =>
      'Las notificaciones en segundo plano están desactivadas en el PC conectado, así que solo llegan con Uxnan abierto.';

  @override
  String get settingsTurnCompletedTitle => 'Respuestas';

  @override
  String get settingsTurnCompletedSubtitle =>
      'Notificarme cuando un agente termina de responder.';

  @override
  String get settingsTurnErrorTitle => 'Errores';

  @override
  String get settingsTurnErrorSubtitle =>
      'Notificarme cuando falla la ejecución de un agente.';

  @override
  String get settingsNeedsInputTitle => 'Te necesita';

  @override
  String get settingsNeedsInputSubtitle =>
      'Notificarme cuando un agente pide aprobación o me hace una pregunta.';

  @override
  String get settingsConversationSection => 'Conversación';

  @override
  String get settingsShowThinkingTitle => 'Mostrar el razonamiento del agente';

  @override
  String get settingsShowThinkingSubtitle =>
      'Muestra el razonamiento del agente en una sección colapsable.';

  @override
  String get settingsScrollOnSendTitle => 'Ir al final al enviar';

  @override
  String get settingsScrollOnSendSubtitle =>
      'Salta a tu mensaje al enviarlo, aunque hayas subido el scroll.';

  @override
  String get settingsContextIndicatorTitle => 'Indicador de contexto';

  @override
  String get settingsContextIndicatorSubtitle =>
      'Muestra el porcentaje de la ventana de contexto, el conteo de tokens, o ambos.';

  @override
  String get settingsContextIndicatorPercentage => 'Porcentaje';

  @override
  String get settingsContextIndicatorTokens => 'Tokens';

  @override
  String get settingsContextIndicatorBoth => 'Ambos';

  @override
  String get settingsGitSection => 'Control de versiones';

  @override
  String get settingsConfirmPushTitle => 'Confirmar antes de subir (push)';

  @override
  String get settingsConfirmPushSubtitle =>
      'Preguntar antes de hacer push — un push no se puede deshacer.';

  @override
  String get settingsConfirmPrTitle => 'Confirmar antes de pull request';

  @override
  String get settingsConfirmPrSubtitle =>
      'Preguntar antes de abrir un pull request.';

  @override
  String get settingsModelsSection => 'Modelos';

  @override
  String get settingsAutonomousBannerTitle => 'Banner de modo autónomo';

  @override
  String get settingsAutonomousBannerSubtitle =>
      'Muéstralo cada vez que abras una conversación con un agente autónomo.';

  @override
  String get settingsAutonomousBannerHint =>
      'Cuando está activado, un botón de cerrar descarta el banner solo por esta visita y reaparece la próxima vez que abras la conversación. Desactívalo para ocultar el banner permanentemente.';

  @override
  String get settingsAppearanceSection => 'Apariencia';

  @override
  String get settingsPersonalizationTitle => 'Personalización';

  @override
  String get settingsPersonalizationSubtitle =>
      'Tema, temas personalizados e idioma';

  @override
  String get personalizationTitle => 'Personalización';

  @override
  String get personalizationThemeSection => 'Tema';

  @override
  String get themeSystem => 'Sistema';

  @override
  String get themeLight => 'Claro';

  @override
  String get themeDark => 'Oscuro';

  @override
  String get themeCustom => 'Personalizado';

  @override
  String get personalizationCustomThemeSection => 'Tema personalizado';

  @override
  String get personalizationCustomThemeDescription =>
      'Diseña cada rol de color de Material 3, exporta a JSON o importa un tema compartido.';

  @override
  String get personalizationCustomThemeAuthor => 'Nuevo tema';

  @override
  String get personalizationCustomThemeAuthorSubtitle =>
      'Empieza desde un color semilla y ajusta cada rol';

  @override
  String get personalizationCustomThemeEdit => 'Editar tema actual';

  @override
  String get personalizationCustomThemeEditSubtitle =>
      'Ajusta los roles de color de claro y oscuro';

  @override
  String get personalizationCustomThemeReset => 'Usar el tema predeterminado';

  @override
  String get personalizationCustomThemeResetSubtitle =>
      'Descarta el tema personalizado y vuelve al tema base';

  @override
  String get customThemeEditorTitle => 'Tema personalizado';

  @override
  String get customThemeEditorLight => 'Claro';

  @override
  String get customThemeEditorDark => 'Oscuro';

  @override
  String get customThemeEditorName => 'Nombre';

  @override
  String get customThemeEditorDescription => 'Descripción';

  @override
  String get customThemeEditorNameHint => 'p. ej. Púrpura medianoche';

  @override
  String get customThemeEditorDescriptionHint => 'Opcional';

  @override
  String get customThemeEditorDeriveFromSeed => 'Derivar desde semilla';

  @override
  String get customThemeEditorSeedHint => 'Color semilla';

  @override
  String get customThemeEditorRole => 'Rol';

  @override
  String get customThemeEditorResetRole => 'Restablecer rol';

  @override
  String get customThemeEditorResetBrightness => 'Restablecer modo';

  @override
  String get customThemeEditorExport => 'Exportar';

  @override
  String get customThemeEditorImport => 'Importar';

  @override
  String get customThemeEditorSave => 'Guardar';

  @override
  String get customThemeEditorExportDialogTitle => 'JSON del tema';

  @override
  String get customThemeEditorExportDialogBody =>
      'Comparte el siguiente JSON — pégalo en cualquier dispositivo con tu cuenta para recrear el tema.';

  @override
  String get customThemeEditorImportDialogTitle => 'Importar tema';

  @override
  String get customThemeEditorImportDialogBody =>
      'Pega un JSON de tema exportado desde otro dispositivo.';

  @override
  String get customThemeEditorImportFieldHint => 'Pega aquí el JSON del tema';

  @override
  String get customThemeEditorCopied => 'JSON del tema copiado al portapapeles';

  @override
  String get customThemeEditorImported => 'Tema importado';

  @override
  String get customThemeEditorImportFailed =>
      'No se pudo importar el tema — revisa el JSON.';

  @override
  String get customThemeEditorResetConfirmTitle => '¿Restablecer tema?';

  @override
  String get customThemeEditorResetConfirmBody =>
      'Se descartará el tema personalizado actual y la app volverá al tema base.';

  @override
  String get customThemeEditorResetConfirmAction => 'Restablecer';

  @override
  String get customThemeEditorDeriveSeedTitle => 'Derivar desde semilla';

  @override
  String get customThemeEditorDeriveSeedBody =>
      'Elige un color semilla; todos los roles del modo seleccionado se regenerarán con Material 3.';

  @override
  String get customThemeEditorPickColorTitle => 'Elegir color';

  @override
  String get customThemeEditorResetRoleConfirm =>
      '¿Restablecer este rol a su valor derivado?';

  @override
  String get customThemeEditorDefaultName => 'Tema personalizado';

  @override
  String get customThemeEditorSaved => 'JSON del tema guardado';

  @override
  String get customThemeEditorSaveFailed =>
      'No se pudo guardar el JSON del tema';

  @override
  String get customThemeEditorShareFile => 'Compartir archivo';

  @override
  String get personalizationLanguageSection => 'Idioma';

  @override
  String get personalizationUseCustomThemeLabel => 'Usar tema personalizado';

  @override
  String get personalizationUseCustomThemeSubtitle =>
      'Sustituye Sistema/Claro/Oscuro por uno de tus temas guardados.';

  @override
  String get personalizationCustomThemesHeader => 'Temas personalizados';

  @override
  String get personalizationCustomThemeActiveBadge => 'Activo';

  @override
  String get personalizationCustomThemeBuiltInBadge => 'Integrado';

  @override
  String get personalizationCustomThemeExport => 'Exportar JSON';

  @override
  String get personalizationCustomThemeExportCopy => 'Copiar al portapapeles';

  @override
  String get personalizationCustomThemeExportFile => 'Guardar en archivo';

  @override
  String get personalizationCustomThemeNewDialogTitle =>
      'Nuevo tema personalizado';

  @override
  String get personalizationCustomThemeNewDialogBody =>
      'Elige un color semilla y el modo al que debe apuntar el nuevo tema.';

  @override
  String get personalizationCustomThemeDelete => 'Eliminar';

  @override
  String get personalizationCustomThemeDeleteConfirmTitle => '¿Eliminar tema?';

  @override
  String get personalizationCustomThemeDeleteConfirmBody =>
      'Esto eliminará el tema de tu biblioteca. No se puede deshacer.';

  @override
  String get personalizationCustomThemeDeleteConfirmAction => 'Eliminar';

  @override
  String get personalizationCustomThemeDeleteFailed =>
      'Los temas integrados no se pueden eliminar';

  @override
  String get personalizationCustomThemesImportAction => 'Importar tema';

  @override
  String get personalizationCustomThemesImportActionSubtitle =>
      'Pega un solo tema o una lista de temas como JSON';

  @override
  String get personalizationCustomThemesExportAllAction =>
      'Exportar todos los temas';

  @override
  String get personalizationCustomThemesExportAllActionSubtitle =>
      'Copia toda la biblioteca en un único documento JSON';

  @override
  String get personalizationCustomThemesResetAction => 'Restablecer biblioteca';

  @override
  String get personalizationCustomThemesResetActionSubtitle =>
      'Restaura los ejemplos integrados y descarta los temas creados';

  @override
  String get personalizationCustomThemesImportDialogTitle => 'Importar tema';

  @override
  String get personalizationCustomThemesImportDialogBody =>
      'Pega un JSON de tema exportado desde otro dispositivo. Puedes pegar un solo tema o un arreglo JSON para importar varios a la vez.';

  @override
  String get personalizationCustomThemesImportFieldHint =>
      'Pega aquí el JSON del tema';

  @override
  String get themeImportFromFile => 'Desde archivo';

  @override
  String get themeImportFromUrl => 'Desde URL';

  @override
  String get themeImportUrlTitle => 'Importar desde URL';

  @override
  String get themeImportUrlHint => 'https://…/tema.json';

  @override
  String get themeImportUrlFetch => 'Obtener';

  @override
  String get themeImportUrlInvalid => 'Ingresa una URL http(s):// válida.';

  @override
  String get themeImportUrlError => 'No se pudo obtener un tema de esa URL.';

  @override
  String get themeImportFileError => 'No se pudo leer ese archivo.';

  @override
  String get personalizationCustomThemesImportSuccess => 'Tema importado';

  @override
  String get personalizationCustomThemesImportPartial =>
      'Algunos temas no pudieron importarse';

  @override
  String get personalizationCustomThemesImportFailed =>
      'No se pudo importar — revisa el JSON';

  @override
  String get personalizationCustomThemesCopied =>
      'JSON del tema copiado al portapapeles';

  @override
  String get personalizationCustomThemesCopiedAll =>
      'JSON de la biblioteca copiado al portapapeles';

  @override
  String get personalizationCustomThemesSaved =>
      'JSON de la biblioteca guardado';

  @override
  String get personalizationCustomThemesSaveFailed =>
      'No se pudo guardar el JSON de la biblioteca';

  @override
  String get themeManagerTitle => 'Temas';

  @override
  String get themeManagerEmptyTitle => 'Aún no hay temas';

  @override
  String get themeManagerEmptyBody =>
      'Crea uno desde un color semilla o importa un JSON de tema.';

  @override
  String get themeBrightnessDual => 'Claro y oscuro';

  @override
  String get themeBrightnessLightOnly => 'Solo claro';

  @override
  String get themeBrightnessDarkOnly => 'Solo oscuro';

  @override
  String themeManagerSelectedCount(int count) {
    return '$count seleccionados';
  }

  @override
  String get themeManagerSelectAll => 'Seleccionar todo';

  @override
  String get themeManagerExitSelection => 'Cancelar selección';

  @override
  String get themeManagerDeleteSelectedTitle =>
      '¿Eliminar los temas seleccionados?';

  @override
  String themeManagerDeleteSelectedBody(int count) {
    return 'Esto elimina $count tema(s) de tu biblioteca. Los temas integrados se conservan y no se pueden eliminar. No se puede deshacer.';
  }

  @override
  String get themeManagerBuiltInsSkipped =>
      'Los temas integrados no se pueden eliminar y se conservaron.';

  @override
  String get themeNewSheetBody =>
      'Elige un color semilla. Generaremos un tema Material 3 completo (claro y oscuro) que podrás ajustar.';

  @override
  String get themeNewSheetCreate => 'Crear y editar';

  @override
  String get customThemeEditorAddDarkSide => 'Añadir lado oscuro';

  @override
  String get customThemeEditorAddLightSide => 'Añadir lado claro';

  @override
  String customThemeEditorSingleNote(String brightness) {
    return 'Solo está definido el lado $brightness; el otro se genera automáticamente.';
  }

  @override
  String personalizationManageThemesSubtitle(int count) {
    return '$count guardados';
  }

  @override
  String get languageSystemDefault => 'Predeterminado del sistema';

  @override
  String get appVersionStage => 'ALPHA';

  @override
  String get actionEnterCode => 'Ingresar un código';

  @override
  String get manualCodeTitle => 'Emparejar con código';

  @override
  String get manualCodeIntro =>
      'En tu PC, el bridge muestra un host y un código corto de emparejamiento. Ingrésalos aquí para emparejar sin escanear un QR.';

  @override
  String get manualCodeHostLabel => 'Host del bridge';

  @override
  String get manualCodeHostHint => '192.168.1.100:19850';

  @override
  String get manualCodeCodeLabel => 'Código de emparejamiento';

  @override
  String get manualCodeCodeHint => 'ej. 7Q4K2F9P';

  @override
  String get manualCodeConnect => 'Emparejar';

  @override
  String get manualCodeConnecting => 'Resolviendo código…';

  @override
  String get manualCodeFormTitle => 'Datos del bridge';

  @override
  String get manualCodeBrowse => 'Buscar bridges cercanos';

  @override
  String get manualCodeBrowseHint =>
      'Encuentra un bridge en tu Wi-Fi automáticamente';

  @override
  String get bridgeDiscoveryTitle => 'Bridges cercanos';

  @override
  String get bridgeDiscoverySearching => 'Buscando en tu red…';

  @override
  String get bridgeDiscoveryEmpty =>
      'Aún no se encontraron bridges. Asegúrate de que el bridge corre en la misma red Wi-Fi, o escribe el host abajo.';

  @override
  String get manualCodeErrorInvalidInput =>
      'Ingresa el host del bridge y el código de emparejamiento.';

  @override
  String get manualCodeErrorNetwork =>
      'No se pudo contactar al bridge en ninguna de las direcciones probadas. Si tu PC está en Tailscale, ingresa su dirección 100.x; si están en la misma red Wi-Fi, usa su IP de red local. Una vez emparejado, la conexión también puede usar el relay como respaldo.';

  @override
  String get manualCodeErrorInvalidCode =>
      'El código es incorrecto o expiró. Genera uno nuevo en tu PC.';

  @override
  String get manualCodeErrorRateLimited =>
      'Demasiados intentos. Espera un momento e inténtalo de nuevo.';

  @override
  String get manualCodeErrorServer =>
      'El bridge no pudo completar el emparejamiento. Inténtalo de nuevo.';

  @override
  String get manualCodeErrorPayload =>
      'El bridge envió una respuesta de emparejamiento inválida.';

  @override
  String get gitRevertLast => 'Revertir último commit';

  @override
  String get gitRevertConfirmTitle => '¿Revertir el último commit?';

  @override
  String get gitRevertConfirmBody =>
      'Crea un nuevo commit que deshace el último. Conserva el historial (a diferencia de Deshacer commit). Puedes empujarlo como cualquier commit.';

  @override
  String get gitRevertSuccess => 'Último commit revertido';

  @override
  String get gitRemoveWorktree => 'Eliminar worktree';

  @override
  String get gitRemoveWorktreeConfirmTitle => '¿Eliminar este worktree?';

  @override
  String get gitRemoveWorktreeConfirmBody =>
      'Borra la carpeta worktree que respalda esta conversación (la rama se conserva). El espacio de trabajo de la conversación dejará de existir.';

  @override
  String get gitRemoveWorktreeForceTitle => 'El worktree tiene cambios';

  @override
  String get gitRemoveWorktreeForceBody =>
      'El worktree tiene cambios sin confirmar o sin seguimiento. ¿Forzar la eliminación y perderlos?';

  @override
  String get gitForceRemove => 'Forzar eliminación';

  @override
  String get gitDeleteBranch => 'Eliminar rama';

  @override
  String get gitDeleteBranchConfirmTitle => '¿Eliminar rama?';

  @override
  String gitDeleteBranchConfirmBody(String branch) {
    return '¿Eliminar la rama local \"$branch\"?';
  }

  @override
  String get gitDeleteBranchForceTitle => 'Rama no fusionada';

  @override
  String gitDeleteBranchForceBody(String branch) {
    return '\"$branch\" no está completamente fusionada. ¿Forzar la eliminación y perder sus commits no fusionados?';
  }

  @override
  String get gitForceDelete => 'Forzar eliminación';

  @override
  String get conversationCwdMissing =>
      'La carpeta de esta conversación ya no existe. Reconéctate o elimínala.';

  @override
  String get conversationAutonomousMode =>
      'Este agente corre en modo autónomo: actúa y edita sin pedir aprobación primero.';

  @override
  String get conversationAutonomousModeDismiss => 'Descartar';

  @override
  String get fileBrowserTitle => 'Archivos';

  @override
  String get fileBrowserSearch => 'Buscar archivos';

  @override
  String get fileBrowserSearchHint => 'Buscar archivos en este proyecto';

  @override
  String get fileBrowserSearchEmpty => 'No hay archivos coincidentes';

  @override
  String get fileBrowserSearchFailed => 'No se pudieron buscar archivos';

  @override
  String get fileBrowserShowExtensions => 'Mostrar extensiones de archivo';

  @override
  String get fileBrowserShowHidden => 'Mostrar archivos ocultos';

  @override
  String get fileBrowserShowDetails => 'Mostrar detalles del archivo';

  @override
  String get fileBrowserCompactRows => 'Filas compactas';

  @override
  String get fileBrowserCollapseAll => 'Contraer todas las carpetas';

  @override
  String get fileBrowserCopyPath => 'Copiar ruta del workspace';

  @override
  String get fileBrowserPathCopied => 'Ruta del workspace copiada';

  @override
  String get fileBrowserEmpty => 'Esta carpeta está vacía';

  @override
  String get fileBrowserEmptyTitle => 'Nada por aquí';

  @override
  String get fileBrowserLoadFailed => 'No se pudo cargar el workspace';

  @override
  String get fileBrowserOpenTooltip => 'Explorar archivos';

  @override
  String get fileViewerViewSource => 'Ver código fuente';

  @override
  String get fileViewerViewPreview => 'Ver vista previa';

  @override
  String get fileViewerShowDiff => 'Mostrar diff';

  @override
  String get fileViewerHideDiff => 'Ocultar diff';

  @override
  String fileViewerLinkCopied(String href) {
    return 'Enlace copiado: $href';
  }

  @override
  String get fileViewerBinaryTitle => 'Archivo binario';

  @override
  String get fileViewerBinaryBody =>
      'Los archivos binarios no se pueden previsualizar en el teléfono. Descárgalo a tu PC para inspeccionarlo.';

  @override
  String get fileViewerLoadFailed => 'No se pudo abrir este archivo';

  @override
  String get fileViewerMediaUnavailable =>
      'Los datos de la vista previa no están disponibles. Desliza hacia abajo para intentar cargarlos de nuevo.';

  @override
  String get fileViewerPdfInvalid =>
      'El bridge no devolvió los bytes originales del PDF. Actualiza o reinicia el bridge y vuelve a intentarlo.';

  @override
  String get markdownAlertNote => 'Nota';

  @override
  String get markdownAlertTip => 'Consejo';

  @override
  String get markdownAlertImportant => 'Importante';

  @override
  String get markdownAlertWarning => 'Advertencia';

  @override
  String get markdownAlertCaution => 'Precaución';

  @override
  String get markdownDetails => 'Detalles';

  @override
  String get fileViewerModePreview => 'Vista previa';

  @override
  String get fileViewerModeSource => 'Fuente';

  @override
  String get fileViewerEdit => 'Editar archivo';

  @override
  String get fileViewerSave => 'Guardar';

  @override
  String get fileViewerSaved => 'Archivo guardado';

  @override
  String fileViewerSaveFailed(String error) {
    return 'No se pudo guardar este archivo: $error';
  }

  @override
  String get fileViewerDiscardTitle => '¿Descartar cambios?';

  @override
  String get fileViewerDiscardBody =>
      'Tus cambios en este archivo no se han guardado. ¿Descartarlos?';

  @override
  String get fileViewerDiscard => 'Descartar';

  @override
  String get fileViewerKeepEditing => 'Seguir editando';

  @override
  String get settingsUpdatesSection => 'Actualizaciones';

  @override
  String get updateCheckTitle => 'Buscar actualizaciones';

  @override
  String get updateCheckSubtitle =>
      'Comprueba si hay una versión más reciente de Uxnan.';

  @override
  String get updateCheckAction => 'Buscar ahora';

  @override
  String get updateStatusChecking => 'Buscando actualizaciones…';

  @override
  String get updateStatusUpToDate => 'Tienes la última versión.';

  @override
  String get updateStatusUnsupported =>
      'Las actualizaciones dentro de la app no están disponibles para esta versión.';

  @override
  String get updateStatusError =>
      'No se pudo buscar actualizaciones. Inténtalo más tarde.';

  @override
  String get updateAvailableTitle => 'Actualización disponible';

  @override
  String get updateAvailableBody =>
      'Hay una nueva versión de Uxnan lista para instalar.';

  @override
  String updateAvailableBodyVersion(String version) {
    return 'Uxnan $version está lista para instalar.';
  }

  @override
  String get updateAction => 'Actualizar';

  @override
  String get updateActionStarting => 'Iniciando…';

  @override
  String get updateDismissAction => 'Ahora no';

  @override
  String get bridgeUpdateTitle => 'Actualización del bridge disponible';

  @override
  String get bridgeUpdateBody =>
      'El bridge de Uxnan en tu PC está desactualizado. Actualízalo en tu computadora para obtener las últimas mejoras y correcciones.';

  @override
  String bridgeUpdateBodyVersion(String version) {
    return 'Hay un bridge más reciente ($version) disponible. Actualízalo en tu computadora para obtener las últimas mejoras y correcciones.';
  }

  @override
  String bridgeUpdateBodyApply(String version) {
    return '$version está disponible. Actualiza el bridge desde aquí: instala la nueva versión y se reinicia, nunca con un turno en curso.';
  }

  @override
  String get bridgeUpdateOlder =>
      'El bridge de tu PC es más antiguo que esta app. Actualízalo en tu computadora para usar todo lo que ofrece esta versión.';

  @override
  String get bridgeUpdateAction => 'Actualizar';

  @override
  String get bridgeCheckNowAction => 'Buscar un bridge más reciente';

  @override
  String get bridgeUpdatingTitle => 'Actualizando el bridge';

  @override
  String bridgeUpdatingBody(String version) {
    return 'Instalando $version. Tu PC se reconecta en un momento.';
  }

  @override
  String get bridgeUpdateFailedTitle => 'El bridge no pudo actualizarse';

  @override
  String get bridgeUpdateRunOnPc => 'O ejecuta esto en tu PC:';

  @override
  String bridgeUpdatedSnack(String version) {
    return 'El bridge ya es la versión $version';
  }

  @override
  String get settingsUpdatesBridgeGroup => 'Bridge en tu PC';

  @override
  String get bridgeVersionTitle => 'Bridge de Uxnan';

  @override
  String get bridgeVersionNotConnected =>
      'Conéctate a tu PC para ver su bridge';

  @override
  String bridgeVersionUpToDate(String version) {
    return '$version · al día';
  }

  @override
  String bridgeVersionAvailable(String current, String latest) {
    return '$current · $latest está disponible';
  }

  @override
  String bridgeVersionOlder(String version) {
    return '$version · más antiguo que esta app — actualízalo en tu PC';
  }

  @override
  String bridgeVersionUpdating(String version) {
    return 'Actualizando a $version…';
  }

  @override
  String bridgeVersionFailed(String version) {
    return '$version · la última actualización falló';
  }

  @override
  String get agentUpdatesGroup => 'Agentes en tu PC';

  @override
  String get agentUpdatesCheck => 'Buscar versiones nuevas';

  @override
  String agentUpdateOnPc(String current, String latest) {
    return '$current · $latest está disponible — actualízalo en tu PC';
  }

  @override
  String get bridgeUpdateDismiss => 'Descartar';

  @override
  String get updateWhatsNewLabel => 'Novedades';

  @override
  String get updateCurrentVersionTitle => 'Versión actual';

  @override
  String get updateDownloadAction => 'Descargar';

  @override
  String get updateInstallAction => 'Instalar ahora';

  @override
  String get updateStatusDownloading => 'Descargando actualización…';

  @override
  String updateStatusDownloadingPercent(int percent) {
    return 'Descargando actualización… $percent%';
  }

  @override
  String get updateStatusDownloaded =>
      'Actualización descargada — lista para instalar.';

  @override
  String get updateStatusInstalling => 'Instalando actualización…';

  @override
  String get updateIntervalSectionTitle => 'Buscar automáticamente';

  @override
  String get updateIntervalEveryLaunch => 'En cada inicio';

  @override
  String get updateIntervalEvery6h => 'Cada 6 horas';

  @override
  String get updateIntervalEvery12h => 'Cada 12 horas';

  @override
  String get updateIntervalEvery24h => 'Cada día';

  @override
  String get updateIntervalEvery48h => 'Cada 2 días';

  @override
  String get updateIntervalWeekly => 'Cada semana';

  @override
  String get updateIntervalMonthly => 'Cada mes';

  @override
  String get settingsNotificationsNavSubtitle =>
      'Respuestas, errores y entrega';

  @override
  String get settingsConversationNavSubtitle =>
      'Razonamiento, modelos, contexto y plantillas';

  @override
  String get settingsModelsNavSubtitle => 'Opciones del selector de modelos';

  @override
  String get settingsGitNavSubtitle => 'Confirmaciones de push y pull request';

  @override
  String get settingsUpdatesNavSubtitle =>
      'Versión, programación de búsqueda e instalación';

  @override
  String get settingsAboutSection => 'Acerca de';

  @override
  String get settingsAboutTitle => 'Acerca de Uxnan';

  @override
  String get settingsAboutSubtitle =>
      'Información de la app y del desarrollador';

  @override
  String get settingsLicensesTitle => 'Licencias de código abierto';

  @override
  String get settingsLicensesSubtitle => 'Paquetes de terceros que usa Uxnan';

  @override
  String get aboutDescription =>
      'Controla tus agentes de código de la PC desde tu teléfono, con cifrado de extremo a extremo.';

  @override
  String get aboutDeveloperSection => 'Desarrollador';

  @override
  String get aboutSourceCodeTitle => 'Código fuente';

  @override
  String get aboutSourceCodeSubtitle => 'Ver el proyecto en GitHub';

  @override
  String get aboutLegalSection => 'Legal';

  @override
  String aboutVersionLabel(String version) {
    return 'Versión $version';
  }

  @override
  String get licensesEmpty => 'No se encontraron licencias.';

  @override
  String licenseCountLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count licencias',
      one: '1 licencia',
    );
    return '$_temp0';
  }

  @override
  String get settingsGeneralSection => 'General';

  @override
  String get settingsWorkspaceSection => 'Espacio de trabajo';

  @override
  String get settingsSystemSection => 'Sistema';

  @override
  String get settingsConversationAgentsGroup => 'Agentes';

  @override
  String get settingsConversationPiGroup => 'Agentes autónomos';

  @override
  String get settingsConversationChatGroup => 'Conversación';

  @override
  String get settingsNotificationsEventsGroup => 'Eventos del agente';

  @override
  String get settingsGitConfirmationsGroup => 'Confirmaciones';

  @override
  String get settingsUpdatesVersionGroup => 'Versión';

  @override
  String get conversationCompactionTitle => 'Contexto compactado';

  @override
  String get conversationCompactionManual =>
      'Pediste al agente que resumiera el contexto anterior.';

  @override
  String get conversationCompactionThreshold =>
      'El contexto anterior se resumió al alcanzar el límite del agente.';

  @override
  String get conversationCompactionOverflow =>
      'El contexto anterior se resumió al superar la ventana disponible.';

  @override
  String get conversationCompactionAutomatic =>
      'El contexto anterior se resumió automáticamente.';

  @override
  String get conversationCompactionUnknown =>
      'Los mensajes anteriores se resumieron para liberar contexto.';

  @override
  String conversationCompactionTokens(String before, String after) {
    return 'El contexto se redujo de $before a cerca de $after tokens.';
  }

  @override
  String get conversationShowWork => 'Ver el trabajo';

  @override
  String conversationWorkedFor(String time) {
    return 'Trabajó $time';
  }

  @override
  String get licensesError => 'No se pudieron cargar las licencias.';

  @override
  String get spendTitle => 'Lo que gastaron tus agentes';

  @override
  String spendPeriodDays(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days días',
      one: '1 día',
    );
    return '$_temp0';
  }

  @override
  String get spendMetricCost => 'Costo';

  @override
  String get spendMetricTokens => 'Tokens';

  @override
  String get spendReading => 'Leyendo el historial de tus agentes…';

  @override
  String get spendNoData =>
      'Conéctate a un PC para ver lo que gastaron sus agentes — su bridge lee cada sesión que registraron, chats y terminal por igual.';

  @override
  String get spendEmpty => 'Nada gastado en este periodo.';

  @override
  String get spendChartLabel => 'Gasto por día, apilado por agente';

  @override
  String get spendTokensNoPrice => 'Tokens — sin precio conocido';

  @override
  String get spendCostEstimated => 'Facturado más lo estimado a precios de API';

  @override
  String get spendCostBilled => 'Tal como lo facturaron los proveedores';

  @override
  String get spendTokensTotal => 'Tokens leídos y escritos';

  @override
  String spendResponses(int count, String formatted) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$formatted respuestas',
      one: '1 respuesta',
    );
    return '$_temp0';
  }

  @override
  String spendTokensInline(String tokens) {
    return '$tokens tokens';
  }

  @override
  String spendCachedShare(int pct) {
    return '$pct% desde caché';
  }

  @override
  String spendUnpriced(String tokens) {
    return '$tokens tokens sin precio conocido';
  }

  @override
  String get spendNothingThatDay => 'Nada ese día';

  @override
  String get spendDayTotal => 'Total';

  @override
  String get spendNoPrice => 'Sin precio';

  @override
  String get spendTopModels => 'Modelos principales';

  @override
  String get spendEstimateNote =>
      'Cuando un CLI no registra lo facturado, el costo se estima con los precios públicos de API del proveedor; un plan de suscripción paga una cuota fija.';

  @override
  String profileAgentFigures(String conversations, String messages) {
    return '$conversations chats · $messages mensajes';
  }

  @override
  String get profileAvatarTitle => 'Foto de perfil';

  @override
  String get profilePcsTitle => 'Tus PCs';

  @override
  String get profilePcOnline => 'Conectado ahora';

  @override
  String profilePcSpent30(String amount) {
    return '$amount en 30 días';
  }

  @override
  String get usageLimitsTitle => 'Límites del plan';

  @override
  String usageLimitsFrom(String pc) {
    return 'Como los lee $pc ahora';
  }

  @override
  String get usageNoWindow =>
      'Esta cuenta no reporta ninguna ventana de límite.';

  @override
  String get usagePaceOk => 'A buen ritmo';

  @override
  String usagePaceRunsOut(String duration) {
    return 'A este ritmo llegas al límite en $duration';
  }

  @override
  String usageResetsAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count reinicios disponibles',
      one: '1 reinicio disponible',
    );
    return '$_temp0';
  }

  @override
  String usageResetExpires(String date) {
    return 'el próximo vence el $date';
  }

  @override
  String get usageResetEntry => 'Reinicio';

  @override
  String usageResetEntryExpires(String date) {
    return 'vence el $date';
  }

  @override
  String usageRedeemInCli(String cli, String command) {
    return 'Usa uno en $cli con $command.';
  }

  @override
  String get usageRedeemAction => 'Canjear';

  @override
  String get usageRedeemTitle => '¿Canjear un reinicio?';

  @override
  String usageRedeemBody(int remaining) {
    String _temp0 = intl.Intl.pluralLogic(
      remaining,
      locale: localeName,
      other: 'Tu límite vuelve a cero ahora. Te quedarán $remaining reinicios.',
      one: 'Tu límite vuelve a cero ahora. Te quedará 1 reinicio.',
      zero: 'Tu límite vuelve a cero ahora. Es tu último reinicio.',
    );
    return '$_temp0';
  }

  @override
  String get usageAccountSubscription => 'Suscripción';

  @override
  String get usageAccountPayAsYouGo => 'Pago por uso';

  @override
  String get usageAccountFree => 'Gratis';

  @override
  String get usageAccountTeam => 'Equipo';

  @override
  String get usageAccountEnterprise => 'Empresa';

  @override
  String questionStep(int n, int total) {
    return '$n de $total';
  }

  @override
  String get questionNext => 'Siguiente';

  @override
  String get questionBack => 'Pregunta anterior';

  @override
  String get queuedMessageSendNow => 'Enviar ahora';

  @override
  String get queuedSendNowStopping => 'Detener al agente y enviar esto ahora';

  @override
  String get composerAttachFile => 'Archivo';

  @override
  String composerFilesLimit(int count) {
    return 'Un mensaje lleva hasta $count archivos.';
  }

  @override
  String composerFileTooLarge(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Se omitieron $count archivos: pesan más de 20 MB.',
      one: 'Se omitió un archivo: pesa más de 20 MB.',
    );
    return '$_temp0';
  }

  @override
  String composerPlanLine(String plan, String window, int percent) {
    return '$plan · $window $percent% usado';
  }

  @override
  String get relayFailureBridgeOffline =>
      'Tu PC está sin conexión o su bridge está detenido.';

  @override
  String get relayFailureNotPaired =>
      'Este teléfono ya no está emparejado con la PC: vuelve a emparejarlo.';

  @override
  String get relayFailureFull =>
      'Hay demasiados teléfonos conectados a través del relay.';

  @override
  String get relayFailureUnreachable => 'No se puede llegar a tu relay.';

  @override
  String deviceNoRemoteRoute(String device) {
    return 'No se puede llegar a $device desde esta red: su acceso remoto está apagado. Enciéndelo desde la PC, o desde aquí la próxima vez que estés en la misma red.';
  }

  @override
  String get remoteAccessHintTitle => 'Llega a esta PC fuera de casa';

  @override
  String get remoteAccessHintSetUpBody =>
      'Configura el acceso remoto para seguir llegando a esta PC cuando no estés en casa.';

  @override
  String get remoteAccessHintTurnOnBody =>
      'El acceso remoto está apagado en esta PC. Enciéndelo para seguir llegando a ella cuando no estés en casa.';

  @override
  String get remoteAccessHintSetUpAction => 'Configurar';

  @override
  String get remoteAccessHintTurnOnAction => 'Encender';

  @override
  String get remoteAccessHintDismiss => 'No volver a sugerir';

  @override
  String get remoteAccessTitle => 'Acceso remoto';

  @override
  String get remoteAccessIntro =>
      'Tres formas de llegar a esta PC desde tu teléfono:';

  @override
  String get remoteAccessSameNetworkTitle => 'Misma red';

  @override
  String get remoteAccessSameNetworkBody =>
      'Ya funciona, no hay nada que configurar.';

  @override
  String get remoteAccessTailscaleTitle => 'Tailscale';

  @override
  String get remoteAccessTailscaleBody =>
      'Funciona automáticamente si está en este teléfono y en la PC.';

  @override
  String get remoteAccessRelayTitle => 'Tu propio relay';

  @override
  String get remoteAccessRelayBody =>
      'Funciona desde cualquier red. Necesita una cuenta gratuita de Cloudflare.';

  @override
  String get relaySetUpAction => 'Configurar tu relay';

  @override
  String get relayConnectToManage =>
      'Conéctate a esta PC para configurar o administrar su relay.';

  @override
  String get relayYourRelay => 'Tu relay';

  @override
  String get relayStateConnected => 'Conectado';

  @override
  String get relayStateConnecting => 'Conectando…';

  @override
  String get relayStateError => 'Con problemas';

  @override
  String get relayStateOn => 'Activado';

  @override
  String get relayStateOff => 'Apagado';

  @override
  String relayPhonesConnected(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count teléfonos conectados a través de él',
      one: '1 teléfono conectado a través de él',
      zero: 'Ningún teléfono conectado a través de él',
    );
    return '$_temp0';
  }

  @override
  String get relayEnabledTitle => 'Llegar a esta PC desde cualquier red';

  @override
  String get relayEnabledSubtitle =>
      'Los teléfonos fuera de casa se conectan a través de tu relay.';

  @override
  String get relaySwitchPendingOn =>
      'Se activará cuando la PC vuelva a estar al alcance.';

  @override
  String get relaySwitchPendingOff =>
      'Se desactivará cuando la PC vuelva a estar al alcance.';

  @override
  String get relaySwitchKept =>
      'Guardado. Tu PC lo recibirá la próxima vez que esté al alcance.';

  @override
  String get relayUpdateTitle => 'Actualizar relay';

  @override
  String relayUpdateSubtitle(String version) {
    return 'La versión $version está disponible';
  }

  @override
  String get relayUpdating => 'Actualizando tu relay…';

  @override
  String get relayUpdated => 'Tu relay está actualizado.';

  @override
  String get relayRotateTitle => 'Nueva dirección';

  @override
  String get relayRotateSubtitle => 'La dirección actual deja de funcionar.';

  @override
  String get relayRotateConfirmTitle =>
      '¿Darle a tu relay una dirección nueva?';

  @override
  String get relayRotateConfirmBody =>
      'La dirección actual deja de funcionar de inmediato. Un teléfono que está fuera de casa vuelve a conectarse después de conectarse a esta PC en tu red de casa.';

  @override
  String get relayRotateConfirm => 'Nueva dirección';

  @override
  String get relayRotated => 'Tu relay tiene una dirección nueva.';

  @override
  String get relayRemoveTitle => 'Quitar relay';

  @override
  String get relayRemoveSubtitle =>
      'Así los teléfonos solo llegan a esta PC en la misma red o por Tailscale.';

  @override
  String get relayRemoveConfirmTitle => '¿Quitar tu relay?';

  @override
  String get relayRemoveConfirmBody =>
      'Los teléfonos fuera de casa no podrán llegar a esta PC hasta que vuelvas a configurar un relay.';

  @override
  String get relayRemoveDeleteWorker =>
      'También eliminarlo de tu cuenta de Cloudflare';

  @override
  String get relayRemoveConfirm => 'Quitar';

  @override
  String get relayRemoving => 'Quitando tu relay…';

  @override
  String get relayRemoved => 'Relay quitado.';

  @override
  String get relayTokenTitle => 'Token de API de Cloudflare';

  @override
  String get relayTokenBody =>
      'Tu PC necesita el token para esto. Viaja cifrado de extremo a extremo hasta tu PC y nunca se guarda en este teléfono.';

  @override
  String get relayTokenLabel => 'Token de API';

  @override
  String get relayTokenShow => 'Mostrar token';

  @override
  String get relayTokenHide => 'Ocultar token';

  @override
  String get relayRememberToken => 'Recordar el token en la PC';

  @override
  String get relayRememberTokenHint =>
      'Se guarda en el llavero del sistema de la PC, así actualizar o quitar el relay no lo vuelve a pedir.';

  @override
  String get relayTokenContinue => 'Continuar';

  @override
  String get relayActionNoAnswer => 'Tu PC no respondió. Inténtalo de nuevo.';

  @override
  String get relaySetupTitle => 'Configura tu relay';

  @override
  String get relaySetupIntro =>
      'Tu PC despliega un pequeño relay en tu propia cuenta gratuita de Cloudflare. Así este teléfono llega a tu PC desde cualquier red, con cifrado de extremo a extremo: el relay solo ve sobres sellados.';

  @override
  String get relaySetupStepToken => 'Crea un token de API';

  @override
  String get relaySetupStepTokenBody =>
      'En Cloudflare, abre API Tokens, elige Create Token y usa la plantilla “Edit Cloudflare Workers”.';

  @override
  String get relaySetupOpenCloudflare =>
      'Abrir los tokens de API de Cloudflare';

  @override
  String get relaySetupStepAccount => 'Copia tu ID de cuenta';

  @override
  String get relaySetupStepAccountBody =>
      'Es el código largo después de dash.cloudflare.com/ en la barra de direcciones cuando inicias sesión, y también aparece en la vista general de Workers & Pages.';

  @override
  String get relaySetupAccountLabel => 'ID de cuenta';

  @override
  String get relaySetupAccountHint => '32 letras y números';

  @override
  String get relaySetupMissingFields => 'Ingresa el ID de cuenta y el token.';

  @override
  String get relaySetupDeploy => 'Desplegar relay';

  @override
  String get relaySetupDeploying => 'Desplegando…';

  @override
  String get relaySetupDeployingHint =>
      'Puede tardar hasta un minuto. Mantén la app abierta.';

  @override
  String get relaySetupDone => 'Tu relay está listo.';

  @override
  String get pcRelaySameNetworkUnreachable =>
      'En la misma Wi-Fi, pero la PC no respondió directamente (la red puede aislar los dispositivos): usando tu relay.';

  @override
  String get conversationViewAnnotate => 'Anotar';

  @override
  String get conversationViewStopAnnotating => 'Dejar de anotar';

  @override
  String get conversationViewExpand => 'Expandir vista';

  @override
  String get conversationViewLinkTitle => '¿Abrir enlace?';

  @override
  String get conversationViewLinkCancel => 'Cancelar';

  @override
  String get conversationViewLinkOpen => 'Abrir';

  @override
  String get conversationViewAddedToComposer =>
      'Se agregó al compositor de la conversación';

  @override
  String conversationViewNotesCount(int count) {
    return '$count notas';
  }

  @override
  String get conversationViewAddToMessage => 'Añadir al mensaje';

  @override
  String get conversationViewDiscardNotes => 'Descartar notas';

  @override
  String conversationViewNote(int n) {
    return 'Nota $n';
  }

  @override
  String get conversationViewDelete => 'Eliminar';

  @override
  String get conversationViewSaveNote => 'Guardar nota';

  @override
  String get conversationViewCouldNotLoadRetry =>
      'No se pudo cargar la vista · Reintentar';

  @override
  String get conversationViewLoadInteractive => 'Cargar vista interactiva';

  @override
  String get conversationWorkLogOffline =>
      'Los pasos se cargan cuando tu computadora esté conectada.';

  @override
  String get conversationWorkLogLoadFailed =>
      'No se pudieron cargar los pasos.';

  @override
  String get conversationWorkLogMore => 'Mostrar más pasos';

  @override
  String conversationWorkCommands(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count comandos',
      one: '1 comando',
    );
    return '$_temp0';
  }

  @override
  String conversationWorkTools(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count herramientas',
      one: '1 herramienta',
    );
    return '$_temp0';
  }

  @override
  String conversationWorkFailed(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count con error',
      one: '1 con error',
    );
    return '$_temp0';
  }

  @override
  String conversationEditedFile(String file) {
    return 'Editó $file';
  }

  @override
  String get conversationStepFullOutput => 'Ver salida completa';

  @override
  String conversationStepOutputTail(int shown, int total) {
    final intl.NumberFormat shownNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String shownString = shownNumberFormat.format(shown);
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);

    return 'Últimos $shownString de $totalString caracteres';
  }

  @override
  String conversationDiffMoreLines(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count líneas más',
      one: '1 línea más',
    );
    return '$_temp0';
  }

  @override
  String get turnDetailCommandTitle => 'Comando';

  @override
  String get turnDetailOutputHeader => 'Salida';

  @override
  String turnDetailExitCode(int code) {
    return 'Código de salida $code';
  }

  @override
  String get turnDetailInputHeader => 'Entrada';

  @override
  String get turnDetailResultHeader => 'Resultado';

  @override
  String turnDetailEditHeader(int index, int total) {
    return 'Edición $index de $total';
  }

  @override
  String get turnDetailOffline => 'Conéctate a tu computadora para ver esto.';

  @override
  String get turnDetailTooLarge =>
      'Es demasiado grande para enviarlo a tu teléfono.';

  @override
  String get turnDetailFailed => 'No se pudo cargar.';

  @override
  String get turnDetailEmpty => 'No hay nada que mostrar.';

  @override
  String get turnDetailCopied => 'Copiado al portapapeles';

  @override
  String get spacesOtherConversations => 'Otras conversaciones';

  @override
  String get catalogTitle => 'Conversaciones';

  @override
  String get catalogSearchHint => 'Buscar en títulos y en lo que se dijo';

  @override
  String get catalogScopeProject => 'Este proyecto';

  @override
  String get catalogScopeAll => 'Todas';

  @override
  String get catalogFilterAgent => 'Agente';

  @override
  String get catalogAnyAgent => 'Cualquier agente';

  @override
  String get catalogFilterState => 'Estado';

  @override
  String get catalogStateAny => 'Cualquier estado';

  @override
  String get catalogStateWorking => 'Trabajando';

  @override
  String get catalogStateNeedsYou => 'Te necesita';

  @override
  String get catalogStateDone => 'Terminó, sin leer';

  @override
  String get catalogStateIdle => 'En reposo';

  @override
  String get catalogFilterOrigin => 'Origen';

  @override
  String get catalogOriginAny => 'Iniciada en cualquier lugar';

  @override
  String get catalogOriginPhone => 'Iniciada en un teléfono';

  @override
  String get catalogOriginDesktop => 'Iniciada en el escritorio';

  @override
  String get catalogFilterArchived => 'Archivadas';

  @override
  String get catalogClosed => 'Cerrada';

  @override
  String get catalogGroupToday => 'Hoy';

  @override
  String get catalogGroupWeek => 'Esta semana';

  @override
  String get catalogGroupEarlier => 'Antes';

  @override
  String get catalogTitlesSection => 'Títulos';

  @override
  String get catalogContentSection => 'En lo que se dijo';

  @override
  String get catalogSearching => 'Buscando en el PC…';

  @override
  String get catalogLoadMore => 'Buscar en más conversaciones';

  @override
  String get catalogNoResults => 'Nada coincide';

  @override
  String get catalogViewConversations => 'Conversaciones';

  @override
  String get catalogViewSessions => 'Sesiones de agentes';

  @override
  String get catalogSessionsSearchHint => 'Buscar sesiones por título';

  @override
  String get catalogSessionsEmpty =>
      'No hay sesiones de agentes fuera de Uxnan en esta carpeta';

  @override
  String get catalogSessionsLoadFailed =>
      'No se pudieron listar las sesiones de agentes de esta carpeta';

  @override
  String newThreadSessionsLink(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sesiones de agentes en esta carpeta fuera de Uxnan',
      one: '1 sesión de agente en esta carpeta fuera de Uxnan',
    );
    return '$_temp0';
  }

  @override
  String get catalogContentUnavailable =>
      'Actualiza el bridge del PC para buscar en lo que se dijo. Los títulos se buscan aquí.';

  @override
  String get catalogContentOffline =>
      'Conéctate a este PC para buscar en lo que se dijo. Los títulos se buscan aquí.';

  @override
  String get catalogSearchFailed => 'No se pudo buscar en el PC';

  @override
  String get catalogMatchYou => 'Tú';

  @override
  String get newThreadRecent => 'Recientes en esta carpeta';

  @override
  String newThreadSeeAll(int count) {
    return 'Ver todas las conversaciones ($count)';
  }

  @override
  String get newThreadContinueFrom => 'Continuar desde…';

  @override
  String newThreadContinuingFrom(String title) {
    return 'Continúa «$title»';
  }

  @override
  String get newThreadContinueFromPick => 'Continuar desde una conversación';

  @override
  String get newThreadContinueFromClear => 'Empezar de cero';

  @override
  String get transferAction => 'Continuar con otro agente…';

  @override
  String get transferSheetTitle => 'Continuar con otro agente';

  @override
  String get transferSheetHint =>
      'Se crea una conversación nueva para el agente que elijas, con el contexto de esta. Esta queda como está.';

  @override
  String get transferStrategy => 'Qué llevar';

  @override
  String get transferStrategySelection => 'Contexto seleccionado';

  @override
  String get transferStrategySelectionHint =>
      'La petición inicial, los últimos intercambios completos y los anteriores acortados — elegidos por el PC, nunca resumidos.';

  @override
  String get transferStrategyReference => 'Solo una referencia';

  @override
  String get transferStrategyReferenceHint =>
      'Solo el título, la petición inicial y el último intercambio: el agente nuevo empieza de cero.';

  @override
  String get transferStrategyFork => 'Copia completa';

  @override
  String get transferStrategyForkHint =>
      'Todo el historial se copia en la conversación nueva, y su agente recibe el contexto seleccionado.';

  @override
  String get transferMessage => 'Primer mensaje (opcional)';

  @override
  String get transferMessageHint =>
      'Déjalo vacío para escribirlo en la conversación nueva';

  @override
  String get transferConfirm => 'Continuar';

  @override
  String get transferFailed => 'No se pudo continuar la conversación';

  @override
  String get transferNeedsBridge =>
      'Actualiza el bridge del PC para continuar conversaciones con otro agente.';

  @override
  String transferOriginTitle(String title) {
    return 'Continúa «$title»';
  }

  @override
  String transferOriginFacts(String agent, String tokens) {
    return '$agent · ~$tokens tokens de contexto';
  }

  @override
  String get transferStatusPending => 'Va con tu primer mensaje';

  @override
  String get transferStatusSent => 'Enviado — esperando al agente';

  @override
  String get transferStatusDelivered => 'Entregado';

  @override
  String get transferStatusUnverifiable =>
      'Sin confirmar — va de nuevo con tu siguiente mensaje';

  @override
  String get transferOpenSource => 'Abrir la original';

  @override
  String get transferSourceGone => 'La original se borró';

  @override
  String get transferViewContext => 'Ver lo que se llevó';

  @override
  String get transferContextTitle => 'Lo que recibió el agente';

  @override
  String get transferContextFailed => 'No se pudo leer del PC';

  @override
  String get continuationsTitle => 'Esta conversación sigue';

  @override
  String continuationLine(String agent, String title) {
    return '$agent — «$title»';
  }

  @override
  String get transferStrategySelectionShort => 'Selección';

  @override
  String get transferStrategyReferenceShort => 'Referencia';

  @override
  String get transferStrategyForkShort => 'Copia completa';

  @override
  String attachmentChipImage(String name) {
    return 'Imagen $name';
  }

  @override
  String attachmentChipFile(String name, String size) {
    return 'Archivo $name, $size';
  }

  @override
  String get attachmentUnnamedImage => 'Imagen';

  @override
  String get attachmentRemoveFromMessage => 'Quitar del mensaje';

  @override
  String get shareAction => 'Compartir';

  @override
  String get shareTitle => 'Compartir como enlace';

  @override
  String get sharePrivacy =>
      'Cifrado de extremo a extremo en tu propio relay. Cualquiera con el enlace puede abrirlo.';

  @override
  String get shareExpiryLabel => 'El enlace funciona durante';

  @override
  String shareExpiryDays(int days) {
    return '$days d';
  }

  @override
  String get shareExpiryNever => 'Siempre';

  @override
  String get shareCreate => 'Crear enlace';

  @override
  String get shareCreating => 'Cifrando y subiendo…';

  @override
  String get shareSendLink => 'Compartir enlace';

  @override
  String get shareCopy => 'Copiar enlace';

  @override
  String get shareCopied => 'Enlace copiado';

  @override
  String get shareRevoke => 'Revocar';

  @override
  String get shareRevoked => 'Enlace revocado: ya no abre.';

  @override
  String get shareRevokeConfirmTitle => '¿Revocar este enlace?';

  @override
  String get shareRevokeConfirmBody =>
      'Deja de abrir para todos los que lo tienen. No se puede deshacer.';

  @override
  String get shareNeedsRelay =>
      'Los enlaces compartidos viven en el relay de tu PC. Configúralo primero en Acceso remoto del PC.';

  @override
  String get shareNeedsUpdate =>
      'El relay de tu PC es anterior a los enlaces compartidos. Actualízalo en Acceso remoto del PC.';

  @override
  String get shareUnavailable => 'Conéctate al PC para compartir enlaces.';

  @override
  String get shareExport => 'Exportar como archivo HTML';

  @override
  String get shareExportHint =>
      'Un solo archivo autocontenido que abre en cualquier navegador, sin relay.';

  @override
  String get shareExportFailed => 'No se pudo exportar el archivo.';

  @override
  String get shareNoAnswer => 'El PC no respondió. Inténtalo de nuevo.';

  @override
  String get shareLinkLost => 'El PC ya no puede mostrar este enlace.';

  @override
  String get shareNoExpiry => 'Sin vencimiento';

  @override
  String get shareExpiresSoon => 'Vence en menos de una hora';

  @override
  String shareExpiresHours(int hours) {
    return 'Vence en $hours h';
  }

  @override
  String shareExpiresDays(int days) {
    return 'Vence en $days días';
  }

  @override
  String get sharedLinksTitle => 'Enlaces compartidos';

  @override
  String get sharedLinksEmpty =>
      'No hay enlaces compartidos. Usa Compartir en una vista de agente.';

  @override
  String get sharedLinksAgentTitle =>
      'Permitir que los agentes publiquen enlaces';

  @override
  String get sharedLinksAgentSubtitle =>
      'Así un agente puede publicar una página como enlace cuando se lo pidas. Desactivado por defecto.';

  @override
  String get sharedLinksLifetimeTitle => 'Los enlaces nuevos funcionan';

  @override
  String get sharedLinksLifetimeSubtitle =>
      'El punto de partida de cada enlace nuevo, lo cree quien lo cree: este teléfono, Uxnan Desktop, la línea de comandos del bridge o un agente. Puedes elegir otra duración para cada enlace.';

  @override
  String get shareByAgent => 'por un agente';

  @override
  String get shareKindView => 'Vista de agente';

  @override
  String get shareKindHtml => 'HTML';

  @override
  String get shareKindMarkdown => 'Markdown';

  @override
  String get connectionDetailsTitle => 'Detalles de la conexión';

  @override
  String get connectionDetailsOpen => 'Detalles de la conexión';

  @override
  String get connectionDetailsCause => 'Causa probable';

  @override
  String get connectionDetailsNoEvents =>
      'Todavía no hay nada registrado para este PC.';

  @override
  String get connectionDetailsPrivacy =>
      'El registro guarda solo rutas, resultados y tiempos — nunca direcciones, claves, códigos de vinculación ni mensajes.';

  @override
  String get connectionDetailsCopy => 'Copiar registro';

  @override
  String get connectionDetailsCopied => 'Registro de conexión copiado';

  @override
  String get connectionDetailsChecks => 'Comprobaciones';

  @override
  String get connectionChecksRun => 'Comprobar de nuevo';

  @override
  String get connectionChecksRunning => 'Comprobando…';

  @override
  String get connectionChecksPending => 'En espera';

  @override
  String get connectionChecksAllPassed => 'Todo está en orden';

  @override
  String connectionChecksProblems(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count problemas',
      one: '1 problema',
    );
    return '$_temp0';
  }

  @override
  String connectionChecksWarnings(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count por revisar',
      one: '1 por revisar',
    );
    return '$_temp0';
  }

  @override
  String get connectionChecksHint =>
      'Cada ruta se prueba sin interrumpir la sesión en uso.';

  @override
  String get connectionCheckNetwork => 'Red de este teléfono';

  @override
  String get connectionCheckLan => 'Red local';

  @override
  String get connectionCheckTailscale => 'Tailscale';

  @override
  String get connectionCheckRelay => 'Relay';

  @override
  String get connectionCheckSession => 'Sesión segura';

  @override
  String get connectionCheckRoundTrip => 'Ida y vuelta';

  @override
  String get connectionCheckBridge => 'Versión del bridge';

  @override
  String get connectionCheckNotifications => 'Notificaciones';

  @override
  String get connectionCheckPassed => 'Correcta';

  @override
  String get connectionCheckWarning => 'Para revisar';

  @override
  String get connectionCheckFailed => 'Fallida';

  @override
  String get connectionCheckSkipped => 'No aplica';

  @override
  String connectionCheckInUse(String detail) {
    return 'En uso · $detail';
  }

  @override
  String get connectionNoteWifi => 'Wi-Fi';

  @override
  String get connectionNoteEthernet => 'Ethernet';

  @override
  String get connectionNoteCellular => 'Datos móviles';

  @override
  String get connectionNoteOtherNetwork => 'Conectado';

  @override
  String get connectionNoteNoNetwork => 'Sin red';

  @override
  String connectionNoteAnswered(int ms) {
    return 'Respondió en $ms ms';
  }

  @override
  String get connectionNoteNoAddress => 'Sin dirección en esta ruta';

  @override
  String get connectionNoteRefused =>
      'Nada escucha — ¿está el bridge en marcha?';

  @override
  String get connectionNoteNoAnswer => 'Sin respuesta desde esta red';

  @override
  String get connectionNoteLookupFailed => 'Dirección no encontrada';

  @override
  String get connectionNoteRelayNotSetUp =>
      'El acceso remoto no está configurado';

  @override
  String get connectionNoteRelayOff => 'El acceso remoto está apagado en el PC';

  @override
  String get connectionNoteRelayPcAway =>
      'Activo, pero el PC no está conectado a él';

  @override
  String get connectionNoteRelayUnreachable => 'Sin respuesta';

  @override
  String get connectionNoteRelayOutdated => 'Necesita actualizarse desde el PC';

  @override
  String connectionNoteSecured(String route) {
    return 'Cifrada de extremo a extremo · $route';
  }

  @override
  String get connectionNoteOtherPcLive =>
      'Sin probar: cerraría la sesión con otro PC';

  @override
  String get connectionNoteNoRoute =>
      'Nada respondió y el acceso remoto está apagado';

  @override
  String connectionNoteSessionFailed(String reason) {
    return 'Falló: $reason';
  }

  @override
  String connectionNoteRoundTrip(int ms) {
    return '$ms ms de ida y vuelta';
  }

  @override
  String connectionNoteSlowRoundTrip(int ms) {
    return 'Lento: $ms ms de ida y vuelta';
  }

  @override
  String get connectionNoteNoReply => 'Sin respuesta; reconectando';

  @override
  String connectionNoteUpToDate(String version) {
    return '$version · al día';
  }

  @override
  String connectionNoteUpdateAvailable(String version, String latest) {
    return '$version · $latest disponible';
  }

  @override
  String connectionNoteUpdating(String latest) {
    return 'Actualizando a $latest';
  }

  @override
  String connectionNoteUpdateFailed(String version) {
    return '$version · la última actualización falló';
  }

  @override
  String connectionNoteUpdateOnPc(String version) {
    return '$version · actualízalo en el PC';
  }

  @override
  String get connectionNoteIncompatible =>
      'Esta app y el bridge hablan versiones distintas';

  @override
  String get connectionNoteVersionUnknown => 'El bridge no lo indicó';

  @override
  String get connectionNotePushUnavailable => 'No disponible en esta versión';

  @override
  String get connectionNoteNoPushToken =>
      'Este teléfono aún no tiene token de push';

  @override
  String get connectionNotePushRegistered =>
      'El PC puede avisar a este teléfono';

  @override
  String get connectionNotePushNotRegistered => 'Aún no registrado en el PC';

  @override
  String get connectionNotePushNoGateway => 'El PC no tiene pasarela de push';

  @override
  String get connectionNotePushOffOnPc => 'Desactivadas en el PC';

  @override
  String get connectionNotePushOff => 'El PC no las enviará';

  @override
  String get connectionNoteNeedsSession => 'Necesita una sesión segura';

  @override
  String get connectionLogTitle => 'Registro de conexión';

  @override
  String connectionLogCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count eventos, los más recientes primero',
      one: '1 evento, el más reciente primero',
      zero: 'Nada registrado aún',
    );
    return '$_temp0';
  }

  @override
  String get connectionLogProblems => 'Problemas';

  @override
  String get connectionLogShare => 'Compartir registro';

  @override
  String get connectionLogNoMatch =>
      'Ningún evento coincide con estos filtros.';

  @override
  String get connectionCauseConnectedTitle => 'Conectado';

  @override
  String get connectionCauseConnectedBody =>
      'Este teléfono está conectado al PC. No hay nada que arreglar.';

  @override
  String get connectionCauseNoAttemptsTitle => 'Nada que reportar aún';

  @override
  String get connectionCauseNoAttemptsBody =>
      'El teléfono no ha intentado conectar con este PC desde que empezó el registro. Toca Comprobar de nuevo para intentarlo ahora.';

  @override
  String get connectionCauseIncompatibleTitle => 'Las versiones no coinciden';

  @override
  String get connectionCauseIncompatibleBody =>
      'El bridge del PC y esta app usan versiones distintas. Actualiza ambos a la última versión.';

  @override
  String get connectionCausePhoneRemovedTitle =>
      'Este teléfono se quitó del PC';

  @override
  String get connectionCausePhoneRemovedBody =>
      'El PC ya no confía en este teléfono: se quitó de sus dispositivos vinculados o el PC se configuró de nuevo. Vincula este teléfono otra vez desde el PC.';

  @override
  String get connectionCauseClockTitle => 'Los relojes no coinciden';

  @override
  String get connectionCauseClockBody =>
      'El reloj de este teléfono y el del PC están demasiado separados para una conexión segura. Activa la fecha y hora automáticas en ambos.';

  @override
  String get connectionCauseOtherDeviceTitle => 'Respondió otro dispositivo';

  @override
  String get connectionCauseOtherDeviceBody =>
      'Otro dispositivo usa ahora la dirección de red del PC. Abre Uxnan en el PC para que el teléfono sepa dónde está ahora, o vincúlalo de nuevo.';

  @override
  String get connectionCauseRelayFullTitle => 'Tu relay está lleno';

  @override
  String get connectionCauseRelayFullBody =>
      'Tu relay ya tiene tantos teléfonos conectados como permite. Desconecta otro teléfono e inténtalo de nuevo.';

  @override
  String get connectionCausePcOfflineTitle => 'Tu PC está desconectado';

  @override
  String get connectionCausePcOfflineBody =>
      'Tu relay funciona, pero el bridge del PC no está conectado a él. Comprueba que el PC esté encendido y despierto y que el bridge de Uxnan esté en marcha.';

  @override
  String get connectionCauseSameNetworkTitle =>
      'Esta Wi-Fi aísla los dispositivos';

  @override
  String get connectionCauseSameNetworkBody =>
      'El PC está en esta Wi-Fi, pero la red no deja que el teléfono lo alcance — las redes de invitados y algunos routers aíslan los dispositivos. Usa otra red o activa el acceso remoto en el PC.';

  @override
  String get connectionCauseBridgeStoppedTitle => 'El bridge no está en marcha';

  @override
  String get connectionCauseBridgeStoppedBody =>
      'El PC respondió, pero allí nada escucha a Uxnan. Inicia el bridge de Uxnan en el PC o abre Uxnan Desktop.';

  @override
  String get connectionCauseDifferentNetworksTitle => 'Redes distintas';

  @override
  String get connectionCauseDifferentNetworksBody =>
      'Tu teléfono y tu PC están en redes distintas y el acceso remoto está desactivado. Conéctate a la Wi-Fi del PC o activa el acceso remoto en el PC.';

  @override
  String get connectionCausePhoneOfflineTitle =>
      'Este teléfono parece sin conexión';

  @override
  String get connectionCausePhoneOfflineBody =>
      'No se pudo alcanzar ni el PC ni tu relay. Comprueba que este teléfono tenga internet.';

  @override
  String get connectionCausePcUnreachableTitle => 'Tu PC no respondió';

  @override
  String get connectionCausePcUnreachableBody =>
      'Puede que el PC esté suspendido, apagado o en una red que este teléfono no alcanza. Despiértalo e inténtalo de nuevo.';

  @override
  String get connectionCauseUnknownTitle => 'Sin una causa clara';

  @override
  String get connectionCauseUnknownBody =>
      'Los intentos recientes no apuntan a una sola razón. Inténtalo de nuevo y copia el registro si sigue fallando.';

  @override
  String get connectionEventAppResumed => 'App abierta de nuevo';

  @override
  String get connectionEventNetworkChanged => 'Cambió la red';

  @override
  String get connectionEventRetryRequested => 'Reintento solicitado';

  @override
  String connectionEventDial(String route) {
    return 'Dirección directa · $route';
  }

  @override
  String get connectionEventNearby => 'PC visto en esta red';

  @override
  String connectionEventHandshake(String route) {
    return 'Verificación de seguridad · $route';
  }

  @override
  String get connectionEventRelay => 'Relay';

  @override
  String get connectionEventNoRoute => 'No queda ninguna ruta por probar';

  @override
  String connectionEventConnected(String route) {
    return 'Conectado · $route';
  }

  @override
  String get connectionEventLost => 'Conexión perdida';

  @override
  String connectionEventRetry(int attempt, int max, String wait) {
    return 'Reintento $attempt de $max en $wait';
  }

  @override
  String get connectionEventGaveUp => 'Se dejó de reintentar';

  @override
  String get connectionOutcomeOk => 'ok';

  @override
  String get connectionReasonTimeout => 'sin respuesta a tiempo';

  @override
  String get connectionReasonRefused => 'rechazada';

  @override
  String get connectionReasonUnreachable => 'inalcanzable';

  @override
  String get connectionReasonLookupFailed => 'nombre no encontrado';

  @override
  String get connectionReasonClosed => 'cerrada';

  @override
  String get connectionReasonClosedDuringHandshake => 'el PC cerró la conexión';

  @override
  String get connectionReasonIdentityMismatch => 'no es este PC';

  @override
  String get connectionReasonClockSkew => 'relojes desajustados';

  @override
  String get connectionReasonIncompatible => 'versión distinta';

  @override
  String get connectionReasonNotPaired => 'teléfono no vinculado';

  @override
  String get connectionReasonPcOffline => 'PC desconectado';

  @override
  String get connectionReasonRelayFull => 'relay lleno';

  @override
  String get connectionReasonRelayUnreachable => 'relay inalcanzable';

  @override
  String get connectionReasonFailed => 'falló';

  @override
  String turnChangesSummary(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count archivos cambiados',
      one: '1 archivo cambiado',
    );
    return '$_temp0';
  }

  @override
  String get turnChangesReview => 'Revisar';

  @override
  String get turnChangesUndo => 'Deshacer';

  @override
  String get turnChangesUndone => 'Cambios deshechos';

  @override
  String get turnChangesTitle => 'Cambios de este turno';

  @override
  String get turnChangesOverlapped =>
      'Otra conversación trabajó en esta carpeta al mismo tiempo; sus cambios pueden estar incluidos.';

  @override
  String get turnChangesTruncated =>
      'El diff es demasiado grande para mostrarlo entero; se corta en un archivo.';

  @override
  String turnChangesLoadFailed(String reason) {
    return 'No se pudieron leer los cambios de este turno: $reason';
  }

  @override
  String get turnUndoTitle => '¿Deshacer los cambios de este turno?';

  @override
  String turnUndoBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'Los $count archivos que cambió este turno vuelven a como estaban antes del turno. Nada más de la carpeta se toca.',
      one:
          'El archivo que cambió este turno vuelve a como estaba antes del turno. Nada más de la carpeta se toca.',
    );
    return '$_temp0';
  }

  @override
  String get turnUndoOverlapped =>
      'Otra conversación trabajó aquí al mismo tiempo, así que sus cambios en estos archivos también se deshacen.';

  @override
  String get turnUndoConfirm => 'Deshacer cambios';

  @override
  String turnUndoConflicts(String files) {
    return 'No se deshizo nada: $files cambió después de que terminara este turno.';
  }

  @override
  String turnUndoFailed(String reason) {
    return 'No se pudo deshacer: $reason';
  }

  @override
  String turnLimitTitle(String agent) {
    return '$agent alcanzó su límite de uso';
  }

  @override
  String turnLimitResets(String time, String at) {
    return 'El límite se restablece en $time ($at).';
  }

  @override
  String get turnLimitResetPassed =>
      'El límite ya debería haberse restablecido.';

  @override
  String get turnLimitResetUnknown => 'No dijo cuándo se restablece el límite.';

  @override
  String turnLimitScheduled(String time) {
    return 'Esta conversación continúa sola en $time.';
  }

  @override
  String get turnLimitContinueOther => 'Continuar con otro agente';

  @override
  String get turnLimitContinueAtReset => 'Continuar cuando se restablezca';

  @override
  String get turnLimitCancel => 'No continuar';

  @override
  String turnLimitActionFailed(String reason) {
    return 'No se pudo cambiar: $reason';
  }
}
