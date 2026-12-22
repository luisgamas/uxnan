import 'package:equatable/equatable.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';

/// An agent CLI's own version on the PC and the update it can take
/// (`AgentUpdate`, architecture/02a §5.8.17). The bridge owns it: it reads the
/// versions, updates the CLI the way it was installed and tells every client;
/// the phone only shows it and asks. Its phases and failures are the ones of
/// the bridge's own update.
class AgentUpdate extends Equatable {
  /// Creates an [AgentUpdate].
  const AgentUpdate({
    required this.installedVersion,
    required this.available,
    required this.canApply,
    this.phase = BridgeUpdatePhase.idle,
    this.latestVersion,
    this.failure,
  });

  /// Parses the wire object; `null` when it is absent or malformed.
  static AgentUpdate? fromJson(Object? json) {
    if (json is! Map) return null;
    final installed = json['installedVersion'];
    if (installed is! String) return null;
    final latest = json['latestVersion'];
    return AgentUpdate(
      installedVersion: installed,
      latestVersion: latest is String ? latest : null,
      available: json['available'] == true,
      canApply: json['canApply'] == true,
      phase: BridgeUpdatePhase.fromWire(json['phase']),
      failure: BridgeUpdateFailure.fromJson(json['failure']),
    );
  }

  /// The version installed on the PC.
  final String installedVersion;

  /// The newest published version, once the bridge knows it.
  final String? latestVersion;

  /// [latestVersion] is newer than [installedVersion].
  final bool available;

  /// The bridge can update this install; otherwise it is updated on the PC.
  final bool canApply;

  /// Where an update stands.
  final BridgeUpdatePhase phase;

  /// Why the last attempt failed, while [phase] is `failed`.
  final BridgeUpdateFailure? failure;

  @override
  List<Object?> get props => [
        installedVersion,
        latestVersion,
        available,
        canApply,
        phase,
        failure,
      ];
}
