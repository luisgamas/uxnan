import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_es.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
      : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
    delegate,
    GlobalMaterialLocalizations.delegate,
    GlobalCupertinoLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
  ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('es')
  ];

  /// The application name shown in the title bar and about screen.
  ///
  /// In en, this message translates to:
  /// **'Uxnan'**
  String get appTitle;

  /// Title shown on the home screen when there are no paired bridges yet.
  ///
  /// In en, this message translates to:
  /// **'No active sessions'**
  String get homeEmptyTitle;

  /// Body text shown on the empty home screen.
  ///
  /// In en, this message translates to:
  /// **'Pair your phone with a PC running the Uxnan bridge to get started.'**
  String get homeEmptyBody;

  /// Label for the button that starts the pairing flow.
  ///
  /// In en, this message translates to:
  /// **'Pair a device'**
  String get actionPairDevice;

  /// No description provided for @connectionConnected.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get connectionConnected;

  /// No description provided for @connectionConnecting.
  ///
  /// In en, this message translates to:
  /// **'Connecting…'**
  String get connectionConnecting;

  /// No description provided for @connectionDisconnected.
  ///
  /// In en, this message translates to:
  /// **'Disconnected'**
  String get connectionDisconnected;

  /// No description provided for @connectionReconnecting.
  ///
  /// In en, this message translates to:
  /// **'Reconnecting…'**
  String get connectionReconnecting;

  /// Transport indicator: the live connection runs over the PC's own relay.
  ///
  /// In en, this message translates to:
  /// **'Relay'**
  String get connectionRelay;

  /// Network-path badge: the live connection is a direct address on the same local network (Wi-Fi/Ethernet) as the PC.
  ///
  /// In en, this message translates to:
  /// **'LAN'**
  String get transportLan;

  /// Network-path badge: the live connection is a Tailscale (or compatible virtual-network) address.
  ///
  /// In en, this message translates to:
  /// **'Tailscale'**
  String get transportTailscale;

  /// Device-card status shown while a connection attempt is in flight and its network path isn't known yet.
  ///
  /// In en, this message translates to:
  /// **'Detecting…'**
  String get transportDetecting;

  /// No description provided for @onboardingSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get onboardingSkip;

  /// No description provided for @onboardingNext.
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get onboardingNext;

  /// No description provided for @onboardingBack.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get onboardingBack;

  /// No description provided for @onboardingGetStarted.
  ///
  /// In en, this message translates to:
  /// **'Get started'**
  String get onboardingGetStarted;

  /// Welcome page headline.
  ///
  /// In en, this message translates to:
  /// **'Control your agents from anywhere'**
  String get onboardingWelcomeTitle;

  /// No description provided for @onboardingWelcomeBody.
  ///
  /// In en, this message translates to:
  /// **'Start, steer and review the AI coding agents on your PC from your phone. It needs only the bridge on your PC, and works alongside Uxnan Desktop when you use it.'**
  String get onboardingWelcomeBody;

  /// No description provided for @onboardingFeaturesTitle.
  ///
  /// In en, this message translates to:
  /// **'Built for the way you work'**
  String get onboardingFeaturesTitle;

  /// No description provided for @featureMultiAgentTitle.
  ///
  /// In en, this message translates to:
  /// **'Multi-agent'**
  String get featureMultiAgentTitle;

  /// No description provided for @featureMultiAgentBody.
  ///
  /// In en, this message translates to:
  /// **'Works with Claude Code, Codex, OpenCode, Antigravity, Pi, Grok and Zero. No lock-in.'**
  String get featureMultiAgentBody;

  /// No description provided for @featureE2eeTitle.
  ///
  /// In en, this message translates to:
  /// **'End-to-end encrypted'**
  String get featureE2eeTitle;

  /// No description provided for @featureE2eeBody.
  ///
  /// In en, this message translates to:
  /// **'Messages are encrypted on your devices. The relay only sees opaque envelopes.'**
  String get featureE2eeBody;

  /// No description provided for @featureLocalFirstTitle.
  ///
  /// In en, this message translates to:
  /// **'Local-first'**
  String get featureLocalFirstTitle;

  /// No description provided for @featureLocalFirstBody.
  ///
  /// In en, this message translates to:
  /// **'Your code and conversations stay on your machine, never on a third-party server.'**
  String get featureLocalFirstBody;

  /// No description provided for @featurePickUpTitle.
  ///
  /// In en, this message translates to:
  /// **'Pick up where you left off'**
  String get featurePickUpTitle;

  /// No description provided for @featurePickUpBody.
  ///
  /// In en, this message translates to:
  /// **'Continue a session you started in a terminal on your PC, or any your agents had in a folder, with its history.'**
  String get featurePickUpBody;

  /// No description provided for @onboardingInstallTitle.
  ///
  /// In en, this message translates to:
  /// **'Install the bridge on your PC'**
  String get onboardingInstallTitle;

  /// No description provided for @onboardingInstallBody.
  ///
  /// In en, this message translates to:
  /// **'On the computer where your agents live, install the bridge once, then start it:'**
  String get onboardingInstallBody;

  /// No description provided for @onboardingInstallStepInstall.
  ///
  /// In en, this message translates to:
  /// **'1. Install (once)'**
  String get onboardingInstallStepInstall;

  /// No description provided for @onboardingInstallStepStart.
  ///
  /// In en, this message translates to:
  /// **'2. Start the bridge'**
  String get onboardingInstallStepStart;

  /// No description provided for @onboardingInstallRootNote.
  ///
  /// In en, this message translates to:
  /// **'The folder where you start the bridge becomes its root. From your phone you\'ll see every folder and repo under it — so you only start the bridge once, not separately for each project.'**
  String get onboardingInstallRootNote;

  /// No description provided for @onboardingInstallHint.
  ///
  /// In en, this message translates to:
  /// **'Keep the terminal open — it shows the pairing QR.'**
  String get onboardingInstallHint;

  /// No description provided for @onboardingPairTitle.
  ///
  /// In en, this message translates to:
  /// **'Pair your phone'**
  String get onboardingPairTitle;

  /// No description provided for @onboardingPairBody.
  ///
  /// In en, this message translates to:
  /// **'Scan the QR code shown by the bridge to establish a secure session.'**
  String get onboardingPairBody;

  /// No description provided for @actionScanQr.
  ///
  /// In en, this message translates to:
  /// **'Scan QR code'**
  String get actionScanQr;

  /// No description provided for @commandCopied.
  ///
  /// In en, this message translates to:
  /// **'Command copied to clipboard'**
  String get commandCopied;

  /// No description provided for @actionCopy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get actionCopy;

  /// No description provided for @qrScannerTitle.
  ///
  /// In en, this message translates to:
  /// **'Scan pairing QR'**
  String get qrScannerTitle;

  /// No description provided for @qrPermissionTitle.
  ///
  /// In en, this message translates to:
  /// **'Camera access needed'**
  String get qrPermissionTitle;

  /// No description provided for @qrPermissionBody.
  ///
  /// In en, this message translates to:
  /// **'Uxnan uses the camera only to scan the bridge\'s pairing QR code.'**
  String get qrPermissionBody;

  /// No description provided for @actionAllowCamera.
  ///
  /// In en, this message translates to:
  /// **'Allow camera'**
  String get actionAllowCamera;

  /// No description provided for @actionOpenSettings.
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get actionOpenSettings;

  /// No description provided for @qrHint.
  ///
  /// In en, this message translates to:
  /// **'Point the camera at the QR code in your bridge terminal.'**
  String get qrHint;

  /// No description provided for @qrErrorExpired.
  ///
  /// In en, this message translates to:
  /// **'This QR code has expired. Generate a new one on your PC.'**
  String get qrErrorExpired;

  /// Shown when pairing fails because the bridge and the app speak different secure-protocol versions.
  ///
  /// In en, this message translates to:
  /// **'This PC\'s bridge is a different version than the app. Update the bridge on your PC (npm install -g uxnan-bridge) and the app, then pair again.'**
  String get pairingErrorIncompatibleVersion;

  /// No description provided for @qrErrorMalformed.
  ///
  /// In en, this message translates to:
  /// **'This isn\'t a valid Uxnan pairing code.'**
  String get qrErrorMalformed;

  /// No description provided for @qrCameraErrorTitle.
  ///
  /// In en, this message translates to:
  /// **'Camera unavailable'**
  String get qrCameraErrorTitle;

  /// No description provided for @qrCameraErrorBody.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t start the camera to scan. You can pair with a code instead, or try again.'**
  String get qrCameraErrorBody;

  /// No description provided for @actionRetry.
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get actionRetry;

  /// No description provided for @pairingConnecting.
  ///
  /// In en, this message translates to:
  /// **'Establishing a secure session…'**
  String get pairingConnecting;

  /// No description provided for @updateRequiredTitle.
  ///
  /// In en, this message translates to:
  /// **'Update required'**
  String get updateRequiredTitle;

  /// No description provided for @updateRequiredBody.
  ///
  /// In en, this message translates to:
  /// **'This bridge uses a newer pairing format. Update the Uxnan app to continue.'**
  String get updateRequiredBody;

  /// No description provided for @actionDismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get actionDismiss;

  /// No description provided for @devicesTitle.
  ///
  /// In en, this message translates to:
  /// **'Devices'**
  String get devicesTitle;

  /// No description provided for @profileTitle.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get profileTitle;

  /// No description provided for @profileDisplayName.
  ///
  /// In en, this message translates to:
  /// **'Uxnan user'**
  String get profileDisplayName;

  /// Profile subtitle: when the user first started using the app.
  ///
  /// In en, this message translates to:
  /// **'Member since {date}'**
  String profileMemberSince(String date);

  /// How many PCs are paired, shown in the profile header.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 PC} other{{count} PCs}}'**
  String profilePairedPcs(int count);

  /// How many live sessions the phone currently holds.
  ///
  /// In en, this message translates to:
  /// **'{count} online now'**
  String profileActiveSessions(int count);

  /// No description provided for @sortProjectsHeader.
  ///
  /// In en, this message translates to:
  /// **'Projects'**
  String get sortProjectsHeader;

  /// No description provided for @sortFoldersHeader.
  ///
  /// In en, this message translates to:
  /// **'Folders'**
  String get sortFoldersHeader;

  /// No description provided for @sortConversationsHeader.
  ///
  /// In en, this message translates to:
  /// **'Conversations'**
  String get sortConversationsHeader;

  /// No description provided for @sortByAttention.
  ///
  /// In en, this message translates to:
  /// **'Needs attention'**
  String get sortByAttention;

  /// No description provided for @sortByActivity.
  ///
  /// In en, this message translates to:
  /// **'Recent activity'**
  String get sortByActivity;

  /// No description provided for @threadsSortCreated.
  ///
  /// In en, this message translates to:
  /// **'Creation date'**
  String get threadsSortCreated;

  /// No description provided for @spacesConversationCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 conversation} other{{count} conversations}}'**
  String spacesConversationCount(int count);

  /// No description provided for @spacesOther.
  ///
  /// In en, this message translates to:
  /// **'Other spaces'**
  String get spacesOther;

  /// No description provided for @spacesClosedCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 closed conversation} other{{count} closed conversations}}'**
  String spacesClosedCount(int count);

  /// No description provided for @spacesHideClosed.
  ///
  /// In en, this message translates to:
  /// **'Hide closed conversations'**
  String get spacesHideClosed;

  /// No description provided for @spacesNoFolder.
  ///
  /// In en, this message translates to:
  /// **'No folder'**
  String get spacesNoFolder;

  /// No description provided for @spacesNewConversationHere.
  ///
  /// In en, this message translates to:
  /// **'New conversation here'**
  String get spacesNewConversationHere;

  /// Tooltip of the menu holding a folder's file browser and source control, where the row is too narrow for a button each.
  ///
  /// In en, this message translates to:
  /// **'Folder tools'**
  String get spacesFolderTools;

  /// No description provided for @workspaceDirty.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 uncommitted file} other{{count} uncommitted files}}'**
  String workspaceDirty(int count);

  /// No description provided for @workspaceAhead.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 commit to push} other{{count} commits to push}}'**
  String workspaceAhead(int count);

  /// No description provided for @workspaceBehind.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 commit to pull} other{{count} commits to pull}}'**
  String workspaceBehind(int count);

  /// No description provided for @workspaceUpstream.
  ///
  /// In en, this message translates to:
  /// **'Tracking {branch}'**
  String workspaceUpstream(String branch);

  /// No description provided for @workspaceGitUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Git state unavailable'**
  String get workspaceGitUnavailable;

  /// No description provided for @workspaceGitStale.
  ///
  /// In en, this message translates to:
  /// **'Last known state'**
  String get workspaceGitStale;

  /// No description provided for @workspaceNoUpstream.
  ///
  /// In en, this message translates to:
  /// **'No upstream branch'**
  String get workspaceNoUpstream;

  /// No description provided for @workspaceClean.
  ///
  /// In en, this message translates to:
  /// **'No uncommitted changes'**
  String get workspaceClean;

  /// No description provided for @spacesWorkspaceCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 folder} other{{count} folders}}'**
  String spacesWorkspaceCount(int count);

  /// No description provided for @spacesDetailsPath.
  ///
  /// In en, this message translates to:
  /// **'Path'**
  String get spacesDetailsPath;

  /// No description provided for @shellWelcomeTagline.
  ///
  /// In en, this message translates to:
  /// **'A name with no relation to, or derivation from, any existing product.'**
  String get shellWelcomeTagline;

  /// No description provided for @shellWelcomeHint.
  ///
  /// In en, this message translates to:
  /// **'Open a conversation from the panel on the left.'**
  String get shellWelcomeHint;

  /// No description provided for @shellHowToPair.
  ///
  /// In en, this message translates to:
  /// **'How to link a device'**
  String get shellHowToPair;

  /// No description provided for @drawerDevices.
  ///
  /// In en, this message translates to:
  /// **'Devices'**
  String get drawerDevices;

  /// No description provided for @drawerSwitchDevice.
  ///
  /// In en, this message translates to:
  /// **'Switch PC'**
  String get drawerSwitchDevice;

  /// No description provided for @drawerManageDevices.
  ///
  /// In en, this message translates to:
  /// **'Manage PCs'**
  String get drawerManageDevices;

  /// No description provided for @drawerNoDevices.
  ///
  /// In en, this message translates to:
  /// **'No PC paired yet'**
  String get drawerNoDevices;

  /// No description provided for @drawerBackToOverview.
  ///
  /// In en, this message translates to:
  /// **'Back to overview'**
  String get drawerBackToOverview;

  /// No description provided for @spacesCopyPath.
  ///
  /// In en, this message translates to:
  /// **'Copy path'**
  String get spacesCopyPath;

  /// No description provided for @spacesRemoveProject.
  ///
  /// In en, this message translates to:
  /// **'Remove project'**
  String get spacesRemoveProject;

  /// No description provided for @spacesRemoveProjectTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove {name}?'**
  String spacesRemoveProjectTitle(String name);

  /// No description provided for @spacesRemoveProjectBody.
  ///
  /// In en, this message translates to:
  /// **'It leaves the project list here and in Uxnan Desktop. Its folder and its conversations are kept.'**
  String get spacesRemoveProjectBody;

  /// No description provided for @spacesRemoveProjectFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t remove the project'**
  String get spacesRemoveProjectFailed;

  /// No description provided for @spacesConversations.
  ///
  /// In en, this message translates to:
  /// **'Conversations'**
  String get spacesConversations;

  /// No description provided for @spacesNoMatch.
  ///
  /// In en, this message translates to:
  /// **'No space matches these filters'**
  String get spacesNoMatch;

  /// No description provided for @spacesClearFilters.
  ///
  /// In en, this message translates to:
  /// **'Clear filters'**
  String get spacesClearFilters;

  /// No description provided for @filterByState.
  ///
  /// In en, this message translates to:
  /// **'State'**
  String get filterByState;

  /// No description provided for @filterStateWorking.
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get filterStateWorking;

  /// No description provided for @filterStateWaiting.
  ///
  /// In en, this message translates to:
  /// **'Waiting for you'**
  String get filterStateWaiting;

  /// No description provided for @filterStateUnread.
  ///
  /// In en, this message translates to:
  /// **'Unread'**
  String get filterStateUnread;

  /// No description provided for @agentStateWorking.
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get agentStateWorking;

  /// No description provided for @agentStateWaiting.
  ///
  /// In en, this message translates to:
  /// **'Waiting for you'**
  String get agentStateWaiting;

  /// No description provided for @agentStateBlocked.
  ///
  /// In en, this message translates to:
  /// **'Blocked'**
  String get agentStateBlocked;

  /// No description provided for @agentStateDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get agentStateDone;

  /// No description provided for @agentStateIdle.
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get agentStateIdle;

  /// No description provided for @agentStateStale.
  ///
  /// In en, this message translates to:
  /// **'no update in a while'**
  String get agentStateStale;

  /// Overview header greeting when the user has not set a name.
  ///
  /// In en, this message translates to:
  /// **'Welcome back'**
  String get homeGreeting;

  /// Device card signal: agents producing a turn on this PC right now.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 working} other{{count} working}}'**
  String homeDeviceWorking(int count);

  /// Device card signal: conversations known for this PC.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 conversation} other{{count} conversations}}'**
  String homeDeviceThreads(int count);

  /// No description provided for @statConversations.
  ///
  /// In en, this message translates to:
  /// **'Chats'**
  String get statConversations;

  /// No description provided for @statAgentsUsed.
  ///
  /// In en, this message translates to:
  /// **'Agents used'**
  String get statAgentsUsed;

  /// No description provided for @statMessages.
  ///
  /// In en, this message translates to:
  /// **'Messages'**
  String get statMessages;

  /// No description provided for @statGitActions.
  ///
  /// In en, this message translates to:
  /// **'Git actions'**
  String get statGitActions;

  /// No description provided for @statSessions.
  ///
  /// In en, this message translates to:
  /// **'Connections'**
  String get statSessions;

  /// No description provided for @statTimeConnected.
  ///
  /// In en, this message translates to:
  /// **'Time connected'**
  String get statTimeConnected;

  /// No description provided for @statLongestSession.
  ///
  /// In en, this message translates to:
  /// **'Longest session'**
  String get statLongestSession;

  /// No description provided for @statMostUsedTransport.
  ///
  /// In en, this message translates to:
  /// **'Most-used'**
  String get statMostUsedTransport;

  /// No description provided for @statModelsUsed.
  ///
  /// In en, this message translates to:
  /// **'Models'**
  String get statModelsUsed;

  /// No description provided for @profileStatsRefreshAction.
  ///
  /// In en, this message translates to:
  /// **'Refresh stats'**
  String get profileStatsRefreshAction;

  /// No description provided for @profileActivity.
  ///
  /// In en, this message translates to:
  /// **'Activity'**
  String get profileActivity;

  /// No description provided for @profileByAgent.
  ///
  /// In en, this message translates to:
  /// **'Conversations by agent'**
  String get profileByAgent;

  /// No description provided for @profileNoData.
  ///
  /// In en, this message translates to:
  /// **'No activity yet'**
  String get profileNoData;

  /// No description provided for @profileActivityLess.
  ///
  /// In en, this message translates to:
  /// **'Less'**
  String get profileActivityLess;

  /// No description provided for @profileActivityMore.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get profileActivityMore;

  /// Heatmap caption summarizing the whole year.
  ///
  /// In en, this message translates to:
  /// **'{count} actions · {activeDays} active days'**
  String profileHeatmapSummary(int count, int activeDays);

  /// Heatmap caption for a single tapped day.
  ///
  /// In en, this message translates to:
  /// **'{date} · {count} actions'**
  String profileHeatmapDay(String date, int count);

  /// No description provided for @metricCombined.
  ///
  /// In en, this message translates to:
  /// **'Combined'**
  String get metricCombined;

  /// No description provided for @metricConversations.
  ///
  /// In en, this message translates to:
  /// **'Conversations'**
  String get metricConversations;

  /// No description provided for @metricMessages.
  ///
  /// In en, this message translates to:
  /// **'Messages'**
  String get metricMessages;

  /// No description provided for @metricWork.
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get metricWork;

  /// No description provided for @profileMenuTooltip.
  ///
  /// In en, this message translates to:
  /// **'Profile actions'**
  String get profileMenuTooltip;

  /// No description provided for @profileChoosePhoto.
  ///
  /// In en, this message translates to:
  /// **'Choose photo'**
  String get profileChoosePhoto;

  /// No description provided for @profilePickIcon.
  ///
  /// In en, this message translates to:
  /// **'Or pick an icon'**
  String get profilePickIcon;

  /// Screen-reader name of one preset profile-picture icon; the key is the icon's id in kProfileAvatarIcons.
  ///
  /// In en, this message translates to:
  /// **'{icon, select, person{Person} face{Face} astro{Rocket} bolt{Bolt} star{Star} robot{Robot} code{Code} terminal{Terminal} pets{Pet} bug{Bug} memory{Chip} public{Globe} other{Icon}}'**
  String profileAvatarIconLabel(String icon);

  /// No description provided for @profileAgentConversationsLabel.
  ///
  /// In en, this message translates to:
  /// **'conversations'**
  String get profileAgentConversationsLabel;

  /// No description provided for @profileBackupNote.
  ///
  /// In en, this message translates to:
  /// **'Your stats are stored on this phone and on your PC. Without a backup they can be lost if you uninstall the app or switch phones.'**
  String get profileBackupNote;

  /// No description provided for @profileBackupExport.
  ///
  /// In en, this message translates to:
  /// **'Export'**
  String get profileBackupExport;

  /// No description provided for @profileBackupImport.
  ///
  /// In en, this message translates to:
  /// **'Import'**
  String get profileBackupImport;

  /// No description provided for @profileBackupOfflineHint.
  ///
  /// In en, this message translates to:
  /// **'Connect to a PC to back up or restore your stats.'**
  String get profileBackupOfflineHint;

  /// No description provided for @profileBackupPassphraseOptionalTitle.
  ///
  /// In en, this message translates to:
  /// **'Protect this backup?'**
  String get profileBackupPassphraseOptionalTitle;

  /// No description provided for @profileBackupPassphraseOptionalHint.
  ///
  /// In en, this message translates to:
  /// **'Add a passphrase (optional). You\'ll need it to import the file.'**
  String get profileBackupPassphraseOptionalHint;

  /// No description provided for @profileBackupPassphraseRequiredTitle.
  ///
  /// In en, this message translates to:
  /// **'Passphrase required'**
  String get profileBackupPassphraseRequiredTitle;

  /// No description provided for @profileBackupPassphraseRequiredHint.
  ///
  /// In en, this message translates to:
  /// **'This backup is protected. Enter its passphrase.'**
  String get profileBackupPassphraseRequiredHint;

  /// No description provided for @profileBackupPassphraseField.
  ///
  /// In en, this message translates to:
  /// **'Passphrase'**
  String get profileBackupPassphraseField;

  /// No description provided for @profileBackupCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get profileBackupCancel;

  /// No description provided for @profileBackupShareSubject.
  ///
  /// In en, this message translates to:
  /// **'Uxnan stats backup'**
  String get profileBackupShareSubject;

  /// Export failure, quoting the bridge's own reason verbatim rather than guessing at the cause.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t create the backup: {reason}'**
  String profileBackupExportFailedReason(String reason);

  /// No description provided for @profileBackupShareFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save or share the backup file.'**
  String get profileBackupShareFailed;

  /// Snackbar after a successful metrics import that merged new events.
  ///
  /// In en, this message translates to:
  /// **'Backup restored — {count} new entries.'**
  String profileBackupImportedNew(int count);

  /// No description provided for @profileBackupImportedNone.
  ///
  /// In en, this message translates to:
  /// **'Your stats are already up to date.'**
  String get profileBackupImportedNone;

  /// No description provided for @profileBackupImportBadPassphrase.
  ///
  /// In en, this message translates to:
  /// **'Wrong passphrase for this backup.'**
  String get profileBackupImportBadPassphrase;

  /// No description provided for @profileBackupImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t import this file. It may be from another PC or have been modified.'**
  String get profileBackupImportFailed;

  /// No description provided for @profileAgentScopeAll.
  ///
  /// In en, this message translates to:
  /// **'All time'**
  String get profileAgentScopeAll;

  /// No description provided for @previousYearTooltip.
  ///
  /// In en, this message translates to:
  /// **'Previous year'**
  String get previousYearTooltip;

  /// No description provided for @nextYearTooltip.
  ///
  /// In en, this message translates to:
  /// **'Next year'**
  String get nextYearTooltip;

  /// No description provided for @usageNotSignedIn.
  ///
  /// In en, this message translates to:
  /// **'Not signed in'**
  String get usageNotSignedIn;

  /// No description provided for @usageLoadError.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load'**
  String get usageLoadError;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Session (5h)'**
  String get usageWindowSession;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Daily'**
  String get usageWindowDaily;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Weekly'**
  String get usageWindowWeekly;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Monthly'**
  String get usageWindowMonthly;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get usageWindowChat;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Completions'**
  String get usageWindowCompletions;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Premium requests'**
  String get usageWindowPremium;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Spend limit'**
  String get usageWindowSpendLimit;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Gemini models'**
  String get usageWindowGeminiModels;

  /// A quota window's name, by the stable id the bridge sends.
  ///
  /// In en, this message translates to:
  /// **'Claude and GPT models'**
  String get usageWindowClaudeGptModels;

  /// A weekly window scoped to one model.
  ///
  /// In en, this message translates to:
  /// **'{model} (weekly)'**
  String usageWindowModelWeekly(String model);

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'Monthly credits'**
  String get usageBalanceMonthlyCredits;

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'Credits'**
  String get usageBalanceCredits;

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'On-demand'**
  String get usageBalanceOnDemand;

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'Prepaid'**
  String get usageBalancePrepaid;

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'AI credits'**
  String get usageBalanceAiCredits;

  /// What a money or credit balance is.
  ///
  /// In en, this message translates to:
  /// **'Budget'**
  String get usageBalanceBudget;

  /// A count of provider credits.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 credit} other{{count} credits}}'**
  String usageCredits(int count);

  /// Provider credits left.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 credit available} other{{count} credits available}}'**
  String usageCreditsAvailable(int count);

  /// A remaining balance with no cap (e.g. a prepaid credit).
  ///
  /// In en, this message translates to:
  /// **'{amount} available'**
  String usageCreditAvailable(String amount);

  /// Relative time until a short quota window resets (e.g. 6h 30min).
  ///
  /// In en, this message translates to:
  /// **'Resets in {duration}'**
  String usageResetsIn(String duration);

  /// Days remaining + clock time until a weekly/monthly window resets.
  ///
  /// In en, this message translates to:
  /// **'Resets in {days}d at {time}'**
  String usageResetsInDays(int days, String time);

  /// No description provided for @usageNoData.
  ///
  /// In en, this message translates to:
  /// **'No usage data'**
  String get usageNoData;

  /// No description provided for @settingsUsageSection.
  ///
  /// In en, this message translates to:
  /// **'Metrics & provider usage'**
  String get settingsUsageSection;

  /// No description provided for @settingsUsageNavSubtitle.
  ///
  /// In en, this message translates to:
  /// **'How your stats and provider limits refresh'**
  String get settingsUsageNavSubtitle;

  /// No description provided for @settingsMetricsGroup.
  ///
  /// In en, this message translates to:
  /// **'Profile stats'**
  String get settingsMetricsGroup;

  /// No description provided for @metricsRefreshHint.
  ///
  /// In en, this message translates to:
  /// **'How your profile stats keep up to date while a PC is connected. They always refresh when a PC connects, and the profile\'s refresh button works in every mode.'**
  String get metricsRefreshHint;

  /// No description provided for @metricsIntervalAutomatic.
  ///
  /// In en, this message translates to:
  /// **'Automatic (every time you open the profile)'**
  String get metricsIntervalAutomatic;

  /// No description provided for @metricsInterval15m.
  ///
  /// In en, this message translates to:
  /// **'Every 15 minutes'**
  String get metricsInterval15m;

  /// No description provided for @metricsInterval30m.
  ///
  /// In en, this message translates to:
  /// **'Every 30 minutes'**
  String get metricsInterval30m;

  /// No description provided for @settingsProviderUsageGroup.
  ///
  /// In en, this message translates to:
  /// **'Provider usage'**
  String get settingsProviderUsageGroup;

  /// No description provided for @settingsProviderUsageExplainer.
  ///
  /// In en, this message translates to:
  /// **'Each AI provider\'s remaining limits: how much of your quota is left, when it resets, your plan and any credit.'**
  String get settingsProviderUsageExplainer;

  /// No description provided for @usageRefreshHint.
  ///
  /// In en, this message translates to:
  /// **'How often to refresh provider usage while a PC is connected.'**
  String get usageRefreshHint;

  /// No description provided for @usageIntervalManual.
  ///
  /// In en, this message translates to:
  /// **'Manual only'**
  String get usageIntervalManual;

  /// No description provided for @usageInterval5m.
  ///
  /// In en, this message translates to:
  /// **'Every 5 minutes'**
  String get usageInterval5m;

  /// No description provided for @usageInterval10m.
  ///
  /// In en, this message translates to:
  /// **'Every 10 minutes'**
  String get usageInterval10m;

  /// No description provided for @usageInterval20m.
  ///
  /// In en, this message translates to:
  /// **'Every 20 minutes'**
  String get usageInterval20m;

  /// No description provided for @usageInterval1h.
  ///
  /// In en, this message translates to:
  /// **'Every hour'**
  String get usageInterval1h;

  /// No description provided for @deviceActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get deviceActive;

  /// No description provided for @deviceConnect.
  ///
  /// In en, this message translates to:
  /// **'Connect'**
  String get deviceConnect;

  /// No description provided for @deviceConnectFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t reach {device}. Staying on the current PC.'**
  String deviceConnectFailed(String device);

  /// No description provided for @deviceLastSeenLabel.
  ///
  /// In en, this message translates to:
  /// **'Last seen'**
  String get deviceLastSeenLabel;

  /// Accessibility label / tooltip for the blurred PC address; tapping reveals the IP or relay host.
  ///
  /// In en, this message translates to:
  /// **'Show address'**
  String get deviceAddressReveal;

  /// Accessibility label / tooltip for the revealed PC address; tapping blurs it again.
  ///
  /// In en, this message translates to:
  /// **'Hide address'**
  String get deviceAddressHide;

  /// Device card: when the PC was last reachable.
  ///
  /// In en, this message translates to:
  /// **'Last connection: {when}'**
  String deviceLastConnection(String when);

  /// No description provided for @deviceMenuTooltip.
  ///
  /// In en, this message translates to:
  /// **'Device actions'**
  String get deviceMenuTooltip;

  /// No description provided for @deviceConnectionLabel.
  ///
  /// In en, this message translates to:
  /// **'Connection'**
  String get deviceConnectionLabel;

  /// No description provided for @deviceAddressLabel.
  ///
  /// In en, this message translates to:
  /// **'Address'**
  String get deviceAddressLabel;

  /// No description provided for @deviceNeverConnected.
  ///
  /// In en, this message translates to:
  /// **'Never connected'**
  String get deviceNeverConnected;

  /// No description provided for @devicePairedLabel.
  ///
  /// In en, this message translates to:
  /// **'Paired'**
  String get devicePairedLabel;

  /// No description provided for @deviceRename.
  ///
  /// In en, this message translates to:
  /// **'Rename'**
  String get deviceRename;

  /// No description provided for @deviceStatistics.
  ///
  /// In en, this message translates to:
  /// **'Statistics'**
  String get deviceStatistics;

  /// No description provided for @deviceVerifyConnection.
  ///
  /// In en, this message translates to:
  /// **'Verify connection'**
  String get deviceVerifyConnection;

  /// No description provided for @deviceVerifying.
  ///
  /// In en, this message translates to:
  /// **'Checking the bridge…'**
  String get deviceVerifying;

  /// No description provided for @deviceVerifyOk.
  ///
  /// In en, this message translates to:
  /// **'The bridge is reachable.'**
  String get deviceVerifyOk;

  /// No description provided for @deviceVerifyFailed.
  ///
  /// In en, this message translates to:
  /// **'The bridge did not respond. Reconnecting…'**
  String get deviceVerifyFailed;

  /// No description provided for @deviceNameTitle.
  ///
  /// In en, this message translates to:
  /// **'Device name'**
  String get deviceNameTitle;

  /// No description provided for @thisPhoneLabel.
  ///
  /// In en, this message translates to:
  /// **'This phone'**
  String get thisPhoneLabel;

  /// No description provided for @thisPhoneRename.
  ///
  /// In en, this message translates to:
  /// **'Name this phone'**
  String get thisPhoneRename;

  /// No description provided for @deviceNameHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Work MacBook'**
  String get deviceNameHint;

  /// Menu action that unpairs/removes a paired PC from the phone.
  ///
  /// In en, this message translates to:
  /// **'Remove device'**
  String get deviceRemove;

  /// Confirmation dialog title when removing a paired PC.
  ///
  /// In en, this message translates to:
  /// **'Remove {device}?'**
  String deviceRemoveTitle(String device);

  /// Confirmation dialog body for removing a paired PC.
  ///
  /// In en, this message translates to:
  /// **'Removes this PC and its conversations from your phone. You can pair again anytime.'**
  String get deviceRemoveBody;

  /// Confirm button label in the remove-device dialog.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get deviceRemoveConfirm;

  /// No description provided for @actionSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get actionSave;

  /// No description provided for @actionCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get actionCancel;

  /// No description provided for @actionApply.
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get actionApply;

  /// No description provided for @threadsTitle.
  ///
  /// In en, this message translates to:
  /// **'Threads'**
  String get threadsTitle;

  /// No description provided for @threadsFilterAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get threadsFilterAll;

  /// No description provided for @threadsFilterByAgent.
  ///
  /// In en, this message translates to:
  /// **'Agent'**
  String get threadsFilterByAgent;

  /// No description provided for @threadsFilterByProject.
  ///
  /// In en, this message translates to:
  /// **'Project'**
  String get threadsFilterByProject;

  /// No description provided for @threadsFilterScopeTooltip.
  ///
  /// In en, this message translates to:
  /// **'Filter scope'**
  String get threadsFilterScopeTooltip;

  /// No description provided for @threadsViewOptions.
  ///
  /// In en, this message translates to:
  /// **'View options'**
  String get threadsViewOptions;

  /// No description provided for @threadsSortBy.
  ///
  /// In en, this message translates to:
  /// **'Sort by'**
  String get threadsSortBy;

  /// No description provided for @threadsSortName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get threadsSortName;

  /// No description provided for @threadsCompact.
  ///
  /// In en, this message translates to:
  /// **'Compact list'**
  String get threadsCompact;

  /// No description provided for @threadsMore.
  ///
  /// In en, this message translates to:
  /// **'More options'**
  String get threadsMore;

  /// No description provided for @threadsSearch.
  ///
  /// In en, this message translates to:
  /// **'Search threads'**
  String get threadsSearch;

  /// No description provided for @threadsSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search by name, ID, agent or folder'**
  String get threadsSearchHint;

  /// No description provided for @threadsSearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No threads match'**
  String get threadsSearchEmpty;

  /// No description provided for @threadsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No threads yet'**
  String get threadsEmpty;

  /// No description provided for @threadsNotConnected.
  ///
  /// In en, this message translates to:
  /// **'Not connected to this PC — showing a cached view.'**
  String get threadsNotConnected;

  /// No description provided for @threadsEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Threads from this PC will appear here. Pull down to refresh.'**
  String get threadsEmptyBody;

  /// No description provided for @threadActionRename.
  ///
  /// In en, this message translates to:
  /// **'Rename'**
  String get threadActionRename;

  /// No description provided for @threadActionCopyId.
  ///
  /// In en, this message translates to:
  /// **'Copy thread ID'**
  String get threadActionCopyId;

  /// No description provided for @threadActionFork.
  ///
  /// In en, this message translates to:
  /// **'Fork conversation'**
  String get threadActionFork;

  /// No description provided for @threadForkFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t fork this conversation'**
  String get threadForkFailed;

  /// No description provided for @conversationLoadEarlier.
  ///
  /// In en, this message translates to:
  /// **'Show earlier messages'**
  String get conversationLoadEarlier;

  /// No description provided for @conversationScrollToBottom.
  ///
  /// In en, this message translates to:
  /// **'Scroll to latest'**
  String get conversationScrollToBottom;

  /// No description provided for @threadActionArchive.
  ///
  /// In en, this message translates to:
  /// **'Archive'**
  String get threadActionArchive;

  /// No description provided for @threadActionUnarchive.
  ///
  /// In en, this message translates to:
  /// **'Unarchive'**
  String get threadActionUnarchive;

  /// No description provided for @threadActionClose.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get threadActionClose;

  /// No description provided for @threadActionCloseHint.
  ///
  /// In en, this message translates to:
  /// **'Leaves the list on every device. Nothing is deleted or stopped.'**
  String get threadActionCloseHint;

  /// No description provided for @threadActionReopen.
  ///
  /// In en, this message translates to:
  /// **'Reopen'**
  String get threadActionReopen;

  /// No description provided for @threadActionReopenHint.
  ///
  /// In en, this message translates to:
  /// **'Back in the list on every device.'**
  String get threadActionReopenHint;

  /// No description provided for @threadClosedSnack.
  ///
  /// In en, this message translates to:
  /// **'Conversation closed'**
  String get threadClosedSnack;

  /// No description provided for @threadReopenedSnack.
  ///
  /// In en, this message translates to:
  /// **'Conversation reopened'**
  String get threadReopenedSnack;

  /// No description provided for @actionUndo.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get actionUndo;

  /// No description provided for @threadActionDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get threadActionDelete;

  /// No description provided for @archivedTitle.
  ///
  /// In en, this message translates to:
  /// **'Archived'**
  String get archivedTitle;

  /// No description provided for @archivedEmpty.
  ///
  /// In en, this message translates to:
  /// **'No archived threads'**
  String get archivedEmpty;

  /// No description provided for @archivedEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Threads you archive are hidden here, not deleted. Long-press one to unarchive it.'**
  String get archivedEmptyBody;

  /// No description provided for @threadRenameTitle.
  ///
  /// In en, this message translates to:
  /// **'Rename thread'**
  String get threadRenameTitle;

  /// No description provided for @threadRenameHint.
  ///
  /// In en, this message translates to:
  /// **'Thread title'**
  String get threadRenameHint;

  /// No description provided for @threadIdCopied.
  ///
  /// In en, this message translates to:
  /// **'Thread ID copied'**
  String get threadIdCopied;

  /// No description provided for @threadResponding.
  ///
  /// In en, this message translates to:
  /// **'Responding…'**
  String get threadResponding;

  /// No description provided for @threadIdLabel.
  ///
  /// In en, this message translates to:
  /// **'Thread ID'**
  String get threadIdLabel;

  /// No description provided for @threadActionSessionInfo.
  ///
  /// In en, this message translates to:
  /// **'Session info'**
  String get threadActionSessionInfo;

  /// No description provided for @sessionInfoTitle.
  ///
  /// In en, this message translates to:
  /// **'Session info'**
  String get sessionInfoTitle;

  /// No description provided for @sessionInfoAgentSessionLabel.
  ///
  /// In en, this message translates to:
  /// **'Agent session ID'**
  String get sessionInfoAgentSessionLabel;

  /// No description provided for @sessionInfoUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Not available yet'**
  String get sessionInfoUnavailable;

  /// No description provided for @sessionInfoResumeHint.
  ///
  /// In en, this message translates to:
  /// **'Resume this conversation from the agent\'s CLI or desktop app on your PC, while it isn\'t running a turn here.'**
  String get sessionInfoResumeHint;

  /// No description provided for @sessionInfoCopied.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get sessionInfoCopied;

  /// No description provided for @threadDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete thread?'**
  String get threadDeleteTitle;

  /// No description provided for @threadDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This removes the conversation from this device.'**
  String get threadDeleteBody;

  /// No description provided for @threadDeleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get threadDeleteConfirm;

  /// No description provided for @conversationTitle.
  ///
  /// In en, this message translates to:
  /// **'Conversation'**
  String get conversationTitle;

  /// No description provided for @conversationEmpty.
  ///
  /// In en, this message translates to:
  /// **'No messages yet'**
  String get conversationEmpty;

  /// No description provided for @conversationEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Send a message to start the conversation.'**
  String get conversationEmptyBody;

  /// A work-log row for a thought the agent is writing right now.
  ///
  /// In en, this message translates to:
  /// **'Thinking'**
  String get conversationThinking;

  /// A work-log row for a finished stretch of the agent's reasoning, followed by its text.
  ///
  /// In en, this message translates to:
  /// **'Thought'**
  String get conversationThought;

  /// Opens a thought the conversation shows only the start of.
  ///
  /// In en, this message translates to:
  /// **'Show full thought'**
  String get conversationThoughtFull;

  /// Part of a work log's summary: how many stretches of reasoning it holds.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 thought} other{{count} thoughts}}'**
  String conversationWorkThoughts(int count);

  /// Header of the collapsible list of commands/tools an agent turn ran.
  ///
  /// In en, this message translates to:
  /// **'Work log'**
  String get conversationWorkLog;

  /// Work-log verb for a tool call that read a file; followed by the file.
  ///
  /// In en, this message translates to:
  /// **'Read'**
  String get conversationToolRead;

  /// Work-log verb for a tool call that searched files; followed by the pattern.
  ///
  /// In en, this message translates to:
  /// **'Searched'**
  String get conversationToolSearched;

  /// Work-log verb for a tool call that listed a folder; followed by the folder.
  ///
  /// In en, this message translates to:
  /// **'Listed'**
  String get conversationToolListed;

  /// Work-log verb for a tool call that fetched a URL; followed by the URL.
  ///
  /// In en, this message translates to:
  /// **'Fetched'**
  String get conversationToolFetched;

  /// Work-log verb for a web search; followed by the query.
  ///
  /// In en, this message translates to:
  /// **'Searched the web'**
  String get conversationToolSearchedWeb;

  /// Header of the collapsible list of files an agent turn modified.
  ///
  /// In en, this message translates to:
  /// **'Changed files'**
  String get conversationChangedFiles;

  /// Action that copies the agent's full text answer.
  ///
  /// In en, this message translates to:
  /// **'Copy response'**
  String get conversationCopyResponse;

  /// Snackbar confirming the agent response was copied.
  ///
  /// In en, this message translates to:
  /// **'Response copied'**
  String get conversationResponseCopied;

  /// Action that copies the user's own message (revealed by tapping the bubble).
  ///
  /// In en, this message translates to:
  /// **'Copy message'**
  String get conversationCopyMessage;

  /// Expands a long user message from its default preview.
  ///
  /// In en, this message translates to:
  /// **'Show more'**
  String get conversationShowMore;

  /// Collapses an expanded long user message back to its preview.
  ///
  /// In en, this message translates to:
  /// **'Show less'**
  String get conversationShowLess;

  /// Snackbar confirming the user's message was copied.
  ///
  /// In en, this message translates to:
  /// **'Message copied'**
  String get conversationMessageCopied;

  /// Label of the diff summary strip above the composer.
  ///
  /// In en, this message translates to:
  /// **'Last edits'**
  String get conversationLastEdits;

  /// File count in the diff summary strip.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 file} other{{count} files}}'**
  String conversationFilesCount(int count);

  /// No description provided for @composerHint.
  ///
  /// In en, this message translates to:
  /// **'Message…'**
  String get composerHint;

  /// No description provided for @composerSend.
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get composerSend;

  /// No description provided for @composerAttach.
  ///
  /// In en, this message translates to:
  /// **'Attach'**
  String get composerAttach;

  /// No description provided for @composerAttachGallery.
  ///
  /// In en, this message translates to:
  /// **'Photo library'**
  String get composerAttachGallery;

  /// No description provided for @composerAttachCamera.
  ///
  /// In en, this message translates to:
  /// **'Take a photo'**
  String get composerAttachCamera;

  /// No description provided for @composerAttachFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t attach that image'**
  String get composerAttachFailed;

  /// Snackbar shown when the pending-attachment queue is full (images ride inline on the turn, so the count is bounded).
  ///
  /// In en, this message translates to:
  /// **'You can attach up to {count} images per message'**
  String composerAttachLimit(int count);

  /// Tooltip on the button that cancels the in-flight agent turn (replaces Send while running).
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get composerStop;

  /// Floating action above the composer, shown only while the agent is busy and a message is drafted: sending it adds it to the thread's queue instead of starting a turn.
  ///
  /// In en, this message translates to:
  /// **'Queue message'**
  String get composerQueueMessage;

  /// Line above the composer while the agent works and a message is drafted, for an agent that takes no message mid-turn: sending it queues it until the turn ends.
  ///
  /// In en, this message translates to:
  /// **'The agent is working: this message waits in the queue and goes out when it finishes.'**
  String get composerQueueHint;

  /// Line above the composer while the agent works and a message is drafted, for an agent that takes messages mid-turn: sending it queues it, and the agent gets it at its next pause (when the step it is in ends).
  ///
  /// In en, this message translates to:
  /// **'The agent is working: this message waits in the queue and reaches it at its next pause.'**
  String get composerNextPauseHint;

  /// Label under a queued user message that has not reached the agent yet.
  ///
  /// In en, this message translates to:
  /// **'Waiting to be sent'**
  String get queuedMessageWaiting;

  /// Label under the queued user message that will run as soon as the current turn ends.
  ///
  /// In en, this message translates to:
  /// **'Next in the queue'**
  String get queuedMessageNext;

  /// Label under a queued user message showing its place in line, e.g. '2nd in the queue' rendered as '2 in the queue'.
  ///
  /// In en, this message translates to:
  /// **'{position} in the queue'**
  String queuedMessagePosition(int position);

  /// Label under the queued user message being handed to the agent now that its current step ended; it can no longer be edited, cancelled nor sent now.
  ///
  /// In en, this message translates to:
  /// **'Reaching the agent'**
  String get queuedDelivering;

  /// Tooltip on the X in a queued bubble's corner: drops the message from the queue and leaves it marked as cancelled in the timeline.
  ///
  /// In en, this message translates to:
  /// **'Cancel this message'**
  String get queuedMessageCancel;

  /// Tooltip on the pencil in a queued bubble's corner: takes the message off the queue and puts its text back in the composer, leaving no trace.
  ///
  /// In en, this message translates to:
  /// **'Edit this message'**
  String get queuedMessageEdit;

  /// Floating action beside the queue button that opens the saved-drafts palette.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 draft} other{{count} drafts}}'**
  String rescuedDraftsAction(int count);

  /// Tooltip on the clear-all action in the saved-drafts palette header.
  ///
  /// In en, this message translates to:
  /// **'Delete all drafts'**
  String get rescuedDraftsClearAll;

  /// Title of the confirmation dialog for deleting every saved draft.
  ///
  /// In en, this message translates to:
  /// **'Delete all drafts?'**
  String get rescuedDraftsClearAllTitle;

  /// Body of the confirmation dialog for deleting every saved draft.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{This draft will be deleted. It can\'t be undone.} other{These {count} drafts will be deleted. It can\'t be undone.}}'**
  String rescuedDraftsClearAllBody(int count);

  /// Destructive confirm button of the delete-all-drafts dialog.
  ///
  /// In en, this message translates to:
  /// **'Delete all'**
  String get rescuedDraftsClearAllConfirm;

  /// Label under a user message that was queued and taken off the queue before the agent saw it.
  ///
  /// In en, this message translates to:
  /// **'Message cancelled'**
  String get cancelledMessage;

  /// Banner above the composer after the user stopped a turn with messages still queued.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 message is waiting. You stopped the agent, so it wasn\'t sent.} other{{count} messages are waiting. You stopped the agent, so they weren\'t sent.}}'**
  String queuePausedAfterStop(int count);

  /// Banner above the composer after a turn failed with messages still queued.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 message is waiting. The last turn failed, so it wasn\'t sent.} other{{count} messages are waiting. The last turn failed, so they weren\'t sent.}}'**
  String queuePausedAfterError(int count);

  /// Snackbar after editing a queued message: its text was put back into an empty composer.
  ///
  /// In en, this message translates to:
  /// **'Message back in the composer'**
  String get queuedMessageRecovered;

  /// Snackbar after editing a queued message when the composer already held text, which was saved into the drafts palette.
  ///
  /// In en, this message translates to:
  /// **'Message back in the composer — what you were writing was saved as a draft'**
  String get queuedMessageRecoveredRescued;

  /// Snackbar when the bridge refused to remove a queued message from the queue.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t take that message back'**
  String get queuedMessageRecoverFailed;

  /// Snackbar when the bridge refused to cancel a queued message; it is still queued and will run.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t cancel that message'**
  String get queuedMessageCancelFailed;

  /// Note under a user message that the agent took into the answer it was still giving (instead of waiting for it to finish).
  ///
  /// In en, this message translates to:
  /// **'Reached the agent while it was working'**
  String get steeredMessage;

  /// Line after an agent reply that the user's next message interrupted: the reply is the answer so far, and the agent went on answering below that message.
  ///
  /// In en, this message translates to:
  /// **'Continues below, with your next message'**
  String get turnContinuesBelow;

  /// Header of the palette holding drafts saved when a queued message was pulled back into the composer to be edited.
  ///
  /// In en, this message translates to:
  /// **'Saved drafts'**
  String get rescuedDraftsTitle;

  /// Tooltip on the button that removes one saved draft.
  ///
  /// In en, this message translates to:
  /// **'Discard draft'**
  String get rescuedDraftDiscard;

  /// Snackbar after tapping a saved draft to put it back.
  ///
  /// In en, this message translates to:
  /// **'Draft back in the composer'**
  String get rescuedDraftRestored;

  /// Snackbar when a saved draft can't be restored because the composer already holds text.
  ///
  /// In en, this message translates to:
  /// **'Clear the composer first to bring this draft back'**
  String get rescuedDraftComposerBusy;

  /// Action in the paused-queue banner that resumes the queue.
  ///
  /// In en, this message translates to:
  /// **'Send them'**
  String get queueResume;

  /// Action in the paused-queue banner that drops every waiting message.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get queueDiscard;

  /// No description provided for @composerVoice.
  ///
  /// In en, this message translates to:
  /// **'Voice input'**
  String get composerVoice;

  /// Tooltip on the mic button while voice dictation is active.
  ///
  /// In en, this message translates to:
  /// **'Stop dictation'**
  String get composerVoiceStop;

  /// Snackbar shown when speech recognition can't be initialized (no permission / unsupported).
  ///
  /// In en, this message translates to:
  /// **'Voice input isn\'t available on this device.'**
  String get composerVoiceUnavailable;

  /// No description provided for @composerOptionsShow.
  ///
  /// In en, this message translates to:
  /// **'Show options'**
  String get composerOptionsShow;

  /// No description provided for @composerOptionsHide.
  ///
  /// In en, this message translates to:
  /// **'Hide options'**
  String get composerOptionsHide;

  /// Tooltip of the composer '+' button. Its anchored menu contains immediate add-to-turn actions such as media attachments.
  ///
  /// In en, this message translates to:
  /// **'Add to conversation'**
  String get composerTools;

  /// Header of the inline @-mention suggestion panel above the composer.
  ///
  /// In en, this message translates to:
  /// **'Files & folders'**
  String get composerMentionFilesTitle;

  /// No description provided for @composerMentionLoading.
  ///
  /// In en, this message translates to:
  /// **'Listing…'**
  String get composerMentionLoading;

  /// No description provided for @composerMentionEmpty.
  ///
  /// In en, this message translates to:
  /// **'No matching files'**
  String get composerMentionEmpty;

  /// No description provided for @composerMentionMore.
  ///
  /// In en, this message translates to:
  /// **'Keep typing to narrow results…'**
  String get composerMentionMore;

  /// No description provided for @composerMentionNoWorkspace.
  ///
  /// In en, this message translates to:
  /// **'No folder for this conversation'**
  String get composerMentionNoWorkspace;

  /// No description provided for @composerMentionError.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t list this folder'**
  String get composerMentionError;

  /// Header of the inline /-command palette above the composer.
  ///
  /// In en, this message translates to:
  /// **'Commands'**
  String get composerCommandsTitle;

  /// No description provided for @composerCommandsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No matching command'**
  String get composerCommandsEmpty;

  /// No description provided for @composerCmdFilesLabel.
  ///
  /// In en, this message translates to:
  /// **'Attach file or folder'**
  String get composerCmdFilesLabel;

  /// No description provided for @composerCmdFilesDesc.
  ///
  /// In en, this message translates to:
  /// **'Insert an @ reference to a file or folder'**
  String get composerCmdFilesDesc;

  /// No description provided for @composerCmdExplainLabel.
  ///
  /// In en, this message translates to:
  /// **'Explain'**
  String get composerCmdExplainLabel;

  /// No description provided for @composerCmdExplainTemplate.
  ///
  /// In en, this message translates to:
  /// **'Explain how this works: '**
  String get composerCmdExplainTemplate;

  /// No description provided for @composerCmdReviewLabel.
  ///
  /// In en, this message translates to:
  /// **'Review'**
  String get composerCmdReviewLabel;

  /// No description provided for @composerCmdReviewTemplate.
  ///
  /// In en, this message translates to:
  /// **'Review this for bugs and improvements: '**
  String get composerCmdReviewTemplate;

  /// No description provided for @composerCmdFixLabel.
  ///
  /// In en, this message translates to:
  /// **'Fix'**
  String get composerCmdFixLabel;

  /// No description provided for @composerCmdFixTemplate.
  ///
  /// In en, this message translates to:
  /// **'Find and fix the bug in: '**
  String get composerCmdFixTemplate;

  /// No description provided for @composerCmdTestsLabel.
  ///
  /// In en, this message translates to:
  /// **'Tests'**
  String get composerCmdTestsLabel;

  /// No description provided for @composerCmdTestsTemplate.
  ///
  /// In en, this message translates to:
  /// **'Write tests for: '**
  String get composerCmdTestsTemplate;

  /// No description provided for @settingsPromptTemplatesTitle.
  ///
  /// In en, this message translates to:
  /// **'Prompt templates'**
  String get settingsPromptTemplatesTitle;

  /// No description provided for @settingsPromptTemplatesSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Edit the / command palette snippets'**
  String get settingsPromptTemplatesSubtitle;

  /// No description provided for @promptTemplatesTitle.
  ///
  /// In en, this message translates to:
  /// **'Prompt templates'**
  String get promptTemplatesTitle;

  /// No description provided for @promptTemplatesAdd.
  ///
  /// In en, this message translates to:
  /// **'New template'**
  String get promptTemplatesAdd;

  /// No description provided for @promptTemplatesReset.
  ///
  /// In en, this message translates to:
  /// **'Reset to defaults'**
  String get promptTemplatesReset;

  /// No description provided for @promptTemplatesEmpty.
  ///
  /// In en, this message translates to:
  /// **'No templates'**
  String get promptTemplatesEmpty;

  /// No description provided for @promptTemplatesEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Create snippets you can drop into a message from the composer\'s / palette.'**
  String get promptTemplatesEmptyBody;

  /// No description provided for @promptTemplatesNewTitle.
  ///
  /// In en, this message translates to:
  /// **'New template'**
  String get promptTemplatesNewTitle;

  /// No description provided for @promptTemplatesEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit template'**
  String get promptTemplatesEditTitle;

  /// No description provided for @promptTemplatesLabelField.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get promptTemplatesLabelField;

  /// No description provided for @promptTemplatesLabelHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Review'**
  String get promptTemplatesLabelHint;

  /// No description provided for @promptTemplatesBodyField.
  ///
  /// In en, this message translates to:
  /// **'Text'**
  String get promptTemplatesBodyField;

  /// No description provided for @promptTemplatesBodyHint.
  ///
  /// In en, this message translates to:
  /// **'The text inserted into the message'**
  String get promptTemplatesBodyHint;

  /// No description provided for @promptTemplatesDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete template?'**
  String get promptTemplatesDeleteTitle;

  /// Confirmation body when deleting a prompt template.
  ///
  /// In en, this message translates to:
  /// **'\"{label}\" will be removed.'**
  String promptTemplatesDeleteBody(String label);

  /// No description provided for @promptTemplatesDeleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get promptTemplatesDeleteConfirm;

  /// No description provided for @promptTemplatesResetTitle.
  ///
  /// In en, this message translates to:
  /// **'Reset templates?'**
  String get promptTemplatesResetTitle;

  /// No description provided for @promptTemplatesResetBody.
  ///
  /// In en, this message translates to:
  /// **'This restores the default templates and drops your edits.'**
  String get promptTemplatesResetBody;

  /// No description provided for @newThreadAction.
  ///
  /// In en, this message translates to:
  /// **'New conversation'**
  String get newThreadAction;

  /// No description provided for @newThreadTitle.
  ///
  /// In en, this message translates to:
  /// **'New conversation'**
  String get newThreadTitle;

  /// No description provided for @newThreadProject.
  ///
  /// In en, this message translates to:
  /// **'Project'**
  String get newThreadProject;

  /// No description provided for @newThreadWorkingDir.
  ///
  /// In en, this message translates to:
  /// **'Working directory'**
  String get newThreadWorkingDir;

  /// Tooltip of the round button on the new-conversation folder card that shows the other folders (projects, the start folder, adding one).
  ///
  /// In en, this message translates to:
  /// **'Choose another folder'**
  String get newThreadChangeProject;

  /// Tooltip of the same button once the other folders are showing.
  ///
  /// In en, this message translates to:
  /// **'Hide the other folders'**
  String get newThreadHideProjects;

  /// No description provided for @newThreadAddProject.
  ///
  /// In en, this message translates to:
  /// **'Add a project'**
  String get newThreadAddProject;

  /// No description provided for @newThreadAddProjectHint.
  ///
  /// In en, this message translates to:
  /// **'Pick a folder on your PC. It shows in Uxnan Desktop too.'**
  String get newThreadAddProjectHint;

  /// No description provided for @newThreadAddProjectFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t add that folder. Projects must be inside the PC\'s start folder.'**
  String get newThreadAddProjectFailed;

  /// No description provided for @threadsDesktopLinked.
  ///
  /// In en, this message translates to:
  /// **'Linked with Uxnan Desktop on {machine}'**
  String threadsDesktopLinked(String machine);

  /// No description provided for @threadOriginDesktop.
  ///
  /// In en, this message translates to:
  /// **'Started in Uxnan Desktop'**
  String get threadOriginDesktop;

  /// No description provided for @bridgeHomeTitle.
  ///
  /// In en, this message translates to:
  /// **'Start folder'**
  String get bridgeHomeTitle;

  /// No description provided for @bridgeHomeSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Where new projects are browsed from. Shared with Uxnan Desktop.'**
  String get bridgeHomeSubtitle;

  /// No description provided for @bridgeHomeChange.
  ///
  /// In en, this message translates to:
  /// **'Change start folder'**
  String get bridgeHomeChange;

  /// No description provided for @bridgeHomeFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t change the start folder'**
  String get bridgeHomeFailed;

  /// PC details: title of the tile choosing the access mode new agent work starts in (a setting the PC's bridge owns).
  ///
  /// In en, this message translates to:
  /// **'Access for new agents'**
  String get accessModeTitle;

  /// PC details: subtitle of the shared access-mode tile; {mode} is the mode's name.
  ///
  /// In en, this message translates to:
  /// **'{mode} — new chats from any device, agents Uxnan Desktop launches in terminals and the workers it starts. Each agent uses its own flag for it; a chat can still change its own.'**
  String accessModeSubtitle(String mode);

  /// Snackbar when the PC refused or did not answer the access-mode change.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t change it on the PC'**
  String get accessModeFailed;

  /// PC details: switch title for the PC's shared keep-awake setting.
  ///
  /// In en, this message translates to:
  /// **'Keep awake while agents work'**
  String get keepAwakeTitle;

  /// PC details: keep-awake switch subtitle.
  ///
  /// In en, this message translates to:
  /// **'This PC doesn\'t go to sleep on its own while an agent works on it — from here, Uxnan Desktop or a terminal. Closing a laptop\'s lid still sleeps it.'**
  String get keepAwakeSubtitle;

  /// Snackbar when the PC refused or did not answer the keep-awake change.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t change it on the PC'**
  String get keepAwakeFailed;

  /// No description provided for @newThreadBrowse.
  ///
  /// In en, this message translates to:
  /// **'Browse…'**
  String get newThreadBrowse;

  /// No description provided for @newThreadChangeFolder.
  ///
  /// In en, this message translates to:
  /// **'Change'**
  String get newThreadChangeFolder;

  /// No description provided for @newThreadFolderLabel.
  ///
  /// In en, this message translates to:
  /// **'Folder'**
  String get newThreadFolderLabel;

  /// No description provided for @newThreadCapForking.
  ///
  /// In en, this message translates to:
  /// **'Forking'**
  String get newThreadCapForking;

  /// No description provided for @workspaceBrowseTitle.
  ///
  /// In en, this message translates to:
  /// **'Choose a folder'**
  String get workspaceBrowseTitle;

  /// No description provided for @workspaceBrowseOpenHere.
  ///
  /// In en, this message translates to:
  /// **'Open here'**
  String get workspaceBrowseOpenHere;

  /// No description provided for @workspaceBrowseEmpty.
  ///
  /// In en, this message translates to:
  /// **'No sub-folders here'**
  String get workspaceBrowseEmpty;

  /// No description provided for @workspaceBrowseFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t browse folders'**
  String get workspaceBrowseFailed;

  /// No description provided for @workspaceBrowseGitRepo.
  ///
  /// In en, this message translates to:
  /// **'Git repository'**
  String get workspaceBrowseGitRepo;

  /// Tooltip on the button that ascends to the parent folder in the workspace browser.
  ///
  /// In en, this message translates to:
  /// **'Up one folder'**
  String get workspaceBrowseUp;

  /// No description provided for @newThreadAgent.
  ///
  /// In en, this message translates to:
  /// **'Agent'**
  String get newThreadAgent;

  /// No description provided for @newThreadAgentHint.
  ///
  /// In en, this message translates to:
  /// **'Select an agent'**
  String get newThreadAgentHint;

  /// No description provided for @newThreadModel.
  ///
  /// In en, this message translates to:
  /// **'Model (optional)'**
  String get newThreadModel;

  /// No description provided for @newThreadModelHint.
  ///
  /// In en, this message translates to:
  /// **'Default model'**
  String get newThreadModelHint;

  /// No description provided for @newThreadStart.
  ///
  /// In en, this message translates to:
  /// **'Start conversation'**
  String get newThreadStart;

  /// No description provided for @agentPickerTitle.
  ///
  /// In en, this message translates to:
  /// **'Select agent'**
  String get agentPickerTitle;

  /// No description provided for @agentPickerSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search agents'**
  String get agentPickerSearchHint;

  /// No description provided for @modelPickerTitle.
  ///
  /// In en, this message translates to:
  /// **'Select model'**
  String get modelPickerTitle;

  /// No description provided for @modelPickerSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search models'**
  String get modelPickerSearchHint;

  /// No description provided for @modelPickerLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load models'**
  String get modelPickerLoadFailed;

  /// No description provided for @modelPickerEmpty.
  ///
  /// In en, this message translates to:
  /// **'No matching models'**
  String get modelPickerEmpty;

  /// No description provided for @modelPickerOlder.
  ///
  /// In en, this message translates to:
  /// **'Older models'**
  String get modelPickerOlder;

  /// Under the folded 'Older models' row of the model picker: how many it holds.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 model} other{{count} models}}'**
  String modelPickerOlderCount(int count);

  /// No description provided for @modelPickerDefault.
  ///
  /// In en, this message translates to:
  /// **'Default'**
  String get modelPickerDefault;

  /// No description provided for @modelPickerRefresh.
  ///
  /// In en, this message translates to:
  /// **'Refresh models'**
  String get modelPickerRefresh;

  /// No description provided for @newThreadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t start the conversation'**
  String get newThreadFailed;

  /// No description provided for @sessionsSectionHint.
  ///
  /// In en, this message translates to:
  /// **'Conversations your agents had here outside Uxnan — in a terminal on the PC or their own app. Pick one to continue it here.'**
  String get sessionsSectionHint;

  /// No description provided for @sessionsPickHint.
  ///
  /// In en, this message translates to:
  /// **'Continue this session as a conversation'**
  String get sessionsPickHint;

  /// No description provided for @sessionsUntitled.
  ///
  /// In en, this message translates to:
  /// **'Untitled session'**
  String get sessionsUntitled;

  /// Title of an agent session the PC is naming in the background; the name shows on a later listing.
  ///
  /// In en, this message translates to:
  /// **'Naming…'**
  String get sessionsNaming;

  /// No description provided for @sessionsUnlisted.
  ///
  /// In en, this message translates to:
  /// **'{agents} can\'t list its sessions: continue one from the terminal it runs in.'**
  String sessionsUnlisted(String agents);

  /// No description provided for @sessionsInTerminal.
  ///
  /// In en, this message translates to:
  /// **'In a terminal on {name}'**
  String sessionsInTerminal(String name);

  /// No description provided for @sessionsWorkingInTerminal.
  ///
  /// In en, this message translates to:
  /// **'Working in a terminal on {name}'**
  String sessionsWorkingInTerminal(String name);

  /// No description provided for @sessionHandoffBusy.
  ///
  /// In en, this message translates to:
  /// **'The agent is working in its terminal. Try again when it\'s done.'**
  String get sessionHandoffBusy;

  /// No description provided for @sessionHandoffDeclined.
  ///
  /// In en, this message translates to:
  /// **'The terminal kept the session.'**
  String get sessionHandoffDeclined;

  /// No description provided for @sessionHandoffUnreachable.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t reach the PC\'s desktop holding the session.'**
  String get sessionHandoffUnreachable;

  /// No description provided for @sessionHeldBanner.
  ///
  /// In en, this message translates to:
  /// **'This conversation is open in a terminal on {name}.'**
  String sessionHeldBanner(String name);

  /// No description provided for @sessionHeldBannerWorking.
  ///
  /// In en, this message translates to:
  /// **'This conversation is working in a terminal on {name}.'**
  String sessionHeldBannerWorking(String name);

  /// No description provided for @sessionContinueHere.
  ///
  /// In en, this message translates to:
  /// **'Continue here'**
  String get sessionContinueHere;

  /// No description provided for @newThreadLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load from the bridge'**
  String get newThreadLoadFailed;

  /// No description provided for @newThreadNoProjects.
  ///
  /// In en, this message translates to:
  /// **'No projects available on this PC.'**
  String get newThreadNoProjects;

  /// No description provided for @newThreadNoAgents.
  ///
  /// In en, this message translates to:
  /// **'No agents available on this PC.'**
  String get newThreadNoAgents;

  /// No description provided for @newThreadAgentUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Unavailable'**
  String get newThreadAgentUnavailable;

  /// No description provided for @newThreadCapStreaming.
  ///
  /// In en, this message translates to:
  /// **'Streaming'**
  String get newThreadCapStreaming;

  /// No description provided for @newThreadCapPlan.
  ///
  /// In en, this message translates to:
  /// **'Plan mode'**
  String get newThreadCapPlan;

  /// No description provided for @newThreadCapApprovals.
  ///
  /// In en, this message translates to:
  /// **'Approvals'**
  String get newThreadCapApprovals;

  /// No description provided for @newThreadCapImages.
  ///
  /// In en, this message translates to:
  /// **'Images'**
  String get newThreadCapImages;

  /// No description provided for @newThreadCapAutonomous.
  ///
  /// In en, this message translates to:
  /// **'Autonomous mode'**
  String get newThreadCapAutonomous;

  /// No description provided for @newThreadCapabilities.
  ///
  /// In en, this message translates to:
  /// **'Capabilities'**
  String get newThreadCapabilities;

  /// No description provided for @newThreadWorktree.
  ///
  /// In en, this message translates to:
  /// **'Run in a worktree'**
  String get newThreadWorktree;

  /// No description provided for @newThreadWorktreeDesc.
  ///
  /// In en, this message translates to:
  /// **'Create an isolated branch checkout so this conversation can\'t touch your current working tree.'**
  String get newThreadWorktreeDesc;

  /// No description provided for @newThreadWorktreeBranchHint.
  ///
  /// In en, this message translates to:
  /// **'Branch name'**
  String get newThreadWorktreeBranchHint;

  /// No description provided for @newThreadWorktreeManaged.
  ///
  /// In en, this message translates to:
  /// **'Let the bridge pick the location'**
  String get newThreadWorktreeManaged;

  /// No description provided for @newThreadWorktreeFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t create the worktree'**
  String get newThreadWorktreeFailed;

  /// No description provided for @environmentTitle.
  ///
  /// In en, this message translates to:
  /// **'Environment'**
  String get environmentTitle;

  /// No description provided for @environmentModel.
  ///
  /// In en, this message translates to:
  /// **'Model'**
  String get environmentModel;

  /// No description provided for @environmentActiveModel.
  ///
  /// In en, this message translates to:
  /// **'Active version'**
  String get environmentActiveModel;

  /// No description provided for @environmentContext.
  ///
  /// In en, this message translates to:
  /// **'Context'**
  String get environmentContext;

  /// No description provided for @environmentApprovalMode.
  ///
  /// In en, this message translates to:
  /// **'Approval mode'**
  String get environmentApprovalMode;

  /// No description provided for @environmentGit.
  ///
  /// In en, this message translates to:
  /// **'Git'**
  String get environmentGit;

  /// No description provided for @environmentBranch.
  ///
  /// In en, this message translates to:
  /// **'Branch'**
  String get environmentBranch;

  /// No description provided for @environmentLocal.
  ///
  /// In en, this message translates to:
  /// **'Local'**
  String get environmentLocal;

  /// No description provided for @environmentCommitOrPush.
  ///
  /// In en, this message translates to:
  /// **'Commit or push'**
  String get environmentCommitOrPush;

  /// No description provided for @approvalQuestion.
  ///
  /// In en, this message translates to:
  /// **'How much may the agent do before it asks?'**
  String get approvalQuestion;

  /// No description provided for @approvalRequestTitle.
  ///
  /// In en, this message translates to:
  /// **'Request approval'**
  String get approvalRequestTitle;

  /// No description provided for @approvalRequestBody.
  ///
  /// In en, this message translates to:
  /// **'Every change, command and use of the internet waits for you.'**
  String get approvalRequestBody;

  /// No description provided for @approvalAutoTitle.
  ///
  /// In en, this message translates to:
  /// **'Approve for me'**
  String get approvalAutoTitle;

  /// No description provided for @approvalAutoBody.
  ///
  /// In en, this message translates to:
  /// **'Works on its own inside the project; anything beyond it is checked by the agent\'s own review, or asks you.'**
  String get approvalAutoBody;

  /// No description provided for @approvalFullTitle.
  ///
  /// In en, this message translates to:
  /// **'Full access'**
  String get approvalFullTitle;

  /// No description provided for @approvalFullBody.
  ///
  /// In en, this message translates to:
  /// **'No questions and no sandbox: any file, any command, the internet.'**
  String get approvalFullBody;

  /// No description provided for @approvalPlanTitle.
  ///
  /// In en, this message translates to:
  /// **'Plan only'**
  String get approvalPlanTitle;

  /// No description provided for @approvalPlanBody.
  ///
  /// In en, this message translates to:
  /// **'Reads and plans; changes nothing and runs nothing.'**
  String get approvalPlanBody;

  /// Shown above the composer when a conversation's access mode is no longer offered by its agent.
  ///
  /// In en, this message translates to:
  /// **'{agent} no longer offers {retired}. This conversation runs in {current}.'**
  String approvalModeRetired(String agent, String retired, String current);

  /// Title shown on a pending approval card while it is still actionable.
  ///
  /// In en, this message translates to:
  /// **'Needs approval'**
  String get approvalNeedsApproval;

  /// Title shown on a resolved approval card (after the user has chosen), replacing the actionable 'Needs approval' headline so the settled state reads at a glance.
  ///
  /// In en, this message translates to:
  /// **'Decision recorded'**
  String get approvalDecidedTitle;

  /// Prefix for the timestamp on a resolved approval card, formatted like 'Answered · 14:32' (today) or 'Answered · may 17 · 14:32' (older).
  ///
  /// In en, this message translates to:
  /// **'Answered'**
  String get approvalAnsweredAt;

  /// No description provided for @approvalActionFallback.
  ///
  /// In en, this message translates to:
  /// **'Action awaiting approval'**
  String get approvalActionFallback;

  /// No description provided for @approvalApprove.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get approvalApprove;

  /// No description provided for @approvalReject.
  ///
  /// In en, this message translates to:
  /// **'Reject'**
  String get approvalReject;

  /// No description provided for @approvalAllowSession.
  ///
  /// In en, this message translates to:
  /// **'Always allow this session'**
  String get approvalAllowSession;

  /// No description provided for @approvalApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get approvalApproved;

  /// No description provided for @approvalRejected.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get approvalRejected;

  /// No description provided for @approvalAllowedSession.
  ///
  /// In en, this message translates to:
  /// **'Allowed for this session'**
  String get approvalAllowedSession;

  /// No description provided for @approvalFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t send your response — try again'**
  String get approvalFailed;

  /// No description provided for @approvalRiskLow.
  ///
  /// In en, this message translates to:
  /// **'Low risk'**
  String get approvalRiskLow;

  /// No description provided for @approvalRiskMedium.
  ///
  /// In en, this message translates to:
  /// **'Medium risk'**
  String get approvalRiskMedium;

  /// No description provided for @approvalRiskHigh.
  ///
  /// In en, this message translates to:
  /// **'High risk'**
  String get approvalRiskHigh;

  /// No description provided for @approvalRiskUnknown.
  ///
  /// In en, this message translates to:
  /// **'Risk unknown'**
  String get approvalRiskUnknown;

  /// Title shown on a pending question card while it is still actionable.
  ///
  /// In en, this message translates to:
  /// **'Needs your answer'**
  String get questionNeedsAnswer;

  /// Title shown on a resolved question card (after the user has answered), replacing the actionable 'Needs your answer' headline so the settled state reads at a glance.
  ///
  /// In en, this message translates to:
  /// **'Answer recorded'**
  String get questionAnswered;

  /// Prefix for the timestamp on a resolved question card, formatted like 'Answered · 14:32' (today) or 'Answered · may 17 · 14:32' (older).
  ///
  /// In en, this message translates to:
  /// **'Answered'**
  String get questionAnsweredAt;

  /// Label of the field under a question's options where the user may type an answer of their own.
  ///
  /// In en, this message translates to:
  /// **'Or type your own answer'**
  String get questionTypeOther;

  /// Label of the field a question with no options is answered in.
  ///
  /// In en, this message translates to:
  /// **'Your answer'**
  String get questionTypeAnswer;

  /// Fallback badge label above a question when the agent did not provide a header.
  ///
  /// In en, this message translates to:
  /// **'Question'**
  String get questionHeaderFallback;

  /// Primary button that sends the user's chosen answers on a question card.
  ///
  /// In en, this message translates to:
  /// **'Submit'**
  String get questionSubmit;

  /// Secondary button that answers a question card with no selection (empty answers).
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get questionSkip;

  /// Shown in place of the chosen labels on a resolved question card when the user skipped that question.
  ///
  /// In en, this message translates to:
  /// **'Skipped'**
  String get questionSkipped;

  /// Header of an approval or question card nobody answered: the agent settled it itself, or its run ended.
  ///
  /// In en, this message translates to:
  /// **'Not answered'**
  String get requestNotAnswered;

  /// Settled row of an approval or question card nobody answered (the agent went on, or its run was stopped or failed).
  ///
  /// In en, this message translates to:
  /// **'No longer waiting for an answer'**
  String get requestWithdrawn;

  /// Inline error shown on a question card when the bridge rejected the answer; the options re-enable so the user can retry.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t send your answer — try again'**
  String get questionFailed;

  /// Fallback shown inline on a failed agent turn when the bridge sent no error text.
  ///
  /// In en, this message translates to:
  /// **'The agent turn failed'**
  String get turnFailed;

  /// Low-emphasis status beside the composer while the active agent turn is running.
  ///
  /// In en, this message translates to:
  /// **'Agent responding…'**
  String get conversationAgentResponding;

  /// Run-option value meaning 'send nothing: the agent's own default applies' — offered only when the agent names no default.
  ///
  /// In en, this message translates to:
  /// **'Default'**
  String get runOptionModelDefault;

  /// Tag beside the run-option level the model runs at when nobody picks one.
  ///
  /// In en, this message translates to:
  /// **'Default'**
  String get runOptionDefaultTag;

  /// Banner title shown when the active thread's agent is not logged in on the PC.
  ///
  /// In en, this message translates to:
  /// **'Agent not signed in'**
  String get authRequiresLoginTitle;

  /// Banner body explaining the agent must be logged in on the PC.
  ///
  /// In en, this message translates to:
  /// **'Sign in to this agent\'s CLI on your PC to start sending messages.'**
  String get authRequiresLoginBody;

  /// Banner shown while an interactive login is in progress on the PC.
  ///
  /// In en, this message translates to:
  /// **'Signing in on your PC…'**
  String get authLoginInProgress;

  /// Short marker shown on an agent (new-conversation card and threads-list dot) when it is not signed in on the PC.
  ///
  /// In en, this message translates to:
  /// **'Sign in required'**
  String get agentSignInRequired;

  /// Button on a not-signed-in agent card that re-queries the agent's sign-in status (after the user logs in on the PC).
  ///
  /// In en, this message translates to:
  /// **'Check sign-in'**
  String get agentCheckSignIn;

  /// No description provided for @gitActionsTitle.
  ///
  /// In en, this message translates to:
  /// **'Source control'**
  String get gitActionsTitle;

  /// No description provided for @gitCleanState.
  ///
  /// In en, this message translates to:
  /// **'Working tree clean'**
  String get gitCleanState;

  /// No description provided for @gitDirtyState.
  ///
  /// In en, this message translates to:
  /// **'Uncommitted changes'**
  String get gitDirtyState;

  /// No description provided for @gitChangedFiles.
  ///
  /// In en, this message translates to:
  /// **'Changed files'**
  String get gitChangedFiles;

  /// No description provided for @gitCommitButton.
  ///
  /// In en, this message translates to:
  /// **'Commit'**
  String get gitCommitButton;

  /// No description provided for @gitPushButton.
  ///
  /// In en, this message translates to:
  /// **'Push'**
  String get gitPushButton;

  /// No description provided for @gitCommitTitle.
  ///
  /// In en, this message translates to:
  /// **'Commit changes'**
  String get gitCommitTitle;

  /// No description provided for @gitCommitHint.
  ///
  /// In en, this message translates to:
  /// **'Describe your changes…'**
  String get gitCommitHint;

  /// No description provided for @gitNoRepository.
  ///
  /// In en, this message translates to:
  /// **'No git repository'**
  String get gitNoRepository;

  /// No description provided for @gitNoRepositoryBody.
  ///
  /// In en, this message translates to:
  /// **'Open a workspace with a git repository to manage source control.'**
  String get gitNoRepositoryBody;

  /// No description provided for @gitRecent.
  ///
  /// In en, this message translates to:
  /// **'Recent activity'**
  String get gitRecent;

  /// No description provided for @gitActionFailed.
  ///
  /// In en, this message translates to:
  /// **'Git action failed'**
  String get gitActionFailed;

  /// No description provided for @gitCommitSuccess.
  ///
  /// In en, this message translates to:
  /// **'Changes committed'**
  String get gitCommitSuccess;

  /// No description provided for @gitPushSuccess.
  ///
  /// In en, this message translates to:
  /// **'Push complete'**
  String get gitPushSuccess;

  /// No description provided for @gitStatusAdded.
  ///
  /// In en, this message translates to:
  /// **'Added'**
  String get gitStatusAdded;

  /// No description provided for @gitStatusModified.
  ///
  /// In en, this message translates to:
  /// **'Modified'**
  String get gitStatusModified;

  /// No description provided for @gitStatusDeleted.
  ///
  /// In en, this message translates to:
  /// **'Deleted'**
  String get gitStatusDeleted;

  /// No description provided for @gitStatusRenamed.
  ///
  /// In en, this message translates to:
  /// **'Renamed'**
  String get gitStatusRenamed;

  /// No description provided for @gitStatusUntracked.
  ///
  /// In en, this message translates to:
  /// **'Untracked'**
  String get gitStatusUntracked;

  /// No description provided for @gitSelectAll.
  ///
  /// In en, this message translates to:
  /// **'Select all'**
  String get gitSelectAll;

  /// No description provided for @gitDeselectAll.
  ///
  /// In en, this message translates to:
  /// **'Deselect all'**
  String get gitDeselectAll;

  /// No description provided for @gitSelectedCount.
  ///
  /// In en, this message translates to:
  /// **'{count} of {total} selected'**
  String gitSelectedCount(int count, int total);

  /// No description provided for @gitExpandAll.
  ///
  /// In en, this message translates to:
  /// **'Expand all'**
  String get gitExpandAll;

  /// No description provided for @gitCollapseAll.
  ///
  /// In en, this message translates to:
  /// **'Collapse all'**
  String get gitCollapseAll;

  /// No description provided for @gitDiffEmpty.
  ///
  /// In en, this message translates to:
  /// **'No textual changes to show.'**
  String get gitDiffEmpty;

  /// No description provided for @gitDiffError.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load this file\'s diff.'**
  String get gitDiffError;

  /// No description provided for @gitCommitMessageLabel.
  ///
  /// In en, this message translates to:
  /// **'Commit title'**
  String get gitCommitMessageLabel;

  /// No description provided for @gitCommitDescriptionLabel.
  ///
  /// In en, this message translates to:
  /// **'Description (optional)'**
  String get gitCommitDescriptionLabel;

  /// No description provided for @gitCommitDescriptionHint.
  ///
  /// In en, this message translates to:
  /// **'Add more detail about these changes…'**
  String get gitCommitDescriptionHint;

  /// No description provided for @gitCommitTitleRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a commit title'**
  String get gitCommitTitleRequired;

  /// No description provided for @gitCommitScopeAll.
  ///
  /// In en, this message translates to:
  /// **'Committing all changes'**
  String get gitCommitScopeAll;

  /// No description provided for @gitCommitScopeSelected.
  ///
  /// In en, this message translates to:
  /// **'Committing {count} selected file(s)'**
  String gitCommitScopeSelected(int count);

  /// No description provided for @gitCoAuthorAdd.
  ///
  /// In en, this message translates to:
  /// **'Add Co-author'**
  String get gitCoAuthorAdd;

  /// No description provided for @gitCoAuthorLabel.
  ///
  /// In en, this message translates to:
  /// **'Co-author'**
  String get gitCoAuthorLabel;

  /// No description provided for @gitCoAuthorHint.
  ///
  /// In en, this message translates to:
  /// **'Name <email>'**
  String get gitCoAuthorHint;

  /// No description provided for @gitCoAuthorInvalid.
  ///
  /// In en, this message translates to:
  /// **'Use the format: Name <email>'**
  String get gitCoAuthorInvalid;

  /// No description provided for @gitDiscard.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get gitDiscard;

  /// No description provided for @gitDiscardSelected.
  ///
  /// In en, this message translates to:
  /// **'Discard selected'**
  String get gitDiscardSelected;

  /// No description provided for @gitDiscardAll.
  ///
  /// In en, this message translates to:
  /// **'Discard all'**
  String get gitDiscardAll;

  /// No description provided for @gitDiscardConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get gitDiscardConfirmTitle;

  /// No description provided for @gitDiscardConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'{count} file(s) will be reverted to the last commit, and any new files will be deleted. This can\'t be undone.'**
  String gitDiscardConfirmBody(int count);

  /// No description provided for @gitDiscardSuccess.
  ///
  /// In en, this message translates to:
  /// **'Changes discarded'**
  String get gitDiscardSuccess;

  /// No description provided for @gitCreatePr.
  ///
  /// In en, this message translates to:
  /// **'Create PR'**
  String get gitCreatePr;

  /// No description provided for @gitPrDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Open pull request'**
  String get gitPrDialogTitle;

  /// No description provided for @gitPrTitleLabel.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get gitPrTitleLabel;

  /// No description provided for @gitPrBodyLabel.
  ///
  /// In en, this message translates to:
  /// **'Description (optional)'**
  String get gitPrBodyLabel;

  /// No description provided for @gitPrBaseLabel.
  ///
  /// In en, this message translates to:
  /// **'Target branch (base)'**
  String get gitPrBaseLabel;

  /// No description provided for @gitPrHeadLabel.
  ///
  /// In en, this message translates to:
  /// **'Source branch (head)'**
  String get gitPrHeadLabel;

  /// No description provided for @gitPrPushNote.
  ///
  /// In en, this message translates to:
  /// **'The source branch is pushed to the remote before the PR is opened.'**
  String get gitPrPushNote;

  /// No description provided for @gitPrTitleRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a PR title'**
  String get gitPrTitleRequired;

  /// No description provided for @gitPrCreate.
  ///
  /// In en, this message translates to:
  /// **'Create'**
  String get gitPrCreate;

  /// No description provided for @gitPrSuccess.
  ///
  /// In en, this message translates to:
  /// **'Pull request opened'**
  String get gitPrSuccess;

  /// No description provided for @gitPrViewAction.
  ///
  /// In en, this message translates to:
  /// **'View'**
  String get gitPrViewAction;

  /// No description provided for @gitCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get gitCancel;

  /// No description provided for @gitSelectFilesFirst.
  ///
  /// In en, this message translates to:
  /// **'Select at least one file'**
  String get gitSelectFilesFirst;

  /// No description provided for @gitNothingToCommit.
  ///
  /// In en, this message translates to:
  /// **'No changes to commit'**
  String get gitNothingToCommit;

  /// No description provided for @gitRefresh.
  ///
  /// In en, this message translates to:
  /// **'Refresh'**
  String get gitRefresh;

  /// No description provided for @gitUndoCommit.
  ///
  /// In en, this message translates to:
  /// **'Undo last commit'**
  String get gitUndoCommit;

  /// No description provided for @gitUndoCommitConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Undo last commit?'**
  String get gitUndoCommitConfirmTitle;

  /// No description provided for @gitUndoCommitConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'The last commit is undone but its changes are kept, so you can adjust and commit again before pushing.'**
  String get gitUndoCommitConfirmBody;

  /// No description provided for @gitUndoCommitSuccess.
  ///
  /// In en, this message translates to:
  /// **'Last commit undone'**
  String get gitUndoCommitSuccess;

  /// No description provided for @gitPushConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Push commits?'**
  String get gitPushConfirmTitle;

  /// No description provided for @gitPushConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'This publishes your commits to the remote and can\'t be undone.'**
  String get gitPushConfirmBody;

  /// No description provided for @gitPrConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Open pull request?'**
  String get gitPrConfirmTitle;

  /// No description provided for @gitPrConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'A pull request can\'t be deleted from the repository, but you can close it later from the GitHub app or website.'**
  String get gitPrConfirmBody;

  /// No description provided for @gitPrFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t open the pull request'**
  String get gitPrFailed;

  /// No description provided for @gitSwitchBranch.
  ///
  /// In en, this message translates to:
  /// **'Switch branch'**
  String get gitSwitchBranch;

  /// No description provided for @gitPull.
  ///
  /// In en, this message translates to:
  /// **'Pull'**
  String get gitPull;

  /// No description provided for @gitPullSuccess.
  ///
  /// In en, this message translates to:
  /// **'Pulled from the remote'**
  String get gitPullSuccess;

  /// No description provided for @gitNewBranch.
  ///
  /// In en, this message translates to:
  /// **'New branch'**
  String get gitNewBranch;

  /// No description provided for @gitNewBranchHint.
  ///
  /// In en, this message translates to:
  /// **'Branch name'**
  String get gitNewBranchHint;

  /// No description provided for @gitNewBranchSuccess.
  ///
  /// In en, this message translates to:
  /// **'Branch created and checked out'**
  String get gitNewBranchSuccess;

  /// No description provided for @gitNewWorktree.
  ///
  /// In en, this message translates to:
  /// **'New worktree'**
  String get gitNewWorktree;

  /// No description provided for @gitNewWorktreeSuccess.
  ///
  /// In en, this message translates to:
  /// **'Worktree created'**
  String get gitNewWorktreeSuccess;

  /// No description provided for @gitSwitchBranchTitle.
  ///
  /// In en, this message translates to:
  /// **'Switch branch'**
  String get gitSwitchBranchTitle;

  /// No description provided for @gitSwitchBranchCurrent.
  ///
  /// In en, this message translates to:
  /// **'On {branch}'**
  String gitSwitchBranchCurrent(String branch);

  /// No description provided for @gitSwitchCarryTitle.
  ///
  /// In en, this message translates to:
  /// **'Move your changes?'**
  String get gitSwitchCarryTitle;

  /// No description provided for @gitSwitchCarryBody.
  ///
  /// In en, this message translates to:
  /// **'You have uncommitted changes. Carry them to {target}, or leave them on {current}? Left changes are saved and restored when you switch back.'**
  String gitSwitchCarryBody(String target, String current);

  /// No description provided for @gitSwitchCarry.
  ///
  /// In en, this message translates to:
  /// **'Carry changes'**
  String get gitSwitchCarry;

  /// No description provided for @gitSwitchLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave on current'**
  String get gitSwitchLeave;

  /// No description provided for @gitSwitchSuccess.
  ///
  /// In en, this message translates to:
  /// **'Switched to {branch}'**
  String gitSwitchSuccess(String branch);

  /// No description provided for @gitHistoryTitle.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get gitHistoryTitle;

  /// No description provided for @gitHistoryButton.
  ///
  /// In en, this message translates to:
  /// **'View history'**
  String get gitHistoryButton;

  /// No description provided for @gitHistoryListView.
  ///
  /// In en, this message translates to:
  /// **'List'**
  String get gitHistoryListView;

  /// No description provided for @gitHistoryGraphView.
  ///
  /// In en, this message translates to:
  /// **'Graph'**
  String get gitHistoryGraphView;

  /// No description provided for @gitHistoryViewTooltip.
  ///
  /// In en, this message translates to:
  /// **'Toggle view'**
  String get gitHistoryViewTooltip;

  /// No description provided for @gitHistoryCompact.
  ///
  /// In en, this message translates to:
  /// **'Compact view'**
  String get gitHistoryCompact;

  /// No description provided for @gitHistoryComfortable.
  ///
  /// In en, this message translates to:
  /// **'Comfortable view'**
  String get gitHistoryComfortable;

  /// No description provided for @gitHistoryShowGraph.
  ///
  /// In en, this message translates to:
  /// **'Show graph lines'**
  String get gitHistoryShowGraph;

  /// No description provided for @gitHistoryHideGraph.
  ///
  /// In en, this message translates to:
  /// **'Hide graph lines'**
  String get gitHistoryHideGraph;

  /// No description provided for @gitHistoryBackToTop.
  ///
  /// In en, this message translates to:
  /// **'Back to top'**
  String get gitHistoryBackToTop;

  /// No description provided for @gitHistorySearch.
  ///
  /// In en, this message translates to:
  /// **'Search commits'**
  String get gitHistorySearch;

  /// No description provided for @gitHistorySearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search by message, SHA or author'**
  String get gitHistorySearchHint;

  /// No description provided for @gitHistorySearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No commits match'**
  String get gitHistorySearchEmpty;

  /// No description provided for @gitHistoryViewBranch.
  ///
  /// In en, this message translates to:
  /// **'View branch or ref'**
  String get gitHistoryViewBranch;

  /// No description provided for @gitHistoryPickBranchTitle.
  ///
  /// In en, this message translates to:
  /// **'View history of…'**
  String get gitHistoryPickBranchTitle;

  /// No description provided for @gitHistoryHeadOption.
  ///
  /// In en, this message translates to:
  /// **'Current branch (HEAD)'**
  String get gitHistoryHeadOption;

  /// No description provided for @gitHistoryLocalSection.
  ///
  /// In en, this message translates to:
  /// **'Local branches'**
  String get gitHistoryLocalSection;

  /// No description provided for @gitHistoryRemoteSection.
  ///
  /// In en, this message translates to:
  /// **'Remote branches'**
  String get gitHistoryRemoteSection;

  /// Header chip shown when the history is being viewed from a non-default ref (a branch/tag), not the current HEAD.
  ///
  /// In en, this message translates to:
  /// **'Viewing {ref}'**
  String gitHistoryViewingRef(String ref);

  /// No description provided for @gitHistoryDiffSection.
  ///
  /// In en, this message translates to:
  /// **'Diff'**
  String get gitHistoryDiffSection;

  /// No description provided for @gitHistoryDiffTruncated.
  ///
  /// In en, this message translates to:
  /// **'Diff truncated — too large to show in full.'**
  String get gitHistoryDiffTruncated;

  /// No description provided for @gitHistoryNoFileChanges.
  ///
  /// In en, this message translates to:
  /// **'No file changes in this commit.'**
  String get gitHistoryNoFileChanges;

  /// No description provided for @gitHistoryNoTextDiff.
  ///
  /// In en, this message translates to:
  /// **'No textual changes.'**
  String get gitHistoryNoTextDiff;

  /// No description provided for @gitHistoryBinaryDiff.
  ///
  /// In en, this message translates to:
  /// **'Binary file — no text diff.'**
  String get gitHistoryBinaryDiff;

  /// Secondary label on a renamed file in the commit detail, showing the previous path.
  ///
  /// In en, this message translates to:
  /// **'from {oldPath}'**
  String gitHistoryRenamedFrom(String oldPath);

  /// No description provided for @gitHistoryDetailLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load this commit'**
  String get gitHistoryDetailLoadFailed;

  /// No description provided for @gitHistoryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No commits yet'**
  String get gitHistoryEmpty;

  /// No description provided for @gitHistoryEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Once you commit changes they\'ll show up here.'**
  String get gitHistoryEmptyBody;

  /// No description provided for @gitHistoryLoadMore.
  ///
  /// In en, this message translates to:
  /// **'Load older commits'**
  String get gitHistoryLoadMore;

  /// No description provided for @gitHistoryLoadingMore.
  ///
  /// In en, this message translates to:
  /// **'Loading…'**
  String get gitHistoryLoadingMore;

  /// No description provided for @gitHistoryErrorTitle.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load commit history'**
  String get gitHistoryErrorTitle;

  /// No description provided for @gitHistoryRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get gitHistoryRetry;

  /// No description provided for @gitHistoryMergeBadge.
  ///
  /// In en, this message translates to:
  /// **'Merge'**
  String get gitHistoryMergeBadge;

  /// No description provided for @gitHistoryCommitBy.
  ///
  /// In en, this message translates to:
  /// **'by {name}'**
  String gitHistoryCommitBy(String name);

  /// No description provided for @gitHistoryParentsLabel.
  ///
  /// In en, this message translates to:
  /// **'Parents'**
  String get gitHistoryParentsLabel;

  /// No description provided for @gitHistoryDetailsTitle.
  ///
  /// In en, this message translates to:
  /// **'Commit details'**
  String get gitHistoryDetailsTitle;

  /// No description provided for @gitHistoryDetailsMessage.
  ///
  /// In en, this message translates to:
  /// **'Full message'**
  String get gitHistoryDetailsMessage;

  /// No description provided for @gitHistoryDetailsAuthor.
  ///
  /// In en, this message translates to:
  /// **'Author'**
  String get gitHistoryDetailsAuthor;

  /// No description provided for @gitHistoryDetailsCommitter.
  ///
  /// In en, this message translates to:
  /// **'Committer'**
  String get gitHistoryDetailsCommitter;

  /// No description provided for @gitHistoryDetailsDate.
  ///
  /// In en, this message translates to:
  /// **'Date'**
  String get gitHistoryDetailsDate;

  /// No description provided for @gitHistoryDetailsStats.
  ///
  /// In en, this message translates to:
  /// **'Changes'**
  String get gitHistoryDetailsStats;

  /// No description provided for @gitHistoryDetailsFiles.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 file changed} other{{count} files changed}}'**
  String gitHistoryDetailsFiles(int count);

  /// No description provided for @gitHistoryDetailsParents.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 parent} other{{count} parents}}'**
  String gitHistoryDetailsParents(int count);

  /// No description provided for @gitHistoryCopySha.
  ///
  /// In en, this message translates to:
  /// **'Copy SHA'**
  String get gitHistoryCopySha;

  /// No description provided for @gitHistoryCopiedSha.
  ///
  /// In en, this message translates to:
  /// **'SHA copied'**
  String get gitHistoryCopiedSha;

  /// No description provided for @gitHistoryCopyMessage.
  ///
  /// In en, this message translates to:
  /// **'Copy message'**
  String get gitHistoryCopyMessage;

  /// No description provided for @gitHistoryCopiedMessage.
  ///
  /// In en, this message translates to:
  /// **'Message copied'**
  String get gitHistoryCopiedMessage;

  /// No description provided for @gitHistoryFilesTouched.
  ///
  /// In en, this message translates to:
  /// **'{additions} additions, {deletions} deletions, {files} files'**
  String gitHistoryFilesTouched(int additions, int deletions, int files);

  /// Name of the Android notification channel for agent activity.
  ///
  /// In en, this message translates to:
  /// **'Agent activity'**
  String get pushChannelName;

  /// Description of the Android notification channel.
  ///
  /// In en, this message translates to:
  /// **'Replies, errors and requests for you from your coding agents.'**
  String get pushChannelDescription;

  /// Notification title used when the thread name is unknown.
  ///
  /// In en, this message translates to:
  /// **'Uxnan'**
  String get pushFallbackTitle;

  /// Body of the turn-completed notification (titled with the thread name).
  ///
  /// In en, this message translates to:
  /// **'{agent} replied'**
  String pushTurnCompletedBody(String agent);

  /// Body of the turn-error notification.
  ///
  /// In en, this message translates to:
  /// **'{agent} reported an error'**
  String pushTurnErrorBody(String agent);

  /// Body of the notification raised when an agent asks for an approval and waits (titled with the thread name).
  ///
  /// In en, this message translates to:
  /// **'{agent} needs your approval'**
  String pushApprovalNeededBody(String agent);

  /// Body of the notification raised when an agent asks the user a question and waits.
  ///
  /// In en, this message translates to:
  /// **'{agent} has a question for you'**
  String pushQuestionBody(String agent);

  /// Title of the app settings screen (and its app-bar action tooltip).
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get settingsTitle;

  /// Section header for the notification preferences.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get settingsNotificationsSection;

  /// Helper text under the notification preference toggles.
  ///
  /// In en, this message translates to:
  /// **'Choose which agent events notify you. These apply to background push and on-device notifications.'**
  String get settingsNotificationsHint;

  /// Hint shown in notification settings when the connected bridge cannot send background push because no push gateway is configured.
  ///
  /// In en, this message translates to:
  /// **'The connected PC has no push gateway set up, so these notifications arrive only while Uxnan is open.'**
  String get settingsNotificationsBackgroundOffNoGateway;

  /// Hint shown in notification settings when the connected bridge has background push switched off.
  ///
  /// In en, this message translates to:
  /// **'Background notifications are turned off on the connected PC, so these arrive only while Uxnan is open.'**
  String get settingsNotificationsBackgroundOffDisabled;

  /// Title of the turn-completed notification toggle.
  ///
  /// In en, this message translates to:
  /// **'Replies'**
  String get settingsTurnCompletedTitle;

  /// Subtitle of the turn-completed notification toggle.
  ///
  /// In en, this message translates to:
  /// **'Notify me when an agent finishes responding.'**
  String get settingsTurnCompletedSubtitle;

  /// Title of the turn-error notification toggle.
  ///
  /// In en, this message translates to:
  /// **'Errors'**
  String get settingsTurnErrorTitle;

  /// Subtitle of the turn-error notification toggle.
  ///
  /// In en, this message translates to:
  /// **'Notify me when an agent run fails.'**
  String get settingsTurnErrorSubtitle;

  /// Title of the toggle for notifications when an agent asks for an approval or a question.
  ///
  /// In en, this message translates to:
  /// **'Needs you'**
  String get settingsNeedsInputTitle;

  /// Subtitle of the needs-you notification toggle.
  ///
  /// In en, this message translates to:
  /// **'Notify me when an agent asks for approval or asks me a question.'**
  String get settingsNeedsInputSubtitle;

  /// Section header for conversation-view preferences.
  ///
  /// In en, this message translates to:
  /// **'Conversation'**
  String get settingsConversationSection;

  /// Title of the toggle that shows the agent's reasoning section.
  ///
  /// In en, this message translates to:
  /// **'Show agent thinking'**
  String get settingsShowThinkingTitle;

  /// Subtitle of the show-thinking toggle.
  ///
  /// In en, this message translates to:
  /// **'Display the agent\'s reasoning in a collapsible section.'**
  String get settingsShowThinkingSubtitle;

  /// Title of the toggle that jumps the conversation to the bottom when you send a message.
  ///
  /// In en, this message translates to:
  /// **'Scroll to latest on send'**
  String get settingsScrollOnSendTitle;

  /// Subtitle of the scroll-on-send toggle.
  ///
  /// In en, this message translates to:
  /// **'Jump to your message when you send, even if you\'ve scrolled up.'**
  String get settingsScrollOnSendSubtitle;

  /// Title of the setting choosing what the above-composer context indicator shows.
  ///
  /// In en, this message translates to:
  /// **'Context indicator'**
  String get settingsContextIndicatorTitle;

  /// Subtitle of the context-indicator setting.
  ///
  /// In en, this message translates to:
  /// **'Show the context-window percentage, the token count, or both.'**
  String get settingsContextIndicatorSubtitle;

  /// Context-indicator option: show the context-window usage percentage.
  ///
  /// In en, this message translates to:
  /// **'Percentage'**
  String get settingsContextIndicatorPercentage;

  /// Context-indicator option: show the raw token count.
  ///
  /// In en, this message translates to:
  /// **'Tokens'**
  String get settingsContextIndicatorTokens;

  /// Context-indicator option: show both the token count and the percentage.
  ///
  /// In en, this message translates to:
  /// **'Both'**
  String get settingsContextIndicatorBoth;

  /// No description provided for @settingsGitSection.
  ///
  /// In en, this message translates to:
  /// **'Source control'**
  String get settingsGitSection;

  /// No description provided for @settingsConfirmPushTitle.
  ///
  /// In en, this message translates to:
  /// **'Confirm before push'**
  String get settingsConfirmPushTitle;

  /// No description provided for @settingsConfirmPushSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Ask before pushing — a push can\'t be undone.'**
  String get settingsConfirmPushSubtitle;

  /// No description provided for @settingsConfirmPrTitle.
  ///
  /// In en, this message translates to:
  /// **'Confirm before pull request'**
  String get settingsConfirmPrTitle;

  /// No description provided for @settingsConfirmPrSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Ask before opening a pull request.'**
  String get settingsConfirmPrSubtitle;

  /// Header for the settings section that controls the AI model picker.
  ///
  /// In en, this message translates to:
  /// **'Models'**
  String get settingsModelsSection;

  /// Title of the toggle controlling the autonomous-mode banner shown in conversations.
  ///
  /// In en, this message translates to:
  /// **'Autonomous-mode banner'**
  String get settingsAutonomousBannerTitle;

  /// Subtitle of the autonomous-mode banner toggle.
  ///
  /// In en, this message translates to:
  /// **'Show it each time you open a conversation with an autonomous agent.'**
  String get settingsAutonomousBannerSubtitle;

  /// Explanatory note under the autonomous-mode banner toggle.
  ///
  /// In en, this message translates to:
  /// **'When on, a close button dismisses the banner just for the current visit and it reappears next time you open the conversation. Turn it off to hide the banner permanently.'**
  String get settingsAutonomousBannerHint;

  /// No description provided for @settingsAppearanceSection.
  ///
  /// In en, this message translates to:
  /// **'Appearance'**
  String get settingsAppearanceSection;

  /// No description provided for @settingsPersonalizationTitle.
  ///
  /// In en, this message translates to:
  /// **'Personalization'**
  String get settingsPersonalizationTitle;

  /// No description provided for @settingsPersonalizationSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Theme, custom themes and language'**
  String get settingsPersonalizationSubtitle;

  /// No description provided for @personalizationTitle.
  ///
  /// In en, this message translates to:
  /// **'Personalization'**
  String get personalizationTitle;

  /// No description provided for @personalizationThemeSection.
  ///
  /// In en, this message translates to:
  /// **'Theme'**
  String get personalizationThemeSection;

  /// No description provided for @themeSystem.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get themeSystem;

  /// No description provided for @themeLight.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get themeLight;

  /// No description provided for @themeDark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get themeDark;

  /// Label for the 'custom theme' option in the theme-mode selector. Selecting this disables the system/light/dark controls and lets the user author or pick a custom theme.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get themeCustom;

  /// No description provided for @personalizationCustomThemeSection.
  ///
  /// In en, this message translates to:
  /// **'Custom theme'**
  String get personalizationCustomThemeSection;

  /// No description provided for @personalizationCustomThemeDescription.
  ///
  /// In en, this message translates to:
  /// **'Design every Material 3 color role, export to JSON, or import a theme someone shared with you.'**
  String get personalizationCustomThemeDescription;

  /// No description provided for @personalizationCustomThemeAuthor.
  ///
  /// In en, this message translates to:
  /// **'New theme'**
  String get personalizationCustomThemeAuthor;

  /// No description provided for @personalizationCustomThemeAuthorSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Start from a seed color and fine-tune every role'**
  String get personalizationCustomThemeAuthorSubtitle;

  /// No description provided for @personalizationCustomThemeEdit.
  ///
  /// In en, this message translates to:
  /// **'Edit current theme'**
  String get personalizationCustomThemeEdit;

  /// No description provided for @personalizationCustomThemeEditSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Tweak the light and dark color roles'**
  String get personalizationCustomThemeEditSubtitle;

  /// No description provided for @personalizationCustomThemeReset.
  ///
  /// In en, this message translates to:
  /// **'Use the default theme'**
  String get personalizationCustomThemeReset;

  /// No description provided for @personalizationCustomThemeResetSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Discard the custom theme and return to the brand baseline'**
  String get personalizationCustomThemeResetSubtitle;

  /// No description provided for @customThemeEditorTitle.
  ///
  /// In en, this message translates to:
  /// **'Custom theme'**
  String get customThemeEditorTitle;

  /// No description provided for @customThemeEditorLight.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get customThemeEditorLight;

  /// No description provided for @customThemeEditorDark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get customThemeEditorDark;

  /// No description provided for @customThemeEditorName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get customThemeEditorName;

  /// No description provided for @customThemeEditorDescription.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get customThemeEditorDescription;

  /// No description provided for @customThemeEditorNameHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. Midnight Purple'**
  String get customThemeEditorNameHint;

  /// No description provided for @customThemeEditorDescriptionHint.
  ///
  /// In en, this message translates to:
  /// **'Optional'**
  String get customThemeEditorDescriptionHint;

  /// No description provided for @customThemeEditorDeriveFromSeed.
  ///
  /// In en, this message translates to:
  /// **'Derive from seed'**
  String get customThemeEditorDeriveFromSeed;

  /// No description provided for @customThemeEditorSeedHint.
  ///
  /// In en, this message translates to:
  /// **'Seed color'**
  String get customThemeEditorSeedHint;

  /// No description provided for @customThemeEditorRole.
  ///
  /// In en, this message translates to:
  /// **'Role'**
  String get customThemeEditorRole;

  /// No description provided for @customThemeEditorResetRole.
  ///
  /// In en, this message translates to:
  /// **'Reset role'**
  String get customThemeEditorResetRole;

  /// No description provided for @customThemeEditorResetBrightness.
  ///
  /// In en, this message translates to:
  /// **'Reset brightness'**
  String get customThemeEditorResetBrightness;

  /// No description provided for @customThemeEditorExport.
  ///
  /// In en, this message translates to:
  /// **'Export'**
  String get customThemeEditorExport;

  /// No description provided for @customThemeEditorImport.
  ///
  /// In en, this message translates to:
  /// **'Import'**
  String get customThemeEditorImport;

  /// No description provided for @customThemeEditorSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get customThemeEditorSave;

  /// No description provided for @customThemeEditorExportDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Theme JSON'**
  String get customThemeEditorExportDialogTitle;

  /// No description provided for @customThemeEditorExportDialogBody.
  ///
  /// In en, this message translates to:
  /// **'Share the JSON below — paste it into any device signed in to your account to recreate the theme.'**
  String get customThemeEditorExportDialogBody;

  /// No description provided for @customThemeEditorImportDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Import theme'**
  String get customThemeEditorImportDialogTitle;

  /// No description provided for @customThemeEditorImportDialogBody.
  ///
  /// In en, this message translates to:
  /// **'Paste a theme JSON exported from another device.'**
  String get customThemeEditorImportDialogBody;

  /// No description provided for @customThemeEditorImportFieldHint.
  ///
  /// In en, this message translates to:
  /// **'Paste theme JSON here'**
  String get customThemeEditorImportFieldHint;

  /// No description provided for @customThemeEditorCopied.
  ///
  /// In en, this message translates to:
  /// **'Theme JSON copied to clipboard'**
  String get customThemeEditorCopied;

  /// No description provided for @customThemeEditorImported.
  ///
  /// In en, this message translates to:
  /// **'Theme imported'**
  String get customThemeEditorImported;

  /// No description provided for @customThemeEditorImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not import theme — check the JSON.'**
  String get customThemeEditorImportFailed;

  /// No description provided for @customThemeEditorResetConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Reset theme?'**
  String get customThemeEditorResetConfirmTitle;

  /// No description provided for @customThemeEditorResetConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'The current custom theme will be discarded and the app will return to the brand baseline.'**
  String get customThemeEditorResetConfirmBody;

  /// No description provided for @customThemeEditorResetConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Reset'**
  String get customThemeEditorResetConfirmAction;

  /// No description provided for @customThemeEditorDeriveSeedTitle.
  ///
  /// In en, this message translates to:
  /// **'Derive from seed'**
  String get customThemeEditorDeriveSeedTitle;

  /// No description provided for @customThemeEditorDeriveSeedBody.
  ///
  /// In en, this message translates to:
  /// **'Pick a single seed color; every role for the selected brightness will be regenerated from it via Material 3.'**
  String get customThemeEditorDeriveSeedBody;

  /// No description provided for @customThemeEditorPickColorTitle.
  ///
  /// In en, this message translates to:
  /// **'Pick color'**
  String get customThemeEditorPickColorTitle;

  /// No description provided for @customThemeEditorResetRoleConfirm.
  ///
  /// In en, this message translates to:
  /// **'Reset this role to its derived value?'**
  String get customThemeEditorResetRoleConfirm;

  /// No description provided for @customThemeEditorDefaultName.
  ///
  /// In en, this message translates to:
  /// **'Custom theme'**
  String get customThemeEditorDefaultName;

  /// No description provided for @customThemeEditorSaved.
  ///
  /// In en, this message translates to:
  /// **'Theme JSON saved'**
  String get customThemeEditorSaved;

  /// No description provided for @customThemeEditorSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save the theme JSON'**
  String get customThemeEditorSaveFailed;

  /// No description provided for @customThemeEditorShareFile.
  ///
  /// In en, this message translates to:
  /// **'Share file'**
  String get customThemeEditorShareFile;

  /// No description provided for @personalizationLanguageSection.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get personalizationLanguageSection;

  /// Label for the master switch on the Personalization screen. When on, the active custom theme replaces System/Light/Dark; when off, the segmented mode picker drives the app theme.
  ///
  /// In en, this message translates to:
  /// **'Use a custom theme'**
  String get personalizationUseCustomThemeLabel;

  /// No description provided for @personalizationUseCustomThemeSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Replace System/Light/Dark with one of your saved themes.'**
  String get personalizationUseCustomThemeSubtitle;

  /// Section title for the collapsible list of saved custom themes on the Personalization screen.
  ///
  /// In en, this message translates to:
  /// **'Custom themes'**
  String get personalizationCustomThemesHeader;

  /// Badge shown next to a custom theme that is currently applied to the app.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get personalizationCustomThemeActiveBadge;

  /// Badge shown next to one of the shipped example themes that cannot be deleted from the library.
  ///
  /// In en, this message translates to:
  /// **'Built-in'**
  String get personalizationCustomThemeBuiltInBadge;

  /// No description provided for @personalizationCustomThemeExport.
  ///
  /// In en, this message translates to:
  /// **'Export JSON'**
  String get personalizationCustomThemeExport;

  /// No description provided for @personalizationCustomThemeExportCopy.
  ///
  /// In en, this message translates to:
  /// **'Copy to clipboard'**
  String get personalizationCustomThemeExportCopy;

  /// No description provided for @personalizationCustomThemeExportFile.
  ///
  /// In en, this message translates to:
  /// **'Save to file'**
  String get personalizationCustomThemeExportFile;

  /// No description provided for @personalizationCustomThemeNewDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'New custom theme'**
  String get personalizationCustomThemeNewDialogTitle;

  /// No description provided for @personalizationCustomThemeNewDialogBody.
  ///
  /// In en, this message translates to:
  /// **'Pick a seed color and the brightness the new theme should target.'**
  String get personalizationCustomThemeNewDialogBody;

  /// No description provided for @personalizationCustomThemeDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get personalizationCustomThemeDelete;

  /// No description provided for @personalizationCustomThemeDeleteConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete theme?'**
  String get personalizationCustomThemeDeleteConfirmTitle;

  /// No description provided for @personalizationCustomThemeDeleteConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'This removes the theme from your library. This can\'t be undone.'**
  String get personalizationCustomThemeDeleteConfirmBody;

  /// No description provided for @personalizationCustomThemeDeleteConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get personalizationCustomThemeDeleteConfirmAction;

  /// No description provided for @personalizationCustomThemeDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Built-in themes can\'t be deleted'**
  String get personalizationCustomThemeDeleteFailed;

  /// No description provided for @personalizationCustomThemesImportAction.
  ///
  /// In en, this message translates to:
  /// **'Import theme'**
  String get personalizationCustomThemesImportAction;

  /// No description provided for @personalizationCustomThemesImportActionSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Paste a single theme or a list of themes as JSON'**
  String get personalizationCustomThemesImportActionSubtitle;

  /// No description provided for @personalizationCustomThemesExportAllAction.
  ///
  /// In en, this message translates to:
  /// **'Export all themes'**
  String get personalizationCustomThemesExportAllAction;

  /// No description provided for @personalizationCustomThemesExportAllActionSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Copy the whole library as a single JSON document'**
  String get personalizationCustomThemesExportAllActionSubtitle;

  /// No description provided for @personalizationCustomThemesResetAction.
  ///
  /// In en, this message translates to:
  /// **'Reset library'**
  String get personalizationCustomThemesResetAction;

  /// No description provided for @personalizationCustomThemesResetActionSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Restore the built-in examples and discard authored themes'**
  String get personalizationCustomThemesResetActionSubtitle;

  /// No description provided for @personalizationCustomThemesImportDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Import theme'**
  String get personalizationCustomThemesImportDialogTitle;

  /// No description provided for @personalizationCustomThemesImportDialogBody.
  ///
  /// In en, this message translates to:
  /// **'Paste a theme JSON exported from another device. You can paste a single theme or a JSON array of themes to import them all at once.'**
  String get personalizationCustomThemesImportDialogBody;

  /// No description provided for @personalizationCustomThemesImportFieldHint.
  ///
  /// In en, this message translates to:
  /// **'Paste theme JSON here'**
  String get personalizationCustomThemesImportFieldHint;

  /// Button that imports theme JSON by picking a .json file from the device.
  ///
  /// In en, this message translates to:
  /// **'From file'**
  String get themeImportFromFile;

  /// Button that imports theme JSON by fetching it from an http(s) URL.
  ///
  /// In en, this message translates to:
  /// **'From URL'**
  String get themeImportFromUrl;

  /// Title of the dialog that asks for a URL to fetch a theme JSON from.
  ///
  /// In en, this message translates to:
  /// **'Import from URL'**
  String get themeImportUrlTitle;

  /// Hint text for the theme-import URL field.
  ///
  /// In en, this message translates to:
  /// **'https://…/theme.json'**
  String get themeImportUrlHint;

  /// Confirm button that fetches the theme JSON from the entered URL.
  ///
  /// In en, this message translates to:
  /// **'Fetch'**
  String get themeImportUrlFetch;

  /// Error shown when the theme-import URL is malformed.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid http(s):// URL.'**
  String get themeImportUrlInvalid;

  /// Error shown when fetching a theme JSON from the URL fails.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t fetch a theme from that URL.'**
  String get themeImportUrlError;

  /// Error shown when the picked theme .json file can't be read.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t read that file.'**
  String get themeImportFileError;

  /// Snackbar text shown after a successful import. The number of themes imported is appended in the message.
  ///
  /// In en, this message translates to:
  /// **'Theme imported'**
  String get personalizationCustomThemesImportSuccess;

  /// No description provided for @personalizationCustomThemesImportPartial.
  ///
  /// In en, this message translates to:
  /// **'Some themes couldn\'t be imported'**
  String get personalizationCustomThemesImportPartial;

  /// No description provided for @personalizationCustomThemesImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not import — check the JSON'**
  String get personalizationCustomThemesImportFailed;

  /// No description provided for @personalizationCustomThemesCopied.
  ///
  /// In en, this message translates to:
  /// **'Theme JSON copied to clipboard'**
  String get personalizationCustomThemesCopied;

  /// No description provided for @personalizationCustomThemesCopiedAll.
  ///
  /// In en, this message translates to:
  /// **'Library JSON copied to clipboard'**
  String get personalizationCustomThemesCopiedAll;

  /// No description provided for @personalizationCustomThemesSaved.
  ///
  /// In en, this message translates to:
  /// **'Library JSON saved'**
  String get personalizationCustomThemesSaved;

  /// No description provided for @personalizationCustomThemesSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save the library JSON'**
  String get personalizationCustomThemesSaveFailed;

  /// No description provided for @themeManagerTitle.
  ///
  /// In en, this message translates to:
  /// **'Themes'**
  String get themeManagerTitle;

  /// No description provided for @themeManagerEmptyTitle.
  ///
  /// In en, this message translates to:
  /// **'No themes yet'**
  String get themeManagerEmptyTitle;

  /// No description provided for @themeManagerEmptyBody.
  ///
  /// In en, this message translates to:
  /// **'Create one from a seed color or import a theme JSON.'**
  String get themeManagerEmptyBody;

  /// No description provided for @themeBrightnessDual.
  ///
  /// In en, this message translates to:
  /// **'Light & dark'**
  String get themeBrightnessDual;

  /// No description provided for @themeBrightnessLightOnly.
  ///
  /// In en, this message translates to:
  /// **'Light only'**
  String get themeBrightnessLightOnly;

  /// No description provided for @themeBrightnessDarkOnly.
  ///
  /// In en, this message translates to:
  /// **'Dark only'**
  String get themeBrightnessDarkOnly;

  /// No description provided for @themeManagerSelectedCount.
  ///
  /// In en, this message translates to:
  /// **'{count} selected'**
  String themeManagerSelectedCount(int count);

  /// No description provided for @themeManagerSelectAll.
  ///
  /// In en, this message translates to:
  /// **'Select all'**
  String get themeManagerSelectAll;

  /// No description provided for @themeManagerExitSelection.
  ///
  /// In en, this message translates to:
  /// **'Cancel selection'**
  String get themeManagerExitSelection;

  /// No description provided for @themeManagerDeleteSelectedTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete selected themes?'**
  String get themeManagerDeleteSelectedTitle;

  /// No description provided for @themeManagerDeleteSelectedBody.
  ///
  /// In en, this message translates to:
  /// **'This removes {count} theme(s) from your library. Built-in themes are kept and can\'t be deleted. This can\'t be undone.'**
  String themeManagerDeleteSelectedBody(int count);

  /// No description provided for @themeManagerBuiltInsSkipped.
  ///
  /// In en, this message translates to:
  /// **'Built-in themes can\'t be deleted and were kept.'**
  String get themeManagerBuiltInsSkipped;

  /// No description provided for @themeNewSheetBody.
  ///
  /// In en, this message translates to:
  /// **'Pick a seed color. We\'ll generate a full Material 3 light and dark theme you can fine-tune.'**
  String get themeNewSheetBody;

  /// No description provided for @themeNewSheetCreate.
  ///
  /// In en, this message translates to:
  /// **'Create & edit'**
  String get themeNewSheetCreate;

  /// No description provided for @customThemeEditorAddDarkSide.
  ///
  /// In en, this message translates to:
  /// **'Add a dark side'**
  String get customThemeEditorAddDarkSide;

  /// No description provided for @customThemeEditorAddLightSide.
  ///
  /// In en, this message translates to:
  /// **'Add a light side'**
  String get customThemeEditorAddLightSide;

  /// No description provided for @customThemeEditorSingleNote.
  ///
  /// In en, this message translates to:
  /// **'Only the {brightness} side is defined; the other is generated automatically.'**
  String customThemeEditorSingleNote(String brightness);

  /// No description provided for @personalizationManageThemesSubtitle.
  ///
  /// In en, this message translates to:
  /// **'{count} saved'**
  String personalizationManageThemesSubtitle(int count);

  /// No description provided for @languageSystemDefault.
  ///
  /// In en, this message translates to:
  /// **'System default'**
  String get languageSystemDefault;

  /// Short release-stage label (e.g. ALPHA / BETA / STABLE) shown in the devices-screen footer to communicate the maturity of the build.
  ///
  /// In en, this message translates to:
  /// **'ALPHA'**
  String get appVersionStage;

  /// No description provided for @actionEnterCode.
  ///
  /// In en, this message translates to:
  /// **'Enter a code instead'**
  String get actionEnterCode;

  /// No description provided for @manualCodeTitle.
  ///
  /// In en, this message translates to:
  /// **'Pair with a code'**
  String get manualCodeTitle;

  /// No description provided for @manualCodeIntro.
  ///
  /// In en, this message translates to:
  /// **'On your PC, the bridge shows a host and a short pairing code. Enter them here to pair without scanning a QR.'**
  String get manualCodeIntro;

  /// No description provided for @manualCodeHostLabel.
  ///
  /// In en, this message translates to:
  /// **'Bridge host'**
  String get manualCodeHostLabel;

  /// No description provided for @manualCodeHostHint.
  ///
  /// In en, this message translates to:
  /// **'192.168.1.100:19850'**
  String get manualCodeHostHint;

  /// No description provided for @manualCodeCodeLabel.
  ///
  /// In en, this message translates to:
  /// **'Pairing code'**
  String get manualCodeCodeLabel;

  /// No description provided for @manualCodeCodeHint.
  ///
  /// In en, this message translates to:
  /// **'e.g. 7Q4K2F9P'**
  String get manualCodeCodeHint;

  /// No description provided for @manualCodeConnect.
  ///
  /// In en, this message translates to:
  /// **'Pair'**
  String get manualCodeConnect;

  /// No description provided for @manualCodeConnecting.
  ///
  /// In en, this message translates to:
  /// **'Resolving code…'**
  String get manualCodeConnecting;

  /// No description provided for @manualCodeFormTitle.
  ///
  /// In en, this message translates to:
  /// **'Bridge details'**
  String get manualCodeFormTitle;

  /// No description provided for @manualCodeBrowse.
  ///
  /// In en, this message translates to:
  /// **'Browse nearby bridges'**
  String get manualCodeBrowse;

  /// No description provided for @manualCodeBrowseHint.
  ///
  /// In en, this message translates to:
  /// **'Find a bridge on your Wi-Fi automatically'**
  String get manualCodeBrowseHint;

  /// No description provided for @bridgeDiscoveryTitle.
  ///
  /// In en, this message translates to:
  /// **'Nearby bridges'**
  String get bridgeDiscoveryTitle;

  /// No description provided for @bridgeDiscoverySearching.
  ///
  /// In en, this message translates to:
  /// **'Searching your network…'**
  String get bridgeDiscoverySearching;

  /// No description provided for @bridgeDiscoveryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No bridges found yet. Make sure the bridge is running on the same Wi-Fi, or type the host below.'**
  String get bridgeDiscoveryEmpty;

  /// No description provided for @manualCodeErrorInvalidInput.
  ///
  /// In en, this message translates to:
  /// **'Enter the bridge host and the pairing code.'**
  String get manualCodeErrorInvalidInput;

  /// No description provided for @manualCodeErrorNetwork.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t reach the bridge at any of the tried addresses. If the PC is on Tailscale, enter its 100.x address; if you\'re on the same Wi-Fi, use its local network IP. Once paired, the connection can also fall back to the relay.'**
  String get manualCodeErrorNetwork;

  /// No description provided for @manualCodeErrorInvalidCode.
  ///
  /// In en, this message translates to:
  /// **'That code is wrong or has expired. Generate a new one on your PC.'**
  String get manualCodeErrorInvalidCode;

  /// No description provided for @manualCodeErrorRateLimited.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Wait a moment and try again.'**
  String get manualCodeErrorRateLimited;

  /// No description provided for @manualCodeErrorServer.
  ///
  /// In en, this message translates to:
  /// **'The bridge couldn\'t complete pairing. Try again.'**
  String get manualCodeErrorServer;

  /// No description provided for @manualCodeErrorPayload.
  ///
  /// In en, this message translates to:
  /// **'The bridge sent an invalid pairing response.'**
  String get manualCodeErrorPayload;

  /// No description provided for @gitRevertLast.
  ///
  /// In en, this message translates to:
  /// **'Revert last commit'**
  String get gitRevertLast;

  /// No description provided for @gitRevertConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Revert the last commit?'**
  String get gitRevertConfirmTitle;

  /// No description provided for @gitRevertConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Creates a new commit that undoes the last one. History is kept (unlike Undo commit). You can push it like any commit.'**
  String get gitRevertConfirmBody;

  /// No description provided for @gitRevertSuccess.
  ///
  /// In en, this message translates to:
  /// **'Last commit reverted'**
  String get gitRevertSuccess;

  /// No description provided for @gitRemoveWorktree.
  ///
  /// In en, this message translates to:
  /// **'Remove worktree'**
  String get gitRemoveWorktree;

  /// No description provided for @gitRemoveWorktreeConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove this worktree?'**
  String get gitRemoveWorktreeConfirmTitle;

  /// No description provided for @gitRemoveWorktreeConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Deletes the worktree folder backing this conversation (the branch is kept). The conversation\'s workspace will no longer exist.'**
  String get gitRemoveWorktreeConfirmBody;

  /// No description provided for @gitRemoveWorktreeForceTitle.
  ///
  /// In en, this message translates to:
  /// **'Worktree has changes'**
  String get gitRemoveWorktreeForceTitle;

  /// No description provided for @gitRemoveWorktreeForceBody.
  ///
  /// In en, this message translates to:
  /// **'The worktree has uncommitted or untracked changes. Force-remove and lose them?'**
  String get gitRemoveWorktreeForceBody;

  /// No description provided for @gitForceRemove.
  ///
  /// In en, this message translates to:
  /// **'Force remove'**
  String get gitForceRemove;

  /// No description provided for @gitDeleteBranch.
  ///
  /// In en, this message translates to:
  /// **'Delete branch'**
  String get gitDeleteBranch;

  /// No description provided for @gitDeleteBranchConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete branch?'**
  String get gitDeleteBranchConfirmTitle;

  /// No description provided for @gitDeleteBranchConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'Delete the local branch \"{branch}\"?'**
  String gitDeleteBranchConfirmBody(String branch);

  /// No description provided for @gitDeleteBranchForceTitle.
  ///
  /// In en, this message translates to:
  /// **'Branch not merged'**
  String get gitDeleteBranchForceTitle;

  /// No description provided for @gitDeleteBranchForceBody.
  ///
  /// In en, this message translates to:
  /// **'\"{branch}\" isn\'t fully merged. Force-delete and lose its unmerged commits?'**
  String gitDeleteBranchForceBody(String branch);

  /// No description provided for @gitForceDelete.
  ///
  /// In en, this message translates to:
  /// **'Force delete'**
  String get gitForceDelete;

  /// No description provided for @conversationCwdMissing.
  ///
  /// In en, this message translates to:
  /// **'This conversation\'s folder no longer exists. Reconnect or remove it.'**
  String get conversationCwdMissing;

  /// No description provided for @conversationAutonomousMode.
  ///
  /// In en, this message translates to:
  /// **'This agent runs in autonomous mode — it acts and edits without asking for approval first.'**
  String get conversationAutonomousMode;

  /// Tooltip for the close button on the autonomous-mode banner; hides it for the current visit.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get conversationAutonomousModeDismiss;

  /// Title of the workspace file browser and its top-bar tooltip.
  ///
  /// In en, this message translates to:
  /// **'Files'**
  String get fileBrowserTitle;

  /// No description provided for @fileBrowserSearch.
  ///
  /// In en, this message translates to:
  /// **'Search files'**
  String get fileBrowserSearch;

  /// No description provided for @fileBrowserSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search files in this project'**
  String get fileBrowserSearchHint;

  /// No description provided for @fileBrowserSearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No matching files'**
  String get fileBrowserSearchEmpty;

  /// No description provided for @fileBrowserSearchFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t search files'**
  String get fileBrowserSearchFailed;

  /// Settings-menu toggle that controls whether file extensions are visible in the file browser list.
  ///
  /// In en, this message translates to:
  /// **'Show file extensions'**
  String get fileBrowserShowExtensions;

  /// Settings-menu toggle that controls whether dotfiles (names starting with '.') are visible in the file browser list.
  ///
  /// In en, this message translates to:
  /// **'Show hidden files'**
  String get fileBrowserShowHidden;

  /// Settings-menu toggle that controls whether each file row shows a details line (size and last-modified date) under its name.
  ///
  /// In en, this message translates to:
  /// **'Show file details'**
  String get fileBrowserShowDetails;

  /// Settings-menu toggle that switches the file browser to denser, shorter rows (off by default, where rows are taller).
  ///
  /// In en, this message translates to:
  /// **'Compact rows'**
  String get fileBrowserCompactRows;

  /// App-bar action in the file browser that collapses every expanded folder at once.
  ///
  /// In en, this message translates to:
  /// **'Collapse all folders'**
  String get fileBrowserCollapseAll;

  /// Tooltip on the button in the file browser's status bar that copies the workspace root path.
  ///
  /// In en, this message translates to:
  /// **'Copy workspace path'**
  String get fileBrowserCopyPath;

  /// Snackbar shown when the workspace path is copied to the clipboard.
  ///
  /// In en, this message translates to:
  /// **'Workspace path copied'**
  String get fileBrowserPathCopied;

  /// Body of the empty-state shown when a workspace directory contains no entries.
  ///
  /// In en, this message translates to:
  /// **'This folder is empty'**
  String get fileBrowserEmpty;

  /// Title of the empty-state shown when a workspace directory contains no entries.
  ///
  /// In en, this message translates to:
  /// **'Nothing here'**
  String get fileBrowserEmptyTitle;

  /// Title of the error state shown when the file browser fails to load a directory.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load the workspace'**
  String get fileBrowserLoadFailed;

  /// Tooltip on the conversation top-bar action that opens the workspace file browser.
  ///
  /// In en, this message translates to:
  /// **'Browse files'**
  String get fileBrowserOpenTooltip;

  /// Tooltip on the action that switches a preview-capable file to its raw source.
  ///
  /// In en, this message translates to:
  /// **'View source'**
  String get fileViewerViewSource;

  /// Tooltip on the action that switches a preview-capable file from source to its visual preview.
  ///
  /// In en, this message translates to:
  /// **'View preview'**
  String get fileViewerViewPreview;

  /// Tooltip on the action that enables the git diff overlay in the file viewer.
  ///
  /// In en, this message translates to:
  /// **'Show diff'**
  String get fileViewerShowDiff;

  /// Tooltip on the action that disables the git diff overlay in the file viewer.
  ///
  /// In en, this message translates to:
  /// **'Hide diff'**
  String get fileViewerHideDiff;

  /// Snackbar shown when a link tapped in the Markdown preview could not be handed to the OS (an in-page anchor, an unusual scheme, or no handler installed) and was copied to the clipboard instead.
  ///
  /// In en, this message translates to:
  /// **'Link copied: {href}'**
  String fileViewerLinkCopied(String href);

  /// Title of the binary-file placeholder shown in the file viewer when the content is base64-encoded.
  ///
  /// In en, this message translates to:
  /// **'Binary file'**
  String get fileViewerBinaryTitle;

  /// Body of the binary-file placeholder explaining that the file can't be previewed on the phone.
  ///
  /// In en, this message translates to:
  /// **'Binary files can\'t be previewed on the phone. Pull the file to your PC to inspect it.'**
  String get fileViewerBinaryBody;

  /// Title of the error state shown when the file viewer fails to load a file.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t open this file'**
  String get fileViewerLoadFailed;

  /// Body of the error shown when a supported media file has no preview payload.
  ///
  /// In en, this message translates to:
  /// **'The preview data isn\'t available. Pull down to try loading it again.'**
  String get fileViewerMediaUnavailable;

  /// Body of the error shown when a PDF was not delivered as base64 bytes.
  ///
  /// In en, this message translates to:
  /// **'The bridge didn\'t return the original PDF bytes. Update or restart the bridge, then try again.'**
  String get fileViewerPdfInvalid;

  /// Title of a GitHub `> [!NOTE]` callout rendered in a Markdown preview.
  ///
  /// In en, this message translates to:
  /// **'Note'**
  String get markdownAlertNote;

  /// Title of a GitHub `> [!TIP]` callout rendered in a Markdown preview.
  ///
  /// In en, this message translates to:
  /// **'Tip'**
  String get markdownAlertTip;

  /// Title of a GitHub `> [!IMPORTANT]` callout rendered in a Markdown preview.
  ///
  /// In en, this message translates to:
  /// **'Important'**
  String get markdownAlertImportant;

  /// Title of a GitHub `> [!WARNING]` callout rendered in a Markdown preview.
  ///
  /// In en, this message translates to:
  /// **'Warning'**
  String get markdownAlertWarning;

  /// Title of a GitHub `> [!CAUTION]` callout rendered in a Markdown preview.
  ///
  /// In en, this message translates to:
  /// **'Caution'**
  String get markdownAlertCaution;

  /// Fallback label for a Markdown <details> disclosure whose <summary> is empty.
  ///
  /// In en, this message translates to:
  /// **'Details'**
  String get markdownDetails;

  /// Mode pill label shown in the file viewer's footer when a markdown file is rendered as a styled preview.
  ///
  /// In en, this message translates to:
  /// **'Preview'**
  String get fileViewerModePreview;

  /// Mode pill label shown in the file viewer's footer when a markdown file is rendered as raw text.
  ///
  /// In en, this message translates to:
  /// **'Source'**
  String get fileViewerModeSource;

  /// Tooltip on the action that switches the file viewer into the inline text editor.
  ///
  /// In en, this message translates to:
  /// **'Edit file'**
  String get fileViewerEdit;

  /// Tooltip on the action that saves the edited file content back to the workspace.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get fileViewerSave;

  /// Snackbar shown when an edited file is written back to the workspace.
  ///
  /// In en, this message translates to:
  /// **'File saved'**
  String get fileViewerSaved;

  /// Snackbar shown when saving an edited file fails, with the bridge error.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save this file: {error}'**
  String fileViewerSaveFailed(String error);

  /// Title of the dialog confirming the user wants to discard unsaved edits.
  ///
  /// In en, this message translates to:
  /// **'Discard changes?'**
  String get fileViewerDiscardTitle;

  /// Body of the dialog confirming the user wants to discard unsaved edits.
  ///
  /// In en, this message translates to:
  /// **'Your edits to this file haven\'t been saved. Discard them?'**
  String get fileViewerDiscardBody;

  /// Confirm button that discards the unsaved edits and leaves the editor.
  ///
  /// In en, this message translates to:
  /// **'Discard'**
  String get fileViewerDiscard;

  /// Cancel button that keeps the unsaved edits and stays in the editor.
  ///
  /// In en, this message translates to:
  /// **'Keep editing'**
  String get fileViewerKeepEditing;

  /// Settings section header for the app-update / version checker.
  ///
  /// In en, this message translates to:
  /// **'Updates'**
  String get settingsUpdatesSection;

  /// Title of the settings tile that checks the store for a newer app version.
  ///
  /// In en, this message translates to:
  /// **'Check for updates'**
  String get updateCheckTitle;

  /// Subtitle of the update-check settings tile.
  ///
  /// In en, this message translates to:
  /// **'See if a newer version of Uxnan is available.'**
  String get updateCheckSubtitle;

  /// Button that runs an update check immediately.
  ///
  /// In en, this message translates to:
  /// **'Check now'**
  String get updateCheckAction;

  /// Status shown while an update check is in flight.
  ///
  /// In en, this message translates to:
  /// **'Checking for updates…'**
  String get updateStatusChecking;

  /// Status shown when no newer version is available.
  ///
  /// In en, this message translates to:
  /// **'You\'re on the latest version.'**
  String get updateStatusUpToDate;

  /// Status shown when the platform/build has no in-app update mechanism (e.g. a sideloaded build, or a platform other than Android/iOS).
  ///
  /// In en, this message translates to:
  /// **'In-app updates aren\'t available for this build.'**
  String get updateStatusUnsupported;

  /// Status shown when an update check failed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t check for updates. Try again later.'**
  String get updateStatusError;

  /// Title of the update-available banner and card.
  ///
  /// In en, this message translates to:
  /// **'Update available'**
  String get updateAvailableTitle;

  /// Body of the update-available banner when the version is unknown.
  ///
  /// In en, this message translates to:
  /// **'A new version of Uxnan is ready to install.'**
  String get updateAvailableBody;

  /// Body of the update-available banner when the new version is known.
  ///
  /// In en, this message translates to:
  /// **'Uxnan {version} is ready to install.'**
  String updateAvailableBodyVersion(String version);

  /// Button that starts applying the available update (Play flow on Android, App Store on iOS).
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get updateAction;

  /// Label of the update button while the update flow is being launched.
  ///
  /// In en, this message translates to:
  /// **'Starting…'**
  String get updateActionStarting;

  /// Button that dismisses the update banner for the current version.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get updateDismissAction;

  /// Title of the informational banner shown when the paired PC's Uxnan bridge is outdated.
  ///
  /// In en, this message translates to:
  /// **'Bridge update available'**
  String get bridgeUpdateTitle;

  /// Body of the bridge-update banner when the latest bridge version is unknown.
  ///
  /// In en, this message translates to:
  /// **'Your PC\'s Uxnan bridge is out of date. Update it on your computer for the latest features and fixes.'**
  String get bridgeUpdateBody;

  /// Body of the bridge-update banner when the latest bridge version is known.
  ///
  /// In en, this message translates to:
  /// **'A newer bridge ({version}) is available. Update it on your computer for the latest features and fixes.'**
  String bridgeUpdateBodyVersion(String version);

  /// Body of the bridge-update notice when the bridge can update itself; {version} is the new version.
  ///
  /// In en, this message translates to:
  /// **'{version} is available. Update the bridge from here: it installs the new version and restarts, never while a turn is running.'**
  String bridgeUpdateBodyApply(String version);

  /// Body of the notice when the PC's bridge predates updating itself.
  ///
  /// In en, this message translates to:
  /// **'The bridge on your PC is older than this app. Update it on your computer to use everything this version offers.'**
  String get bridgeUpdateOlder;

  /// Button that asks the PC's bridge to update itself.
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get bridgeUpdateAction;

  /// Tooltip of the button that asks the PC's bridge to look for a newer version right now.
  ///
  /// In en, this message translates to:
  /// **'Check for a newer bridge'**
  String get bridgeCheckNowAction;

  /// Title while the PC's bridge is updating.
  ///
  /// In en, this message translates to:
  /// **'Updating the bridge'**
  String get bridgeUpdatingTitle;

  /// Body while the bridge installs {version} and restarts.
  ///
  /// In en, this message translates to:
  /// **'Installing {version}. Your PC reconnects in a moment.'**
  String bridgeUpdatingBody(String version);

  /// Title when the bridge's update failed.
  ///
  /// In en, this message translates to:
  /// **'The bridge could not update'**
  String get bridgeUpdateFailedTitle;

  /// Lead-in to the command that updates the bridge by hand.
  ///
  /// In en, this message translates to:
  /// **'Or run this on your PC:'**
  String get bridgeUpdateRunOnPc;

  /// Snack bar once the bridge is back on the new version.
  ///
  /// In en, this message translates to:
  /// **'The bridge is now {version}'**
  String bridgeUpdatedSnack(String version);

  /// Header of the Updates section's bridge group.
  ///
  /// In en, this message translates to:
  /// **'Bridge on your PC'**
  String get settingsUpdatesBridgeGroup;

  /// Title of the card with the PC's bridge version.
  ///
  /// In en, this message translates to:
  /// **'Uxnan bridge'**
  String get bridgeVersionTitle;

  /// Subtitle when no PC is connected.
  ///
  /// In en, this message translates to:
  /// **'Connect to your PC to see its bridge'**
  String get bridgeVersionNotConnected;

  /// Subtitle when the bridge is current.
  ///
  /// In en, this message translates to:
  /// **'{version} · up to date'**
  String bridgeVersionUpToDate(String version);

  /// Subtitle when a newer bridge is published.
  ///
  /// In en, this message translates to:
  /// **'{current} · {latest} is available'**
  String bridgeVersionAvailable(String current, String latest);

  /// Subtitle for a bridge that predates updating itself.
  ///
  /// In en, this message translates to:
  /// **'{version} · older than this app — update it on your PC'**
  String bridgeVersionOlder(String version);

  /// Subtitle while the bridge updates.
  ///
  /// In en, this message translates to:
  /// **'Updating to {version}…'**
  String bridgeVersionUpdating(String version);

  /// Subtitle after a failed update.
  ///
  /// In en, this message translates to:
  /// **'{version} · the last update failed'**
  String bridgeVersionFailed(String version);

  /// Header of the Updates section's group of agent CLIs.
  ///
  /// In en, this message translates to:
  /// **'Agents on your PC'**
  String get agentUpdatesGroup;

  /// Row that asks the PC's bridge to look for newer agent CLIs right now.
  ///
  /// In en, this message translates to:
  /// **'Check for new versions'**
  String get agentUpdatesCheck;

  /// Subtitle when a newer agent CLI is out but only its package manager can install it.
  ///
  /// In en, this message translates to:
  /// **'{current} · {latest} is available — update it on your PC'**
  String agentUpdateOnPc(String current, String latest);

  /// Accessibility label / tooltip for the button that dismisses the bridge-update banner.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get bridgeUpdateDismiss;

  /// Label above the store release notes for the available update.
  ///
  /// In en, this message translates to:
  /// **'What\'s new'**
  String get updateWhatsNewLabel;

  /// Label for the installed app version row in the Updates section.
  ///
  /// In en, this message translates to:
  /// **'Current version'**
  String get updateCurrentVersionTitle;

  /// Button that starts the in-app background download of the available update (Android).
  ///
  /// In en, this message translates to:
  /// **'Download'**
  String get updateDownloadAction;

  /// Button that installs a downloaded update (Android; the app restarts).
  ///
  /// In en, this message translates to:
  /// **'Install now'**
  String get updateInstallAction;

  /// Status shown while the update downloads in the background.
  ///
  /// In en, this message translates to:
  /// **'Downloading update…'**
  String get updateStatusDownloading;

  /// Status shown while the update downloads, with a percentage.
  ///
  /// In en, this message translates to:
  /// **'Downloading update… {percent}%'**
  String updateStatusDownloadingPercent(int percent);

  /// Status shown when a flexible update finished downloading.
  ///
  /// In en, this message translates to:
  /// **'Update downloaded — ready to install.'**
  String get updateStatusDownloaded;

  /// Status shown while the downloaded update is being installed.
  ///
  /// In en, this message translates to:
  /// **'Installing update…'**
  String get updateStatusInstalling;

  /// Header above the automatic check-interval selector.
  ///
  /// In en, this message translates to:
  /// **'Check automatically'**
  String get updateIntervalSectionTitle;

  /// Check-interval option: check on every app launch.
  ///
  /// In en, this message translates to:
  /// **'Every launch'**
  String get updateIntervalEveryLaunch;

  /// Check-interval option: every 6 hours.
  ///
  /// In en, this message translates to:
  /// **'Every 6 hours'**
  String get updateIntervalEvery6h;

  /// Check-interval option: every 12 hours.
  ///
  /// In en, this message translates to:
  /// **'Every 12 hours'**
  String get updateIntervalEvery12h;

  /// Check-interval option: every 24 hours (the default).
  ///
  /// In en, this message translates to:
  /// **'Every day'**
  String get updateIntervalEvery24h;

  /// Check-interval option: every 48 hours.
  ///
  /// In en, this message translates to:
  /// **'Every 2 days'**
  String get updateIntervalEvery48h;

  /// Check-interval option: weekly.
  ///
  /// In en, this message translates to:
  /// **'Every week'**
  String get updateIntervalWeekly;

  /// Check-interval option: monthly.
  ///
  /// In en, this message translates to:
  /// **'Every month'**
  String get updateIntervalMonthly;

  /// Settings landing subtitle for the Notifications section.
  ///
  /// In en, this message translates to:
  /// **'Replies, errors and delivery'**
  String get settingsNotificationsNavSubtitle;

  /// Settings landing subtitle for the Conversation section.
  ///
  /// In en, this message translates to:
  /// **'Thinking, models, context and templates'**
  String get settingsConversationNavSubtitle;

  /// Settings landing subtitle for the Models section.
  ///
  /// In en, this message translates to:
  /// **'Model picker options'**
  String get settingsModelsNavSubtitle;

  /// Settings landing subtitle for the Source control section.
  ///
  /// In en, this message translates to:
  /// **'Push and pull-request confirmations'**
  String get settingsGitNavSubtitle;

  /// Settings landing subtitle for the Updates section.
  ///
  /// In en, this message translates to:
  /// **'Version, check schedule and install'**
  String get settingsUpdatesNavSubtitle;

  /// Header for the About group on the settings landing.
  ///
  /// In en, this message translates to:
  /// **'About'**
  String get settingsAboutSection;

  /// Title of the About section (app info and developer).
  ///
  /// In en, this message translates to:
  /// **'About Uxnan'**
  String get settingsAboutTitle;

  /// Settings landing subtitle for the About section.
  ///
  /// In en, this message translates to:
  /// **'App info and developer'**
  String get settingsAboutSubtitle;

  /// Title of the open-source licenses screen.
  ///
  /// In en, this message translates to:
  /// **'Open-source licenses'**
  String get settingsLicensesTitle;

  /// Settings/About subtitle for the open-source licenses entry.
  ///
  /// In en, this message translates to:
  /// **'Third-party packages Uxnan uses'**
  String get settingsLicensesSubtitle;

  /// One-line description of the app on the About screen.
  ///
  /// In en, this message translates to:
  /// **'Drive your PC coding agents from your phone — end-to-end encrypted.'**
  String get aboutDescription;

  /// Header for the developer group on the About screen.
  ///
  /// In en, this message translates to:
  /// **'Developer'**
  String get aboutDeveloperSection;

  /// About screen row that opens the project's source repository.
  ///
  /// In en, this message translates to:
  /// **'Source code'**
  String get aboutSourceCodeTitle;

  /// Subtitle for the source-code row on the About screen.
  ///
  /// In en, this message translates to:
  /// **'View the project on GitHub'**
  String get aboutSourceCodeSubtitle;

  /// Header for the legal group on the About screen.
  ///
  /// In en, this message translates to:
  /// **'Legal'**
  String get aboutLegalSection;

  /// Installed app version shown on the About screen.
  ///
  /// In en, this message translates to:
  /// **'Version {version}'**
  String aboutVersionLabel(String version);

  /// Shown when the license registry has no entries.
  ///
  /// In en, this message translates to:
  /// **'No licenses found.'**
  String get licensesEmpty;

  /// Number of licenses a package registered.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 license} other{{count} licenses}}'**
  String licenseCountLabel(int count);

  /// Settings landing group header for General (appearance, notifications).
  ///
  /// In en, this message translates to:
  /// **'General'**
  String get settingsGeneralSection;

  /// Settings landing group header for Workspace (conversation, source control).
  ///
  /// In en, this message translates to:
  /// **'Workspace'**
  String get settingsWorkspaceSection;

  /// Settings landing group header for System (updates, about).
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get settingsSystemSection;

  /// Conversation section sub-group for agent behaviour (thinking, context).
  ///
  /// In en, this message translates to:
  /// **'Agents'**
  String get settingsConversationAgentsGroup;

  /// Conversation section sub-group for agents that run without per-action approval — named for the behaviour rather than for one agent, since more than one behaves this way.
  ///
  /// In en, this message translates to:
  /// **'Autonomous agents'**
  String get settingsConversationPiGroup;

  /// Conversation section sub-group for chat behaviour (scroll, templates).
  ///
  /// In en, this message translates to:
  /// **'Conversation'**
  String get settingsConversationChatGroup;

  /// Notifications section sub-group header for the event toggles.
  ///
  /// In en, this message translates to:
  /// **'Agent events'**
  String get settingsNotificationsEventsGroup;

  /// Source control section sub-group header for the confirmation toggles.
  ///
  /// In en, this message translates to:
  /// **'Confirmations'**
  String get settingsGitConfirmationsGroup;

  /// Updates section sub-group header for the current version + update state.
  ///
  /// In en, this message translates to:
  /// **'Version'**
  String get settingsUpdatesVersionGroup;

  /// Title of the durable marker shown where an agent compacted conversation context.
  ///
  /// In en, this message translates to:
  /// **'Context compacted'**
  String get conversationCompactionTitle;

  /// Detail for a manually requested context compaction.
  ///
  /// In en, this message translates to:
  /// **'You asked the agent to summarize earlier context.'**
  String get conversationCompactionManual;

  /// Detail for a threshold-triggered context compaction.
  ///
  /// In en, this message translates to:
  /// **'Earlier context was summarized after reaching the agent\'s limit.'**
  String get conversationCompactionThreshold;

  /// Detail for an overflow-triggered context compaction.
  ///
  /// In en, this message translates to:
  /// **'Earlier context was summarized after exceeding the available window.'**
  String get conversationCompactionOverflow;

  /// Detail for an automatic context compaction.
  ///
  /// In en, this message translates to:
  /// **'Earlier context was summarized automatically.'**
  String get conversationCompactionAutomatic;

  /// Generic detail when the agent did not report why it compacted context.
  ///
  /// In en, this message translates to:
  /// **'Earlier messages were summarized to free context.'**
  String get conversationCompactionUnknown;

  /// Optional token counts shown under a context compaction marker.
  ///
  /// In en, this message translates to:
  /// **'Context reduced from {before} to about {after} tokens.'**
  String conversationCompactionTokens(String before, String after);

  /// Label of a settled turn's fold of the work behind its final answer when the turn's duration is unknown.
  ///
  /// In en, this message translates to:
  /// **'Show the work'**
  String get conversationShowWork;

  /// Label of a settled turn's fold of the work behind its final answer when the turn's duration is known, e.g. 'Worked for 5m 52s'.
  ///
  /// In en, this message translates to:
  /// **'Worked for {time}'**
  String conversationWorkedFor(String time);

  /// Shown when the license registry failed to load.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load the licenses.'**
  String get licensesError;

  /// Profile: title of the spend section.
  ///
  /// In en, this message translates to:
  /// **'What your agents spent'**
  String get spendTitle;

  /// Spend period option.
  ///
  /// In en, this message translates to:
  /// **'{days, plural, =1{1 day} other{{days} days}}'**
  String spendPeriodDays(int days);

  /// Spend measure: dollars.
  ///
  /// In en, this message translates to:
  /// **'Cost'**
  String get spendMetricCost;

  /// Spend measure: tokens.
  ///
  /// In en, this message translates to:
  /// **'Tokens'**
  String get spendMetricTokens;

  /// Spend: loading.
  ///
  /// In en, this message translates to:
  /// **'Reading your agents\' history…'**
  String get spendReading;

  /// Spend: nothing known yet.
  ///
  /// In en, this message translates to:
  /// **'Connect to a PC to see what its agents spent — its bridge reads every session they recorded, chats and terminal alike.'**
  String get spendNoData;

  /// Spend: empty period.
  ///
  /// In en, this message translates to:
  /// **'Nothing spent in this period.'**
  String get spendEmpty;

  /// Spend chart, for screen readers.
  ///
  /// In en, this message translates to:
  /// **'Spend per day, stacked by agent'**
  String get spendChartLabel;

  /// Spend headline caption for an agent without prices.
  ///
  /// In en, this message translates to:
  /// **'Tokens — no known price'**
  String get spendTokensNoPrice;

  /// Spend headline caption.
  ///
  /// In en, this message translates to:
  /// **'Billed plus estimated at API prices'**
  String get spendCostEstimated;

  /// Spend headline caption.
  ///
  /// In en, this message translates to:
  /// **'As billed by the providers'**
  String get spendCostBilled;

  /// Spend headline caption in tokens.
  ///
  /// In en, this message translates to:
  /// **'Tokens read and written'**
  String get spendTokensTotal;

  /// Model responses counted; formatted is the count with grouping.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 response} other{{formatted} responses}}'**
  String spendResponses(int count, String formatted);

  /// A token total beside the cost.
  ///
  /// In en, this message translates to:
  /// **'{tokens} tokens'**
  String spendTokensInline(String tokens);

  /// Share of tokens read from the cache.
  ///
  /// In en, this message translates to:
  /// **'{pct}% from cache'**
  String spendCachedShare(int pct);

  /// Tokens left out of the cost.
  ///
  /// In en, this message translates to:
  /// **'{tokens} tokens with no known price'**
  String spendUnpriced(String tokens);

  /// Spend: a day with no spend.
  ///
  /// In en, this message translates to:
  /// **'Nothing that day'**
  String get spendNothingThatDay;

  /// Spend: a day's total.
  ///
  /// In en, this message translates to:
  /// **'Total'**
  String get spendDayTotal;

  /// Spend: no known price.
  ///
  /// In en, this message translates to:
  /// **'No price'**
  String get spendNoPrice;

  /// Spend: models list title.
  ///
  /// In en, this message translates to:
  /// **'Top models'**
  String get spendTopModels;

  /// Spend: how cost is estimated.
  ///
  /// In en, this message translates to:
  /// **'Where a CLI does not record what was billed, cost is estimated at the provider\'s public API prices; a subscription plan pays a flat fee instead.'**
  String get spendEstimateNote;

  /// An agent's activity figures in the ranking.
  ///
  /// In en, this message translates to:
  /// **'{conversations} chats · {messages} messages'**
  String profileAgentFigures(String conversations, String messages);

  /// Title of the sheet that changes the profile picture.
  ///
  /// In en, this message translates to:
  /// **'Profile picture'**
  String get profileAvatarTitle;

  /// Profile: the list of paired PCs.
  ///
  /// In en, this message translates to:
  /// **'Your PCs'**
  String get profilePcsTitle;

  /// Profile PC row: this PC is connected.
  ///
  /// In en, this message translates to:
  /// **'Connected now'**
  String get profilePcOnline;

  /// Profile PC row: what its agents spent in 30 days.
  ///
  /// In en, this message translates to:
  /// **'{amount} in 30 days'**
  String profilePcSpent30(String amount);

  /// Profile: the plan limits section title.
  ///
  /// In en, this message translates to:
  /// **'Plan limits'**
  String get usageLimitsTitle;

  /// Plan limits: which PC answered.
  ///
  /// In en, this message translates to:
  /// **'As {pc} reads them now'**
  String usageLimitsFrom(String pc);

  /// A live provider without windows (billed by spend).
  ///
  /// In en, this message translates to:
  /// **'This account reports no limit window.'**
  String get usageNoWindow;

  /// Plan limits: the current pace stays under the limit.
  ///
  /// In en, this message translates to:
  /// **'On pace'**
  String get usagePaceOk;

  /// Plan limits: the current pace reaches the limit before the reset.
  ///
  /// In en, this message translates to:
  /// **'At this pace you hit the limit in {duration}'**
  String usagePaceRunsOut(String duration);

  /// Codex rate-limit resets available.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 reset available} other{{count} resets available}}'**
  String usageResetsAvailable(int count);

  /// When the soonest reset expires.
  ///
  /// In en, this message translates to:
  /// **'next expires {date}'**
  String usageResetExpires(String date);

  /// A rate-limit reset with no title of its own.
  ///
  /// In en, this message translates to:
  /// **'Reset'**
  String get usageResetEntry;

  /// When one listed reset expires.
  ///
  /// In en, this message translates to:
  /// **'expires {date}'**
  String usageResetEntryExpires(String date);

  /// How to use a reset only the CLI itself can spend.
  ///
  /// In en, this message translates to:
  /// **'Use one in {cli} with {command}.'**
  String usageRedeemInCli(String cli, String command);

  /// Redeem a rate-limit reset.
  ///
  /// In en, this message translates to:
  /// **'Redeem'**
  String get usageRedeemAction;

  /// Confirmation title.
  ///
  /// In en, this message translates to:
  /// **'Redeem a reset?'**
  String get usageRedeemTitle;

  /// Confirmation body.
  ///
  /// In en, this message translates to:
  /// **'{remaining, plural, =0{Your limit goes back to zero now. It is your last reset.} =1{Your limit goes back to zero now. 1 reset will be left.} other{Your limit goes back to zero now. {remaining} resets will be left.}}'**
  String usageRedeemBody(int remaining);

  /// Account type.
  ///
  /// In en, this message translates to:
  /// **'Subscription'**
  String get usageAccountSubscription;

  /// Account type.
  ///
  /// In en, this message translates to:
  /// **'Pay as you go'**
  String get usageAccountPayAsYouGo;

  /// Account type.
  ///
  /// In en, this message translates to:
  /// **'Free'**
  String get usageAccountFree;

  /// Account type.
  ///
  /// In en, this message translates to:
  /// **'Team'**
  String get usageAccountTeam;

  /// Account type.
  ///
  /// In en, this message translates to:
  /// **'Enterprise'**
  String get usageAccountEnterprise;

  /// Which of several questions is on screen.
  ///
  /// In en, this message translates to:
  /// **'{n} of {total}'**
  String questionStep(int n, int total);

  /// Move to the next question.
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get questionNext;

  /// Move to the previous question (tooltip).
  ///
  /// In en, this message translates to:
  /// **'Previous question'**
  String get questionBack;

  /// Queued message, with nothing running: send it now instead of waiting.
  ///
  /// In en, this message translates to:
  /// **'Send now'**
  String get queuedMessageSendNow;

  /// Queued message, while the agent works: stop the running turn and send this message as the next one.
  ///
  /// In en, this message translates to:
  /// **'Stop the agent and send this now'**
  String get queuedSendNowStopping;

  /// Composer + menu: attach any file.
  ///
  /// In en, this message translates to:
  /// **'File'**
  String get composerAttachFile;

  /// Too many files.
  ///
  /// In en, this message translates to:
  /// **'A message carries up to {count} files.'**
  String composerFilesLimit(int count);

  /// Picked files over the size limit.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{A file was left out: larger than 20 MB.} other{{count} files were left out: larger than 20 MB.}}'**
  String composerFileTooLarge(int count);

  /// The composer's plan chip: a plan window's used share.
  ///
  /// In en, this message translates to:
  /// **'{plan} · {window} {percent}% used'**
  String composerPlanLine(String plan, String window, int percent);

  /// Connection error: the relay reached, but the PC's bridge is not connected to it.
  ///
  /// In en, this message translates to:
  /// **'Your PC is offline or its bridge is stopped.'**
  String get relayFailureBridgeOffline;

  /// Connection error: the relay says this phone is not (or no longer) trusted by the bridge.
  ///
  /// In en, this message translates to:
  /// **'This phone is no longer paired with the PC — pair again.'**
  String get relayFailureNotPaired;

  /// Connection error: the relay refused because too many phones are connected.
  ///
  /// In en, this message translates to:
  /// **'Too many phones are connected through the relay.'**
  String get relayFailureFull;

  /// Connection error: the user's relay could not be reached or answered something unexpected.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach your relay.'**
  String get relayFailureUnreachable;

  /// Connection error: no direct host of the PC answered and the PC has no relay (or it is switched off), so nothing can reach it from the phone's current network.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach {device} from this network: its remote access is off. Turn it on from the PC — or from here, the next time you\'re on the same network.'**
  String deviceNoRemoteRoute(String device);

  /// Title of the dismissible hint on a directly connected PC's card when the PC has no remote access (no relay, or relay off).
  ///
  /// In en, this message translates to:
  /// **'Reach this PC away from home'**
  String get remoteAccessHintTitle;

  /// Hint body: the PC has no relay yet.
  ///
  /// In en, this message translates to:
  /// **'Set up remote access to keep reaching this PC away from home.'**
  String get remoteAccessHintSetUpBody;

  /// Hint body: the PC has a relay, but it is switched off.
  ///
  /// In en, this message translates to:
  /// **'Remote access is off on this PC. Turn it on to keep reaching it away from home.'**
  String get remoteAccessHintTurnOnBody;

  /// Hint action: opens the relay setup page.
  ///
  /// In en, this message translates to:
  /// **'Set up'**
  String get remoteAccessHintSetUpAction;

  /// Hint action: switches the PC's relay on.
  ///
  /// In en, this message translates to:
  /// **'Turn on'**
  String get remoteAccessHintTurnOnAction;

  /// Tooltip of the hint's close button; hides the hint for this PC for good.
  ///
  /// In en, this message translates to:
  /// **'Don\'t suggest again'**
  String get remoteAccessHintDismiss;

  /// PC details section: how phones reach this PC from other networks.
  ///
  /// In en, this message translates to:
  /// **'Remote access'**
  String get remoteAccessTitle;

  /// Lead-in to the three connection options.
  ///
  /// In en, this message translates to:
  /// **'Three ways to reach this PC from your phone:'**
  String get remoteAccessIntro;

  /// Connection option title.
  ///
  /// In en, this message translates to:
  /// **'Same network'**
  String get remoteAccessSameNetworkTitle;

  /// Connection option body.
  ///
  /// In en, this message translates to:
  /// **'Works already — nothing to set up.'**
  String get remoteAccessSameNetworkBody;

  /// Connection option title (product name).
  ///
  /// In en, this message translates to:
  /// **'Tailscale'**
  String get remoteAccessTailscaleTitle;

  /// Connection option body.
  ///
  /// In en, this message translates to:
  /// **'Works automatically when it\'s on both this phone and the PC.'**
  String get remoteAccessTailscaleBody;

  /// Connection option title.
  ///
  /// In en, this message translates to:
  /// **'Your own relay'**
  String get remoteAccessRelayTitle;

  /// Connection option body.
  ///
  /// In en, this message translates to:
  /// **'Works from any network. Needs a free Cloudflare account.'**
  String get remoteAccessRelayBody;

  /// Button opening the relay setup page.
  ///
  /// In en, this message translates to:
  /// **'Set up your relay'**
  String get relaySetUpAction;

  /// Hint when the PC is not connected: relay management needs it.
  ///
  /// In en, this message translates to:
  /// **'Connect to this PC to set up or manage its relay.'**
  String get relayConnectToManage;

  /// Title of the relay status row.
  ///
  /// In en, this message translates to:
  /// **'Your relay'**
  String get relayYourRelay;

  /// Relay state badge.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get relayStateConnected;

  /// Relay state badge.
  ///
  /// In en, this message translates to:
  /// **'Connecting…'**
  String get relayStateConnecting;

  /// Relay state badge when the bridge's last attempt failed.
  ///
  /// In en, this message translates to:
  /// **'Not working'**
  String get relayStateError;

  /// Relay badge while the PC is not connected: the relay it last reported is on.
  ///
  /// In en, this message translates to:
  /// **'On'**
  String get relayStateOn;

  /// Relay state badge: switched off.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get relayStateOff;

  /// How many phones talk to the PC through the relay right now.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =0{No phones connected through it} =1{1 phone connected through it} other{{count} phones connected through it}}'**
  String relayPhonesConnected(int count);

  /// Relay on/off switch title.
  ///
  /// In en, this message translates to:
  /// **'Reach this PC from anywhere'**
  String get relayEnabledTitle;

  /// Relay on/off switch subtitle.
  ///
  /// In en, this message translates to:
  /// **'Phones away from home connect through your relay.'**
  String get relayEnabledSubtitle;

  /// Switch subtitle: an 'on' decision is kept until the PC is reachable.
  ///
  /// In en, this message translates to:
  /// **'Turns on when the PC is reachable again.'**
  String get relaySwitchPendingOn;

  /// Switch subtitle: an 'off' decision is kept until the PC is reachable.
  ///
  /// In en, this message translates to:
  /// **'Turns off when the PC is reachable again.'**
  String get relaySwitchPendingOff;

  /// Snackbar: the relay switch was kept for later.
  ///
  /// In en, this message translates to:
  /// **'Saved. Your PC hears it the next time it\'s reachable.'**
  String get relaySwitchKept;

  /// Row: redeploy the relay version the bridge ships.
  ///
  /// In en, this message translates to:
  /// **'Update relay'**
  String get relayUpdateTitle;

  /// Update row subtitle.
  ///
  /// In en, this message translates to:
  /// **'Version {version} is available'**
  String relayUpdateSubtitle(String version);

  /// Update row subtitle while it runs (up to a minute).
  ///
  /// In en, this message translates to:
  /// **'Updating your relay…'**
  String get relayUpdating;

  /// Snackbar after a relay update.
  ///
  /// In en, this message translates to:
  /// **'Your relay is up to date.'**
  String get relayUpdated;

  /// Row: give the relay a new routing address.
  ///
  /// In en, this message translates to:
  /// **'New address'**
  String get relayRotateTitle;

  /// New address row subtitle.
  ///
  /// In en, this message translates to:
  /// **'The current address stops working.'**
  String get relayRotateSubtitle;

  /// Confirm dialog title.
  ///
  /// In en, this message translates to:
  /// **'Give your relay a new address?'**
  String get relayRotateConfirmTitle;

  /// Confirm dialog body.
  ///
  /// In en, this message translates to:
  /// **'The current address stops working right away. A phone that is away from home reconnects after it next connects to this PC on your home network.'**
  String get relayRotateConfirmBody;

  /// Confirm dialog action.
  ///
  /// In en, this message translates to:
  /// **'New address'**
  String get relayRotateConfirm;

  /// Snackbar after rotating.
  ///
  /// In en, this message translates to:
  /// **'Your relay has a new address.'**
  String get relayRotated;

  /// Row: stop using the relay.
  ///
  /// In en, this message translates to:
  /// **'Remove relay'**
  String get relayRemoveTitle;

  /// Remove row subtitle.
  ///
  /// In en, this message translates to:
  /// **'Phones then reach this PC only on the same network or Tailscale.'**
  String get relayRemoveSubtitle;

  /// Confirm dialog title.
  ///
  /// In en, this message translates to:
  /// **'Remove your relay?'**
  String get relayRemoveConfirmTitle;

  /// Confirm dialog body.
  ///
  /// In en, this message translates to:
  /// **'Phones away from home can\'t reach this PC until you set up a relay again.'**
  String get relayRemoveConfirmBody;

  /// Checkbox in the remove dialog.
  ///
  /// In en, this message translates to:
  /// **'Also delete it from your Cloudflare account'**
  String get relayRemoveDeleteWorker;

  /// Confirm dialog action.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get relayRemoveConfirm;

  /// Remove row subtitle while it runs.
  ///
  /// In en, this message translates to:
  /// **'Removing your relay…'**
  String get relayRemoving;

  /// Snackbar after removing.
  ///
  /// In en, this message translates to:
  /// **'Relay removed.'**
  String get relayRemoved;

  /// Dialog title asking for the token.
  ///
  /// In en, this message translates to:
  /// **'Cloudflare API token'**
  String get relayTokenTitle;

  /// Dialog body asking for the token.
  ///
  /// In en, this message translates to:
  /// **'Your PC needs the token for this. It travels end-to-end encrypted to your PC and is never kept on this phone.'**
  String get relayTokenBody;

  /// Token field label.
  ///
  /// In en, this message translates to:
  /// **'API token'**
  String get relayTokenLabel;

  /// Tooltip: reveal the token field.
  ///
  /// In en, this message translates to:
  /// **'Show token'**
  String get relayTokenShow;

  /// Tooltip: obscure the token field.
  ///
  /// In en, this message translates to:
  /// **'Hide token'**
  String get relayTokenHide;

  /// Option: the bridge keeps the token in the system keychain.
  ///
  /// In en, this message translates to:
  /// **'Remember the token on the PC'**
  String get relayRememberToken;

  /// Explains the remember option.
  ///
  /// In en, this message translates to:
  /// **'Kept in the PC\'s system keychain, so updating or removing the relay won\'t ask for it again.'**
  String get relayRememberTokenHint;

  /// Token dialog action.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get relayTokenContinue;

  /// A relay action got no answer (lost connection or timeout).
  ///
  /// In en, this message translates to:
  /// **'Your PC didn\'t answer. Try again.'**
  String get relayActionNoAnswer;

  /// Relay setup page title.
  ///
  /// In en, this message translates to:
  /// **'Set up your relay'**
  String get relaySetupTitle;

  /// Relay setup page intro.
  ///
  /// In en, this message translates to:
  /// **'Your PC deploys a small relay into your own free Cloudflare account. Then this phone reaches your PC from any network — end-to-end encrypted, so the relay only ever sees sealed envelopes.'**
  String get relaySetupIntro;

  /// Setup step 1 title.
  ///
  /// In en, this message translates to:
  /// **'Create an API token'**
  String get relaySetupStepToken;

  /// Setup step 1 body. Keep Cloudflare's English UI names and the exact template name.
  ///
  /// In en, this message translates to:
  /// **'In Cloudflare, open API Tokens, choose Create Token and use the template “Edit Cloudflare Workers”.'**
  String get relaySetupStepTokenBody;

  /// Link to dash.cloudflare.com/profile/api-tokens.
  ///
  /// In en, this message translates to:
  /// **'Open Cloudflare API tokens'**
  String get relaySetupOpenCloudflare;

  /// Setup step 2 title.
  ///
  /// In en, this message translates to:
  /// **'Copy your account ID'**
  String get relaySetupStepAccount;

  /// Setup step 2 body.
  ///
  /// In en, this message translates to:
  /// **'It\'s the long code after dash.cloudflare.com/ in the address bar once you\'re signed in, and it\'s also on the Workers & Pages overview.'**
  String get relaySetupStepAccountBody;

  /// Field label.
  ///
  /// In en, this message translates to:
  /// **'Account ID'**
  String get relaySetupAccountLabel;

  /// Field hint.
  ///
  /// In en, this message translates to:
  /// **'32 letters and numbers'**
  String get relaySetupAccountHint;

  /// Inline error: a field is empty.
  ///
  /// In en, this message translates to:
  /// **'Enter the account ID and the token.'**
  String get relaySetupMissingFields;

  /// Primary button.
  ///
  /// In en, this message translates to:
  /// **'Deploy relay'**
  String get relaySetupDeploy;

  /// Primary button while deploying.
  ///
  /// In en, this message translates to:
  /// **'Deploying…'**
  String get relaySetupDeploying;

  /// Shown while deploying.
  ///
  /// In en, this message translates to:
  /// **'This can take up to a minute. Keep the app open.'**
  String get relaySetupDeployingHint;

  /// Snackbar after a successful setup.
  ///
  /// In en, this message translates to:
  /// **'Your relay is ready.'**
  String get relaySetupDone;

  /// One line under the route badge in PC details when the phone is on the relay although it saw the PC on its own Wi-Fi (mDNS) and none of the PC's addresses answered.
  ///
  /// In en, this message translates to:
  /// **'On the same Wi-Fi, but the PC didn\'t answer directly (the network may isolate devices) — using your relay.'**
  String get pcRelaySameNetworkUnreachable;

  /// No description provided for @conversationViewAnnotate.
  ///
  /// In en, this message translates to:
  /// **'Annotate'**
  String get conversationViewAnnotate;

  /// No description provided for @conversationViewStopAnnotating.
  ///
  /// In en, this message translates to:
  /// **'Stop annotating'**
  String get conversationViewStopAnnotating;

  /// No description provided for @conversationViewExpand.
  ///
  /// In en, this message translates to:
  /// **'Expand view'**
  String get conversationViewExpand;

  /// No description provided for @conversationViewLinkTitle.
  ///
  /// In en, this message translates to:
  /// **'Open link?'**
  String get conversationViewLinkTitle;

  /// No description provided for @conversationViewLinkCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get conversationViewLinkCancel;

  /// No description provided for @conversationViewLinkOpen.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get conversationViewLinkOpen;

  /// No description provided for @conversationViewAddedToComposer.
  ///
  /// In en, this message translates to:
  /// **'Added to the conversation composer'**
  String get conversationViewAddedToComposer;

  /// No description provided for @conversationViewNotesCount.
  ///
  /// In en, this message translates to:
  /// **'{count} notes'**
  String conversationViewNotesCount(int count);

  /// No description provided for @conversationViewAddToMessage.
  ///
  /// In en, this message translates to:
  /// **'Add to message'**
  String get conversationViewAddToMessage;

  /// No description provided for @conversationViewDiscardNotes.
  ///
  /// In en, this message translates to:
  /// **'Discard notes'**
  String get conversationViewDiscardNotes;

  /// No description provided for @conversationViewNote.
  ///
  /// In en, this message translates to:
  /// **'Note {n}'**
  String conversationViewNote(int n);

  /// No description provided for @conversationViewDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get conversationViewDelete;

  /// No description provided for @conversationViewSaveNote.
  ///
  /// In en, this message translates to:
  /// **'Save note'**
  String get conversationViewSaveNote;

  /// No description provided for @conversationViewCouldNotLoadRetry.
  ///
  /// In en, this message translates to:
  /// **'Could not load view · Retry'**
  String get conversationViewCouldNotLoadRetry;

  /// No description provided for @conversationViewLoadInteractive.
  ///
  /// In en, this message translates to:
  /// **'Load interactive view'**
  String get conversationViewLoadInteractive;

  /// In an opened work log whose steps are summarized: they are fetched from the PC, which is not connected now.
  ///
  /// In en, this message translates to:
  /// **'The steps load when your computer is connected.'**
  String get conversationWorkLogOffline;

  /// In an opened work log: fetching its steps from the PC failed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load the steps.'**
  String get conversationWorkLogLoadFailed;

  /// Loads the next page of a long work log's steps.
  ///
  /// In en, this message translates to:
  /// **'Show more steps'**
  String get conversationWorkLogMore;

  /// Part of a work log's summary: how many shell commands it ran.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 command} other{{count} commands}}'**
  String conversationWorkCommands(int count);

  /// Part of a work log's summary: how many tool calls it made.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 tool call} other{{count} tool calls}}'**
  String conversationWorkTools(int count);

  /// Part of a work log's summary: how many of its steps failed.
  ///
  /// In en, this message translates to:
  /// **'{count} failed'**
  String conversationWorkFailed(int count);

  /// A collapsed work log whose latest step was an edit of a file.
  ///
  /// In en, this message translates to:
  /// **'Edited {file}'**
  String conversationEditedFile(String file);

  /// Opens a command whose output (or command line) the conversation shows only in part.
  ///
  /// In en, this message translates to:
  /// **'Show full output'**
  String get conversationStepFullOutput;

  /// Above a command's output when only its end is shown.
  ///
  /// In en, this message translates to:
  /// **'Last {shown} of {total} characters'**
  String conversationStepOutputTail(int shown, int total);

  /// Below a diff cut short in the conversation.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 more line} other{{count} more lines}}'**
  String conversationDiffMoreLines(int count);

  /// Title of the screen showing one command the agent ran, whole.
  ///
  /// In en, this message translates to:
  /// **'Command'**
  String get turnDetailCommandTitle;

  /// Section of a command's screen: what it printed.
  ///
  /// In en, this message translates to:
  /// **'Output'**
  String get turnDetailOutputHeader;

  /// A finished command's exit code, beside its output.
  ///
  /// In en, this message translates to:
  /// **'Exit code {code}'**
  String turnDetailExitCode(int code);

  /// Section of a tool call's screen: what the agent passed it.
  ///
  /// In en, this message translates to:
  /// **'Input'**
  String get turnDetailInputHeader;

  /// Section of a tool call's screen: what it returned.
  ///
  /// In en, this message translates to:
  /// **'Result'**
  String get turnDetailResultHeader;

  /// Above each edit of one file on its diff screen.
  ///
  /// In en, this message translates to:
  /// **'Edit {index} of {total}'**
  String turnDetailEditHeader(int index, int total);

  /// A detail screen whose content comes from the PC, which is not connected now.
  ///
  /// In en, this message translates to:
  /// **'Connect to your computer to see this.'**
  String get turnDetailOffline;

  /// The bridge refused to send a step because it does not fit one message.
  ///
  /// In en, this message translates to:
  /// **'This is too large to send to your phone.'**
  String get turnDetailTooLarge;

  /// A detail screen whose content could not be fetched from the PC.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load this.'**
  String get turnDetailFailed;

  /// A detail screen whose content turned out empty.
  ///
  /// In en, this message translates to:
  /// **'Nothing to show.'**
  String get turnDetailEmpty;

  /// Snackbar after copying a detail screen's whole text.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get turnDetailCopied;

  /// Heads the conversations whose project is no longer on the PC's list (it was removed on the phone or the desktop).
  ///
  /// In en, this message translates to:
  /// **'Other conversations'**
  String get spacesOtherConversations;

  /// Title of the conversation catalog: every conversation of the PC, searchable.
  ///
  /// In en, this message translates to:
  /// **'Conversations'**
  String get catalogTitle;

  /// Hint of the conversation catalog's search field.
  ///
  /// In en, this message translates to:
  /// **'Search titles and what was said'**
  String get catalogSearchHint;

  /// Scope chip: only the conversations of the project the catalog was opened for.
  ///
  /// In en, this message translates to:
  /// **'This project'**
  String get catalogScopeProject;

  /// Scope chip: every conversation of the PC.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get catalogScopeAll;

  /// Filter chip label: which agent.
  ///
  /// In en, this message translates to:
  /// **'Agent'**
  String get catalogFilterAgent;

  /// Agent filter option: no filter.
  ///
  /// In en, this message translates to:
  /// **'Any agent'**
  String get catalogAnyAgent;

  /// Filter chip label: what the conversation is doing.
  ///
  /// In en, this message translates to:
  /// **'State'**
  String get catalogFilterState;

  /// State filter option: no filter.
  ///
  /// In en, this message translates to:
  /// **'Any state'**
  String get catalogStateAny;

  /// State filter option: a turn is running.
  ///
  /// In en, this message translates to:
  /// **'Working'**
  String get catalogStateWorking;

  /// State filter option: waiting on an approval or blocked.
  ///
  /// In en, this message translates to:
  /// **'Needs you'**
  String get catalogStateNeedsYou;

  /// State filter option: the last turn finished and was not read.
  ///
  /// In en, this message translates to:
  /// **'Finished, unread'**
  String get catalogStateDone;

  /// State filter option: nothing happening.
  ///
  /// In en, this message translates to:
  /// **'Idle'**
  String get catalogStateIdle;

  /// Filter chip label: where the conversation was started.
  ///
  /// In en, this message translates to:
  /// **'Origin'**
  String get catalogFilterOrigin;

  /// Origin filter option: no filter.
  ///
  /// In en, this message translates to:
  /// **'Started anywhere'**
  String get catalogOriginAny;

  /// Origin filter option.
  ///
  /// In en, this message translates to:
  /// **'Started on a phone'**
  String get catalogOriginPhone;

  /// Origin filter option.
  ///
  /// In en, this message translates to:
  /// **'Started on the desktop'**
  String get catalogOriginDesktop;

  /// Filter chip: include archived conversations.
  ///
  /// In en, this message translates to:
  /// **'Archived'**
  String get catalogFilterArchived;

  /// No description provided for @catalogClosed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get catalogClosed;

  /// Age group heading.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get catalogGroupToday;

  /// Age group heading.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get catalogGroupWeek;

  /// Age group heading.
  ///
  /// In en, this message translates to:
  /// **'Earlier'**
  String get catalogGroupEarlier;

  /// Search results section: conversations whose title matched.
  ///
  /// In en, this message translates to:
  /// **'Titles'**
  String get catalogTitlesSection;

  /// Search results section: conversations whose messages matched, answered by the PC.
  ///
  /// In en, this message translates to:
  /// **'In what was said'**
  String get catalogContentSection;

  /// While the PC searches what was said.
  ///
  /// In en, this message translates to:
  /// **'Searching the PC…'**
  String get catalogSearching;

  /// Button: continue a search the PC stopped early.
  ///
  /// In en, this message translates to:
  /// **'Search more conversations'**
  String get catalogLoadMore;

  /// Empty state of the conversation catalog.
  ///
  /// In en, this message translates to:
  /// **'Nothing matches'**
  String get catalogNoResults;

  /// Catalog view switch: the conversations Uxnan holds.
  ///
  /// In en, this message translates to:
  /// **'Conversations'**
  String get catalogViewConversations;

  /// Catalog view switch: the agents' own sessions in the folder, outside Uxnan.
  ///
  /// In en, this message translates to:
  /// **'Agent sessions'**
  String get catalogViewSessions;

  /// Hint of the catalog's search field while it lists agent sessions.
  ///
  /// In en, this message translates to:
  /// **'Search agent sessions by title'**
  String get catalogSessionsSearchHint;

  /// Empty state of the catalog's agent-sessions view.
  ///
  /// In en, this message translates to:
  /// **'No agent sessions outside Uxnan in this folder'**
  String get catalogSessionsEmpty;

  /// The PC did not answer the agent-sessions listing.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t list this folder\'s agent sessions'**
  String get catalogSessionsLoadFailed;

  /// Quiet row on the new-conversation screen that opens the catalog's agent-sessions view for the chosen folder.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 agent session in this folder outside Uxnan} other{{count} agent sessions in this folder outside Uxnan}}'**
  String newThreadSessionsLink(int count);

  /// The bridge predates content search.
  ///
  /// In en, this message translates to:
  /// **'Update the bridge on the PC to search what was said. Titles are searched here.'**
  String get catalogContentUnavailable;

  /// Not connected to the PC whose conversations are listed.
  ///
  /// In en, this message translates to:
  /// **'Connect to this PC to search what was said. Titles are searched here.'**
  String get catalogContentOffline;

  /// The bridge refused or failed the search.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t search the PC'**
  String get catalogSearchFailed;

  /// Prefix of a search snippet the person wrote.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get catalogMatchYou;

  /// Section of the new-conversation screen: the latest conversations of the chosen folder.
  ///
  /// In en, this message translates to:
  /// **'Recent in this folder'**
  String get newThreadRecent;

  /// Opens the conversation catalog filtered to the chosen folder's project.
  ///
  /// In en, this message translates to:
  /// **'See all conversations ({count})'**
  String newThreadSeeAll(int count);

  /// Button: start this conversation as the continuation of another one.
  ///
  /// In en, this message translates to:
  /// **'Continue from…'**
  String get newThreadContinueFrom;

  /// Shows which conversation the new one will continue.
  ///
  /// In en, this message translates to:
  /// **'Continues ‘{title}’'**
  String newThreadContinuingFrom(String title);

  /// Title of the sheet that picks the conversation to continue.
  ///
  /// In en, this message translates to:
  /// **'Continue from a conversation'**
  String get newThreadContinueFromPick;

  /// Removes the conversation the new one would continue.
  ///
  /// In en, this message translates to:
  /// **'Start from nothing'**
  String get newThreadContinueFromClear;

  /// Conversation menu item: continue it as a new conversation with another agent.
  ///
  /// In en, this message translates to:
  /// **'Continue with another agent…'**
  String get transferAction;

  /// Title of the sheet that continues a conversation with another agent.
  ///
  /// In en, this message translates to:
  /// **'Continue with another agent'**
  String get transferSheetTitle;

  /// Explains what continuing does.
  ///
  /// In en, this message translates to:
  /// **'A new conversation is made for the agent you pick and carries this one\'s context. This one stays as it is.'**
  String get transferSheetHint;

  /// Section: how the context is carried.
  ///
  /// In en, this message translates to:
  /// **'What to carry over'**
  String get transferStrategy;

  /// Strategy: a budgeted selection prepared by the PC.
  ///
  /// In en, this message translates to:
  /// **'Selected context'**
  String get transferStrategySelection;

  /// Explains the selection strategy.
  ///
  /// In en, this message translates to:
  /// **'The opening request, the latest exchanges in full and older ones shortened — chosen by the PC, never summarized.'**
  String get transferStrategySelectionHint;

  /// Strategy: only a pointer to the original.
  ///
  /// In en, this message translates to:
  /// **'Just a reference'**
  String get transferStrategyReference;

  /// Explains the reference strategy.
  ///
  /// In en, this message translates to:
  /// **'Only the title, the opening request and the last exchange: the new agent starts fresh.'**
  String get transferStrategyReferenceHint;

  /// Strategy: the whole history copied.
  ///
  /// In en, this message translates to:
  /// **'Full copy'**
  String get transferStrategyFork;

  /// Explains the full-copy strategy.
  ///
  /// In en, this message translates to:
  /// **'The whole history is copied into the new conversation, and its agent gets the selected context.'**
  String get transferStrategyForkHint;

  /// Label of the first-message field.
  ///
  /// In en, this message translates to:
  /// **'First message (optional)'**
  String get transferMessage;

  /// Hint of the first-message field.
  ///
  /// In en, this message translates to:
  /// **'Leave it empty to write it in the new conversation'**
  String get transferMessageHint;

  /// Confirms continuing the conversation.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get transferConfirm;

  /// Snackbar when the bridge refused.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t continue the conversation'**
  String get transferFailed;

  /// The bridge predates conversation transfer.
  ///
  /// In en, this message translates to:
  /// **'Update the bridge on the PC to continue conversations with another agent.'**
  String get transferNeedsBridge;

  /// Card at the top of a conversation that continues another one.
  ///
  /// In en, this message translates to:
  /// **'Continued from ‘{title}’'**
  String transferOriginTitle(String title);

  /// What was carried: the original's agent and the context size.
  ///
  /// In en, this message translates to:
  /// **'{agent} · ~{tokens} tokens of context'**
  String transferOriginFacts(String agent, String tokens);

  /// Status: prepared, not sent yet.
  ///
  /// In en, this message translates to:
  /// **'Goes with your first message'**
  String get transferStatusPending;

  /// Status: went with a turn still running.
  ///
  /// In en, this message translates to:
  /// **'Sent — waiting for the agent'**
  String get transferStatusSent;

  /// Status: the agent answered the turn that carried it.
  ///
  /// In en, this message translates to:
  /// **'Delivered'**
  String get transferStatusDelivered;

  /// Status: the PC stopped while it was being delivered.
  ///
  /// In en, this message translates to:
  /// **'Not proven read — goes again with your next message'**
  String get transferStatusUnverifiable;

  /// Opens the conversation this one continues.
  ///
  /// In en, this message translates to:
  /// **'Open the original'**
  String get transferOpenSource;

  /// The conversation this one continues no longer exists.
  ///
  /// In en, this message translates to:
  /// **'The original was deleted'**
  String get transferSourceGone;

  /// Opens the context the agent received.
  ///
  /// In en, this message translates to:
  /// **'See what was carried over'**
  String get transferViewContext;

  /// Title of the sheet showing the carried-over context.
  ///
  /// In en, this message translates to:
  /// **'What the agent received'**
  String get transferContextTitle;

  /// The context could not be read.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t read it from the PC'**
  String get transferContextFailed;

  /// Heading of the conversations that continue this one.
  ///
  /// In en, this message translates to:
  /// **'This conversation goes on'**
  String get continuationsTitle;

  /// One conversation that continues this one.
  ///
  /// In en, this message translates to:
  /// **'{agent} — ‘{title}’'**
  String continuationLine(String agent, String title);

  /// Short label of a strategy segment (fits a phone-wide segmented control).
  ///
  /// In en, this message translates to:
  /// **'Selection'**
  String get transferStrategySelectionShort;

  /// Short label of a strategy segment (fits a phone-wide segmented control).
  ///
  /// In en, this message translates to:
  /// **'Reference'**
  String get transferStrategyReferenceShort;

  /// Short label of a strategy segment (fits a phone-wide segmented control).
  ///
  /// In en, this message translates to:
  /// **'Full copy'**
  String get transferStrategyForkShort;

  /// Accessibility label of an image's chip, inside the composer text or a sent message.
  ///
  /// In en, this message translates to:
  /// **'Image {name}'**
  String attachmentChipImage(String name);

  /// Accessibility label of a file's chip, inside the composer text or a sent message.
  ///
  /// In en, this message translates to:
  /// **'File {name}, {size}'**
  String attachmentChipFile(String name, String size);

  /// Name shown on the chip of a pasted image that has no file name.
  ///
  /// In en, this message translates to:
  /// **'Image'**
  String get attachmentUnnamedImage;

  /// Button in an attachment chip's sheet that takes the image or file out of the message being written.
  ///
  /// In en, this message translates to:
  /// **'Remove from message'**
  String get attachmentRemoveFromMessage;

  /// Tooltip of the Share button on an agent view.
  ///
  /// In en, this message translates to:
  /// **'Share'**
  String get shareAction;

  /// Title of the share sheet.
  ///
  /// In en, this message translates to:
  /// **'Share as a link'**
  String get shareTitle;

  /// Line under the share sheet title.
  ///
  /// In en, this message translates to:
  /// **'End-to-end encrypted on your own relay. Anyone with the link can open it.'**
  String get sharePrivacy;

  /// Label over the link lifetime choice.
  ///
  /// In en, this message translates to:
  /// **'Link works for'**
  String get shareExpiryLabel;

  /// A link lifetime option, in days.
  ///
  /// In en, this message translates to:
  /// **'{days} d'**
  String shareExpiryDays(int days);

  /// The link lifetime option that never expires (until revoked).
  ///
  /// In en, this message translates to:
  /// **'Always'**
  String get shareExpiryNever;

  /// Button that publishes the view as a link.
  ///
  /// In en, this message translates to:
  /// **'Create link'**
  String get shareCreate;

  /// Button label while the bridge publishes.
  ///
  /// In en, this message translates to:
  /// **'Encrypting and uploading…'**
  String get shareCreating;

  /// Button that opens the system share sheet with the link.
  ///
  /// In en, this message translates to:
  /// **'Share link'**
  String get shareSendLink;

  /// Button that copies the link.
  ///
  /// In en, this message translates to:
  /// **'Copy link'**
  String get shareCopy;

  /// Snackbar after copying a link.
  ///
  /// In en, this message translates to:
  /// **'Link copied'**
  String get shareCopied;

  /// Button that takes a link down.
  ///
  /// In en, this message translates to:
  /// **'Revoke'**
  String get shareRevoke;

  /// Snackbar after revoking a link.
  ///
  /// In en, this message translates to:
  /// **'Link revoked: it no longer opens.'**
  String get shareRevoked;

  /// Title of the revoke confirmation.
  ///
  /// In en, this message translates to:
  /// **'Revoke this link?'**
  String get shareRevokeConfirmTitle;

  /// Body of the revoke confirmation.
  ///
  /// In en, this message translates to:
  /// **'It stops opening for everyone who has it. This cannot be undone.'**
  String get shareRevokeConfirmBody;

  /// Shown when the PC has no relay.
  ///
  /// In en, this message translates to:
  /// **'Shared links live on your PC\'s relay. Set it up in the PC\'s Remote access first.'**
  String get shareNeedsRelay;

  /// Shown when the relay Worker is too old.
  ///
  /// In en, this message translates to:
  /// **'Your PC\'s relay predates shared links. Update it in the PC\'s Remote access.'**
  String get shareNeedsUpdate;

  /// Shown when the phone is not connected or the bridge cannot share.
  ///
  /// In en, this message translates to:
  /// **'Connect to the PC to share links.'**
  String get shareUnavailable;

  /// Button that shares the page as a single HTML file.
  ///
  /// In en, this message translates to:
  /// **'Export as HTML file'**
  String get shareExport;

  /// Line under the export button.
  ///
  /// In en, this message translates to:
  /// **'One self-contained file that opens in any browser, no relay needed.'**
  String get shareExportHint;

  /// Snackbar when exporting fails.
  ///
  /// In en, this message translates to:
  /// **'The file could not be exported.'**
  String get shareExportFailed;

  /// Snackbar when a share action got no answer.
  ///
  /// In en, this message translates to:
  /// **'The PC did not answer. Try again.'**
  String get shareNoAnswer;

  /// Shown instead of a link the bridge can no longer rebuild.
  ///
  /// In en, this message translates to:
  /// **'This phone\'s PC can no longer show this link.'**
  String get shareLinkLost;

  /// A link that never expires.
  ///
  /// In en, this message translates to:
  /// **'No expiry'**
  String get shareNoExpiry;

  /// Time left on a link.
  ///
  /// In en, this message translates to:
  /// **'Expires in under an hour'**
  String get shareExpiresSoon;

  /// Time left on a link, in hours.
  ///
  /// In en, this message translates to:
  /// **'Expires in {hours} h'**
  String shareExpiresHours(int hours);

  /// Time left on a link, in days.
  ///
  /// In en, this message translates to:
  /// **'Expires in {days} days'**
  String shareExpiresDays(int days);

  /// Section title on the PC's details.
  ///
  /// In en, this message translates to:
  /// **'Shared links'**
  String get sharedLinksTitle;

  /// Shown when the PC has no shared links.
  ///
  /// In en, this message translates to:
  /// **'No shared links. Use Share on an agent view.'**
  String get sharedLinksEmpty;

  /// Switch title.
  ///
  /// In en, this message translates to:
  /// **'Let agents publish links'**
  String get sharedLinksAgentTitle;

  /// Switch subtitle.
  ///
  /// In en, this message translates to:
  /// **'An agent can then publish a page as a link when you ask it to. Off by default.'**
  String get sharedLinksAgentSubtitle;

  /// Shared links: title of the PC's default lifetime for a new link.
  ///
  /// In en, this message translates to:
  /// **'New links work for'**
  String get sharedLinksLifetimeTitle;

  /// Shared links: explains the default lifetime.
  ///
  /// In en, this message translates to:
  /// **'Where every new link starts, whoever makes it — this phone, Uxnan Desktop, the bridge\'s command line or an agent. You can still pick another lifetime for each link.'**
  String get sharedLinksLifetimeSubtitle;

  /// Marks a link an agent published.
  ///
  /// In en, this message translates to:
  /// **'by an agent'**
  String get shareByAgent;

  /// Kind of a shared page.
  ///
  /// In en, this message translates to:
  /// **'Agent view'**
  String get shareKindView;

  /// Kind of a shared page.
  ///
  /// In en, this message translates to:
  /// **'HTML'**
  String get shareKindHtml;

  /// Kind of a shared page.
  ///
  /// In en, this message translates to:
  /// **'Markdown'**
  String get shareKindMarkdown;

  /// Title of the screen that explains why the phone can or cannot reach a PC, with its redacted connection log.
  ///
  /// In en, this message translates to:
  /// **'Connection details'**
  String get connectionDetailsTitle;

  /// Link that opens the connection details / troubleshooting screen of a PC.
  ///
  /// In en, this message translates to:
  /// **'Connection details'**
  String get connectionDetailsOpen;

  /// Section label above the rule-based diagnosis of the connection.
  ///
  /// In en, this message translates to:
  /// **'Likely cause'**
  String get connectionDetailsCause;

  /// Shown instead of the event list when the log has no entries for this PC.
  ///
  /// In en, this message translates to:
  /// **'Nothing has been recorded for this PC yet.'**
  String get connectionDetailsNoEvents;

  /// Note under the event list explaining what the connection log contains.
  ///
  /// In en, this message translates to:
  /// **'The log keeps only routes, outcomes and timings — never addresses, keys, pairing codes or messages.'**
  String get connectionDetailsPrivacy;

  /// Action that copies the redacted connection log to the clipboard for support.
  ///
  /// In en, this message translates to:
  /// **'Copy log'**
  String get connectionDetailsCopy;

  /// Snackbar after copying the connection log.
  ///
  /// In en, this message translates to:
  /// **'Connection log copied'**
  String get connectionDetailsCopied;

  /// Section label above the fixed list of connection checks.
  ///
  /// In en, this message translates to:
  /// **'Checks'**
  String get connectionDetailsChecks;

  /// Button that runs every connection check again.
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get connectionChecksRun;

  /// Shown while the connection checks run (button label and a running check's line).
  ///
  /// In en, this message translates to:
  /// **'Checking…'**
  String get connectionChecksRunning;

  /// Line of a connection check waiting for an earlier one.
  ///
  /// In en, this message translates to:
  /// **'Waiting'**
  String get connectionChecksPending;

  /// Summary when no connection check failed or warned.
  ///
  /// In en, this message translates to:
  /// **'Everything checks out'**
  String get connectionChecksAllPassed;

  /// Summary: how many connection checks failed.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 problem} other{{count} problems}}'**
  String connectionChecksProblems(int count);

  /// Summary: how many connection checks passed with a warning.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 to review} other{{count} to review}}'**
  String connectionChecksWarnings(int count);

  /// Note under the connection checks.
  ///
  /// In en, this message translates to:
  /// **'Each route is tried without interrupting the session in use.'**
  String get connectionChecksHint;

  /// Connection check: which network the phone is on.
  ///
  /// In en, this message translates to:
  /// **'This phone\'s network'**
  String get connectionCheckNetwork;

  /// Connection check: the PC's address on the local network.
  ///
  /// In en, this message translates to:
  /// **'Local network'**
  String get connectionCheckLan;

  /// Connection check: the PC's address on the user's Tailscale tailnet.
  ///
  /// In en, this message translates to:
  /// **'Tailscale'**
  String get connectionCheckTailscale;

  /// Connection check: the user's own relay.
  ///
  /// In en, this message translates to:
  /// **'Relay'**
  String get connectionCheckRelay;

  /// Connection check: the end-to-end encrypted session with the PC.
  ///
  /// In en, this message translates to:
  /// **'Secure session'**
  String get connectionCheckSession;

  /// Connection check: how long a request to the bridge takes to come back.
  ///
  /// In en, this message translates to:
  /// **'Round trip'**
  String get connectionCheckRoundTrip;

  /// Connection check: the PC's bridge version.
  ///
  /// In en, this message translates to:
  /// **'Bridge version'**
  String get connectionCheckBridge;

  /// Connection check: whether the PC can notify this phone.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get connectionCheckNotifications;

  /// Accessibility label of a passed connection check's mark.
  ///
  /// In en, this message translates to:
  /// **'Passed'**
  String get connectionCheckPassed;

  /// Accessibility label of a connection check that passed with a warning.
  ///
  /// In en, this message translates to:
  /// **'Worth a look'**
  String get connectionCheckWarning;

  /// Accessibility label of a failed connection check's mark.
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get connectionCheckFailed;

  /// Accessibility label of a skipped connection check's mark.
  ///
  /// In en, this message translates to:
  /// **'Not applicable'**
  String get connectionCheckSkipped;

  /// A route check's line when the session runs over that route.
  ///
  /// In en, this message translates to:
  /// **'In use · {detail}'**
  String connectionCheckInUse(String detail);

  /// Network check: on a Wi-Fi.
  ///
  /// In en, this message translates to:
  /// **'Wi-Fi'**
  String get connectionNoteWifi;

  /// Network check: on a wired network.
  ///
  /// In en, this message translates to:
  /// **'Ethernet'**
  String get connectionNoteEthernet;

  /// Network check: on mobile data only.
  ///
  /// In en, this message translates to:
  /// **'Mobile data'**
  String get connectionNoteCellular;

  /// Network check: on another kind of link.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get connectionNoteOtherNetwork;

  /// Network check: no network at all.
  ///
  /// In en, this message translates to:
  /// **'No network'**
  String get connectionNoteNoNetwork;

  /// A route or the relay answered.
  ///
  /// In en, this message translates to:
  /// **'Answered in {ms} ms'**
  String connectionNoteAnswered(int ms);

  /// A route check when the PC has no address on it.
  ///
  /// In en, this message translates to:
  /// **'No address on this route'**
  String get connectionNoteNoAddress;

  /// A route check when the address refused the connection.
  ///
  /// In en, this message translates to:
  /// **'Nothing listening — is the bridge running?'**
  String get connectionNoteRefused;

  /// A route check when nothing answered.
  ///
  /// In en, this message translates to:
  /// **'No answer from this network'**
  String get connectionNoteNoAnswer;

  /// A route check when the address's name could not be resolved.
  ///
  /// In en, this message translates to:
  /// **'Address not found'**
  String get connectionNoteLookupFailed;

  /// Relay check when the PC has no relay.
  ///
  /// In en, this message translates to:
  /// **'Remote access isn\'t set up'**
  String get connectionNoteRelayNotSetUp;

  /// Relay check when the PC's relay is switched off.
  ///
  /// In en, this message translates to:
  /// **'Remote access is off on the PC'**
  String get connectionNoteRelayOff;

  /// Relay check when the relay answers but the PC's bridge is not on it.
  ///
  /// In en, this message translates to:
  /// **'Up, but the PC isn\'t connected to it'**
  String get connectionNoteRelayPcAway;

  /// Relay check when the relay did not answer.
  ///
  /// In en, this message translates to:
  /// **'No answer'**
  String get connectionNoteRelayUnreachable;

  /// Relay check when the relay speaks another protocol version.
  ///
  /// In en, this message translates to:
  /// **'Needs an update from the PC'**
  String get connectionNoteRelayOutdated;

  /// Session check: the session is held over a route (LAN, Tailscale, Relay).
  ///
  /// In en, this message translates to:
  /// **'End-to-end encrypted · {route}'**
  String connectionNoteSecured(String route);

  /// Session check skipped because another PC's session is live.
  ///
  /// In en, this message translates to:
  /// **'Not tried: it would end the session with another PC'**
  String get connectionNoteOtherPcLive;

  /// Session check when there was no route at all.
  ///
  /// In en, this message translates to:
  /// **'Nothing answered and remote access is off'**
  String get connectionNoteNoRoute;

  /// Session check failure, with a short lowercase reason.
  ///
  /// In en, this message translates to:
  /// **'Failed: {reason}'**
  String connectionNoteSessionFailed(String reason);

  /// Round-trip check result.
  ///
  /// In en, this message translates to:
  /// **'{ms} ms there and back'**
  String connectionNoteRoundTrip(int ms);

  /// Round-trip check result when slow.
  ///
  /// In en, this message translates to:
  /// **'Slow: {ms} ms there and back'**
  String connectionNoteSlowRoundTrip(int ms);

  /// Round-trip check when the bridge did not answer.
  ///
  /// In en, this message translates to:
  /// **'No answer; reconnecting'**
  String get connectionNoteNoReply;

  /// Bridge check: the bridge is up to date.
  ///
  /// In en, this message translates to:
  /// **'{version} · up to date'**
  String connectionNoteUpToDate(String version);

  /// Bridge check: an update is available.
  ///
  /// In en, this message translates to:
  /// **'{version} · {latest} available'**
  String connectionNoteUpdateAvailable(String version, String latest);

  /// Bridge check: the bridge is updating itself.
  ///
  /// In en, this message translates to:
  /// **'Updating to {latest}'**
  String connectionNoteUpdating(String latest);

  /// Bridge check: the last update failed.
  ///
  /// In en, this message translates to:
  /// **'{version} · the last update failed'**
  String connectionNoteUpdateFailed(String version);

  /// Bridge check: the bridge predates updating itself.
  ///
  /// In en, this message translates to:
  /// **'{version} · update it on the PC'**
  String connectionNoteUpdateOnPc(String version);

  /// Bridge check: the secure protocol versions differ.
  ///
  /// In en, this message translates to:
  /// **'This app and the bridge speak different versions'**
  String get connectionNoteIncompatible;

  /// Bridge check: the bridge did not report a version.
  ///
  /// In en, this message translates to:
  /// **'The bridge didn\'t say'**
  String get connectionNoteVersionUnknown;

  /// Notifications check: this build has no push service.
  ///
  /// In en, this message translates to:
  /// **'Not available in this build'**
  String get connectionNotePushUnavailable;

  /// Notifications check: no push token.
  ///
  /// In en, this message translates to:
  /// **'This phone has no push token yet'**
  String get connectionNoteNoPushToken;

  /// Notifications check passed.
  ///
  /// In en, this message translates to:
  /// **'The PC can notify this phone'**
  String get connectionNotePushRegistered;

  /// Notifications check: the token was not registered yet.
  ///
  /// In en, this message translates to:
  /// **'Not registered with the PC yet'**
  String get connectionNotePushNotRegistered;

  /// Notifications check: the PC has no push gateway configured.
  ///
  /// In en, this message translates to:
  /// **'The PC has no push gateway'**
  String get connectionNotePushNoGateway;

  /// Notifications check: background push is off on the PC.
  ///
  /// In en, this message translates to:
  /// **'Turned off on the PC'**
  String get connectionNotePushOffOnPc;

  /// Notifications check: the PC will not push for another reason.
  ///
  /// In en, this message translates to:
  /// **'The PC won\'t send them'**
  String get connectionNotePushOff;

  /// A check that runs over the session, when there is none.
  ///
  /// In en, this message translates to:
  /// **'Needs a secure session'**
  String get connectionNoteNeedsSession;

  /// Title of the connection log screen and of the row that opens it.
  ///
  /// In en, this message translates to:
  /// **'Connection log'**
  String get connectionLogTitle;

  /// Subtitle of the row that opens the connection log.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =0{Nothing recorded yet} =1{1 event, newest first} other{{count} events, newest first}}'**
  String connectionLogCount(int count);

  /// Filter chip: only the log entries that record a failure.
  ///
  /// In en, this message translates to:
  /// **'Problems'**
  String get connectionLogProblems;

  /// Action that shares the redacted connection log.
  ///
  /// In en, this message translates to:
  /// **'Share log'**
  String get connectionLogShare;

  /// Shown when the log's filters hide every entry.
  ///
  /// In en, this message translates to:
  /// **'No events match these filters.'**
  String get connectionLogNoMatch;

  /// Diagnosis title when the phone is connected to the PC.
  ///
  /// In en, this message translates to:
  /// **'Connected'**
  String get connectionCauseConnectedTitle;

  /// Diagnosis body when connected.
  ///
  /// In en, this message translates to:
  /// **'This phone is connected to the PC. Nothing needs fixing.'**
  String get connectionCauseConnectedBody;

  /// Diagnosis title when the log holds no attempt.
  ///
  /// In en, this message translates to:
  /// **'Nothing to report yet'**
  String get connectionCauseNoAttemptsTitle;

  /// Diagnosis body when the log holds no attempt.
  ///
  /// In en, this message translates to:
  /// **'The phone hasn\'t tried to reach this PC since the log began. Tap Check again to try now.'**
  String get connectionCauseNoAttemptsBody;

  /// Diagnosis title: bridge and app speak different protocol versions.
  ///
  /// In en, this message translates to:
  /// **'The versions don\'t match'**
  String get connectionCauseIncompatibleTitle;

  /// Diagnosis body for incompatible versions.
  ///
  /// In en, this message translates to:
  /// **'The PC\'s bridge and this app speak different versions. Update both to the latest version.'**
  String get connectionCauseIncompatibleBody;

  /// Diagnosis title: the PC no longer trusts this phone.
  ///
  /// In en, this message translates to:
  /// **'This phone was removed from the PC'**
  String get connectionCausePhoneRemovedTitle;

  /// Diagnosis body when the phone is no longer trusted.
  ///
  /// In en, this message translates to:
  /// **'The PC no longer trusts this phone: it was removed from the PC\'s paired devices, or the PC was set up again. Pair this phone again from the PC.'**
  String get connectionCausePhoneRemovedBody;

  /// Diagnosis title: phone and PC clocks too far apart.
  ///
  /// In en, this message translates to:
  /// **'The clocks don\'t agree'**
  String get connectionCauseClockTitle;

  /// Diagnosis body for clock skew.
  ///
  /// In en, this message translates to:
  /// **'This phone\'s clock and the PC\'s are too far apart for a secure connection. Turn on automatic date and time on both.'**
  String get connectionCauseClockBody;

  /// Diagnosis title: a different device answered at the PC's address.
  ///
  /// In en, this message translates to:
  /// **'Another device answered'**
  String get connectionCauseOtherDeviceTitle;

  /// Diagnosis body when another device answered.
  ///
  /// In en, this message translates to:
  /// **'A different device now uses the PC\'s network address. Open Uxnan on the PC so the phone learns where it is now, or pair again.'**
  String get connectionCauseOtherDeviceBody;

  /// Diagnosis title: too many phones connected through the relay.
  ///
  /// In en, this message translates to:
  /// **'Your relay is full'**
  String get connectionCauseRelayFullTitle;

  /// Diagnosis body for a full relay.
  ///
  /// In en, this message translates to:
  /// **'Your relay already has as many phones connected as it allows. Disconnect another phone and try again.'**
  String get connectionCauseRelayFullBody;

  /// Diagnosis title: relay works but the PC's bridge isn't connected to it.
  ///
  /// In en, this message translates to:
  /// **'Your PC is offline'**
  String get connectionCausePcOfflineTitle;

  /// Diagnosis body for an offline PC.
  ///
  /// In en, this message translates to:
  /// **'Your relay is working, but the PC\'s bridge isn\'t connected to it. Check that the PC is on and awake and that Uxnan\'s bridge is running.'**
  String get connectionCausePcOfflineBody;

  /// Diagnosis title: PC seen on the Wi-Fi but unreachable.
  ///
  /// In en, this message translates to:
  /// **'This Wi-Fi keeps devices apart'**
  String get connectionCauseSameNetworkTitle;

  /// Diagnosis body for device isolation on the same Wi-Fi.
  ///
  /// In en, this message translates to:
  /// **'The PC is on this Wi-Fi, but the network doesn\'t let the phone reach it — guest networks and some routers isolate devices. Use another network, or turn on remote access on the PC.'**
  String get connectionCauseSameNetworkBody;

  /// Diagnosis title: the PC answered but nothing listens for Uxnan.
  ///
  /// In en, this message translates to:
  /// **'The bridge isn\'t running'**
  String get connectionCauseBridgeStoppedTitle;

  /// Diagnosis body when the bridge is not listening.
  ///
  /// In en, this message translates to:
  /// **'The PC answered, but nothing is listening for Uxnan there. Start Uxnan\'s bridge on the PC, or open Uxnan Desktop.'**
  String get connectionCauseBridgeStoppedBody;

  /// Diagnosis title: phone and PC on different networks with no relay.
  ///
  /// In en, this message translates to:
  /// **'Different networks'**
  String get connectionCauseDifferentNetworksTitle;

  /// Diagnosis body for different networks without remote access.
  ///
  /// In en, this message translates to:
  /// **'Your phone and PC are on different networks and remote access is off. Join the PC\'s Wi-Fi, or turn on remote access on the PC.'**
  String get connectionCauseDifferentNetworksBody;

  /// Diagnosis title: neither the PC nor the relay could be reached.
  ///
  /// In en, this message translates to:
  /// **'This phone seems offline'**
  String get connectionCausePhoneOfflineTitle;

  /// Diagnosis body when the phone seems offline.
  ///
  /// In en, this message translates to:
  /// **'Neither the PC nor your relay could be reached. Check that this phone is connected to the internet.'**
  String get connectionCausePhoneOfflineBody;

  /// Diagnosis title: the PC did not answer in time.
  ///
  /// In en, this message translates to:
  /// **'Your PC didn\'t answer'**
  String get connectionCausePcUnreachableTitle;

  /// Diagnosis body when the PC did not answer.
  ///
  /// In en, this message translates to:
  /// **'The PC may be asleep, off, or on a network this phone can\'t reach. Wake it and try again.'**
  String get connectionCausePcUnreachableBody;

  /// Diagnosis title when the log does not point at one reason.
  ///
  /// In en, this message translates to:
  /// **'No clear cause'**
  String get connectionCauseUnknownTitle;

  /// Diagnosis body when the cause is unclear.
  ///
  /// In en, this message translates to:
  /// **'The recent attempts don\'t point at one reason. Try again, and copy the log if it keeps failing.'**
  String get connectionCauseUnknownBody;

  /// Connection log event: the app came back to the foreground while disconnected.
  ///
  /// In en, this message translates to:
  /// **'App opened again'**
  String get connectionEventAppResumed;

  /// Connection log event: the phone's network changed.
  ///
  /// In en, this message translates to:
  /// **'Network changed'**
  String get connectionEventNetworkChanged;

  /// Connection log event: the person asked to retry.
  ///
  /// In en, this message translates to:
  /// **'Retry requested'**
  String get connectionEventRetryRequested;

  /// Connection log event: a direct address of the PC was dialed over a route (LAN / Tailscale).
  ///
  /// In en, this message translates to:
  /// **'Direct address · {route}'**
  String connectionEventDial(String route);

  /// Connection log event: the PC announced itself on the phone's network.
  ///
  /// In en, this message translates to:
  /// **'PC seen on this network'**
  String get connectionEventNearby;

  /// Connection log event: the end-to-end handshake over a route.
  ///
  /// In en, this message translates to:
  /// **'Security check · {route}'**
  String connectionEventHandshake(String route);

  /// Connection log event: the user's relay was asked to connect the phone.
  ///
  /// In en, this message translates to:
  /// **'Relay'**
  String get connectionEventRelay;

  /// Connection log event: nothing else to try (no direct answer, no relay).
  ///
  /// In en, this message translates to:
  /// **'No route left to try'**
  String get connectionEventNoRoute;

  /// Connection log event: the session is live over a route.
  ///
  /// In en, this message translates to:
  /// **'Connected · {route}'**
  String connectionEventConnected(String route);

  /// Connection log event: a live session dropped.
  ///
  /// In en, this message translates to:
  /// **'Connection lost'**
  String get connectionEventLost;

  /// Connection log event: next reconnection attempt scheduled.
  ///
  /// In en, this message translates to:
  /// **'Retry {attempt} of {max} in {wait}'**
  String connectionEventRetry(int attempt, int max, String wait);

  /// Connection log event: reconnection attempts ran out.
  ///
  /// In en, this message translates to:
  /// **'Stopped retrying'**
  String get connectionEventGaveUp;

  /// Connection log outcome of a step that succeeded.
  ///
  /// In en, this message translates to:
  /// **'ok'**
  String get connectionOutcomeOk;

  /// Connection log reason.
  ///
  /// In en, this message translates to:
  /// **'timed out'**
  String get connectionReasonTimeout;

  /// Connection log reason: nothing listens at the address.
  ///
  /// In en, this message translates to:
  /// **'refused'**
  String get connectionReasonRefused;

  /// Connection log reason.
  ///
  /// In en, this message translates to:
  /// **'unreachable'**
  String get connectionReasonUnreachable;

  /// Connection log reason: the address's name could not be resolved.
  ///
  /// In en, this message translates to:
  /// **'name not found'**
  String get connectionReasonLookupFailed;

  /// Connection log reason: the other end closed the socket.
  ///
  /// In en, this message translates to:
  /// **'closed'**
  String get connectionReasonClosed;

  /// Connection log reason: the PC closed the connection during the handshake.
  ///
  /// In en, this message translates to:
  /// **'PC closed the connection'**
  String get connectionReasonClosedDuringHandshake;

  /// Connection log reason: the device that answered is not the paired PC.
  ///
  /// In en, this message translates to:
  /// **'not this PC'**
  String get connectionReasonIdentityMismatch;

  /// Connection log reason: the handshake expired (clock skew).
  ///
  /// In en, this message translates to:
  /// **'clocks disagree'**
  String get connectionReasonClockSkew;

  /// Connection log reason.
  ///
  /// In en, this message translates to:
  /// **'version mismatch'**
  String get connectionReasonIncompatible;

  /// Connection log reason: the relay or bridge does not trust this phone.
  ///
  /// In en, this message translates to:
  /// **'phone not paired'**
  String get connectionReasonNotPaired;

  /// Connection log reason: the PC's bridge is not on the relay.
  ///
  /// In en, this message translates to:
  /// **'PC offline'**
  String get connectionReasonPcOffline;

  /// Connection log reason.
  ///
  /// In en, this message translates to:
  /// **'relay full'**
  String get connectionReasonRelayFull;

  /// Connection log reason.
  ///
  /// In en, this message translates to:
  /// **'relay unreachable'**
  String get connectionReasonRelayUnreachable;

  /// Connection log reason when no more specific one is known.
  ///
  /// In en, this message translates to:
  /// **'failed'**
  String get connectionReasonFailed;

  /// Header of the card under a turn's answer that lists the files the turn changed.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 file changed} other{{count} files changed}}'**
  String turnChangesSummary(int count);

  /// Button that opens the diff of what a turn changed.
  ///
  /// In en, this message translates to:
  /// **'Review'**
  String get turnChangesReview;

  /// Button that puts back the files a turn changed.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get turnChangesUndo;

  /// Shown on a turn whose file changes were undone.
  ///
  /// In en, this message translates to:
  /// **'Changes undone'**
  String get turnChangesUndone;

  /// Title of the sheet with a turn's diff.
  ///
  /// In en, this message translates to:
  /// **'Changes in this turn'**
  String get turnChangesTitle;

  /// Note in the turn diff sheet when two conversations changed the same repository at once.
  ///
  /// In en, this message translates to:
  /// **'Another conversation worked in this folder at the same time; its edits may be included.'**
  String get turnChangesOverlapped;

  /// Note when the turn's diff was cut.
  ///
  /// In en, this message translates to:
  /// **'The diff is too large to show whole; it stops at a file.'**
  String get turnChangesTruncated;

  /// Shown when the turn's diff could not be read.
  ///
  /// In en, this message translates to:
  /// **'Could not read this turn\'s changes: {reason}'**
  String turnChangesLoadFailed(String reason);

  /// Title of the dialog that confirms undoing a turn's changes.
  ///
  /// In en, this message translates to:
  /// **'Undo this turn\'s changes?'**
  String get turnUndoTitle;

  /// Body of the undo confirmation.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{The file this turn changed goes back to how it was before the turn. Nothing else in the folder is touched.} other{The {count} files this turn changed go back to how they were before the turn. Nothing else in the folder is touched.}}'**
  String turnUndoBody(int count);

  /// Extra warning in the undo confirmation.
  ///
  /// In en, this message translates to:
  /// **'Another conversation worked here at the same time, so its edits to these files are undone too.'**
  String get turnUndoOverlapped;

  /// Confirm button of the undo dialog.
  ///
  /// In en, this message translates to:
  /// **'Undo changes'**
  String get turnUndoConfirm;

  /// Shown when undo was refused because files changed since.
  ///
  /// In en, this message translates to:
  /// **'Nothing was undone: {files} changed after this turn ended.'**
  String turnUndoConflicts(String files);

  /// Shown when the undo request failed.
  ///
  /// In en, this message translates to:
  /// **'Could not undo: {reason}'**
  String turnUndoFailed(String reason);

  /// Title of the card on a turn that ended on the agent's usage limit.
  ///
  /// In en, this message translates to:
  /// **'{agent} reached its usage limit'**
  String turnLimitTitle(String agent);

  /// When the usage limit resets: a countdown and the clock time.
  ///
  /// In en, this message translates to:
  /// **'The limit resets in {time} ({at}).'**
  String turnLimitResets(String time, String at);

  /// The usage limit's reset time already passed.
  ///
  /// In en, this message translates to:
  /// **'The limit should have reset by now.'**
  String get turnLimitResetPassed;

  /// The agent gave no reset time.
  ///
  /// In en, this message translates to:
  /// **'It did not say when the limit resets.'**
  String get turnLimitResetUnknown;

  /// A continuation after the reset is scheduled.
  ///
  /// In en, this message translates to:
  /// **'This conversation continues by itself in {time}.'**
  String turnLimitScheduled(String time);

  /// Button: continue the conversation with another agent now.
  ///
  /// In en, this message translates to:
  /// **'Continue with another agent'**
  String get turnLimitContinueOther;

  /// Button: the PC continues the conversation when the limit resets.
  ///
  /// In en, this message translates to:
  /// **'Continue when it resets'**
  String get turnLimitContinueAtReset;

  /// Button: cancel the scheduled continuation.
  ///
  /// In en, this message translates to:
  /// **'Don\'t continue'**
  String get turnLimitCancel;

  /// Shown when scheduling or cancelling the continuation failed.
  ///
  /// In en, this message translates to:
  /// **'Could not change that: {reason}'**
  String turnLimitActionFailed(String reason);
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'es'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'es':
      return AppLocalizationsEs();
  }

  throw FlutterError(
      'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
      'an issue with the localizations generation tool. Please file an issue '
      'on GitHub with a reproducible sample app and the gen-l10n configuration '
      'that was used.');
}
