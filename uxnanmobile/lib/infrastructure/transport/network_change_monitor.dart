import 'dart:async';

import 'package:collection/collection.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:uxnan/domain/enums/phone_network.dart';

/// Tells the session when the phone moved to another network (joined a Wi-Fi,
/// left it for mobile data, …), so it can look for a better path to the PC
/// than the one it holds (`SessionCoordinator.handleNetworkChange`), and says
/// whether it is on a local network at all — the only kind on which a PC can
/// be looked for by mDNS (`DirectTransportSelector`) — and which kind of
/// network that is, for the connection checks.
abstract class NetworkChangeMonitor {
  /// One event per settled change of the phone's networks. Never emits for
  /// the network the phone is on when listening starts, nor for losing every
  /// network (nothing new can be reached then; the live session's heartbeat
  /// notices the loss on its own).
  Stream<void> get changes;

  /// Whether the phone is on a Wi-Fi or Ethernet network right now — a
  /// network a PC could share with it. False on cellular alone (a VPN over
  /// it included), offline, or when the platform cannot say.
  Future<bool> isOnLocalNetwork();

  /// The kind of network the phone is on right now: a local one (Wi-Fi,
  /// Ethernet) wins over mobile data, which wins over any other link.
  /// [PhoneNetwork.none] when there is none, or when the platform cannot say.
  Future<PhoneNetwork> currentNetwork();
}

/// [NetworkChangeMonitor] over `connectivity_plus`.
///
/// The platforms report every step of a switch — Android sends a burst of
/// capability updates as a Wi-Fi comes up — so a change is reported once the
/// set of network kinds has held still for [settle]. That also gives a newly
/// joined Wi-Fi time to hand the phone an address before anything is dialed
/// on it.
class ConnectivityNetworkChangeMonitor implements NetworkChangeMonitor {
  /// Creates a monitor. [onChanged] and [current] default to the platform's
  /// `Connectivity`; tests inject their own.
  ConnectivityNetworkChangeMonitor({
    Stream<List<ConnectivityResult>> Function()? onChanged,
    Future<List<ConnectivityResult>> Function()? current,
    Duration settle = const Duration(seconds: 2),
  })  : _onChanged = onChanged ?? (() => Connectivity().onConnectivityChanged),
        _current = current ?? (() => Connectivity().checkConnectivity()),
        _settle = settle;

  final Stream<List<ConnectivityResult>> Function() _onChanged;
  final Future<List<ConnectivityResult>> Function() _current;
  final Duration _settle;

  late final StreamController<void> _controller =
      StreamController<void>.broadcast(onListen: _start, onCancel: _stop);
  StreamSubscription<List<ConnectivityResult>>? _subscription;
  Timer? _settleTimer;
  Set<ConnectivityResult>? _last;

  @override
  Stream<void> get changes => _controller.stream;

  @override
  Future<bool> isOnLocalNetwork() async => (await currentNetwork()).isLocal;

  @override
  Future<PhoneNetwork> currentNetwork() async {
    final List<ConnectivityResult> results;
    try {
      results = await _current();
    } on Object {
      return PhoneNetwork.none;
    }
    if (results.contains(ConnectivityResult.wifi)) return PhoneNetwork.wifi;
    if (results.contains(ConnectivityResult.ethernet)) {
      return PhoneNetwork.ethernet;
    }
    if (results.contains(ConnectivityResult.mobile)) {
      return PhoneNetwork.cellular;
    }
    if (results.every((r) => r == ConnectivityResult.none)) {
      return PhoneNetwork.none;
    }
    return PhoneNetwork.other;
  }

  Future<void> _start() async {
    try {
      // The network the phone is on now is the baseline, not a change: the
      // platforms replay it to a new listener.
      _last ??= (await _current()).toSet();
    } on Object {
      // No baseline: the first report becomes it.
    }
    if (!_controller.hasListener) return;
    _subscription = _onChanged().listen(_onResults, onError: (Object _) {});
  }

  void _onResults(List<ConnectivityResult> results) {
    final next = results.toSet();
    final last = _last;
    _last = next;
    if (last == null ||
        const SetEquality<ConnectivityResult>().equals(last, next)) {
      return;
    }
    _settleTimer?.cancel();
    _settleTimer = Timer(_settle, () {
      final settled = _last;
      if (settled == null || _isOffline(settled)) return;
      if (!_controller.isClosed) _controller.add(null);
    });
  }

  static bool _isOffline(Set<ConnectivityResult> results) =>
      results.isEmpty || results.every((r) => r == ConnectivityResult.none);

  Future<void> _stop() async {
    _settleTimer?.cancel();
    _settleTimer = null;
    await _subscription?.cancel();
    _subscription = null;
  }
}
