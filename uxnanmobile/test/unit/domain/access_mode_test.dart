import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';

// The same cases as shared/test/access-mode.test.ts: the phone shows the mode
// the bridge will run.
void main() {
  group('ApprovalMode.resolve', () {
    test('keeps a mode the agent offers', () {
      for (final mode in ApprovalMode.values) {
        expect(ApprovalMode.resolve(ApprovalMode.values, mode), mode);
      }
    });

    test('falls to the most permissive offered mode that asks more', () {
      const zero = [
        ApprovalMode.requestApproval,
        ApprovalMode.approveForMe,
        ApprovalMode.plan,
      ];
      expect(
        ApprovalMode.resolve(zero, ApprovalMode.fullAccess),
        ApprovalMode.approveForMe,
      );
      expect(
        ApprovalMode.resolve(
          const [ApprovalMode.requestApproval, ApprovalMode.fullAccess],
          ApprovalMode.approveForMe,
        ),
        ApprovalMode.requestApproval,
      );
    });

    test('an agent that cannot ask acts in its most cautious acting mode', () {
      const pi = [ApprovalMode.fullAccess, ApprovalMode.plan];
      expect(
        ApprovalMode.resolve(pi, ApprovalMode.requestApproval),
        ApprovalMode.fullAccess,
      );
      expect(
        ApprovalMode.resolve(
          const [ApprovalMode.requestApproval, ApprovalMode.fullAccess],
          ApprovalMode.plan,
        ),
        ApprovalMode.requestApproval,
      );
      expect(
        ApprovalMode.resolve(
          const [ApprovalMode.plan],
          ApprovalMode.fullAccess,
        ),
        ApprovalMode.plan,
      );
    });

    test('has no mode for an agent that offers none', () {
      expect(ApprovalMode.resolve(const [], ApprovalMode.fullAccess), isNull);
    });

    test('the shared default is approve for me', () {
      expect(ApprovalMode.shared, ApprovalMode.approveForMe);
    });
  });

  group('AgentCapabilities.effectiveAccessMode', () {
    const caps = AgentCapabilities(
      accessModes: [ApprovalMode.approveForMe, ApprovalMode.fullAccess],
    );

    test('keeps a stored mode the agent offers', () {
      expect(
        caps.effectiveAccessMode(
          ApprovalMode.approveForMe,
          shared: ApprovalMode.fullAccess,
        ),
        ApprovalMode.approveForMe,
      );
    });

    test('a conversation with no mode of its own runs in the shared one', () {
      expect(
        caps.effectiveAccessMode(null, shared: ApprovalMode.fullAccess),
        ApprovalMode.fullAccess,
      );
    });

    test('a retired mode runs as the most cautious one the agent offers', () {
      expect(
        caps.effectiveAccessMode(
          ApprovalMode.plan,
          shared: ApprovalMode.fullAccess,
        ),
        ApprovalMode.approveForMe,
      );
    });

    test('has no mode for an agent that offers none', () {
      const none = AgentCapabilities();
      expect(
        none.effectiveAccessMode(
          ApprovalMode.fullAccess,
          shared: ApprovalMode.fullAccess,
        ),
        isNull,
      );
    });
  });

  test('ApprovalMode.fromName reads the wire name, and nothing else', () {
    expect(ApprovalMode.fromName('plan'), ApprovalMode.plan);
    expect(ApprovalMode.fromName('retired'), isNull);
    expect(ApprovalMode.fromName(null), isNull);
  });
}
