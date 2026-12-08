/// The kind of network the phone is on right now, as the platform reports it
/// (`NetworkChangeMonitor.currentNetwork`).
///
/// Only the kind — never the network's name or the phone's address — so it
/// can be shown and reasoned about without saying where the person is.
enum PhoneNetwork {
  /// A Wi-Fi network: one a PC could share with the phone.
  wifi,

  /// A wired network (a dock, an adapter): also one a PC could share.
  ethernet,

  /// Mobile data only. No PC shares it; only Tailscale or the relay reach one.
  cellular,

  /// Some other link the platform names (a VPN alone, Bluetooth, satellite).
  other,

  /// No network at all.
  none;

  /// Whether a PC could be on this same network (Wi-Fi or Ethernet).
  bool get isLocal => this == wifi || this == ethernet;
}
