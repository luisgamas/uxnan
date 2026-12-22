// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'Uxnan';

  @override
  String get homeEmptyTitle => 'No active sessions';

  @override
  String get homeEmptyBody =>
      'Pair your phone with a PC running the Uxnan bridge to get started.';

  @override
  String get actionPairDevice => 'Pair a device';

  @override
  String get connectionConnected => 'Connected';

  @override
  String get connectionConnecting => 'Connecting…';

  @override
  String get connectionDisconnected => 'Disconnected';

  @override
  String get connectionReconnecting => 'Reconnecting…';

  @override
  String get connectionRelay => 'Relay';

  @override
  String get transportLan => 'LAN';

  @override
  String get transportTailscale => 'Tailscale';

  @override
  String get transportDetecting => 'Detecting…';

  @override
  String get onboardingSkip => 'Skip';

  @override
  String get onboardingNext => 'Next';

  @override
  String get onboardingBack => 'Back';

  @override
  String get onboardingGetStarted => 'Get started';

  @override
  String get onboardingWelcomeTitle => 'Control your agents from anywhere';

  @override
  String get onboardingWelcomeBody =>
      'Start, steer and review the AI coding agents on your PC from your phone. It needs only the bridge on your PC, and works alongside Uxnan Desktop when you use it.';

  @override
  String get onboardingFeaturesTitle => 'Built for the way you work';

  @override
  String get featureMultiAgentTitle => 'Multi-agent';

  @override
  String get featureMultiAgentBody =>
      'Works with Claude Code, Codex, OpenCode, Antigravity, Pi, Grok and Zero. No lock-in.';

  @override
  String get featureE2eeTitle => 'End-to-end encrypted';

  @override
  String get featureE2eeBody =>
      'Messages are encrypted on your devices. The relay only sees opaque envelopes.';

  @override
  String get featureLocalFirstTitle => 'Local-first';

  @override
  String get featureLocalFirstBody =>
      'Your code and conversations stay on your machine, never on a third-party server.';

  @override
  String get featurePickUpTitle => 'Pick up where you left off';

  @override
  String get featurePickUpBody =>
      'Continue a session you started in a terminal on your PC, or any your agents had in a folder, with its history.';

  @override
  String get onboardingInstallTitle => 'Install the bridge on your PC';

  @override
  String get onboardingInstallBody =>
      'On the computer where your agents live, install the bridge once, then start it:';

  @override
  String get onboardingInstallStepInstall => '1. Install (once)';

  @override
  String get onboardingInstallStepStart => '2. Start the bridge';

  @override
  String get onboardingInstallRootNote =>
      'The folder where you start the bridge becomes its root. From your phone you\'ll see every folder and repo under it — so you only start the bridge once, not separately for each project.';

  @override
  String get onboardingInstallHint =>
      'Keep the terminal open — it shows the pairing QR.';

  @override
  String get onboardingPairTitle => 'Pair your phone';

  @override
  String get onboardingPairBody =>
      'Scan the QR code shown by the bridge to establish a secure session.';

  @override
  String get actionScanQr => 'Scan QR code';

  @override
  String get commandCopied => 'Command copied to clipboard';

  @override
  String get actionCopy => 'Copy';

  @override
  String get qrScannerTitle => 'Scan pairing QR';

  @override
  String get qrPermissionTitle => 'Camera access needed';

  @override
  String get qrPermissionBody =>
      'Uxnan uses the camera only to scan the bridge\'s pairing QR code.';

  @override
  String get actionAllowCamera => 'Allow camera';

  @override
  String get actionOpenSettings => 'Open settings';

  @override
  String get qrHint =>
      'Point the camera at the QR code in your bridge terminal.';

  @override
  String get qrErrorExpired =>
      'This QR code has expired. Generate a new one on your PC.';

  @override
  String get pairingErrorIncompatibleVersion =>
      'This PC\'s bridge is a different version than the app. Update the bridge on your PC (npm install -g uxnan-bridge) and the app, then pair again.';

  @override
  String get qrErrorMalformed => 'This isn\'t a valid Uxnan pairing code.';

  @override
  String get qrCameraErrorTitle => 'Camera unavailable';

  @override
  String get qrCameraErrorBody =>
      'Couldn\'t start the camera to scan. You can pair with a code instead, or try again.';

  @override
  String get actionRetry => 'Try again';

  @override
  String get pairingConnecting => 'Establishing a secure session…';

  @override
  String get updateRequiredTitle => 'Update required';

  @override
  String get updateRequiredBody =>
      'This bridge uses a newer pairing format. Update the Uxnan app to continue.';

  @override
  String get actionDismiss => 'Dismiss';

  @override
  String get devicesTitle => 'Devices';

  @override
  String get profileTitle => 'Profile';

  @override
  String get profileDisplayName => 'Uxnan user';

  @override
  String profileMemberSince(String date) {
    return 'Member since $date';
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
    return '$count online now';
  }

  @override
  String get sortProjectsHeader => 'Projects';

  @override
  String get sortFoldersHeader => 'Folders';

  @override
  String get sortConversationsHeader => 'Conversations';

  @override
  String get sortByAttention => 'Needs attention';

  @override
  String get sortByActivity => 'Recent activity';

  @override
  String get threadsSortCreated => 'Creation date';

  @override
  String spacesConversationCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count conversations',
      one: '1 conversation',
    );
    return '$_temp0';
  }

  @override
  String get spacesOther => 'Other spaces';

  @override
  String spacesClosedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count closed conversations',
      one: '1 closed conversation',
    );
    return '$_temp0';
  }

  @override
  String get spacesHideClosed => 'Hide closed conversations';

  @override
  String get spacesNoFolder => 'No folder';

  @override
  String get spacesNewConversationHere => 'New conversation here';

  @override
  String get spacesFolderTools => 'Folder tools';

  @override
  String workspaceDirty(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count uncommitted files',
      one: '1 uncommitted file',
    );
    return '$_temp0';
  }

  @override
  String workspaceAhead(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count commits to push',
      one: '1 commit to push',
    );
    return '$_temp0';
  }

  @override
  String workspaceBehind(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count commits to pull',
      one: '1 commit to pull',
    );
    return '$_temp0';
  }

  @override
  String workspaceUpstream(String branch) {
    return 'Tracking $branch';
  }

  @override
  String get workspaceGitUnavailable => 'Git state unavailable';

  @override
  String get workspaceGitStale => 'Last known state';

  @override
  String get workspaceNoUpstream => 'No upstream branch';

  @override
  String get workspaceClean => 'No uncommitted changes';

  @override
  String spacesWorkspaceCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count folders',
      one: '1 folder',
    );
    return '$_temp0';
  }

  @override
  String get spacesDetailsPath => 'Path';

  @override
  String get shellWelcomeTagline =>
      'A name with no relation to, or derivation from, any existing product.';

  @override
  String get shellWelcomeHint =>
      'Open a conversation from the panel on the left.';

  @override
  String get shellHowToPair => 'How to link a device';

  @override
  String get drawerDevices => 'Devices';

  @override
  String get drawerSwitchDevice => 'Switch PC';

  @override
  String get drawerManageDevices => 'Manage PCs';

  @override
  String get drawerNoDevices => 'No PC paired yet';

  @override
  String get drawerBackToOverview => 'Back to overview';

  @override
  String get spacesCopyPath => 'Copy path';

  @override
  String get spacesRemoveProject => 'Remove project';

  @override
  String spacesRemoveProjectTitle(String name) {
    return 'Remove $name?';
  }

  @override
  String get spacesRemoveProjectBody =>
      'It leaves the project list here and in Uxnan Desktop. Its folder and its conversations are kept.';

  @override
  String get spacesRemoveProjectFailed => 'Couldn\'t remove the project';

  @override
  String get spacesConversations => 'Conversations';

  @override
  String get spacesNoMatch => 'No space matches these filters';

  @override
  String get spacesClearFilters => 'Clear filters';

  @override
  String get filterByState => 'State';

  @override
  String get filterStateWorking => 'Working';

  @override
  String get filterStateWaiting => 'Waiting for you';

  @override
  String get filterStateUnread => 'Unread';

  @override
  String get agentStateWorking => 'Working';

  @override
  String get agentStateWaiting => 'Waiting for you';

  @override
  String get agentStateBlocked => 'Blocked';

  @override
  String get agentStateDone => 'Done';

  @override
  String get agentStateIdle => 'Idle';

  @override
  String get agentStateStale => 'no update in a while';

  @override
  String get homeGreeting => 'Welcome back';

  @override
  String homeDeviceWorking(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count working',
      one: '1 working',
    );
    return '$_temp0';
  }

  @override
  String homeDeviceThreads(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count conversations',
      one: '1 conversation',
    );
    return '$_temp0';
  }

  @override
  String get statConversations => 'Chats';

  @override
  String get statAgentsUsed => 'Agents used';

  @override
  String get statMessages => 'Messages';

  @override
  String get statGitActions => 'Git actions';

  @override
  String get statSessions => 'Connections';

  @override
  String get statTimeConnected => 'Time connected';

  @override
  String get statLongestSession => 'Longest session';

  @override
  String get statMostUsedTransport => 'Most-used';

  @override
  String get statModelsUsed => 'Models';

  @override
  String get profileStatsRefreshAction => 'Refresh stats';

  @override
  String get profileActivity => 'Activity';

  @override
  String get profileByAgent => 'Conversations by agent';

  @override
  String get profileNoData => 'No activity yet';

  @override
  String get profileActivityLess => 'Less';

  @override
  String get profileActivityMore => 'More';

  @override
  String profileHeatmapSummary(int count, int activeDays) {
    return '$count actions · $activeDays active days';
  }

  @override
  String profileHeatmapDay(String date, int count) {
    return '$date · $count actions';
  }

  @override
  String get metricCombined => 'Combined';

  @override
  String get metricConversations => 'Conversations';

  @override
  String get metricMessages => 'Messages';

  @override
  String get metricWork => 'Work';

  @override
  String get profileMenuTooltip => 'Profile actions';

  @override
  String get profileChoosePhoto => 'Choose photo';

  @override
  String get profilePickIcon => 'Or pick an icon';

  @override
  String profileAvatarIconLabel(String icon) {
    String _temp0 = intl.Intl.selectLogic(
      icon,
      {
        'person': 'Person',
        'face': 'Face',
        'astro': 'Rocket',
        'bolt': 'Bolt',
        'star': 'Star',
        'robot': 'Robot',
        'code': 'Code',
        'terminal': 'Terminal',
        'pets': 'Pet',
        'bug': 'Bug',
        'memory': 'Chip',
        'public': 'Globe',
        'other': 'Icon',
      },
    );
    return '$_temp0';
  }

  @override
  String get profileAgentConversationsLabel => 'conversations';

  @override
  String get profileBackupNote =>
      'Your stats are stored on this phone and on your PC. Without a backup they can be lost if you uninstall the app or switch phones.';

  @override
  String get profileBackupExport => 'Export';

  @override
  String get profileBackupImport => 'Import';

  @override
  String get profileBackupOfflineHint =>
      'Connect to a PC to back up or restore your stats.';

  @override
  String get profileBackupPassphraseOptionalTitle => 'Protect this backup?';

  @override
  String get profileBackupPassphraseOptionalHint =>
      'Add a passphrase (optional). You\'ll need it to import the file.';

  @override
  String get profileBackupPassphraseRequiredTitle => 'Passphrase required';

  @override
  String get profileBackupPassphraseRequiredHint =>
      'This backup is protected. Enter its passphrase.';

  @override
  String get profileBackupPassphraseField => 'Passphrase';

  @override
  String get profileBackupCancel => 'Cancel';

  @override
  String get profileBackupShareSubject => 'Uxnan stats backup';

  @override
  String profileBackupExportFailedReason(String reason) {
    return 'Couldn\'t create the backup: $reason';
  }

  @override
  String get profileBackupShareFailed =>
      'Couldn\'t save or share the backup file.';

  @override
  String profileBackupImportedNew(int count) {
    return 'Backup restored — $count new entries.';
  }

  @override
  String get profileBackupImportedNone => 'Your stats are already up to date.';

  @override
  String get profileBackupImportBadPassphrase =>
      'Wrong passphrase for this backup.';

  @override
  String get profileBackupImportFailed =>
      'Couldn\'t import this file. It may be from another PC or have been modified.';

  @override
  String get profileAgentScopeAll => 'All time';

  @override
  String get previousYearTooltip => 'Previous year';

  @override
  String get nextYearTooltip => 'Next year';

  @override
  String get usageNotSignedIn => 'Not signed in';

  @override
  String get usageLoadError => 'Couldn\'t load';

  @override
  String get usageWindowSession => 'Session (5h)';

  @override
  String get usageWindowDaily => 'Daily';

  @override
  String get usageWindowWeekly => 'Weekly';

  @override
  String get usageWindowMonthly => 'Monthly';

  @override
  String get usageWindowChat => 'Chat';

  @override
  String get usageWindowCompletions => 'Completions';

  @override
  String get usageWindowPremium => 'Premium requests';

  @override
  String get usageWindowSpendLimit => 'Spend limit';

  @override
  String get usageWindowGeminiModels => 'Gemini models';

  @override
  String get usageWindowClaudeGptModels => 'Claude and GPT models';

  @override
  String usageWindowModelWeekly(String model) {
    return '$model (weekly)';
  }

  @override
  String get usageBalanceMonthlyCredits => 'Monthly credits';

  @override
  String get usageBalanceCredits => 'Credits';

  @override
  String get usageBalanceOnDemand => 'On-demand';

  @override
  String get usageBalancePrepaid => 'Prepaid';

  @override
  String get usageBalanceAiCredits => 'AI credits';

  @override
  String get usageBalanceBudget => 'Budget';

  @override
  String usageCredits(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count credits',
      one: '1 credit',
    );
    return '$_temp0';
  }

  @override
  String usageCreditsAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count credits available',
      one: '1 credit available',
    );
    return '$_temp0';
  }

  @override
  String usageCreditAvailable(String amount) {
    return '$amount available';
  }

  @override
  String usageResetsIn(String duration) {
    return 'Resets in $duration';
  }

  @override
  String usageResetsInDays(int days, String time) {
    return 'Resets in ${days}d at $time';
  }

  @override
  String get usageNoData => 'No usage data';

  @override
  String get settingsUsageSection => 'Metrics & provider usage';

  @override
  String get settingsUsageNavSubtitle =>
      'How your stats and provider limits refresh';

  @override
  String get settingsMetricsGroup => 'Profile stats';

  @override
  String get metricsRefreshHint =>
      'How your profile stats keep up to date while a PC is connected. They always refresh when a PC connects, and the profile\'s refresh button works in every mode.';

  @override
  String get metricsIntervalAutomatic =>
      'Automatic (every time you open the profile)';

  @override
  String get metricsInterval15m => 'Every 15 minutes';

  @override
  String get metricsInterval30m => 'Every 30 minutes';

  @override
  String get settingsProviderUsageGroup => 'Provider usage';

  @override
  String get settingsProviderUsageExplainer =>
      'Each AI provider\'s remaining limits: how much of your quota is left, when it resets, your plan and any credit.';

  @override
  String get usageRefreshHint =>
      'How often to refresh provider usage while a PC is connected.';

  @override
  String get usageIntervalManual => 'Manual only';

  @override
  String get usageInterval5m => 'Every 5 minutes';

  @override
  String get usageInterval10m => 'Every 10 minutes';

  @override
  String get usageInterval20m => 'Every 20 minutes';

  @override
  String get usageInterval1h => 'Every hour';

  @override
  String get deviceActive => 'Active';

  @override
  String get deviceConnect => 'Connect';

  @override
  String deviceConnectFailed(String device) {
    return 'Couldn\'t reach $device. Staying on the current PC.';
  }

  @override
  String get deviceLastSeenLabel => 'Last seen';

  @override
  String get deviceAddressReveal => 'Show address';

  @override
  String get deviceAddressHide => 'Hide address';

  @override
  String deviceLastConnection(String when) {
    return 'Last connection: $when';
  }

  @override
  String get deviceMenuTooltip => 'Device actions';

  @override
  String get deviceConnectionLabel => 'Connection';

  @override
  String get deviceAddressLabel => 'Address';

  @override
  String get deviceNeverConnected => 'Never connected';

  @override
  String get devicePairedLabel => 'Paired';

  @override
  String get deviceRename => 'Rename';

  @override
  String get deviceStatistics => 'Statistics';

  @override
  String get deviceVerifyConnection => 'Verify connection';

  @override
  String get deviceVerifying => 'Checking the bridge…';

  @override
  String get deviceVerifyOk => 'The bridge is reachable.';

  @override
  String get deviceVerifyFailed => 'The bridge did not respond. Reconnecting…';

  @override
  String get deviceNameTitle => 'Device name';

  @override
  String get thisPhoneLabel => 'This phone';

  @override
  String get thisPhoneRename => 'Name this phone';

  @override
  String get deviceNameHint => 'e.g. Work MacBook';

  @override
  String get deviceRemove => 'Remove device';

  @override
  String deviceRemoveTitle(String device) {
    return 'Remove $device?';
  }

  @override
  String get deviceRemoveBody =>
      'Removes this PC and its conversations from your phone. You can pair again anytime.';

  @override
  String get deviceRemoveConfirm => 'Remove';

  @override
  String get actionSave => 'Save';

  @override
  String get actionCancel => 'Cancel';

  @override
  String get actionApply => 'Apply';

  @override
  String get threadsTitle => 'Threads';

  @override
  String get threadsFilterAll => 'All';

  @override
  String get threadsFilterByAgent => 'Agent';

  @override
  String get threadsFilterByProject => 'Project';

  @override
  String get threadsFilterScopeTooltip => 'Filter scope';

  @override
  String get threadsViewOptions => 'View options';

  @override
  String get threadsSortBy => 'Sort by';

  @override
  String get threadsSortName => 'Name';

  @override
  String get threadsCompact => 'Compact list';

  @override
  String get threadsMore => 'More options';

  @override
  String get threadsSearch => 'Search threads';

  @override
  String get threadsSearchHint => 'Search by name, ID, agent or folder';

  @override
  String get threadsSearchEmpty => 'No threads match';

  @override
  String get threadsEmpty => 'No threads yet';

  @override
  String get threadsNotConnected =>
      'Not connected to this PC — showing a cached view.';

  @override
  String get threadsEmptyBody =>
      'Threads from this PC will appear here. Pull down to refresh.';

  @override
  String get threadActionRename => 'Rename';

  @override
  String get threadActionCopyId => 'Copy thread ID';

  @override
  String get threadActionFork => 'Fork conversation';

  @override
  String get threadForkFailed => 'Couldn\'t fork this conversation';

  @override
  String get conversationLoadEarlier => 'Show earlier messages';

  @override
  String get conversationScrollToBottom => 'Scroll to latest';

  @override
  String get threadActionArchive => 'Archive';

  @override
  String get threadActionUnarchive => 'Unarchive';

  @override
  String get threadActionClose => 'Close';

  @override
  String get threadActionCloseHint =>
      'Leaves the list on every device. Nothing is deleted or stopped.';

  @override
  String get threadActionReopen => 'Reopen';

  @override
  String get threadActionReopenHint => 'Back in the list on every device.';

  @override
  String get threadClosedSnack => 'Conversation closed';

  @override
  String get threadReopenedSnack => 'Conversation reopened';

  @override
  String get actionUndo => 'Undo';

  @override
  String get threadActionDelete => 'Delete';

  @override
  String get archivedTitle => 'Archived';

  @override
  String get archivedEmpty => 'No archived threads';

  @override
  String get archivedEmptyBody =>
      'Threads you archive are hidden here, not deleted. Long-press one to unarchive it.';

  @override
  String get threadRenameTitle => 'Rename thread';

  @override
  String get threadRenameHint => 'Thread title';

  @override
  String get threadIdCopied => 'Thread ID copied';

  @override
  String get threadResponding => 'Responding…';

  @override
  String get threadIdLabel => 'Thread ID';

  @override
  String get threadActionSessionInfo => 'Session info';

  @override
  String get sessionInfoTitle => 'Session info';

  @override
  String get sessionInfoAgentSessionLabel => 'Agent session ID';

  @override
  String get sessionInfoUnavailable => 'Not available yet';

  @override
  String get sessionInfoResumeHint =>
      'Resume this conversation from the agent\'s CLI or desktop app on your PC, while it isn\'t running a turn here.';

  @override
  String get sessionInfoCopied => 'Copied to clipboard';

  @override
  String get threadDeleteTitle => 'Delete thread?';

  @override
  String get threadDeleteBody =>
      'This removes the conversation from this device.';

  @override
  String get threadDeleteConfirm => 'Delete';

  @override
  String get conversationTitle => 'Conversation';

  @override
  String get conversationEmpty => 'No messages yet';

  @override
  String get conversationEmptyBody =>
      'Send a message to start the conversation.';

  @override
  String get conversationThinking => 'Thinking';

  @override
  String get conversationThought => 'Thought';

  @override
  String get conversationThoughtFull => 'Show full thought';

  @override
  String conversationWorkThoughts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count thoughts',
      one: '1 thought',
    );
    return '$_temp0';
  }

  @override
  String get conversationWorkLog => 'Work log';

  @override
  String get conversationToolRead => 'Read';

  @override
  String get conversationToolSearched => 'Searched';

  @override
  String get conversationToolListed => 'Listed';

  @override
  String get conversationToolFetched => 'Fetched';

  @override
  String get conversationToolSearchedWeb => 'Searched the web';

  @override
  String get conversationChangedFiles => 'Changed files';

  @override
  String get conversationCopyResponse => 'Copy response';

  @override
  String get conversationResponseCopied => 'Response copied';

  @override
  String get conversationCopyMessage => 'Copy message';

  @override
  String get conversationShowMore => 'Show more';

  @override
  String get conversationShowLess => 'Show less';

  @override
  String get conversationMessageCopied => 'Message copied';

  @override
  String get conversationLastEdits => 'Last edits';

  @override
  String conversationFilesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count files',
      one: '1 file',
    );
    return '$_temp0';
  }

  @override
  String get composerHint => 'Message…';

  @override
  String get composerSend => 'Send';

  @override
  String get composerAttach => 'Attach';

  @override
  String get composerAttachGallery => 'Photo library';

  @override
  String get composerAttachCamera => 'Take a photo';

  @override
  String get composerAttachFailed => 'Couldn\'t attach that image';

  @override
  String composerAttachLimit(int count) {
    return 'You can attach up to $count images per message';
  }

  @override
  String get composerStop => 'Stop';

  @override
  String get composerQueueMessage => 'Queue message';

  @override
  String get composerQueueHint =>
      'The agent is working: this message waits in the queue and goes out when it finishes.';

  @override
  String get composerNextPauseHint =>
      'The agent is working: this message waits in the queue and reaches it at its next pause.';

  @override
  String get queuedMessageWaiting => 'Waiting to be sent';

  @override
  String get queuedMessageNext => 'Next in the queue';

  @override
  String queuedMessagePosition(int position) {
    return '$position in the queue';
  }

  @override
  String get queuedDelivering => 'Reaching the agent';

  @override
  String get queuedMessageCancel => 'Cancel this message';

  @override
  String get queuedMessageEdit => 'Edit this message';

  @override
  String rescuedDraftsAction(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count drafts',
      one: '1 draft',
    );
    return '$_temp0';
  }

  @override
  String get rescuedDraftsClearAll => 'Delete all drafts';

  @override
  String get rescuedDraftsClearAllTitle => 'Delete all drafts?';

  @override
  String rescuedDraftsClearAllBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'These $count drafts will be deleted. It can\'t be undone.',
      one: 'This draft will be deleted. It can\'t be undone.',
    );
    return '$_temp0';
  }

  @override
  String get rescuedDraftsClearAllConfirm => 'Delete all';

  @override
  String get cancelledMessage => 'Message cancelled';

  @override
  String queuePausedAfterStop(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count messages are waiting. You stopped the agent, so they weren\'t sent.',
      one: '1 message is waiting. You stopped the agent, so it wasn\'t sent.',
    );
    return '$_temp0';
  }

  @override
  String queuePausedAfterError(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count messages are waiting. The last turn failed, so they weren\'t sent.',
      one: '1 message is waiting. The last turn failed, so it wasn\'t sent.',
    );
    return '$_temp0';
  }

  @override
  String get queuedMessageRecovered => 'Message back in the composer';

  @override
  String get queuedMessageRecoveredRescued =>
      'Message back in the composer — what you were writing was saved as a draft';

  @override
  String get queuedMessageRecoverFailed => 'Couldn\'t take that message back';

  @override
  String get queuedMessageCancelFailed => 'Couldn\'t cancel that message';

  @override
  String get steeredMessage => 'Reached the agent while it was working';

  @override
  String get turnContinuesBelow => 'Continues below, with your next message';

  @override
  String get rescuedDraftsTitle => 'Saved drafts';

  @override
  String get rescuedDraftDiscard => 'Discard draft';

  @override
  String get rescuedDraftRestored => 'Draft back in the composer';

  @override
  String get rescuedDraftComposerBusy =>
      'Clear the composer first to bring this draft back';

  @override
  String get queueResume => 'Send them';

  @override
  String get queueDiscard => 'Discard';

  @override
  String get composerVoice => 'Voice input';

  @override
  String get composerVoiceStop => 'Stop dictation';

  @override
  String get composerVoiceUnavailable =>
      'Voice input isn\'t available on this device.';

  @override
  String get composerOptionsShow => 'Show options';

  @override
  String get composerOptionsHide => 'Hide options';

  @override
  String get composerTools => 'Add to conversation';

  @override
  String get composerMentionFilesTitle => 'Files & folders';

  @override
  String get composerMentionLoading => 'Listing…';

  @override
  String get composerMentionEmpty => 'No matching files';

  @override
  String get composerMentionMore => 'Keep typing to narrow results…';

  @override
  String get composerMentionNoWorkspace => 'No folder for this conversation';

  @override
  String get composerMentionError => 'Couldn\'t list this folder';

  @override
  String get composerCommandsTitle => 'Commands';

  @override
  String get composerCommandsEmpty => 'No matching command';

  @override
  String get composerCmdFilesLabel => 'Attach file or folder';

  @override
  String get composerCmdFilesDesc =>
      'Insert an @ reference to a file or folder';

  @override
  String get composerCmdExplainLabel => 'Explain';

  @override
  String get composerCmdExplainTemplate => 'Explain how this works: ';

  @override
  String get composerCmdReviewLabel => 'Review';

  @override
  String get composerCmdReviewTemplate =>
      'Review this for bugs and improvements: ';

  @override
  String get composerCmdFixLabel => 'Fix';

  @override
  String get composerCmdFixTemplate => 'Find and fix the bug in: ';

  @override
  String get composerCmdTestsLabel => 'Tests';

  @override
  String get composerCmdTestsTemplate => 'Write tests for: ';

  @override
  String get settingsPromptTemplatesTitle => 'Prompt templates';

  @override
  String get settingsPromptTemplatesSubtitle =>
      'Edit the / command palette snippets';

  @override
  String get promptTemplatesTitle => 'Prompt templates';

  @override
  String get promptTemplatesAdd => 'New template';

  @override
  String get promptTemplatesReset => 'Reset to defaults';

  @override
  String get promptTemplatesEmpty => 'No templates';

  @override
  String get promptTemplatesEmptyBody =>
      'Create snippets you can drop into a message from the composer\'s / palette.';

  @override
  String get promptTemplatesNewTitle => 'New template';

  @override
  String get promptTemplatesEditTitle => 'Edit template';

  @override
  String get promptTemplatesLabelField => 'Name';

  @override
  String get promptTemplatesLabelHint => 'e.g. Review';

  @override
  String get promptTemplatesBodyField => 'Text';

  @override
  String get promptTemplatesBodyHint => 'The text inserted into the message';

  @override
  String get promptTemplatesDeleteTitle => 'Delete template?';

  @override
  String promptTemplatesDeleteBody(String label) {
    return '\"$label\" will be removed.';
  }

  @override
  String get promptTemplatesDeleteConfirm => 'Delete';

  @override
  String get promptTemplatesResetTitle => 'Reset templates?';

  @override
  String get promptTemplatesResetBody =>
      'This restores the default templates and drops your edits.';

  @override
  String get newThreadAction => 'New conversation';

  @override
  String get newThreadTitle => 'New conversation';

  @override
  String get newThreadProject => 'Project';

  @override
  String get newThreadWorkingDir => 'Working directory';

  @override
  String get newThreadChangeProject => 'Choose another folder';

  @override
  String get newThreadHideProjects => 'Hide the other folders';

  @override
  String get newThreadAddProject => 'Add a project';

  @override
  String get newThreadAddProjectHint =>
      'Pick a folder on your PC. It shows in Uxnan Desktop too.';

  @override
  String get newThreadAddProjectFailed =>
      'Couldn\'t add that folder. Projects must be inside the PC\'s start folder.';

  @override
  String threadsDesktopLinked(String machine) {
    return 'Linked with Uxnan Desktop on $machine';
  }

  @override
  String get threadOriginDesktop => 'Started in Uxnan Desktop';

  @override
  String get bridgeHomeTitle => 'Start folder';

  @override
  String get bridgeHomeSubtitle =>
      'Where new projects are browsed from. Shared with Uxnan Desktop.';

  @override
  String get bridgeHomeChange => 'Change start folder';

  @override
  String get bridgeHomeFailed => 'Couldn\'t change the start folder';

  @override
  String get accessModeTitle => 'Access for new agents';

  @override
  String accessModeSubtitle(String mode) {
    return '$mode — new chats from any device, agents Uxnan Desktop launches in terminals and the workers it starts. Each agent uses its own flag for it; a chat can still change its own.';
  }

  @override
  String get accessModeFailed => 'Couldn\'t change it on the PC';

  @override
  String get keepAwakeTitle => 'Keep awake while agents work';

  @override
  String get keepAwakeSubtitle =>
      'This PC doesn\'t go to sleep on its own while an agent works on it — from here, Uxnan Desktop or a terminal. Closing a laptop\'s lid still sleeps it.';

  @override
  String get keepAwakeFailed => 'Couldn\'t change it on the PC';

  @override
  String get newThreadBrowse => 'Browse…';

  @override
  String get newThreadChangeFolder => 'Change';

  @override
  String get newThreadFolderLabel => 'Folder';

  @override
  String get newThreadCapForking => 'Forking';

  @override
  String get workspaceBrowseTitle => 'Choose a folder';

  @override
  String get workspaceBrowseOpenHere => 'Open here';

  @override
  String get workspaceBrowseEmpty => 'No sub-folders here';

  @override
  String get workspaceBrowseFailed => 'Couldn\'t browse folders';

  @override
  String get workspaceBrowseGitRepo => 'Git repository';

  @override
  String get workspaceBrowseUp => 'Up one folder';

  @override
  String get newThreadAgent => 'Agent';

  @override
  String get newThreadAgentHint => 'Select an agent';

  @override
  String get newThreadModel => 'Model (optional)';

  @override
  String get newThreadModelHint => 'Default model';

  @override
  String get newThreadStart => 'Start conversation';

  @override
  String get agentPickerTitle => 'Select agent';

  @override
  String get agentPickerSearchHint => 'Search agents';

  @override
  String get modelPickerTitle => 'Select model';

  @override
  String get modelPickerSearchHint => 'Search models';

  @override
  String get modelPickerLoadFailed => 'Couldn\'t load models';

  @override
  String get modelPickerEmpty => 'No matching models';

  @override
  String get modelPickerOlder => 'Older models';

  @override
  String modelPickerOlderCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count models',
      one: '1 model',
    );
    return '$_temp0';
  }

  @override
  String get modelPickerDefault => 'Default';

  @override
  String get modelPickerRefresh => 'Refresh models';

  @override
  String get newThreadFailed => 'Couldn\'t start the conversation';

  @override
  String get sessionsSectionHint =>
      'Conversations your agents had here outside Uxnan — in a terminal on the PC or their own app. Pick one to continue it here.';

  @override
  String get sessionsPickHint => 'Continue this session as a conversation';

  @override
  String get sessionsUntitled => 'Untitled session';

  @override
  String get sessionsNaming => 'Naming…';

  @override
  String sessionsUnlisted(String agents) {
    return '$agents can\'t list its sessions: continue one from the terminal it runs in.';
  }

  @override
  String sessionsInTerminal(String name) {
    return 'In a terminal on $name';
  }

  @override
  String sessionsWorkingInTerminal(String name) {
    return 'Working in a terminal on $name';
  }

  @override
  String get sessionHandoffBusy =>
      'The agent is working in its terminal. Try again when it\'s done.';

  @override
  String get sessionHandoffDeclined => 'The terminal kept the session.';

  @override
  String get sessionHandoffUnreachable =>
      'Couldn\'t reach the PC\'s desktop holding the session.';

  @override
  String sessionHeldBanner(String name) {
    return 'This conversation is open in a terminal on $name.';
  }

  @override
  String sessionHeldBannerWorking(String name) {
    return 'This conversation is working in a terminal on $name.';
  }

  @override
  String get sessionContinueHere => 'Continue here';

  @override
  String get newThreadLoadFailed => 'Couldn\'t load from the bridge';

  @override
  String get newThreadNoProjects => 'No projects available on this PC.';

  @override
  String get newThreadNoAgents => 'No agents available on this PC.';

  @override
  String get newThreadAgentUnavailable => 'Unavailable';

  @override
  String get newThreadCapStreaming => 'Streaming';

  @override
  String get newThreadCapPlan => 'Plan mode';

  @override
  String get newThreadCapApprovals => 'Approvals';

  @override
  String get newThreadCapImages => 'Images';

  @override
  String get newThreadCapAutonomous => 'Autonomous mode';

  @override
  String get newThreadCapabilities => 'Capabilities';

  @override
  String get newThreadWorktree => 'Run in a worktree';

  @override
  String get newThreadWorktreeDesc =>
      'Create an isolated branch checkout so this conversation can\'t touch your current working tree.';

  @override
  String get newThreadWorktreeBranchHint => 'Branch name';

  @override
  String get newThreadWorktreeManaged => 'Let the bridge pick the location';

  @override
  String get newThreadWorktreeFailed => 'Couldn\'t create the worktree';

  @override
  String get environmentTitle => 'Environment';

  @override
  String get environmentModel => 'Model';

  @override
  String get environmentActiveModel => 'Active version';

  @override
  String get environmentContext => 'Context';

  @override
  String get environmentApprovalMode => 'Approval mode';

  @override
  String get environmentGit => 'Git';

  @override
  String get environmentBranch => 'Branch';

  @override
  String get environmentLocal => 'Local';

  @override
  String get environmentCommitOrPush => 'Commit or push';

  @override
  String get approvalQuestion => 'How much may the agent do before it asks?';

  @override
  String get approvalRequestTitle => 'Request approval';

  @override
  String get approvalRequestBody =>
      'Every change, command and use of the internet waits for you.';

  @override
  String get approvalAutoTitle => 'Approve for me';

  @override
  String get approvalAutoBody =>
      'Works on its own inside the project; anything beyond it is checked by the agent\'s own review, or asks you.';

  @override
  String get approvalFullTitle => 'Full access';

  @override
  String get approvalFullBody =>
      'No questions and no sandbox: any file, any command, the internet.';

  @override
  String get approvalPlanTitle => 'Plan only';

  @override
  String get approvalPlanBody =>
      'Reads and plans; changes nothing and runs nothing.';

  @override
  String approvalModeRetired(String agent, String retired, String current) {
    return '$agent no longer offers $retired. This conversation runs in $current.';
  }

  @override
  String get approvalNeedsApproval => 'Needs approval';

  @override
  String get approvalDecidedTitle => 'Decision recorded';

  @override
  String get approvalAnsweredAt => 'Answered';

  @override
  String get approvalActionFallback => 'Action awaiting approval';

  @override
  String get approvalApprove => 'Approve';

  @override
  String get approvalReject => 'Reject';

  @override
  String get approvalAllowSession => 'Always allow this session';

  @override
  String get approvalApproved => 'Approved';

  @override
  String get approvalRejected => 'Rejected';

  @override
  String get approvalAllowedSession => 'Allowed for this session';

  @override
  String get approvalFailed => 'Couldn\'t send your response — try again';

  @override
  String get approvalRiskLow => 'Low risk';

  @override
  String get approvalRiskMedium => 'Medium risk';

  @override
  String get approvalRiskHigh => 'High risk';

  @override
  String get approvalRiskUnknown => 'Risk unknown';

  @override
  String get questionNeedsAnswer => 'Needs your answer';

  @override
  String get questionAnswered => 'Answer recorded';

  @override
  String get questionAnsweredAt => 'Answered';

  @override
  String get questionTypeOther => 'Or type your own answer';

  @override
  String get questionTypeAnswer => 'Your answer';

  @override
  String get questionHeaderFallback => 'Question';

  @override
  String get questionSubmit => 'Submit';

  @override
  String get questionSkip => 'Skip';

  @override
  String get questionSkipped => 'Skipped';

  @override
  String get requestNotAnswered => 'Not answered';

  @override
  String get requestWithdrawn => 'No longer waiting for an answer';

  @override
  String get questionFailed => 'Couldn\'t send your answer — try again';

  @override
  String get turnFailed => 'The agent turn failed';

  @override
  String get conversationAgentResponding => 'Agent responding…';

  @override
  String get runOptionModelDefault => 'Default';

  @override
  String get runOptionDefaultTag => 'Default';

  @override
  String get authRequiresLoginTitle => 'Agent not signed in';

  @override
  String get authRequiresLoginBody =>
      'Sign in to this agent\'s CLI on your PC to start sending messages.';

  @override
  String get authLoginInProgress => 'Signing in on your PC…';

  @override
  String get agentSignInRequired => 'Sign in required';

  @override
  String get agentCheckSignIn => 'Check sign-in';

  @override
  String get gitActionsTitle => 'Source control';

  @override
  String get gitCleanState => 'Working tree clean';

  @override
  String get gitDirtyState => 'Uncommitted changes';

  @override
  String get gitChangedFiles => 'Changed files';

  @override
  String get gitCommitButton => 'Commit';

  @override
  String get gitPushButton => 'Push';

  @override
  String get gitCommitTitle => 'Commit changes';

  @override
  String get gitCommitHint => 'Describe your changes…';

  @override
  String get gitNoRepository => 'No git repository';

  @override
  String get gitNoRepositoryBody =>
      'Open a workspace with a git repository to manage source control.';

  @override
  String get gitRecent => 'Recent activity';

  @override
  String get gitActionFailed => 'Git action failed';

  @override
  String get gitCommitSuccess => 'Changes committed';

  @override
  String get gitPushSuccess => 'Push complete';

  @override
  String get gitStatusAdded => 'Added';

  @override
  String get gitStatusModified => 'Modified';

  @override
  String get gitStatusDeleted => 'Deleted';

  @override
  String get gitStatusRenamed => 'Renamed';

  @override
  String get gitStatusUntracked => 'Untracked';

  @override
  String get gitSelectAll => 'Select all';

  @override
  String get gitDeselectAll => 'Deselect all';

  @override
  String gitSelectedCount(int count, int total) {
    return '$count of $total selected';
  }

  @override
  String get gitExpandAll => 'Expand all';

  @override
  String get gitCollapseAll => 'Collapse all';

  @override
  String get gitDiffEmpty => 'No textual changes to show.';

  @override
  String get gitDiffError => 'Couldn\'t load this file\'s diff.';

  @override
  String get gitCommitMessageLabel => 'Commit title';

  @override
  String get gitCommitDescriptionLabel => 'Description (optional)';

  @override
  String get gitCommitDescriptionHint => 'Add more detail about these changes…';

  @override
  String get gitCommitTitleRequired => 'Enter a commit title';

  @override
  String get gitCommitScopeAll => 'Committing all changes';

  @override
  String gitCommitScopeSelected(int count) {
    return 'Committing $count selected file(s)';
  }

  @override
  String get gitCoAuthorAdd => 'Add Co-author';

  @override
  String get gitCoAuthorLabel => 'Co-author';

  @override
  String get gitCoAuthorHint => 'Name <email>';

  @override
  String get gitCoAuthorInvalid => 'Use the format: Name <email>';

  @override
  String get gitDiscard => 'Discard';

  @override
  String get gitDiscardSelected => 'Discard selected';

  @override
  String get gitDiscardAll => 'Discard all';

  @override
  String get gitDiscardConfirmTitle => 'Discard changes?';

  @override
  String gitDiscardConfirmBody(int count) {
    return '$count file(s) will be reverted to the last commit, and any new files will be deleted. This can\'t be undone.';
  }

  @override
  String get gitDiscardSuccess => 'Changes discarded';

  @override
  String get gitCreatePr => 'Create PR';

  @override
  String get gitPrDialogTitle => 'Open pull request';

  @override
  String get gitPrTitleLabel => 'Title';

  @override
  String get gitPrBodyLabel => 'Description (optional)';

  @override
  String get gitPrBaseLabel => 'Target branch (base)';

  @override
  String get gitPrHeadLabel => 'Source branch (head)';

  @override
  String get gitPrPushNote =>
      'The source branch is pushed to the remote before the PR is opened.';

  @override
  String get gitPrTitleRequired => 'Enter a PR title';

  @override
  String get gitPrCreate => 'Create';

  @override
  String get gitPrSuccess => 'Pull request opened';

  @override
  String get gitPrViewAction => 'View';

  @override
  String get gitCancel => 'Cancel';

  @override
  String get gitSelectFilesFirst => 'Select at least one file';

  @override
  String get gitNothingToCommit => 'No changes to commit';

  @override
  String get gitRefresh => 'Refresh';

  @override
  String get gitUndoCommit => 'Undo last commit';

  @override
  String get gitUndoCommitConfirmTitle => 'Undo last commit?';

  @override
  String get gitUndoCommitConfirmBody =>
      'The last commit is undone but its changes are kept, so you can adjust and commit again before pushing.';

  @override
  String get gitUndoCommitSuccess => 'Last commit undone';

  @override
  String get gitPushConfirmTitle => 'Push commits?';

  @override
  String get gitPushConfirmBody =>
      'This publishes your commits to the remote and can\'t be undone.';

  @override
  String get gitPrConfirmTitle => 'Open pull request?';

  @override
  String get gitPrConfirmBody =>
      'A pull request can\'t be deleted from the repository, but you can close it later from the GitHub app or website.';

  @override
  String get gitPrFailed => 'Couldn\'t open the pull request';

  @override
  String get gitSwitchBranch => 'Switch branch';

  @override
  String get gitPull => 'Pull';

  @override
  String get gitPullSuccess => 'Pulled from the remote';

  @override
  String get gitNewBranch => 'New branch';

  @override
  String get gitNewBranchHint => 'Branch name';

  @override
  String get gitNewBranchSuccess => 'Branch created and checked out';

  @override
  String get gitNewWorktree => 'New worktree';

  @override
  String get gitNewWorktreeSuccess => 'Worktree created';

  @override
  String get gitSwitchBranchTitle => 'Switch branch';

  @override
  String gitSwitchBranchCurrent(String branch) {
    return 'On $branch';
  }

  @override
  String get gitSwitchCarryTitle => 'Move your changes?';

  @override
  String gitSwitchCarryBody(String target, String current) {
    return 'You have uncommitted changes. Carry them to $target, or leave them on $current? Left changes are saved and restored when you switch back.';
  }

  @override
  String get gitSwitchCarry => 'Carry changes';

  @override
  String get gitSwitchLeave => 'Leave on current';

  @override
  String gitSwitchSuccess(String branch) {
    return 'Switched to $branch';
  }

  @override
  String get gitHistoryTitle => 'History';

  @override
  String get gitHistoryButton => 'View history';

  @override
  String get gitHistoryListView => 'List';

  @override
  String get gitHistoryGraphView => 'Graph';

  @override
  String get gitHistoryViewTooltip => 'Toggle view';

  @override
  String get gitHistoryCompact => 'Compact view';

  @override
  String get gitHistoryComfortable => 'Comfortable view';

  @override
  String get gitHistoryShowGraph => 'Show graph lines';

  @override
  String get gitHistoryHideGraph => 'Hide graph lines';

  @override
  String get gitHistoryBackToTop => 'Back to top';

  @override
  String get gitHistorySearch => 'Search commits';

  @override
  String get gitHistorySearchHint => 'Search by message, SHA or author';

  @override
  String get gitHistorySearchEmpty => 'No commits match';

  @override
  String get gitHistoryViewBranch => 'View branch or ref';

  @override
  String get gitHistoryPickBranchTitle => 'View history of…';

  @override
  String get gitHistoryHeadOption => 'Current branch (HEAD)';

  @override
  String get gitHistoryLocalSection => 'Local branches';

  @override
  String get gitHistoryRemoteSection => 'Remote branches';

  @override
  String gitHistoryViewingRef(String ref) {
    return 'Viewing $ref';
  }

  @override
  String get gitHistoryDiffSection => 'Diff';

  @override
  String get gitHistoryDiffTruncated =>
      'Diff truncated — too large to show in full.';

  @override
  String get gitHistoryNoFileChanges => 'No file changes in this commit.';

  @override
  String get gitHistoryNoTextDiff => 'No textual changes.';

  @override
  String get gitHistoryBinaryDiff => 'Binary file — no text diff.';

  @override
  String gitHistoryRenamedFrom(String oldPath) {
    return 'from $oldPath';
  }

  @override
  String get gitHistoryDetailLoadFailed => 'Couldn\'t load this commit';

  @override
  String get gitHistoryEmpty => 'No commits yet';

  @override
  String get gitHistoryEmptyBody =>
      'Once you commit changes they\'ll show up here.';

  @override
  String get gitHistoryLoadMore => 'Load older commits';

  @override
  String get gitHistoryLoadingMore => 'Loading…';

  @override
  String get gitHistoryErrorTitle => 'Couldn\'t load commit history';

  @override
  String get gitHistoryRetry => 'Retry';

  @override
  String get gitHistoryMergeBadge => 'Merge';

  @override
  String gitHistoryCommitBy(String name) {
    return 'by $name';
  }

  @override
  String get gitHistoryParentsLabel => 'Parents';

  @override
  String get gitHistoryDetailsTitle => 'Commit details';

  @override
  String get gitHistoryDetailsMessage => 'Full message';

  @override
  String get gitHistoryDetailsAuthor => 'Author';

  @override
  String get gitHistoryDetailsCommitter => 'Committer';

  @override
  String get gitHistoryDetailsDate => 'Date';

  @override
  String get gitHistoryDetailsStats => 'Changes';

  @override
  String gitHistoryDetailsFiles(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count files changed',
      one: '1 file changed',
    );
    return '$_temp0';
  }

  @override
  String gitHistoryDetailsParents(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count parents',
      one: '1 parent',
    );
    return '$_temp0';
  }

  @override
  String get gitHistoryCopySha => 'Copy SHA';

  @override
  String get gitHistoryCopiedSha => 'SHA copied';

  @override
  String get gitHistoryCopyMessage => 'Copy message';

  @override
  String get gitHistoryCopiedMessage => 'Message copied';

  @override
  String gitHistoryFilesTouched(int additions, int deletions, int files) {
    return '$additions additions, $deletions deletions, $files files';
  }

  @override
  String get pushChannelName => 'Agent activity';

  @override
  String get pushChannelDescription =>
      'Replies, errors and requests for you from your coding agents.';

  @override
  String get pushFallbackTitle => 'Uxnan';

  @override
  String pushTurnCompletedBody(String agent) {
    return '$agent replied';
  }

  @override
  String pushTurnErrorBody(String agent) {
    return '$agent reported an error';
  }

  @override
  String pushApprovalNeededBody(String agent) {
    return '$agent needs your approval';
  }

  @override
  String pushQuestionBody(String agent) {
    return '$agent has a question for you';
  }

  @override
  String get settingsTitle => 'Settings';

  @override
  String get settingsNotificationsSection => 'Notifications';

  @override
  String get settingsNotificationsHint =>
      'Choose which agent events notify you. These apply to background push and on-device notifications.';

  @override
  String get settingsNotificationsBackgroundOffNoGateway =>
      'The connected PC has no push gateway set up, so these notifications arrive only while Uxnan is open.';

  @override
  String get settingsNotificationsBackgroundOffDisabled =>
      'Background notifications are turned off on the connected PC, so these arrive only while Uxnan is open.';

  @override
  String get settingsTurnCompletedTitle => 'Replies';

  @override
  String get settingsTurnCompletedSubtitle =>
      'Notify me when an agent finishes responding.';

  @override
  String get settingsTurnErrorTitle => 'Errors';

  @override
  String get settingsTurnErrorSubtitle => 'Notify me when an agent run fails.';

  @override
  String get settingsNeedsInputTitle => 'Needs you';

  @override
  String get settingsNeedsInputSubtitle =>
      'Notify me when an agent asks for approval or asks me a question.';

  @override
  String get settingsConversationSection => 'Conversation';

  @override
  String get settingsShowThinkingTitle => 'Show agent thinking';

  @override
  String get settingsShowThinkingSubtitle =>
      'Display the agent\'s reasoning in a collapsible section.';

  @override
  String get settingsScrollOnSendTitle => 'Scroll to latest on send';

  @override
  String get settingsScrollOnSendSubtitle =>
      'Jump to your message when you send, even if you\'ve scrolled up.';

  @override
  String get settingsContextIndicatorTitle => 'Context indicator';

  @override
  String get settingsContextIndicatorSubtitle =>
      'Show the context-window percentage, the token count, or both.';

  @override
  String get settingsContextIndicatorPercentage => 'Percentage';

  @override
  String get settingsContextIndicatorTokens => 'Tokens';

  @override
  String get settingsContextIndicatorBoth => 'Both';

  @override
  String get settingsGitSection => 'Source control';

  @override
  String get settingsConfirmPushTitle => 'Confirm before push';

  @override
  String get settingsConfirmPushSubtitle =>
      'Ask before pushing — a push can\'t be undone.';

  @override
  String get settingsConfirmPrTitle => 'Confirm before pull request';

  @override
  String get settingsConfirmPrSubtitle => 'Ask before opening a pull request.';

  @override
  String get settingsModelsSection => 'Models';

  @override
  String get settingsAutonomousBannerTitle => 'Autonomous-mode banner';

  @override
  String get settingsAutonomousBannerSubtitle =>
      'Show it each time you open a conversation with an autonomous agent.';

  @override
  String get settingsAutonomousBannerHint =>
      'When on, a close button dismisses the banner just for the current visit and it reappears next time you open the conversation. Turn it off to hide the banner permanently.';

  @override
  String get settingsAppearanceSection => 'Appearance';

  @override
  String get settingsPersonalizationTitle => 'Personalization';

  @override
  String get settingsPersonalizationSubtitle =>
      'Theme, custom themes and language';

  @override
  String get personalizationTitle => 'Personalization';

  @override
  String get personalizationThemeSection => 'Theme';

  @override
  String get themeSystem => 'System';

  @override
  String get themeLight => 'Light';

  @override
  String get themeDark => 'Dark';

  @override
  String get themeCustom => 'Custom';

  @override
  String get personalizationCustomThemeSection => 'Custom theme';

  @override
  String get personalizationCustomThemeDescription =>
      'Design every Material 3 color role, export to JSON, or import a theme someone shared with you.';

  @override
  String get personalizationCustomThemeAuthor => 'New theme';

  @override
  String get personalizationCustomThemeAuthorSubtitle =>
      'Start from a seed color and fine-tune every role';

  @override
  String get personalizationCustomThemeEdit => 'Edit current theme';

  @override
  String get personalizationCustomThemeEditSubtitle =>
      'Tweak the light and dark color roles';

  @override
  String get personalizationCustomThemeReset => 'Use the default theme';

  @override
  String get personalizationCustomThemeResetSubtitle =>
      'Discard the custom theme and return to the brand baseline';

  @override
  String get customThemeEditorTitle => 'Custom theme';

  @override
  String get customThemeEditorLight => 'Light';

  @override
  String get customThemeEditorDark => 'Dark';

  @override
  String get customThemeEditorName => 'Name';

  @override
  String get customThemeEditorDescription => 'Description';

  @override
  String get customThemeEditorNameHint => 'e.g. Midnight Purple';

  @override
  String get customThemeEditorDescriptionHint => 'Optional';

  @override
  String get customThemeEditorDeriveFromSeed => 'Derive from seed';

  @override
  String get customThemeEditorSeedHint => 'Seed color';

  @override
  String get customThemeEditorRole => 'Role';

  @override
  String get customThemeEditorResetRole => 'Reset role';

  @override
  String get customThemeEditorResetBrightness => 'Reset brightness';

  @override
  String get customThemeEditorExport => 'Export';

  @override
  String get customThemeEditorImport => 'Import';

  @override
  String get customThemeEditorSave => 'Save';

  @override
  String get customThemeEditorExportDialogTitle => 'Theme JSON';

  @override
  String get customThemeEditorExportDialogBody =>
      'Share the JSON below — paste it into any device signed in to your account to recreate the theme.';

  @override
  String get customThemeEditorImportDialogTitle => 'Import theme';

  @override
  String get customThemeEditorImportDialogBody =>
      'Paste a theme JSON exported from another device.';

  @override
  String get customThemeEditorImportFieldHint => 'Paste theme JSON here';

  @override
  String get customThemeEditorCopied => 'Theme JSON copied to clipboard';

  @override
  String get customThemeEditorImported => 'Theme imported';

  @override
  String get customThemeEditorImportFailed =>
      'Could not import theme — check the JSON.';

  @override
  String get customThemeEditorResetConfirmTitle => 'Reset theme?';

  @override
  String get customThemeEditorResetConfirmBody =>
      'The current custom theme will be discarded and the app will return to the brand baseline.';

  @override
  String get customThemeEditorResetConfirmAction => 'Reset';

  @override
  String get customThemeEditorDeriveSeedTitle => 'Derive from seed';

  @override
  String get customThemeEditorDeriveSeedBody =>
      'Pick a single seed color; every role for the selected brightness will be regenerated from it via Material 3.';

  @override
  String get customThemeEditorPickColorTitle => 'Pick color';

  @override
  String get customThemeEditorResetRoleConfirm =>
      'Reset this role to its derived value?';

  @override
  String get customThemeEditorDefaultName => 'Custom theme';

  @override
  String get customThemeEditorSaved => 'Theme JSON saved';

  @override
  String get customThemeEditorSaveFailed => 'Couldn\'t save the theme JSON';

  @override
  String get customThemeEditorShareFile => 'Share file';

  @override
  String get personalizationLanguageSection => 'Language';

  @override
  String get personalizationUseCustomThemeLabel => 'Use a custom theme';

  @override
  String get personalizationUseCustomThemeSubtitle =>
      'Replace System/Light/Dark with one of your saved themes.';

  @override
  String get personalizationCustomThemesHeader => 'Custom themes';

  @override
  String get personalizationCustomThemeActiveBadge => 'Active';

  @override
  String get personalizationCustomThemeBuiltInBadge => 'Built-in';

  @override
  String get personalizationCustomThemeExport => 'Export JSON';

  @override
  String get personalizationCustomThemeExportCopy => 'Copy to clipboard';

  @override
  String get personalizationCustomThemeExportFile => 'Save to file';

  @override
  String get personalizationCustomThemeNewDialogTitle => 'New custom theme';

  @override
  String get personalizationCustomThemeNewDialogBody =>
      'Pick a seed color and the brightness the new theme should target.';

  @override
  String get personalizationCustomThemeDelete => 'Delete';

  @override
  String get personalizationCustomThemeDeleteConfirmTitle => 'Delete theme?';

  @override
  String get personalizationCustomThemeDeleteConfirmBody =>
      'This removes the theme from your library. This can\'t be undone.';

  @override
  String get personalizationCustomThemeDeleteConfirmAction => 'Delete';

  @override
  String get personalizationCustomThemeDeleteFailed =>
      'Built-in themes can\'t be deleted';

  @override
  String get personalizationCustomThemesImportAction => 'Import theme';

  @override
  String get personalizationCustomThemesImportActionSubtitle =>
      'Paste a single theme or a list of themes as JSON';

  @override
  String get personalizationCustomThemesExportAllAction => 'Export all themes';

  @override
  String get personalizationCustomThemesExportAllActionSubtitle =>
      'Copy the whole library as a single JSON document';

  @override
  String get personalizationCustomThemesResetAction => 'Reset library';

  @override
  String get personalizationCustomThemesResetActionSubtitle =>
      'Restore the built-in examples and discard authored themes';

  @override
  String get personalizationCustomThemesImportDialogTitle => 'Import theme';

  @override
  String get personalizationCustomThemesImportDialogBody =>
      'Paste a theme JSON exported from another device. You can paste a single theme or a JSON array of themes to import them all at once.';

  @override
  String get personalizationCustomThemesImportFieldHint =>
      'Paste theme JSON here';

  @override
  String get themeImportFromFile => 'From file';

  @override
  String get themeImportFromUrl => 'From URL';

  @override
  String get themeImportUrlTitle => 'Import from URL';

  @override
  String get themeImportUrlHint => 'https://…/theme.json';

  @override
  String get themeImportUrlFetch => 'Fetch';

  @override
  String get themeImportUrlInvalid => 'Enter a valid http(s):// URL.';

  @override
  String get themeImportUrlError => 'Couldn\'t fetch a theme from that URL.';

  @override
  String get themeImportFileError => 'Couldn\'t read that file.';

  @override
  String get personalizationCustomThemesImportSuccess => 'Theme imported';

  @override
  String get personalizationCustomThemesImportPartial =>
      'Some themes couldn\'t be imported';

  @override
  String get personalizationCustomThemesImportFailed =>
      'Could not import — check the JSON';

  @override
  String get personalizationCustomThemesCopied =>
      'Theme JSON copied to clipboard';

  @override
  String get personalizationCustomThemesCopiedAll =>
      'Library JSON copied to clipboard';

  @override
  String get personalizationCustomThemesSaved => 'Library JSON saved';

  @override
  String get personalizationCustomThemesSaveFailed =>
      'Couldn\'t save the library JSON';

  @override
  String get themeManagerTitle => 'Themes';

  @override
  String get themeManagerEmptyTitle => 'No themes yet';

  @override
  String get themeManagerEmptyBody =>
      'Create one from a seed color or import a theme JSON.';

  @override
  String get themeBrightnessDual => 'Light & dark';

  @override
  String get themeBrightnessLightOnly => 'Light only';

  @override
  String get themeBrightnessDarkOnly => 'Dark only';

  @override
  String themeManagerSelectedCount(int count) {
    return '$count selected';
  }

  @override
  String get themeManagerSelectAll => 'Select all';

  @override
  String get themeManagerExitSelection => 'Cancel selection';

  @override
  String get themeManagerDeleteSelectedTitle => 'Delete selected themes?';

  @override
  String themeManagerDeleteSelectedBody(int count) {
    return 'This removes $count theme(s) from your library. Built-in themes are kept and can\'t be deleted. This can\'t be undone.';
  }

  @override
  String get themeManagerBuiltInsSkipped =>
      'Built-in themes can\'t be deleted and were kept.';

  @override
  String get themeNewSheetBody =>
      'Pick a seed color. We\'ll generate a full Material 3 light and dark theme you can fine-tune.';

  @override
  String get themeNewSheetCreate => 'Create & edit';

  @override
  String get customThemeEditorAddDarkSide => 'Add a dark side';

  @override
  String get customThemeEditorAddLightSide => 'Add a light side';

  @override
  String customThemeEditorSingleNote(String brightness) {
    return 'Only the $brightness side is defined; the other is generated automatically.';
  }

  @override
  String personalizationManageThemesSubtitle(int count) {
    return '$count saved';
  }

  @override
  String get languageSystemDefault => 'System default';

  @override
  String get appVersionStage => 'ALPHA';

  @override
  String get actionEnterCode => 'Enter a code instead';

  @override
  String get manualCodeTitle => 'Pair with a code';

  @override
  String get manualCodeIntro =>
      'On your PC, the bridge shows a host and a short pairing code. Enter them here to pair without scanning a QR.';

  @override
  String get manualCodeHostLabel => 'Bridge host';

  @override
  String get manualCodeHostHint => '192.168.1.100:19850';

  @override
  String get manualCodeCodeLabel => 'Pairing code';

  @override
  String get manualCodeCodeHint => 'e.g. 7Q4K2F9P';

  @override
  String get manualCodeConnect => 'Pair';

  @override
  String get manualCodeConnecting => 'Resolving code…';

  @override
  String get manualCodeFormTitle => 'Bridge details';

  @override
  String get manualCodeBrowse => 'Browse nearby bridges';

  @override
  String get manualCodeBrowseHint =>
      'Find a bridge on your Wi-Fi automatically';

  @override
  String get bridgeDiscoveryTitle => 'Nearby bridges';

  @override
  String get bridgeDiscoverySearching => 'Searching your network…';

  @override
  String get bridgeDiscoveryEmpty =>
      'No bridges found yet. Make sure the bridge is running on the same Wi-Fi, or type the host below.';

  @override
  String get manualCodeErrorInvalidInput =>
      'Enter the bridge host and the pairing code.';

  @override
  String get manualCodeErrorNetwork =>
      'Couldn\'t reach the bridge at any of the tried addresses. If the PC is on Tailscale, enter its 100.x address; if you\'re on the same Wi-Fi, use its local network IP. Once paired, the connection can also fall back to the relay.';

  @override
  String get manualCodeErrorInvalidCode =>
      'That code is wrong or has expired. Generate a new one on your PC.';

  @override
  String get manualCodeErrorRateLimited =>
      'Too many attempts. Wait a moment and try again.';

  @override
  String get manualCodeErrorServer =>
      'The bridge couldn\'t complete pairing. Try again.';

  @override
  String get manualCodeErrorPayload =>
      'The bridge sent an invalid pairing response.';

  @override
  String get gitRevertLast => 'Revert last commit';

  @override
  String get gitRevertConfirmTitle => 'Revert the last commit?';

  @override
  String get gitRevertConfirmBody =>
      'Creates a new commit that undoes the last one. History is kept (unlike Undo commit). You can push it like any commit.';

  @override
  String get gitRevertSuccess => 'Last commit reverted';

  @override
  String get gitRemoveWorktree => 'Remove worktree';

  @override
  String get gitRemoveWorktreeConfirmTitle => 'Remove this worktree?';

  @override
  String get gitRemoveWorktreeConfirmBody =>
      'Deletes the worktree folder backing this conversation (the branch is kept). The conversation\'s workspace will no longer exist.';

  @override
  String get gitRemoveWorktreeForceTitle => 'Worktree has changes';

  @override
  String get gitRemoveWorktreeForceBody =>
      'The worktree has uncommitted or untracked changes. Force-remove and lose them?';

  @override
  String get gitForceRemove => 'Force remove';

  @override
  String get gitDeleteBranch => 'Delete branch';

  @override
  String get gitDeleteBranchConfirmTitle => 'Delete branch?';

  @override
  String gitDeleteBranchConfirmBody(String branch) {
    return 'Delete the local branch \"$branch\"?';
  }

  @override
  String get gitDeleteBranchForceTitle => 'Branch not merged';

  @override
  String gitDeleteBranchForceBody(String branch) {
    return '\"$branch\" isn\'t fully merged. Force-delete and lose its unmerged commits?';
  }

  @override
  String get gitForceDelete => 'Force delete';

  @override
  String get conversationCwdMissing =>
      'This conversation\'s folder no longer exists. Reconnect or remove it.';

  @override
  String get conversationAutonomousMode =>
      'This agent runs in autonomous mode — it acts and edits without asking for approval first.';

  @override
  String get conversationAutonomousModeDismiss => 'Dismiss';

  @override
  String get fileBrowserTitle => 'Files';

  @override
  String get fileBrowserSearch => 'Search files';

  @override
  String get fileBrowserSearchHint => 'Search files in this project';

  @override
  String get fileBrowserSearchEmpty => 'No matching files';

  @override
  String get fileBrowserSearchFailed => 'Couldn\'t search files';

  @override
  String get fileBrowserShowExtensions => 'Show file extensions';

  @override
  String get fileBrowserShowHidden => 'Show hidden files';

  @override
  String get fileBrowserShowDetails => 'Show file details';

  @override
  String get fileBrowserCompactRows => 'Compact rows';

  @override
  String get fileBrowserCollapseAll => 'Collapse all folders';

  @override
  String get fileBrowserCopyPath => 'Copy workspace path';

  @override
  String get fileBrowserPathCopied => 'Workspace path copied';

  @override
  String get fileBrowserEmpty => 'This folder is empty';

  @override
  String get fileBrowserEmptyTitle => 'Nothing here';

  @override
  String get fileBrowserLoadFailed => 'Couldn\'t load the workspace';

  @override
  String get fileBrowserOpenTooltip => 'Browse files';

  @override
  String get fileViewerViewSource => 'View source';

  @override
  String get fileViewerViewPreview => 'View preview';

  @override
  String get fileViewerShowDiff => 'Show diff';

  @override
  String get fileViewerHideDiff => 'Hide diff';

  @override
  String fileViewerLinkCopied(String href) {
    return 'Link copied: $href';
  }

  @override
  String get fileViewerBinaryTitle => 'Binary file';

  @override
  String get fileViewerBinaryBody =>
      'Binary files can\'t be previewed on the phone. Pull the file to your PC to inspect it.';

  @override
  String get fileViewerLoadFailed => 'Couldn\'t open this file';

  @override
  String get fileViewerMediaUnavailable =>
      'The preview data isn\'t available. Pull down to try loading it again.';

  @override
  String get fileViewerPdfInvalid =>
      'The bridge didn\'t return the original PDF bytes. Update or restart the bridge, then try again.';

  @override
  String get markdownAlertNote => 'Note';

  @override
  String get markdownAlertTip => 'Tip';

  @override
  String get markdownAlertImportant => 'Important';

  @override
  String get markdownAlertWarning => 'Warning';

  @override
  String get markdownAlertCaution => 'Caution';

  @override
  String get markdownDetails => 'Details';

  @override
  String get fileViewerModePreview => 'Preview';

  @override
  String get fileViewerModeSource => 'Source';

  @override
  String get fileViewerEdit => 'Edit file';

  @override
  String get fileViewerSave => 'Save';

  @override
  String get fileViewerSaved => 'File saved';

  @override
  String fileViewerSaveFailed(String error) {
    return 'Couldn\'t save this file: $error';
  }

  @override
  String get fileViewerDiscardTitle => 'Discard changes?';

  @override
  String get fileViewerDiscardBody =>
      'Your edits to this file haven\'t been saved. Discard them?';

  @override
  String get fileViewerDiscard => 'Discard';

  @override
  String get fileViewerKeepEditing => 'Keep editing';

  @override
  String get settingsUpdatesSection => 'Updates';

  @override
  String get updateCheckTitle => 'Check for updates';

  @override
  String get updateCheckSubtitle =>
      'See if a newer version of Uxnan is available.';

  @override
  String get updateCheckAction => 'Check now';

  @override
  String get updateStatusChecking => 'Checking for updates…';

  @override
  String get updateStatusUpToDate => 'You\'re on the latest version.';

  @override
  String get updateStatusUnsupported =>
      'In-app updates aren\'t available for this build.';

  @override
  String get updateStatusError =>
      'Couldn\'t check for updates. Try again later.';

  @override
  String get updateAvailableTitle => 'Update available';

  @override
  String get updateAvailableBody =>
      'A new version of Uxnan is ready to install.';

  @override
  String updateAvailableBodyVersion(String version) {
    return 'Uxnan $version is ready to install.';
  }

  @override
  String get updateAction => 'Update';

  @override
  String get updateActionStarting => 'Starting…';

  @override
  String get updateDismissAction => 'Not now';

  @override
  String get bridgeUpdateTitle => 'Bridge update available';

  @override
  String get bridgeUpdateBody =>
      'Your PC\'s Uxnan bridge is out of date. Update it on your computer for the latest features and fixes.';

  @override
  String bridgeUpdateBodyVersion(String version) {
    return 'A newer bridge ($version) is available. Update it on your computer for the latest features and fixes.';
  }

  @override
  String bridgeUpdateBodyApply(String version) {
    return '$version is available. Update the bridge from here: it installs the new version and restarts, never while a turn is running.';
  }

  @override
  String get bridgeUpdateOlder =>
      'The bridge on your PC is older than this app. Update it on your computer to use everything this version offers.';

  @override
  String get bridgeUpdateAction => 'Update';

  @override
  String get bridgeCheckNowAction => 'Check for a newer bridge';

  @override
  String get bridgeUpdatingTitle => 'Updating the bridge';

  @override
  String bridgeUpdatingBody(String version) {
    return 'Installing $version. Your PC reconnects in a moment.';
  }

  @override
  String get bridgeUpdateFailedTitle => 'The bridge could not update';

  @override
  String get bridgeUpdateRunOnPc => 'Or run this on your PC:';

  @override
  String bridgeUpdatedSnack(String version) {
    return 'The bridge is now $version';
  }

  @override
  String get settingsUpdatesBridgeGroup => 'Bridge on your PC';

  @override
  String get bridgeVersionTitle => 'Uxnan bridge';

  @override
  String get bridgeVersionNotConnected =>
      'Connect to your PC to see its bridge';

  @override
  String bridgeVersionUpToDate(String version) {
    return '$version · up to date';
  }

  @override
  String bridgeVersionAvailable(String current, String latest) {
    return '$current · $latest is available';
  }

  @override
  String bridgeVersionOlder(String version) {
    return '$version · older than this app — update it on your PC';
  }

  @override
  String bridgeVersionUpdating(String version) {
    return 'Updating to $version…';
  }

  @override
  String bridgeVersionFailed(String version) {
    return '$version · the last update failed';
  }

  @override
  String get agentUpdatesGroup => 'Agents on your PC';

  @override
  String get agentUpdatesCheck => 'Check for new versions';

  @override
  String agentUpdateOnPc(String current, String latest) {
    return '$current · $latest is available — update it on your PC';
  }

  @override
  String get bridgeUpdateDismiss => 'Dismiss';

  @override
  String get updateWhatsNewLabel => 'What\'s new';

  @override
  String get updateCurrentVersionTitle => 'Current version';

  @override
  String get updateDownloadAction => 'Download';

  @override
  String get updateInstallAction => 'Install now';

  @override
  String get updateStatusDownloading => 'Downloading update…';

  @override
  String updateStatusDownloadingPercent(int percent) {
    return 'Downloading update… $percent%';
  }

  @override
  String get updateStatusDownloaded => 'Update downloaded — ready to install.';

  @override
  String get updateStatusInstalling => 'Installing update…';

  @override
  String get updateIntervalSectionTitle => 'Check automatically';

  @override
  String get updateIntervalEveryLaunch => 'Every launch';

  @override
  String get updateIntervalEvery6h => 'Every 6 hours';

  @override
  String get updateIntervalEvery12h => 'Every 12 hours';

  @override
  String get updateIntervalEvery24h => 'Every day';

  @override
  String get updateIntervalEvery48h => 'Every 2 days';

  @override
  String get updateIntervalWeekly => 'Every week';

  @override
  String get updateIntervalMonthly => 'Every month';

  @override
  String get settingsNotificationsNavSubtitle => 'Replies, errors and delivery';

  @override
  String get settingsConversationNavSubtitle =>
      'Thinking, models, context and templates';

  @override
  String get settingsModelsNavSubtitle => 'Model picker options';

  @override
  String get settingsGitNavSubtitle => 'Push and pull-request confirmations';

  @override
  String get settingsUpdatesNavSubtitle =>
      'Version, check schedule and install';

  @override
  String get settingsAboutSection => 'About';

  @override
  String get settingsAboutTitle => 'About Uxnan';

  @override
  String get settingsAboutSubtitle => 'App info and developer';

  @override
  String get settingsLicensesTitle => 'Open-source licenses';

  @override
  String get settingsLicensesSubtitle => 'Third-party packages Uxnan uses';

  @override
  String get aboutDescription =>
      'Drive your PC coding agents from your phone — end-to-end encrypted.';

  @override
  String get aboutDeveloperSection => 'Developer';

  @override
  String get aboutSourceCodeTitle => 'Source code';

  @override
  String get aboutSourceCodeSubtitle => 'View the project on GitHub';

  @override
  String get aboutLegalSection => 'Legal';

  @override
  String aboutVersionLabel(String version) {
    return 'Version $version';
  }

  @override
  String get licensesEmpty => 'No licenses found.';

  @override
  String licenseCountLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count licenses',
      one: '1 license',
    );
    return '$_temp0';
  }

  @override
  String get settingsGeneralSection => 'General';

  @override
  String get settingsWorkspaceSection => 'Workspace';

  @override
  String get settingsSystemSection => 'System';

  @override
  String get settingsConversationAgentsGroup => 'Agents';

  @override
  String get settingsConversationPiGroup => 'Autonomous agents';

  @override
  String get settingsConversationChatGroup => 'Conversation';

  @override
  String get settingsNotificationsEventsGroup => 'Agent events';

  @override
  String get settingsGitConfirmationsGroup => 'Confirmations';

  @override
  String get settingsUpdatesVersionGroup => 'Version';

  @override
  String get conversationCompactionTitle => 'Context compacted';

  @override
  String get conversationCompactionManual =>
      'You asked the agent to summarize earlier context.';

  @override
  String get conversationCompactionThreshold =>
      'Earlier context was summarized after reaching the agent\'s limit.';

  @override
  String get conversationCompactionOverflow =>
      'Earlier context was summarized after exceeding the available window.';

  @override
  String get conversationCompactionAutomatic =>
      'Earlier context was summarized automatically.';

  @override
  String get conversationCompactionUnknown =>
      'Earlier messages were summarized to free context.';

  @override
  String conversationCompactionTokens(String before, String after) {
    return 'Context reduced from $before to about $after tokens.';
  }

  @override
  String get conversationShowWork => 'Show the work';

  @override
  String conversationWorkedFor(String time) {
    return 'Worked for $time';
  }

  @override
  String get licensesError => 'Couldn\'t load the licenses.';

  @override
  String get spendTitle => 'What your agents spent';

  @override
  String spendPeriodDays(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get spendMetricCost => 'Cost';

  @override
  String get spendMetricTokens => 'Tokens';

  @override
  String get spendReading => 'Reading your agents\' history…';

  @override
  String get spendNoData =>
      'Connect to a PC to see what its agents spent — its bridge reads every session they recorded, chats and terminal alike.';

  @override
  String get spendEmpty => 'Nothing spent in this period.';

  @override
  String get spendChartLabel => 'Spend per day, stacked by agent';

  @override
  String get spendTokensNoPrice => 'Tokens — no known price';

  @override
  String get spendCostEstimated => 'Billed plus estimated at API prices';

  @override
  String get spendCostBilled => 'As billed by the providers';

  @override
  String get spendTokensTotal => 'Tokens read and written';

  @override
  String spendResponses(int count, String formatted) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$formatted responses',
      one: '1 response',
    );
    return '$_temp0';
  }

  @override
  String spendTokensInline(String tokens) {
    return '$tokens tokens';
  }

  @override
  String spendCachedShare(int pct) {
    return '$pct% from cache';
  }

  @override
  String spendUnpriced(String tokens) {
    return '$tokens tokens with no known price';
  }

  @override
  String get spendNothingThatDay => 'Nothing that day';

  @override
  String get spendDayTotal => 'Total';

  @override
  String get spendNoPrice => 'No price';

  @override
  String get spendTopModels => 'Top models';

  @override
  String get spendEstimateNote =>
      'Where a CLI does not record what was billed, cost is estimated at the provider\'s public API prices; a subscription plan pays a flat fee instead.';

  @override
  String profileAgentFigures(String conversations, String messages) {
    return '$conversations chats · $messages messages';
  }

  @override
  String get profileAvatarTitle => 'Profile picture';

  @override
  String get profilePcsTitle => 'Your PCs';

  @override
  String get profilePcOnline => 'Connected now';

  @override
  String profilePcSpent30(String amount) {
    return '$amount in 30 days';
  }

  @override
  String get usageLimitsTitle => 'Plan limits';

  @override
  String usageLimitsFrom(String pc) {
    return 'As $pc reads them now';
  }

  @override
  String get usageNoWindow => 'This account reports no limit window.';

  @override
  String get usagePaceOk => 'On pace';

  @override
  String usagePaceRunsOut(String duration) {
    return 'At this pace you hit the limit in $duration';
  }

  @override
  String usageResetsAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count resets available',
      one: '1 reset available',
    );
    return '$_temp0';
  }

  @override
  String usageResetExpires(String date) {
    return 'next expires $date';
  }

  @override
  String get usageResetEntry => 'Reset';

  @override
  String usageResetEntryExpires(String date) {
    return 'expires $date';
  }

  @override
  String usageRedeemInCli(String cli, String command) {
    return 'Use one in $cli with $command.';
  }

  @override
  String get usageRedeemAction => 'Redeem';

  @override
  String get usageRedeemTitle => 'Redeem a reset?';

  @override
  String usageRedeemBody(int remaining) {
    String _temp0 = intl.Intl.pluralLogic(
      remaining,
      locale: localeName,
      other:
          'Your limit goes back to zero now. $remaining resets will be left.',
      one: 'Your limit goes back to zero now. 1 reset will be left.',
      zero: 'Your limit goes back to zero now. It is your last reset.',
    );
    return '$_temp0';
  }

  @override
  String get usageAccountSubscription => 'Subscription';

  @override
  String get usageAccountPayAsYouGo => 'Pay as you go';

  @override
  String get usageAccountFree => 'Free';

  @override
  String get usageAccountTeam => 'Team';

  @override
  String get usageAccountEnterprise => 'Enterprise';

  @override
  String questionStep(int n, int total) {
    return '$n of $total';
  }

  @override
  String get questionNext => 'Next';

  @override
  String get questionBack => 'Previous question';

  @override
  String get queuedMessageSendNow => 'Send now';

  @override
  String get queuedSendNowStopping => 'Stop the agent and send this now';

  @override
  String get composerAttachFile => 'File';

  @override
  String composerFilesLimit(int count) {
    return 'A message carries up to $count files.';
  }

  @override
  String composerFileTooLarge(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count files were left out: larger than 20 MB.',
      one: 'A file was left out: larger than 20 MB.',
    );
    return '$_temp0';
  }

  @override
  String composerPlanLine(String plan, String window, int percent) {
    return '$plan · $window $percent% used';
  }

  @override
  String get relayFailureBridgeOffline =>
      'Your PC is offline or its bridge is stopped.';

  @override
  String get relayFailureNotPaired =>
      'This phone is no longer paired with the PC — pair again.';

  @override
  String get relayFailureFull =>
      'Too many phones are connected through the relay.';

  @override
  String get relayFailureUnreachable => 'Can\'t reach your relay.';

  @override
  String deviceNoRemoteRoute(String device) {
    return 'Can\'t reach $device from this network: its remote access is off. Turn it on from the PC — or from here, the next time you\'re on the same network.';
  }

  @override
  String get remoteAccessHintTitle => 'Reach this PC away from home';

  @override
  String get remoteAccessHintSetUpBody =>
      'Set up remote access to keep reaching this PC away from home.';

  @override
  String get remoteAccessHintTurnOnBody =>
      'Remote access is off on this PC. Turn it on to keep reaching it away from home.';

  @override
  String get remoteAccessHintSetUpAction => 'Set up';

  @override
  String get remoteAccessHintTurnOnAction => 'Turn on';

  @override
  String get remoteAccessHintDismiss => 'Don\'t suggest again';

  @override
  String get remoteAccessTitle => 'Remote access';

  @override
  String get remoteAccessIntro =>
      'Three ways to reach this PC from your phone:';

  @override
  String get remoteAccessSameNetworkTitle => 'Same network';

  @override
  String get remoteAccessSameNetworkBody =>
      'Works already — nothing to set up.';

  @override
  String get remoteAccessTailscaleTitle => 'Tailscale';

  @override
  String get remoteAccessTailscaleBody =>
      'Works automatically when it\'s on both this phone and the PC.';

  @override
  String get remoteAccessRelayTitle => 'Your own relay';

  @override
  String get remoteAccessRelayBody =>
      'Works from any network. Needs a free Cloudflare account.';

  @override
  String get relaySetUpAction => 'Set up your relay';

  @override
  String get relayConnectToManage =>
      'Connect to this PC to set up or manage its relay.';

  @override
  String get relayYourRelay => 'Your relay';

  @override
  String get relayStateConnected => 'Connected';

  @override
  String get relayStateConnecting => 'Connecting…';

  @override
  String get relayStateError => 'Not working';

  @override
  String get relayStateOn => 'On';

  @override
  String get relayStateOff => 'Off';

  @override
  String relayPhonesConnected(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count phones connected through it',
      one: '1 phone connected through it',
      zero: 'No phones connected through it',
    );
    return '$_temp0';
  }

  @override
  String get relayEnabledTitle => 'Reach this PC from anywhere';

  @override
  String get relayEnabledSubtitle =>
      'Phones away from home connect through your relay.';

  @override
  String get relaySwitchPendingOn => 'Turns on when the PC is reachable again.';

  @override
  String get relaySwitchPendingOff =>
      'Turns off when the PC is reachable again.';

  @override
  String get relaySwitchKept =>
      'Saved. Your PC hears it the next time it\'s reachable.';

  @override
  String get relayUpdateTitle => 'Update relay';

  @override
  String relayUpdateSubtitle(String version) {
    return 'Version $version is available';
  }

  @override
  String get relayUpdating => 'Updating your relay…';

  @override
  String get relayUpdated => 'Your relay is up to date.';

  @override
  String get relayRotateTitle => 'New address';

  @override
  String get relayRotateSubtitle => 'The current address stops working.';

  @override
  String get relayRotateConfirmTitle => 'Give your relay a new address?';

  @override
  String get relayRotateConfirmBody =>
      'The current address stops working right away. A phone that is away from home reconnects after it next connects to this PC on your home network.';

  @override
  String get relayRotateConfirm => 'New address';

  @override
  String get relayRotated => 'Your relay has a new address.';

  @override
  String get relayRemoveTitle => 'Remove relay';

  @override
  String get relayRemoveSubtitle =>
      'Phones then reach this PC only on the same network or Tailscale.';

  @override
  String get relayRemoveConfirmTitle => 'Remove your relay?';

  @override
  String get relayRemoveConfirmBody =>
      'Phones away from home can\'t reach this PC until you set up a relay again.';

  @override
  String get relayRemoveDeleteWorker =>
      'Also delete it from your Cloudflare account';

  @override
  String get relayRemoveConfirm => 'Remove';

  @override
  String get relayRemoving => 'Removing your relay…';

  @override
  String get relayRemoved => 'Relay removed.';

  @override
  String get relayTokenTitle => 'Cloudflare API token';

  @override
  String get relayTokenBody =>
      'Your PC needs the token for this. It travels end-to-end encrypted to your PC and is never kept on this phone.';

  @override
  String get relayTokenLabel => 'API token';

  @override
  String get relayTokenShow => 'Show token';

  @override
  String get relayTokenHide => 'Hide token';

  @override
  String get relayRememberToken => 'Remember the token on the PC';

  @override
  String get relayRememberTokenHint =>
      'Kept in the PC\'s system keychain, so updating or removing the relay won\'t ask for it again.';

  @override
  String get relayTokenContinue => 'Continue';

  @override
  String get relayActionNoAnswer => 'Your PC didn\'t answer. Try again.';

  @override
  String get relaySetupTitle => 'Set up your relay';

  @override
  String get relaySetupIntro =>
      'Your PC deploys a small relay into your own free Cloudflare account. Then this phone reaches your PC from any network — end-to-end encrypted, so the relay only ever sees sealed envelopes.';

  @override
  String get relaySetupStepToken => 'Create an API token';

  @override
  String get relaySetupStepTokenBody =>
      'In Cloudflare, open API Tokens, choose Create Token and use the template “Edit Cloudflare Workers”.';

  @override
  String get relaySetupOpenCloudflare => 'Open Cloudflare API tokens';

  @override
  String get relaySetupStepAccount => 'Copy your account ID';

  @override
  String get relaySetupStepAccountBody =>
      'It\'s the long code after dash.cloudflare.com/ in the address bar once you\'re signed in, and it\'s also on the Workers & Pages overview.';

  @override
  String get relaySetupAccountLabel => 'Account ID';

  @override
  String get relaySetupAccountHint => '32 letters and numbers';

  @override
  String get relaySetupMissingFields => 'Enter the account ID and the token.';

  @override
  String get relaySetupDeploy => 'Deploy relay';

  @override
  String get relaySetupDeploying => 'Deploying…';

  @override
  String get relaySetupDeployingHint =>
      'This can take up to a minute. Keep the app open.';

  @override
  String get relaySetupDone => 'Your relay is ready.';

  @override
  String get pcRelaySameNetworkUnreachable =>
      'On the same Wi-Fi, but the PC didn\'t answer directly (the network may isolate devices) — using your relay.';

  @override
  String get conversationViewAnnotate => 'Annotate';

  @override
  String get conversationViewStopAnnotating => 'Stop annotating';

  @override
  String get conversationViewExpand => 'Expand view';

  @override
  String get conversationViewLinkTitle => 'Open link?';

  @override
  String get conversationViewLinkCancel => 'Cancel';

  @override
  String get conversationViewLinkOpen => 'Open';

  @override
  String get conversationViewAddedToComposer =>
      'Added to the conversation composer';

  @override
  String conversationViewNotesCount(int count) {
    return '$count notes';
  }

  @override
  String get conversationViewAddToMessage => 'Add to message';

  @override
  String get conversationViewDiscardNotes => 'Discard notes';

  @override
  String conversationViewNote(int n) {
    return 'Note $n';
  }

  @override
  String get conversationViewDelete => 'Delete';

  @override
  String get conversationViewSaveNote => 'Save note';

  @override
  String get conversationViewCouldNotLoadRetry => 'Could not load view · Retry';

  @override
  String get conversationViewLoadInteractive => 'Load interactive view';

  @override
  String get conversationWorkLogOffline =>
      'The steps load when your computer is connected.';

  @override
  String get conversationWorkLogLoadFailed => 'Couldn\'t load the steps.';

  @override
  String get conversationWorkLogMore => 'Show more steps';

  @override
  String conversationWorkCommands(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count commands',
      one: '1 command',
    );
    return '$_temp0';
  }

  @override
  String conversationWorkTools(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count tool calls',
      one: '1 tool call',
    );
    return '$_temp0';
  }

  @override
  String conversationWorkFailed(int count) {
    return '$count failed';
  }

  @override
  String conversationEditedFile(String file) {
    return 'Edited $file';
  }

  @override
  String get conversationStepFullOutput => 'Show full output';

  @override
  String conversationStepOutputTail(int shown, int total) {
    final intl.NumberFormat shownNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String shownString = shownNumberFormat.format(shown);
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);

    return 'Last $shownString of $totalString characters';
  }

  @override
  String conversationDiffMoreLines(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count more lines',
      one: '1 more line',
    );
    return '$_temp0';
  }

  @override
  String get turnDetailCommandTitle => 'Command';

  @override
  String get turnDetailOutputHeader => 'Output';

  @override
  String turnDetailExitCode(int code) {
    return 'Exit code $code';
  }

  @override
  String get turnDetailInputHeader => 'Input';

  @override
  String get turnDetailResultHeader => 'Result';

  @override
  String turnDetailEditHeader(int index, int total) {
    return 'Edit $index of $total';
  }

  @override
  String get turnDetailOffline => 'Connect to your computer to see this.';

  @override
  String get turnDetailTooLarge => 'This is too large to send to your phone.';

  @override
  String get turnDetailFailed => 'Couldn\'t load this.';

  @override
  String get turnDetailEmpty => 'Nothing to show.';

  @override
  String get turnDetailCopied => 'Copied to clipboard';

  @override
  String get spacesOtherConversations => 'Other conversations';

  @override
  String get catalogTitle => 'Conversations';

  @override
  String get catalogSearchHint => 'Search titles and what was said';

  @override
  String get catalogScopeProject => 'This project';

  @override
  String get catalogScopeAll => 'All';

  @override
  String get catalogFilterAgent => 'Agent';

  @override
  String get catalogAnyAgent => 'Any agent';

  @override
  String get catalogFilterState => 'State';

  @override
  String get catalogStateAny => 'Any state';

  @override
  String get catalogStateWorking => 'Working';

  @override
  String get catalogStateNeedsYou => 'Needs you';

  @override
  String get catalogStateDone => 'Finished, unread';

  @override
  String get catalogStateIdle => 'Idle';

  @override
  String get catalogFilterOrigin => 'Origin';

  @override
  String get catalogOriginAny => 'Started anywhere';

  @override
  String get catalogOriginPhone => 'Started on a phone';

  @override
  String get catalogOriginDesktop => 'Started on the desktop';

  @override
  String get catalogFilterArchived => 'Archived';

  @override
  String get catalogClosed => 'Closed';

  @override
  String get catalogGroupToday => 'Today';

  @override
  String get catalogGroupWeek => 'This week';

  @override
  String get catalogGroupEarlier => 'Earlier';

  @override
  String get catalogTitlesSection => 'Titles';

  @override
  String get catalogContentSection => 'In what was said';

  @override
  String get catalogSearching => 'Searching the PC…';

  @override
  String get catalogLoadMore => 'Search more conversations';

  @override
  String get catalogNoResults => 'Nothing matches';

  @override
  String get catalogViewConversations => 'Conversations';

  @override
  String get catalogViewSessions => 'Agent sessions';

  @override
  String get catalogSessionsSearchHint => 'Search agent sessions by title';

  @override
  String get catalogSessionsEmpty =>
      'No agent sessions outside Uxnan in this folder';

  @override
  String get catalogSessionsLoadFailed =>
      'Couldn\'t list this folder\'s agent sessions';

  @override
  String newThreadSessionsLink(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count agent sessions in this folder outside Uxnan',
      one: '1 agent session in this folder outside Uxnan',
    );
    return '$_temp0';
  }

  @override
  String get catalogContentUnavailable =>
      'Update the bridge on the PC to search what was said. Titles are searched here.';

  @override
  String get catalogContentOffline =>
      'Connect to this PC to search what was said. Titles are searched here.';

  @override
  String get catalogSearchFailed => 'Couldn\'t search the PC';

  @override
  String get catalogMatchYou => 'You';

  @override
  String get newThreadRecent => 'Recent in this folder';

  @override
  String newThreadSeeAll(int count) {
    return 'See all conversations ($count)';
  }

  @override
  String get newThreadContinueFrom => 'Continue from…';

  @override
  String newThreadContinuingFrom(String title) {
    return 'Continues ‘$title’';
  }

  @override
  String get newThreadContinueFromPick => 'Continue from a conversation';

  @override
  String get newThreadContinueFromClear => 'Start from nothing';

  @override
  String get transferAction => 'Continue with another agent…';

  @override
  String get transferSheetTitle => 'Continue with another agent';

  @override
  String get transferSheetHint =>
      'A new conversation is made for the agent you pick and carries this one\'s context. This one stays as it is.';

  @override
  String get transferStrategy => 'What to carry over';

  @override
  String get transferStrategySelection => 'Selected context';

  @override
  String get transferStrategySelectionHint =>
      'The opening request, the latest exchanges in full and older ones shortened — chosen by the PC, never summarized.';

  @override
  String get transferStrategyReference => 'Just a reference';

  @override
  String get transferStrategyReferenceHint =>
      'Only the title, the opening request and the last exchange: the new agent starts fresh.';

  @override
  String get transferStrategyFork => 'Full copy';

  @override
  String get transferStrategyForkHint =>
      'The whole history is copied into the new conversation, and its agent gets the selected context.';

  @override
  String get transferMessage => 'First message (optional)';

  @override
  String get transferMessageHint =>
      'Leave it empty to write it in the new conversation';

  @override
  String get transferConfirm => 'Continue';

  @override
  String get transferFailed => 'Couldn\'t continue the conversation';

  @override
  String get transferNeedsBridge =>
      'Update the bridge on the PC to continue conversations with another agent.';

  @override
  String transferOriginTitle(String title) {
    return 'Continued from ‘$title’';
  }

  @override
  String transferOriginFacts(String agent, String tokens) {
    return '$agent · ~$tokens tokens of context';
  }

  @override
  String get transferStatusPending => 'Goes with your first message';

  @override
  String get transferStatusSent => 'Sent — waiting for the agent';

  @override
  String get transferStatusDelivered => 'Delivered';

  @override
  String get transferStatusUnverifiable =>
      'Not proven read — goes again with your next message';

  @override
  String get transferOpenSource => 'Open the original';

  @override
  String get transferSourceGone => 'The original was deleted';

  @override
  String get transferViewContext => 'See what was carried over';

  @override
  String get transferContextTitle => 'What the agent received';

  @override
  String get transferContextFailed => 'Couldn\'t read it from the PC';

  @override
  String get continuationsTitle => 'This conversation goes on';

  @override
  String continuationLine(String agent, String title) {
    return '$agent — ‘$title’';
  }

  @override
  String get transferStrategySelectionShort => 'Selection';

  @override
  String get transferStrategyReferenceShort => 'Reference';

  @override
  String get transferStrategyForkShort => 'Full copy';

  @override
  String attachmentChipImage(String name) {
    return 'Image $name';
  }

  @override
  String attachmentChipFile(String name, String size) {
    return 'File $name, $size';
  }

  @override
  String get attachmentUnnamedImage => 'Image';

  @override
  String get attachmentRemoveFromMessage => 'Remove from message';

  @override
  String get shareAction => 'Share';

  @override
  String get shareTitle => 'Share as a link';

  @override
  String get sharePrivacy =>
      'End-to-end encrypted on your own relay. Anyone with the link can open it.';

  @override
  String get shareExpiryLabel => 'Link works for';

  @override
  String shareExpiryDays(int days) {
    return '$days d';
  }

  @override
  String get shareExpiryNever => 'Always';

  @override
  String get shareCreate => 'Create link';

  @override
  String get shareCreating => 'Encrypting and uploading…';

  @override
  String get shareSendLink => 'Share link';

  @override
  String get shareCopy => 'Copy link';

  @override
  String get shareCopied => 'Link copied';

  @override
  String get shareRevoke => 'Revoke';

  @override
  String get shareRevoked => 'Link revoked: it no longer opens.';

  @override
  String get shareRevokeConfirmTitle => 'Revoke this link?';

  @override
  String get shareRevokeConfirmBody =>
      'It stops opening for everyone who has it. This cannot be undone.';

  @override
  String get shareNeedsRelay =>
      'Shared links live on your PC\'s relay. Set it up in the PC\'s Remote access first.';

  @override
  String get shareNeedsUpdate =>
      'Your PC\'s relay predates shared links. Update it in the PC\'s Remote access.';

  @override
  String get shareUnavailable => 'Connect to the PC to share links.';

  @override
  String get shareExport => 'Export as HTML file';

  @override
  String get shareExportHint =>
      'One self-contained file that opens in any browser, no relay needed.';

  @override
  String get shareExportFailed => 'The file could not be exported.';

  @override
  String get shareNoAnswer => 'The PC did not answer. Try again.';

  @override
  String get shareLinkLost => 'This phone\'s PC can no longer show this link.';

  @override
  String get shareNoExpiry => 'No expiry';

  @override
  String get shareExpiresSoon => 'Expires in under an hour';

  @override
  String shareExpiresHours(int hours) {
    return 'Expires in $hours h';
  }

  @override
  String shareExpiresDays(int days) {
    return 'Expires in $days days';
  }

  @override
  String get sharedLinksTitle => 'Shared links';

  @override
  String get sharedLinksEmpty => 'No shared links. Use Share on an agent view.';

  @override
  String get sharedLinksAgentTitle => 'Let agents publish links';

  @override
  String get sharedLinksAgentSubtitle =>
      'An agent can then publish a page as a link when you ask it to. Off by default.';

  @override
  String get sharedLinksLifetimeTitle => 'New links work for';

  @override
  String get sharedLinksLifetimeSubtitle =>
      'Where every new link starts, whoever makes it — this phone, Uxnan Desktop, the bridge\'s command line or an agent. You can still pick another lifetime for each link.';

  @override
  String get shareByAgent => 'by an agent';

  @override
  String get shareKindView => 'Agent view';

  @override
  String get shareKindHtml => 'HTML';

  @override
  String get shareKindMarkdown => 'Markdown';

  @override
  String get connectionDetailsTitle => 'Connection details';

  @override
  String get connectionDetailsOpen => 'Connection details';

  @override
  String get connectionDetailsCause => 'Likely cause';

  @override
  String get connectionDetailsNoEvents =>
      'Nothing has been recorded for this PC yet.';

  @override
  String get connectionDetailsPrivacy =>
      'The log keeps only routes, outcomes and timings — never addresses, keys, pairing codes or messages.';

  @override
  String get connectionDetailsCopy => 'Copy log';

  @override
  String get connectionDetailsCopied => 'Connection log copied';

  @override
  String get connectionDetailsChecks => 'Checks';

  @override
  String get connectionChecksRun => 'Check again';

  @override
  String get connectionChecksRunning => 'Checking…';

  @override
  String get connectionChecksPending => 'Waiting';

  @override
  String get connectionChecksAllPassed => 'Everything checks out';

  @override
  String connectionChecksProblems(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count problems',
      one: '1 problem',
    );
    return '$_temp0';
  }

  @override
  String connectionChecksWarnings(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count to review',
      one: '1 to review',
    );
    return '$_temp0';
  }

  @override
  String get connectionChecksHint =>
      'Each route is tried without interrupting the session in use.';

  @override
  String get connectionCheckNetwork => 'This phone\'s network';

  @override
  String get connectionCheckLan => 'Local network';

  @override
  String get connectionCheckTailscale => 'Tailscale';

  @override
  String get connectionCheckRelay => 'Relay';

  @override
  String get connectionCheckSession => 'Secure session';

  @override
  String get connectionCheckRoundTrip => 'Round trip';

  @override
  String get connectionCheckBridge => 'Bridge version';

  @override
  String get connectionCheckNotifications => 'Notifications';

  @override
  String get connectionCheckPassed => 'Passed';

  @override
  String get connectionCheckWarning => 'Worth a look';

  @override
  String get connectionCheckFailed => 'Failed';

  @override
  String get connectionCheckSkipped => 'Not applicable';

  @override
  String connectionCheckInUse(String detail) {
    return 'In use · $detail';
  }

  @override
  String get connectionNoteWifi => 'Wi-Fi';

  @override
  String get connectionNoteEthernet => 'Ethernet';

  @override
  String get connectionNoteCellular => 'Mobile data';

  @override
  String get connectionNoteOtherNetwork => 'Connected';

  @override
  String get connectionNoteNoNetwork => 'No network';

  @override
  String connectionNoteAnswered(int ms) {
    return 'Answered in $ms ms';
  }

  @override
  String get connectionNoteNoAddress => 'No address on this route';

  @override
  String get connectionNoteRefused =>
      'Nothing listening — is the bridge running?';

  @override
  String get connectionNoteNoAnswer => 'No answer from this network';

  @override
  String get connectionNoteLookupFailed => 'Address not found';

  @override
  String get connectionNoteRelayNotSetUp => 'Remote access isn\'t set up';

  @override
  String get connectionNoteRelayOff => 'Remote access is off on the PC';

  @override
  String get connectionNoteRelayPcAway =>
      'Up, but the PC isn\'t connected to it';

  @override
  String get connectionNoteRelayUnreachable => 'No answer';

  @override
  String get connectionNoteRelayOutdated => 'Needs an update from the PC';

  @override
  String connectionNoteSecured(String route) {
    return 'End-to-end encrypted · $route';
  }

  @override
  String get connectionNoteOtherPcLive =>
      'Not tried: it would end the session with another PC';

  @override
  String get connectionNoteNoRoute =>
      'Nothing answered and remote access is off';

  @override
  String connectionNoteSessionFailed(String reason) {
    return 'Failed: $reason';
  }

  @override
  String connectionNoteRoundTrip(int ms) {
    return '$ms ms there and back';
  }

  @override
  String connectionNoteSlowRoundTrip(int ms) {
    return 'Slow: $ms ms there and back';
  }

  @override
  String get connectionNoteNoReply => 'No answer; reconnecting';

  @override
  String connectionNoteUpToDate(String version) {
    return '$version · up to date';
  }

  @override
  String connectionNoteUpdateAvailable(String version, String latest) {
    return '$version · $latest available';
  }

  @override
  String connectionNoteUpdating(String latest) {
    return 'Updating to $latest';
  }

  @override
  String connectionNoteUpdateFailed(String version) {
    return '$version · the last update failed';
  }

  @override
  String connectionNoteUpdateOnPc(String version) {
    return '$version · update it on the PC';
  }

  @override
  String get connectionNoteIncompatible =>
      'This app and the bridge speak different versions';

  @override
  String get connectionNoteVersionUnknown => 'The bridge didn\'t say';

  @override
  String get connectionNotePushUnavailable => 'Not available in this build';

  @override
  String get connectionNoteNoPushToken => 'This phone has no push token yet';

  @override
  String get connectionNotePushRegistered => 'The PC can notify this phone';

  @override
  String get connectionNotePushNotRegistered =>
      'Not registered with the PC yet';

  @override
  String get connectionNotePushNoGateway => 'The PC has no push gateway';

  @override
  String get connectionNotePushOffOnPc => 'Turned off on the PC';

  @override
  String get connectionNotePushOff => 'The PC won\'t send them';

  @override
  String get connectionNoteNeedsSession => 'Needs a secure session';

  @override
  String get connectionLogTitle => 'Connection log';

  @override
  String connectionLogCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count events, newest first',
      one: '1 event, newest first',
      zero: 'Nothing recorded yet',
    );
    return '$_temp0';
  }

  @override
  String get connectionLogProblems => 'Problems';

  @override
  String get connectionLogShare => 'Share log';

  @override
  String get connectionLogNoMatch => 'No events match these filters.';

  @override
  String get connectionCauseConnectedTitle => 'Connected';

  @override
  String get connectionCauseConnectedBody =>
      'This phone is connected to the PC. Nothing needs fixing.';

  @override
  String get connectionCauseNoAttemptsTitle => 'Nothing to report yet';

  @override
  String get connectionCauseNoAttemptsBody =>
      'The phone hasn\'t tried to reach this PC since the log began. Tap Check again to try now.';

  @override
  String get connectionCauseIncompatibleTitle => 'The versions don\'t match';

  @override
  String get connectionCauseIncompatibleBody =>
      'The PC\'s bridge and this app speak different versions. Update both to the latest version.';

  @override
  String get connectionCausePhoneRemovedTitle =>
      'This phone was removed from the PC';

  @override
  String get connectionCausePhoneRemovedBody =>
      'The PC no longer trusts this phone: it was removed from the PC\'s paired devices, or the PC was set up again. Pair this phone again from the PC.';

  @override
  String get connectionCauseClockTitle => 'The clocks don\'t agree';

  @override
  String get connectionCauseClockBody =>
      'This phone\'s clock and the PC\'s are too far apart for a secure connection. Turn on automatic date and time on both.';

  @override
  String get connectionCauseOtherDeviceTitle => 'Another device answered';

  @override
  String get connectionCauseOtherDeviceBody =>
      'A different device now uses the PC\'s network address. Open Uxnan on the PC so the phone learns where it is now, or pair again.';

  @override
  String get connectionCauseRelayFullTitle => 'Your relay is full';

  @override
  String get connectionCauseRelayFullBody =>
      'Your relay already has as many phones connected as it allows. Disconnect another phone and try again.';

  @override
  String get connectionCausePcOfflineTitle => 'Your PC is offline';

  @override
  String get connectionCausePcOfflineBody =>
      'Your relay is working, but the PC\'s bridge isn\'t connected to it. Check that the PC is on and awake and that Uxnan\'s bridge is running.';

  @override
  String get connectionCauseSameNetworkTitle =>
      'This Wi-Fi keeps devices apart';

  @override
  String get connectionCauseSameNetworkBody =>
      'The PC is on this Wi-Fi, but the network doesn\'t let the phone reach it — guest networks and some routers isolate devices. Use another network, or turn on remote access on the PC.';

  @override
  String get connectionCauseBridgeStoppedTitle => 'The bridge isn\'t running';

  @override
  String get connectionCauseBridgeStoppedBody =>
      'The PC answered, but nothing is listening for Uxnan there. Start Uxnan\'s bridge on the PC, or open Uxnan Desktop.';

  @override
  String get connectionCauseDifferentNetworksTitle => 'Different networks';

  @override
  String get connectionCauseDifferentNetworksBody =>
      'Your phone and PC are on different networks and remote access is off. Join the PC\'s Wi-Fi, or turn on remote access on the PC.';

  @override
  String get connectionCausePhoneOfflineTitle => 'This phone seems offline';

  @override
  String get connectionCausePhoneOfflineBody =>
      'Neither the PC nor your relay could be reached. Check that this phone is connected to the internet.';

  @override
  String get connectionCausePcUnreachableTitle => 'Your PC didn\'t answer';

  @override
  String get connectionCausePcUnreachableBody =>
      'The PC may be asleep, off, or on a network this phone can\'t reach. Wake it and try again.';

  @override
  String get connectionCauseUnknownTitle => 'No clear cause';

  @override
  String get connectionCauseUnknownBody =>
      'The recent attempts don\'t point at one reason. Try again, and copy the log if it keeps failing.';

  @override
  String get connectionEventAppResumed => 'App opened again';

  @override
  String get connectionEventNetworkChanged => 'Network changed';

  @override
  String get connectionEventRetryRequested => 'Retry requested';

  @override
  String connectionEventDial(String route) {
    return 'Direct address · $route';
  }

  @override
  String get connectionEventNearby => 'PC seen on this network';

  @override
  String connectionEventHandshake(String route) {
    return 'Security check · $route';
  }

  @override
  String get connectionEventRelay => 'Relay';

  @override
  String get connectionEventNoRoute => 'No route left to try';

  @override
  String connectionEventConnected(String route) {
    return 'Connected · $route';
  }

  @override
  String get connectionEventLost => 'Connection lost';

  @override
  String connectionEventRetry(int attempt, int max, String wait) {
    return 'Retry $attempt of $max in $wait';
  }

  @override
  String get connectionEventGaveUp => 'Stopped retrying';

  @override
  String get connectionOutcomeOk => 'ok';

  @override
  String get connectionReasonTimeout => 'timed out';

  @override
  String get connectionReasonRefused => 'refused';

  @override
  String get connectionReasonUnreachable => 'unreachable';

  @override
  String get connectionReasonLookupFailed => 'name not found';

  @override
  String get connectionReasonClosed => 'closed';

  @override
  String get connectionReasonClosedDuringHandshake =>
      'PC closed the connection';

  @override
  String get connectionReasonIdentityMismatch => 'not this PC';

  @override
  String get connectionReasonClockSkew => 'clocks disagree';

  @override
  String get connectionReasonIncompatible => 'version mismatch';

  @override
  String get connectionReasonNotPaired => 'phone not paired';

  @override
  String get connectionReasonPcOffline => 'PC offline';

  @override
  String get connectionReasonRelayFull => 'relay full';

  @override
  String get connectionReasonRelayUnreachable => 'relay unreachable';

  @override
  String get connectionReasonFailed => 'failed';

  @override
  String turnChangesSummary(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count files changed',
      one: '1 file changed',
    );
    return '$_temp0';
  }

  @override
  String get turnChangesReview => 'Review';

  @override
  String get turnChangesUndo => 'Undo';

  @override
  String get turnChangesUndone => 'Changes undone';

  @override
  String get turnChangesTitle => 'Changes in this turn';

  @override
  String get turnChangesOverlapped =>
      'Another conversation worked in this folder at the same time; its edits may be included.';

  @override
  String get turnChangesTruncated =>
      'The diff is too large to show whole; it stops at a file.';

  @override
  String turnChangesLoadFailed(String reason) {
    return 'Could not read this turn\'s changes: $reason';
  }

  @override
  String get turnUndoTitle => 'Undo this turn\'s changes?';

  @override
  String turnUndoBody(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'The $count files this turn changed go back to how they were before the turn. Nothing else in the folder is touched.',
      one:
          'The file this turn changed goes back to how it was before the turn. Nothing else in the folder is touched.',
    );
    return '$_temp0';
  }

  @override
  String get turnUndoOverlapped =>
      'Another conversation worked here at the same time, so its edits to these files are undone too.';

  @override
  String get turnUndoConfirm => 'Undo changes';

  @override
  String turnUndoConflicts(String files) {
    return 'Nothing was undone: $files changed after this turn ended.';
  }

  @override
  String turnUndoFailed(String reason) {
    return 'Could not undo: $reason';
  }

  @override
  String turnLimitTitle(String agent) {
    return '$agent reached its usage limit';
  }

  @override
  String turnLimitResets(String time, String at) {
    return 'The limit resets in $time ($at).';
  }

  @override
  String get turnLimitResetPassed => 'The limit should have reset by now.';

  @override
  String get turnLimitResetUnknown => 'It did not say when the limit resets.';

  @override
  String turnLimitScheduled(String time) {
    return 'This conversation continues by itself in $time.';
  }

  @override
  String get turnLimitContinueOther => 'Continue with another agent';

  @override
  String get turnLimitContinueAtReset => 'Continue when it resets';

  @override
  String get turnLimitCancel => 'Don\'t continue';

  @override
  String turnLimitActionFailed(String reason) {
    return 'Could not change that: $reason';
  }
}
