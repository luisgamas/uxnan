import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';

void main() {
  test('reads keep-awake and the default lifetime from BridgeSettings', () {
    expect(
      PcPreferences.fromSettings({
        'keepAwakeWhileWorking': true,
        'shareLifetimeDays': 7,
      }),
      const PcPreferences(keepAwakeWhileWorking: true, shareLifetimeDays: 7),
    );
    expect(
      PcPreferences.fromSettings({
        'keepAwakeWhileWorking': false,
        'shareLifetimeDays': null,
      })?.shareLifetimeDays,
      isNull,
      reason: 'null is "until revoked", not "unknown"',
    );
  });

  test('an older bridge without them gives nothing to show', () {
    expect(PcPreferences.fromSettings({'home': '/h'}), isNull);
    expect(
      PcPreferences.fromSettings({'keepAwakeWhileWorking': true}),
      isNull,
    );
    expect(PcPreferences.fromSettings('nope'), isNull);
  });

  test('a lifetime the phone does not offer reads as the default', () {
    expect(
      PcPreferences.fromSettings({
        'keepAwakeWhileWorking': true,
        'shareLifetimeDays': 3,
      })?.shareLifetimeDays,
      defaultShareLifetimeDays,
    );
    expect(shareLifetimeChoices, [1, 7, 30, null]);
  });

  test('reads the access mode new agent work starts in', () {
    expect(
      PcPreferences.fromSettings({
        'keepAwakeWhileWorking': true,
        'shareLifetimeDays': 30,
        'accessMode': 'fullAccess',
      })?.accessMode,
      ApprovalMode.fullAccess,
    );
    // Absent or unknown: the shared default, never full access.
    expect(
      PcPreferences.fromSettings({
        'keepAwakeWhileWorking': true,
        'shareLifetimeDays': 30,
        'accessMode': 'yolo',
      })?.accessMode,
      ApprovalMode.approveForMe,
    );
  });
}
