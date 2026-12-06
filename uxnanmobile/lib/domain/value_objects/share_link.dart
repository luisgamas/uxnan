import 'package:equatable/equatable.dart';

/// Whether the PC's bridge can publish shared links right now
/// (`ShareAvailability`, architecture/02a §5.10.4).
enum ShareAvailability {
  /// Its relay Worker serves shared links.
  ready,

  /// No relay is set up: shared links live on the same Worker.
  noRelay,

  /// The Worker in the account predates shared links: update the relay.
  updateNeeded;

  /// Parses the wire value; anything unknown reads as [noRelay].
  static ShareAvailability fromWire(Object? value) => switch (value) {
        'ready' => ready,
        'update-needed' => updateNeeded,
        _ => noRelay,
      };
}

/// How the shared page was made: an agent view, an HTML or a Markdown file.
enum ShareKind {
  /// An agent view.
  view,

  /// An HTML file, shared as written.
  html,

  /// A Markdown file, rendered by the bridge.
  markdown;

  /// Parses the wire value; anything unknown reads as [html].
  static ShareKind fromWire(Object? value) => switch (value) {
        'view' => view,
        'markdown' => markdown,
        _ => html,
      };
}

/// One shared link as the PC's bridge reports it (`ShareRecord`). Times are
/// ages, never timestamps: the two clocks never agree.
class ShareLink extends Equatable {
  /// Creates a [ShareLink].
  const ShareLink({
    required this.shareId,
    required this.title,
    required this.kind,
    required this.revision,
    required this.bytes,
    required this.byAgent,
    this.url,
    this.viewId,
    this.expiresIn,
  });

  /// Parses the wire object; `null` when it is malformed.
  static ShareLink? fromJson(Object? json) {
    if (json is! Map) return null;
    final shareId = json['shareId'];
    final title = json['title'];
    final source = json['source'];
    if (shareId is! String ||
        !RegExp(r'^[0-9a-f]{32}$').hasMatch(shareId) ||
        title is! String ||
        source is! Map) {
      return null;
    }
    final url = json['url'];
    final expires = json['expiresInMs'];
    final revision = json['revision'];
    final bytes = json['bytes'];
    final viewId = source['kind'] == 'view' ? source['viewId'] : null;
    return ShareLink(
      shareId: shareId,
      title: title,
      kind: ShareKind.fromWire(json['kind']),
      url: url is String ? url : null,
      viewId: viewId is String ? viewId : null,
      expiresIn:
          expires is num ? Duration(milliseconds: expires.toInt()) : null,
      revision: revision is int ? revision : 1,
      bytes: bytes is int ? bytes : 0,
      byAgent: json['publishedBy'] == 'agent',
    );
  }

  /// 32 lowercase hex characters.
  final String shareId;

  /// The page's title.
  final String title;

  /// What the page was made from.
  final ShareKind kind;

  /// The whole link, key included; `null` when the PC can no longer rebuild
  /// it (its keyring lost the share master secret).
  final String? url;

  /// The view it was made from, for a view.
  final String? viewId;

  /// Time left; `null` when it never expires.
  final Duration? expiresIn;

  /// 1 on create, +1 on each republish.
  final int revision;

  /// Size of the published page, in bytes.
  final int bytes;

  /// Published by an agent (with the person's permission), not by a person.
  final bool byAgent;

  @override
  List<Object?> get props =>
      [shareId, title, kind, url, viewId, expiresIn, revision, bytes, byAgent];
}

/// The PC's shared links and whether it can publish (`share/list`,
/// `stream/share/changed`).
class ShareList extends Equatable {
  /// Creates a [ShareList].
  const ShareList({
    required this.links,
    required this.availability,
    required this.agentSharing,
  });

  /// Parses the wire object; `null` when it is malformed.
  static ShareList? fromJson(Object? json) {
    if (json is! Map) return null;
    final shares = json['shares'];
    if (shares is! List || json['agentSharing'] is! bool) return null;
    return ShareList(
      links: [
        for (final entry in shares)
          if (ShareLink.fromJson(entry) case final ShareLink link) link,
      ],
      availability: ShareAvailability.fromWire(json['availability']),
      agentSharing: json['agentSharing'] as bool,
    );
  }

  /// Newest first.
  final List<ShareLink> links;

  /// Whether the bridge can publish right now.
  final ShareAvailability availability;

  /// Whether agents may publish links (a setting the bridge owns).
  final bool agentSharing;

  /// The link made from the view [viewId], if any.
  ShareLink? forView(String viewId) {
    for (final link in links) {
      if (link.viewId == viewId) return link;
    }
    return null;
  }

  @override
  List<Object?> get props => [links, availability, agentSharing];
}
